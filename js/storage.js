(function (global) {
  "use strict";

  const DB_NAME = "universal_scoreboard_db";
  const DB_VERSION = 1;
  const LS_FALLBACK_KEY = "universal_scoreboard_fallback_v2";
  const LS_AUTH_KEY = "universal_scoreboard_local_auth_v1";

  function createId(prefix = "id") {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `${prefix}_${crypto.randomUUID()}`;
    }
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateTime(ts) {
    if (!ts) return "—";
    try {
      return new Date(ts).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (_e) {
      return new Date(ts).toISOString();
    }
  }

  // ==================== LOCAL AUTH STORE (FOR GITHUB PAGES / STATIC HOSTING) ====================
  let memoryAuthState = { currentUserId: null, users: [] };
  let currentLocalUserId = null;

  function loadLocalAuthState() {
    try {
      const raw = localStorage.getItem(LS_AUTH_KEY);
      if (!raw) return memoryAuthState;
      const parsed = JSON.parse(raw);
      memoryAuthState = {
        currentUserId: parsed.currentUserId || null,
        users: Array.isArray(parsed.users) ? parsed.users : [],
      };
      return memoryAuthState;
    } catch (_e) {
      return memoryAuthState;
    }
  }

  function saveLocalAuthState(st) {
    memoryAuthState = st;
    try {
      localStorage.setItem(LS_AUTH_KEY, JSON.stringify(st));
    } catch (_e) {
      // Keep in-memory state if localStorage is blocked
    }
  }

  async function hashLocalPassword(password, salt) {
    const input = `${salt}:${password}`;
    if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
      const bytes = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    // Lightweight fallback if crypto.subtle is unavailable on insecure origins
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  // ==================== LOCALSTORAGE & MEMORY FALLBACK ====================
  let memoryFallbackState = { metaByUser: {}, categories: [], scoreboards: [], streams: {} };

  function loadFallbackState() {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (!raw) return memoryFallbackState;
      const parsed = JSON.parse(raw);
      memoryFallbackState = {
        metaByUser: parsed.metaByUser && typeof parsed.metaByUser === "object" ? parsed.metaByUser : {},
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        scoreboards: Array.isArray(parsed.scoreboards) ? parsed.scoreboards : [],
        streams: parsed.streams && typeof parsed.streams === "object" ? parsed.streams : {},
      };
      return memoryFallbackState;
    } catch (_e) {
      return memoryFallbackState;
    }
  }

  function saveFallbackState(state) {
    memoryFallbackState = state;
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    } catch (_e) {
      // Keep in-memory state if localStorage is unavailable or quota exceeded
    }
  }

  // ==================== INDEXEDDB DRIVER ====================
  let dbPromise = null;
  let useFallback = false;

  function openDatabase() {
    if (useFallback) return Promise.resolve(null);
    if (dbPromise) return dbPromise;

    if (typeof indexedDB === "undefined") {
      useFallback = true;
      return Promise.resolve(null);
    }

    dbPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (db) => {
        if (settled) return;
        settled = true;
        if (!db) useFallback = true;
        resolve(db);
      };

      const guardTimer = setTimeout(() => finish(null), 1800);

      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains("meta")) {
            db.createObjectStore("meta", { keyPath: "key" });
          }
          if (!db.objectStoreNames.contains("categories")) {
            db.createObjectStore("categories", { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains("scoreboards")) {
            db.createObjectStore("scoreboards", { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains("boardStreams")) {
            db.createObjectStore("boardStreams", { keyPath: "boardId" });
          }
        };
        req.onsuccess = () => {
          clearTimeout(guardTimer);
          finish(req.result);
        };
        req.onerror = () => {
          clearTimeout(guardTimer);
          finish(null);
        };
        req.onblocked = () => {
          clearTimeout(guardTimer);
          finish(null);
        };
      } catch (_e) {
        clearTimeout(guardTimer);
        finish(null);
      }
    });

    return dbPromise;
  }

  function idbGetAll(db, storeName) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  function idbGet(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  function idbPut(db, storeName, value) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function idbDelete(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // ==================== LOCALHOST SQLITE API DRIVER ====================
  let apiAvailablePromise = null;

  function checkServerApi() {
    if (apiAvailablePromise) return apiAvailablePromise;
    if (typeof window === "undefined" || (window.location.protocol !== "http:" && window.location.protocol !== "https:")) {
      apiAvailablePromise = Promise.resolve(false);
      return apiAvailablePromise;
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 1500) : null;

    apiAvailablePromise = fetch("api/health", {
      cache: "no-store",
      signal: controller ? controller.signal : undefined,
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = await res.json();
        return Boolean(data && data.ok === true && data.db === "sqlite3");
      })
      .catch(() => false)
      .finally(() => {
        if (timer) clearTimeout(timer);
      });

    return apiAvailablePromise;
  }

  async function apiRequest(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      ...options,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch (_e) {
      data = {};
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // ==================== PUBLIC AUTH API ====================
  async function checkAuthSession() {
    if (await checkServerApi()) {
      const data = await apiRequest("/api/auth/me");
      return { authEnabled: true, authenticated: Boolean(data.authenticated), user: data.user || null };
    }

    const st = loadLocalAuthState();
    const user = st.currentUserId ? st.users.find((u) => u.id === st.currentUserId) || null : null;
    currentLocalUserId = user ? user.id : null;
    return {
      authEnabled: true,
      authenticated: Boolean(user),
      user: user ? { id: user.id, username: user.username, displayName: user.displayName } : null,
    };
  }

  async function signup(username, displayName, password) {
    if (await checkServerApi()) {
      return apiRequest("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({ username, displayName, password }),
      });
    }

    const cleanUser = String(username || "").trim();
    const cleanDisplay = String(displayName || "").trim() || cleanUser;
    if (cleanUser.length < 3 || cleanUser.length > 40) {
      throw new Error("Username must be between 3 and 40 characters.");
    }
    if (String(password || "").length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }

    const st = loadLocalAuthState();
    if (st.users.some((u) => u.usernameLower === cleanUser.toLowerCase())) {
      throw new Error("That username is already taken.");
    }

    const salt = createId("salt");
    const hash = await hashLocalPassword(password, salt);
    const user = {
      id: createId("usr"),
      username: cleanUser,
      usernameLower: cleanUser.toLowerCase(),
      displayName: cleanDisplay,
      salt,
      hash,
      createdAt: Date.now(),
    };
    st.users.push(user);
    st.currentUserId = user.id;
    currentLocalUserId = user.id;
    saveLocalAuthState(st);
    return { user: { id: user.id, username: user.username, displayName: user.displayName } };
  }

  async function login(username, password) {
    if (await checkServerApi()) {
      return apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
    }

    const cleanUser = String(username || "").trim();
    const st = loadLocalAuthState();
    const found = st.users.find((u) => u.usernameLower === cleanUser.toLowerCase());
    if (!found) {
      throw new Error("Invalid username or password.");
    }
    const actualHash = await hashLocalPassword(password, found.salt);
    if (actualHash !== found.hash) {
      throw new Error("Invalid username or password.");
    }
    st.currentUserId = found.id;
    currentLocalUserId = found.id;
    saveLocalAuthState(st);
    return { user: { id: found.id, username: found.username, displayName: found.displayName } };
  }

  async function logout() {
    if (await checkServerApi()) {
      return apiRequest("/api/auth/logout", { method: "POST", body: "{}" });
    }
    const st = loadLocalAuthState();
    st.currentUserId = null;
    currentLocalUserId = null;
    saveLocalAuthState(st);
    return { ok: true };
  }

  // ==================== PUBLIC STORAGE API ====================
  async function loadAllMetadata() {
    if (await checkServerApi()) {
      return apiRequest("/api/workspace");
    }

    const uid = currentLocalUserId || "local";
    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      return {
        categories: st.categories.filter((c) => (c.userId || "local") === uid),
        scoreboards: st.scoreboards.filter((b) => (b.userId || "local") === uid),
        activeBoardId: st.metaByUser[uid] || null,
        backend: "localStorage",
      };
    }

    const [categories, scoreboards, activeMeta] = await Promise.all([
      idbGetAll(db, "categories"),
      idbGetAll(db, "scoreboards"),
      idbGet(db, "meta", `activeBoardId:${uid}`),
    ]);

    return {
      categories: categories.filter((c) => (c.userId || "local") === uid),
      scoreboards: scoreboards.filter((b) => (b.userId || "local") === uid),
      activeBoardId: activeMeta ? activeMeta.value : null,
      backend: "IndexedDB",
    };
  }

  async function saveActiveBoardId(boardId) {
    if (await checkServerApi()) {
      await apiRequest("/api/meta/active-board", {
        method: "PUT",
        body: JSON.stringify({ activeBoardId: boardId }),
      });
      return;
    }

    const uid = currentLocalUserId || "local";
    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      st.metaByUser[uid] = boardId;
      saveFallbackState(st);
      return;
    }
    await idbPut(db, "meta", { key: `activeBoardId:${uid}`, value: boardId });
  }

  async function saveCategory(category) {
    if (await checkServerApi()) {
      await apiRequest(`/api/categories/${encodeURIComponent(category.id)}`, {
        method: "PUT",
        body: JSON.stringify(category),
      });
      return;
    }

    const uid = currentLocalUserId || "local";
    const record = { ...category, userId: uid };
    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      const idx = st.categories.findIndex((c) => c.id === record.id);
      if (idx >= 0) st.categories[idx] = record;
      else st.categories.push(record);
      saveFallbackState(st);
      return;
    }
    await idbPut(db, "categories", record);
  }

  async function deleteCategoryRecord(categoryId) {
    if (await checkServerApi()) {
      await apiRequest(`/api/categories/${encodeURIComponent(categoryId)}`, {
        method: "DELETE",
      });
      return;
    }

    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      st.categories = st.categories.filter((c) => c.id !== categoryId);
      saveFallbackState(st);
      return;
    }
    await idbDelete(db, "categories", categoryId);
  }

  async function saveScoreboardMeta(board) {
    if (await checkServerApi()) {
      await apiRequest(`/api/scoreboards/${encodeURIComponent(board.id)}`, {
        method: "PUT",
        body: JSON.stringify(board),
      });
      return;
    }

    const uid = currentLocalUserId || "local";
    const record = { ...board, userId: uid };
    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      const idx = st.scoreboards.findIndex((b) => b.id === record.id);
      if (idx >= 0) st.scoreboards[idx] = record;
      else st.scoreboards.push(record);
      saveFallbackState(st);
      return;
    }
    await idbPut(db, "scoreboards", record);
  }

  async function loadBoardStream(boardId) {
    if (await checkServerApi()) {
      const data = await apiRequest(`/api/scoreboards/${encodeURIComponent(boardId)}/stream`);
      return Array.isArray(data.entries) ? data.entries : [];
    }

    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      return Array.isArray(st.streams[boardId]) ? st.streams[boardId] : [];
    }
    const rec = await idbGet(db, "boardStreams", boardId);
    return rec && Array.isArray(rec.entries) ? rec.entries : [];
  }

  async function saveBoardStream(boardId, entries) {
    if (await checkServerApi()) {
      await apiRequest(`/api/scoreboards/${encodeURIComponent(boardId)}/stream`, {
        method: "PUT",
        body: JSON.stringify({ entries }),
      });
      return;
    }

    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      st.streams[boardId] = entries;
      saveFallbackState(st);
      return;
    }
    await idbPut(db, "boardStreams", { boardId, entries });
  }

  async function deleteScoreboardRecord(boardId) {
    if (await checkServerApi()) {
      await apiRequest(`/api/scoreboards/${encodeURIComponent(boardId)}`, {
        method: "DELETE",
      });
      return;
    }

    const uid = currentLocalUserId || "local";
    const db = await openDatabase();
    if (!db) {
      const st = loadFallbackState();
      st.scoreboards = st.scoreboards.filter((b) => b.id !== boardId);
      delete st.streams[boardId];
      if (st.metaByUser[uid] === boardId) st.metaByUser[uid] = null;
      saveFallbackState(st);
      return;
    }
    await Promise.all([
      idbDelete(db, "scoreboards", boardId),
      idbDelete(db, "boardStreams", boardId),
    ]);
  }

  global.ScoreboardStorage = {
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
  };
})(window);
