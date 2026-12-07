import { normalizeDomain } from "./core.js";

const DEFAULTS = { enabled: true, mode: "single", sites: [] };
const $ = (id) => document.getElementById(id);
let dirty = false; // 站台清單有未儲存的編輯時，不被外部變更（例如彈出視窗加站台）覆蓋

async function load() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  $("enabled").checked = s.enabled;
  const radio = document.querySelector(`input[name=mode][value="${s.mode}"]`) ||
    document.querySelector('input[name=mode][value="single"]');
  radio.checked = true;
  if (!dirty) $("sites").value = s.sites.join("\n");
}

// 啟用與模式即時生效；站台清單按「儲存」才生效
$("enabled").onchange = (e) => chrome.storage.sync.set({ enabled: e.target.checked });
document.querySelectorAll("input[name=mode]").forEach((r) => {
  r.onchange = () => chrome.storage.sync.set({ mode: r.value });
});
$("sites").oninput = () => (dirty = true);

$("save").onclick = async () => {
  const sites = [...new Set($("sites").value.split(/\s+/).map(normalizeDomain).filter(Boolean))];
  await chrome.storage.sync.set({ sites });
  dirty = false;
  $("sites").value = sites.join("\n");
  $("saved").textContent = "已儲存";
  setTimeout(() => ($("saved").textContent = ""), 1500);
};

chrome.storage.onChanged.addListener((_c, area) => {
  if (area === "sync") load();
});
load();
