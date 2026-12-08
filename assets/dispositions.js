/* Dispositions page — overview, matchup heatmap, expandable tables, top armies/detachments, avg VP */

const DISPOSITIONS = [
  "Purge the Foe",
  "Take and Hold",
  "Priority Assets",
  "Disruption",
  "Reconnaissance",
];

const DISPOSITION_COLORS = {
  "Purge the Foe": "#e53935",      // red
  "Take and Hold": "#4caf50",      // green
  "Priority Assets": "#ffb300",    // amber
  "Disruption": "#9c27b0",         // purple
  "Reconnaissance": "#2196f3",     // blue
};

let allData = null;
let manifest = {};
let currentEventType = getEventType();
let currentWindow = getWindow();
let currentDataslateEra = getDataslateEra();  // a DATASLATE_ERAS value (see app.js)
let currentDispositionTab = DISPOSITIONS[0];
let currentArmiesDetachmentsMode = "armies";
let currentTopSortBy = "win_rate";
let currentFactionDispMode = "count";

// Bundle filename for a dataslate era: "all" uses dispositions.json, other eras
// use the suffixed variant baked by build_site_data.py (dispositions.{era}.json).
function dispositionsFile(era) {
  return era && era !== "all" ? `dispositions.${era}.json` : "dispositions.json";
}

async function loadData(eventType, window) {
  const root = dataRoot(eventType, window);
  setStatus("Loading data…", false);
  try {
    manifest = await fetchJSON(`${root}/index.json`);
  } catch (_) {
    manifest = {};
  }
  try {
    allData = await fetchJSON(`${root}/${dispositionsFile(currentDataslateEra)}`);
    setStatus("", false);
    return true;
  } catch (e) {
    // Fall back to the all-era bundle when a specific era variant is missing
    // (e.g. no post-dataslate events yet for this window/event-type).
    if (currentDataslateEra !== "all") {
      try {
        allData = await fetchJSON(`${root}/dispositions.json`);
        setStatus(`No ${eraLabel(currentDataslateEra)} data for this window yet — showing all eras.`, false);
        return true;
      } catch (_) { /* fall through to error below */ }
    }
    allData = null;
    setStatus(`Disposition data is not yet available for this window (${e.message}). The build pipeline will populate dispositions.json in a future run.`, true);
    return false;
  }
}

function setStatus(msg, isError) {
  const el = document.getElementById("status");
  if (!el) return;
  if (!msg) {
    el.style.display = "none";
    el.textContent = "";
    el.classList.remove("error-state");
    return;
  }
  el.style.display = "block";
  el.textContent = msg;
  el.classList.toggle("error-state", !!isError);
}

function overviewByDisposition() {
  const map = new Map();
  const list = (allData && allData.overview) || [];
  list.forEach(o => map.set(o.disposition, o));
  return map;
}

function pivotFactionDispositions() {
  // Build { faction -> { disposition -> lists }, total }
  if (!allData || !allData.top_armies) return [];

  const factionData = new Map();

  // Iterate top_armies[disposition] to collect per-faction counts
  for (const [disp, factions] of Object.entries(allData.top_armies)) {
    for (const f of factions) {
      const faction = f.faction;
      if (!faction) continue;
      if (!factionData.has(faction)) {
        factionData.set(faction, { dispositions: {}, total: 0 });
      }
      const entry = factionData.get(faction);
      entry.dispositions[disp] = f.lists || 0;
      entry.total += f.lists || 0;
    }
  }

  // Convert to array and sort by total descending
  return Array.from(factionData.entries())
    .map(([faction, data]) => ({ faction, ...data }))
    .sort((a, b) => b.total - a.total);
}

function renderFactionDispositionChart() {
  if (typeof Plotly === "undefined") return;
  const container = document.getElementById("chart-faction-disposition");
  if (!container) return;

  const factions = pivotFactionDispositions();
  if (!factions.length) {
    container.innerHTML = `<div class="empty">No faction disposition data.</div>`;
    return;
  }

  const factionNames = factions.map(f => f.faction);
  const isShare = currentFactionDispMode === "share";
  const isMobile = window.innerWidth <= 600;

  // Build one trace per disposition
  const traces = DISPOSITIONS.map(disp => {
    const values = factions.map(f => {
      const count = f.dispositions[disp] || 0;
      return isShare ? (count / f.total * 100) : count;
    });

    // Build text labels for each segment (show only if value >= threshold)
    const textLabels = factions.map(f => {
      const count = f.dispositions[disp] || 0;
      if (count === 0) return "";

      if (isShare) {
        const pct = (count / f.total * 100);
        // Lower threshold on mobile since bars are now taller
        return pct >= (isMobile ? 2 : 3) ? `${pct.toFixed(0)}%` : "";
      } else {
        // Show single-count segments on mobile now
        return count >= (isMobile ? 1 : 2) ? count.toString() : "";
      }
    });

    return {
      type: "bar",
      orientation: "h",
      name: disp,
      x: values,
      y: factionNames,
      text: textLabels,
      textposition: "inside",
      textangle: 0,
      textfont: {
        size: isMobile ? 11 : 11,
        color: "#ffffff",
        family: "Arial, sans-serif",
        weight: "bold"
      },
      insidetextanchor: "middle",
      marker: { color: DISPOSITION_COLORS[disp] || "#888" },
      hovertemplate: isShare
        ? `%{y} — ${disp}: %{x:.1f}%<extra></extra>`
        : `%{y} — ${disp}: %{x}<extra></extra>`,
    };
  });

  const height = Math.max(isMobile ? 500 : 400, factionNames.length * (isMobile ? 26 : 22));

  // Build annotations showing total at end of each bar
  const annotations = factions.map((f, i) => ({
    x: isShare ? 100 : f.total,
    y: f.faction,
    text: `<b>${f.total}</b>`,
    xanchor: "left",
    yanchor: "middle",
    xshift: 5,
    showarrow: false,
    font: { size: isMobile ? 9 : 10, color: "#eaeaea" },
  }));

  Plotly.react("chart-faction-disposition", traces, darkLayout({
    barmode: "stack",
    height: height,
    margin: { t: 40, r: isMobile ? 60 : 80, b: 40, l: isMobile ? 100 : 180 },
    xaxis: {
      title: isShare ? "Share (%)" : "Lists",
      gridcolor: "#2a2a4a",
      zerolinecolor: "#2a2a4a",
      range: isShare ? [0, 100] : undefined,
    },
    yaxis: {
      autorange: "reversed",
      tickfont: { size: isMobile ? 9 : 10 },
    },
    showlegend: true,
    legend: {
      orientation: isMobile ? "h" : "v",
      x: isMobile ? 0 : 1.02,
      y: isMobile ? -0.1 : 1,
      xanchor: isMobile ? "left" : "left",
      yanchor: isMobile ? "top" : "top",
      font: { size: isMobile ? 9 : 10 },
    },
    annotations: annotations,
  }), plotlyConfig());
}

function renderOverviewChart() {
  if (typeof Plotly === "undefined") return;
  const map = overviewByDisposition();
  const rows = DISPOSITIONS.map(d => map.get(d)).filter(Boolean);
  if (!rows.length) {
    document.getElementById("chart-disposition-overview").innerHTML =
      `<div class="empty">No disposition data.</div>`;
    return;
  }
  const isMobile = window.innerWidth <= 600;
  const title = `Force Disposition Win Rate${turnLabel()}`;
  Plotly.react("chart-disposition-overview", [{
    type: "bar",
    orientation: "h",
    y: rows.map(r => r.disposition).reverse(),
    x: rows.map(r => ftWinRate(r)).reverse(),
    marker: { color: rows.map(r => plotlyWrColor(ftWinRate(r))).reverse() },
    text: rows.map(r => {
      const wr = ftWinRate(r);
      return wr != null ? `${wr.toFixed(1)}% (n=${ftGames(r)})` : `—% (n=${ftGames(r)})`;
    }).reverse(),
    textposition: "outside",
    cliponaxis: false,
    hovertemplate: "%{y}: %{x:.1f}%<extra></extra>",
  }], darkLayout({
    title: title,
    margin: { t: 40, r: isMobile ? 50 : 120, b: 30, l: isMobile ? 120 : 200 },
    xaxis: { range: [0, 80], gridcolor: "#2a2a4a", zerolinecolor: "#2a2a4a" },
    yaxis: { tickfont: { size: 11 } },
    shapes: [{
      type: "line", x0: 50, x1: 50,
      y0: -0.5, y1: rows.length - 0.5,
      line: { color: "#555", width: 1, dash: "dot" }
    }],
  }), plotlyConfig());
}

function renderMatchupHeatmap() {
  if (typeof Plotly === "undefined") return;
  const container = document.getElementById("matchup-heatmap");
  const matchups = (allData && allData.matchups) || [];
  if (!matchups.length) {
    container.innerHTML = `<div class="empty">No matchup data.</div>`;
    return;
  }

  const lookup = new Map();
  matchups.forEach(m => {
    lookup.set(`${m.disposition}|${m.opponent}`, m);
  });

  // Truncate labels on mobile for better fit
  const isMobile = window.innerWidth <= 600;
  const labels = isMobile
    ? DISPOSITIONS.map(d => d.split(' ')[0])  // "Purge", "Take", "Priority", "Disruption", "Reconnaissance"
    : DISPOSITIONS;

  // z[row][col] = win rate; null cells are mirrors (diagonal)
  const z = [];
  const text = [];
  for (let i = 0; i < DISPOSITIONS.length; i++) {
    const zRow = [];
    const tRow = [];
    for (let j = 0; j < DISPOSITIONS.length; j++) {
      if (i === j) {
        // Mirror match - grey out
        zRow.push(null);
        tRow.push("");
      } else {
        const m = lookup.get(`${DISPOSITIONS[i]}|${DISPOSITIONS[j]}`);
        if (m && ftWinRate(m) != null) {
          zRow.push(ftWinRate(m));
          const games = ftGames(m) != null ? ` (n=${ftGames(m)})` : "";
          tRow.push(`${ftWinRate(m).toFixed(1)}%${games}`);
        } else {
          zRow.push(null);
          tRow.push("");
        }
      }
    }
    z.push(zRow);
    text.push(tRow);
  }

  Plotly.react("matchup-heatmap", [{
    type: "heatmap",
    x: labels,
    y: labels,
    z: z,
    text: text,
    texttemplate: "%{text}",
    hovertemplate: "%{y} vs %{x}<br>Win rate: %{z:.1f}%<extra></extra>",
    colorscale: [
      [0.0, "#e53935"],
      [0.5, "#ffb300"],
      [1.0, "#4caf50"],
    ],
    zmin: 40,
    zmax: 60,
    showscale: true,
    colorbar: {
      title: { text: "Win %", font: { color: "#eaeaea" } },
      tickfont: { color: "#eaeaea" },
    },
    xgap: 2,
    ygap: 2,
  }], darkLayout({
    margin: { t: 30, r: isMobile ? 20 : 30, b: isMobile ? 60 : 100, l: isMobile ? 80 : 150 },
    xaxis: { tickangle: -30, gridcolor: "#2a2a4a", zerolinecolor: "#2a2a4a" },
    yaxis: { autorange: "reversed", gridcolor: "#2a2a4a" },
  }), plotlyConfig());
}

function renderMatchupTables() {
  const container = document.getElementById("matchup-tables");
  const matchups = (allData && allData.matchups) || [];
  if (!matchups.length) {
    container.innerHTML = `<div class="empty">No matchup data.</div>`;
    return;
  }

  const grouped = new Map();
  DISPOSITIONS.forEach(d => grouped.set(d, []));
  matchups.forEach(m => {
    if (grouped.has(m.disposition)) grouped.get(m.disposition).push(m);
  });

  container.innerHTML = DISPOSITIONS.map(disp => {
    const rows = grouped.get(disp) || [];
    if (!rows.length) {
      return `<details class="matchup-details"><summary>${disp}</summary>
        <div class="empty">No matchups recorded.</div></details>`;
    }
    rows.sort((a, b) => (ftWinRate(b) ?? -1) - (ftWinRate(a) ?? -1));
    const body = rows.map(r => {
      const wrVal = ftWinRate(r);
      const wrCls = wrVal != null ? wrClass(wrVal) : "";
      const wr = wrVal != null ? `<span class="${wrCls}">${wrVal.toFixed(1)}%</span>` : "—";
      return `<tr>
        <td>${r.opponent}</td>
        <td>${ftGames(r).toLocaleString()}</td>
        <td>${wr}</td>
      </tr>`;
    }).join("");
    return `<details class="matchup-details">
      <summary>${disp} <span class="panel-note">(${rows.length} matchups)</span></summary>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Opponent</th><th>Games</th><th>Win %</th></tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </details>`;
  }).join("");
}

function renderTopArmiesDetachments() {
  const tabs = document.getElementById("disposition-tabs");
  tabs.innerHTML = DISPOSITIONS.map(d =>
    `<button class="tab-btn ${d === currentDispositionTab ? "active" : ""}" data-disp="${d}">${d}</button>`
  ).join("");
  tabs.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      currentDispositionTab = btn.dataset.disp;
      renderTopArmiesDetachments();
    });
  });

  document.querySelectorAll("#armies-detachments-toggle .btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.val === currentArmiesDetachmentsMode);
    btn.onclick = () => {
      currentArmiesDetachmentsMode = btn.dataset.val;
      renderTopArmiesDetachments();
    };
  });

  document.querySelectorAll("#top-sort-toggle .btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.val === currentTopSortBy);
    btn.onclick = () => {
      currentTopSortBy = btn.dataset.val;
      renderTopArmiesDetachments();
    };
  });

  const body = document.getElementById("armies-detachments-table");
  if (!allData) {
    body.innerHTML = `<div class="empty">No data.</div>`;
    return;
  }

  const field = currentArmiesDetachmentsMode === "armies" ? "top_armies" : "top_detachments";
  const labelHeader = currentArmiesDetachmentsMode === "armies" ? "Faction" : "Detachment";
  const bucket = (allData[field] || {})[currentDispositionTab] || [];
  if (!bucket.length) {
    body.innerHTML = `<div class="empty">No ${currentArmiesDetachmentsMode} data for ${currentDispositionTab}.</div>`;
    return;
  }

  // Sort by selected field
  const sorted = [...bucket].sort((a, b) => {
    const aVal = a[currentTopSortBy] ?? 0;
    const bVal = b[currentTopSortBy] ?? 0;
    return bVal - aVal;
  });

  const rows = sorted.slice(0, 5).map(r => {
    const wrVal = ftWinRate(r);
    const wrCls = wrVal != null ? wrClass(wrVal) : "";
    const wr = wrVal != null ? `<span class="${wrCls}">${wrVal.toFixed(1)}%</span>` : "—";
    const x0 = r.x0_pct != null ? `${r.x0_pct.toFixed(1)}%` : "—";
    const name = r.faction || r.base_archetype || r.name || "—";
    // Link to faction page if this is an army
    let nameCell;
    if (currentArmiesDetachmentsMode === "armies" && r.faction) {
      const factionSlug = r.faction.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      const factionUrl = `https://r0ot2u.github.io/FactionCards/faction.html?faction=${encodeURIComponent(factionSlug)}`;
      nameCell = `<a href="${factionUrl}" style="color:var(--text);">${name}</a>`;
    } else {
      nameCell = name;
    }
    return `<tr>
      <td>${nameCell}</td>
      <td>${(r.lists ?? 0).toLocaleString()}</td>
      <td>${ftGames(r).toLocaleString()}</td>
      <td>${wr}</td>
      <td>${x0}</td>
    </tr>`;
  }).join("");

  body.innerHTML = `<div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>${labelHeader}</th>
          <th>Lists</th>
          <th>Games</th>
          <th>Win %</th>
          <th title="Percentage of lists going undefeated">X-0 %</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

function render() {
  renderFactionDispositionChart();
  renderOverviewChart();
  renderMatchupHeatmap();
  renderMatchupTables();
  renderTopArmiesDetachments();
}

function syncHeaderMeta() {
  const wl = document.getElementById("window-label");
  if (wl && manifest.window_days) {
    wl.textContent = `${windowLabel(manifest.window_days)} · as of ${manifest.as_of}`;
  }
  const bi = document.getElementById("build-info");
  if (bi && manifest.total_tournaments != null) {
    bi.textContent = `${manifest.total_tournaments.toLocaleString()} tournaments · ${manifest.total_lists.toLocaleString()} players · ${manifest.total_games.toLocaleString()} games`;
  }
  const cardsLink = document.getElementById("cards-link");
  if (cardsLink && manifest.cards_url) cardsLink.href = manifest.cards_url;
}

function syncFilterButtons() {
  document.querySelectorAll("#event-type-btns .btn").forEach(b => {
    b.classList.toggle("active", b.dataset.val === currentEventType);
  });
  document.querySelectorAll("#window-btns .btn").forEach(b => {
    b.classList.toggle("active", b.dataset.val === currentWindow);
  });
  document.querySelectorAll("#first-turn-btns .btn").forEach(b => {
    b.classList.toggle("active", b.dataset.val === turnFilter);
  });
  document.querySelectorAll("#dataslate-btns .btn").forEach(b => {
    b.classList.toggle("active", b.dataset.val === currentDataslateEra);
  });
}

function wireFilterButtons() {
  // Wire faction disposition mode toggle
  document.querySelectorAll("#faction-disp-mode-toggle .btn").forEach(btn => {
    btn.addEventListener("click", () => {
      currentFactionDispMode = btn.dataset.val;
      document.querySelectorAll("#faction-disp-mode-toggle .btn").forEach(b => {
        b.classList.toggle("active", b.dataset.val === currentFactionDispMode);
      });
      renderFactionDispositionChart();
    });
  });

  document.querySelectorAll("#window-btns .btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const newWindow = btn.dataset.val;
      if (newWindow === currentWindow) return;
      currentWindow = newWindow;
      syncFilterButtons();
      const url = new URL(window.location);
      url.searchParams.set("window", newWindow);
      history.replaceState(null, "", url);
      await loadData(currentEventType, currentWindow);
      syncHeaderMeta();
      render();
      renderFooter(manifest);
    });
  });

  document.querySelectorAll("#event-type-btns .btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const newType = btn.dataset.val;
      if (newType === currentEventType) return;
      currentEventType = newType;
      syncFilterButtons();
      const url = new URL(window.location);
      url.searchParams.set("event_type", newType);
      history.replaceState(null, "", url);
      await loadData(currentEventType, currentWindow);
      syncHeaderMeta();
      render();
      renderFooter(manifest);
    });
  });

  document.querySelectorAll("#first-turn-btns .btn").forEach(btn => {
    btn.addEventListener("click", () => {
      setTurnFilter(btn.dataset.val);
      document.querySelectorAll("#first-turn-btns .btn").forEach(b => {
        b.classList.toggle("active", b.dataset.val === turnFilter);
      });
      render();
    });
  });

  renderEraButtons(document.getElementById("dataslate-btns"), currentDataslateEra);
  // Dataslate era toggle — re-fetches the era-scoped bundle (no client-side filter,
  // since disposition stats are pre-aggregated per era server-side).
  document.querySelectorAll("#dataslate-btns .btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const newEra = btn.dataset.val;
      if (newEra === currentDataslateEra) return;
      currentDataslateEra = newEra;
      syncFilterButtons();
      const url = new URL(window.location);
      if (newEra === "all") {
        url.searchParams.delete("dataslate_era");
      } else {
        url.searchParams.set("dataslate_era", newEra);
      }
      history.replaceState(null, "", url);
      await loadData(currentEventType, currentWindow);
      syncHeaderMeta();
      render();
      renderFooter(manifest);
    });
  });
}

async function init() {
  syncFilterButtons();
  await loadData(currentEventType, currentWindow);
  syncHeaderMeta();
  render();
  renderFooter(manifest);
  wireFilterButtons();
}

document.addEventListener("DOMContentLoaded", init);
