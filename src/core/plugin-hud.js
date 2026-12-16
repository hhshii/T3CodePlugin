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
      resetPos: "Reset pos",
      pillTooltip: "Click to open T3CodePlugin · Drag to reposition · Double-click to reset",
      pillIdle: "Plugins",
      pluginsTitle: "Installed Plugins ({count})",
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
      resetPos: "复位",
      pillTooltip: "点击展开插件面板 · 拖动调整位置 · 双击复位",
      pillIdle: "插件",
      pluginsTitle: "已安装插件 ({count})",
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
      resetPos: "重設位置",
      pillTooltip: "點擊展開外掛面板 · 拖曳調整位置 · 雙擊重設",
      pillIdle: "外掛",
      pluginsTitle: "已安裝外掛 ({count})",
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
      resetPos: "位置リセット",
      pillTooltip: "クリックで詳細表示 · ドラッグで移動 · ダブルクリックでリセット",
      pillIdle: "プラグイン",
      pluginsTitle: "導入済みプラグイン ({count})",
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
      resetPos: "위치 초기화",
      pillTooltip: "클릭하여 패널 열기 · 드래그로 이동 · 더블클릭으로 초기화",
      pillIdle: "플러그인",
      pluginsTitle: "설치된 플러그인 ({count})",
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
    const resetPosBtn = root.querySelector('[data-action="reset-pos"]');
    const staticI18nNodes = [...root.querySelectorAll("[data-i18n]")];

    let isOpen = false;
    let activeTabId = null;
    let mountedTabId = null;
    let mountedTabDef = null;
    let lastTabSig = "";
    let lastPillHtml = "";
    let lastPluginsSig = "";
    let renderScheduled = false;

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
      const openDown = rect.top < 420 && window.innerHeight - rect.bottom > rect.top;
      const alignLeft = rect.left < 416 && window.innerWidth - rect.left > rect.right;
      const vertical = openDown ? "top" : "bottom";
      const horizontal = alignLeft ? "left" : "right";
      panel.dataset.align = `${vertical}-${horizontal}`;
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
      const sig = JSON.stringify(
        tabs.map((tab) => [tab.id, typeof tab.getLabel === "function" ? tab.getLabel() : tab.label || tab.id])
      );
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
      for (const node of staticI18nNodes) {
        const nextText = t(node.dataset.i18n);
        if (node.textContent !== nextText) {
          node.textContent = nextText;
        }
      }
      const nextTitle =
        activeTab && typeof activeTab.getTitle === "function"
          ? activeTab.getTitle()
          : `⚡ ${t("panelTitle")}`;
      if (panelTitleEl.textContent !== nextTitle) {
        panelTitleEl.textContent = nextTitle;
      }
      pill.title = t("pillTooltip");
      panel.setAttribute("aria-label", `T3CodePlugin — ${t("panelTitle")}`);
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
          storage?.setItem(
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
      if (!root.contains(e.target)) {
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
      const sig = JSON.stringify([Host.getLocale(), currentPref, detected, list]);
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
      const forcePanelMount = Boolean(opts.forcePanelMount);
      const tabs = getAllTabs();
      const currentId = ensureValidActiveTab(tabs);
      const activeTab = tabs.find((tab) => tab.id === currentId) || null;

      syncTabButtons(tabs);
      syncStaticLabels(activeTab);
      renderPill();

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
        renderScheduled = false;
        render({ forcePanelMount: true });
        return;
      }
      if (renderScheduled) return;
      renderScheduled = true;
      queueMicrotask(() => {
        renderScheduled = false;
        render({ forcePanelMount: false });
      });
    }

    Host.subscribeHud(() => {
      scheduleRender(false);
    });
    Host.subscribeRegistry(() => scheduleRender(false));
    Host.onLocaleChange(() => {
      scheduleRender(false);
      if (isOpen) {
        requestAnimationFrame(() => updateTabIndicator(false));
      }
    });

    render({ forcePanelMount: false });
  }

  Host.onDomReady(mountHud);
})();
