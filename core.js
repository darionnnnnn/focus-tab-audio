// 純邏輯，不碰 chrome API，方便測試。

/** 把使用者輸入（網址或網域）正規化成網域：去掉協定、路徑、埠號與開頭的 *.。 */
export function normalizeDomain(input) {
  let s = String(input || "").trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/^[a-z]+:\/\//, "");
  s = s.split(/[/?#]/)[0];
  s = s.replace(/:\d+$/, "");
  s = s.replace(/^\*\./, "");
  // 中文網域轉成 punycode，才能和分頁網址的 hostname 比對
  try {
    return new URL("http://" + s).hostname;
  } catch {
    return "";
  }
}

/** 從分頁網址取出要加入清單的網域；去掉 www.，讓 youtube.com 與 www.youtube.com 都涵蓋。 */
export function siteForHost(host) {
  return host.replace(/^www\./, "");
}

const urlOf = (t) => t.url || t.pendingUrl || "";

export function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** 回傳此網址符合的站台（清單裡的網域），沒有則回傳 null。example.com 也涵蓋 a.example.com。 */
export function matchSite(url, sites) {
  const host = hostOf(url);
  if (!host) return null;
  for (const d of sites) {
    if (host === d || host.endsWith("." + d)) return d;
  }
  return null;
}

/**
 * 算出每個分頁應有的靜音狀態。
 * @param tabs        所有分頁（需含 id、url、windowId、active、mutedInfo）
 * @param targetIds   看著的分頁 id 集合（只有它們能出聲）
 * @param sites       站台清單
 * @param selfId      本擴充的 id，用來辨識是不是我們靜音的
 * @returns [{id, muted}] 只列出需要變更的分頁
 */
export function planChanges(tabs, targetIds, sites, selfId) {
  const changes = [];
  for (const t of tabs) {
    const info = t.mutedInfo || { muted: false };
    const ours = info.muted && info.reason === "extension" && info.extensionId === selfId;
    const inSite = matchSite(urlOf(t), sites) !== null;

    if (inSite && !targetIds.has(t.id)) {
      // 站台內、但不是看著的分頁 → 靜音（已靜音就不動，不搶使用者手動的靜音）
      if (!info.muted) changes.push({ id: t.id, muted: true });
    } else if (ours) {
      // 看著的分頁，或已離開站台的分頁 → 只解除「我們自己」加的靜音
      changes.push({ id: t.id, muted: false });
    }
  }
  return changes;
}
