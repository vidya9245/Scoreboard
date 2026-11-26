(function (global) {
  "use strict";

  const {
    MAX_SCORES,
    RunningMedianEngine,
    parseInt32Score,
    formatNumber,
  } = global.ScoreboardEngine;

  const { drawTrendChart } = global.ScoreboardCharts;

  const {
    createId,
    escapeHtml,
    formatDateTime,
    checkAuthSession,
    signup,
    login,
    logout,
    loadAllMetadata,
    saveActiveBoardId,
    saveCategory,
    deleteCategoryRecord,
    saveScoreboardMeta,
    loadBoardStream,
    saveBoardStream,
    deleteScoreboardRecord,
  } = global.ScoreboardStorage;

  const PAGE_SIZE = 50;

  const FORMAT_LABELS = {
    universal: "Universal Score Log",
    participants: "Participants / Teams Sheet",
    exam: "Exam / Test / Quiz Marks",
    match: "Match / Event Rounds",
  };

  // ==================== APP STATE ====================
  let categories = [];
  let scoreboards = [];
  let activeBoardId = null;

  // Per-board runtime cache: boardId -> { entries, engine, replayQueue, replayIndex, currentPage, highlightedStep }
  const sessions = new Map();

  let currentTab = "panel-dashboard";
  let playTimerId = null;
  let isInstantRunning = false;
  let lastMainChartMeta = null;
  let modalMode = "create";
  let modalEditBoardId = null;
  let catModalEditId = null;
  let pendingConfirmAction = null;

  let authEnabled = false;
  let currentUser = null;

  // ==================== DOM REFERENCES ====================
  const el = {
    mainNavTabs: document.getElementById("main-nav-tabs"),
    topbarUserArea: document.getElementById("topbar-user-area"),
    userPill: document.getElementById("user-pill"),
    btnLogout: document.getElementById("btn-logout"),
    authScreen: document.getElementById("auth-screen"),
    appMain: document.getElementById("app-main"),
    authTabLogin: document.getElementById("auth-tab-login"),
    authTabSignup: document.getElementById("auth-tab-signup"),
    loginForm: document.getElementById("login-form"),
    loginUsername: document.getElementById("login-username"),
    loginPassword: document.getElementById("login-password"),
    loginFeedback: document.getElementById("login-feedback"),
    btnLoginSubmit: document.getElementById("btn-login-submit"),
    signupForm: document.getElementById("signup-form"),
    signupDisplayName: document.getElementById("signup-display-name"),
    signupUsername: document.getElementById("signup-username"),
    signupPassword: document.getElementById("signup-password"),
    signupConfirm: document.getElementById("signup-confirm"),
    signupFeedback: document.getElementById("signup-feedback"),
    btnSignupSubmit: document.getElementById("btn-signup-submit"),

    tabs: Array.from(document.querySelectorAll(".nav-tab")),
    panels: Array.from(document.querySelectorAll(".tab-panel")),
    pillBoardName: document.getElementById("pill-board-name"),
    pillMedian: document.getElementById("pill-median"),
    autosaveIndicator: document.getElementById("autosave-indicator"),

    // Dashboard
    btnDashNewCategory: document.getElementById("btn-dash-new-category"),
    btnDashNewBoard: document.getElementById("btn-dash-new-board"),
    btnDashManageCats: document.getElementById("btn-dash-manage-cats"),
    btnDashViewHistory: document.getElementById("btn-dash-view-history"),
    dashKpiCategories: document.getElementById("dash-kpi-categories"),
    dashKpiBoards: document.getElementById("dash-kpi-boards"),
    dashKpiBoardsSub: document.getElementById("dash-kpi-boards-sub"),
    dashKpiOngoing: document.getElementById("dash-kpi-ongoing"),
    dashKpiScores: document.getElementById("dash-kpi-scores"),
    dashCategoriesList: document.getElementById("dash-categories-list"),
    dashRecentBoards: document.getElementById("dash-recent-boards"),

    // Categories
    createCategoryForm: document.getElementById("create-category-form"),
    newCategoryName: document.getElementById("new-category-name"),
    newCategoryDesc: document.getElementById("new-category-desc"),
    categoryFeedback: document.getElementById("category-feedback"),
    categoriesCountSub: document.getElementById("categories-count-sub"),
    categoriesGrid: document.getElementById("categories-grid"),

    // Scoreboard empty & active view
    scoreboardEmptyState: document.getElementById("scoreboard-empty-state"),
    btnEmptyCreateBoard: document.getElementById("btn-empty-create-board"),
    btnEmptyOpenHistory: document.getElementById("btn-empty-open-history"),
    scoreboardActiveView: document.getElementById("scoreboard-active-view"),

    activeCategoryBadge: document.getElementById("active-category-badge"),
    activeBoardTitle: document.getElementById("active-board-title"),
    activeStatusBadge: document.getElementById("active-status-badge"),
    activeBoardMeta: document.getElementById("active-board-meta"),
    activeBoardSelect: document.getElementById("active-board-select"),
    btnNewBoardTop: document.getElementById("btn-new-board-top"),
    btnEditActiveBoard: document.getElementById("btn-edit-active-board"),
    btnCompleteBoard: document.getElementById("btn-complete-board"),
    btnUnlockBoard: document.getElementById("btn-unlock-board"),
    btnResetBoard: document.getElementById("btn-reset-board"),
    lockedBanner: document.getElementById("locked-banner"),
    btnBannerUnlock: document.getElementById("btn-banner-unlock"),

    kpiMedian: document.getElementById("kpi-median"),
    kpiMedianNote: document.getElementById("kpi-median-note"),
    kpiCount: document.getElementById("kpi-count"),
    kpiCapacityBar: document.getElementById("kpi-capacity-bar"),
    kpiCapacityText: document.getElementById("kpi-capacity-text"),
    kpiLatest: document.getElementById("kpi-latest"),
    kpiLatestStep: document.getElementById("kpi-latest-step"),
    kpiMean: document.getElementById("kpi-mean"),

    manualForm: document.getElementById("manual-score-form"),
    participantEntryWrap: document.getElementById("participant-entry-wrap"),
    entryParticipant: document.getElementById("entry-participant"),
    participantsDatalist: document.getElementById("participants-datalist"),
    customFieldsInputs: document.getElementById("custom-fields-inputs"),
    scoreInputLabel: document.getElementById("score-input-label"),
    scoreInput: document.getElementById("score-input"),
    btnAddScore: document.getElementById("btn-add-score"),
    inputFeedback: document.getElementById("input-feedback"),

    participantsCard: document.getElementById("participants-card"),
    quickAddParticipantForm: document.getElementById("quick-add-participant-form"),
    quickParticipantName: document.getElementById("quick-participant-name"),
    btnQuickAddParticipant: document.getElementById("btn-quick-add-participant"),
    participantsTableHead: document.getElementById("participants-table-head"),
    participantsTableBody: document.getElementById("participants-table-body"),

    dropzone: document.querySelector(".file-dropzone"),
    fileInput: document.getElementById("replay-file-input"),
    fileFeedback: document.getElementById("file-feedback"),
    queueBadge: document.getElementById("queue-badge"),
    btnStep: document.getElementById("btn-step"),
    btnPlay: document.getElementById("btn-play"),
    btnInstant: document.getElementById("btn-instant"),
    speedSlider: document.getElementById("speed-slider"),
    speedLabel: document.getElementById("speed-label"),

    miniTrendCanvas: document.getElementById("mini-trend-canvas"),
    btnToggleAnalytics: document.getElementById("btn-toggle-analytics"),
    scoresOrderSelect: document.getElementById("scores-order-select"),
    allScoresBadge: document.getElementById("all-scores-badge"),
    recentListWrap: document.getElementById("recent-list-wrap"),
    recentListSpacer: document.getElementById("recent-list-spacer"),
    recentUpdatesList: document.getElementById("recent-updates-list"),

    boardAnalyticsSection: document.getElementById("board-analytics-section"),
    mainTrendCanvas: document.getElementById("main-trend-canvas"),
    toggleShowScores: document.getElementById("toggle-show-scores"),
    toggleShowMean: document.getElementById("toggle-show-mean"),
    chartWindowSelect: document.getElementById("chart-window-select"),
    chartTooltip: document.getElementById("chart-tooltip"),

    historySummary: document.getElementById("history-summary"),
    historyJumpInput: document.getElementById("history-jump-input"),
    btnJumpStep: document.getElementById("btn-jump-step"),
    historyFilterSelect: document.getElementById("history-filter-select"),
    btnExportCsv: document.getElementById("btn-export-csv"),
    historyTableBody: document.getElementById("history-table-body"),
    paginationInfo: document.getElementById("pagination-info"),
    btnPageFirst: document.getElementById("btn-page-first"),
    btnPagePrev: document.getElementById("btn-page-prev"),
    btnPageNext: document.getElementById("btn-page-next"),
    btnPageLast: document.getElementById("btn-page-last"),

    // History Tab (Saved Scoreboards)
    btnHistoryNewBoard: document.getElementById("btn-history-new-board"),
    historyCategoryFilter: document.getElementById("history-category-filter"),
    historyStatusFilter: document.getElementById("history-status-filter"),
    historySearchInput: document.getElementById("history-search-input"),
    savedHistoryContainer: document.getElementById("saved-history-container"),

    // Completed Tab
    completedCategoryFilter: document.getElementById("completed-category-filter"),
    completedSearchInput: document.getElementById("completed-search-input"),
    completedBoardsGrid: document.getElementById("completed-boards-grid"),

    // Scoreboard Modal
    scoreboardModal: document.getElementById("scoreboard-modal"),
    scoreboardModalForm: document.getElementById("scoreboard-modal-form"),
    sbModalTitle: document.getElementById("sb-modal-title"),
    btnCloseSbModal: document.getElementById("btn-close-sb-modal"),
    btnCancelSbModal: document.getElementById("btn-cancel-sb-modal"),
    sbName: document.getElementById("sb-name"),
    sbCategory: document.getElementById("sb-category"),
    sbInlineCatWrap: document.getElementById("sb-inline-cat-wrap"),
    sbInlineCatName: document.getElementById("sb-inline-cat-name"),
    sbFormat: document.getElementById("sb-format"),
    sbUnit: document.getElementById("sb-unit"),
    sbParticipantsInput: document.getElementById("sb-participants-input"),
    sbColumnsInput: document.getElementById("sb-columns-input"),
    sbColumnSuggestions: document.getElementById("sb-column-suggestions"),
    sbModalFeedback: document.getElementById("sb-modal-feedback"),

    // Category Rename Modal
    categoryModal: document.getElementById("category-modal"),
    categoryModalForm: document.getElementById("category-modal-form"),
    btnCloseCatModal: document.getElementById("btn-close-cat-modal"),
    btnCancelCatModal: document.getElementById("btn-cancel-cat-modal"),
    catModalName: document.getElementById("cat-modal-name"),
    catModalDesc: document.getElementById("cat-modal-desc"),
    catModalFeedback: document.getElementById("cat-modal-feedback"),

    // Confirm Modal
    confirmModal: document.getElementById("confirm-modal"),
    confirmTitle: document.getElementById("confirm-title"),
    confirmMessage: document.getElementById("confirm-message"),
    btnCloseConfirm: document.getElementById("btn-close-confirm"),
    btnConfirmCancel: document.getElementById("btn-confirm-cancel"),
    btnConfirmOk: document.getElementById("btn-confirm-ok"),
  };

  // ==================== HELPERS ====================
  function showSavingStatus(text) {
    el.autosaveIndicator.textContent = text;
  }

  function setFeedback(targetEl, msg, kind = "") {
    targetEl.textContent = msg;
    targetEl.classList.remove("is-error", "is-success");
    if (kind === "error") targetEl.classList.add("is-error");
    if (kind === "success") targetEl.classList.add("is-success");
  }

  function getCategoryById(id) {
    return categories.find((c) => c.id === id) || null;
  }

  function getCategoryName(categoryId) {
    const cat = getCategoryById(categoryId);
    return cat ? cat.name : "Uncategorized";
  }

  function getCategoryClass(name) {
    const lower = String(name || "").toLowerCase();
    if (lower.includes("sport") || lower.includes("cricket") || lower.includes("game")) return "sports";
    if (lower.includes("stud") || lower.includes("exam") || lower.includes("school") || lower.includes("college")) return "studies";
    if (lower.includes("comp") || lower.includes("quiz") || lower.includes("contest") || lower.includes("code")) return "competitions";
    return "custom";
  }

  function getActiveBoard() {
    if (!activeBoardId) return null;
    return scoreboards.find((b) => b.id === activeBoardId) || null;
  }

  function formatWithUnit(val, board) {
    const num = formatNumber(val);
    if (num === "—") return "—";
    return board && board.unit ? `${num} ${board.unit}` : num;
  }

  function parseCsvTagList(raw) {
    const seen = new Set();
    const out = [];
    String(raw || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((item) => {
        const key = item.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(item);
        }
      });
    return out;
  }

  function openDialog(dlg) {
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
  }

  function closeDialog(dlg) {
    if (typeof dlg.close === "function") {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute("open");
    }
  }

  function askConfirm(title, message, okLabel, isDanger, onConfirm) {
    el.confirmTitle.textContent = title;
    el.confirmMessage.textContent = message;
    el.btnConfirmOk.textContent = okLabel || "Confirm";
    el.btnConfirmOk.className = isDanger ? "btn btn-danger-outline" : "btn btn-primary";
    pendingConfirmAction = onConfirm;
    openDialog(el.confirmModal);
  }

  el.btnCloseConfirm.addEventListener("click", () => {
    pendingConfirmAction = null;
    closeDialog(el.confirmModal);
  });
  el.btnConfirmCancel.addEventListener("click", () => {
    pendingConfirmAction = null;
    closeDialog(el.confirmModal);
  });
  el.btnConfirmOk.addEventListener("click", async () => {
    const fn = pendingConfirmAction;
    pendingConfirmAction = null;
    closeDialog(el.confirmModal);
    if (fn) await fn();
  });

  // ==================== SESSION HYDRATION & PERSISTENCE ====================
  async function ensureBoardSession(boardId) {
    if (sessions.has(boardId)) return sessions.get(boardId);
    const entries = await loadBoardStream(boardId);
    const engine = new RunningMedianEngine({ recordHistory: true });
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      engine.insert(e.score, false, { participant: e.participant, fields: e.fields });
    }
    const sess = {
      entries,
      engine,
      replayQueue: [],
      replayIndex: 0,
      currentPage: 1,
      highlightedStep: null,
    };
    sessions.set(boardId, sess);
    return sess;
  }

  async function persistBoardProgress(board, sess) {
    showSavingStatus("Saving...");
    board.count = sess.engine.count;
    board.latestScore = sess.engine.latestScore;
    board.latestMedian = sess.engine.latestMedian;
    board.latestMean = sess.engine.getMean();
    board.updatedAt = Date.now();
    await Promise.all([
      saveScoreboardMeta(board),
      saveBoardStream(board.id, sess.entries),
    ]);
    showSavingStatus("Saved");
  }

  // ==================== TAB NAVIGATION ====================
  function switchTab(panelId) {
    currentTab = panelId;
    el.tabs.forEach((tab) => {
      const active = tab.getAttribute("aria-controls") === panelId;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    el.panels.forEach((panel) => {
      panel.hidden = panel.id !== panelId;
    });
    renderActiveViews();
  }

  el.tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => switchTab(tab.getAttribute("aria-controls")));
    tab.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        const next = el.tabs[(idx + 1) % el.tabs.length];
        next.focus();
        switchTab(next.getAttribute("aria-controls"));
      } else if (e.key === "ArrowLeft") {
        const prev = el.tabs[(idx - 1 + el.tabs.length) % el.tabs.length];
        prev.focus();
        switchTab(prev.getAttribute("aria-controls"));
      }
    });
  });

  el.btnDashManageCats.addEventListener("click", () => switchTab("panel-categories"));
  el.btnDashViewHistory.addEventListener("click", () => switchTab("panel-history"));
  el.btnEmptyOpenHistory.addEventListener("click", () => switchTab("panel-history"));
  el.btnDashNewCategory.addEventListener("click", () => {
    switchTab("panel-categories");
    el.newCategoryName.focus();
  });

  el.btnToggleAnalytics.addEventListener("click", () => {
    el.boardAnalyticsSection.scrollIntoView({ behavior: "smooth" });
  });

  // ==================== CATEGORY CRUD ====================
  el.createCategoryForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = el.newCategoryName.value.trim();
    const description = el.newCategoryDesc.value.trim();
    if (!name) {
      setFeedback(el.categoryFeedback, "Please enter a category name.", "error");
      el.newCategoryName.focus();
      return;
    }
    if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      setFeedback(el.categoryFeedback, `Category "${name}" already exists.`, "error");
      return;
    }
    const now = Date.now();
    const cat = {
      id: createId("cat"),
      name,
      description,
      createdAt: now,
      updatedAt: now,
    };
    categories.push(cat);
    showSavingStatus("Saving...");
    await saveCategory(cat);
    showSavingStatus("Saved");
    el.newCategoryName.value = "";
    el.newCategoryDesc.value = "";
    setFeedback(el.categoryFeedback, `Created category "${name}".`, "success");
    renderAll();
  });

  function openRenameCategoryModal(catId) {
    const cat = getCategoryById(catId);
    if (!cat) return;
    catModalEditId = catId;
    el.catModalName.value = cat.name;
    el.catModalDesc.value = cat.description || "";
    setFeedback(el.catModalFeedback, "");
    openDialog(el.categoryModal);
    el.catModalName.focus();
  }

  el.btnCloseCatModal.addEventListener("click", () => closeDialog(el.categoryModal));
  el.btnCancelCatModal.addEventListener("click", () => closeDialog(el.categoryModal));

  el.categoryModalForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const cat = getCategoryById(catModalEditId);
    if (!cat) return;
    const name = el.catModalName.value.trim();
    if (!name) {
      setFeedback(el.catModalFeedback, "Category name cannot be empty.", "error");
      return;
    }
    if (categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === name.toLowerCase())) {
      setFeedback(el.catModalFeedback, `Category "${name}" already exists.`, "error");
      return;
    }
    cat.name = name;
    cat.description = el.catModalDesc.value.trim();
    cat.updatedAt = Date.now();
    showSavingStatus("Saving...");
    await saveCategory(cat);
    showSavingStatus("Saved");
    closeDialog(el.categoryModal);
    renderAll();
  });

  function promptDeleteCategory(catId) {
    const cat = getCategoryById(catId);
    if (!cat) return;
    const linked = scoreboards.filter((b) => b.categoryId === catId);
    const msg =
      linked.length > 0
        ? `Warning: Category "${cat.name}" contains ${linked.length} saved scoreboard(s). Deleting this category will permanently delete all ${linked.length} scoreboard(s) and their scores. Continue?`
        : `Permanently delete empty category "${cat.name}"?`;

    askConfirm("Delete Category", msg, "Delete Category", true, async () => {
      showSavingStatus("Saving...");
      for (const b of linked) {
        if (b.id === activeBoardId) {
          stopPlayback();
          isInstantRunning = false;
        }
        sessions.delete(b.id);
        await deleteScoreboardRecord(b.id);
      }
      scoreboards = scoreboards.filter((b) => b.categoryId !== catId);
      categories = categories.filter((c) => c.id !== catId);
      await deleteCategoryRecord(catId);
      if (activeBoardId && !scoreboards.some((b) => b.id === activeBoardId)) {
        activeBoardId = scoreboards.length > 0 ? scoreboards[0].id : null;
        await saveActiveBoardId(activeBoardId);
        if (activeBoardId) await ensureBoardSession(activeBoardId);
      }
      showSavingStatus("Saved");
      renderAll();
    });
  }

  // ==================== SCOREBOARD MODAL (CREATE / CUSTOMIZE) ====================
  function populateModalCategories(selectedId) {
    const opts = categories.map(
      (c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`
    );
    opts.push('<option value="__new__">+ Create New Category...</option>');
    el.sbCategory.innerHTML = opts.join("");

    if (selectedId && categories.some((c) => c.id === selectedId)) {
      el.sbCategory.value = selectedId;
    } else if (categories.length > 0) {
      el.sbCategory.value = categories[0].id;
    } else {
      el.sbCategory.value = "__new__";
    }
    syncInlineCategoryVisibility();
  }

  function syncInlineCategoryVisibility() {
    el.sbInlineCatWrap.hidden = el.sbCategory.value !== "__new__";
  }

  el.sbCategory.addEventListener("change", syncInlineCategoryVisibility);

  el.sbColumnSuggestions.addEventListener("click", (e) => {
    const chip = e.target.closest(".topic-chip");
    if (!chip) return;
    el.sbColumnsInput.value = chip.dataset.cols || "";
  });

  function openScoreboardModal(mode, options = {}) {
    modalMode = mode;
    modalEditBoardId = options.boardId || null;
    setFeedback(el.sbModalFeedback, "");
    el.sbInlineCatName.value = "";

    if (mode === "edit" && modalEditBoardId) {
      const board = scoreboards.find((b) => b.id === modalEditBoardId);
      if (!board) return;
      if (board.status === "completed") return;
      el.sbModalTitle.textContent = "Customize Scoreboard";
      el.sbName.value = board.name;
      populateModalCategories(board.categoryId);
      el.sbFormat.value = board.format || "universal";
      el.sbUnit.value = board.unit || "";
      el.sbParticipantsInput.value = (board.participants || []).join(", ");
      el.sbColumnsInput.value = (board.customColumns || []).join(", ");
    } else {
      el.sbModalTitle.textContent = "Create New Scoreboard";
      el.sbName.value = "";
      populateModalCategories(options.presetCategoryId || (getActiveBoard() && getActiveBoard().categoryId) || null);
      el.sbFormat.value = "universal";
      el.sbUnit.value = "";
      el.sbParticipantsInput.value = "";
      el.sbColumnsInput.value = "";
    }

    openDialog(el.scoreboardModal);
    el.sbName.focus();
  }

  el.btnDashNewBoard.addEventListener("click", () => openScoreboardModal("create"));
  el.btnEmptyCreateBoard.addEventListener("click", () => openScoreboardModal("create"));
  el.btnNewBoardTop.addEventListener("click", () => openScoreboardModal("create"));
  el.btnHistoryNewBoard.addEventListener("click", () => openScoreboardModal("create"));
  el.btnEditActiveBoard.addEventListener("click", () => {
    const b = getActiveBoard();
    if (b && b.status !== "completed") openScoreboardModal("edit", { boardId: b.id });
  });
  el.btnCloseSbModal.addEventListener("click", () => closeDialog(el.scoreboardModal));
  el.btnCancelSbModal.addEventListener("click", () => closeDialog(el.scoreboardModal));

  el.scoreboardModalForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = el.sbName.value.trim();
    if (!name) {
      setFeedback(el.sbModalFeedback, "Please enter a scoreboard name.", "error");
      el.sbName.focus();
      return;
    }

    let categoryId = el.sbCategory.value;
    showSavingStatus("Saving...");

    if (categoryId === "__new__") {
      const newCatName = el.sbInlineCatName.value.trim();
      if (!newCatName) {
        setFeedback(el.sbModalFeedback, "Please enter a name for the new category.", "error");
        el.sbInlineCatName.focus();
        showSavingStatus("Saved");
        return;
      }
      const existing = categories.find((c) => c.name.toLowerCase() === newCatName.toLowerCase());
      if (existing) {
        categoryId = existing.id;
      } else {
        const now = Date.now();
        const newCat = { id: createId("cat"), name: newCatName, description: "", createdAt: now, updatedAt: now };
        categories.push(newCat);
        await saveCategory(newCat);
        categoryId = newCat.id;
      }
    }

    const format = el.sbFormat.value || "universal";
    const unit = el.sbUnit.value.trim();
    const participants = parseCsvTagList(el.sbParticipantsInput.value);
    const customColumns = parseCsvTagList(el.sbColumnsInput.value);
    const now = Date.now();

    if (modalMode === "edit" && modalEditBoardId) {
      const board = scoreboards.find((b) => b.id === modalEditBoardId);
      if (board && board.status !== "completed") {
        board.name = name;
        board.categoryId = categoryId;
        board.format = format;
        board.unit = unit;
        board.participants = participants;
        board.customColumns = customColumns;
        board.updatedAt = now;
        await saveScoreboardMeta(board);
      }
      showSavingStatus("Saved");
      closeDialog(el.scoreboardModal);
      renderAll();
    } else {
      const newBoard = {
        id: createId("sb"),
        categoryId,
        name,
        format,
        unit,
        participants,
        customColumns,
        status: "ongoing",
        count: 0,
        latestScore: null,
        latestMedian: null,
        latestMean: null,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      scoreboards.unshift(newBoard);
      const sess = {
        entries: [],
        engine: new RunningMedianEngine({ recordHistory: true }),
        replayQueue: [],
        replayIndex: 0,
        currentPage: 1,
        highlightedStep: null,
      };
      sessions.set(newBoard.id, sess);
      await Promise.all([
        saveScoreboardMeta(newBoard),
        saveBoardStream(newBoard.id, []),
      ]);
      showSavingStatus("Saved");
      closeDialog(el.scoreboardModal);
      await openBoard(newBoard.id, true);
    }
  });

  // ==================== OPENING, COMPLETING, UNLOCKING & DELETING BOARDS ====================
  async function openBoard(boardId, switchToScoreboardTab = true) {
    const board = scoreboards.find((b) => b.id === boardId);
    if (!board) return;
    stopPlayback();
    isInstantRunning = false;
    activeBoardId = boardId;
    await ensureBoardSession(boardId);
    await saveActiveBoardId(boardId);
    el.recentListWrap.scrollTop = 0;
    setFeedback(el.inputFeedback, "");
    setFeedback(el.fileFeedback, "");
    if (switchToScoreboardTab) {
      switchTab("panel-scoreboard");
    } else {
      renderAll();
    }
  }

  el.activeBoardSelect.addEventListener("change", (e) => {
    openBoard(e.target.value, false);
  });

  async function completeBoard(boardId) {
    const board = scoreboards.find((b) => b.id === boardId);
    if (!board || board.status === "completed") return;
    stopPlayback();
    isInstantRunning = false;
    board.status = "completed";
    board.completedAt = Date.now();
    board.updatedAt = Date.now();
    showSavingStatus("Saving...");
    await saveScoreboardMeta(board);
    showSavingStatus("Saved");
    renderAll();
  }

  function promptUnlockBoard(boardId) {
    const board = scoreboards.find((b) => b.id === boardId);
    if (!board || board.status !== "completed") return;
    askConfirm(
      "Unlock Completed Scoreboard",
      `Are you sure you want to unlock "${board.name}"? Once unlocked, scores and fields can be edited again.`,
      "Unlock Scoreboard",
      false,
      async () => {
        board.status = "ongoing";
        board.completedAt = null;
        board.updatedAt = Date.now();
        showSavingStatus("Saving...");
        await saveScoreboardMeta(board);
        showSavingStatus("Saved");
        renderAll();
      }
    );
  }

  function promptDeleteBoard(boardId) {
    const board = scoreboards.find((b) => b.id === boardId);
    if (!board) return;
    askConfirm(
      "Delete Scoreboard",
      `Permanently delete "${board.name}" (${board.count.toLocaleString()} scores)? Other scoreboards will not be affected.`,
      "Delete Scoreboard",
      true,
      async () => {
        if (board.id === activeBoardId) {
          stopPlayback();
          isInstantRunning = false;
        }
        showSavingStatus("Saving...");
        scoreboards = scoreboards.filter((b) => b.id !== boardId);
        sessions.delete(boardId);
        await deleteScoreboardRecord(boardId);
        if (activeBoardId === boardId) {
          activeBoardId = scoreboards.length > 0 ? scoreboards[0].id : null;
          await saveActiveBoardId(activeBoardId);
          if (activeBoardId) await ensureBoardSession(activeBoardId);
        }
        showSavingStatus("Saved");
        renderAll();
      }
    );
  }

  function promptResetBoard(boardId) {
    const board = scoreboards.find((b) => b.id === boardId);
    if (!board || board.status === "completed") return;
    askConfirm(
      "Reset Scores",
      `Clear all recorded scores from "${board.name}"? Custom columns and participants will stay intact.`,
      "Reset Scores",
      true,
      async () => {
        stopPlayback();
        isInstantRunning = false;
        const sess = await ensureBoardSession(boardId);
        sess.entries = [];
        sess.engine.reset();
        sess.replayQueue = [];
        sess.replayIndex = 0;
        sess.currentPage = 1;
        sess.highlightedStep = null;
        el.recentListWrap.scrollTop = 0;
        setFeedback(el.inputFeedback, "");
        setFeedback(el.fileFeedback, "");
        await persistBoardProgress(board, sess);
        renderAll();
      }
    );
  }

  el.btnCompleteBoard.addEventListener("click", () => {
    if (activeBoardId) completeBoard(activeBoardId);
  });
  el.btnUnlockBoard.addEventListener("click", () => {
    if (activeBoardId) promptUnlockBoard(activeBoardId);
  });
  el.btnBannerUnlock.addEventListener("click", () => {
    if (activeBoardId) promptUnlockBoard(activeBoardId);
  });
  el.btnResetBoard.addEventListener("click", () => {
    if (activeBoardId) promptResetBoard(activeBoardId);
  });

  // ==================== SCORE INSERTION & REPLAY ====================
  function stopPlayback() {
    if (playTimerId !== null) {
      clearInterval(playTimerId);
      playTimerId = null;
    }
    el.btnPlay.textContent = "Play";
  }

  function remainingQueueCount() {
    const board = getActiveBoard();
    if (!board) return 0;
    const sess = sessions.get(board.id);
    if (!sess) return 0;
    return Math.max(0, sess.replayQueue.length - sess.replayIndex);
  }

  function updatePlaybackControls() {
    const board = getActiveBoard();
    const sess = board ? sessions.get(board.id) : null;
    const locked = !board || board.status === "completed";
    const rem = remainingQueueCount();
    el.queueBadge.textContent = `Queue: ${rem.toLocaleString()}`;
    const disabled = locked || rem === 0 || isInstantRunning || !sess || sess.engine.count >= MAX_SCORES;
    el.btnStep.disabled = disabled;
    el.btnPlay.disabled = disabled;
    el.btnInstant.disabled = disabled;
    if (rem === 0 || locked) stopPlayback();
  }

  function pushScoreEntry(board, sess, score, meta = {}) {
    if (sess.engine.count >= MAX_SCORES) {
      stopPlayback();
      return false;
    }
    const participant = String(meta.participant || "").trim();
    const fields = meta.fields && Object.keys(meta.fields).length > 0 ? meta.fields : null;

    if (participant && !board.participants.some((p) => p.toLowerCase() === participant.toLowerCase())) {
      board.participants.push(participant);
    }

    sess.engine.insert(score, false, { participant, fields });
    sess.entries.push({
      step: sess.engine.count,
      score,
      participant,
      fields,
    });
    return true;
  }

  el.manualForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const board = getActiveBoard();
    if (!board || board.status === "completed") return;
    const sess = await ensureBoardSession(board.id);

    if (sess.engine.count >= MAX_SCORES) {
      setFeedback(el.inputFeedback, `Score limit of ${MAX_SCORES.toLocaleString()} reached.`, "error");
      return;
    }

    const parsed = parseInt32Score(el.scoreInput.value);
    if (!parsed.ok) {
      setFeedback(el.inputFeedback, parsed.error, "error");
      return;
    }

    const participant = !el.participantEntryWrap.hidden ? el.entryParticipant.value.trim() : "";
    const fields = {};
    const customInputs = el.customFieldsInputs.querySelectorAll("input[data-col-name]");
    customInputs.forEach((inp) => {
      const val = inp.value.trim();
      if (val) fields[inp.dataset.colName] = val;
    });

    pushScoreEntry(board, sess, parsed.value, { participant, fields });
    el.scoreInput.value = "";
    customInputs.forEach((inp) => { inp.value = ""; });

    await persistBoardProgress(board, sess);
    setFeedback(
      el.inputFeedback,
      `Saved ${formatWithUnit(parsed.value, board)}. Median is now ${formatWithUnit(sess.engine.latestMedian, board)}.`,
      "success"
    );
    renderAll();
  });

  el.quickAddParticipantForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const board = getActiveBoard();
    if (!board || board.status === "completed") return;
    const name = el.quickParticipantName.value.trim();
    if (!name) return;
    if (!board.participants.some((p) => p.toLowerCase() === name.toLowerCase())) {
      board.participants.push(name);
      board.updatedAt = Date.now();
      showSavingStatus("Saving...");
      await saveScoreboardMeta(board);
      showSavingStatus("Saved");
    }
    el.quickParticipantName.value = "";
    renderScoreboardTab();
  });

  el.btnStep.addEventListener("click", async () => {
    const board = getActiveBoard();
    if (!board || board.status === "completed") return;
    const sess = await ensureBoardSession(board.id);
    if (sess.replayIndex >= sess.replayQueue.length) {
      updatePlaybackControls();
      return;
    }
    const score = sess.replayQueue[sess.replayIndex++];
    pushScoreEntry(board, sess, score);
    await persistBoardProgress(board, sess);
    updatePlaybackControls();
    renderAll();
  });

  el.btnPlay.addEventListener("click", () => {
    const board = getActiveBoard();
    if (!board || board.status === "completed") return;
    if (playTimerId !== null) {
      stopPlayback();
      return;
    }
    if (remainingQueueCount() === 0) return;

    const rate = Number(el.speedSlider.value) || 10;
    const intervalMs = Math.max(16, Math.round(1000 / rate));
    const batchPerTick = rate > 50 ? Math.ceil(rate / 30) : 1;

    el.btnPlay.textContent = "Pause";
    playTimerId = setInterval(async () => {
      const b = getActiveBoard();
      if (!b || b.status === "completed") {
        stopPlayback();
        return;
      }
      const sess = sessions.get(b.id);
      let changed = false;
      for (let i = 0; i < batchPerTick; i++) {
        if (!sess || sess.replayIndex >= sess.replayQueue.length || sess.engine.count >= MAX_SCORES) {
          stopPlayback();
          break;
        }
        if (pushScoreEntry(b, sess, sess.replayQueue[sess.replayIndex++])) {
          changed = true;
        }
      }
      if (changed) await persistBoardProgress(b, sess);
      updatePlaybackControls();
      renderAll();
    }, intervalMs);
  });

  el.btnInstant.addEventListener("click", async () => {
    const board = getActiveBoard();
    if (!board || board.status === "completed") return;
    const sess = await ensureBoardSession(board.id);
    if (isInstantRunning || remainingQueueCount() === 0) return;
    stopPlayback();
    isInstantRunning = true;
    updatePlaybackControls();

    const chunkSize = 5000;
    async function processChunk() {
      const end = Math.min(sess.replayQueue.length, sess.replayIndex + chunkSize);
      while (sess.replayIndex < end && sess.engine.count < MAX_SCORES) {
        pushScoreEntry(board, sess, sess.replayQueue[sess.replayIndex++]);
      }
      renderScoreboardKPIs(board, sess);

      if (sess.replayIndex < sess.replayQueue.length && sess.engine.count < MAX_SCORES) {
        requestAnimationFrame(processChunk);
      } else {
        isInstantRunning = false;
        await persistBoardProgress(board, sess);
        updatePlaybackControls();
        renderAll();
      }
    }
    requestAnimationFrame(processChunk);
  });

  el.speedSlider.addEventListener("input", () => {
    el.speedLabel.textContent = `${el.speedSlider.value} scores/sec`;
    if (playTimerId !== null) {
      stopPlayback();
      el.btnPlay.click();
    }
  });

  // ==================== FILE REPLAY PARSING ====================
  async function loadScoreText(text, sourceName) {
    const board = getActiveBoard();
    if (!board || board.status === "completed") return;
    const sess = await ensureBoardSession(board.id);
    const tokens = text.split(/[\s,;]+/).filter(Boolean);
    const valid = [];
    let skipped = 0;
    const availableCapacity = MAX_SCORES - sess.engine.count;

    for (let i = 0; i < tokens.length; i++) {
      if (valid.length >= availableCapacity) break;
      const parsed = parseInt32Score(tokens[i]);
      if (parsed.ok) valid.push(parsed.value);
      else skipped += 1;
    }

    if (valid.length === 0) {
      setFeedback(el.fileFeedback, `No valid 32-bit integers found in "${sourceName}".`, "error");
      return;
    }

    stopPlayback();
    sess.replayQueue = valid;
    sess.replayIndex = 0;
    const truncated = tokens.length - skipped > availableCapacity;
    const parts = [`Queued ${valid.length.toLocaleString()} scores from "${sourceName}".`];
    if (skipped > 0) parts.push(`Skipped ${skipped} invalid token(s).`);
    if (truncated) parts.push(`Capped at ${MAX_SCORES.toLocaleString()} total limit.`);
    setFeedback(el.fileFeedback, parts.join(" "), "success");
    updatePlaybackControls();
  }

  el.fileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => loadScoreText(String(reader.result || ""), file.name);
    reader.onerror = () => setFeedback(el.fileFeedback, "Failed to read file.", "error");
    reader.readAsText(file);
    e.target.value = "";
  });

  el.dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    el.dropzone.classList.add("is-dragover");
  });
  el.dropzone.addEventListener("dragleave", () => el.dropzone.classList.remove("is-dragover"));
  el.dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    el.dropzone.classList.remove("is-dragover");
    const file = e.dataTransfer && e.dataTransfer.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => loadScoreText(String(reader.result || ""), file.name);
    reader.readAsText(file);
  });

  // ==================== RENDER: TOPBAR PILL ====================
  function renderTopbarPill() {
    const board = getActiveBoard();
    if (!board) {
      el.pillBoardName.textContent = "No board";
      el.pillMedian.textContent = "—";
      return;
    }
    el.pillBoardName.textContent = board.name;
    const sess = sessions.get(board.id);
    const med = sess ? sess.engine.latestMedian : board.latestMedian;
    el.pillMedian.textContent = formatNumber(med);
  }

  // ==================== RENDER: DASHBOARD ====================
  function renderDashboard() {
    const totalCats = categories.length;
    const totalBoards = scoreboards.length;
    const ongoingCount = scoreboards.filter((b) => b.status !== "completed").length;
    const completedCount = totalBoards - ongoingCount;
    const totalScores = scoreboards.reduce((acc, b) => acc + (b.count || 0), 0);

    el.dashKpiCategories.textContent = totalCats.toLocaleString();
    el.dashKpiBoards.textContent = totalBoards.toLocaleString();
    el.dashKpiBoardsSub.textContent = `${ongoingCount} ongoing • ${completedCount} completed`;
    el.dashKpiOngoing.textContent = ongoingCount.toLocaleString();
    el.dashKpiScores.textContent = totalScores.toLocaleString();

    if (categories.length === 0) {
      el.dashCategoriesList.innerHTML =
        '<p class="empty-row">No categories yet. Click "+ New Category" to create Sports, Studies, Competitions, or any custom category.</p>';
    } else {
      el.dashCategoriesList.innerHTML = categories
        .map((c) => {
          const boardsInCat = scoreboards.filter((b) => b.categoryId === c.id);
          const kind = getCategoryClass(c.name);
          return `
          <div class="dash-item" data-cat-id="${escapeHtml(c.id)}">
            <div>
              <div class="dash-item-title">
                <span class="category-badge category-badge--${kind}">${escapeHtml(c.name)}</span>
              </div>
              <div class="dash-item-sub">${boardsInCat.length} scoreboard(s)${c.description ? " &bull; " + escapeHtml(c.description) : ""}</div>
            </div>
            <div class="dash-item-right">
              <button type="button" class="btn btn-outline btn-sm" data-dash-add-board="${escapeHtml(c.id)}">+ Add Board</button>
            </div>
          </div>`;
        })
        .join("");
    }

    if (scoreboards.length === 0) {
      el.dashRecentBoards.innerHTML =
        '<p class="empty-row">No scoreboards yet. Create one to start tracking scores and running medians.</p>';
    } else {
      const recent = scoreboards.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 6);
      el.dashRecentBoards.innerHTML = recent
        .map((b) => {
          const catName = getCategoryName(b.categoryId);
          const kind = getCategoryClass(catName);
          const isComp = b.status === "completed";
          return `
          <div class="dash-item" data-open-board="${escapeHtml(b.id)}">
            <div>
              <div class="dash-item-title">${escapeHtml(b.name)}</div>
              <div class="dash-item-sub">
                <span class="category-badge category-badge--${kind}">${escapeHtml(catName)}</span>
                &nbsp;${(b.count || 0).toLocaleString()} scores &bull; Updated ${escapeHtml(formatDateTime(b.updatedAt))}
              </div>
            </div>
            <div class="dash-item-right">
              <span class="status-badge ${isComp ? "status-badge--completed" : "status-badge--ongoing"}">${isComp ? "Completed" : "Ongoing"}</span>
              <strong class="tabular sb-stat-val--median">${escapeHtml(formatWithUnit(b.latestMedian, b))}</strong>
            </div>
          </div>`;
        })
        .join("");
    }
  }

  el.dashCategoriesList.addEventListener("click", (e) => {
    const addBtn = e.target.closest("button[data-dash-add-board]");
    if (addBtn) {
      openScoreboardModal("create", { presetCategoryId: addBtn.dataset.dashAddBoard });
      return;
    }
    const row = e.target.closest(".dash-item[data-cat-id]");
    if (row) {
      el.historyCategoryFilter.value = row.dataset.catId;
      switchTab("panel-history");
    }
  });

  el.dashRecentBoards.addEventListener("click", (e) => {
    const row = e.target.closest(".dash-item[data-open-board]");
    if (row) openBoard(row.dataset.openBoard, true);
  });

  // ==================== RENDER: CATEGORIES ====================
  function renderCategories() {
    el.categoriesCountSub.textContent = `${categories.length} ${categories.length === 1 ? "category" : "categories"} created`;
    if (categories.length === 0) {
      el.categoriesGrid.innerHTML =
        '<p class="empty-row">No categories created yet. Use the form above to add categories like Sports, Studies, or Competitions.</p>';
      return;
    }

    el.categoriesGrid.innerHTML = categories
      .map((c) => {
        const linked = scoreboards.filter((b) => b.categoryId === c.id);
        const ongoing = linked.filter((b) => b.status !== "completed").length;
        const completed = linked.length - ongoing;
        const kind = getCategoryClass(c.name);
        return `
        <article class="scoreboard-card" data-cat-id="${escapeHtml(c.id)}">
          <div class="sb-card-top">
            <div>
              <span class="category-badge category-badge--${kind}">${escapeHtml(c.name)}</span>
              <p class="sb-card-sub">${c.description ? escapeHtml(c.description) : "Custom category"}</p>
            </div>
          </div>

          <div class="sb-stats-row tabular">
            <div class="sb-stat">
              <span class="sb-stat-label">Boards</span>
              <strong class="sb-stat-val">${linked.length}</strong>
            </div>
            <div class="sb-stat">
              <span class="sb-stat-label">Ongoing</span>
              <strong class="sb-stat-val">${ongoing}</strong>
            </div>
            <div class="sb-stat">
              <span class="sb-stat-label">Completed</span>
              <strong class="sb-stat-val">${completed}</strong>
            </div>
          </div>

          <div class="sb-card-sub">Created ${escapeHtml(formatDateTime(c.createdAt))}</div>

          <div class="sb-actions">
            <button type="button" class="btn btn-primary btn-sm" data-cat-action="new-board">+ Scoreboard</button>
            <button type="button" class="btn btn-secondary btn-sm" data-cat-action="rename">Rename</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-cat-action="delete">Delete</button>
          </div>
        </article>`;
      })
      .join("");
  }

  el.categoriesGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-cat-action]");
    if (!btn) return;
    const card = btn.closest("[data-cat-id]");
    if (!card) return;
    const catId = card.dataset.catId;
    const action = btn.dataset.catAction;
    if (action === "new-board") {
      openScoreboardModal("create", { presetCategoryId: catId });
    } else if (action === "rename") {
      openRenameCategoryModal(catId);
    } else if (action === "delete") {
      promptDeleteCategory(catId);
    }
  });

  // ==================== RENDER: ACTIVE SCOREBOARD ====================
  function renderScoreboardKPIs(board, sess) {
    const engine = sess.engine;
    const count = engine.count;

    el.kpiMedian.textContent = formatWithUnit(engine.latestMedian, board);
    el.kpiCount.textContent = count.toLocaleString();

    const pct = Math.min(100, (count / MAX_SCORES) * 100);
    el.kpiCapacityBar.style.width = `${pct.toFixed(1)}%`;
    el.kpiCapacityText.textContent = `${count.toLocaleString()} / ${MAX_SCORES.toLocaleString()} limit`;

    el.kpiLatest.textContent = count > 0 ? formatWithUnit(engine.latestScore, board) : "—";
    el.kpiLatestStep.textContent = count > 0 ? `Step #${count.toLocaleString()}` : "No entries yet";

    const mean = engine.getMean();
    el.kpiMean.textContent = mean !== null ? formatWithUnit(mean, board) : "—";

    if (count === 0) {
      el.kpiMedianNote.textContent = "Waiting for scores";
    } else if (count % 2 === 1) {
      el.kpiMedianNote.textContent = "Odd count: exact Lower Max-Heap root";
    } else {
      el.kpiMedianNote.textContent = "Even count: mean of both heap roots";
    }

    renderTopbarPill();
  }

  function renderCustomizableFields(board, locked) {
    const showParticipants =
      board.format === "participants" ||
      board.format === "exam" ||
      board.format === "match" ||
      (board.participants && board.participants.length > 0);

    el.participantEntryWrap.hidden = !showParticipants;
    el.participantsCard.hidden = !showParticipants;
    el.entryParticipant.disabled = locked;
    el.quickParticipantName.disabled = locked;
    el.btnQuickAddParticipant.disabled = locked;

    el.participantsDatalist.innerHTML = (board.participants || [])
      .map((p) => `<option value="${escapeHtml(p)}"></option>`)
      .join("");

    const cols = board.customColumns || [];
    el.customFieldsInputs.innerHTML = cols
      .map(
        (col, idx) => `
        <div class="field-group">
          <label for="custom-col-${idx}">${escapeHtml(col)}</label>
          <input id="custom-col-${idx}" type="text" data-col-name="${escapeHtml(col)}" placeholder="${escapeHtml(col)}"${locked ? " disabled" : ""} />
        </div>`
      )
      .join("");

    el.scoreInputLabel.textContent = board.unit ? `Score (${board.unit})` : "Score";
    el.scoreInput.disabled = locked;
    el.btnAddScore.disabled = locked;
    el.fileInput.disabled = locked;
  }

  function renderParticipantsSummary(board, sess) {
    if (el.participantsCard.hidden) return;
    const cols = board.customColumns || [];

    const headCols = ["Participant / Team", "Entries", "Latest", "Total"].concat(cols);
    el.participantsTableHead.innerHTML = `<tr>${headCols.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr>`;

    const map = new Map();
    for (const p of board.participants || []) {
      map.set(p, { name: p, count: 0, latest: null, total: 0, fields: {} });
    }
    for (const entry of sess.entries) {
      if (!entry.participant) continue;
      if (!map.has(entry.participant)) {
        map.set(entry.participant, { name: entry.participant, count: 0, latest: null, total: 0, fields: {} });
      }
      const rec = map.get(entry.participant);
      rec.count += 1;
      rec.latest = entry.score;
      rec.total += entry.score;
      if (entry.fields) Object.assign(rec.fields, entry.fields);
    }

    const rows = Array.from(map.values());
    if (rows.length === 0) {
      el.participantsTableBody.innerHTML = `<tr><td colspan="${headCols.length}" class="empty-cell">Add participants above or type a participant name when entering a score.</td></tr>`;
      return;
    }

    el.participantsTableBody.innerHTML = rows
      .map((r) => {
        const extraCells = cols
          .map((c) => `<td>${r.fields[c] ? escapeHtml(r.fields[c]) : "—"}</td>`)
          .join("");
        return `<tr>
          <td><strong>${escapeHtml(r.name)}</strong></td>
          <td>${r.count.toLocaleString()}</td>
          <td>${r.latest !== null ? escapeHtml(formatWithUnit(r.latest, board)) : "—"}</td>
          <td>${r.count > 0 ? escapeHtml(formatWithUnit(r.total, board)) : "—"}</td>
          ${extraCells}
        </tr>`;
      })
      .join("");
  }

  function renderRecentUpdates() {
    const board = getActiveBoard();
    if (!board) return;
    const sess = sessions.get(board.id);
    if (!sess) return;
    const history = sess.engine.history;
    const total = history.length;

    el.allScoresBadge.textContent = `${total.toLocaleString()} total`;
    if (total === 0) {
      el.recentListSpacer.style.height = "auto";
      el.recentUpdatesList.style.transform = "translateY(0)";
      el.recentUpdatesList.innerHTML = '<li class="empty-row">No scores inserted yet.</li>';
      return;
    }

    const rowStride = 40;
    el.recentListSpacer.style.height = `${Math.max(0, total * rowStride - 6)}px`;

    const viewHeight = el.recentListWrap.clientHeight || 280;
    const scrollTop = el.recentListWrap.scrollTop || 0;
    const startIdx = Math.max(0, Math.floor(scrollTop / rowStride) - 2);
    const visibleCount = Math.ceil(viewHeight / rowStride) + 5;
    const endIdx = Math.min(total, startIdx + visibleCount);
    const newestFirst = el.scoresOrderSelect.value === "newest";
    const unitSuffix = board.unit ? ` ${escapeHtml(board.unit)}` : "";

    el.recentUpdatesList.style.transform = `translateY(${startIdx * rowStride}px)`;

    const rowsHtml = [];
    for (let i = startIdx; i < endIdx; i++) {
      const item = newestFirst ? history[total - 1 - i] : history[i];
      const tag = item.participant ? ` <span class="badge">${escapeHtml(item.participant)}</span>` : "";
      rowsHtml.push(`
        <li class="recent-item tabular">
          <div>
            <span class="recent-step">#${item.step.toLocaleString()}</span>
            <span>Score: <strong>${formatNumber(item.score)}${unitSuffix}</strong></span>${tag}
          </div>
          <span class="recent-median">Median: ${formatNumber(item.median)}${unitSuffix}</span>
        </li>`);
    }
    el.recentUpdatesList.innerHTML = rowsHtml.join("");
  }

  el.recentListWrap.addEventListener("scroll", renderRecentUpdates);
  el.scoresOrderSelect.addEventListener("change", () => {
    el.recentListWrap.scrollTop = 0;
    renderRecentUpdates();
  });

  function getFilteredHistory(sess) {
    const filter = el.historyFilterSelect.value;
    const h = sess.engine.history;
    if (filter === "odd") return h.filter((r) => r.count % 2 === 1);
    if (filter === "even") return h.filter((r) => r.count % 2 === 0);
    if (filter === "negative") return h.filter((r) => r.score < 0);
    return h;
  }

  function formatEntryDetails(r) {
    const parts = [];
    if (r.participant) parts.push(r.participant);
    if (r.fields) {
      for (const [k, v] of Object.entries(r.fields)) {
        parts.push(`${k}: ${v}`);
      }
    }
    return parts.length > 0 ? parts.join(" | ") : "—";
  }

  function renderActiveHistoryTable(board, sess) {
    const rows = getFilteredHistory(sess);
    const total = rows.length;
    el.btnExportCsv.disabled = sess.engine.history.length === 0;
    el.historySummary.textContent = `${board.name} — ${total.toLocaleString()} matching entries (${sess.engine.history.length.toLocaleString()} total)`;

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (sess.currentPage > totalPages) sess.currentPage = totalPages;
    if (sess.currentPage < 1) sess.currentPage = 1;

    el.paginationInfo.textContent = `Page ${sess.currentPage.toLocaleString()} of ${totalPages.toLocaleString()}`;
    el.btnPageFirst.disabled = sess.currentPage <= 1;
    el.btnPagePrev.disabled = sess.currentPage <= 1;
    el.btnPageNext.disabled = sess.currentPage >= totalPages;
    el.btnPageLast.disabled = sess.currentPage >= totalPages;

    if (total === 0) {
      el.historyTableBody.innerHTML =
        '<tr><td colspan="7" class="empty-cell">No matching median history recorded.</td></tr>';
      return;
    }

    const start = (sess.currentPage - 1) * PAGE_SIZE;
    const pageRows = rows.slice(start, start + PAGE_SIZE);

    el.historyTableBody.innerHTML = pageRows
      .map((r) => {
        const cls = r.step === sess.highlightedStep ? ' class="is-highlighted"' : "";
        return `<tr${cls}>
          <td>#${r.step.toLocaleString()}</td>
          <td>${escapeHtml(formatEntryDetails(r))}</td>
          <td>${formatNumber(r.score)}</td>
          <td>${r.count.toLocaleString()}</td>
          <td>${formatNumber(r.lowerTop)}</td>
          <td>${formatNumber(r.upperTop)}</td>
          <td><strong>${formatNumber(r.median)}</strong></td>
        </tr>`;
      })
      .join("");
  }

  function renderMainChart() {
    const board = getActiveBoard();
    if (!board) return;
    const sess = sessions.get(board.id);
    if (!sess) return;
    lastMainChartMeta = drawTrendChart(el.mainTrendCanvas, sess.engine.history, {
      showScores: el.toggleShowScores.checked,
      showMean: el.toggleShowMean.checked,
      windowMode: el.chartWindowSelect.value,
      compact: false,
    });
  }

  el.toggleShowScores.addEventListener("change", renderMainChart);
  el.toggleShowMean.addEventListener("change", renderMainChart);
  el.chartWindowSelect.addEventListener("change", renderMainChart);

  el.mainTrendCanvas.addEventListener("mousemove", (e) => {
    if (!lastMainChartMeta || lastMainChartMeta.points.length === 0) {
      el.chartTooltip.hidden = true;
      return;
    }
    const rect = el.mainTrendCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const { points, pad, plotW } = lastMainChartMeta;
    const ratio = Math.min(1, Math.max(0, (x - pad.left) / plotW));
    const idx = Math.round(ratio * (points.length - 1));
    const p = points[idx];
    if (!p) return;
    el.chartTooltip.hidden = false;
    el.chartTooltip.textContent =
      `Step #${p.step.toLocaleString()} | Score: ${formatNumber(p.score)} | Median: ${formatNumber(p.median)} | Mean: ${formatNumber(p.mean)}`;
  });
  el.mainTrendCanvas.addEventListener("mouseleave", () => {
    el.chartTooltip.hidden = true;
  });

  el.historyFilterSelect.addEventListener("change", () => {
    const b = getActiveBoard();
    const sess = b ? sessions.get(b.id) : null;
    if (!sess) return;
    sess.currentPage = 1;
    renderActiveHistoryTable(b, sess);
  });

  el.btnPageFirst.addEventListener("click", () => {
    const b = getActiveBoard();
    const sess = b ? sessions.get(b.id) : null;
    if (!sess) return;
    sess.currentPage = 1;
    renderActiveHistoryTable(b, sess);
  });
  el.btnPagePrev.addEventListener("click", () => {
    const b = getActiveBoard();
    const sess = b ? sessions.get(b.id) : null;
    if (!sess) return;
    sess.currentPage -= 1;
    renderActiveHistoryTable(b, sess);
  });
  el.btnPageNext.addEventListener("click", () => {
    const b = getActiveBoard();
    const sess = b ? sessions.get(b.id) : null;
    if (!sess) return;
    sess.currentPage += 1;
    renderActiveHistoryTable(b, sess);
  });
  el.btnPageLast.addEventListener("click", () => {
    const b = getActiveBoard();
    const sess = b ? sessions.get(b.id) : null;
    if (!sess) return;
    const total = getFilteredHistory(sess).length;
    sess.currentPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
    renderActiveHistoryTable(b, sess);
  });

  el.btnJumpStep.addEventListener("click", () => {
    const b = getActiveBoard();
    const sess = b ? sessions.get(b.id) : null;
    if (!sess) return;
    const target = Number(el.historyJumpInput.value);
    if (!Number.isInteger(target) || target < 1) return;
    el.historyFilterSelect.value = "all";
    sess.highlightedStep = target;
    sess.currentPage = Math.min(
      Math.max(1, Math.ceil(target / PAGE_SIZE)),
      Math.max(1, Math.ceil(sess.engine.history.length / PAGE_SIZE))
    );
    renderActiveHistoryTable(b, sess);
  });

  async function exportBoardCsv(boardId) {
    const board = scoreboards.find((b) => b.id === boardId);
    if (!board) return;
    const sess = await ensureBoardSession(boardId);
    if (sess.engine.history.length === 0) return;

    const customCols = board.customColumns || [];
    const header = ["step", "participant", ...customCols, "score", "count", "lower_top", "upper_top", "median"];
    const lines = [header.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")];

    for (const r of sess.engine.history) {
      const vals = [
        r.step,
        `"${String(r.participant || "").replace(/"/g, '""')}"`,
        ...customCols.map((col) => `"${String((r.fields && r.fields[col]) || "").replace(/"/g, '""')}"`),
        r.score,
        r.count,
        r.lowerTop ?? "",
        r.upperTop ?? "",
        r.median,
      ];
      lines.push(vals.join(","));
    }

    const slug = board.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "scoreboard";
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-median-history.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  el.btnExportCsv.addEventListener("click", () => {
    if (activeBoardId) exportBoardCsv(activeBoardId);
  });

  function renderScoreboardTab() {
    const board = getActiveBoard();
    if (!board) {
      el.scoreboardEmptyState.hidden = false;
      el.scoreboardActiveView.hidden = true;
      return;
    }

    el.scoreboardEmptyState.hidden = true;
    el.scoreboardActiveView.hidden = false;

    const sess = sessions.get(board.id);
    if (!sess) {
      ensureBoardSession(board.id).then(() => renderScoreboardTab());
      return;
    }

    const catName = getCategoryName(board.categoryId);
    const kind = getCategoryClass(catName);
    const locked = board.status === "completed";

    el.activeCategoryBadge.textContent = catName;
    el.activeCategoryBadge.className = `category-badge category-badge--${kind}`;
    el.activeBoardTitle.textContent = board.name;
    el.activeStatusBadge.textContent = locked ? "Completed (Locked)" : "Ongoing";
    el.activeStatusBadge.className = `status-badge ${locked ? "status-badge--completed" : "status-badge--ongoing"}`;

    const metaParts = [FORMAT_LABELS[board.format] || "Universal Score Log"];
    if (board.unit) metaParts.push(`Unit: ${board.unit}`);
    if ((board.customColumns || []).length > 0) metaParts.push(`Columns: ${board.customColumns.join(", ")}`);
    el.activeBoardMeta.textContent = metaParts.join(" • ");

    el.activeBoardSelect.innerHTML = scoreboards
      .map(
        (b) =>
          `<option value="${escapeHtml(b.id)}"${b.id === activeBoardId ? " selected" : ""}>[${escapeHtml(getCategoryName(b.categoryId))}] ${escapeHtml(b.name)}${b.status === "completed" ? " (Locked)" : ""}</option>`
      )
      .join("");

    el.btnEditActiveBoard.disabled = locked;
    el.btnResetBoard.disabled = locked;
    el.btnCompleteBoard.hidden = locked;
    el.btnUnlockBoard.hidden = !locked;
    el.lockedBanner.hidden = !locked;

    renderScoreboardKPIs(board, sess);
    renderCustomizableFields(board, locked);
    renderParticipantsSummary(board, sess);
    updatePlaybackControls();

    drawTrendChart(el.miniTrendCanvas, sess.engine.history, {
      showScores: true,
      showMean: false,
      windowMode: "last50",
      compact: true,
    });
    renderRecentUpdates();
    renderMainChart();
    renderActiveHistoryTable(board, sess);
  }

  // ==================== RENDER: HISTORY TAB (SAVED SCOREBOARDS) ====================
  function populateCategorySelectFilter(selectEl) {
    const prev = selectEl.value || "all";
    const opts = ['<option value="all">All Categories</option>'].concat(
      categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
    );
    selectEl.innerHTML = opts.join("");
    if (prev === "all" || categories.some((c) => c.id === prev)) {
      selectEl.value = prev;
    } else {
      selectEl.value = "all";
    }
  }

  function renderSavedHistory() {
    populateCategorySelectFilter(el.historyCategoryFilter);
    const catFilter = el.historyCategoryFilter.value;
    const statusFilter = el.historyStatusFilter.value;
    const query = el.historySearchInput.value.trim().toLowerCase();

    const filtered = scoreboards.filter((b) => {
      if (catFilter !== "all" && b.categoryId !== catFilter) return false;
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (!query) return true;
      const catName = getCategoryName(b.categoryId).toLowerCase();
      return (
        b.name.toLowerCase().includes(query) ||
        catName.includes(query) ||
        (b.participants || []).some((p) => p.toLowerCase().includes(query))
      );
    });

    if (filtered.length === 0) {
      el.savedHistoryContainer.innerHTML =
        '<p class="empty-row">No saved scoreboards match your search/filter.</p>';
      return;
    }

    // Group by categoryId
    const groups = new Map();
    for (const b of filtered) {
      if (!groups.has(b.categoryId)) groups.set(b.categoryId, []);
      groups.get(b.categoryId).push(b);
    }

    el.savedHistoryContainer.innerHTML = Array.from(groups.entries())
      .map(([catId, items]) => {
        const catName = getCategoryName(catId);
        const kind = getCategoryClass(catName);
        items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

        const rowsHtml = items
          .map((b) => {
            const isComp = b.status === "completed";
            return `
            <div class="history-board-row" data-board-id="${escapeHtml(b.id)}">
              <div class="history-board-main">
                <div class="history-board-title-row">
                  <h3 class="history-board-title">${escapeHtml(b.name)}</h3>
                  <span class="status-badge ${isComp ? "status-badge--completed" : "status-badge--ongoing"}">${isComp ? "Completed (Locked)" : "Ongoing"}</span>
                  ${b.id === activeBoardId ? '<span class="badge">Active</span>' : ""}
                </div>
                <p class="history-board-dates">
                  ${escapeHtml(FORMAT_LABELS[b.format] || "Universal")} &bull;
                  Created: ${escapeHtml(formatDateTime(b.createdAt))} &bull;
                  Updated: ${escapeHtml(formatDateTime(b.updatedAt))}
                </p>
              </div>

              <div class="history-board-metrics tabular">
                <span>Scores: <strong>${(b.count || 0).toLocaleString()}</strong></span>
                <span>Median: <strong class="sb-stat-val--median">${escapeHtml(formatWithUnit(b.latestMedian, b))}</strong></span>
              </div>

              <div class="sb-actions">
                <button type="button" class="btn btn-primary btn-sm" data-hist-action="open">${isComp ? "View (Read-Only)" : "Open / Continue"}</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-hist-action="delete">Delete</button>
              </div>
            </div>`;
          })
          .join("");

        return `
        <section class="history-group">
          <div class="history-group-header">
            <span class="category-badge category-badge--${kind}">${escapeHtml(catName)}</span>
            <span class="badge tabular">${items.length} scoreboard(s)</span>
          </div>
          <div class="history-board-list">${rowsHtml}</div>
        </section>`;
      })
      .join("");
  }

  el.historyCategoryFilter.addEventListener("change", renderSavedHistory);
  el.historyStatusFilter.addEventListener("change", renderSavedHistory);
  el.historySearchInput.addEventListener("input", renderSavedHistory);

  el.savedHistoryContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-hist-action]");
    if (!btn) return;
    const row = btn.closest("[data-board-id]");
    if (!row) return;
    const boardId = row.dataset.boardId;
    const action = btn.dataset.histAction;
    if (action === "open") {
      openBoard(boardId, true);
    } else if (action === "delete") {
      promptDeleteBoard(boardId);
    }
  });

  // ==================== RENDER: COMPLETED TAB ====================
  function renderCompletedTab() {
    populateCategorySelectFilter(el.completedCategoryFilter);
    const catFilter = el.completedCategoryFilter.value;
    const query = el.completedSearchInput.value.trim().toLowerCase();

    const completed = scoreboards.filter((b) => {
      if (b.status !== "completed") return false;
      if (catFilter !== "all" && b.categoryId !== catFilter) return false;
      if (!query) return true;
      const catName = getCategoryName(b.categoryId).toLowerCase();
      return b.name.toLowerCase().includes(query) || catName.includes(query);
    });

    if (completed.length === 0) {
      el.completedBoardsGrid.innerHTML =
        '<p class="empty-row">No completed scoreboards yet. Click "Complete" on any ongoing scoreboard to lock and archive it here.</p>';
      return;
    }

    completed.sort((a, b) => (b.completedAt || b.updatedAt || 0) - (a.completedAt || a.updatedAt || 0));

    el.completedBoardsGrid.innerHTML = completed
      .map((b) => {
        const catName = getCategoryName(b.categoryId);
        const kind = getCategoryClass(catName);
        return `
        <article class="scoreboard-card" data-board-id="${escapeHtml(b.id)}">
          <div class="sb-card-top">
            <div>
              <span class="category-badge category-badge--${kind}">${escapeHtml(catName)}</span>
              <h3 class="sb-card-title">${escapeHtml(b.name)}</h3>
              <p class="sb-card-sub">Completed ${escapeHtml(formatDateTime(b.completedAt || b.updatedAt))}</p>
            </div>
            <span class="status-badge status-badge--completed">Locked</span>
          </div>

          <div class="sb-stats-row tabular">
            <div class="sb-stat">
              <span class="sb-stat-label">Final Median</span>
              <strong class="sb-stat-val sb-stat-val--median">${escapeHtml(formatWithUnit(b.latestMedian, b))}</strong>
            </div>
            <div class="sb-stat">
              <span class="sb-stat-label">Scores</span>
              <strong class="sb-stat-val">${(b.count || 0).toLocaleString()}</strong>
            </div>
            <div class="sb-stat">
              <span class="sb-stat-label">Mean</span>
              <strong class="sb-stat-val">${escapeHtml(formatWithUnit(b.latestMean, b))}</strong>
            </div>
          </div>

          <div class="sb-actions">
            <button type="button" class="btn btn-primary btn-sm" data-comp-action="view">View</button>
            <button type="button" class="btn btn-warning btn-sm" data-comp-action="unlock">Unlock</button>
            <button type="button" class="btn btn-outline btn-sm" data-comp-action="csv"${(b.count || 0) === 0 ? " disabled" : ""}>Export CSV</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-comp-action="delete">Delete</button>
          </div>
        </article>`;
      })
      .join("");
  }

  el.completedCategoryFilter.addEventListener("change", renderCompletedTab);
  el.completedSearchInput.addEventListener("input", renderCompletedTab);

  el.completedBoardsGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-comp-action]");
    if (!btn) return;
    const card = btn.closest("[data-board-id]");
    if (!card) return;
    const boardId = card.dataset.boardId;
    const action = btn.dataset.compAction;
    if (action === "view") {
      openBoard(boardId, true);
    } else if (action === "unlock") {
      promptUnlockBoard(boardId);
    } else if (action === "csv") {
      exportBoardCsv(boardId);
    } else if (action === "delete") {
      promptDeleteBoard(boardId);
    }
  });

  // ==================== MASTER RENDER & BOOTSTRAP ====================
  function renderActiveViews() {
    renderTopbarPill();
    if (currentTab === "panel-dashboard") {
      renderDashboard();
    } else if (currentTab === "panel-categories") {
      renderCategories();
    } else if (currentTab === "panel-scoreboard") {
      renderScoreboardTab();
    } else if (currentTab === "panel-history") {
      renderSavedHistory();
    } else if (currentTab === "panel-completed") {
      renderCompletedTab();
    }
  }

  function renderAll() {
    renderActiveViews();
  }

  window.addEventListener("resize", () => {
    if (currentTab === "panel-scoreboard") renderScoreboardTab();
  });

  // ==================== AUTHENTICATION FLOW ====================
  function setAuthTab(mode) {
    const isLogin = mode === "login";
    el.authTabLogin.classList.toggle("is-active", isLogin);
    el.authTabLogin.setAttribute("aria-selected", String(isLogin));
    el.authTabSignup.classList.toggle("is-active", !isLogin);
    el.authTabSignup.setAttribute("aria-selected", String(!isLogin));
    el.loginForm.hidden = !isLogin;
    el.signupForm.hidden = isLogin;
    setFeedback(el.loginFeedback, "");
    setFeedback(el.signupFeedback, "");
  }

  el.authTabLogin.addEventListener("click", () => {
    setAuthTab("login");
    el.loginUsername.focus();
  });
  el.authTabSignup.addEventListener("click", () => {
    setAuthTab("signup");
    el.signupUsername.focus();
  });

  function showAuthScreen() {
    stopPlayback();
    isInstantRunning = false;
    categories = [];
    scoreboards = [];
    activeBoardId = null;
    sessions.clear();
    el.mainNavTabs.hidden = true;
    el.topbarUserArea.hidden = true;
    el.appMain.hidden = true;
    el.authScreen.hidden = false;
    setAuthTab("login");
  }

  async function enterWorkspace(user) {
    currentUser = user;
    el.authScreen.hidden = true;
    el.mainNavTabs.hidden = false;
    el.topbarUserArea.hidden = false;
    el.appMain.hidden = false;

    if (authEnabled && user) {
      el.userPill.textContent = user.displayName ? `${user.displayName} (@${user.username})` : `@${user.username}`;
      el.userPill.hidden = false;
      el.btnLogout.hidden = false;
    } else {
      el.userPill.hidden = true;
      el.btnLogout.hidden = true;
    }

    const loaded = await loadAllMetadata();
    categories = loaded.categories;
    scoreboards = loaded.scoreboards;
    activeBoardId =
      loaded.activeBoardId && scoreboards.some((b) => b.id === loaded.activeBoardId)
        ? loaded.activeBoardId
        : scoreboards.length > 0
          ? scoreboards[0].id
          : null;

    if (activeBoardId) {
      await ensureBoardSession(activeBoardId);
    }
    switchTab("panel-dashboard");
    renderAll();
  }

  el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = el.loginUsername.value.trim();
    const password = el.loginPassword.value;
    if (!username || !password) {
      setFeedback(el.loginFeedback, "Please enter your username and password.", "error");
      return;
    }
    el.btnLoginSubmit.disabled = true;
    setFeedback(el.loginFeedback, "Logging in...");
    try {
      const res = await login(username, password);
      el.loginPassword.value = "";
      setFeedback(el.loginFeedback, "");
      await enterWorkspace(res.user);
    } catch (err) {
      setFeedback(el.loginFeedback, err.message || "Login failed.", "error");
    } finally {
      el.btnLoginSubmit.disabled = false;
    }
  });

  el.signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const displayName = el.signupDisplayName.value.trim();
    const username = el.signupUsername.value.trim();
    const password = el.signupPassword.value;
    const confirm = el.signupConfirm.value;

    if (username.length < 3) {
      setFeedback(el.signupFeedback, "Username must be at least 3 characters.", "error");
      return;
    }
    if (password.length < 6) {
      setFeedback(el.signupFeedback, "Password must be at least 6 characters.", "error");
      return;
    }
    if (password !== confirm) {
      setFeedback(el.signupFeedback, "Passwords do not match.", "error");
      return;
    }

    el.btnSignupSubmit.disabled = true;
    setFeedback(el.signupFeedback, "Creating account...");
    try {
      const res = await signup(username, displayName || username, password);
      el.signupPassword.value = "";
      el.signupConfirm.value = "";
      setFeedback(el.signupFeedback, "");
      await enterWorkspace(res.user);
    } catch (err) {
      setFeedback(el.signupFeedback, err.message || "Sign up failed.", "error");
    } finally {
      el.btnSignupSubmit.disabled = false;
    }
  });

  el.btnLogout.addEventListener("click", async () => {
    await logout();
    currentUser = null;
    showAuthScreen();
  });

  async function init() {
    try {
      const auth = await checkAuthSession();
      authEnabled = auth.authEnabled;
      if (authEnabled && !auth.authenticated) {
        showAuthScreen();
        return;
      }
      await enterWorkspace(auth.user);
    } catch (_err) {
      authEnabled = true;
      showAuthScreen();
    }
  }

  init();
})(window);
