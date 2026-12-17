import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "../src/core/plugin-host.js";

const { createPluginHost, resolveDictionaryLocale } = globalThis.T3CodePluginHostFactory;

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe("T3CodePlugin Host", () => {
  it("registers plugins, fans out RPC frames, and handles enable/disable lifecycle", () => {
    const storage = makeMemoryStorage();
    const host = createPluginHost({ storage, windowObj: null, documentObj: null });

    const seenInbound = [];
    const seenThreads = [];
    let disposedCount = 0;

    host.registerPlugin({
      id: "sample",
      name: "Sample Plugin",
      description: "Test plugin",
      setup(ctx) {
        ctx.onRpcInbound((raw) => seenInbound.push(raw));
        ctx.onThreadChange((id) => seenThreads.push(id));
        return {
          dispose() {
            disposedCount += 1;
          },
        };
      },
    });

    assert.equal(host.listPlugins().length, 1);
    assert.equal(host.listPlugins()[0].active, true);

    host.emitOutbound(
      JSON.stringify({
        _tag: "Request",
        id: "1",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-xyz" },
      })
    );
    host.emitInbound('{"_tag":"Chunk","requestId":"1","values":[]}');

    assert.deepEqual(seenThreads, ["thread-xyz"]);
    assert.equal(seenInbound.length, 1);
    assert.equal(host.getActiveThreadId(), "thread-xyz");

    // Disable should dispose and unsubscribe RPC listeners
    host.setEnabled("sample", false);
    assert.equal(disposedCount, 1);
    assert.equal(host.listPlugins()[0].active, false);

    host.emitInbound('{"_tag":"Chunk","requestId":"1","values":[]}');
    assert.equal(seenInbound.length, 1);

    // Re-enable should re-mount cleanly
    host.setEnabled("sample", true);
    assert.equal(host.listPlugins()[0].active, true);
    host.emitInbound('{"_tag":"Chunk","requestId":"1","values":[]}');
    assert.equal(seenInbound.length, 2);
  });

  it("follows T3 Code <html lang> automatically and supports manual locale override", () => {
    const storage = makeMemoryStorage();
    const fakeDoc = { documentElement: { lang: "zh-CN" } };
    const host = createPluginHost({ storage, windowObj: null, documentObj: fakeDoc });

    const dicts = {
      en: { greeting: "Hello {name}" },
      zh: { greeting: "你好 {name}" },
      "zh-TW": { greeting: "哈囉 {name}" },
      ja: { greeting: "こんにちは {name}" },
    };

    const t = host.createTranslator(dicts);
    const changes = [];
    host.onLocaleChange((locale) => changes.push(locale));

    assert.equal(host.getLocalePreference(), "auto");
    assert.equal(host.getLocale(), "zh-CN");
    assert.equal(t("greeting", { name: "T3" }), "你好 T3");

    // Simulate T3 Code switching language to Japanese in Settings
    fakeDoc.documentElement.lang = "ja-JP";
    host.syncLocaleFromHost();
    assert.equal(host.getLocale(), "ja-JP");
    assert.equal(t("greeting", { name: "T3" }), "こんにちは T3");
    assert.deepEqual(changes, ["ja-JP"]);

    // Manual override to Traditional Chinese
    host.setLocalePreference("zh-TW");
    assert.equal(host.getLocale(), "zh-TW");
    assert.equal(t("greeting", { name: "T3" }), "哈囉 T3");

    // Host change while overridden does not break override
    fakeDoc.documentElement.lang = "en-US";
    host.syncLocaleFromHost();
    assert.equal(host.getLocale(), "zh-TW");
    assert.equal(host.getDetectedLocale(), "en-US");

    // Return to auto (Follow T3)
    host.setLocalePreference("auto");
    assert.equal(host.getLocale(), "en-US");
    assert.equal(t("greeting", { name: "T3" }), "Hello T3");
  });

  it("resolves BCP-47 locale variants cleanly", () => {
    const dicts = { en: {}, zh: {}, "zh-TW": {}, ja: {}, ko: {} };
    assert.equal(resolveDictionaryLocale("zh-Hans-CN", dicts), "zh");
    assert.equal(resolveDictionaryLocale("zh-Hant-HK", dicts), "zh-TW");
    assert.equal(resolveDictionaryLocale("zh-TW", dicts), "zh-TW");
    assert.equal(resolveDictionaryLocale("ja-JP", dicts), "ja");
    assert.equal(resolveDictionaryLocale("ko-KR", dicts), "ko");
    assert.equal(resolveDictionaryLocale("fr-FR", dicts), "en");
  });

  it("manages HUD tabs and pill segments and auto-cleans them on plugin disable", () => {
    const storage = makeMemoryStorage();
    const host = createPluginHost({ storage, windowObj: null, documentObj: null });
    const hudEvents = [];
    host.subscribeHud((reason) => hudEvents.push(reason));

    host.registerPlugin({
      id: "alpha",
      name: "Alpha",
      setup(ctx) {
        ctx.registerHudTab({ id: "tab-b", order: 20, label: "B" });
        ctx.registerPillSegment({ id: "pill-b", order: 20, render: () => "B" });
      },
    });

    host.registerPlugin({
      id: "beta",
      name: "Beta",
      setup(ctx) {
        ctx.registerHudTab({ id: "tab-a", order: 10, label: "A" });
        ctx.registerPillSegment({ id: "pill-a", order: 10, render: () => "A" });
      },
    });

    assert.deepEqual(
      host.listHudTabs().map((t) => t.id),
      ["tab-a", "tab-b"]
    );
    assert.deepEqual(
      host.listPillSegments().map((s) => s.id),
      ["pill-a", "pill-b"]
    );

    host.requestHudRender();
    assert.ok(hudEvents.includes("render"));

    // Disabling beta automatically removes its tab & pill segment
    host.setEnabled("beta", false);
    assert.deepEqual(
      host.listHudTabs().map((t) => t.id),
      ["tab-b"]
    );
    assert.deepEqual(
      host.listPillSegments().map((s) => s.id),
      ["pill-b"]
    );

    // Re-enabling beta re-registers them in order
    host.setEnabled("beta", true);
    assert.deepEqual(
      host.listHudTabs().map((t) => t.id),
      ["tab-a", "tab-b"]
    );
  });

  it("persists HUD display mode (thread-details/model-inline), migrates legacy modes, and notifies listeners", () => {
    const storage = makeMemoryStorage();
    const host = createPluginHost({ storage, windowObj: null, documentObj: null });
    const modes = [];
    const hudReasons = [];
    host.onHudModeChange((mode) => modes.push(mode));
    host.subscribeHud((reason) => hudReasons.push(reason));

    assert.equal(host.getHudMode(), "thread-details");

    // Invalid & removed legacy modes are ignored by setHudMode
    host.setHudMode("floating");
    host.setHudMode("sidebar");
    assert.equal(host.getHudMode(), "thread-details");
    assert.deepEqual(modes, []);

    // Switch to model-inline mode
    host.setHudMode("model-inline");
    assert.equal(host.getHudMode(), "model-inline");
    assert.deepEqual(modes, ["model-inline"]);
    assert.ok(hudReasons.includes("mode"));

    // Persists across fresh host reload
    const host2 = createPluginHost({ storage, windowObj: null, documentObj: null });
    assert.equal(host2.getHudMode(), "model-inline");

    // Legacy stored "floating" or "sidebar" migrates cleanly to "thread-details"
    storage.setItem("t3code-plugin:hud:mode:v1", "sidebar");
    const host3 = createPluginHost({ storage, windowObj: null, documentObj: null });
    assert.equal(host3.getHudMode(), "thread-details");
  });

  it("pre-parses relevant inbound frames once and skips parsing irrelevant noise frames", () => {
    const storage = makeMemoryStorage();
    const host = createPluginHost({ storage, windowObj: null, documentObj: null });
    const received = [];

    host.registerPlugin({
      id: "inspector",
      name: "Inspector",
      setup(ctx) {
        ctx.onRpcInbound((raw, parsed) => received.push({ raw, parsed }));
      },
    });

    // Irrelevant terminal frame should pass parsed = null (zero JSON.parse overhead)
    host.emitInbound('{"_tag":"Chunk","requestId":"term-1","values":[{"kind":"terminal-output","data":"hello"}]}');
    assert.equal(received.length, 1);
    assert.equal(received[0].parsed, null);

    // Relevant text-delta frame should pass pre-parsed array
    host.emitInbound('{"_tag":"Chunk","requestId":"req-1","values":[{"kind":"text-delta","chunk":"hi"}]}');
    assert.equal(received.length, 2);
    assert.ok(Array.isArray(received[1].parsed));
    assert.equal(received[1].parsed[0].values[0].kind, "text-delta");
  });

  it("locks activeThreadId to the URL main thread so side-chat subscribeThread does not hijack it", () => {
    const mainId = "11111111-1111-4111-8111-111111111111";
    const sideId = "22222222-2222-4222-8222-222222222222";
    const storage = makeMemoryStorage();
    const fakeWin = {
      location: { pathname: `/threads/${mainId}` },
      history: { pushState() {}, replaceState() {} },
      addEventListener() {},
    };
    const host = createPluginHost({ storage, windowObj: fakeWin, documentObj: null });
    host.syncActiveThreadFromLocation?.();

    host.emitOutbound(
      JSON.stringify({
        _tag: "Request",
        id: "1",
        tag: "orchestration.subscribeThread",
        payload: { threadId: mainId },
      })
    );
    assert.equal(host.getActiveThreadId(), mainId);

    // Side chat subscribes to its own threadId while URL stays on mainId
    host.emitOutbound(
      JSON.stringify({
        _tag: "Request",
        id: "2",
        tag: "orchestration.subscribeThread",
        payload: { threadId: sideId },
      })
    );
    assert.equal(host.getActiveThreadId(), mainId);
  });
});
