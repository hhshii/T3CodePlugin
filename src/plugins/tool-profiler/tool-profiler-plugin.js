/**
 * T3CodePlugin — Built-in Tool Profiler plugin (`src/plugins/tool-profiler`).
 *
 * Visualizes per-turn Model vs. Tool vs. Human-Wait time splits, concurrent
 * tool waterfall timelines, parallelism savings, and slowest tool rankings
 * across the current turn, current thread, and persistent session history.
 */
(function registerToolProfilerPlugin() {
  "use strict";

  const Host = globalThis.T3CodePlugin;
  const Engine = globalThis.T3ToolProfilerEngine;
  if (!Host || !Engine) {
    console.warn("[T3CodePlugin/tool-profiler] Missing T3CodePlugin host or T3ToolProfilerEngine; skipped.");
    return;
  }

  const MESSAGES = {
    en: {
      panelTitle: "Tool Profiler",
      tabTools: "Tools",
      pillIdle: "Tools",
      pillRunning: "{count} running",
      pillHuman: "Wait",
      pillCalls: "{count} tools",
      pillErr: "{count} err",
      scopeTurn: "Turn",
      scopeThread: "Thread",
      scopeHistory: "History",
      viewWaterfall: "Timeline",
      viewRank: "Ranking",
      clear: "Clear",
      emptyTurn: "No tool calls observed in this turn yet.",
      emptyThread: "No tool calls observed in this thread yet.",
      emptyHistory: "Completed tool calls across sessions will be aggregated here.",
      timeSplit: "Time Split (Wall {duration})",
      parallelSaved: "Parallel saved {duration}",
      legendModel: "Model",
      legendTool: "Tools",
      legendHuman: "Human",
      statToolTime: "Tool Time",
      statToolTimeSub: "Cumul. {duration}",
      statNoOverlap: "Sequential wall time",
      statCalls: "Tool Calls",
      statCallsSub: "{failed} failed",
      statAllOk: "All succeeded",
      statSlowest: "Slowest Call",
      statNone: "None",
      statHumanWait: "Human Wait",
      statHumanSub: "{count} prompt(s)",
      statNoHuman: "No approvals/prompts",
      statTotalCalls: "Total Calls",
      statFailureRate: "Failure Rate",
      statFailureSub: "{failed} of {total}",
      statCumulTime: "Total Tool Time",
      statAvgCall: "Avg {duration}/call",
      sectionWaterfall: "Execution Waterfall ({count})",
      sectionRanking: "Tool Breakdown ({count})",
      sectionSlowest: "Slowest Calls",
      badgeRunning: "running",
      badgeFailed: "failed",
      badgeDeclined: "declined",
      badgeStopped: "stopped",
      rankMeta: "{calls}× · avg {avg} · max {max}",
      rankFailMeta: " · {failed} err",
      exitCode: "exit {code}",
    },
    zh: {
      panelTitle: "工具耗时分析",
      tabTools: "工具",
      pillIdle: "工具",
      pillRunning: "{count} 运行中",
      pillHuman: "待确认",
      pillCalls: "{count} 次工具",
      pillErr: "{count} 失败",
      scopeTurn: "本轮",
      scopeThread: "本会话",
      scopeHistory: "历史",
      viewWaterfall: "瀑布图",
      viewRank: "排行",
      clear: "清空",
      emptyTurn: "当前轮次暂无工具调用记录。",
      emptyThread: "当前会话暂无工具调用记录。",
      emptyHistory: "跨会话完成的工具调用耗时将按工具聚合在这里。",
      timeSplit: "耗时占比（总计 {duration}）",
      parallelSaved: "并行节省 {duration}",
      legendModel: "模型",
      legendTool: "工具",
      legendHuman: "人工等待",
      statToolTime: "工具墙钟耗时",
      statToolTimeSub: "累计 {duration}",
      statNoOverlap: "串行执行耗时",
      statCalls: "工具调用数",
      statCallsSub: "{failed} 次失败",
      statAllOk: "全部成功",
      statSlowest: "最慢单次",
      statNone: "暂无",
      statHumanWait: "人工等待耗时",
      statHumanSub: "{count} 次审批/输入",
      statNoHuman: "无审批或输入等待",
      statTotalCalls: "总调用次数",
      statFailureRate: "失败率",
      statFailureSub: "{failed} / {total} 次",
      statCumulTime: "累计工具耗时",
      statAvgCall: "平均 {duration}/次",
      sectionWaterfall: "执行瀑布时间轴 ({count})",
      sectionRanking: "按工具耗时排行 ({count})",
      sectionSlowest: "最慢单次调用",
      badgeRunning: "运行中",
      badgeFailed: "失败",
      badgeDeclined: "已拒绝",
      badgeStopped: "已中断",
      rankMeta: "{calls} 次 · 均 {avg} · 最慢 {max}",
      rankFailMeta: " · {failed} 失败",
      exitCode: "退出码 {code}",
    },
    "zh-TW": {
      panelTitle: "工具耗時分析",
      tabTools: "工具",
      pillIdle: "工具",
      pillRunning: "{count} 執行中",
      pillHuman: "待確認",
      pillCalls: "{count} 次工具",
      pillErr: "{count} 失敗",
      scopeTurn: "本輪",
      scopeThread: "本對話",
      scopeHistory: "歷史",
      viewWaterfall: "瀑布圖",
      viewRank: "排行",
      clear: "清除",
      emptyTurn: "目前輪次尚無工具呼叫紀錄。",
      emptyThread: "目前對話尚無工具呼叫紀錄。",
      emptyHistory: "跨對話完成的工具呼叫耗時將依工具彙整於此。",
      timeSplit: "耗時佔比（總計 {duration}）",
      parallelSaved: "並行節省 {duration}",
      legendModel: "模型",
      legendTool: "工具",
      legendHuman: "人工等待",
      statToolTime: "工具牆鐘耗時",
      statToolTimeSub: "累計 {duration}",
      statNoOverlap: "循序執行耗時",
      statCalls: "工具呼叫數",
      statCallsSub: "{failed} 次失敗",
      statAllOk: "全部成功",
      statSlowest: "最慢單次",
      statNone: "尚無",
      statHumanWait: "人工等待耗時",
      statHumanSub: "{count} 次核准/輸入",
      statNoHuman: "無核准或輸入等待",
      statTotalCalls: "總呼叫次數",
      statFailureRate: "失敗率",
      statFailureSub: "{failed} / {total} 次",
      statCumulTime: "累計工具耗時",
      statAvgCall: "平均 {duration}/次",
      sectionWaterfall: "執行瀑布時間軸 ({count})",
      sectionRanking: "依工具耗時排行 ({count})",
      sectionSlowest: "最慢單次呼叫",
      badgeRunning: "執行中",
      badgeFailed: "失敗",
      badgeDeclined: "已拒絕",
      badgeStopped: "已中斷",
      rankMeta: "{calls} 次 · 均 {avg} · 最慢 {max}",
      rankFailMeta: " · {failed} 失敗",
      exitCode: "退出碼 {code}",
    },
    ja: {
      panelTitle: "ツール時間分析",
      tabTools: "ツール",
      pillIdle: "ツール",
      pillRunning: "{count} 実行中",
      pillHuman: "承認待ち",
      pillCalls: "{count} ツール",
      pillErr: "{count} 失敗",
      scopeTurn: "ターン",
      scopeThread: "スレッド",
      scopeHistory: "履歴",
      viewWaterfall: "タイムライン",
      viewRank: "ランキング",
      clear: "クリア",
      emptyTurn: "このターンではまだツール呼び出しがありません。",
      emptyThread: "このスレッドではまだツール呼び出しがありません。",
      emptyHistory: "完了したツール呼び出しはここに集計されます。",
      timeSplit: "時間内訳（合計 {duration}）",
      parallelSaved: "並列短縮 {duration}",
      legendModel: "モデル",
      legendTool: "ツール",
      legendHuman: "ユーザー待ち",
      statToolTime: "ツール時間",
      statToolTimeSub: "延べ {duration}",
      statNoOverlap: "逐次実行時間",
      statCalls: "呼び出し数",
      statCallsSub: "{failed} 件失敗",
      statAllOk: "すべて成功",
      statSlowest: "最遅呼び出し",
      statNone: "なし",
      statHumanWait: "ユーザー待ち",
      statHumanSub: "{count} 件の承認/入力",
      statNoHuman: "待ちなし",
      statTotalCalls: "総呼び出し数",
      statFailureRate: "失敗率",
      statFailureSub: "{failed} / {total}",
      statCumulTime: "累計ツール時間",
      statAvgCall: "平均 {duration}/回",
      sectionWaterfall: "実行タイムライン ({count})",
      sectionRanking: "ツール別内訳 ({count})",
      sectionSlowest: "最遅呼び出し",
      badgeRunning: "実行中",
      badgeFailed: "失敗",
      badgeDeclined: "拒否",
      badgeStopped: "中断",
      rankMeta: "{calls}回 · 平均 {avg} · 最大 {max}",
      rankFailMeta: " · {failed} 失敗",
      exitCode: "exit {code}",
    },
    ko: {
      panelTitle: "도구 시간 분석",
      tabTools: "도구",
      pillIdle: "도구",
      pillRunning: "{count} 실행 중",
      pillHuman: "승인 대기",
      pillCalls: "도구 {count}회",
      pillErr: "{count} 실패",
      scopeTurn: "턴",
      scopeThread: "스레드",
      scopeHistory: "기록",
      viewWaterfall: "타임라인",
      viewRank: "순위",
      clear: "지우기",
      emptyTurn: "현재 턴에 기록된 도구 호출이 없습니다.",
      emptyThread: "현재 스레드에 기록된 도구 호출이 없습니다.",
      emptyHistory: "완료된 도구 호출이 여기에 집계됩니다.",
      timeSplit: "시간 비율 (총 {duration})",
      parallelSaved: "병렬 절감 {duration}",
      legendModel: "모델",
      legendTool: "도구",
      legendHuman: "사용자 대기",
      statToolTime: "도구 실행 시간",
      statToolTimeSub: "누적 {duration}",
      statNoOverlap: "순차 실행 시간",
      statCalls: "도구 호출",
      statCallsSub: "{failed}건 실패",
      statAllOk: "모두 성공",
      statSlowest: "가장 느린 호출",
      statNone: "없음",
      statHumanWait: "사용자 대기",
      statHumanSub: "{count}건 요청",
      statNoHuman: "대기 없음",
      statTotalCalls: "총 호출 수",
      statFailureRate: "실패율",
      statFailureSub: "{failed} / {total}",
      statCumulTime: "누적 도구 시간",
      statAvgCall: "평균 {duration}/회",
      sectionWaterfall: "실행 타임라인 ({count})",
      sectionRanking: "도구별 순위 ({count})",
      sectionSlowest: "가장 느린 호출",
      badgeRunning: "실행 중",
      badgeFailed: "실패",
      badgeDeclined: "거부됨",
      badgeStopped: "중단됨",
      rankMeta: "{calls}회 · 평균 {avg} · 최대 {max}",
      rankFailMeta: " · {failed} 실패",
      exitCode: "exit {code}",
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
    id: "tool-profiler",
    name: "Tool Profiler",
    version: "0.1.0",
    description: "Per-turn tool waterfall timeline, model vs. tool vs. human-wait breakdown, and slowest tool rankings.",
    defaultEnabled: true,

    setup(ctx) {
      const t = ctx.createTranslator(MESSAGES);
      const store = new Engine.ToolProfilerStore({
        storage: ctx.storage,
      });

      const initialThreadId = ctx.getActiveThreadId();
      if (initialThreadId) {
        store.setActiveThreadId(initialThreadId);
      }

      ctx.onRpcOutbound((raw) => store.handleOutboundMessage(raw));
      ctx.onRpcInbound((raw) => store.handleInboundMessage(raw));
      ctx.onThreadChange((threadId) => store.setActiveThreadId(threadId));

      globalThis.__T3_TOOL_PROFILER__ = {
        store,
        engine: Engine,
        getThreadAnalysis: () => store.getThreadAnalysis(),
        getHistoryAnalysis: () => store.getHistoryAnalysis(),
      };

      let scope = "turn"; // "turn" | "thread" | "history"
      let turnView = "waterfall"; // "waterfall" | "rank"
      let tickTimer = null;
      let lastRenderSig = "";

      function syncTickLoop(shouldTick) {
        if (shouldTick && !tickTimer) {
          tickTimer = setInterval(() => ctx.requestHudRender(), 200);
        } else if (!shouldTick && tickTimer) {
          clearInterval(tickTimer);
          tickTimer = null;
        }
      }

      const unsubStore = store.subscribe(() => {
        const analysis = store.getThreadAnalysis();
        const turn = analysis.currentTurn;
        const active = Boolean(
          turn && (turn.isRunning || turn.activeToolCount > 0 || turn.activeHumanCount > 0)
        );
        syncTickLoop(active);
        ctx.requestHudRender();
      });

      function renderOutcomeBadge(outcome, exitCode) {
        if (outcome === "running") {
          return `<span class="t3-hud-badge is-warn">${escapeHtml(t("badgeRunning"))}</span>`;
        }
        if (outcome === "failed") {
          const label =
            typeof exitCode === "number" && exitCode !== 0
              ? t("exitCode", { code: exitCode })
              : t("badgeFailed");
          return `<span class="t3-hud-badge is-danger">${escapeHtml(label)}</span>`;
        }
        if (outcome === "declined") {
          return `<span class="t3-hud-badge">${escapeHtml(t("badgeDeclined"))}</span>`;
        }
        if (outcome === "stopped") {
          return `<span class="t3-hud-badge">${escapeHtml(t("badgeStopped"))}</span>`;
        }
        return "";
      }

      function renderRankingRows(breakdown) {
        return breakdown
          .map((item) => {
            const failPart =
              item.failedCount > 0 ? t("rankFailMeta", { failed: item.failedCount }) : "";
            const meta =
              t("rankMeta", {
                calls: item.calls,
                avg: Engine.formatDuration(item.avgMs),
                max: Engine.formatDuration(item.maxMs),
              }) + failPart;
            const width = Math.min(100, Math.max(item.totalMs > 0 ? 3 : 0, item.sharePct));
            return `
              <div class="t3-tp-rank-item t3-tp-cat-${escapeHtml(item.category)}">
                <div class="t3-tp-rank-head">
                  <div class="t3-hud-row-left">
                    <span class="t3-hud-row-name" style="display:inline-flex;align-items:center;gap:6px">
                      <span class="t3-tp-cat-dot"></span>
                      <span>${escapeHtml(item.toolKey)}</span>
                    </span>
                    <span class="t3-hud-row-meta">${escapeHtml(meta)}</span>
                  </div>
                  <div class="t3-hud-row-right">
                    <div class="t3-hud-metric t3-hud-strong">${Engine.formatDuration(item.totalMs)}</div>
                    <div class="t3-hud-row-meta">${Engine.formatPct(item.sharePct)}</div>
                  </div>
                </div>
                <div class="t3-tp-rank-bar-track">
                  <div class="t3-tp-rank-bar-fill" style="width:${width.toFixed(1)}%"></div>
                </div>
              </div>
            `;
          })
          .join("");
      }

      function renderSlowestRows(calls) {
        return calls
          .map((entry) => {
            const badge = renderOutcomeBadge(entry.outcome, entry.exitCode);
            return `
              <div class="t3-hud-row t3-tp-cat-${escapeHtml(entry.category)}">
                <div class="t3-hud-row-left">
                  <span class="t3-hud-row-name" style="display:inline-flex;align-items:center;gap:6px">
                    <span class="t3-tp-cat-dot"></span>
                    <span>${escapeHtml(entry.toolKey)}</span>
                    ${badge}
                  </span>
                  ${entry.detail ? `<span class="t3-hud-row-meta">${escapeHtml(entry.detail)}</span>` : ""}
                </div>
                <div class="t3-hud-row-right t3-hud-metric t3-hud-strong">${Engine.formatDuration(entry.durationMs)}</div>
              </div>
            `;
          })
          .join("");
      }

      function renderTurnScope(analysis) {
        const turn = analysis.currentTurn;
        if (!turn || (turn.toolCallCount === 0 && turn.humanWaitCount === 0)) {
          return `<div class="t3-hud-empty">${escapeHtml(t("emptyTurn"))}</div>`;
        }

        const parallelHtml =
          turn.parallelSavedMs >= 100
            ? `<span class="t3-tp-parallel-pill">${escapeHtml(t("parallelSaved", { duration: Engine.formatDuration(turn.parallelSavedMs) }))}</span>`
            : "";

        const toolSub =
          turn.parallelSavedMs >= 100
            ? t("statToolTimeSub", { duration: Engine.formatDuration(turn.cumulativeToolMs) })
            : t("statNoOverlap");
        const callsSub =
          turn.failedCount > 0 ? t("statCallsSub", { failed: turn.failedCount }) : t("statAllOk");
        const slowestVal = turn.slowestTool ? Engine.formatDuration(turn.slowestTool.durationMs) : "--";
        const slowestSub = turn.slowestTool
          ? turn.slowestTool.detail
            ? `${turn.slowestTool.toolKey} · ${turn.slowestTool.detail}`
            : turn.slowestTool.toolKey
          : t("statNone");
        const humanSub =
          turn.humanWaitCount > 0
            ? t("statHumanSub", { count: turn.humanWaitCount })
            : t("statNoHuman");

        let detailSectionHtml;
        if (turnView === "rank" && turn.breakdown.length > 0) {
          detailSectionHtml = `
            <div class="t3-hud-section-title">
              <span>${escapeHtml(t("sectionRanking", { count: turn.breakdown.length }))}</span>
            </div>
            <div class="t3-hud-list">${renderRankingRows(turn.breakdown)}</div>
          `;
        } else {
          const wfRows = turn.waterfall
            .map((entry) => {
              const itemFailCls = entry.outcome === "failed" ? " is-failed" : "";
              const barCls =
                entry.outcome === "failed"
                  ? " is-failed"
                  : entry.outcome === "running"
                    ? " is-running"
                    : entry.outcome === "stopped"
                      ? " is-stopped"
                      : "";
              const badge = renderOutcomeBadge(entry.outcome, entry.exitCode);
              const durLabel = entry.outcome === "declined" ? "--" : Engine.formatDuration(entry.durationMs);
              const trackHtml =
                entry.outcome === "declined"
                  ? ""
                  : `<div class="t3-tp-track"><div class="t3-tp-bar${barCls}" style="left:${entry.offsetPct.toFixed(2)}%;width:${entry.widthPct.toFixed(2)}%"></div></div>`;

              return `
                <div class="t3-tp-wf-item t3-tp-cat-${escapeHtml(entry.category)}${itemFailCls}">
                  <div class="t3-tp-wf-top">
                    <div class="t3-tp-wf-label">
                      <span class="t3-tp-cat-dot"></span>
                      <span class="t3-tp-wf-name">${escapeHtml(entry.toolKey)}</span>
                      ${entry.detail ? `<span class="t3-tp-wf-detail" title="${escapeHtml(entry.detail)}">${escapeHtml(entry.detail)}</span>` : ""}
                    </div>
                    <div class="t3-tp-wf-right">
                      ${badge}
                      <span class="t3-hud-metric t3-hud-strong">${durLabel}</span>
                    </div>
                  </div>
                  ${trackHtml}
                </div>
              `;
            })
            .join("");

          detailSectionHtml = `
            <div class="t3-hud-section-title">
              <span>${escapeHtml(t("sectionWaterfall", { count: turn.waterfall.length }))}</span>
              <span class="t3-hud-metric t3-hud-muted">0 → ${Engine.formatDuration(turn.wallMs)}</span>
            </div>
            <div class="t3-hud-list">${wfRows}</div>
          `;
        }

        return `
          <div class="t3-tp-breakdown-card">
            <div class="t3-tp-breakdown-head">
              <span>${escapeHtml(t("timeSplit", { duration: Engine.formatDuration(turn.wallMs) }))}</span>
              ${parallelHtml}
            </div>
            <div class="t3-tp-stack-bar">
              <div class="t3-tp-stack-seg is-model" style="width:${turn.modelPct.toFixed(2)}%"></div>
              <div class="t3-tp-stack-seg is-tool" style="width:${turn.toolPct.toFixed(2)}%"></div>
              <div class="t3-tp-stack-seg is-human" style="width:${turn.humanPct.toFixed(2)}%"></div>
            </div>
            <div class="t3-tp-legend">
              <span class="t3-tp-legend-item"><span class="t3-tp-swatch is-model"></span>${escapeHtml(t("legendModel"))} ${Engine.formatDuration(turn.modelMs)} (${Engine.formatPct(turn.modelPct)})</span>
              <span class="t3-tp-legend-item"><span class="t3-tp-swatch is-tool"></span>${escapeHtml(t("legendTool"))} ${Engine.formatDuration(turn.toolExecMs)} (${Engine.formatPct(turn.toolPct)})</span>
              ${turn.humanWaitMs > 0 ? `<span class="t3-tp-legend-item"><span class="t3-tp-swatch is-human"></span>${escapeHtml(t("legendHuman"))} ${Engine.formatDuration(turn.humanWaitMs)} (${Engine.formatPct(turn.humanPct)})</span>` : ""}
            </div>
          </div>
          <div class="t3-hud-grid">
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statToolTime"))}</div>
              <div class="t3-hud-stat-value">${Engine.formatDuration(turn.toolExecMs)}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(toolSub)}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statCalls"))}</div>
              <div class="t3-hud-stat-value">${turn.toolCallCount}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(callsSub)}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statSlowest"))}</div>
              <div class="t3-hud-stat-value">${slowestVal}</div>
              <div class="t3-hud-stat-sub" title="${escapeHtml(slowestSub)}">${escapeHtml(slowestSub)}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statHumanWait"))}</div>
              <div class="t3-hud-stat-value">${Engine.formatDuration(turn.humanWaitMs)}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(humanSub)}</div>
            </div>
          </div>
          ${detailSectionHtml}
        `;
      }

      function renderThreadScope(analysis) {
        const totals = analysis.threadTotals;
        if (totals.toolCalls === 0) {
          return `<div class="t3-hud-empty">${escapeHtml(t("emptyThread"))}</div>`;
        }
        const failRate = totals.toolCalls > 0 ? (totals.failedCount / totals.toolCalls) * 100 : 0;
        const avgPerCall = totals.toolCalls > 0 ? totals.cumulativeToolMs / totals.toolCalls : 0;
        const slowestVal = totals.slowestTool ? Engine.formatDuration(totals.slowestTool.durationMs) : "--";
        const slowestSub = totals.slowestTool ? totals.slowestTool.toolKey : t("statNone");

        return `
          <div class="t3-hud-grid">
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statToolTime"))}</div>
              <div class="t3-hud-stat-value">${Engine.formatDuration(totals.toolExecMs)}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(t("statAvgCall", { duration: Engine.formatDuration(avgPerCall) }))}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statTotalCalls"))}</div>
              <div class="t3-hud-stat-value">${totals.toolCalls}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(totals.parallelSavedMs >= 100 ? t("parallelSaved", { duration: Engine.formatDuration(totals.parallelSavedMs) }) : t("statNoOverlap"))}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statFailureRate"))}</div>
              <div class="t3-hud-stat-value">${Engine.formatPct(failRate)}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(t("statFailureSub", { failed: totals.failedCount, total: totals.toolCalls }))}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statSlowest"))}</div>
              <div class="t3-hud-stat-value">${slowestVal}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(slowestSub)}</div>
            </div>
          </div>
          <div class="t3-hud-section-title">
            <span>${escapeHtml(t("sectionRanking", { count: analysis.threadBreakdown.length }))}</span>
          </div>
          <div class="t3-hud-list">${renderRankingRows(analysis.threadBreakdown)}</div>
          ${
            analysis.threadSlowestCalls.length > 0
              ? `
                <div class="t3-hud-section-title" style="margin-top:12px">
                  <span>${escapeHtml(t("sectionSlowest"))}</span>
                </div>
                <div class="t3-hud-list">${renderSlowestRows(analysis.threadSlowestCalls)}</div>
              `
              : ""
          }
        `;
      }

      function renderHistoryScope(hist) {
        const totals = hist.totals;
        if (totals.calls === 0) {
          return `<div class="t3-hud-empty">${escapeHtml(t("emptyHistory"))}</div>`;
        }
        const avgPerCall = totals.calls > 0 ? totals.totalDurationMs / totals.calls : 0;
        const slowestVal = totals.slowestCall ? Engine.formatDuration(totals.slowestCall.durationMs) : "--";
        const slowestSub = totals.slowestCall ? totals.slowestCall.toolKey : t("statNone");

        return `
          <div class="t3-hud-grid">
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statCumulTime"))}</div>
              <div class="t3-hud-stat-value">${Engine.formatDuration(totals.totalDurationMs)}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(t("statAvgCall", { duration: Engine.formatDuration(avgPerCall) }))}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statTotalCalls"))}</div>
              <div class="t3-hud-stat-value">${totals.calls}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(t("statFailureSub", { failed: totals.failedCount, total: totals.calls }))}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statFailureRate"))}</div>
              <div class="t3-hud-stat-value">${Engine.formatPct(totals.failureRate * 100)}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(totals.failedCount > 0 ? t("statCallsSub", { failed: totals.failedCount }) : t("statAllOk"))}</div>
            </div>
            <div class="t3-hud-stat">
              <div class="t3-hud-stat-label">${escapeHtml(t("statSlowest"))}</div>
              <div class="t3-hud-stat-value">${slowestVal}</div>
              <div class="t3-hud-stat-sub">${escapeHtml(slowestSub)}</div>
            </div>
          </div>
          <div class="t3-hud-section-title">
            <span>${escapeHtml(t("sectionRanking", { count: hist.breakdown.length }))}</span>
          </div>
          <div class="t3-hud-list">${renderRankingRows(hist.breakdown)}</div>
          ${
            hist.slowestCalls.length > 0
              ? `
                <div class="t3-hud-section-title" style="margin-top:12px">
                  <span>${escapeHtml(t("sectionSlowest"))}</span>
                </div>
                <div class="t3-hud-list">${renderSlowestRows(hist.slowestCalls)}</div>
              `
              : ""
          }
        `;
      }

      ctx.registerPillSegment({
        id: "tool-profiler",
        order: 20,
        getStatus() {
          const turn = store.getThreadAnalysis().currentTurn;
          if (!turn) return "idle";
          if (turn.activeHumanCount > 0) return "human";
          if (turn.activeToolCount > 0) return "tool";
          return "idle";
        },
        render() {
          const analysis = store.getThreadAnalysis();
          const turn = analysis.currentTurn;
          const active = Boolean(
            turn && (turn.isRunning || turn.activeToolCount > 0 || turn.activeHumanCount > 0)
          );
          syncTickLoop(active);

          const otherSegmentsCount = ctx.host.listPillSegments().length - 1;
          if (!turn || (turn.toolCallCount === 0 && turn.humanWaitCount === 0)) {
            if (otherSegmentsCount > 0) return "";
            return `<span class="t3-hud-metric t3-hud-muted">🛠 ${escapeHtml(t("pillIdle"))}</span>`;
          }

          if (turn.activeHumanCount > 0) {
            return `
              <span class="t3-hud-badge is-human">⏳ ${escapeHtml(t("pillHuman"))}</span>
              <span class="t3-hud-metric t3-hud-strong">${Engine.formatDuration(turn.humanWaitMs)}</span>
            `;
          }

          if (turn.activeToolCount > 0) {
            return `
              <span class="t3-hud-metric t3-hud-strong">🛠 ${escapeHtml(t("pillRunning", { count: turn.activeToolCount }))}</span>
              <span class="t3-hud-sep">·</span>
              <span class="t3-hud-metric t3-hud-muted">${Engine.formatDuration(turn.toolExecMs)}</span>
            `;
          }

          const errBadge =
            turn.failedCount > 0
              ? `<span class="t3-hud-badge is-danger">${escapeHtml(t("pillErr", { count: turn.failedCount }))}</span>`
              : "";

          return `
            <span class="t3-hud-metric t3-hud-muted">🛠 ${escapeHtml(t("pillCalls", { count: turn.toolCallCount }))}</span>
            <span class="t3-hud-sep">·</span>
            <span class="t3-hud-metric t3-hud-strong">${Engine.formatDuration(turn.toolExecMs)}</span>
            ${errBadge}
          `;
        },
      });

      ctx.registerHudTab({
        id: "tool-profiler",
        order: 20,
        getLabel: () => t("tabTools"),
        getTitle: () => `🛠 ${t("panelTitle")}`,
        unmount() {
          lastRenderSig = "";
        },
        render(container, { forceMount }) {
          const analysis = store.getThreadAnalysis();
          const hist = scope === "history" ? store.getHistoryAnalysis() : null;
          const sig = JSON.stringify([
            ctx.getLocale(),
            scope,
            turnView,
            scope === "history" ? hist : analysis,
          ]);
          if (!forceMount && sig === lastRenderSig) {
            return;
          }
          lastRenderSig = sig;

          const prevScrollTop = container.scrollTop;

          const rightControlsHtml =
            scope === "turn"
              ? `
                <div class="t3-hud-seg" role="group">
                  <button type="button" class="t3-hud-seg-btn${turnView === "waterfall" ? " is-active" : ""}" data-tp-view="waterfall">${escapeHtml(t("viewWaterfall"))}</button>
                  <button type="button" class="t3-hud-seg-btn${turnView === "rank" ? " is-active" : ""}" data-tp-view="rank">${escapeHtml(t("viewRank"))}</button>
                </div>
              `
              : scope === "history" && hist && hist.totals.calls > 0
                ? `<button type="button" class="t3-hud-link-btn" data-tp-action="clear-history">${escapeHtml(t("clear"))}</button>`
                : "";

          const bodyHtml =
            scope === "turn"
              ? renderTurnScope(analysis)
              : scope === "thread"
                ? renderThreadScope(analysis)
                : renderHistoryScope(hist);

          const viewClass = forceMount ? "t3-hud-tab-view" : "t3-hud-tab-view-static";
          container.innerHTML = `
            <div class="${viewClass}">
              <div class="t3-tp-toolbar">
                <div class="t3-hud-seg" role="group">
                  <button type="button" class="t3-hud-seg-btn${scope === "turn" ? " is-active" : ""}" data-tp-scope="turn">${escapeHtml(t("scopeTurn"))}</button>
                  <button type="button" class="t3-hud-seg-btn${scope === "thread" ? " is-active" : ""}" data-tp-scope="thread">${escapeHtml(t("scopeThread"))}</button>
                  <button type="button" class="t3-hud-seg-btn${scope === "history" ? " is-active" : ""}" data-tp-scope="history">${escapeHtml(t("scopeHistory"))}</button>
                </div>
                ${rightControlsHtml}
              </div>
              ${bodyHtml}
            </div>
          `;

          if (!forceMount && prevScrollTop > 0) {
            container.scrollTop = prevScrollTop;
          }

          for (const btn of container.querySelectorAll("[data-tp-scope]")) {
            btn.addEventListener("click", () => {
              const next = btn.dataset.tpScope;
              if (next && next !== scope) {
                scope = next;
                lastRenderSig = "";
                ctx.requestHudRender();
              }
            });
          }

          for (const btn of container.querySelectorAll("[data-tp-view]")) {
            btn.addEventListener("click", () => {
              const next = btn.dataset.tpView;
              if (next && next !== turnView) {
                turnView = next;
                lastRenderSig = "";
                ctx.requestHudRender();
              }
            });
          }

          const clearBtn = container.querySelector('[data-tp-action="clear-history"]');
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
