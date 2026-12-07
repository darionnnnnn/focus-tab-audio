import { hostOf, matchSite, siteForHost } from "./core.js";

const DEFAULTS = { enabled: true, mode: "single", sites: [] };
const $ = (id) => document.getElementById(id);

async function render() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = hostOf(tab?.url || "");
  $("enabled").checked = s.enabled;

  const btn = $("toggle");
  if (!host) {
    $("host").textContent = "（此頁不適用）";
    btn.disabled = true;
    return;
  }
  const site = siteForHost(host);
  $("host").textContent = host;
  const matched = matchSite(tab.url, s.sites);
  btn.disabled = false;
  if (matched) {
    btn.textContent = `移除 ${matched}`;
    btn.className = "on";
    $("hint").textContent = "已啟用：只有看著的分頁有聲音";
  } else {
    btn.textContent = `加入 ${site}`;
    btn.className = "";
    $("hint").textContent = "";
  }
  btn.onclick = async () => {
    const sites = matched ? s.sites.filter((d) => d !== matched) : [...s.sites, site];
    await chrome.storage.sync.set({ sites });
    render();
  };
}

$("enabled").onchange = (e) => chrome.storage.sync.set({ enabled: e.target.checked });
$("opts").onclick = (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
};
render();
