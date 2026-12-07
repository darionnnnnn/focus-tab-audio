import { planChanges } from "./core.js";

const DEFAULTS = { enabled: true, mode: "single", sites: [] };

async function getSettings() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...s };
}

/** 決定哪些分頁算「看著的」。single：最後聚焦視窗的作用中分頁；perWindow：每個視窗各自的作用中分頁。 */
async function targetIds(mode, tabs) {
  if (mode === "perWindow") {
    return new Set(tabs.filter((t) => t.active).map((t) => t.id));
  }
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    return new Set(tabs.filter((t) => t.active && t.windowId === win.id).map((t) => t.id));
  } catch {
    // 沒有一般視窗（例如只剩 app 視窗）時，退回每個視窗的作用中分頁
    return new Set(tabs.filter((t) => t.active).map((t) => t.id));
  }
}

async function apply() {
  const { enabled, mode, sites } = await getSettings();
  const tabs = await chrome.tabs.query({});
  // 停用時用空清單算，等於把我們加的靜音全部解除
  const activeSites = enabled ? sites : [];
  // 站台內只有看著的分頁能出聲；看著清單外的網站時，清單內站台的分頁全部靜音
  const focused = await targetIds(mode, tabs);
  const changes = planChanges(tabs, focused, activeSites, chrome.runtime.id);
  await Promise.all(
    changes.map((c) => chrome.tabs.update(c.id, { muted: c.muted }).catch(() => {}))
  );
}

// 事件常常連發，串成一條、合併重複請求，避免互相覆蓋
let running = Promise.resolve();
let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  running = running.then(async () => {
    queued = false;
    try {
      await apply();
    } catch (e) {
      console.warn("focus-tab-audio apply failed", e);
    }
  });
}

chrome.tabs.onActivated.addListener(schedule);
chrome.tabs.onCreated.addListener(schedule);
chrome.tabs.onAttached.addListener(schedule);
chrome.tabs.onDetached.addListener(schedule);
chrome.tabs.onReplaced.addListener(schedule);
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url !== undefined) schedule();
});
chrome.windows.onFocusChanged.addListener((winId) => {
  // 切到別的 App 時 Chrome 會送 WINDOW_ID_NONE：維持現狀，讓聲音繼續播
  if (winId !== chrome.windows.WINDOW_ID_NONE) schedule();
});
chrome.storage.onChanged.addListener((_c, area) => {
  if (area === "sync") schedule();
});
chrome.runtime.onStartup.addListener(schedule);
chrome.runtime.onInstalled.addListener(schedule);
