export type MessageKey =
  | "title"
  | "settings"
  | "settingsDesc"
  | "displayMode"
  | "modeThreadDetails"
  | "modeModelInline"
  | "modeThreadDetailsHint"
  | "modeModelInlineHint"
  | "save"
  | "language"
  | "followT3"
  | "modelHistory"
  | "clear"
  | "emptyState"
  | "waitingFirstToken"
  | "toolWait"
  | "liveBadge"
  | "estBadge"
  | "firstTokenLabel"
  | "outputLabel"
  | "peakLabel"
  | "turnsMeta"
  | "turnsMetaNoTtft"
  | "shortcutHint"
  | "inlineTooltip";

export interface LocaleOption {
  value: string;
  label?: string;
  labelKey?: MessageKey;
}

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { value: "auto", labelKey: "followT3" },
  { value: "zh", label: "简体中文" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
];

export const MESSAGES: Record<string, Record<MessageKey, string>> = {
  en: {
    title: "TPS",
    settings: "Settings",
    settingsDesc: "Display mode, language, and speed history",
    displayMode: "Display Mode",
    modeThreadDetails: "Thread Details",
    modeModelInline: "Composer",
    modeThreadDetailsHint: "Show interactive TPS curve inside Thread Details",
    modeModelInlineHint: "Show live tok/s in the composer bar (shows - when idle)",
    save: "Save",
    language: "Language",
    followT3: "Follow T3 ({locale})",
    modelHistory: "Model History",
    clear: "Clear",
    emptyState: "No data",
    waitingFirstToken: "Waiting",
    toolWait: "Tool wait",
    liveBadge: "Live",
    estBadge: "Est",
    firstTokenLabel: "First {ttft}",
    outputLabel: "{tokens} tok",
    peakLabel: "Peak {tps}",
    turnsMeta: "{turns} turns · TTFT {ttft}",
    turnsMetaNoTtft: "{turns} turns",
    shortcutHint: "Option+T opens settings anytime",
    inlineTooltip: "Live speed · Click for settings (Option+T)",
  },
  zh: {
    title: "TPS",
    settings: "设置",
    settingsDesc: "展示模式、界面语言与模型速度记录",
    displayMode: "展示模式",
    modeThreadDetails: "会话详情",
    modeModelInline: "输入框",
    modeThreadDetailsHint: "在会话详情侧边栏展示可悬浮查看的 TPS 曲线",
    modeModelInlineHint: "在输入框底部显示实时 tok/s，空闲时显示 -（点击打开设置）",
    save: "保存",
    language: "界面语言",
    followT3: "跟随 T3 ({locale})",
    modelHistory: "模型速度历史",
    clear: "清空",
    emptyState: "暂无数据",
    waitingFirstToken: "等待首字",
    toolWait: "工具执行中",
    liveBadge: "实时",
    estBadge: "估算",
    firstTokenLabel: "首字 {ttft}",
    outputLabel: "输出 {tokens}",
    peakLabel: "峰值 {tps}",
    turnsMeta: "{turns} 轮 · TTFT {ttft}",
    turnsMetaNoTtft: "{turns} 轮",
    shortcutHint: "任意界面按 Option+T 可打开设置",
    inlineTooltip: "实时生成速度 · 点击打开设置 (Option+T)",
  },
  "zh-TW": {
    title: "TPS",
    settings: "設定",
    settingsDesc: "顯示模式、介面語言與模型速度紀錄",
    displayMode: "顯示模式",
    modeThreadDetails: "對話詳情",
    modeModelInline: "輸入框",
    modeThreadDetailsHint: "在對話詳情側邊欄顯示可懸浮檢視的 TPS 曲線",
    modeModelInlineHint: "在輸入框底部顯示即時 tok/s，待機時顯示 -（點擊開啟設定）",
    save: "儲存",
    language: "介面語言",
    followT3: "跟隨 T3 ({locale})",
    modelHistory: "模型速度歷史",
    clear: "清除",
    emptyState: "尚無資料",
    waitingFirstToken: "等待首字",
    toolWait: "工具執行中",
    liveBadge: "即時",
    estBadge: "估算",
    firstTokenLabel: "首字 {ttft}",
    outputLabel: "輸出 {tokens}",
    peakLabel: "峰值 {tps}",
    turnsMeta: "{turns} 輪 · TTFT {ttft}",
    turnsMetaNoTtft: "{turns} 輪",
    shortcutHint: "任意畫面按 Option+T 可開啟設定",
    inlineTooltip: "即時生成速度 · 點擊開啟設定 (Option+T)",
  },
  ja: {
    title: "TPS",
    settings: "設定",
    settingsDesc: "表示モード、言語、モデル速度履歴",
    displayMode: "表示モード",
    modeThreadDetails: "スレッド詳細",
    modeModelInline: "入力欄",
    modeThreadDetailsHint: "スレッド詳細にホバー確認できる TPS カーブを表示",
    modeModelInlineHint: "入力欄にリアルタイム tok/s を表示（待機時は -、クリックで設定）",
    save: "保存",
    language: "表示言語",
    followT3: "T3 に合わせる ({locale})",
    modelHistory: "モデル速度履歴",
    clear: "クリア",
    emptyState: "データなし",
    waitingFirstToken: "初回トークン待ち",
    toolWait: "ツール待機",
    liveBadge: "ライブ",
    estBadge: "推定",
    firstTokenLabel: "初回 {ttft}",
    outputLabel: "出力 {tokens}",
    peakLabel: "最大 {tps}",
    turnsMeta: "{turns} ターン · TTFT {ttft}",
    turnsMetaNoTtft: "{turns} ターン",
    shortcutHint: "Option+T でいつでも設定を開けます",
    inlineTooltip: "リアルタイム速度 · クリックで設定 (Option+T)",
  },
  ko: {
    title: "TPS",
    settings: "설정",
    settingsDesc: "표시 모드, 언어 및 모델 속도 기록",
    displayMode: "표시 모드",
    modeThreadDetails: "스레드 세부정보",
    modeModelInline: "입력창",
    modeThreadDetailsHint: "스레드 세부정보에 호버 가능한 TPS 곡선 표시",
    modeModelInlineHint: "입력창 하단에 실시간 tok/s 표시 (유휴 시 -, 클릭하여 설정)",
    save: "저장",
    language: "언어",
    followT3: "T3 설정 따름 ({locale})",
    modelHistory: "모델 속도 기록",
    clear: "지우기",
    emptyState: "데이터 없음",
    waitingFirstToken: "첫 토큰 대기",
    toolWait: "도구 실행 중",
    liveBadge: "실시간",
    estBadge: "추정",
    firstTokenLabel: "첫 토큰 {ttft}",
    outputLabel: "출력 {tokens}",
    peakLabel: "최고 {tps}",
    turnsMeta: "{turns} 턴 · TTFT {ttft}",
    turnsMetaNoTtft: "{turns} 턴",
    shortcutHint: "Option+T로 언제든 설정 열기",
    inlineTooltip: "실시간 속도 · 클릭하여 설정 열기 (Option+T)",
  },
};
