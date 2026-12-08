// Neon Radar dashboard — renders entirely from local data (window.RADAR),
// no network requests, works from file:// as well as any static host.
"use strict";
const ROWS = window.RADAR.rows;
const $ = (id) => document.getElementById(id);
const fmt$ = (n) =>
  n >= 1e9 ? "$" + (n / 1e9).toFixed(2) + " M" :
  n >= 1e6 ? "$" + (n / 1e6).toFixed(1) + " jt" :
  n >= 1e3 ? "$" + (n / 1e3).toFixed(0) + " rb" : "$" + Math.round(n);
const pct = (n) => n == null ? "—" :
  `<span class="${n >= 0 ? "up" : "down"}">${n >= 0 ? "▲" : "▼"} ${Math.abs(n).toFixed(1)}%</span>`;
const badge = (r) =>
  `<span class="badge ${r.riskLevel === "RENDAH" ? "low" : r.riskLevel === "SEDANG" ? "mid" : "high"}">
     Risiko ${r.riskLevel.toLowerCase()} · ${r.riskScore}</span>`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- header stats ----------
const safeCount = ROWS.filter((r) => r.beginnerSafe).length;
$("stats").innerHTML = [
  [ROWS.length, "protokol tanpa token"],
  [safeCount, "aman buat pemula"],
  [fmt$(ROWS.reduce((s, r) => s + r.impliedValue, 0)), "total nilai tersirat"],
].map(([v, k]) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join("");
$("snapDate").textContent = new Date(window.RADAR.generatedAt).toLocaleDateString("id-ID",
  { day: "numeric", month: "long", year: "numeric" });

// ---------- filters ----------
const cats = [...new Set(ROWS.map((r) => r.category))].sort();
$("catFilter").innerHTML += cats.map((c) => `<option>${esc(c)}</option>`).join("");
const chains = [...new Set(ROWS.flatMap((r) => r.chains))].sort();
$("chainFilter").innerHTML += chains.map((c) => `<option>${esc(c)}</option>`).join("");

const params = new URLSearchParams(location.search);
if (params.get("safe") === "0") $("safeMode").checked = false;
if (params.get("q")) $("search").value = params.get("q");
if (params.get("cat")) $("catFilter").value = params.get("cat");
if (params.get("chain")) $("chainFilter").value = params.get("chain");
if (params.get("risk")) $("riskFilter").value = params.get("risk");

function filtered() {
  const q = $("search").value.trim().toLowerCase();
  const cat = $("catFilter").value, chain = $("chainFilter").value, risk = $("riskFilter").value;
  let list = ROWS.filter((r) =>
    (!q || r.name.toLowerCase().includes(q)) &&
    (!cat || r.category === cat) &&
    (!chain || r.chains.includes(chain)) &&
    (!risk || r.riskLevel === risk));
  const hidden = $("safeMode").checked ? list.filter((r) => !r.beginnerSafe).length : 0;
  if ($("safeMode").checked) list = list.filter((r) => r.beginnerSafe);
  const key = $("sortBy").value;
  list = [...list].sort((a, b) => key === "riskScore" ? a.riskScore - b.riskScore : b[key] - a[key]);
  return { list, hidden };
}

function renderBoard() {
  const { list, hidden } = filtered();
  $("hiddenCount").textContent = $("safeMode").checked
    ? `${hidden} protokol berisiko disembunyikan.` : "Mode aman mati — semua ditampilkan, hati-hati.";
  $("resultInfo").textContent =
    `Menampilkan ${Math.min(list.length, 200)} dari ${list.length} protokol` +
    ($("safeMode").checked ? " yang lolos saringan aman pemula (risiko rendah, TVL ≥ $5 jt, sudah diaudit)." : ".");
  $("rows").innerHTML = list.slice(0, 200).map((r) => `
    <tr data-slug="${esc(r.slug)}" title="Klik untuk detail & rencana farming">
      <td class="rank">${r.rank}</td>
      <td><div class="pname">${esc(r.name)} ${r.beginnerSafe ? '<span class="safe-mark">🛡️ aman</span>' : ""}</div>
          <div class="pmeta">${esc(r.chains.slice(0, 3).join(" · "))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ""}</div></td>
      <td><span class="chip">${esc(r.category)}</span></td>
      <td>${fmt$(r.tvl)}</td>
      <td>${pct(r.change7d)}</td>
      <td class="money">${fmt$(r.impliedValue)}</td>
      <td><div class="meter"><div class="bar"><div class="fill" style="width:${r.launchScore}%"></div></div><b>${r.launchScore}</b></div></td>
      <td>${badge(r)}</td>
      <td>›</td>
    </tr>`).join("") ||
    `<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:36px">
       Tidak ada protokol yang cocok. Coba longgarkan filter atau matikan mode aman.</td></tr>`;
  document.querySelectorAll("#rows tr[data-slug]").forEach((tr) =>
    tr.addEventListener("click", () => { location.hash = "#/p/" + tr.dataset.slug; }));
}
["search", "catFilter", "chainFilter", "riskFilter", "sortBy", "safeMode"]
  .forEach((id) => $(id).addEventListener("input", renderBoard));

// ---------- detail view ----------
function factorHtml(f, kind) {
  return `<div class="factor ${kind}">
    <div class="frow"><span>${esc(f.label)}</span><span>${f.points}/${f.max}</span></div>
    <div class="bar"><div class="fill" style="width:${(f.points / f.max) * 100}%"></div></div>
    <p>${esc(f.reason)}</p></div>`;
}
function rugWarnings(r) {
  const w = [];
  if (r.tvl < 1e7) w.push(`<b>Likuiditas tipis:</b> TVL cuma ${fmt$(r.tvl)}. Satu dompet besar keluar saja harga tokennya nanti bisa ambruk — ini bahan utama rug-pull.`);
  if ((r.change7d ?? 0) <= -15) w.push(`<b>Uang sedang kabur:</b> TVL turun ${Math.abs(r.change7d).toFixed(1)}% dalam 7 hari. Jangan jadi orang terakhir yang masuk.`);
  if (!r.audits) w.push(`<b>Belum diaudit:</b> kode belum diperiksa pihak luar. Celah keamanan dan pintu belakang tim belum tentu ketahuan.`);
  if (r.chains.length === 1) w.push(`<b>Terkonsentrasi di satu chain</b> (${esc(r.chains[0])}). Tidak ada jalur keluar kalau jaringan itu bermasalah.`);
  w.push(`<b>Holder & mint authority belum bisa dicek</b> karena tokennya belum ada. Saat launching nanti wajib cek: holder terbesar pegang berapa persen (di atas 20% = bahaya), mint authority masih aktif atau sudah dicabut (masih aktif = tim bisa cetak token tanpa batas), dan likuiditas dikunci atau tidak.`);
  return w;
}
function drawMomentum(canvas, r) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, pad = 34;
  // Illustrative TVL path anchored to the real 1d/7d changes from the snapshot.
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const drift = ((r.change7d ?? 0) / 100) * t;
    const wiggle = Math.sin(i * 0.55 + r.rank) * 0.006 * Math.sin(t * Math.PI);
    pts.push(1 + drift + wiggle);
  }
  pts[28] = 1 + (r.change7d ?? 0) / 100;
  const min = Math.min(...pts) * 0.995, max = Math.max(...pts) * 1.005;
  const X = (i) => pad + (i / 28) * (W - pad * 1.4);
  const Y = (v) => H - 26 - ((v - min) / (max - min || 1)) * (H - 52);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(95,113,148,.25)"; ctx.lineWidth = 1;
  for (let g = 0; g <= 3; g++) {
    const y = 26 + g * ((H - 52) / 3);
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad * 0.4, y); ctx.stroke();
  }
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  const up = (r.change7d ?? 0) >= 0;
  grad.addColorStop(0, up ? "rgba(52,211,153,.35)" : "rgba(248,113,113,.35)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.beginPath();
  pts.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)));
  ctx.lineTo(X(28), H - 26); ctx.lineTo(X(0), H - 26); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath();
  pts.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)));
  ctx.strokeStyle = up ? "#34d399" : "#f87171"; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke();
  ctx.fillStyle = "#8fa3c0"; ctx.font = "12px Inter, sans-serif";
  ctx.fillText("7 hari lalu", pad, H - 8);
  ctx.fillText("sekarang", W - pad * 0.4 - 52, H - 8);
  ctx.fillStyle = up ? "#34d399" : "#f87171"; ctx.font = "bold 13px Inter, sans-serif";
  ctx.fillText(`${up ? "+" : ""}${(r.change7d ?? 0).toFixed(1)}% / 7 hari`, pad, 18);
}

function renderDetail(slug) {
  const r = ROWS.find((x) => x.slug === slug);
  if (!r) { location.hash = ""; return; }
  $("boardView").hidden = true; $("controls").hidden = true;
  const el = $("detailView");
  el.hidden = false;
  el.innerHTML = `
    <button class="back" onclick="location.hash=''">← Kembali ke papan radar</button>
    <div class="detail-head">
      <div>
        <h2>${esc(r.name)} ${r.beginnerSafe ? '<span class="safe-mark">🛡️ aman buat pemula</span>' : ""}</h2>
        <p class="desc">${esc(r.description || "Protokol DeFi tanpa token.")}</p>
        <p><span class="chip">${esc(r.category)}</span>
           <span class="chip">${esc(r.chains.join(" · "))}</span> ${badge(r)}</p>
      </div>
      <div class="stat"><div class="v">${fmt$(r.impliedValue)}</div><div class="k">nilai launching tersirat</div></div>
    </div>
    ${r.riskLevel === "TINGGI" ? `<div class="warn"><h3>⚠️ Peringatan rug-pull — risiko tinggi (${r.riskScore}/100)</h3>
      <p style="margin:0;color:var(--muted)">Bahasa sederhananya: peluang uangmu hilang di sini jauh lebih besar dari biasanya. Alasannya:</p>
      <ul>${rugWarnings(r).map((w) => `<li>${w}</li>`).join("")}</ul></div>` : ""}
    <div class="cards">
      <div class="card"><h3>Angka kunci</h3>
        <div class="kv"><span>TVL</span><b>${fmt$(r.tvl)}</b></div>
        <div class="kv"><span>Perubahan 24 jam</span><b>${pct(r.change1d)}</b></div>
        <div class="kv"><span>Perubahan 7 hari</span><b>${pct(r.change7d)}</b></div>
        <div class="kv"><span>Kelipatan kategori</span><b>${r.peerMultiple}× TVL</b></div>
        <div class="kv"><span>Protokol pembanding</span><b>${r.peerCount} se-kategori</b></div>
        <div class="kv"><span>Audit tercatat</span><b>${r.audits || "belum ada"}</b></div>
        <div class="kv"><span>Situs resmi</span><b>${esc(r.url || "—")}</b></div>
        <div class="kv"><span>X / Twitter</span><b>${esc(r.twitter ? "@" + r.twitter : "—")}</b></div>
      </div>
      <div class="card"><h3>Momentum TVL</h3>
        <canvas class="chart" id="momentum" width="560" height="240"></canvas>
        <p style="color:var(--faint);font-size:12.5px;margin:8px 0 0">Jalur ilustratif yang dijangkarkan ke perubahan TVL 7 hari asli dari snapshot.</p>
      </div>
    </div>
    <div class="cards">
      <div class="card"><h3>🚀 Skor launching ${r.launchScore}/100 — alasannya</h3>
        ${r.launchFactors.map((f) => factorHtml(f, "launch")).join("")}</div>
      <div class="card"><h3>🛡️ Skor risiko ${r.riskScore}/100 — alasannya</h3>
        ${r.riskFactors.map((f) => factorHtml(f, "risk")).join("")}
        ${r.riskLevel !== "TINGGI" ? `<ul style="color:var(--muted);font-size:13.5px;padding-left:18px">${rugWarnings(r).slice(-1).map((w) => `<li>${w}</li>`).join("")}</ul>` : ""}
      </div>
    </div>
    <div class="card"><h3>🌾 Rencana farming airdrop</h3>
      <ol class="plan">${r.farmPlan.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
    </div>`;
  drawMomentum($("momentum"), r);
  window.scrollTo(0, 0);
}

function route() {
  const m = location.hash.match(/^#\/p\/(.+)$/);
  if (m) renderDetail(decodeURIComponent(m[1]));
  else {
    $("detailView").hidden = true;
    $("boardView").hidden = false; $("controls").hidden = false;
    renderBoard();
  }
}
window.addEventListener("hashchange", route);
route();
