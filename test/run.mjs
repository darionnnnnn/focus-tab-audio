// 執行：node test/run.mjs（用模擬的 chrome API 驗證背景邏輯，不需開 Chrome）
import assert from "node:assert/strict";
import { normalizeDomain, matchSite, siteForHost } from "../core.js";

// --- 純函式 ---
assert.equal(normalizeDomain("https://www.YouTube.com/watch?v=1"), "www.youtube.com");
assert.equal(normalizeDomain("*.example.com:8080/x"), "example.com");
assert.equal(matchSite("https://m.example.com/a", ["example.com"]), "example.com");
assert.equal(matchSite("https://badexample.com/", ["example.com"]), null);
assert.equal(matchSite("chrome://settings", ["settings"]), null);
assert.equal(normalizeDomain("例子.台灣"), "xn--fsqu00a.xn--kpry57d");
assert.equal(matchSite("https://www.例子.台灣/", [normalizeDomain("例子.台灣")]), "xn--fsqu00a.xn--kpry57d");
assert.equal(siteForHost("www.youtube.com"), "youtube.com");

// --- 模擬 chrome ---
const SELF = "self-ext-id";
const listeners = {};
const on = (name) => ({ addListener: (f) => (listeners[name] = f) });
let store = { enabled: true, mode: "single", sites: ["example.com"] };
let focusedWin = 1;
let tabs = [];
const mk = (id, windowId, url, active, muted = false, reason) => ({
  id, windowId, url, active,
  mutedInfo: muted ? { muted: true, reason, extensionId: reason === "extension" ? SELF : undefined } : { muted: false },
});

globalThis.chrome = {
  runtime: { id: SELF, onStartup: on("startup"), onInstalled: on("installed") },
  storage: {
    sync: { get: async (d) => ({ ...d, ...store }) },
    onChanged: on("storage"),
  },
  windows: { WINDOW_ID_NONE: -1, getLastFocused: async () => ({ id: focusedWin }), onFocusChanged: on("focus") },
  tabs: {
    query: async () => tabs,
    update: async (id, { muted }) => {
      const t = tabs.find((x) => x.id === id);
      t.mutedInfo = muted ? { muted: true, reason: "extension", extensionId: SELF } : { muted: false, reason: "extension", extensionId: SELF };
    },
    onActivated: on("activated"), onCreated: on("created"), onAttached: on("attached"),
    onDetached: on("detached"), onReplaced: on("replaced"), onUpdated: on("updated"),
  },
};
await import("../background.js");
const tick = () => new Promise((r) => setTimeout(r, 10));
const mutedIds = () => tabs.filter((t) => t.mutedInfo.muted).map((t) => t.id).sort();

// 1. 三個站台分頁 + 一個其他站，看著 1 → 只有 2、3 靜音
tabs = [mk(1, 1, "https://example.com/a", true), mk(2, 1, "https://example.com/b", false),
        mk(3, 1, "https://sub.example.com/c", false), mk(4, 1, "https://other.com/", false)];
listeners.installed(); await tick();
assert.deepEqual(mutedIds(), [2, 3]);

// 2. 切到分頁 2 → 2 有聲音，1、3 靜音
tabs.forEach((t) => (t.active = t.id === 2));
listeners.activated({ tabId: 2 }); await tick();
assert.deepEqual(mutedIds(), [1, 3]);

// 3. 分頁 3 離開站台 → 我們加的靜音要解除
tabs[2].url = "https://other.com/x";
listeners.updated(3, { url: tabs[2].url }); await tick();
assert.deepEqual(mutedIds(), [1]);

// 4. 使用者手動靜音的看著分頁不被解除
tabs[1].mutedInfo = { muted: true, reason: "user" };
listeners.activated({ tabId: 2 }); await tick();
assert.deepEqual(mutedIds(), [1, 2]);
tabs[1].mutedInfo = { muted: false };

// 5. 多視窗 single：視窗 2 的作用中站台分頁，聚焦後才有聲音
tabs.push(mk(5, 2, "https://example.com/w2", true));
listeners.created(tabs[4]); await tick();
assert.deepEqual(mutedIds(), [1, 5]);
focusedWin = 2;
listeners.focus(2); await tick();
assert.deepEqual(mutedIds(), [1, 2]);

// 6. 切到別的 App（WINDOW_ID_NONE）不改變
focusedWin = 1;
listeners.focus(-1); await tick();
assert.deepEqual(mutedIds(), [1, 2]);

// 7. perWindow：兩個視窗的作用中分頁都有聲音
store.mode = "perWindow";
listeners.storage({}, "sync"); await tick();
assert.deepEqual(mutedIds(), [1]);

// 8. 停用 → 我們加的靜音全部解除
store.enabled = false;
listeners.storage({}, "sync"); await tick();
assert.deepEqual(mutedIds(), []);

// 9. 回到 single、重新啟用：看分頁 2 → 只有 2 出聲；切到清單外的分頁 4 → 清單內站台全部靜音，4 不受影響
store.enabled = true; store.mode = "single"; focusedWin = 1;
tabs.forEach((t) => { if (t.windowId === 1) t.active = t.id === 2; });
listeners.storage({}, "sync"); await tick();
assert.deepEqual(mutedIds(), [1, 5]);
tabs.forEach((t) => { if (t.windowId === 1) t.active = t.id === 4; });
listeners.activated({ tabId: 4 }); await tick();
assert.deepEqual(mutedIds(), [1, 2, 5]);

// 10. 清單有兩個站台：看著 other.com 的分頁 4 → 其他站台分頁（含 other.com 的分頁 3）全部靜音
store.sites = ["example.com", "other.com"];
listeners.storage({}, "sync"); await tick();
assert.deepEqual(mutedIds(), [1, 2, 3, 5]);

// 11. 回到 example.com 的分頁 1 → 只有 1 出聲
tabs.forEach((t) => { if (t.windowId === 1) t.active = t.id === 1; });
listeners.activated({ tabId: 1 }); await tick();
assert.deepEqual(mutedIds(), [2, 3, 4, 5]);

console.log("all tests passed");
