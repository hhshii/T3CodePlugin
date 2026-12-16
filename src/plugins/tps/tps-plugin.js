/**
 * T3CodePlugin — Built-in TPS Monitor plugin (`src/plugins/tps`).
 *
 * Registers with `globalThis.T3CodePlugin`, consumes RPC frames from the shared
 * plugin host WebSocket tap, follows T3 Code's UI language automatically, and
 * renders the native-themed TPS HUD with interruptible GPU-composited motion.
 */
(function registerTpsPlugin() {
  "use strict";

  const Host = globalThis.T3CodePlugin;
  const Engine = globalThis.T3TpsEngine;
  if (!Host || !Engine) {
    console.warn("[T3CodePlugin/tps] Missing T3CodePlugin host or T3TpsEngine; skipped.");
    return;
  }

  const POSITION_STORAGE_KEY = "t3code-plugin:tps:position:v1";

  const MESSAGES = {
    en: {
      panelTitle: "TPS Monitor",
      tabCurrent: "Current",
      tabModels: "Models",
      tabPlugins: "Plugins",
      footerHint: "Option+T toggle · Drag to move",
      resetPos: "Reset pos",
      pillTooltip: "Click for TPS breakdown · Drag to reposition · Double-click to reset",
      badgeWaiting: "waiting",
      badgeTool: "tool",
      badgeEst: "est",
      badgeActive: "active",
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
      pluginsTitle: "T3CodePlugin ({count})",
      languageLabel: "Language",
      languageDesc: "Syncs automatically with T3 Code",
      followT3: "Follow T3 ({locale})",
      enable: "Enable",
      disable: "Disable",
      pluginTpsDesc: "Real-time & post-turn TPS, TTFT, tool-wait exclusion, and model history.",
    },
    zh: {
      panelTitle: "TPS 监控",
      tabCurrent: "当前",
      tabModels: "模型",
      tabPlugins: "插件",
      footerHint: "Option+T 显隐 · 拖动移动",
      resetPos: "复位",
      pillTooltip: "点击查看 TPS 详情 · 拖动调整位置 · 双击复位",
      badgeWaiting: "等待首字",
      badgeTool: "工具中",
      badgeEst: "估算",
      badgeActive: "运行中",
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
      pluginsTitle: "T3CodePlugin ({count})",
      languageLabel: "界面语言",
      languageDesc: "默认自动跟随 T3 Code 语言",
      followT3: "跟随 T3 ({locale})",
      enable: "启用",
      disable: "停用",
      pluginTpsDesc: "实时与精确 TPS、首字耗时 (TTFT)、工具耗时扣除与模型速度历史。",
    },
    "zh-TW": {
      panelTitle: "TPS 監控",
      tabCurrent: "目前",
      tabModels: "模型",
      tabPlugins: "外掛",
      footerHint: "Option+T 顯隱 · 拖曳移動",
      resetPos: "重設位置",
      pillTooltip: "點擊檢視 TPS 詳情 · 拖曳調整位置 · 雙擊重設",
      badgeWaiting: "等待首字",
      badgeTool: "工具中",
      badgeEst: "估算",
      badgeActive: "啟用中",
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
      pluginsTitle: "T3CodePlugin ({count})",
      languageLabel: "介面語言",
      languageDesc: "預設自動跟隨 T3 Code 語言",
      followT3: "跟隨 T3 ({locale})",
      enable: "啟用",
      disable: "停用",
      pluginTpsDesc: "即時與精確 TPS、首字耗時 (TTFT)、工具耗時扣除與模型速度歷史。",
    },
    ja: {
      panelTitle: "TPS モニター",
      tabCurrent: "現在",
      tabModels: "モデル",
      tabPlugins: "プラグイン",
      footerHint: "Option+T 表示切替 · ドラッグ移動",
      resetPos: "位置リセット",
      pillTooltip: "クリックで詳細表示 · ドラッグで移動 · ダブルクリックでリセット",
      badgeWaiting: "待機中",
      badgeTool: "ツール",
      badgeEst: "推定",
      badgeActive: "有効",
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
      pluginsTitle: "T3CodePlugin ({count})",
      languageLabel: "表示言語",
      languageDesc: "T3 Code の言語設定に自動追従",
      followT3: "T3 に合わせる ({locale})",
      enable: "有効化",
      disable: "無効化",
      pluginTpsDesc: "リアルタイム/確定 TPS、TTFT、ツール待機除外、モデル別速度履歴。",
    },
    ko: {
      panelTitle: "TPS 모니터",
      tabCurrent: "현재",
      tabModels: "모델",
      tabPlugins: "플러그인",
      footerHint: "Option+T 표시 전환 · 드래그 이동",
      resetPos: "위치 초기화",
      pillTooltip: "클릭하여 상세 보기 · 드래그로 이동 · 더블클릭으로 초기화",
      badgeWaiting: "대기 중",
      badgeTool: "도구",
      badgeEst: "추정",
      badgeActive: "활성",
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
      pluginsTitle: "T3CodePlugin ({count})",
      languageLabel: "언어",
      languageDesc: "T3 Code 언어 설정을 자동으로 따름",
      followT3: "T3 설정 따름 ({locale})",
      enable: "활성화",
      disable: "비활성화",
      pluginTpsDesc: "실시간/정확한 TPS, TTFT, 도구 대기 제외 및 모델별 속도 기록.",
    },
  };

  const LOCALE_OPTIONS = [
    { value: "auto", labelKey: "followT3" },
    { value: "zh", label: "简体中文" },
    { value: "zh-TW", label: "繁體中文" },
    { value: "en", label: "English" },
    { value: "ja", label: "日本語" },
    { value: "ko", label: "한국어" },
  ];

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
    version: "0.1.0",
    description: "Real-time & post-turn tokens/sec, TTFT, tool-wait exclusion, and per-model speed history.",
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

      let rootEl = null;
      let tickTimer = null;
      let unsubStore = null;
      let unsubRegistry = null;
      let unsubLocale = null;
      let onOutsidePointerDown = null;
      let onKeyDown = null;
      let onResize = null;

      function cleanupUi() {
        if (tickTimer) {
          clearInterval(tickTimer);
          tickTimer = null;
        }
        if (unsubStore) {
          unsubStore();
          unsubStore = null;
        }
        if (unsubRegistry) {
          unsubRegistry();
          unsubRegistry = null;
        }
        if (unsubLocale) {
          unsubLocale();
          unsubLocale = null;
        }
        if (onOutsidePointerDown) {
          document.removeEventListener("pointerdown", onOutsidePointerDown);
          onOutsidePointerDown = null;
        }
        if (onKeyDown) {
          document.removeEventListener("keydown", onKeyDown);
          onKeyDown = null;
        }
        if (onResize) {
          window.removeEventListener("resize", onResize);
          onResize = null;
        }
        if (rootEl && rootEl.parentNode) {
          rootEl.parentNode.removeChild(rootEl);
        }
        rootEl = null;
      }

      function mountUi() {
        if (document.getElementById("t3-tps-root")) return;

        const root = document.createElement("div");
        root.id = "t3-tps-root";
        root.innerHTML = `
          <div class="t3-tps-panel" data-align="bottom-right" role="dialog" aria-label="T3CodePlugin">
            <div class="t3-tps-panel-header">
              <div class="t3-tps-panel-title">
                <span>⚡ <span data-i18n="panelTitle"></span></span>
              </div>
              <div class="t3-tps-tabs" role="tablist">
                <span class="t3-tps-tab-indicator" aria-hidden="true"></span>
                <button type="button" class="t3-tps-tab is-active" data-tab="thread" role="tab" aria-selected="true" data-i18n="tabCurrent"></button>
                <button type="button" class="t3-tps-tab" data-tab="models" role="tab" aria-selected="false" data-i18n="tabModels"></button>
                <button type="button" class="t3-tps-tab" data-tab="plugins" role="tab" aria-selected="false" data-i18n="tabPlugins"></button>
              </div>
            </div>
            <div class="t3-tps-panel-body"></div>
            <div class="t3-tps-panel-footer">
              <span data-i18n="footerHint"></span>
              <button type="button" class="t3-tps-link-btn" data-action="reset-pos" data-i18n="resetPos"></button>
            </div>
          </div>
          <button type="button" class="t3-tps-pill" aria-expanded="false">
            <span class="t3-tps-dot"></span>
            <span class="t3-tps-pill-content">⚡ TPS</span>
          </button>
        `;

        document.body.appendChild(root);
        rootEl = root;

        const panel = root.querySelector(".t3-tps-panel");
        const panelBody = root.querySelector(".t3-tps-panel-body");
        const pill = root.querySelector(".t3-tps-pill");
        const dot = root.querySelector(".t3-tps-dot");
        const pillContent = root.querySelector(".t3-tps-pill-content");
        const tabIndicator = root.querySelector(".t3-tps-tab-indicator");
        const tabs = [...root.querySelectorAll(".t3-tps-tab")];
        const resetPosBtn = root.querySelector('[data-action="reset-pos"]');
        const staticI18nNodes = [...root.querySelectorAll("[data-i18n]")];

        let isOpen = false;
        let activeTab = "thread";
        let mountedTab = null;
        let mountedThreadHasTurn = false;
        let lastModelsSig = "";
        let lastPluginsSig = "";
        let lastPillHtml = "";

        function updatePanelAlignment() {
          const rect = pill.getBoundingClientRect();
          const openDown = rect.top < 390 && window.innerHeight - rect.bottom > rect.top;
          const alignLeft = rect.left < 380 && window.innerWidth - rect.left > rect.right;
          const vertical = openDown ? "top" : "bottom";
          const horizontal = alignLeft ? "left" : "right";
          panel.dataset.align = `${vertical}-${horizontal}`;
        }

        function updateTabIndicator(immediate = false) {
          const activeBtn = tabs.find((btn) => btn.dataset.tab === activeTab);
          if (!activeBtn || !tabIndicator) return;
          const width = activeBtn.offsetWidth;
          const left = activeBtn.offsetLeft;
          if (width === 0) return;

          if (immediate) {
            tabIndicator.style.transition = "none";
          }
          tabIndicator.style.width = `${width}px`;
          tabIndicator.style.transform = `translate3d(${left}px, 0, 0)`;
          if (immediate) {
            // Force style flush so subsequent transitions glide smoothly
            void tabIndicator.offsetWidth;
            tabIndicator.style.transition = "";
          }
        }

        function syncStaticLabels() {
          for (const node of staticI18nNodes) {
            const nextText = t(node.dataset.i18n);
            if (node.textContent !== nextText) {
              node.textContent = nextText;
            }
          }
          pill.title = t("pillTooltip");
          panel.setAttribute("aria-label", `T3CodePlugin — ${t("panelTitle")}`);
          if (isOpen) {
            requestAnimationFrame(() => updateTabIndicator(false));
          }
        }

        function applyPosition(pos) {
          if (!pos) {
            root.style.left = "";
            root.style.top = "";
            root.style.right = "16px";
            root.style.bottom = "14px";
            updatePanelAlignment();
            return;
          }
          const maxX = Math.max(8, window.innerWidth - 120);
          const maxY = Math.max(8, window.innerHeight - 40);
          const x = Math.min(Math.max(8, pos.x), maxX);
          const y = Math.min(Math.max(8, pos.y), maxY);
          root.style.right = "auto";
          root.style.bottom = "auto";
          root.style.left = `${x}px`;
          root.style.top = `${y}px`;
          updatePanelAlignment();
        }

        try {
          const savedPos = JSON.parse(ctx.storage?.getItem(POSITION_STORAGE_KEY) || "null");
          if (savedPos && Number.isFinite(savedPos.x) && Number.isFinite(savedPos.y)) {
            applyPosition(savedPos);
          }
        } catch {
          // Ignore storage errors
        }

        function setPanelOpen(nextOpen) {
          if (isOpen === nextOpen) return;
          isOpen = nextOpen;
          if (isOpen) {
            updatePanelAlignment();
            mountedTab = null; // Force fresh tab view on open
            render({ forcePanelMount: true });
            panel.classList.add("is-open");
            pill.setAttribute("aria-expanded", "true");
            requestAnimationFrame(() => updateTabIndicator(true));
          } else {
            panel.classList.remove("is-open");
            pill.setAttribute("aria-expanded", "false");
          }
        }

        let dragState = null;
        pill.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          const rect = root.getBoundingClientRect();
          dragState = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originX: rect.left,
            originY: rect.top,
            moved: false,
          };
          pill.setPointerCapture(e.pointerId);
        });

        pill.addEventListener("pointermove", (e) => {
          if (!dragState || e.pointerId !== dragState.pointerId) return;
          const dx = e.clientX - dragState.startX;
          const dy = e.clientY - dragState.startY;
          if (!dragState.moved && Math.hypot(dx, dy) > 5) {
            dragState.moved = true;
            root.classList.add("is-dragging");
          }
          if (dragState.moved) {
            applyPosition({ x: dragState.originX + dx, y: dragState.originY + dy });
          }
        });

        function finishPointer(e, cancelled) {
          if (!dragState || e.pointerId !== dragState.pointerId) return;
          const wasDrag = dragState.moved;
          dragState = null;
          root.classList.remove("is-dragging");
          if (wasDrag) {
            const rect = root.getBoundingClientRect();
            updatePanelAlignment();
            try {
              ctx.storage?.setItem(
                POSITION_STORAGE_KEY,
                JSON.stringify({ x: Math.round(rect.left), y: Math.round(rect.top) })
              );
            } catch {
              // Ignore storage errors
            }
          } else if (!cancelled) {
            setPanelOpen(!isOpen);
          }
        }

        pill.addEventListener("pointerup", (e) => finishPointer(e, false));
        pill.addEventListener("pointercancel", (e) => finishPointer(e, true));

        pill.addEventListener("dblclick", (e) => {
          e.preventDefault();
          applyPosition(null);
          try {
            ctx.storage?.removeItem(POSITION_STORAGE_KEY);
          } catch {
            // Ignore
          }
        });

        resetPosBtn.addEventListener("click", () => {
          applyPosition(null);
          try {
            ctx.storage?.removeItem(POSITION_STORAGE_KEY);
          } catch {
            // Ignore
          }
        });

        for (const tab of tabs) {
          tab.addEventListener("click", () => {
            if (activeTab === tab.dataset.tab) return;
            activeTab = tab.dataset.tab;
            for (const el of tabs) {
              const selected = el === tab;
              el.classList.toggle("is-active", selected);
              el.setAttribute("aria-selected", String(selected));
            }
            updateTabIndicator(false);
            render({ forcePanelMount: true });
          });
        }

        onOutsidePointerDown = (e) => {
          if (!isOpen) return;
          if (!root.contains(e.target)) {
            setPanelOpen(false);
          }
        };
        document.addEventListener("pointerdown", onOutsidePointerDown);

        onKeyDown = (e) => {
          if (e.key === "Escape" && isOpen) {
            e.preventDefault();
            setPanelOpen(false);
            return;
          }
          if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === "KeyT") {
            e.preventDefault();
            const willHide = !root.classList.contains("t3-tps-hidden");
            if (willHide && isOpen) setPanelOpen(false);
            root.classList.toggle("t3-tps-hidden", willHide);
          }
        };
        document.addEventListener("keydown", onKeyDown);

        onResize = () => {
          if (isOpen) {
            updatePanelAlignment();
            updateTabIndicator(true);
          }
        };
        window.addEventListener("resize", onResize);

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
                <div class="t3-tps-row">
                  <div class="t3-tps-row-left">
                    <span class="t3-tps-row-name">#${item.ordinal || 1} · ${escapeHtml(item.model)}</span>
                    <span class="t3-tps-row-meta">${Engine.formatTokens(item.outputTokens)} tok · ${escapeHtml(statusNote)}${escapeHtml(ttftNote)}${escapeHtml(toolNote)}</span>
                  </div>
                  <div class="t3-tps-row-right t3-tps-metric t3-tps-speed">${speed}</div>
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

        function renderThreadTab(summary, forceMount) {
          const turn = summary.currentTurn;
          const hasTurn = Boolean(turn);

          if (!hasTurn) {
            if (forceMount || mountedTab !== "thread" || mountedThreadHasTurn) {
              panelBody.innerHTML = `<div class="t3-tps-tab-view"><div class="t3-tps-empty">${escapeHtml(t("emptyThread"))}</div></div>`;
              mountedTab = "thread";
              mountedThreadHasTurn = false;
            }
            return;
          }

          const m = buildThreadMetrics(summary);

          if (forceMount || mountedTab !== "thread" || !mountedThreadHasTurn) {
            panelBody.innerHTML = `
              <div class="t3-tps-tab-view">
                <div class="t3-tps-grid">
                  <div class="t3-tps-stat">
                    <div class="t3-tps-stat-label" data-slot="genSpeedLabel">${escapeHtml(m.genSpeedLabel)}</div>
                    <div class="t3-tps-stat-value"><span data-slot="genTpsLabel">${escapeHtml(m.genTpsLabel)}</span> <span class="t3-tps-stat-unit">tok/s</span></div>
                    <div class="t3-tps-stat-sub" data-slot="genSpeedSub">${escapeHtml(m.genSpeedSub)}</div>
                  </div>
                  <div class="t3-tps-stat">
                    <div class="t3-tps-stat-label" data-slot="ttftTitle">${escapeHtml(m.ttftTitle)}</div>
                    <div class="t3-tps-stat-value" data-slot="ttftLabel">${escapeHtml(m.ttftLabel)}</div>
                    <div class="t3-tps-stat-sub" data-slot="ttftSub">${escapeHtml(m.ttftSub)}</div>
                  </div>
                  <div class="t3-tps-stat">
                    <div class="t3-tps-stat-label" data-slot="wallSpeedTitle">${escapeHtml(m.wallSpeedTitle)}</div>
                    <div class="t3-tps-stat-value"><span data-slot="wallTpsLabel">${escapeHtml(m.wallTpsLabel)}</span> <span class="t3-tps-stat-unit">tok/s</span></div>
                    <div class="t3-tps-stat-sub" data-slot="wallSub">${escapeHtml(m.wallSub)}</div>
                  </div>
                  <div class="t3-tps-stat">
                    <div class="t3-tps-stat-label" data-slot="outputTokensTitle">${escapeHtml(m.outputTokensTitle)}</div>
                    <div class="t3-tps-stat-value" data-slot="outputTokensValue">${escapeHtml(m.outputTokensValue)}</div>
                    <div class="t3-tps-stat-sub" data-slot="reasoningSub">${escapeHtml(m.reasoningSub)}</div>
                  </div>
                  <div class="t3-tps-stat">
                    <div class="t3-tps-stat-label" data-slot="genTimeTitle">${escapeHtml(m.genTimeTitle)}</div>
                    <div class="t3-tps-stat-value" data-slot="genTimeValue">${escapeHtml(m.genTimeValue)}</div>
                    <div class="t3-tps-stat-sub" data-slot="genTimeSub">${escapeHtml(m.genTimeSub)}</div>
                  </div>
                  <div class="t3-tps-stat">
                    <div class="t3-tps-stat-label" data-slot="toolWaitTitle">${escapeHtml(m.toolWaitTitle)}</div>
                    <div class="t3-tps-stat-value" data-slot="toolWaitValue">${escapeHtml(m.toolWaitValue)}</div>
                    <div class="t3-tps-stat-sub" data-slot="toolSub">${escapeHtml(m.toolSub)}</div>
                  </div>
                </div>
                <div class="t3-tps-section-title">
                  <span data-slot="turnsHeader">${escapeHtml(m.turnsHeader)}</span>
                  <span class="t3-tps-muted" data-slot="turnsModel">${escapeHtml(m.turnsModel)}</span>
                </div>
                <div class="t3-tps-list" data-slot="turnsList">${m.recentTurnsHtml}</div>
              </div>
            `;
            mountedTab = "thread";
            mountedThreadHasTurn = true;
            return;
          }

          // Smooth in-place patching during live 200ms ticks (preserves hover & avoids animation replay)
          const setSlot = (name, value) => {
            const el = panelBody.querySelector(`[data-slot="${name}"]`);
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

          const turnsList = panelBody.querySelector('[data-slot="turnsList"]');
          if (turnsList && turnsList.innerHTML !== m.recentTurnsHtml) {
            turnsList.innerHTML = m.recentTurnsHtml;
          }
        }

        function renderModelsTab(forceMount) {
          const leaderboard = store.getModelLeaderboard();
          const sig = JSON.stringify([ctx.getLocale(), leaderboard]);
          if (!forceMount && mountedTab === "models" && sig === lastModelsSig) {
            return;
          }
          lastModelsSig = sig;
          mountedTab = "models";

          if (leaderboard.length === 0) {
            panelBody.innerHTML = `<div class="t3-tps-tab-view"><div class="t3-tps-empty">${escapeHtml(t("emptyModels"))}</div></div>`;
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
              <div class="t3-tps-row">
                <div class="t3-tps-row-left">
                  <span class="t3-tps-row-name">${escapeHtml(item.model)}</span>
                  <span class="t3-tps-row-meta">${escapeHtml(meta)}${escapeHtml(ttftPart)}</span>
                </div>
                <div class="t3-tps-row-right t3-tps-metric t3-tps-speed">${Engine.formatTps(item.avgTps)} tok/s</div>
              </div>
            `;
            })
            .join("");

          panelBody.innerHTML = `
            <div class="t3-tps-tab-view">
              <div class="t3-tps-section-title" style="margin-top:0">
                <span>${escapeHtml(t("modelHistoryTitle"))}</span>
                <button type="button" class="t3-tps-link-btn" data-action="clear-history">${escapeHtml(t("clear"))}</button>
              </div>
              <div class="t3-tps-list">${rows}</div>
            </div>
          `;

          const clearBtn = panelBody.querySelector('[data-action="clear-history"]');
          if (clearBtn) {
            clearBtn.addEventListener("click", () => {
              store.clearHistory();
            });
          }
        }

        function renderPluginsTab(forceMount) {
          const list = ctx.host.listPlugins();
          const currentPref = ctx.getLocalePreference();
          const detected = ctx.getDetectedLocale();
          const sig = JSON.stringify([ctx.getLocale(), currentPref, detected, list]);
          if (!forceMount && mountedTab === "plugins" && sig === lastPluginsSig) {
            return;
          }
          lastPluginsSig = sig;
          mountedTab = "plugins";

          const localeOptionsHtml = LOCALE_OPTIONS.map((opt) => {
            const label = opt.labelKey ? t(opt.labelKey, { locale: detected }) : opt.label;
            const selected = currentPref === opt.value ? " selected" : "";
            return `<option value="${escapeHtml(opt.value)}"${selected}>${escapeHtml(label)}</option>`;
          }).join("");

          const rows = list
            .map((p) => {
              const displayName = p.id === "tps" ? t("panelTitle") : p.name;
              const displayDesc = p.id === "tps" ? t("pluginTpsDesc") : p.description;
              return `
              <div class="t3-tps-row">
                <div class="t3-tps-row-left">
                  <span class="t3-tps-row-name">${escapeHtml(displayName)} <span class="t3-tps-muted" style="font-weight:400">v${escapeHtml(p.version)}</span></span>
                  <span class="t3-tps-row-meta">${escapeHtml(displayDesc)}</span>
                </div>
                <div class="t3-tps-row-right">
                  ${
                    p.id === "tps"
                      ? `<span class="t3-tps-badge">${escapeHtml(t("badgeActive"))}</span>`
                      : `<button type="button" class="t3-tps-link-btn" data-toggle-plugin="${escapeHtml(p.id)}">${escapeHtml(p.enabled ? t("disable") : t("enable"))}</button>`
                  }
                </div>
              </div>
            `;
            })
            .join("");

          panelBody.innerHTML = `
            <div class="t3-tps-tab-view">
              <div class="t3-tps-row" style="margin-bottom:10px">
                <div class="t3-tps-row-left">
                  <span class="t3-tps-row-name">${escapeHtml(t("languageLabel"))}</span>
                  <span class="t3-tps-row-meta">${escapeHtml(t("languageDesc"))}</span>
                </div>
                <div class="t3-tps-row-right">
                  <select class="t3-tps-select" data-action="select-locale" aria-label="${escapeHtml(t("languageLabel"))}">
                    ${localeOptionsHtml}
                  </select>
                </div>
              </div>
              <div class="t3-tps-section-title">
                <span>${escapeHtml(t("pluginsTitle", { count: list.length }))}</span>
                <span class="t3-tps-muted">v${escapeHtml(ctx.host.version)}</span>
              </div>
              <div class="t3-tps-list">${rows}</div>
            </div>
          `;

          const localeSelect = panelBody.querySelector('[data-action="select-locale"]');
          if (localeSelect) {
            localeSelect.addEventListener("change", () => {
              ctx.setLocalePreference(localeSelect.value);
            });
          }
          for (const btn of panelBody.querySelectorAll("[data-toggle-plugin]")) {
            btn.addEventListener("click", () => {
              const targetId = btn.dataset.togglePlugin;
              ctx.host.setEnabled(targetId, !ctx.host.isEnabled(targetId));
            });
          }
        }

        function updateTickLoop(isRunning) {
          if (isRunning && !tickTimer) {
            tickTimer = setInterval(() => render({ forcePanelMount: false }), 200);
          } else if (!isRunning && tickTimer) {
            clearInterval(tickTimer);
            tickTimer = null;
          }
        }

        function render(opts = {}) {
          const forcePanelMount = Boolean(opts.forcePanelMount);
          syncStaticLabels();
          const summary = store.getThreadSummary();
          const turn = summary.currentTurn;

          updateTickLoop(Boolean(turn && turn.isRunning));

          dot.classList.remove("is-running", "is-tool");
          if (turn?.waitingOnTool) {
            dot.classList.add("is-tool");
          } else if (turn?.isRunning) {
            dot.classList.add("is-running");
          }

          let nextPillHtml;
          if (!turn) {
            nextPillHtml = `<span class="t3-tps-metric t3-tps-muted">⚡ TPS</span>`;
          } else if (turn.ttftPending) {
            const waitText = Engine.formatTtft(turn.liveTtftMs);
            nextPillHtml = `
              <span class="t3-tps-model">${escapeHtml(turn.model)}</span>
              <span class="t3-tps-sep">·</span>
              <span class="t3-tps-metric t3-tps-speed">TTFT ${waitText}…</span>
              <span class="t3-tps-badge">${escapeHtml(t("badgeWaiting"))}</span>
            `;
          } else {
            const prefix = turn.isEstimated ? "~" : "";
            const speedText =
              turn.displayTps > 0 ? `${prefix}${Engine.formatTps(turn.displayTps)} tok/s` : "-- tok/s";
            const tokensText = `${prefix}${Engine.formatTokens(turn.outputTokens)} tok`;
            const durText = Engine.formatDuration(turn.genMs);
            const ttftHtml =
              turn.liveTtftMs !== null
                ? `<span class="t3-tps-sep">·</span><span class="t3-tps-metric t3-tps-muted">TTFT ${Engine.formatTtft(turn.liveTtftMs)}</span>`
                : "";
            const badgeHtml = turn.waitingOnTool
              ? `<span class="t3-tps-badge">${escapeHtml(t("badgeTool"))}</span>`
              : turn.isEstimated
                ? `<span class="t3-tps-badge">${escapeHtml(t("badgeEst"))}</span>`
                : "";

            nextPillHtml = `
              <span class="t3-tps-model">${escapeHtml(turn.model)}</span>
              <span class="t3-tps-sep">·</span>
              <span class="t3-tps-metric t3-tps-speed">⚡ ${speedText}</span>
              ${badgeHtml}
              ${ttftHtml}
              <span class="t3-tps-sep">·</span>
              <span class="t3-tps-metric t3-tps-muted">${tokensText}</span>
              <span class="t3-tps-sep">·</span>
              <span class="t3-tps-metric t3-tps-muted">${durText}</span>
            `;
          }

          if (nextPillHtml !== lastPillHtml) {
            pillContent.innerHTML = nextPillHtml;
            lastPillHtml = nextPillHtml;
          }

          if (isOpen) {
            if (activeTab === "models") {
              renderModelsTab(forcePanelMount);
            } else if (activeTab === "plugins") {
              renderPluginsTab(forcePanelMount);
            } else {
              renderThreadTab(summary, forcePanelMount);
            }
          }
        }

        unsubStore = store.subscribe(() => render({ forcePanelMount: false }));
        unsubRegistry = ctx.host.subscribeRegistry(() => render({ forcePanelMount: false }));
        unsubLocale = ctx.onLocaleChange(() => render({ forcePanelMount: false }));
        render({ forcePanelMount: false });
      }

      ctx.onDomReady(mountUi);

      return {
        dispose() {
          cleanupUi();
        },
      };
    },
  });
})();
