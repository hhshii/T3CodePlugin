import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import "../core/types.ts";
import { App } from "./App.tsx";
import "./styles.css";

(function bootstrapT3PluginUi() {
  const Host = globalThis.T3HUD ?? globalThis.T3CodePlugin;
  const Engine = globalThis.T3TpsEngine;
  if (!Host || !Engine) {
    console.warn("[T3HUD] Host or T3TpsEngine unavailable; UI skipped.");
    return;
  }

  Host.registerPlugin({
    id: "tps-monitor",
    name: "TPS Monitor",
    version: "0.0.1",
    description:
      "Minimalist TPS curve in Thread Details and live tok/s in the Composer powered by Vite+ & TypeScript.",
    defaultEnabled: true,

    setup(ctx) {
      const store = new Engine.TpsStore({
        storage: ctx.storage,
        autoSwitchOnSubscribe: false,
      });

      const initialThreadId = ctx.getActiveThreadId();
      if (initialThreadId) {
        store.setActiveThreadId(initialThreadId);
      }

      ctx.onRpcOutbound((raw, parsed) => {
        if (parsed !== null) {
          if (parsed.length > 0) store.handleOutboundMessage(raw, parsed);
        } else {
          store.handleOutboundMessage(raw);
        }
      });

      ctx.onRpcInbound((raw, parsed) => {
        if (parsed !== null) {
          if (parsed.length > 0) store.handleInboundMessage(raw, parsed);
        } else {
          store.handleInboundMessage(raw);
        }
      });

      ctx.onThreadChange((threadId) => store.setActiveThreadId(threadId));

      globalThis.__T3_TPS__ = {
        store,
        engine: Engine,
        host: ctx.host,
        getSummary: (threadId) => store.getThreadSummary(threadId),
        getLeaderboard: () => store.getModelLeaderboard(),
        getMode: () => ctx.host.getHudMode(),
        setMode: (mode) => ctx.host.setHudMode(mode),
      };

      let reactRoot: Root | null = null;
      let container: HTMLDivElement | null = null;

      ctx.onDomReady(() => {
        if (document.getElementById("t3-plugin-react-root")) return;
        container = document.createElement("div");
        container.id = "t3-plugin-react-root";
        container.style.display = "contents";
        document.body.appendChild(container);
        reactRoot = createRoot(container);
        reactRoot.render(<App host={ctx.host} engine={Engine} store={store} />);
      });

      return {
        dispose() {
          if (reactRoot) {
            reactRoot.unmount();
            reactRoot = null;
          }
          if (container && container.parentNode) {
            container.parentNode.removeChild(container);
            container = null;
          }
        },
      };
    },
  });
})();
