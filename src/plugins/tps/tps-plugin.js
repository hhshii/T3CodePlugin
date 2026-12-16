/**
 * T3CodePlugin — Built-in TPS Monitor plugin (`src/plugins/tps`).
 *
 * Registers with `globalThis.T3CodePlugin`, consumes RPC frames from the shared
 * plugin host WebSocket tap, and mounts its pill segment + tabs into the shared
 * Plugin HUD Shell.
 */
(function registerTpsPlugin() {
  "use strict";

  const Host = globalThis.T3CodePlugin;
  const Engine = globalThis.T3TpsEngine;
  if (!Host || !Engine) {
    console.warn("[T3CodePlugin/tps] Missing T3CodePlugin host or T3TpsEngine; skipped.");
    return;
  }

  const MESSAGES = {
    en: {
      panelTitle: "TPS Monitor",
      tabCurrent: "TPS",
      tabModels: "Models",
      badgeWaiting: "waiting",
      badgeTool: "tool",
      badgeEst: "est",
      emptyThread: "Send a message or open a thread to view TPS metrics.",
      emptyModels: "Completed turns will be aggregated here by model.",
      genSpeed: "Gen Speed",
      exclTools: "(excl. tools)",
      decodeSub: "Decode: {tps} tok/s",
      waitingOnTool: "Waiting on tool…",
      waitingFirstToken: "Waiting for 1st token…",
      streamingLive: "Streaming live",
      turnComplete: "Turn complete",
      ttft: "TTFT",
      ttftSub: "Time to first token",
      notObserved: "Not observed",
      wallSpeed: "Wall Speed",
      wallSub: "Wall: {duration}",
      outputTokens: "Output Tokens",
      inclReasoning: "incl. {count} reasoning",
      estimatedLive: "estimated live",
      exactUsage: "exact server usage",
      genTime: "Gen Time",
      decodeTimeSub: "Decode: {duration}",
      pureGen: "Pure generation",
      toolWait: "Tool Wait",
      toolWaitSub: "Tool wait: {duration}",
      noToolWait: "No tool wait",
      threadTurns: "Thread Turns ({count})",
      live: "live",
      toolInline: "tool {duration}",
      modelHistoryTitle: "Model Speed History",
      clear: "Clear",
      modelMeta: "{turns} turns · {tokens} tok · peak {peak}",
    },
    zh: {
      panelTitle: "TPS 监控",
      tabCurrent: "TPS",
      tabModels: "模型",
      badgeWaiting: "等待首字",
      badgeTool: "工具中",
      badgeEst: "估算",
      emptyThread: "发送消息或打开会话后即可查看 TPS 指标。",
      emptyModels: "已完成的轮次将按模型聚合显示在这里。",
      genSpeed: "纯生成速度",
      exclTools: "(不含工具)",
      decodeSub: "纯解码：{tps} tok/s",
      waitingOnTool: "等待工具执行…",
      waitingFirstToken: "等待首个 Token…",
      streamingLive: "实时流式生成中",
      turnComplete: "本轮已完成",
      ttft: "首字耗时 (TTFT)",
      ttftSub: "首个 Token 响应延迟",
      notObserved: "未观测到",
      wallSpeed: "总速度 (Wall)",
      wallSub: "总耗时：{duration}",
      outputTokens: "输出 Token",
      inclReasoning: "含思考 {count}",
      estimatedLive: "实时估算值",
      exactUsage: "服务端精确统计",
      genTime: "生成耗时",
      decodeTimeSub: "解码：{duration}",
      pureGen: "纯生成耗时",
      toolWait: "工具等待",
      toolWaitSub: "工具耗时：{duration}",
      noToolWait: "无工具等待",
      threadTurns: "当前会话轮次 ({count})",
      live: "进行中",
      toolInline: "工具 {duration}",
      modelHistoryTitle: "模型速度历史",
      clear: "清空",
      modelMeta: "{turns} 轮 · {tokens} tok · 峰值 {peak}",
    },
    "zh-TW": {
      panelTitle: "TPS 監控",
      tabCurrent: "TPS",
      tabModels: "模型",
      badgeWaiting: "等待首字",
      badgeTool: "工具中",
      badgeEst: "估算",
      emptyThread: "傳送訊息或開啟對話後即可檢視 TPS 指標。",
      emptyModels: "已完成的輪次將依模型彙整顯示於此。",
      genSpeed: "純生成速度",
      exclTools: "(不含工具)",
      decodeSub: "純解碼：{tps} tok/s",
      waitingOnTool: "等待工具執行…",
      waitingFirstToken: "等待首個 Token…",
      streamingLive: "即時串流生成中",
      turnComplete: "本輪已完成",
      ttft: "首字耗時 (TTFT)",
      ttftSub: "首個 Token 回應延遲",
      notObserved: "未觀測到",
      wallSpeed: "總速度 (Wall)",
      wallSub: "總耗時：{duration}",
      outputTokens: "輸出 Token",
      inclReasoning: "含思考 {count}",
      estimatedLive: "即時估算值",
      exactUsage: "伺服器精確統計",
      genTime: "生成耗時",
      decodeTimeSub: "解碼：{duration}",
      pureGen: "純生成耗時",
      toolWait: "工具等待",
      toolWaitSub: "工具耗時：{duration}",
      noToolWait: "無工具等待",
      threadTurns: "目前對話輪次 ({count})",
      live: "進行中",
      toolInline: "工具 {duration}",
      modelHistoryTitle: "模型速度歷史",
      clear: "清除",
      modelMeta: "{turns} 輪 · {tokens} tok · 峰值 {peak}",
    },
    ja: {
      panelTitle: "TPS モニター",
      tabCurrent: "TPS",
      tabModels: "モデル",
      badgeWaiting: "待機中",
      badgeTool: "ツール",
      badgeEst: "推定",
      emptyThread: "メッセージを送信するかスレッドを開くと TPS が表示されます。",
      emptyModels: "完了したターンはモデルごとにここへ集計されます。",
      genSpeed: "生成速度",
      exclTools: "(ツール除外)",
      decodeSub: "デコード: {tps} tok/s",
      waitingOnTool: "ツール実行待ち…",
      waitingFirstToken: "初回トークン待ち…",
      streamingLive: "ストリーミング中",
      turnComplete: "ターン完了",
      ttft: "TTFT",
      ttftSub: "初回トークン到達時間",
      notObserved: "未計測",
      wallSpeed: "全体速度",
      wallSub: "合計: {duration}",
      outputTokens: "出力トークン",
      inclReasoning: "思考 {count} を含む",
      estimatedLive: "リアルタイム推定",
      exactUsage: "サーバー実測値",
      genTime: "生成時間",
      decodeTimeSub: "デコード: {duration}",
      pureGen: "純生成時間",
      toolWait: "ツール待ち",
      toolWaitSub: "ツール時間: {duration}",
      noToolWait: "ツール待ちなし",
      threadTurns: "スレッドのターン ({count})",
      live: "実行中",
      toolInline: "ツール {duration}",
      modelHistoryTitle: "モデル別速度履歴",
      clear: "クリア",
      modelMeta: "{turns} ターン · {tokens} tok · 最大 {peak}",
    },
    ko: {
      panelTitle: "TPS 모니터",
      tabCurrent: "TPS",
      tabModels: "모델",
      badgeWaiting: "대기 중",
      badgeTool: "도구",
      badgeEst: "추정",
      emptyThread: "메시지를 보내거나 스레드를 열면 TPS 지표가 표시됩니다.",
      emptyModels: "완료된 턴이 모델별로 여기에 집계됩니다.",
      genSpeed: "생성 속도",
      exclTools: "(도구 제외)",
      decodeSub: "디코드: {tps} tok/s",
      waitingOnTool: "도구 실행 대기 중…",
      waitingFirstToken: "첫 토큰 대기 중…",
      streamingLive: "실시간 생성 중",
      turnComplete: "턴 완료",
      ttft: "TTFT",
      ttftSub: "첫 토큰 응답 시간",
      notObserved: "측정되지 않음",
      wallSpeed: "전체 속도",
      wallSub: "전체: {duration}",
      outputTokens: "출력 토큰",
      inclReasoning: "추론 {count} 포함",
      estimatedLive: "실시간 추정치",
      exactUsage: "서버 실측값",
      genTime: "생성 시간",
      decodeTimeSub: "디코드: {duration}",
      pureGen: "순수 생성 시간",
      toolWait: "도구 대기",
      toolWaitSub: "도구 시간: {duration}",
      noToolWait: "도구 대기 없음",
      threadTurns: "스레드 턴 ({count})",
      live: "진행 중",
      toolInline: "도구 {duration}",
      modelHistoryTitle: "모델별 속도 기록",
      clear: "지우기",
      modelMeta: "{turns} 턴 · {tokens} tok · 최고 {peak}",
    },
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  Host.registerPlugin({
    id: "tps",
    name: "TPS Monitor",
    version: "0.2.0",
    description: "Real-time & post-turn TPS, TTFT, tool-wait exclusion, and per-model speed history.",
    defaultEnabled: true,

    setup(ctx) {
      const t = ctx.createTranslator(MESSAGES);
      const store = new Engine.TpsStore({
        storage: ctx.storage,
      });

      const initialThreadId = ctx.getActiveThreadId();
      if (initialThreadId) {
        store.setActiveThreadId(initialThreadId);
      }

      ctx.onRpcOutbound((raw) => store.handleOutboundMessage(raw));
      ctx.onRpcInbound((raw) => store.handleInboundMessage(raw));
      ctx.onThreadChange((threadId) => store.setActiveThreadId(threadId));

      globalThis.__T3_TPS__ = {
        store,
        engine: Engine,
        getSummary: () => store.getThreadSummary(),
        getLeaderboard: () => store.getModelLeaderboard(),
      };

      let tickTimer = null;
      let threadMountedHasTurn = false;
      let threadMounted = false;
      let lastModelsSig = "";

      function syncTickLoop(isRunning) {
        if (isRunning && !tickTimer) {
          tickTimer = setInterval(() => ctx.requestHudRender(), 200);
        } else if (!isRunning && tickTimer) {
          clearInterval(tickTimer);
          tickTimer = null;
        }
      }

      const unsubStore = store.subscribe(() => {
        const summary = store.getThreadSummary();
        syncTickLoop(Boolean(summary.currentTurn && summary.currentTurn.isRunning));
        ctx.requestHudRender();
      });

      function buildThreadMetrics(summary) {
        const turn = summary.currentTurn;
        const tpsPrefix = turn.isEstimated ? "~" : "";
        const genTpsLabel = turn.displayTps > 0 ? `${tpsPrefix}${Engine.formatTps(turn.displayTps)}` : "--";
        const wallTpsLabel = turn.wallTps > 0 ? `${tpsPrefix}${Engine.formatTps(turn.wallTps)}` : "--";
        const ttftLabel =
          turn.liveTtftMs !== null
            ? `${Engine.formatTtft(turn.liveTtftMs)}${turn.ttftPending ? "…" : ""}`
            : "--";
        const genSpeedSub =
          turn.decodeTps > 0 && !turn.isRunning
            ? t("decodeSub", { tps: Engine.formatTps(turn.decodeTps) })
            : turn.waitingOnTool
              ? t("waitingOnTool")
              : turn.ttftPending
                ? t("waitingFirstToken")
                : turn.isRunning
                  ? t("streamingLive")
                  : t("turnComplete");
        const ttftSub = turn.ttftPending
          ? t("waitingFirstToken")
          : turn.ttftMs !== null
            ? t("ttftSub")
            : t("notObserved");
        const reasoningSub =
          turn.reasoningTokens && turn.reasoningTokens > 0
            ? t("inclReasoning", { count: Engine.formatTokens(turn.reasoningTokens) })
            : turn.isEstimated
              ? t("estimatedLive")
              : t("exactUsage");
        const toolSub =
          turn.toolWaitMs > 0
            ? t("toolWaitSub", { duration: Engine.formatDuration(turn.toolWaitMs) })
            : t("noToolWait");

        const recentTurnsHtml = summary.turns
          .slice(0, 8)
          .map((item) => {
            const prefix = item.isEstimated ? "~" : "";
            const speed = item.displayTps > 0 ? `${prefix}${Engine.formatTps(item.displayTps)} tok/s` : "--";
            const statusNote = item.isRunning ? t("live") : Engine.formatDuration(item.genMs);
            const ttftNote = item.liveTtftMs !== null ? ` · TTFT ${Engine.formatTtft(item.liveTtftMs)}` : "";
            const toolNote =
              item.toolWaitMs > 0
                ? ` · ${t("toolInline", { duration: Engine.formatDuration(item.toolWaitMs) })}`
                : "";
            return `
              <div class="t3-hud-row">
                <div class="t3-hud-row-left">
                  <span class="t3-hud-row-name">#${item.ordinal || 1} · ${escapeHtml(item.model)}</span>
                  <span class="t3-hud-row-meta">${Engine.formatTokens(item.outputTokens)} tok · ${escapeHtml(statusNote)}${escapeHtml(ttftNote)}${escapeHtml(toolNote)}</span>
                </div>
                <div class="t3-hud-row-right t3-hud-metric t3-hud-strong">${speed}</div>
              </div>
            `;
          })
          .join("");

        return {
          genSpeedLabel: `${t("genSpeed")}${turn.toolExcluded ? ` ${t("exclTools")}` : ""}`,
          genTpsLabel,
          genSpeedSub,
          ttftTitle: t("ttft"),
          ttftLabel,
          ttftSub,
          wallSpeedTitle: t("wallSpeed"),
          wallTpsLabel,
          wallSub: t("wallSub", { duration: Engine.formatDuration(turn.wallMs) }),
          outputTokensTitle: t("outputTokens"),
          outputTokensValue: `${tpsPrefix}${Engine.formatTokens(turn.outputTokens)}`,
          reasoningSub,
          genTimeTitle: t("genTime"),
          genTimeValue: Engine.formatDuration(turn.genMs),
          genTimeSub:
            turn.decodeMs !== null
              ? t("decodeTimeSub", { duration: Engine.formatDuration(turn.decodeMs) })
              : t("pureGen"),
          toolWaitTitle: t("toolWait"),
          toolWaitValue: Engine.formatDuration(turn.toolWaitMs),
          toolSub,
          turnsHeader: t("threadTurns", { count: summary.turns.length }),
          turnsModel: turn.model,
          recentTurnsHtml,
        };
      }

      ctx.registerPillSegment({
        id: "tps",
        order: 10,
        getStatus() {
          const turn = store.getThreadSummary().currentTurn;
          if (!turn || !turn.isRunning) return "idle";
          if (turn.waitingOnTool) return "tool";
          return "running";
        },
        render() {
          const summary = store.getThreadSummary();
          const turn = summary.currentTurn;
          syncTickLoop(Boolean(turn && turn.isRunning));

          if (!turn) {
            return `<span class="t3-hud-metric t3-hud-muted">⚡ TPS</span>`;
          }
          if (turn.ttftPending) {
            const waitText = Engine.formatTtft(turn.liveTtftMs);
            return `
              <span class="t3-hud-model">${escapeHtml(turn.model)}</span>
              <span class="t3-hud-sep">·</span>
              <span class="t3-hud-metric t3-hud-strong">TTFT ${waitText}…</span>
              <span class="t3-hud-badge">${escapeHtml(t("badgeWaiting"))}</span>
            `;
          }

          const prefix = turn.isEstimated ? "~" : "";
          const speedText =
            turn.displayTps > 0 ? `${prefix}${Engine.formatTps(turn.displayTps)} tok/s` : "-- tok/s";
          const tokensText = `${prefix}${Engine.formatTokens(turn.outputTokens)} tok`;
          const durText = Engine.formatDuration(turn.genMs);
          const ttftHtml =
            turn.liveTtftMs !== null
              ? `<span class="t3-hud-sep">·</span><span class="t3-hud-metric t3-hud-muted">TTFT ${Engine.formatTtft(turn.liveTtftMs)}</span>`
              : "";
          const badgeHtml = turn.waitingOnTool
            ? `<span class="t3-hud-badge is-warn">${escapeHtml(t("badgeTool"))}</span>`
            : turn.isEstimated
              ? `<span class="t3-hud-badge">${escapeHtml(t("badgeEst"))}</span>`
              : "";

          return `
            <span class="t3-hud-model">${escapeHtml(turn.model)}</span>
            <span class="t3-hud-sep">·</span>
            <span class="t3-hud-metric t3-hud-strong">⚡ ${speedText}</span>
            ${badgeHtml}
            ${ttftHtml}
            <span class="t3-hud-sep">·</span>
            <span class="t3-hud-metric t3-hud-muted">${tokensText}</span>
            <span class="t3-hud-sep">·</span>
            <span class="t3-hud-metric t3-hud-muted">${durText}</span>
          `;
        },
      });

      ctx.registerHudTab({
        id: "tps-thread",
        order: 10,
        getLabel: () => t("tabCurrent"),
        getTitle: () => `⚡ ${t("panelTitle")}`,
        unmount() {
          threadMounted = false;
          threadMountedHasTurn = false;
        },
        render(container, { forceMount }) {
          const summary = store.getThreadSummary();
          const turn = summary.currentTurn;
          const hasTurn = Boolean(turn);

          if (!hasTurn) {
            if (forceMount || !threadMounted || threadMountedHasTurn) {
              container.innerHTML = `<div class="t3-hud-tab-view"><div class="t3-hud-empty">${escapeHtml(t("emptyThread"))}</div></div>`;
              threadMounted = true;
              threadMountedHasTurn = false;
            }
            return;
          }

          const m = buildThreadMetrics(summary);

          if (forceMount || !threadMounted || !threadMountedHasTurn) {
            container.innerHTML = `
              <div class="t3-hud-tab-view">
                <div class="t3-hud-grid">
                  <div class="t3-hud-stat">
                    <div class="t3-hud-stat-label" data-slot="genSpeedLabel">${escapeHtml(m.genSpeedLabel)}</div>
                    <div class="t3-hud-stat-value"><span data-slot="genTpsLabel">${escapeHtml(m.genTpsLabel)}</span> <span class="t3-hud-stat-unit">tok/s</span></div>
                    <div class="t3-hud-stat-sub" data-slot="genSpeedSub">${escapeHtml(m.genSpeedSub)}</div>
                  </div>
                  <div class="t3-hud-stat">
                    <div class="t3-hud-stat-label" data-slot="ttftTitle">${escapeHtml(m.ttftTitle)}</div>
                    <div class="t3-hud-stat-value" data-slot="ttftLabel">${escapeHtml(m.ttftLabel)}</div>
                    <div class="t3-hud-stat-sub" data-slot="ttftSub">${escapeHtml(m.ttftSub)}</div>
                  </div>
                  <div class="t3-hud-stat">
                    <div class="t3-hud-stat-label" data-slot="wallSpeedTitle">${escapeHtml(m.wallSpeedTitle)}</div>
                    <div class="t3-hud-stat-value"><span data-slot="wallTpsLabel">${escapeHtml(m.wallTpsLabel)}</span> <span class="t3-hud-stat-unit">tok/s</span></div>
                    <div class="t3-hud-stat-sub" data-slot="wallSub">${escapeHtml(m.wallSub)}</div>
                  </div>
                  <div class="t3-hud-stat">
                    <div class="t3-hud-stat-label" data-slot="outputTokensTitle">${escapeHtml(m.outputTokensTitle)}</div>
                    <div class="t3-hud-stat-value" data-slot="outputTokensValue">${escapeHtml(m.outputTokensValue)}</div>
                    <div class="t3-hud-stat-sub" data-slot="reasoningSub">${escapeHtml(m.reasoningSub)}</div>
                  </div>
                  <div class="t3-hud-stat">
                    <div class="t3-hud-stat-label" data-slot="genTimeTitle">${escapeHtml(m.genTimeTitle)}</div>
                    <div class="t3-hud-stat-value" data-slot="genTimeValue">${escapeHtml(m.genTimeValue)}</div>
                    <div class="t3-hud-stat-sub" data-slot="genTimeSub">${escapeHtml(m.genTimeSub)}</div>
                  </div>
                  <div class="t3-hud-stat">
                    <div class="t3-hud-stat-label" data-slot="toolWaitTitle">${escapeHtml(m.toolWaitTitle)}</div>
                    <div class="t3-hud-stat-value" data-slot="toolWaitValue">${escapeHtml(m.toolWaitValue)}</div>
                    <div class="t3-hud-stat-sub" data-slot="toolSub">${escapeHtml(m.toolSub)}</div>
                  </div>
                </div>
                <div class="t3-hud-section-title">
                  <span data-slot="turnsHeader">${escapeHtml(m.turnsHeader)}</span>
                  <span class="t3-hud-muted" data-slot="turnsModel">${escapeHtml(m.turnsModel)}</span>
                </div>
                <div class="t3-hud-list" data-slot="turnsList">${m.recentTurnsHtml}</div>
              </div>
            `;
            threadMounted = true;
            threadMountedHasTurn = true;
            return;
          }

          const setSlot = (name, value) => {
            const el = container.querySelector(`[data-slot="${name}"]`);
            if (el && el.textContent !== value) el.textContent = value;
          };
          setSlot("genSpeedLabel", m.genSpeedLabel);
          setSlot("genTpsLabel", m.genTpsLabel);
          setSlot("genSpeedSub", m.genSpeedSub);
          setSlot("ttftTitle", m.ttftTitle);
          setSlot("ttftLabel", m.ttftLabel);
          setSlot("ttftSub", m.ttftSub);
          setSlot("wallSpeedTitle", m.wallSpeedTitle);
          setSlot("wallTpsLabel", m.wallTpsLabel);
          setSlot("wallSub", m.wallSub);
          setSlot("outputTokensTitle", m.outputTokensTitle);
          setSlot("outputTokensValue", m.outputTokensValue);
          setSlot("reasoningSub", m.reasoningSub);
          setSlot("genTimeTitle", m.genTimeTitle);
          setSlot("genTimeValue", m.genTimeValue);
          setSlot("genTimeSub", m.genTimeSub);
          setSlot("toolWaitTitle", m.toolWaitTitle);
          setSlot("toolWaitValue", m.toolWaitValue);
          setSlot("toolSub", m.toolSub);
          setSlot("turnsHeader", m.turnsHeader);
          setSlot("turnsModel", m.turnsModel);

          const turnsList = container.querySelector('[data-slot="turnsList"]');
          if (turnsList && turnsList.innerHTML !== m.recentTurnsHtml) {
            turnsList.innerHTML = m.recentTurnsHtml;
          }
        },
      });

      ctx.registerHudTab({
        id: "tps-models",
        order: 30,
        getLabel: () => t("tabModels"),
        getTitle: () => `⚡ ${t("panelTitle")}`,
        unmount() {
          lastModelsSig = "";
        },
        render(container, { forceMount }) {
          const leaderboard = store.getModelLeaderboard();
          const sig = JSON.stringify([ctx.getLocale(), leaderboard]);
          if (!forceMount && sig === lastModelsSig) {
            return;
          }
          lastModelsSig = sig;

          if (leaderboard.length === 0) {
            container.innerHTML = `<div class="t3-hud-tab-view"><div class="t3-hud-empty">${escapeHtml(t("emptyModels"))}</div></div>`;
            return;
          }

          const rows = leaderboard
            .map((item) => {
              const ttftPart =
                item.avgTtftMs !== null ? ` · TTFT ${Engine.formatTtft(item.avgTtftMs)}` : "";
              const meta = t("modelMeta", {
                turns: item.turns,
                tokens: Engine.formatTokens(item.totalTokens),
                peak: Engine.formatTps(item.peakTps),
              });
              return `
                <div class="t3-hud-row">
                  <div class="t3-hud-row-left">
                    <span class="t3-hud-row-name">${escapeHtml(item.model)}</span>
                    <span class="t3-hud-row-meta">${escapeHtml(meta)}${escapeHtml(ttftPart)}</span>
                  </div>
                  <div class="t3-hud-row-right t3-hud-metric t3-hud-strong">${Engine.formatTps(item.avgTps)} tok/s</div>
                </div>
              `;
            })
            .join("");

          container.innerHTML = `
            <div class="t3-hud-tab-view">
              <div class="t3-hud-section-title" style="margin-top:0">
                <span>${escapeHtml(t("modelHistoryTitle"))}</span>
                <button type="button" class="t3-hud-link-btn" data-action="clear-history">${escapeHtml(t("clear"))}</button>
              </div>
              <div class="t3-hud-list">${rows}</div>
            </div>
          `;

          const clearBtn = container.querySelector('[data-action="clear-history"]');
          if (clearBtn) {
            clearBtn.addEventListener("click", () => {
              store.clearHistory();
            });
          }
        },
      });

      return {
        dispose() {
          if (tickTimer) {
            clearInterval(tickTimer);
            tickTimer = null;
          }
          unsubStore();
        },
      };
    },
  });
})();
