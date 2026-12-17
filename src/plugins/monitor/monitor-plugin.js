/**
 * T3CodePlugin — Unified T3 Monitor plugin (`src/plugins/monitor`).
 *
 * Combines TPS Monitor and Tool Profiler into a single plugin with an in-panel
 * Settings tab that dynamically enables/disables each feature module (including
 * RPC subscriptions, timers, pill segments, and HUD tabs) and persists choices
 * in `localStorage`.
 */
(function initT3MonitorPlugin(root) {
  "use strict";

  const SETTINGS_STORAGE_KEY = "t3code-plugin:monitor:settings:v1";

  const DEFAULT_SETTINGS = {
    modules: {
      tps: true,
      toolProfiler: true,
    },
    pillShowTtft: true,
    pillShowTools: true,
  };

  const LOCALE_OPTIONS = [
    { value: "auto", labelKey: "followT3" },
    { value: "zh", label: "简体中文" },
    { value: "zh-TW", label: "繁體中文" },
    { value: "en", label: "English" },
    { value: "ja", label: "日本語" },
    { value: "ko", label: "한국어" },
  ];

  const MESSAGES = {
    en: {
      pluginTitle: "T3 Monitor",
      tabTps: "TPS",
      tabTools: "Tools",
      tabModels: "Models",
      tabSettings: "Settings",
      pillStandby: "T3 Monitor",

      // TPS module
      tpsTitle: "TPS Monitor",
      badgeWaiting: "waiting",
      badgeTool: "tool",
      badgeEst: "est",
      badgeStreaming: "live",
      badgeDone: "done",
      badgeIdle: "idle",
      dockedIdleHint: "Send a message to monitor",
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

      // Tool Profiler module
      toolsTitle: "Tool Profiler",
      pillIdleTools: "Tools",
      pillRunning: "{count} running",
      pillHuman: "Wait",
      pillCalls: "{count} tools",
      pillErr: "{count} err",
      scopeTurn: "Turn",
      scopeThread: "Thread",
      scopeHistory: "History",
      viewWaterfall: "Timeline",
      viewRank: "Ranking",
      emptyToolTurn: "No tool calls observed in this turn yet.",
      emptyToolThread: "No tool calls observed in this thread yet.",
      emptyToolHistory: "Completed tool calls across sessions will be aggregated here.",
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

      // Settings tab
      settingsTitle: "Settings",
      sectionModules: "Feature Modules",
      modTpsName: "TPS Monitor",
      modTpsDesc: "Real-time & exact output TPS, TTFT, and model speed history",
      modToolsName: "Tool Profiler",
      modToolsDesc: "Model/tool/human time split, waterfall timeline, and slow tool rankings",
      sectionPill: "Floating Pill",
      pillShowTtftName: "Show TTFT in pill",
      pillShowTtftDesc: "Display first-token latency next to live TPS",
      pillShowToolsName: "Show tool summary in pill",
      pillShowToolsDesc: "Display active/total tool duration in the pill",
      sectionGeneral: "General",
      displayModeLabel: "Display Position",
      displayModeDesc: "Floating pill, left sidebar, or thread details card",
      modeFloating: "Floating Pill",
      modeSidebar: "Docked in Sidebar",
      modeThreadDetails: "Thread Details",
      languageLabel: "Language",
      languageDesc: "Syncs automatically with T3 Code",
      followT3: "Follow T3 ({locale})",
      sectionOtherPlugins: "Other Plugins ({count})",
      enable: "Enable",
      disable: "Disable",
    },
    zh: {
      pluginTitle: "T3 监控",
      tabTps: "TPS",
      tabTools: "工具",
      tabModels: "模型",
      tabSettings: "设置",
      pillStandby: "T3 监控",

      tpsTitle: "TPS 监控",
      badgeWaiting: "等待首字",
      badgeTool: "工具中",
      badgeEst: "估算",
      badgeStreaming: "生成中",
      badgeDone: "已完成",
      badgeIdle: "待机",
      dockedIdleHint: "发送消息后实时监控",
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

      toolsTitle: "工具耗时分析",
      pillIdleTools: "工具",
      pillRunning: "{count} 运行中",
      pillHuman: "待确认",
      pillCalls: "{count} 次工具",
      pillErr: "{count} 失败",
      scopeTurn: "本轮",
      scopeThread: "本会话",
      scopeHistory: "历史",
      viewWaterfall: "瀑布图",
      viewRank: "排行",
      emptyToolTurn: "当前轮次暂无工具调用记录。",
      emptyToolThread: "当前会话暂无工具调用记录。",
      emptyToolHistory: "跨会话完成的工具调用耗时将按工具聚合在这里。",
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

      settingsTitle: "设置",
      sectionModules: "功能模块开关",
      modTpsName: "TPS 监控",
      modTpsDesc: "实时与精确吐字速度、首字耗时 (TTFT) 与模型速度历史",
      modToolsName: "工具耗时分析",
      modToolsDesc: "模型/工具/人工等待占比、并发瀑布图与慢工具排行",
      sectionPill: "悬浮条显示",
      pillShowTtftName: "悬浮条显示 TTFT",
      pillShowTtftDesc: "在实时速度旁显示首字延迟",
      pillShowToolsName: "悬浮条显示工具耗时",
      pillShowToolsDesc: "在悬浮条中展示当前工具运行与累计耗时",
      sectionGeneral: "通用",
      displayModeLabel: "展示位置",
      displayModeDesc: "悬浮胶囊、左侧边栏底部，或融合进右侧会话详情卡片",
      modeFloating: "悬浮胶囊",
      modeSidebar: "融合侧边栏",
      modeThreadDetails: "融合会话详情",
      languageLabel: "界面语言",
      languageDesc: "默认自动跟随 T3 Code 语言",
      followT3: "跟随 T3 ({locale})",
      sectionOtherPlugins: "其他插件 ({count})",
      enable: "启用",
      disable: "停用",
    },
    "zh-TW": {
      pluginTitle: "T3 監控",
      tabTps: "TPS",
      tabTools: "工具",
      tabModels: "模型",
      tabSettings: "設定",
      pillStandby: "T3 監控",

      tpsTitle: "TPS 監控",
      badgeWaiting: "等待首字",
      badgeTool: "工具中",
      badgeEst: "估算",
      badgeStreaming: "生成中",
      badgeDone: "已完成",
      badgeIdle: "待機",
      dockedIdleHint: "傳送訊息後即時監控",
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

      toolsTitle: "工具耗時分析",
      pillIdleTools: "工具",
      pillRunning: "{count} 執行中",
      pillHuman: "待確認",
      pillCalls: "{count} 次工具",
      pillErr: "{count} 失敗",
      scopeTurn: "本輪",
      scopeThread: "本對話",
      scopeHistory: "歷史",
      viewWaterfall: "瀑布圖",
      viewRank: "排行",
      emptyToolTurn: "目前輪次尚無工具呼叫紀錄。",
      emptyToolThread: "目前對話尚無工具呼叫紀錄。",
      emptyToolHistory: "跨對話完成的工具呼叫耗時將依工具彙整於此。",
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

      settingsTitle: "設定",
      sectionModules: "功能模組開關",
      modTpsName: "TPS 監控",
      modTpsDesc: "即時與精確輸出速度、首字耗時 (TTFT) 與模型速度歷史",
      modToolsName: "工具耗時分析",
      modToolsDesc: "模型/工具/人工等待佔比、並行瀑布圖與慢工具排行",
      sectionPill: "懸浮條顯示",
      pillShowTtftName: "懸浮條顯示 TTFT",
      pillShowTtftDesc: "在即時速度旁顯示首字延遲",
      pillShowToolsName: "懸浮條顯示工具耗時",
      pillShowToolsDesc: "在懸浮條中顯示目前工具執行與累計耗時",
      sectionGeneral: "一般",
      displayModeLabel: "顯示位置",
      displayModeDesc: "懸浮膠囊、左側邊欄底部，或融合至右側對話詳情卡片",
      modeFloating: "懸浮膠囊",
      modeSidebar: "融合側邊欄",
      modeThreadDetails: "融合對話詳情",
      languageLabel: "介面語言",
      languageDesc: "預設自動跟隨 T3 Code 語言",
      followT3: "跟隨 T3 ({locale})",
      sectionOtherPlugins: "其他外掛 ({count})",
      enable: "啟用",
      disable: "停用",
    },
    ja: {
      pluginTitle: "T3 モニター",
      tabTps: "TPS",
      tabTools: "ツール",
      tabModels: "モデル",
      tabSettings: "設定",
      pillStandby: "T3 モニター",

      tpsTitle: "TPS モニター",
      badgeWaiting: "待機中",
      badgeTool: "ツール",
      badgeEst: "推定",
      badgeStreaming: "生成中",
      badgeDone: "完了",
      badgeIdle: "待機",
      dockedIdleHint: "送信するとリアルタイム計測",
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

      toolsTitle: "ツール時間分析",
      pillIdleTools: "ツール",
      pillRunning: "{count} 実行中",
      pillHuman: "承認待ち",
      pillCalls: "{count} ツール",
      pillErr: "{count} 失敗",
      scopeTurn: "ターン",
      scopeThread: "スレッド",
      scopeHistory: "履歴",
      viewWaterfall: "タイムライン",
      viewRank: "ランキング",
      emptyToolTurn: "このターンではまだツール呼び出しがありません。",
      emptyToolThread: "このスレッドではまだツール呼び出しがありません。",
      emptyToolHistory: "完了したツール呼び出しはここに集計されます。",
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

      settingsTitle: "設定",
      sectionModules: "機能モジュール",
      modTpsName: "TPS モニター",
      modTpsDesc: "リアルタイム/確定 TPS、TTFT、モデル別速度履歴",
      modToolsName: "ツール時間分析",
      modToolsDesc: "モデル/ツール/待機内訳、タイムライン、最遅ランキング",
      sectionPill: "フローティング表示",
      pillShowTtftName: "TTFT を表示",
      pillShowTtftDesc: "速度の横に初回トークン遅延を表示",
      pillShowToolsName: "ツール概要を表示",
      pillShowToolsDesc: "実行中/合計のツール時間をピルに表示",
      sectionGeneral: "一般",
      displayModeLabel: "表示位置",
      displayModeDesc: "フローティング、左サイドバー、またはスレッド詳細カードに統合",
      modeFloating: "フローティング",
      modeSidebar: "サイドバー統合",
      modeThreadDetails: "スレッド詳細に統合",
      languageLabel: "表示言語",
      languageDesc: "T3 Code の言語設定に自動追従",
      followT3: "T3 に合わせる ({locale})",
      sectionOtherPlugins: "その他のプラグイン ({count})",
      enable: "有効化",
      disable: "無効化",
    },
    ko: {
      pluginTitle: "T3 모니터",
      tabTps: "TPS",
      tabTools: "도구",
      tabModels: "모델",
      tabSettings: "설정",
      pillStandby: "T3 모니터",

      tpsTitle: "TPS 모니터",
      badgeWaiting: "대기 중",
      badgeTool: "도구",
      badgeEst: "추정",
      badgeStreaming: "생성 중",
      badgeDone: "완료",
      badgeIdle: "대기",
      dockedIdleHint: "메시지를 보내면 실시간 측정",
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

      toolsTitle: "도구 시간 분석",
      pillIdleTools: "도구",
      pillRunning: "{count} 실행 중",
      pillHuman: "승인 대기",
      pillCalls: "도구 {count}회",
      pillErr: "{count} 실패",
      scopeTurn: "턴",
      scopeThread: "스레드",
      scopeHistory: "기록",
      viewWaterfall: "타임라인",
      viewRank: "순위",
      emptyToolTurn: "현재 턴에 기록된 도구 호출이 없습니다.",
      emptyToolThread: "현재 스레드에 기록된 도구 호출이 없습니다.",
      emptyToolHistory: "완료된 도구 호출이 여기에 집계됩니다.",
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

      settingsTitle: "설정",
      sectionModules: "기능 모듈",
      modTpsName: "TPS 모니터",
      modTpsDesc: "실시간/정확한 TPS, TTFT 및 모델별 속도 기록",
      modToolsName: "도구 시간 분석",
      modToolsDesc: "모델/도구/대기 비율, 타임라인 및 느린 도구 순위",
      sectionPill: "플로팅 바 표시",
      pillShowTtftName: "TTFT 표시",
      pillShowTtftDesc: "실시간 속도 옆에 첫 토큰 지연 표시",
      pillShowToolsName: "도구 요약 표시",
      pillShowToolsDesc: "실행 중/누적 도구 시간을 바에 표시",
      sectionGeneral: "일반",
      displayModeLabel: "표시 위치",
      displayModeDesc: "플로팅 바, 왼쪽 사이드바 또는 스레드 세부정보 카드에 통합",
      modeFloating: "플로팅 바",
      modeSidebar: "사이드바 통합",
      modeThreadDetails: "스레드 세부정보 통합",
      languageLabel: "언어",
      languageDesc: "T3 Code 언어 설정을 자동으로 따름",
      followT3: "T3 설정 따름 ({locale})",
      sectionOtherPlugins: "기타 플러그인 ({count})",
      enable: "활성화",
      disable: "비활성화",
    },
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function loadSettings(storage) {
    const base = {
      modules: { ...DEFAULT_SETTINGS.modules },
      pillShowTtft: DEFAULT_SETTINGS.pillShowTtft,
      pillShowTools: DEFAULT_SETTINGS.pillShowTools,
    };
    if (!storage) return base;
    try {
      const raw = storage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return base;
      if (parsed.modules && typeof parsed.modules === "object") {
        if (typeof parsed.modules.tps === "boolean") base.modules.tps = parsed.modules.tps;
        if (typeof parsed.modules.toolProfiler === "boolean") {
          base.modules.toolProfiler = parsed.modules.toolProfiler;
        }
      }
      if (typeof parsed.pillShowTtft === "boolean") base.pillShowTtft = parsed.pillShowTtft;
      if (typeof parsed.pillShowTools === "boolean") base.pillShowTools = parsed.pillShowTools;
    } catch {
      // Ignore corrupted settings
    }
    return base;
  }

  function saveSettings(storage, settings) {
    if (!storage) return;
    try {
      storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }

  function renderSwitch(attrs, checked, disabled = false) {
    return `
      <button
        type="button"
        class="t3-hud-switch"
        role="switch"
        aria-checked="${checked ? "true" : "false"}"
        ${disabled ? "disabled" : ""}
        ${attrs}
      ><span class="t3-hud-switch-thumb" aria-hidden="true"></span></button>
    `;
  }

  function createMonitorPluginDefinition(TpsEngine, ToolEngine) {
    return {
      id: "monitor",
      name: "T3 Monitor",
      version: "0.3.0",
      description: "All-in-one TPS Monitor and Tool Profiler with dynamic module toggles in Settings.",
      defaultEnabled: true,

      setup(ctx) {
        const t = ctx.createTranslator(MESSAGES);
        const settings = loadSettings(ctx.storage);

        const tpsStore = new TpsEngine.TpsStore({ storage: ctx.storage });
        const toolStore = new ToolEngine.ToolProfilerStore({ storage: ctx.storage });

        const initialThreadId = ctx.getActiveThreadId();
        if (initialThreadId) {
          tpsStore.setActiveThreadId(initialThreadId);
          toolStore.setActiveThreadId(initialThreadId);
        }

        const mountedModules = new Map();
        let sharedTickTimer = null;

        function syncSharedTickLoop() {
          const shouldTick =
            (settings.modules.tps && tpsStore.hasActiveTurn()) ||
            (settings.modules.toolProfiler && toolStore.hasActiveActivity());
          if (shouldTick && !sharedTickTimer) {
            sharedTickTimer = setInterval(() => {
              const stillActive =
                (settings.modules.tps && tpsStore.hasActiveTurn()) ||
                (settings.modules.toolProfiler && toolStore.hasActiveActivity());
              if (!stillActive) {
                clearInterval(sharedTickTimer);
                sharedTickTimer = null;
                return;
              }
              ctx.requestHudRender();
            }, 250);
          } else if (!shouldTick && sharedTickTimer) {
            clearInterval(sharedTickTimer);
            sharedTickTimer = null;
          }
        }

        function mountTpsModule() {
          const disposers = [];
          const activeId = ctx.getActiveThreadId();
          if (activeId) tpsStore.setActiveThreadId(activeId);

          disposers.push(ctx.onRpcOutbound((raw, parsed) => tpsStore.handleOutboundMessage(raw, parsed)));
          disposers.push(ctx.onRpcInbound((raw, parsed) => tpsStore.handleInboundMessage(raw, parsed)));
          disposers.push(ctx.onThreadChange((threadId) => {
            tpsStore.setActiveThreadId(threadId);
            syncSharedTickLoop();
          }));

          let threadMounted = false;
          let threadMountedHasTurn = false;
          let slotCache = null;
          let lastTurnsHtml = "";
          let lastModelsSig = "";

          const unsubStore = tpsStore.subscribe(() => {
            syncSharedTickLoop();
            ctx.requestHudRender();
          });
          disposers.push(unsubStore);

          function buildThreadMetrics(summary) {
            const turn = summary.currentTurn;
            const tpsPrefix = turn.isEstimated ? "~" : "";
            const genTpsLabel =
              turn.displayTps > 0 ? `${tpsPrefix}${TpsEngine.formatTps(turn.displayTps)}` : "--";
            const wallTpsLabel =
              turn.wallTps > 0 ? `${tpsPrefix}${TpsEngine.formatTps(turn.wallTps)}` : "--";
            const ttftLabel =
              turn.liveTtftMs !== null
                ? `${TpsEngine.formatTtft(turn.liveTtftMs)}${turn.ttftPending ? "…" : ""}`
                : "--";
            const genSpeedSub =
              turn.decodeTps > 0 && !turn.isRunning
                ? t("decodeSub", { tps: TpsEngine.formatTps(turn.decodeTps) })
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
                ? t("inclReasoning", { count: TpsEngine.formatTokens(turn.reasoningTokens) })
                : turn.isEstimated
                  ? t("estimatedLive")
                  : t("exactUsage");
            const toolSub =
              turn.toolWaitMs > 0
                ? t("toolWaitSub", { duration: TpsEngine.formatDuration(turn.toolWaitMs) })
                : t("noToolWait");

            const recentTurnsHtml = summary.turns
              .slice(0, 8)
              .map((item) => {
                const prefix = item.isEstimated ? "~" : "";
                const speed =
                  item.displayTps > 0 ? `${prefix}${TpsEngine.formatTps(item.displayTps)} tok/s` : "--";
                const statusNote = item.isRunning ? t("live") : TpsEngine.formatDuration(item.genMs);
                const ttftNote =
                  item.liveTtftMs !== null ? ` · TTFT ${TpsEngine.formatTtft(item.liveTtftMs)}` : "";
                const toolNote =
                  item.toolWaitMs > 0
                    ? ` · ${t("toolInline", { duration: TpsEngine.formatDuration(item.toolWaitMs) })}`
                    : "";
                return `
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">#${item.ordinal || 1} · ${escapeHtml(item.model)}</span>
                      <span class="t3-hud-row-meta">${TpsEngine.formatTokens(item.outputTokens)} tok · ${escapeHtml(statusNote)}${escapeHtml(ttftNote)}${escapeHtml(toolNote)}</span>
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
              wallSub: t("wallSub", { duration: TpsEngine.formatDuration(turn.wallMs) }),
              outputTokensTitle: t("outputTokens"),
              outputTokensValue: `${tpsPrefix}${TpsEngine.formatTokens(turn.outputTokens)}`,
              reasoningSub,
              genTimeTitle: t("genTime"),
              genTimeValue: TpsEngine.formatDuration(turn.genMs),
              genTimeSub:
                turn.decodeMs !== null
                  ? t("decodeTimeSub", { duration: TpsEngine.formatDuration(turn.decodeMs) })
                  : t("pureGen"),
              toolWaitTitle: t("toolWait"),
              toolWaitValue: TpsEngine.formatDuration(turn.toolWaitMs),
              toolSub,
              turnsHeader: t("threadTurns", { count: summary.turns.length }),
              turnsModel: turn.model,
              recentTurnsHtml,
            };
          }

          disposers.push(
            ctx.registerPillSegment({
              id: "tps",
              order: 10,
              getStatus() {
                const turn = tpsStore.getThreadSummary().currentTurn;
                if (!turn || !turn.isRunning) return "idle";
                if (turn.waitingOnTool) return "tool";
                return "running";
              },
              render() {
                const summary = tpsStore.getThreadSummary();
                const turn = summary.currentTurn;
                syncSharedTickLoop();

                if (!turn) {
                  return `<span class="t3-hud-metric t3-hud-muted">⚡ TPS</span>`;
                }
                if (turn.ttftPending) {
                  const waitText = TpsEngine.formatTtft(turn.liveTtftMs);
                  return `
                    <span class="t3-hud-model">${escapeHtml(turn.model)}</span>
                    <span class="t3-hud-sep">·</span>
                    <span class="t3-hud-metric t3-hud-strong">TTFT ${waitText}…</span>
                    <span class="t3-hud-badge">${escapeHtml(t("badgeWaiting"))}</span>
                  `;
                }

                const prefix = turn.isEstimated ? "~" : "";
                const speedText =
                  turn.displayTps > 0 ? `${prefix}${TpsEngine.formatTps(turn.displayTps)} tok/s` : "-- tok/s";
                const tokensText = `${prefix}${TpsEngine.formatTokens(turn.outputTokens)} tok`;
                const durText = TpsEngine.formatDuration(turn.genMs);
                const ttftHtml =
                  settings.pillShowTtft && turn.liveTtftMs !== null
                    ? `<span class="t3-hud-sep">·</span><span class="t3-hud-metric t3-hud-muted">TTFT ${TpsEngine.formatTtft(turn.liveTtftMs)}</span>`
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
            })
          );

          disposers.push(
            ctx.registerHudTab({
              id: "tps-thread",
              order: 10,
              getLabel: () => t("tabTps"),
              getTitle: () => `⚡ ${t("tpsTitle")}`,
              unmount() {
                threadMounted = false;
                threadMountedHasTurn = false;
                slotCache = null;
                lastTurnsHtml = "";
              },
              render(container, { forceMount }) {
                const summary = tpsStore.getThreadSummary();
                const turn = summary.currentTurn;
                const hasTurn = Boolean(turn);

                if (!hasTurn) {
                  if (forceMount || !threadMounted || threadMountedHasTurn) {
                    container.innerHTML = `<div class="t3-hud-tab-view"><div class="t3-hud-empty">${escapeHtml(t("emptyThread"))}</div></div>`;
                    threadMounted = true;
                    threadMountedHasTurn = false;
                    slotCache = null;
                    lastTurnsHtml = "";
                  }
                  return;
                }

                const m = buildThreadMetrics(summary);

                if (forceMount || !threadMounted || !threadMountedHasTurn || !slotCache) {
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
                  slotCache = {};
                  for (const el of container.querySelectorAll("[data-slot]")) {
                    slotCache[el.dataset.slot] = el;
                  }
                  lastTurnsHtml = m.recentTurnsHtml;
                  threadMounted = true;
                  threadMountedHasTurn = true;
                  return;
                }

                const setSlot = (name, value) => {
                  const el = slotCache[name];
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

                const turnsList = slotCache.turnsList;
                if (turnsList && lastTurnsHtml !== m.recentTurnsHtml) {
                  turnsList.innerHTML = m.recentTurnsHtml;
                  lastTurnsHtml = m.recentTurnsHtml;
                }
              },
            })
          );

          disposers.push(
            ctx.registerHudTab({
              id: "tps-models",
              order: 30,
              getLabel: () => t("tabModels"),
              getTitle: () => `⚡ ${t("tpsTitle")}`,
              unmount() {
                lastModelsSig = "";
              },
              render(container, { forceMount }) {
                const sig = `${ctx.getLocale()}|${tpsStore.getHistoryVersion()}`;
                if (!forceMount && sig === lastModelsSig) return;
                lastModelsSig = sig;
                const leaderboard = tpsStore.getModelLeaderboard();

                if (leaderboard.length === 0) {
                  container.innerHTML = `<div class="t3-hud-tab-view"><div class="t3-hud-empty">${escapeHtml(t("emptyModels"))}</div></div>`;
                  return;
                }

                const rows = leaderboard
                  .map((item) => {
                    const ttftPart =
                      item.avgTtftMs !== null ? ` · TTFT ${TpsEngine.formatTtft(item.avgTtftMs)}` : "";
                    const meta = t("modelMeta", {
                      turns: item.turns,
                      tokens: TpsEngine.formatTokens(item.totalTokens),
                      peak: TpsEngine.formatTps(item.peakTps),
                    });
                    return `
                      <div class="t3-hud-row">
                        <div class="t3-hud-row-left">
                          <span class="t3-hud-row-name">${escapeHtml(item.model)}</span>
                          <span class="t3-hud-row-meta">${escapeHtml(meta)}${escapeHtml(ttftPart)}</span>
                        </div>
                        <div class="t3-hud-row-right t3-hud-metric t3-hud-strong">${TpsEngine.formatTps(item.avgTps)} tok/s</div>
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
                  clearBtn.addEventListener("click", () => tpsStore.clearHistory());
                }
              },
            })
          );

          return () => {
            while (disposers.length > 0) {
              try {
                disposers.pop()();
              } catch {
                // Ignore cleanup error
              }
            }
          };
        }

        function mountToolProfilerModule() {
          const disposers = [];
          const activeId = ctx.getActiveThreadId();
          if (activeId) toolStore.setActiveThreadId(activeId);

          disposers.push(ctx.onRpcOutbound((raw, parsed) => toolStore.handleOutboundMessage(raw, parsed)));
          disposers.push(ctx.onRpcInbound((raw, parsed) => toolStore.handleInboundMessage(raw, parsed)));
          disposers.push(ctx.onThreadChange((threadId) => {
            toolStore.setActiveThreadId(threadId);
            syncSharedTickLoop();
          }));

          let scope = "turn";
          let turnView = "waterfall";
          let lastRenderSig = "";

          const unsubStore = toolStore.subscribe(() => {
            syncSharedTickLoop();
            ctx.requestHudRender();
          });
          disposers.push(unsubStore);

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
                    avg: ToolEngine.formatDuration(item.avgMs),
                    max: ToolEngine.formatDuration(item.maxMs),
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
                        <div class="t3-hud-metric t3-hud-strong">${ToolEngine.formatDuration(item.totalMs)}</div>
                        <div class="t3-hud-row-meta">${ToolEngine.formatPct(item.sharePct)}</div>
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
                    <div class="t3-hud-row-right t3-hud-metric t3-hud-strong">${ToolEngine.formatDuration(entry.durationMs)}</div>
                  </div>
                `;
              })
              .join("");
          }

          function renderTurnScope(analysis) {
            const turn = analysis.currentTurn;
            if (!turn || (turn.toolCallCount === 0 && turn.humanWaitCount === 0)) {
              return `<div class="t3-hud-empty">${escapeHtml(t("emptyToolTurn"))}</div>`;
            }

            const parallelHtml =
              turn.parallelSavedMs >= 100
                ? `<span class="t3-tp-parallel-pill">${escapeHtml(t("parallelSaved", { duration: ToolEngine.formatDuration(turn.parallelSavedMs) }))}</span>`
                : "";
            const toolSub =
              turn.parallelSavedMs >= 100
                ? t("statToolTimeSub", { duration: ToolEngine.formatDuration(turn.cumulativeToolMs) })
                : t("statNoOverlap");
            const callsSub =
              turn.failedCount > 0 ? t("statCallsSub", { failed: turn.failedCount }) : t("statAllOk");
            const slowestVal = turn.slowestTool ? ToolEngine.formatDuration(turn.slowestTool.durationMs) : "--";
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
                  const durLabel =
                    entry.outcome === "declined" ? "--" : ToolEngine.formatDuration(entry.durationMs);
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
                  <span class="t3-hud-metric t3-hud-muted">0 → ${ToolEngine.formatDuration(turn.wallMs)}</span>
                </div>
                <div class="t3-hud-list">${wfRows}</div>
              `;
            }

            return `
              <div class="t3-tp-breakdown-card">
                <div class="t3-tp-breakdown-head">
                  <span>${escapeHtml(t("timeSplit", { duration: ToolEngine.formatDuration(turn.wallMs) }))}</span>
                  ${parallelHtml}
                </div>
                <div class="t3-tp-stack-bar">
                  <div class="t3-tp-stack-seg is-model" style="width:${turn.modelPct.toFixed(2)}%"></div>
                  <div class="t3-tp-stack-seg is-tool" style="width:${turn.toolPct.toFixed(2)}%"></div>
                  <div class="t3-tp-stack-seg is-human" style="width:${turn.humanPct.toFixed(2)}%"></div>
                </div>
                <div class="t3-tp-legend">
                  <span class="t3-tp-legend-item"><span class="t3-tp-swatch is-model"></span>${escapeHtml(t("legendModel"))} ${ToolEngine.formatDuration(turn.modelMs)} (${ToolEngine.formatPct(turn.modelPct)})</span>
                  <span class="t3-tp-legend-item"><span class="t3-tp-swatch is-tool"></span>${escapeHtml(t("legendTool"))} ${ToolEngine.formatDuration(turn.toolExecMs)} (${ToolEngine.formatPct(turn.toolPct)})</span>
                  ${turn.humanWaitMs > 0 ? `<span class="t3-tp-legend-item"><span class="t3-tp-swatch is-human"></span>${escapeHtml(t("legendHuman"))} ${ToolEngine.formatDuration(turn.humanWaitMs)} (${ToolEngine.formatPct(turn.humanPct)})</span>` : ""}
                </div>
              </div>
              <div class="t3-hud-grid">
                <div class="t3-hud-stat">
                  <div class="t3-hud-stat-label">${escapeHtml(t("statToolTime"))}</div>
                  <div class="t3-hud-stat-value">${ToolEngine.formatDuration(turn.toolExecMs)}</div>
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
                  <div class="t3-hud-stat-value">${ToolEngine.formatDuration(turn.humanWaitMs)}</div>
                  <div class="t3-hud-stat-sub">${escapeHtml(humanSub)}</div>
                </div>
              </div>
              ${detailSectionHtml}
            `;
          }

          function renderThreadScope(analysis) {
            const totals = analysis.threadTotals;
            if (totals.toolCalls === 0) {
              return `<div class="t3-hud-empty">${escapeHtml(t("emptyToolThread"))}</div>`;
            }
            const failRate = totals.toolCalls > 0 ? (totals.failedCount / totals.toolCalls) * 100 : 0;
            const avgPerCall = totals.toolCalls > 0 ? totals.cumulativeToolMs / totals.toolCalls : 0;
            const slowestVal = totals.slowestTool ? ToolEngine.formatDuration(totals.slowestTool.durationMs) : "--";
            const slowestSub = totals.slowestTool ? totals.slowestTool.toolKey : t("statNone");

            return `
              <div class="t3-hud-grid">
                <div class="t3-hud-stat">
                  <div class="t3-hud-stat-label">${escapeHtml(t("statToolTime"))}</div>
                  <div class="t3-hud-stat-value">${ToolEngine.formatDuration(totals.toolExecMs)}</div>
                  <div class="t3-hud-stat-sub">${escapeHtml(t("statAvgCall", { duration: ToolEngine.formatDuration(avgPerCall) }))}</div>
                </div>
                <div class="t3-hud-stat">
                  <div class="t3-hud-stat-label">${escapeHtml(t("statTotalCalls"))}</div>
                  <div class="t3-hud-stat-value">${totals.toolCalls}</div>
                  <div class="t3-hud-stat-sub">${escapeHtml(totals.parallelSavedMs >= 100 ? t("parallelSaved", { duration: ToolEngine.formatDuration(totals.parallelSavedMs) }) : t("statNoOverlap"))}</div>
                </div>
                <div class="t3-hud-stat">
                  <div class="t3-hud-stat-label">${escapeHtml(t("statFailureRate"))}</div>
                  <div class="t3-hud-stat-value">${ToolEngine.formatPct(failRate)}</div>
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
              return `<div class="t3-hud-empty">${escapeHtml(t("emptyToolHistory"))}</div>`;
            }
            const avgPerCall = totals.calls > 0 ? totals.totalDurationMs / totals.calls : 0;
            const slowestVal = totals.slowestCall ? ToolEngine.formatDuration(totals.slowestCall.durationMs) : "--";
            const slowestSub = totals.slowestCall ? totals.slowestCall.toolKey : t("statNone");

            return `
              <div class="t3-hud-grid">
                <div class="t3-hud-stat">
                  <div class="t3-hud-stat-label">${escapeHtml(t("statCumulTime"))}</div>
                  <div class="t3-hud-stat-value">${ToolEngine.formatDuration(totals.totalDurationMs)}</div>
                  <div class="t3-hud-stat-sub">${escapeHtml(t("statAvgCall", { duration: ToolEngine.formatDuration(avgPerCall) }))}</div>
                </div>
                <div class="t3-hud-stat">
                  <div class="t3-hud-stat-label">${escapeHtml(t("statTotalCalls"))}</div>
                  <div class="t3-hud-stat-value">${totals.calls}</div>
                  <div class="t3-hud-stat-sub">${escapeHtml(t("statFailureSub", { failed: totals.failedCount, total: totals.calls }))}</div>
                </div>
                <div class="t3-hud-stat">
                  <div class="t3-hud-stat-label">${escapeHtml(t("statFailureRate"))}</div>
                  <div class="t3-hud-stat-value">${ToolEngine.formatPct(totals.failureRate * 100)}</div>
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

          disposers.push(
            ctx.registerPillSegment({
              id: "tool-profiler",
              order: 20,
              getStatus() {
                const turn = toolStore.getThreadAnalysis().currentTurn;
                if (!turn) return "idle";
                if (turn.activeHumanCount > 0) return "human";
                if (turn.activeToolCount > 0) return "tool";
                return "idle";
              },
              render() {
                const analysis = toolStore.getThreadAnalysis();
                const turn = analysis.currentTurn;
                syncSharedTickLoop();

                if (!settings.pillShowTools) return "";

                const otherSegmentsCount = ctx.host
                  .listPillSegments()
                  .filter((seg) => seg.id !== "tool-profiler" && seg.id !== "monitor-standby").length;
                if (!turn || (turn.toolCallCount === 0 && turn.humanWaitCount === 0)) {
                  if (otherSegmentsCount > 0) return "";
                  return `<span class="t3-hud-metric t3-hud-muted">🛠 ${escapeHtml(t("pillIdleTools"))}</span>`;
                }

                if (turn.activeHumanCount > 0) {
                  return `
                    <span class="t3-hud-badge is-human">⏳ ${escapeHtml(t("pillHuman"))}</span>
                    <span class="t3-hud-metric t3-hud-strong">${ToolEngine.formatDuration(turn.humanWaitMs)}</span>
                  `;
                }

                if (turn.activeToolCount > 0) {
                  return `
                    <span class="t3-hud-metric t3-hud-strong">🛠 ${escapeHtml(t("pillRunning", { count: turn.activeToolCount }))}</span>
                    <span class="t3-hud-sep">·</span>
                    <span class="t3-hud-metric t3-hud-muted">${ToolEngine.formatDuration(turn.toolExecMs)}</span>
                  `;
                }

                const errBadge =
                  turn.failedCount > 0
                    ? `<span class="t3-hud-badge is-danger">${escapeHtml(t("pillErr", { count: turn.failedCount }))}</span>`
                    : "";

                return `
                  <span class="t3-hud-metric t3-hud-muted">🛠 ${escapeHtml(t("pillCalls", { count: turn.toolCallCount }))}</span>
                  <span class="t3-hud-sep">·</span>
                  <span class="t3-hud-metric t3-hud-strong">${ToolEngine.formatDuration(turn.toolExecMs)}</span>
                  ${errBadge}
                `;
              },
            })
          );

          disposers.push(
            ctx.registerHudTab({
              id: "tool-profiler",
              order: 20,
              getLabel: () => t("tabTools"),
              getTitle: () => `🛠 ${t("toolsTitle")}`,
              unmount() {
                lastRenderSig = "";
              },
              render(container, { forceMount }) {
                const loc = ctx.getLocale();
                const hasActive = toolStore.hasActiveActivity();
                const sig =
                  scope === "history"
                    ? `${loc}|history|${toolStore.getHistoryVersion()}`
                    : `${loc}|${scope}|${turnView}|${toolStore.activeThreadId || ""}|${toolStore.getThreadVersion()}|${hasActive ? Math.floor(Date.now() / 200) : 0}`;
                if (!forceMount && sig === lastRenderSig) return;
                lastRenderSig = sig;
                const analysis = scope === "history" ? null : toolStore.getThreadAnalysis();
                const hist = scope === "history" ? toolStore.getHistoryAnalysis() : null;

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
                  clearBtn.addEventListener("click", () => toolStore.clearHistory());
                }
              },
            })
          );

          return () => {
            while (disposers.length > 0) {
              try {
                disposers.pop()();
              } catch {
                // Ignore cleanup error
              }
            }
          };
        }

        const moduleFactories = {
          tps: mountTpsModule,
          toolProfiler: mountToolProfilerModule,
        };

        function syncModuleState(moduleKey) {
          const shouldEnable = Boolean(settings.modules[moduleKey]);
          const dispose = mountedModules.get(moduleKey);
          if (shouldEnable && !dispose) {
            const factory = moduleFactories[moduleKey];
            if (typeof factory === "function") {
              mountedModules.set(moduleKey, factory());
            }
          } else if (!shouldEnable && dispose) {
            mountedModules.delete(moduleKey);
            dispose();
          }
        }

        function setModuleEnabled(moduleKey, enabled) {
          if (!Object.prototype.hasOwnProperty.call(settings.modules, moduleKey)) return false;
          const next = Boolean(enabled);
          if (settings.modules[moduleKey] === next) return true;
          settings.modules[moduleKey] = next;
          saveSettings(ctx.storage, settings);
          syncModuleState(moduleKey);
          ctx.requestHudRender();
          return true;
        }

        function setPreference(key, value) {
          if (key !== "pillShowTtft" && key !== "pillShowTools") return false;
          const next = Boolean(value);
          if (settings[key] === next) return true;
          settings[key] = next;
          saveSettings(ctx.storage, settings);
          ctx.requestHudRender();
          return true;
        }

        // Standby pill segment: only visible when all modules/pill outputs are disabled
        ctx.registerPillSegment({
          id: "monitor-standby",
          order: 999,
          getStatus: () => "idle",
          render() {
            const hasTps = Boolean(settings.modules.tps);
            const hasTools = Boolean(settings.modules.toolProfiler && settings.pillShowTools);
            if (hasTps || hasTools) return "";
            return `<span class="t3-hud-metric t3-hud-muted">⚙ ${escapeHtml(t("pillStandby"))}</span>`;
          },
        });

        // Scheme B — Live Pulse & Split Strip card for Sidebar & Thread Details docking
        if (typeof ctx.registerDockedWidget === "function") {
          ctx.registerDockedWidget({
            id: "monitor-pulse",
            order: 10,
            render() {
              const tpsEnabled = Boolean(settings.modules.tps);
              const toolsEnabled = Boolean(settings.modules.toolProfiler);

              if (!tpsEnabled && !toolsEnabled) {
                return `
                  <div class="t3-dock-b">
                    <div class="t3-dock-b-hero">
                      <span class="t3-dock-b-speed-row">
                        <span class="t3-hud-dot"></span>
                        <span class="t3-hud-metric t3-hud-muted" style="font-size:12px">⚙ ${escapeHtml(t("pillStandby"))}</span>
                      </span>
                      <span class="t3-dock-b-chevron" aria-hidden="true">›</span>
                    </div>
                  </div>
                `;
              }

              const tpsSummary = tpsEnabled ? tpsStore.getThreadSummary() : null;
              const tpsTurn = tpsSummary ? tpsSummary.currentTurn : null;
              const toolAnalysis = toolsEnabled ? toolStore.getThreadAnalysis() : null;
              const toolTurn = toolAnalysis ? toolAnalysis.currentTurn : null;

              const isHuman = Boolean(toolTurn && toolTurn.activeHumanCount > 0);
              const isTool = Boolean(
                (toolTurn && toolTurn.activeToolCount > 0) || (tpsTurn && tpsTurn.waitingOnTool)
              );
              const isRunning = Boolean(
                (tpsTurn && tpsTurn.isRunning) || (toolTurn && toolTurn.isRunning)
              );

              const dotCls = isHuman
                ? "is-human"
                : isTool
                  ? "is-tool"
                  : isRunning
                    ? "is-running"
                    : "";

              const badgeText = isHuman
                ? t("pillHuman")
                : isTool
                  ? t("badgeTool")
                  : tpsTurn && tpsTurn.ttftPending
                    ? t("badgeWaiting")
                    : isRunning
                      ? t("badgeStreaming")
                      : tpsTurn || toolTurn
                        ? t("badgeDone")
                        : t("badgeIdle");
              const badgeCls = isHuman
                ? "is-human"
                : isTool
                  ? "is-warn"
                  : isRunning
                    ? "is-running"
                    : "";

              // Hero metric (left)
              let heroLeftHtml;
              if (tpsEnabled && tpsTurn) {
                if (tpsTurn.ttftPending) {
                  heroLeftHtml = `
                    <span class="t3-dock-b-speed t3-hud-metric">${escapeHtml(TpsEngine.formatTtft(tpsTurn.liveTtftMs))}…</span>
                    <span class="t3-dock-b-unit t3-hud-metric">TTFT</span>
                  `;
                } else {
                  const prefix = tpsTurn.isEstimated ? "~" : "";
                  const speedVal =
                    tpsTurn.displayTps > 0 ? `${prefix}${TpsEngine.formatTps(tpsTurn.displayTps)}` : "--";
                  heroLeftHtml = `
                    <span class="t3-dock-b-speed t3-hud-metric">${escapeHtml(speedVal)}</span>
                    <span class="t3-dock-b-unit t3-hud-metric">tok/s</span>
                  `;
                }
              } else if (toolsEnabled && toolTurn) {
                heroLeftHtml = `
                  <span class="t3-dock-b-speed t3-hud-metric">${escapeHtml(ToolEngine.formatDuration(toolTurn.toolExecMs))}</span>
                  <span class="t3-dock-b-unit t3-hud-metric">${escapeHtml(t("pillCalls", { count: toolTurn.toolCallCount }))}</span>
                `;
              } else {
                heroLeftHtml = `
                  <span class="t3-dock-b-speed t3-hud-metric t3-hud-muted">--</span>
                  <span class="t3-dock-b-unit t3-hud-metric">tok/s</span>
                `;
              }

              // 12-bar pulse sparkline
              const BAR_COUNT = 12;
              let heights;
              if (tpsTurn && Array.isArray(tpsTurn.sparkBars) && tpsTurn.sparkBars.length > 0) {
                const src = tpsTurn.sparkBars;
                heights = new Array(BAR_COUNT);
                const pad = BAR_COUNT - src.length;
                for (let i = 0; i < BAR_COUNT; i++) {
                  heights[i] = i < pad ? 16 : src[i - pad];
                }
              } else if (tpsTurn && tpsTurn.displayTps > 0) {
                const base = Math.max(24, Math.min(86, Math.round(tpsTurn.displayTps * 0.75)));
                heights = [
                  Math.max(18, base - 16),
                  Math.max(20, base - 8),
                  base,
                  Math.min(96, base + 8),
                  Math.min(94, base + 4),
                  Math.max(22, base - 4),
                  Math.min(98, base + 10),
                  Math.min(95, base + 6),
                  base,
                  Math.min(96, base + 8),
                  Math.min(92, base + 3),
                  base,
                ];
              } else {
                heights = [16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16];
              }

              const sparkHtml = heights
                .map((h, i) => {
                  let cls = "";
                  if (isHuman && i >= 6) cls = " is-human";
                  else if (isTool && i >= 6) cls = " is-tool";
                  else if (isRunning && i === BAR_COUNT - 1) cls = " is-last";
                  else if (!tpsTurn && !toolTurn) cls = " is-idle";
                  return `<span class="t3-dock-b-bar${cls}" style="height:${h}%"></span>`;
                })
                .join("");

              // Model / Tool / Human time split bar
              let modelPct = 100;
              let toolPct = 0;
              let humanPct = 0;
              if (toolTurn && toolTurn.wallMs > 0) {
                modelPct = Math.round(toolTurn.modelPct);
                toolPct = Math.round(toolTurn.toolPct);
                humanPct = Math.round(toolTurn.humanPct);
              } else if (tpsTurn && tpsTurn.wallMs > 0) {
                toolPct = Math.round((tpsTurn.toolWaitMs / tpsTurn.wallMs) * 100);
                modelPct = Math.max(0, 100 - toolPct);
              } else {
                modelPct = 0;
              }

              const ttftText =
                tpsTurn && tpsTurn.liveTtftMs !== null
                  ? `TTFT ${TpsEngine.formatTtft(tpsTurn.liveTtftMs)}`
                  : "";

              const legendHtml =
                modelPct === 0 && toolPct === 0 && humanPct === 0
                  ? `<span class="t3-hud-muted">${escapeHtml(t("dockedIdleHint"))}</span>`
                  : `
                    <span class="t3-dock-b-legend t3-hud-metric">
                      <span><span class="t3-dock-b-swatch is-model"></span>${modelPct}%</span>
                      <span><span class="t3-dock-b-swatch is-tool"></span>${toolPct}%</span>
                      ${humanPct > 0 ? `<span><span class="t3-dock-b-swatch is-human"></span>${humanPct}%</span>` : ""}
                    </span>
                  `;

              // Footer meta strip: model name + tokens + tool count/duration
              const modelName =
                (tpsTurn && tpsTurn.model) ||
                (toolTurn && toolTurn.model ? TpsEngine.formatModelName(toolTurn.model) : "") ||
                t("pluginTitle");

              const rightMetaParts = [];
              if (tpsEnabled && tpsTurn && tpsTurn.outputTokens > 0) {
                const tokPrefix = tpsTurn.isEstimated ? "~" : "";
                rightMetaParts.push(`${tokPrefix}${TpsEngine.formatTokens(tpsTurn.outputTokens)} tok`);
              }
              if (toolsEnabled && toolTurn && (toolTurn.toolCallCount > 0 || toolTurn.humanWaitCount > 0)) {
                if (toolTurn.activeToolCount > 0) {
                  rightMetaParts.push(
                    `${t("pillRunning", { count: toolTurn.activeToolCount })} · ${ToolEngine.formatDuration(toolTurn.toolExecMs)}`
                  );
                } else {
                  rightMetaParts.push(
                    `${t("pillCalls", { count: toolTurn.toolCallCount })} · ${ToolEngine.formatDuration(toolTurn.toolExecMs)}`
                  );
                }
              }
              const rightMeta = rightMetaParts.join(" · ");

              return `
                <div class="t3-dock-b">
                  <div class="t3-dock-b-hero">
                    <span class="t3-dock-b-speed-row">
                      <span class="t3-hud-dot ${dotCls}"></span>
                      ${heroLeftHtml}
                    </span>
                    <span class="t3-dock-b-hero-right">
                      <span class="t3-hud-badge ${badgeCls}">${escapeHtml(badgeText)}</span>
                      <span class="t3-dock-b-chevron" aria-hidden="true">›</span>
                    </span>
                  </div>
                  <div class="t3-dock-b-spark" aria-hidden="true">${sparkHtml}</div>
                  <div class="t3-dock-b-split">
                    <div class="t3-dock-b-stack">
                      <span class="t3-dock-b-stack-seg is-model" style="width:${modelPct}%"></span>
                      <span class="t3-dock-b-stack-seg is-tool" style="width:${toolPct}%"></span>
                      <span class="t3-dock-b-stack-seg is-human" style="width:${humanPct}%"></span>
                    </div>
                    <div class="t3-dock-b-meta-row">
                      ${legendHtml}
                      ${ttftText ? `<span class="t3-hud-metric t3-hud-muted">${escapeHtml(ttftText)}</span>` : ""}
                    </div>
                  </div>
                  <div class="t3-dock-b-foot t3-hud-metric">
                    <span class="t3-dock-b-model" title="${escapeHtml(modelName)}">${escapeHtml(modelName)}</span>
                    ${rightMeta ? `<span class="t3-dock-b-summary">${escapeHtml(rightMeta)}</span>` : ""}
                  </div>
                </div>
              `;
            },
          });
        }

        let lastSettingsSig = "";
        ctx.registerHudTab({
          id: "monitor-settings",
          order: 900,
          role: "settings",
          getLabel: () => t("tabSettings"),
          getTitle: () => `⚙ ${t("pluginTitle")}`,
          unmount() {
            lastSettingsSig = "";
          },
          render(container, { forceMount }) {
            const currentPref = ctx.getLocalePreference();
            const detected = ctx.getDetectedLocale();
            const currentHudMode = typeof ctx.getHudMode === "function" ? ctx.getHudMode() : "floating";
            const otherPlugins = ctx.host.listPlugins().filter((p) => p.id !== "monitor");
            const otherSig = otherPlugins.map((p) => `${p.id}:${p.enabled ? 1 : 0}`).join(",");
            const sig = `${ctx.getLocale()}|${currentPref}|${detected}|${currentHudMode}|${settings.modules.tps ? 1 : 0}|${settings.modules.toolProfiler ? 1 : 0}|${settings.pillShowTtft ? 1 : 0}|${settings.pillShowTools ? 1 : 0}|${otherSig}`;
            if (!forceMount && sig === lastSettingsSig) return;
            lastSettingsSig = sig;

            const localeOptionsHtml = LOCALE_OPTIONS.map((opt) => {
              const label = opt.labelKey ? t(opt.labelKey, { locale: detected }) : opt.label;
              const selected = currentPref === opt.value ? " selected" : "";
              return `<option value="${escapeHtml(opt.value)}"${selected}>${escapeHtml(label)}</option>`;
            }).join("");

            const otherPluginsHtml =
              otherPlugins.length > 0
                ? `
                  <div class="t3-hud-section-title" style="margin-top:12px">
                    <span>${escapeHtml(t("sectionOtherPlugins", { count: otherPlugins.length }))}</span>
                  </div>
                  <div class="t3-hud-list">
                    ${otherPlugins
                      .map(
                        (p) => `
                          <div class="t3-hud-row">
                            <div class="t3-hud-row-left">
                              <span class="t3-hud-row-name">${escapeHtml(p.name)} <span class="t3-hud-muted" style="font-weight:400">v${escapeHtml(p.version)}</span></span>
                              <span class="t3-hud-row-meta">${escapeHtml(p.description)}</span>
                            </div>
                            <div class="t3-hud-row-right">
                              <button type="button" class="t3-hud-link-btn" data-toggle-plugin="${escapeHtml(p.id)}">${escapeHtml(p.enabled ? t("disable") : t("enable"))}</button>
                            </div>
                          </div>
                        `
                      )
                      .join("")}
                  </div>
                `
                : "";

            const viewClass = forceMount ? "t3-hud-tab-view" : "t3-hud-tab-view-static";
            container.innerHTML = `
              <div class="${viewClass}">
                <div class="t3-hud-section-title" style="margin-top:0">
                  <span>${escapeHtml(t("sectionModules"))}</span>
                  <span class="t3-hud-muted">v0.3.0</span>
                </div>
                <div class="t3-hud-list">
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">⚡ ${escapeHtml(t("modTpsName"))}</span>
                      <span class="t3-hud-row-meta">${escapeHtml(t("modTpsDesc"))}</span>
                    </div>
                    <div class="t3-hud-row-right">
                      ${renderSwitch(`data-toggle-module="tps" aria-label="${escapeHtml(t("modTpsName"))}"`, settings.modules.tps)}
                    </div>
                  </div>
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">🛠 ${escapeHtml(t("modToolsName"))}</span>
                      <span class="t3-hud-row-meta">${escapeHtml(t("modToolsDesc"))}</span>
                    </div>
                    <div class="t3-hud-row-right">
                      ${renderSwitch(`data-toggle-module="toolProfiler" aria-label="${escapeHtml(t("modToolsName"))}"`, settings.modules.toolProfiler)}
                    </div>
                  </div>
                </div>

                <div class="t3-hud-section-title" style="margin-top:12px">
                  <span>${escapeHtml(t("sectionPill"))}</span>
                </div>
                <div class="t3-hud-list">
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">${escapeHtml(t("pillShowTtftName"))}</span>
                      <span class="t3-hud-row-meta">${escapeHtml(t("pillShowTtftDesc"))}</span>
                    </div>
                    <div class="t3-hud-row-right">
                      ${renderSwitch(
                        `data-toggle-pref="pillShowTtft" aria-label="${escapeHtml(t("pillShowTtftName"))}"`,
                        settings.pillShowTtft,
                        !settings.modules.tps
                      )}
                    </div>
                  </div>
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">${escapeHtml(t("pillShowToolsName"))}</span>
                      <span class="t3-hud-row-meta">${escapeHtml(t("pillShowToolsDesc"))}</span>
                    </div>
                    <div class="t3-hud-row-right">
                      ${renderSwitch(
                        `data-toggle-pref="pillShowTools" aria-label="${escapeHtml(t("pillShowToolsName"))}"`,
                        settings.pillShowTools,
                        !settings.modules.toolProfiler
                      )}
                    </div>
                  </div>
                </div>

                <div class="t3-hud-section-title" style="margin-top:12px">
                  <span>${escapeHtml(t("sectionGeneral"))}</span>
                </div>
                <div class="t3-hud-list">
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">${escapeHtml(t("displayModeLabel"))}</span>
                      <span class="t3-hud-row-meta">${escapeHtml(t("displayModeDesc"))}</span>
                    </div>
                    <div class="t3-hud-row-right">
                      <select class="t3-hud-select" data-action="select-hud-mode" aria-label="${escapeHtml(t("displayModeLabel"))}">
                        <option value="floating"${currentHudMode === "floating" ? " selected" : ""}>${escapeHtml(t("modeFloating"))}</option>
                        <option value="sidebar"${currentHudMode === "sidebar" ? " selected" : ""}>${escapeHtml(t("modeSidebar"))}</option>
                        <option value="thread-details"${currentHudMode === "thread-details" ? " selected" : ""}>${escapeHtml(t("modeThreadDetails"))}</option>
                      </select>
                    </div>
                  </div>
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">${escapeHtml(t("languageLabel"))}</span>
                      <span class="t3-hud-row-meta">${escapeHtml(t("languageDesc"))}</span>
                    </div>
                    <div class="t3-hud-row-right">
                      <select class="t3-hud-select" data-action="select-locale" aria-label="${escapeHtml(t("languageLabel"))}">
                        ${localeOptionsHtml}
                      </select>
                    </div>
                  </div>
                </div>
                ${otherPluginsHtml}
              </div>
            `;

            for (const btn of container.querySelectorAll("[data-toggle-module]")) {
              btn.addEventListener("click", () => {
                const modKey = btn.dataset.toggleModule;
                setModuleEnabled(modKey, !settings.modules[modKey]);
              });
            }

            for (const btn of container.querySelectorAll("[data-toggle-pref]")) {
              btn.addEventListener("click", () => {
                const prefKey = btn.dataset.togglePref;
                setPreference(prefKey, !settings[prefKey]);
              });
            }

            const hudModeSelect = container.querySelector('[data-action="select-hud-mode"]');
            if (hudModeSelect && typeof ctx.setHudMode === "function") {
              hudModeSelect.addEventListener("change", () => {
                ctx.setHudMode(hudModeSelect.value);
              });
            }

            const localeSelect = container.querySelector('[data-action="select-locale"]');
            if (localeSelect) {
              localeSelect.addEventListener("change", () => {
                ctx.setLocalePreference(localeSelect.value);
              });
            }

            for (const btn of container.querySelectorAll("[data-toggle-plugin]")) {
              btn.addEventListener("click", () => {
                const targetId = btn.dataset.togglePlugin;
                ctx.host.setEnabled(targetId, !ctx.host.isEnabled(targetId));
              });
            }
          },
        });

        // Initial mount according to persisted settings
        syncModuleState("tps");
        syncModuleState("toolProfiler");
        if (typeof ctx.onHudModeChange === "function") {
          ctx.onHudModeChange(() => ctx.requestHudRender());
        }

        const api = {
          getSettings: () => ({
            modules: { ...settings.modules },
            pillShowTtft: settings.pillShowTtft,
            pillShowTools: settings.pillShowTools,
          }),
          setModuleEnabled,
          setPreference,
          tpsStore,
          toolStore,
        };

        root.__T3_MONITOR__ = api;
        root.__T3_TPS__ = {
          store: tpsStore,
          engine: TpsEngine,
          getSummary: () => tpsStore.getThreadSummary(),
          getLeaderboard: () => tpsStore.getModelLeaderboard(),
        };
        root.__T3_TOOL_PROFILER__ = {
          store: toolStore,
          engine: ToolEngine,
          getThreadAnalysis: () => toolStore.getThreadAnalysis(),
          getHistoryAnalysis: () => toolStore.getHistoryAnalysis(),
        };

        return {
          api,
          dispose() {
            if (sharedTickTimer) {
              clearInterval(sharedTickTimer);
              sharedTickTimer = null;
            }
            for (const [key, dispose] of [...mountedModules.entries()]) {
              mountedModules.delete(key);
              try {
                dispose();
              } catch {
                // Ignore
              }
            }
          },
        };
      },
    };
  }

  root.T3MonitorPluginFactory = {
    SETTINGS_STORAGE_KEY,
    DEFAULT_SETTINGS,
    createMonitorPluginDefinition,
  };

  if (root.T3CodePlugin && root.T3TpsEngine && root.T3ToolProfilerEngine) {
    root.T3CodePlugin.registerPlugin(
      createMonitorPluginDefinition(root.T3TpsEngine, root.T3ToolProfilerEngine)
    );
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
