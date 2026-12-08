/* Faction tier list page */

let tlEventType = getEventType();
let tlWindow = getWindow();
let tlEra = getDataslateEra();
let tlData = null;
let tlManifest = {};
let tlFellBack = false;

function setParam(key, val, defaultVal) {
  const url = new URL(window.location);
  if (val === defaultVal) url.searchParams.delete(key); else url.searchParams.set(key, val);
  history.replaceState(null, "", url);
}

function syncButtons() {
  const mark = (sel, val) => document.querySelectorAll(`${sel} .btn`).forEach(b => b.classList.toggle("active", b.dataset.val === val));
  mark("#window-btns", tlWindow);
  mark("#event-type-btns", tlEventType);
  mark("#turn-btns", turnFilter);
  mark("#era-btns", tlEra);
}

async function loadTierlist() {
  const root = dataRoot(tlEventType, tlWindow);
  const list = document.getElementById("tier-list");
  try {
    const r = await loadTierData(root, tlEra);
    tlData = r.data;
    tlFellBack = r.fellBack;
  } catch (e) {
    tlData = null;
    list.className = "empty";
    list.innerHTML = `No tier list data for this window / event type. <span style="color:var(--dim)">There may be no tournaments in this period.</span>`;
    document.getElementById("tier-note").textContent = "";
    return;
  }
  try { tlManifest = await fetchJSON(`${root}/index.json`); } catch (_) { tlManifest = {}; }
  document.getElementById("window-label").textContent = windowLabel(tlManifest.window_days) + eraSuffix();
  renderFooter(tlManifest);
  renderTierlist();
}

function eraSuffix() {
  return tlEra !== "all" ? ` · ${eraLabel(tlEra)}` : "";
}

function renderTierlist() {
  const list = document.getElementById("tier-list");
  if (!tlData) return;
  list.className = "";
  const q = document.getElementById("search").value.trim().toLowerCase();
  const minGames = tlData.min_games ?? 5;
  const items = tlData.factions
    .filter(f => !q || f.faction.toLowerCase().includes(q))
    .map(f => ({
      name: f.faction,
      obj: f,
      href: `faction.html?faction=${encodeURIComponent(f.slug)}&event_type=${tlEventType}&window=${tlWindow}` +
            (turnFilter !== "all" ? `&turn=${turnFilter}` : ""),
    }));
  const { shown, hidden } = renderTiers(list, items, { minGames, kind: "tile" });
  const note = [];
  note.push(`${shown} factions`);
  if (hidden) note.push(`${hidden} hidden (< ${minGames} games)`);
  if (tlFellBack) note.push(`no ${eraLabel(tlEra)} data for this window — showing all eras`);
  document.getElementById("tier-note").textContent = `(${note.join(" · ")}${turnLabel()})`;
}

function setupControls() {
  renderEraButtons(document.getElementById("era-btns"), tlEra);
  const bind = (sel, handler) => document.querySelectorAll(`${sel} .btn`).forEach(btn =>
    btn.addEventListener("click", () => handler(btn.dataset.val)));

  bind("#window-btns", async v => { if (v === tlWindow) return; tlWindow = v; setParam("window", v, "7d"); syncButtons(); await loadTierlist(); });
  bind("#event-type-btns", async v => { if (v === tlEventType) return; tlEventType = v; setParam("event_type", v, "all"); syncButtons(); await loadTierlist(); });
  bind("#era-btns", async v => { if (v === tlEra) return; tlEra = v; setParam("dataslate_era", v, "all"); syncButtons(); await loadTierlist(); });
  bind("#turn-btns", v => { if (v === turnFilter) return; setTurnFilter(v); syncButtons(); renderTierlist(); });
  document.getElementById("search").addEventListener("input", debounce(renderTierlist, 150));
}

async function init() {
  setupControls();
  syncButtons();
  await loadTierlist();
}

document.addEventListener("DOMContentLoaded", init);
