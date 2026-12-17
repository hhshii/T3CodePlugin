/**
 * T3CodePlugin — Shared HUD Shell.
 *
 * Hosts a single draggable floating pill and adaptive popover panel shared by
 * all installed plugins via `registerPillSegment` and `registerHudTab`, plus
 * a built-in Plugins & Language settings tab.
 */
(function initT3CodePluginHud() {
  "use strict";

  const Host = globalThis.T3CodePlugin;
  if (!Host || typeof document === "undefined" || typeof window === "undefined") {
    return;
  }

  const POSITION_STORAGE_KEY = "t3code-plugin:hud:position:v1";
  const LEGACY_POSITION_STORAGE_KEY = "t3code-plugin:tps:position:v1";
  const PLUGINS_TAB_ID = "__plugins__";

  const MESSAGES = {
    en: {
      panelTitle: "T3 Plugins",
      tabPlugins: "Plugins",
      footerHint: "Option+T toggle · Drag to move",
      footerHintSidebar: "Option+T toggle · Docked in sidebar",
      footerHintThreadDetails: "Option+T toggle · Docked in thread details",
      resetPos: "Reset pos",
      pillTooltip: "Click to open T3CodePlugin · Drag to reposition · Double-click to reset",
      sidebarTooltip: "Click to open T3CodePlugin panel",
      pillIdle: "Plugins",
      pluginsTitle: "Installed Plugins ({count})",
      displayModeLabel: "Display Position",
      displayModeDesc: "Floating pill, sidebar, or thread details",
      modeFloating: "Floating Pill",
      modeSidebar: "Docked in Sidebar",
      modeThreadDetails: "Thread Details",
      languageLabel: "Language",
      languageDesc: "Syncs automatically with T3 Code",
      followT3: "Follow T3 ({locale})",
      enable: "Enable",
      disable: "Disable",
      emptyPlugins: "No plugins registered.",
    },
    zh: {
      panelTitle: "T3 插件",
      tabPlugins: "插件",
      footerHint: "Option+T 显隐 · 拖动移动",
      footerHintSidebar: "Option+T 显隐 · 已融合至侧边栏",
      footerHintThreadDetails: "Option+T 显隐 · 已融合至会话详情",
      resetPos: "复位",
      pillTooltip: "点击展开插件面板 · 拖动调整位置 · 双击复位",
      sidebarTooltip: "点击展开 T3 插件详细面板",
      pillIdle: "插件",
      pluginsTitle: "已安装插件 ({count})",
      displayModeLabel: "展示位置",
      displayModeDesc: "悬浮胶囊、左侧边栏或右侧会话详情",
      modeFloating: "悬浮胶囊",
      modeSidebar: "融合侧边栏",
      modeThreadDetails: "融合会话详情",
      languageLabel: "界面语言",
      languageDesc: "默认自动跟随 T3 Code 语言",
      followT3: "跟随 T3 ({locale})",
      enable: "启用",
      disable: "停用",
      emptyPlugins: "暂无已注册插件。",
    },
    "zh-TW": {
      panelTitle: "T3 外掛",
      tabPlugins: "外掛",
      footerHint: "Option+T 顯隱 · 拖曳移動",
      footerHintSidebar: "Option+T 顯隱 · 已融合至側邊欄",
      footerHintThreadDetails: "Option+T 顯隱 · 已融合至對話詳情",
      resetPos: "重設位置",
      pillTooltip: "點擊展開外掛面板 · 拖曳調整位置 · 雙擊重設",
      sidebarTooltip: "點擊展開 T3 外掛詳細面板",
      pillIdle: "外掛",
      pluginsTitle: "已安裝外掛 ({count})",
      displayModeLabel: "顯示位置",
      displayModeDesc: "懸浮膠囊、左側邊欄或右側對話詳情",
      modeFloating: "懸浮膠囊",
      modeSidebar: "融合側邊欄",
      modeThreadDetails: "融合對話詳情",
      languageLabel: "介面語言",
      languageDesc: "預設自動跟隨 T3 Code 語言",
      followT3: "跟隨 T3 ({locale})",
      enable: "啟用",
      disable: "停用",
      emptyPlugins: "尚無已註冊外掛。",
    },
    ja: {
      panelTitle: "T3 プラグイン",
      tabPlugins: "プラグイン",
      footerHint: "Option+T 表示切替 · ドラッグ移動",
      footerHintSidebar: "Option+T 表示切替 · サイドバー統合中",
      footerHintThreadDetails: "Option+T 表示切替 · スレッド詳細に統合中",
      resetPos: "位置リセット",
      pillTooltip: "クリックで詳細表示 · ドラッグで移動 · ダブルクリックでリセット",
      sidebarTooltip: "クリックで T3 プラグインパネルを開く",
      pillIdle: "プラグイン",
      pluginsTitle: "導入済みプラグイン ({count})",
      displayModeLabel: "表示位置",
      displayModeDesc: "フローティング、サイドバー、またはスレッド詳細に統合",
      modeFloating: "フローティング",
      modeSidebar: "サイドバー統合",
      modeThreadDetails: "スレッド詳細に統合",
      languageLabel: "表示言語",
      languageDesc: "T3 Code の言語設定に自動追従",
      followT3: "T3 に合わせる ({locale})",
      enable: "有効化",
      disable: "無効化",
      emptyPlugins: "プラグインは登録されていません。",
    },
    ko: {
      panelTitle: "T3 플러그인",
      tabPlugins: "플러그인",
      footerHint: "Option+T 표시 전환 · 드래그 이동",
      footerHintSidebar: "Option+T 표시 전환 · 사이드바 통합됨",
      footerHintThreadDetails: "Option+T 표시 전환 · 스레드 세부정보에 통합됨",
      resetPos: "위치 초기화",
      pillTooltip: "클릭하여 패널 열기 · 드래그로 이동 · 더블클릭으로 초기화",
      sidebarTooltip: "클릭하여 T3 플러그인 패널 열기",
      pillIdle: "플러그인",
      pluginsTitle: "설치된 플러그인 ({count})",
      displayModeLabel: "표시 위치",
      displayModeDesc: "플로팅 바, 사이드바 또는 스레드 세부정보에 통합",
      modeFloating: "플로팅 바",
      modeSidebar: "사이드바 통합",
      modeThreadDetails: "스레드 세부정보 통합",
      languageLabel: "언어",
      languageDesc: "T3 Code 언어 설정을 자동으로 따름",
      followT3: "T3 설정 따름 ({locale})",
      enable: "활성화",
      disable: "비활성화",
      emptyPlugins: "등록된 플러그인이 없습니다.",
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

  const STATUS_PRIORITY = {
    idle: 0,
    running: 1,
    tool: 2,
    human: 3,
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function mountHud() {
    if (document.getElementById("t3-hud-root")) return;

    const t = Host.createTranslator(MESSAGES);
    const storage = Host.storage;

    const root = document.createElement("div");
    root.id = "t3-hud-root";
    root.innerHTML = `
      <div class="t3-hud-panel" data-align="bottom-right" role="dialog" aria-label="T3CodePlugin">
        <div class="t3-hud-panel-header">
          <div class="t3-hud-panel-title">
            <span data-hud-title></span>
          </div>
          <div class="t3-hud-tabs" role="tablist">
            <span class="t3-hud-tab-indicator" aria-hidden="true"></span>
          </div>
        </div>
        <div class="t3-hud-panel-body"></div>
        <div class="t3-hud-panel-footer">
          <span data-i18n="footerHint"></span>
          <button type="button" class="t3-hud-link-btn" data-action="reset-pos" data-i18n="resetPos"></button>
        </div>
      </div>
      <button type="button" class="t3-hud-pill" aria-expanded="false">
        <span class="t3-hud-dot"></span>
        <span class="t3-hud-pill-content"></span>
        <span class="t3-hud-sidebar-chevron" aria-hidden="true">›</span>
      </button>
    `;

    document.body.appendChild(root);

    const panel = root.querySelector(".t3-hud-panel");
    const panelTitleEl = root.querySelector("[data-hud-title]");
    const tabsBar = root.querySelector(".t3-hud-tabs");
    const tabIndicator = root.querySelector(".t3-hud-tab-indicator");
    const panelBody = root.querySelector(".t3-hud-panel-body");
    const pill = root.querySelector(".t3-hud-pill");
    const dot = root.querySelector(".t3-hud-dot");
    const pillContent = root.querySelector(".t3-hud-pill-content");
    const footerHintEl = panel.querySelector('[data-i18n="footerHint"]');
    const resetPosBtn = panel.querySelector('[data-action="reset-pos"]');
    const staticI18nNodes = [...panel.querySelectorAll("[data-i18n]")];

    let isOpen = false;
    let dockedTarget = null; // null | "sidebar" | "thread-details"
    let savedFloatingPos = null;
    let activeTabId = null;
    let mountedTabId = null;
    let mountedTabDef = null;
    let lastTabSig = "";
    let lastLabelSig = "";
    let lastPillHtml = "";
    let lastPluginsSig = "";
    let tabsDirty = true;
    let labelsDirty = true;
    let renderRafId = null;
    let renderThrottleTimer = null;
    let lastRenderAtMs = 0;
    const MIN_LIVE_RENDER_MS = 100;

    let sidebarAttrObserver = null;
    let sidebarSearchObserver = null;
    let observedSidebarEl = null;
    let sidebarSyncScheduled = false;

    function getAllTabs() {
      const registered = Host.listHudTabs();
      const hasSettingsTab = registered.some((tab) => tab.role === "settings");
      if (hasSettingsTab) {
        return registered;
      }
      return [
        ...registered,
        {
          id: PLUGINS_TAB_ID,
          order: 9999,
          role: "settings",
          getLabel: () => t("tabPlugins"),
          getTitle: () => `⚡ ${t("panelTitle")}`,
        },
      ];
    }

    function ensureValidActiveTab(tabs) {
      if (activeTabId && tabs.some((tab) => tab.id === activeTabId)) {
        return activeTabId;
      }
      activeTabId = tabs.length > 0 ? tabs[0].id : PLUGINS_TAB_ID;
      return activeTabId;
    }

    function updatePanelAlignment() {
      const rect = pill.getBoundingClientRect();
      if (dockedTarget === "sidebar") {
        panel.dataset.align = "sidebar-right";
        const panelWidth = 404;
        const left = Math.min(
          Math.max(12, Math.round(rect.right + 10)),
          Math.max(12, window.innerWidth - panelWidth - 12)
        );
        const bottom = Math.max(12, Math.round(window.innerHeight - rect.bottom));
        panel.style.left = `${left}px`;
        panel.style.bottom = `${bottom}px`;
        panel.style.right = "auto";
        panel.style.top = "auto";
        return;
      }
      if (dockedTarget === "thread-details") {
        panel.dataset.align = "thread-details-left";
        const panelWidth = Math.min(404, window.innerWidth - 24);
        const preferredLeft = Math.round(rect.left - panelWidth - 10);
        const left =
          preferredLeft >= 12
            ? preferredLeft
            : Math.min(
                Math.max(12, Math.round(rect.right - panelWidth)),
                Math.max(12, window.innerWidth - panelWidth - 12)
              );
        const maxBottom = Math.max(12, window.innerHeight - 120);
        const bottom = Math.min(maxBottom, Math.max(12, Math.round(window.innerHeight - rect.bottom)));
        panel.style.left = `${left}px`;
        panel.style.bottom = `${bottom}px`;
        panel.style.right = "auto";
        panel.style.top = "auto";
        return;
      }
      panel.style.left = "";
      panel.style.bottom = "";
      panel.style.right = "";
      panel.style.top = "";
      const openDown = rect.top < 420 && window.innerHeight - rect.bottom > rect.top;
      const alignLeft = rect.left < 416 && window.innerWidth - rect.left > rect.right;
      const vertical = openDown ? "top" : "bottom";
      const horizontal = alignLeft ? "left" : "right";
      panel.dataset.align = `${vertical}-${horizontal}`;
    }

    function findSidebarMountTarget() {
      const sidebar =
        document.querySelector('[data-slot="sidebar"][data-side="left"]') ||
        document.querySelector('[data-slot="sidebar"]');
      if (!sidebar) return null;
      const state = sidebar.getAttribute("data-state");
      if (state === "collapsed") return null;
      const container =
        sidebar.querySelector('[data-slot="sidebar-footer"]') ||
        sidebar.querySelector('[data-slot="sidebar-inner"]');
      if (!container) return null;
      return { sidebar, container };
    }

    function findThreadDetailsMountTarget() {
      const cards = document.querySelectorAll("[data-thread-details-card]");
      if (cards.length === 0) return null;
      let chosen = null;
      for (const card of cards) {
        if (card.offsetWidth > 0 && card.offsetHeight > 0) {
          chosen = card;
          break;
        }
      }
      if (!chosen) chosen = cards[0];
      return { card: chosen, container: chosen };
    }

    function disconnectDockObservers() {
      if (sidebarAttrObserver) {
        sidebarAttrObserver.disconnect();
        sidebarAttrObserver = null;
      }
      if (sidebarSearchObserver) {
        sidebarSearchObserver.disconnect();
        sidebarSearchObserver = null;
      }
      observedSidebarEl = null;
    }

    function scheduleDockSync() {
      if (sidebarSyncScheduled) return;
      sidebarSyncScheduled = true;
      requestAnimationFrame(() => {
        sidebarSyncScheduled = false;
        syncHostAttachment();
      });
    }

    function ensureSidebarObservers(sidebarEl) {
      if (typeof MutationObserver !== "function") return;
      if (sidebarEl) {
        if (sidebarSearchObserver) {
          sidebarSearchObserver.disconnect();
          sidebarSearchObserver = null;
        }
        if (observedSidebarEl !== sidebarEl) {
          if (sidebarAttrObserver) sidebarAttrObserver.disconnect();
          observedSidebarEl = sidebarEl;
          sidebarAttrObserver = new MutationObserver(scheduleDockSync);
          sidebarAttrObserver.observe(sidebarEl, {
            attributes: true,
            attributeFilter: ["data-state", "data-collapsible", "class", "style"],
          });
        }
      } else if (!sidebarSearchObserver && document.body) {
        if (sidebarAttrObserver) {
          sidebarAttrObserver.disconnect();
          sidebarAttrObserver = null;
          observedSidebarEl = null;
        }
        sidebarSearchObserver = new MutationObserver(() => {
          if (document.querySelector('[data-slot="sidebar"]')) {
            scheduleDockSync();
          }
        });
        sidebarSearchObserver.observe(document.body, {
          childList: true,
          subtree: true,
        });
      }
    }

    function ensureThreadDetailsObserver(cardEl) {
      if (typeof MutationObserver !== "function") return;
      if (sidebarAttrObserver) {
        sidebarAttrObserver.disconnect();
        sidebarAttrObserver = null;
        observedSidebarEl = null;
      }
      if (!sidebarSearchObserver && document.body) {
        sidebarSearchObserver = new MutationObserver(() => {
          if (
            (dockedTarget === "thread-details" && !root.isConnected) ||
            (dockedTarget !== "thread-details" && document.querySelector("[data-thread-details-card]"))
          ) {
            scheduleDockSync();
          }
        });
        sidebarSearchObserver.observe(document.body, {
          childList: true,
          subtree: true,
        });
      }
      if (cardEl && !observedSidebarEl) {
        observedSidebarEl = cardEl;
      }
    }

    function syncHostAttachment() {
      const desiredMode = typeof Host.getHudMode === "function" ? Host.getHudMode() : "floating";
      if (desiredMode === "sidebar") {
        const target = findSidebarMountTarget();
        if (target) {
          if (root.parentNode !== target.container) {
            target.container.appendChild(root);
          }
          if (panel.parentNode !== document.body) {
            document.body.appendChild(panel);
          }
          dockedTarget = "sidebar";
          root.classList.add("is-sidebar");
          root.classList.remove("is-thread-details");
          panel.classList.add("is-docked-panel", "is-sidebar-panel");
          panel.classList.remove("is-thread-details-panel");
          root.style.left = "";
          root.style.top = "";
          root.style.right = "";
          root.style.bottom = "";
          ensureSidebarObservers(target.sidebar);
          labelsDirty = true;
          if (isOpen) updatePanelAlignment();
          return;
        }
        const existingSidebar =
          document.querySelector('[data-slot="sidebar"][data-side="left"]') ||
          document.querySelector('[data-slot="sidebar"]');
        ensureSidebarObservers(existingSidebar || null);
      } else if (desiredMode === "thread-details") {
        const target = findThreadDetailsMountTarget();
        if (target) {
          if (root.parentNode !== target.container) {
            target.container.appendChild(root);
          }
          if (panel.parentNode !== document.body) {
            document.body.appendChild(panel);
          }
          dockedTarget = "thread-details";
          root.classList.add("is-thread-details");
          root.classList.remove("is-sidebar");
          panel.classList.add("is-docked-panel", "is-thread-details-panel");
          panel.classList.remove("is-sidebar-panel");
          root.style.left = "";
          root.style.top = "";
          root.style.right = "";
          root.style.bottom = "";
          ensureThreadDetailsObserver(target.card);
          labelsDirty = true;
          if (isOpen) updatePanelAlignment();
          return;
        }
        ensureThreadDetailsObserver(null);
      } else {
        disconnectDockObservers();
      }

      const wasDocked = dockedTarget !== null;
      dockedTarget = null;
      root.classList.remove("is-sidebar", "is-thread-details");
      panel.classList.remove("is-docked-panel", "is-sidebar-panel", "is-thread-details-panel");
      if (root.parentNode !== document.body) {
        document.body.appendChild(root);
      }
      if (panel.parentNode !== root) {
        root.insertBefore(panel, pill);
      }
      if (wasDocked) {
        applyPosition(savedFloatingPos);
        labelsDirty = true;
      } else if (isOpen) {
        updatePanelAlignment();
      }
    }

    function updateTabIndicator(immediate = false) {
      const activeBtn = tabsBar.querySelector(`.t3-hud-tab[data-tab="${CSS.escape(activeTabId || "")}"]`);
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
        void tabIndicator.offsetWidth;
        tabIndicator.style.transition = "";
      }
    }

    function syncTabButtons(tabs) {
      if (!tabsDirty) return;
      tabsDirty = false;
      const sig = tabs
        .map((tab) => `${tab.id}:${typeof tab.getLabel === "function" ? tab.getLabel() : tab.label || tab.id}`)
        .join("|");
      if (sig === lastTabSig) {
        for (const btn of tabsBar.querySelectorAll(".t3-hud-tab")) {
          const selected = btn.dataset.tab === activeTabId;
          btn.classList.toggle("is-active", selected);
          btn.setAttribute("aria-selected", String(selected));
        }
        return;
      }
      lastTabSig = sig;

      for (const oldBtn of [...tabsBar.querySelectorAll(".t3-hud-tab")]) {
        oldBtn.remove();
      }
      for (const tab of tabs) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "t3-hud-tab";
        btn.dataset.tab = tab.id;
        btn.setAttribute("role", "tab");
        const selected = tab.id === activeTabId;
        btn.classList.toggle("is-active", selected);
        btn.setAttribute("aria-selected", String(selected));
        btn.textContent = typeof tab.getLabel === "function" ? tab.getLabel() : tab.label || tab.id;
        btn.addEventListener("click", () => {
          if (activeTabId === tab.id) return;
          activeTabId = tab.id;
          labelsDirty = true;
          for (const el of tabsBar.querySelectorAll(".t3-hud-tab")) {
            const isSel = el.dataset.tab === activeTabId;
            el.classList.toggle("is-active", isSel);
            el.setAttribute("aria-selected", String(isSel));
          }
          updateTabIndicator(false);
          render({ forcePanelMount: true });
        });
        tabsBar.appendChild(btn);
      }

      if (isOpen) {
        requestAnimationFrame(() => updateTabIndicator(true));
      }
    }

    function syncStaticLabels(activeTab) {
      const nextTitle =
        activeTab && typeof activeTab.getTitle === "function"
          ? activeTab.getTitle()
          : `⚡ ${t("panelTitle")}`;
      const labelSig = `${Host.getLocale()}|${dockedTarget || "floating"}|${nextTitle}`;
      if (!labelsDirty && labelSig === lastLabelSig) return;
      labelsDirty = false;
      lastLabelSig = labelSig;

      for (const node of staticI18nNodes) {
        let key = node.dataset.i18n;
        if (node === footerHintEl) {
          if (dockedTarget === "sidebar") key = "footerHintSidebar";
          else if (dockedTarget === "thread-details") key = "footerHintThreadDetails";
        }
        const nextText = t(key);
        if (node.textContent !== nextText) {
          node.textContent = nextText;
        }
      }
      if (resetPosBtn) {
        resetPosBtn.style.display = dockedTarget ? "none" : "";
      }
      if (panelTitleEl.textContent !== nextTitle) {
        panelTitleEl.textContent = nextTitle;
      }
      pill.title = dockedTarget ? t("sidebarTooltip") : t("pillTooltip");
      panel.setAttribute("aria-label", `T3CodePlugin — ${t("panelTitle")}`);
    }

    function applyPosition(pos) {
      savedFloatingPos = pos;
      if (dockedTarget) return;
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
      const savedRaw =
        storage?.getItem(POSITION_STORAGE_KEY) || storage?.getItem(LEGACY_POSITION_STORAGE_KEY);
      const savedPos = savedRaw ? JSON.parse(savedRaw) : null;
      if (savedPos && Number.isFinite(savedPos.x) && Number.isFinite(savedPos.y)) {
        applyPosition(savedPos);
      }
    } catch {
      // Ignore storage errors
    }

    function unmountCurrentTab() {
      if (mountedTabDef && typeof mountedTabDef.unmount === "function") {
        try {
          mountedTabDef.unmount(panelBody);
        } catch {
          // Isolate plugin unmount errors
        }
      }
      mountedTabId = null;
      mountedTabDef = null;
    }

    function setPanelOpen(nextOpen) {
      if (isOpen === nextOpen) return;
      isOpen = nextOpen;
      if (isOpen) {
        updatePanelAlignment();
        unmountCurrentTab();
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
      if (dockedTarget) {
        dragState = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          originX: 0,
          originY: 0,
          moved: false,
          docked: true,
        };
        return;
      }
      const rect = root.getBoundingClientRect();
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: rect.left,
        originY: rect.top,
        moved: false,
        docked: false,
      };
      pill.setPointerCapture(e.pointerId);
    });

    pill.addEventListener("pointermove", (e) => {
      if (!dragState || dragState.docked || e.pointerId !== dragState.pointerId) return;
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
        savedFloatingPos = { x: Math.round(rect.left), y: Math.round(rect.top) };
        updatePanelAlignment();
        try {
          storage?.setItem(POSITION_STORAGE_KEY, JSON.stringify(savedFloatingPos));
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
      if (dockedTarget) return;
      e.preventDefault();
      applyPosition(null);
      try {
        storage?.removeItem(POSITION_STORAGE_KEY);
        storage?.removeItem(LEGACY_POSITION_STORAGE_KEY);
      } catch {
        // Ignore
      }
    });

    resetPosBtn.addEventListener("click", () => {
      applyPosition(null);
      try {
        storage?.removeItem(POSITION_STORAGE_KEY);
        storage?.removeItem(LEGACY_POSITION_STORAGE_KEY);
      } catch {
        // Ignore
      }
    });

    document.addEventListener("pointerdown", (e) => {
      if (!isOpen) return;
      if (!root.contains(e.target) && !panel.contains(e.target)) {
        setPanelOpen(false);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setPanelOpen(false);
        return;
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === "KeyT") {
        e.preventDefault();
        const willHide = !root.classList.contains("t3-hud-hidden");
        if (willHide && isOpen) setPanelOpen(false);
        root.classList.toggle("t3-hud-hidden", willHide);
      }
    });

    window.addEventListener("resize", () => {
      if (isOpen) {
        updatePanelAlignment();
        updateTabIndicator(true);
      }
    });

    function renderPluginsTab(forceMount) {
      const list = Host.listPlugins();
      const currentPref = Host.getLocalePreference();
      const detected = Host.getDetectedLocale();
      const currentHudMode = typeof Host.getHudMode === "function" ? Host.getHudMode() : "floating";
      const sig = `${Host.getLocale()}|${currentPref}|${detected}|${currentHudMode}|${list.map((p) => `${p.id}:${p.enabled ? 1 : 0}`).join(",")}`;
      if (!forceMount && mountedTabId === PLUGINS_TAB_ID && sig === lastPluginsSig) {
        return;
      }
      lastPluginsSig = sig;
      mountedTabId = PLUGINS_TAB_ID;
      mountedTabDef = null;

      const localeOptionsHtml = LOCALE_OPTIONS.map((opt) => {
        const label = opt.labelKey ? t(opt.labelKey, { locale: detected }) : opt.label;
        const selected = currentPref === opt.value ? " selected" : "";
        return `<option value="${escapeHtml(opt.value)}"${selected}>${escapeHtml(label)}</option>`;
      }).join("");

      const rows =
        list.length === 0
          ? `<div class="t3-hud-empty">${escapeHtml(t("emptyPlugins"))}</div>`
          : list
              .map((p) => {
                return `
                  <div class="t3-hud-row">
                    <div class="t3-hud-row-left">
                      <span class="t3-hud-row-name">${escapeHtml(p.name)} <span class="t3-hud-muted" style="font-weight:400">v${escapeHtml(p.version)}</span></span>
                      <span class="t3-hud-row-meta">${escapeHtml(p.description)}</span>
                    </div>
                    <div class="t3-hud-row-right">
                      <button type="button" class="t3-hud-link-btn" data-toggle-plugin="${escapeHtml(p.id)}">${escapeHtml(p.enabled ? t("disable") : t("enable"))}</button>
                    </div>
                  </div>
                `;
              })
              .join("");

      panelBody.innerHTML = `
        <div class="t3-hud-tab-view">
          <div class="t3-hud-row" style="margin-bottom:6px">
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
          <div class="t3-hud-row" style="margin-bottom:10px">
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
          <div class="t3-hud-section-title">
            <span>${escapeHtml(t("pluginsTitle", { count: list.length }))}</span>
            <span class="t3-hud-muted">v${escapeHtml(Host.version)}</span>
          </div>
          <div class="t3-hud-list">${rows}</div>
        </div>
      `;

      const hudModeSelect = panelBody.querySelector('[data-action="select-hud-mode"]');
      if (hudModeSelect && typeof Host.setHudMode === "function") {
        hudModeSelect.addEventListener("change", () => {
          Host.setHudMode(hudModeSelect.value);
        });
      }
      const localeSelect = panelBody.querySelector('[data-action="select-locale"]');
      if (localeSelect) {
        localeSelect.addEventListener("change", () => {
          Host.setLocalePreference(localeSelect.value);
        });
      }
      for (const btn of panelBody.querySelectorAll("[data-toggle-plugin]")) {
        btn.addEventListener("click", () => {
          const targetId = btn.dataset.togglePlugin;
          Host.setEnabled(targetId, !Host.isEnabled(targetId));
        });
      }
    }

    function renderPill() {
      // When docked in sidebar or thread details, render registered multi-row docked widgets
      if (dockedTarget && typeof Host.listDockedWidgets === "function") {
        const widgets = Host.listDockedWidgets();
        const widgetParts = [];
        for (const w of widgets) {
          try {
            const html = typeof w.render === "function" ? w.render({ target: dockedTarget }) : "";
            if (typeof html === "string" && html.trim()) {
              widgetParts.push(html);
            }
          } catch {
            // Isolate docked widget rendering errors
          }
        }
        if (widgetParts.length > 0) {
          root.classList.add("has-docked-widget");
          const nextDockedHtml = widgetParts.join("");
          if (nextDockedHtml !== lastPillHtml) {
            pillContent.innerHTML = nextDockedHtml;
            lastPillHtml = nextDockedHtml;
          }
          return;
        }
      }

      root.classList.remove("has-docked-widget");
      const segments = Host.listPillSegments();
      let topStatus = "idle";
      const htmlParts = [];

      for (const seg of segments) {
        try {
          if (typeof seg.getStatus === "function") {
            const st = seg.getStatus();
            if ((STATUS_PRIORITY[st] || 0) > (STATUS_PRIORITY[topStatus] || 0)) {
              topStatus = st;
            }
          }
          const html = typeof seg.render === "function" ? seg.render() : "";
          if (typeof html === "string" && html.trim()) {
            htmlParts.push(`<span class="t3-hud-pill-segment" data-segment="${escapeHtml(seg.id)}">${html}</span>`);
          }
        } catch {
          // Isolate segment rendering errors
        }
      }

      dot.classList.remove("is-running", "is-tool", "is-human");
      if (topStatus === "human") dot.classList.add("is-human");
      else if (topStatus === "tool") dot.classList.add("is-tool");
      else if (topStatus === "running") dot.classList.add("is-running");

      const nextPillHtml =
        htmlParts.length > 0
          ? htmlParts.join('<span class="t3-hud-pill-divider" aria-hidden="true"></span>')
          : `<span class="t3-hud-metric t3-hud-muted">⚡ ${escapeHtml(t("pillIdle"))}</span>`;

      if (nextPillHtml !== lastPillHtml) {
        pillContent.innerHTML = nextPillHtml;
        lastPillHtml = nextPillHtml;
      }
    }

    function render(opts = {}) {
      lastRenderAtMs = typeof performance !== "undefined" ? performance.now() : Date.now();
      const forcePanelMount = Boolean(opts.forcePanelMount);
      if (dockedTarget && !root.isConnected) {
        syncHostAttachment();
      }
      renderPill();

      if (!isOpen && !tabsDirty && !labelsDirty) return;

      const tabs = getAllTabs();
      const currentId = ensureValidActiveTab(tabs);
      const activeTab = tabs.find((tab) => tab.id === currentId) || null;

      syncTabButtons(tabs);
      syncStaticLabels(activeTab);

      if (!isOpen) return;

      if (currentId === PLUGINS_TAB_ID || !activeTab || typeof activeTab.render !== "function") {
        if (mountedTabId !== PLUGINS_TAB_ID) {
          unmountCurrentTab();
        }
        renderPluginsTab(forcePanelMount);
        return;
      }

      const switched = mountedTabId !== currentId || forcePanelMount;
      if (mountedTabId !== currentId) {
        unmountCurrentTab();
      }
      mountedTabId = currentId;
      mountedTabDef = activeTab;

      try {
        activeTab.render(panelBody, { forceMount: switched });
      } catch (err) {
        console.error(`[T3CodePlugin] Failed to render HUD tab "${currentId}":`, err);
      }
    }

    function scheduleRender(forcePanelMount = false) {
      if (forcePanelMount) {
        if (renderRafId !== null) {
          cancelAnimationFrame(renderRafId);
          renderRafId = null;
        }
        if (renderThrottleTimer !== null) {
          clearTimeout(renderThrottleTimer);
          renderThrottleTimer = null;
        }
        render({ forcePanelMount: true });
        return;
      }
      if (renderRafId !== null || renderThrottleTimer !== null) return;

      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const elapsed = now - lastRenderAtMs;
      if (elapsed >= MIN_LIVE_RENDER_MS) {
        renderRafId = requestAnimationFrame(() => {
          renderRafId = null;
          render({ forcePanelMount: false });
        });
      } else {
        renderThrottleTimer = setTimeout(() => {
          renderThrottleTimer = null;
          renderRafId = requestAnimationFrame(() => {
            renderRafId = null;
            render({ forcePanelMount: false });
          });
        }, Math.max(16, MIN_LIVE_RENDER_MS - elapsed));
      }
    }

    Host.subscribeHud((reason) => {
      if (reason === "tabs") {
        tabsDirty = true;
        labelsDirty = true;
      } else if (reason === "mode") {
        syncHostAttachment();
        labelsDirty = true;
      }
      scheduleRender(false);
    });
    Host.subscribeRegistry(() => {
      tabsDirty = true;
      labelsDirty = true;
      scheduleRender(false);
    });
    Host.onLocaleChange(() => {
      tabsDirty = true;
      labelsDirty = true;
      scheduleRender(false);
      if (isOpen) {
        requestAnimationFrame(() => updateTabIndicator(false));
      }
    });

    syncHostAttachment();
    render({ forcePanelMount: false });
  }

  Host.onDomReady(mountHud);
})();
