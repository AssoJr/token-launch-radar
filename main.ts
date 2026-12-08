// Neon Radar — token launch radar for protocols that have no token yet.
// Reads a local DefiLlama snapshot (data/snapshot.json), filters out protocols
// that already trade a token and wrapped/staked products of traded assets,
// values the rest against tokenized peers in the same category, scores launch
// potential AND risk with a transparent per-factor breakdown, then writes
// board.json, dossier.json and dashboard/data.js. No network, no API keys.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

type Protocol = {
  name: string; slug: string; symbol: string | null; category: string;
  chains: string[]; tvl: number; mcap: number | null;
  change1d: number | null; change7d: number | null;
  audits: string | null; listedAt: number | null;
  url: string | null; twitter: string | null; description: string;
};
type Factor = { label: string; points: number; max: number; reason: string };

const snapshot = JSON.parse(readFileSync(join(root, "data", "snapshot.json"), "utf8")) as {
  source: string; fetchedAt: string; protocols: Protocol[];
};
const all = snapshot.protocols;
const hasToken = (p: Protocol): boolean => !!p.symbol && p.symbol !== "-";

// Wrapped / staked products of an asset that already trades are not launches.
const WRAPPED = /\b(wrapped|staked|liquid stak\w*|restaked)\b/i;
const WRAPPED_NAMES = new Set([
  "WBTC", "USDT0", "Binance Bitcoin", "Coinbase Wrapped BTC", "cbBTC",
  "Wrapped Ether", "Wrapped SOL", "Bridged USDC", "Bridged USDT",
]);
const isWrappedOrStaked = (p: Protocol): boolean =>
  WRAPPED.test(p.name) || WRAPPED_NAMES.has(p.name) ||
  (p.category === "Liquid Staking" && /eth|sol|btc|avax|matic|dot/i.test(p.name));

// Products of a parent that already trades a token, and chains' own canonical
// bridges (their "token" would be the chain's), are not launch candidates.
const PARENT_HAS_TOKEN = new Set([
  "Coinbase Bridge", "Base Bridge", "CCIP", "Kraken Bitcoin", "Aster Bridge",
  "Binance Bridge", "OKX Bridge", "Arbitrum Bridge", "Optimism Bridge",
]);
const isExcluded = (p: Protocol): boolean =>
  isWrappedOrStaked(p) || PARENT_HAS_TOKEN.has(p.name) || p.category === "Canonical Bridge";

// --- Peer valuation: median mcap/TVL of tokenized protocols per category ---
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}
const peerRatios = new Map<string, number[]>();
for (const p of all) {
  if (hasToken(p) && p.mcap && p.tvl > 1e6) {
    const r = Math.min(p.mcap / p.tvl, 20); // cap outliers
    peerRatios.set(p.category, [...(peerRatios.get(p.category) ?? []), r]);
  }
}
const globalRatio = median([...peerRatios.values()].flat()) || 0.5;
const categoryRatio = (cat: string): { ratio: number; peers: number } => {
  const xs = peerRatios.get(cat) ?? [];
  return xs.length >= 3
    ? { ratio: median(xs), peers: xs.length }
    : { ratio: globalRatio, peers: xs.length };
};

// Categories whose users historically receive airdrops / points.
const FARMABLE: Record<string, number> = {
  "Dexs": 10, "Derivatives": 10, "Lending": 9, "Prediction Market": 10,
  "Bridge": 7, "Yield": 8, "Launchpad": 9, "DEX Aggregator": 8,
  "Liquid Staking": 7, "CDP": 8, "RWA": 6, "CEX": 4, "Interface": 6,
};
const CATEGORY_RISK: Record<string, number> = {
  "CEX": 6, "Bridge": 7, "Canonical Bridge": 7, "Launchpad": 8,
  "Derivatives": 6, "Prediction Market": 6, "RWA": 7, "SoFi": 8,
};

function launchFactors(p: Protocol): Factor[] {
  const ageDays = p.listedAt ? (Date.now() / 1000 - p.listedAt) / 86400 : 0;
  const tvlPts = Math.max(0, Math.min(30, (Math.log10(Math.max(p.tvl, 1)) - 5) * 10));
  const growth = p.change7d ?? 0;
  return [
    { label: "Ukuran TVL", points: Math.round(tvlPts), max: 30,
      reason: `TVL $${(p.tvl / 1e6).toFixed(1)} jt — makin besar, makin besar nilai token kalau launching.` },
    { label: "Momentum 7 hari", points: Math.round(Math.max(0, Math.min(15, 7.5 + growth / 2))), max: 15,
      reason: `TVL berubah ${growth >= 0 ? "+" : ""}${growth.toFixed(1)}% dalam 7 hari.` },
    { label: "Jangkauan chain", points: Math.min(15, p.chains.length * 2), max: 15,
      reason: `Aktif di ${p.chains.length} chain (${p.chains.slice(0, 4).join(", ")}${p.chains.length > 4 ? ", …" : ""}).` },
    { label: "Kategori rajin airdrop", points: FARMABLE[p.category] ?? 5, max: 10,
      reason: `Kategori ${p.category} ${ (FARMABLE[p.category] ?? 5) >= 8 ? "sering bagi-bagi token ke pengguna awal" : "jarang bagi token, tapi tetap mungkin"}.` },
    { label: "Umur protokol", points: ageDays > 730 ? 10 : ageDays > 365 ? 8 : ageDays > 180 ? 6 : ageDays > 90 ? 4 : 2, max: 10,
      reason: ageDays ? `Terdaftar di DefiLlama sejak ${Math.round(ageDays)} hari lalu — cukup lama tanpa token biasanya berarti token sedang disiapkan.` : "Tanggal terdaftar tidak diketahui." },
    { label: "Sudah diaudit", points: Number(p.audits) > 0 ? 10 : 3, max: 10,
      reason: Number(p.audits) > 0 ? `Punya ${p.audits} audit tercatat.` : "Belum ada audit tercatat di DefiLlama." },
    { label: "Kehadiran publik", points: (p.twitter ? 5 : 0) + (p.url ? 5 : 0), max: 10,
      reason: `${p.twitter ? "Punya akun X" : "Tidak ada akun X tercatat"}, ${p.url ? "punya situs resmi" : "tidak ada situs tercatat"}.` },
  ];
}

// Transparent risk score: every point is explained in plain language.
// 0 = safest, 100 = most dangerous. Factors are proxies from public data;
// holder concentration and mint authority can only be checked once a token
// exists, so the farm plan tells the reader exactly what to verify at launch.
function riskFactors(p: Protocol): Factor[] {
  const ageDays = p.listedAt ? (Date.now() / 1000 - p.listedAt) / 86400 : 0;
  const drop = p.change7d ?? 0;
  return [
    { label: "Likuiditas / TVL tipis", max: 25,
      points: p.tvl >= 1e8 ? 2 : p.tvl >= 1e7 ? 8 : p.tvl >= 1e6 ? 16 : 23,
      reason: p.tvl >= 1e7
        ? `TVL $${(p.tvl / 1e6).toFixed(1)} jt, cukup tebal — harga susah digoyang satu orang.`
        : `TVL cuma $${(p.tvl / 1e6).toFixed(2)} jt. Likuiditas tipis = gampang rug-pull, harga bisa anjlok karena satu dompet besar keluar.` },
    { label: "TVL sedang kabur", max: 20,
      points: drop <= -30 ? 20 : drop <= -15 ? 14 : drop <= -5 ? 8 : drop < 0 ? 4 : 0,
      reason: drop <= -15
        ? `TVL turun ${drop.toFixed(1)}% dalam 7 hari — banyak pengguna cabut, tanda bahaya.`
        : `TVL 7 hari ${drop >= 0 ? "naik" : "turun"} ${Math.abs(drop).toFixed(1)}%, tidak ada tanda kabur massal.` },
    { label: "Belum diaudit", max: 20,
      points: Number(p.audits) > 0 ? 2 : 16,
      reason: Number(p.audits) > 0
        ? `Sudah ${p.audits}× diaudit, kode pernah diperiksa pihak luar.`
        : "Belum ada audit tercatat. Kode belum diperiksa = celah bisa dipakai orang dalam atau hacker." },
    { label: "Protokol masih baru", max: 15,
      points: ageDays > 730 ? 2 : ageDays > 365 ? 6 : ageDays > 180 ? 10 : 14,
      reason: ageDays > 365
        ? `Sudah jalan ${Math.round(ageDays / 30)} bulan, bukan proyek kemarin sore.`
        : `Baru ${Math.max(1, Math.round(ageDays / 30))} bulan terdaftar. Proyek baru paling sering hilang bawa uang pengguna.` },
    { label: "Terkonsentrasi di satu chain", max: 10,
      points: p.chains.length >= 5 ? 1 : p.chains.length >= 3 ? 4 : p.chains.length === 2 ? 7 : 10,
      reason: p.chains.length >= 3
        ? `Tersebar di ${p.chains.length} chain, tidak tergantung satu jaringan.`
        : `Cuma di ${p.chains.length} chain. Kalau chain itu bermasalah atau timnya kabur, tidak ada jalan keluar lain.` },
    { label: "Risiko kategori", max: 10,
      points: CATEGORY_RISK[p.category] ?? 4,
      reason: (CATEGORY_RISK[p.category] ?? 4) >= 7
        ? `Kategori ${p.category} termasuk yang paling sering kena hack/rug secara historis.`
        : `Kategori ${p.category} risikonya standar untuk DeFi.` },
  ];
}

function farmPlan(p: Protocol): string[] {
  const base = [
    `Buka situs resmi ${p.name}${p.url ? ` (${p.url})` : ""} dari link di DefiLlama saja — jangan klik link dari DM/komentar, itu modus phising paling umum.`,
    "Pakai dompet baru khusus farming, jangan dompet utama. Isi seperlunya saja.",
  ];
  const byCat: Record<string, string[]> = {
    "Dexs": ["Swap kecil bolak-balik seminggu sekali (volume konsisten lebih dinilai daripada sekali besar).", "Sediakan likuiditas di pool utama kalau ada, catat tanggal masuknya."],
    "Lending": ["Deposit aset utama, pinjam sedikit, lalu bayar — tunjukkan aktivitas dua arah.", "Jaga health factor di atas 1,5 supaya tidak kena likuidasi."],
    "Derivatives": ["Buka posisi kecil dengan leverage rendah, jangan all-in demi poin.", "Tutup posisi berkala supaya tercatat sebagai trader aktif."],
    "Bridge": ["Bridge nominal kecil antar chain yang didukung, ulangi tiap beberapa minggu.", "Simpan bukti transaksi (hash) untuk klaim nanti."],
    "Prediction Market": ["Pasang prediksi kecil di pasar yang ramai, jangan kejar odds besar.", "Aktif tiap minggu lebih baik daripada sekali taruhan besar."],
    "CEX": ["Daftar dan verifikasi akun, lalu trading spot kecil secara rutin.", "Jangan simpan saldo besar di exchange — bukan kunci kamu, bukan koin kamu."],
  };
  const steps = byCat[p.category] ?? [
    `Pakai fitur utama ${p.name} secara rutin dengan nominal kecil.`,
    "Ikuti pengumuman resmi soal poin/testnet di akun X resminya.",
  ];
  return [
    ...base, ...steps,
    "Saat token launching, CEK DULU sebelum beli: (1) likuiditas dikunci atau tidak, (2) mint authority masih aktif atau sudah dicabut, (3) holder terbesar pegang berapa persen — kalau satu dompet pegang >20%, itu tanda rug-pull.",
    "Klaim airdrop hanya dari situs resmi yang diumumkan akun X resmi. Tidak ada klaim yang minta seed phrase — yang minta itu penipu.",
  ];
}

const candidates = all
  .filter((p) => !hasToken(p) && !isExcluded(p) && p.tvl >= 250_000)
  .map((p) => {
    const { ratio, peers } = categoryRatio(p.category);
    const impliedValue = Math.round(p.tvl * ratio);
    const lf = launchFactors(p);
    const rf = riskFactors(p);
    const launchScore = lf.reduce((s, f) => s + f.points, 0);
    const riskScore = rf.reduce((s, f) => s + f.points, 0);
    const riskLevel = riskScore >= 55 ? "TINGGI" : riskScore >= 35 ? "SEDANG" : "RENDAH";
    return {
      name: p.name, slug: p.slug, category: p.category, chains: p.chains,
      tvl: Math.round(p.tvl), change1d: p.change1d, change7d: p.change7d,
      audits: Number(p.audits) || 0, listedAt: p.listedAt,
      url: p.url, twitter: p.twitter, description: p.description,
      impliedValue, peerMultiple: Number(ratio.toFixed(3)), peerCount: peers,
      launchScore, launchFactors: lf,
      riskScore, riskLevel, riskFactors: rf,
      beginnerSafe: riskScore < 35 && p.tvl >= 5e6 && Number(p.audits) > 0,
      farmPlan: farmPlan(p),
    };
  })
  .sort((a, b) => b.impliedValue - a.impliedValue)
  .map((row, i) => ({ rank: i + 1, ...row }));

const board = {
  title: "Token Launch Radar — protokol tanpa token, diurutkan dari nilai launching tersirat",
  generatedAt: new Date().toISOString(),
  source: snapshot.source, snapshotFetchedAt: snapshot.fetchedAt,
  methodology:
    "Watchlist = protokol DefiLlama tanpa token (symbol kosong/'-'), bukan produk wrapped/staked dari aset yang sudah diperdagangkan, TVL >= $250rb. " +
    "Nilai tersirat = TVL × median rasio mcap/TVL protokol se-kategori yang sudah punya token (dibatasi maks 20×). " +
    "Skor launching dan skor risiko dihitung dari faktor-faktor yang ditampilkan satu per satu di tiap baris — tidak ada angka misterius.",
  count: candidates.length,
  rows: candidates,
};

mkdirSync(join(root, "dashboard"), { recursive: true });
writeFileSync(join(root, "board.json"), JSON.stringify(board, null, 2));
writeFileSync(join(root, "dossier.json"), JSON.stringify({
  generatedAt: board.generatedAt, source: snapshot.source,
  watchlist: candidates.length,
  beginnerSafe: candidates.filter((c) => c.beginnerSafe).length,
  byRisk: {
    RENDAH: candidates.filter((c) => c.riskLevel === "RENDAH").length,
    SEDANG: candidates.filter((c) => c.riskLevel === "SEDANG").length,
    TINGGI: candidates.filter((c) => c.riskLevel === "TINGGI").length,
  },
  top10: candidates.slice(0, 10).map((c) => ({ rank: c.rank, name: c.name, impliedValue: c.impliedValue, riskScore: c.riskScore })),
  note: "dossier.json ringkasan lokal; ganti dengan keluaran vendor/makefun-board.ts dari kit resmi sebelum submit bila kit menyediakannya.",
}, null, 2));
writeFileSync(join(root, "dashboard", "data.js"),
  "// Generated by main.ts — do not edit by hand.\nwindow.RADAR = " +
  JSON.stringify({ generatedAt: board.generatedAt, source: snapshot.source, rows: candidates }) + ";\n");

console.log(`board.json: ${candidates.length} rows, top = ${candidates[0]?.name} ($${candidates[0]?.impliedValue.toLocaleString()})`);
console.log(`beginner-safe: ${candidates.filter((c) => c.beginnerSafe).length}, high-risk: ${candidates.filter((c) => c.riskLevel === "TINGGI").length}`);
