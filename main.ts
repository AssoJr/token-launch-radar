// Neon Radar — token launch radar for protocols that record no token yet.
//
// Reads the sealed DefiLlama snapshot (default /input/snapshot.json, or
// --input <path>), ranks pre-token protocols by an implied launch value
// derived from the snapshot's own figures, and writes to the output
// directory (default /output, or $MAKEFUN_OUTPUT_DIR):
//   board.json       ranked rows with farm steps (the graded board)
//   dashboard/       offline page (index.html + app.css + app.js + z-data.js)
//   screenshots/     copied through for the dossier
//   dossier.json     buildDossier() from vendor/makefun-board.ts
//
// The value model, in one paragraph: a protocol that records no token is
// worth, if it launches, roughly its TVL times what the market already pays
// per dollar of TVL for tokenized peers in the same category (median
// mcap/TVL, capped so one outlier cannot set the price), adjusted a little
// for seven-day TVL momentum and for how long it has run with no token.
// Every factor is printed on the row, so no number on the board is magic.
// Risk is scored the same way: transparent points, plain-language reasons,
// and a beginner-safe mode that hides anything that does not clear the bar.
// No network, no keys, deterministic: the same snapshot writes the same
// bytes on both runs (ages are measured against the snapshot's as_of date,
// never against the wall clock).
import {
  cpSync, existsSync, mkdirSync, readFileSync, writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-board.ts";

const root = dirname(fileURLToPath(import.meta.url));

// --- Where the snapshot comes from and where output goes -------------------
// The grader mounts /input/snapshot.json and a writable /output. Locally we
// accept --input <path> and $MAKEFUN_OUTPUT_DIR so the same program can be
// run and checked before it is entered.
function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}
const inputPath =
  argValue("--input") ??
  (existsSync("/input/snapshot.json")
    ? "/input/snapshot.json"
    : join(root, "input", "snapshot.json"));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// --- Snapshot shape (exactly the ten fields the kit seals) -----------------
type Protocol = {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
};
type Snapshot = {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
};
type Factor = { label: string; points: number; max: number; reason: string };

const snapshot = JSON.parse(readFileSync(inputPath, "utf8")) as Snapshot;
const all = snapshot.protocols;
const watchlist = new Set<string>(
  (snapshot as unknown as { watchlist: string[] }).watchlist,
);
const asOfMs = Date.parse(snapshot.as_of + "T00:00:00Z");

// A protocol "records no token" when DefiLlama carries neither a gecko id
// nor a symbol for it. That is a statement about the record, not proof that
// no token exists anywhere; the dashboard says so in plain words.
const recordsNoToken = (p: Protocol): boolean => !p.gecko_id && !p.symbol;
const alreadyTrades = (p: Protocol): boolean => !recordsNoToken(p);

function ageDays(p: Protocol): number | null {
  if (!p.listed_at) return null;
  const listed = Date.parse(p.listed_at + "T00:00:00Z");
  if (Number.isNaN(listed)) return null;
  return Math.max(0, Math.round((asOfMs - listed) / 86_400_000));
}

// --- Who is a launch candidate ---------------------------------------------
// Wrapped, staked and bridged products of a token that already trades are
// not launches, and neither are canonical bridges (their "token" would be
// the chain's own) or exchange products. The watchlist is the floor, never
// the ceiling: every watchlist slug is on the board whatever these filters
// say, and below-floor pre-token protocols join it, because finding them
// early is the whole point of a radar.
const EXCLUDED_CATEGORIES = new Set([
  "Bridge", "Canonical Bridge", "Liquid Staking", "Liquid Restaking",
  "Restaked BTC", "CEX",
]);
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const VERSION_SUFFIX = /\s(v\d+|\d+\.\d+)$/i;
const EXCHANGE_PREFIX =
  /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;

function isWrappedOrStakedProduct(p: Protocol): boolean {
  return WRAPPED_WORD.test(p.name) || VERSION_SUFFIX.test(p.name);
}
function isCandidate(p: Protocol): boolean {
  if (watchlist.has(p.slug)) return true; // the floor is always covered
  if (!recordsNoToken(p)) return false;
  if (p.category && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (isWrappedOrStakedProduct(p)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return p.tvl_usd >= 5_000_000;
}

// --- Peer valuation: what the market pays per TVL dollar -------------------
// Tokenized peers in the same category set the multiple: median mcap/TVL,
// each peer capped at 5x so a single moonshot cannot price the whole board,
// and the median itself floored/capped to a sane band. Categories with too
// few peers fall back to the global median, and the row says which happened.
function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
const clamp = (x: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, x));

const peerRatios = new Map<string, number[]>();
for (const p of all) {
  if (alreadyTrades(p) && p.mcap_usd && p.tvl_usd >= 5_000_000) {
    const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.01, 5);
    const key = p.category ?? "Uncategorised";
    peerRatios.set(key, [...(peerRatios.get(key) ?? []), ratio]);
  }
}
const globalMultiple = clamp(
  median([...peerRatios.values()].flat()) || 0.5, 0.05, 3,
);
function peerMultiple(category: string | null): {
  multiple: number; peers: number; basis: string;
} {
  const xs = peerRatios.get(category ?? "Uncategorised") ?? [];
  if (xs.length >= 3) {
    return {
      multiple: clamp(median(xs), 0.05, 3),
      peers: xs.length,
      basis: `median mcap/TVL of ${xs.length} tokenized ${category} peers`,
    };
  }
  return {
    multiple: globalMultiple,
    peers: xs.length,
    basis: `global median mcap/TVL (${xs.length} peers in category, too few to price alone)`,
  };
}

// Momentum and patience adjust the multiple a little, never a lot: a
// protocol whose TVL is growing into its launch is worth more than one
// bleeding users, and one that has run for years with no token has more
// pent-up distribution than last month's fork. Both factors are bounded so
// TVL and the peer multiple stay the price; these only tilt it.
function momentumFactor(p: Protocol): number {
  const g = p.change_7d ?? 0;
  return clamp(1 + g / 200, 0.8, 1.25); // +50% in a week -> x1.25 at most
}
function patienceFactor(p: Protocol): number {
  const age = ageDays(p);
  if (age === null) return 1;
  if (age >= 730) return 1.15;
  if (age >= 365) return 1.1;
  if (age >= 180) return 1.05;
  if (age < 60) return 0.9;
  return 1;
}
function impliedValue(p: Protocol): {
  value: number; multiple: number; peers: number; basis: string;
} {
  const peer = peerMultiple(p.category);
  const raw =
    p.tvl_usd * peer.multiple * momentumFactor(p) * patienceFactor(p);
  return {
    value: Math.max(1, Math.round(raw)),
    multiple: peer.multiple,
    peers: peer.peers,
    basis: peer.basis,
  };
}

// --- Launch score and risk score, factor by factor -------------------------
// Categories whose users historically receive points or an airdrop.
const FARMABLE: Record<string, number> = {
  "Dexs": 10, "Derivatives": 10, "Prediction Market": 10, "Launchpad": 9,
  "Lending": 9, "DEX Aggregator": 8, "Yield": 8, "Risk Curators": 8,
  "Onchain Capital Allocator": 8, "Restaking": 8, "Bridge": 7,
  "Liquid Staking": 7, "CDP": 8, "RWA": 6, "Insurance": 6, "Payments": 6,
  "Basis Trading": 8, "CeDeFi": 5, "Chain": 7, "Governance Incentives": 9,
  "Staking Pool": 7, "Collateral Markets": 8, "Stablecoin Wrapper": 5,
};
// Categories with the worst hack / rug history, as a transparent prior.
const CATEGORY_RISK: Record<string, number> = {
  "CEX": 6, "Bridge": 7, "Canonical Bridge": 7, "Launchpad": 8,
  "Derivatives": 6, "Prediction Market": 6, "RWA": 7, "SoFi": 8,
  "Basis Trading": 6, "CeDeFi": 7, "Restaking": 6, "Risk Curators": 5,
};
const fmtUsd = (n: number): string =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B`
  : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M`
  : `$${Math.round(n / 1e3)}K`;

function launchFactors(p: Protocol): Factor[] {
  const age = ageDays(p);
  const growth = p.change_7d ?? 0;
  const tvlPts = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6) * 12, 0, 30);
  return [
    { label: "TVL size", max: 30, points: Math.round(tvlPts),
      reason: `TVL ${fmtUsd(p.tvl_usd)} — the bigger the base, the bigger a launch can be.` },
    { label: "7-day momentum", max: 15,
      points: Math.round(clamp(7.5 + growth / 2, 0, 15)),
      reason: `TVL moved ${growth >= 0 ? "+" : ""}${growth.toFixed(1)}% in seven days.` },
    { label: "Chain reach", max: 15, points: Math.min(15, p.chains.length * 2),
      reason: `Live on ${p.chains.length} chain${p.chains.length === 1 ? "" : "s"} (${p.chains.slice(0, 4).join(", ")}${p.chains.length > 4 ? ", …" : ""}).` },
    { label: "Airdrop-prone category", max: 10,
      points: FARMABLE[p.category ?? ""] ?? 5,
      reason: `${p.category ?? "Uncategorised"} ${(FARMABLE[p.category ?? ""] ?? 5) >= 8 ? "often pays early users in token" : "pays early users less often, but it happens"}.` },
    { label: "Time with no token", max: 15,
      points: age === null ? 5 : age >= 730 ? 15 : age >= 365 ? 12 : age >= 180 ? 9 : age >= 90 ? 6 : 3,
      reason: age === null
        ? "Listing date not recorded, so patience cannot be scored from the snapshot."
        : `Tracked since ${p.listed_at} (${age} days) with no token recorded — a long wait usually means distribution is being prepared.` },
    { label: "Above the house floor", max: 15,
      points: watchlist.has(p.slug) ? 15 : p.tvl_usd >= 25_000_000 ? 10 : 6,
      reason: watchlist.has(p.slug)
        ? `On the snapshot watchlist: TVL at or above the ${fmtUsd(snapshot.floor_usd)} floor with no token recorded.`
        : "Below the watchlist floor — an early find, smaller and less proven." },
  ];
}

// Risk: 0 is safest, 100 most dangerous. Every point is explained. Holder
// concentration and mint authority cannot be checked before a token exists,
// so the farm plan tells the reader exactly what to verify at launch.
function riskFactors(p: Protocol): Factor[] {
  const age = ageDays(p);
  const drop = p.change_7d ?? 0;
  return [
    { label: "Thin TVL", max: 25,
      points: p.tvl_usd >= 1e8 ? 2 : p.tvl_usd >= 5e7 ? 6 : p.tvl_usd >= 1e7 ? 12 : 20,
      reason: p.tvl_usd >= 5e7
        ? `TVL ${fmtUsd(p.tvl_usd)} is deep enough that one wallet cannot easily move it.`
        : `TVL is only ${fmtUsd(p.tvl_usd)}. Thin liquidity is where rug-pulls live: one big wallet leaving can crater the price.` },
    { label: "TVL fleeing", max: 20,
      points: drop <= -30 ? 20 : drop <= -15 ? 14 : drop <= -5 ? 8 : drop < 0 ? 4 : 0,
      reason: drop <= -15
        ? `TVL fell ${Math.abs(drop).toFixed(1)}% in seven days — users are leaving, a warning sign.`
        : `Seven-day TVL ${drop >= 0 ? "grew" : "eased"} ${Math.abs(drop).toFixed(1)}%, no sign of a rush for the exit.` },
    { label: "Young protocol", max: 20,
      points: age === null ? 12 : age >= 730 ? 2 : age >= 365 ? 6 : age >= 180 ? 11 : 17,
      reason: age !== null && age >= 365
        ? `Running for ${Math.round(age / 30)} months — not a project from last week.`
        : "Young or undated in the snapshot. New projects are the ones that most often vanish with user funds." },
    { label: "Single-chain concentration", max: 15,
      points: p.chains.length >= 5 ? 2 : p.chains.length >= 3 ? 6 : p.chains.length === 2 ? 10 : 15,
      reason: p.chains.length >= 3
        ? `Spread over ${p.chains.length} chains, not hostage to one network.`
        : `Only on ${p.chains.join(", ") || "one chain"}. If that chain or team fails, there is no second door.` },
    { label: "Category risk", max: 20,
      points: (CATEGORY_RISK[p.category ?? ""] ?? 4) * 2,
      reason: (CATEGORY_RISK[p.category ?? ""] ?? 4) >= 7
        ? `${p.category} is historically among the most hacked and rugged categories.`
        : `${p.category ?? "This category"} carries standard DeFi risk, no worse.` },
  ];
}

// --- Farm plans: concrete steps, with cost and time ------------------------
// Each plan names what to do, roughly what it costs and how long it takes,
// and ends with the launch-day checks that separate a real distribution
// from a rug. Steps stay inside the gate's 20..600 character band.
function farmSteps(p: Protocol): string[] {
  const cat = p.category ?? "protocol";
  const byCategory: Record<string, string[]> = {
    "Dexs": [
      "Swap small amounts back and forth once a week for 8+ weeks; steady volume beats one big trade. Budget about $5-20 in fees total.",
      "Add liquidity to a main pool if one exists and leave it for at least a month; screenshot the deposit date for your records.",
    ],
    "Lending": [
      "Deposit a main asset, borrow a little against it, then repay — two-way activity is what points programs reward. Keep health factor above 1.5.",
      "Leave the deposit in for 30+ days; withdrawing after a day usually earns nothing. Cost is gas only, a few dollars.",
    ],
    "Derivatives": [
      "Open small positions at low leverage (2-3x) a few times a week; never size up just for points. Risk only money you can lose.",
      "Close and reopen periodically so you read as an active trader, and keep a simple log of dates and sizes.",
    ],
    "Prediction Market": [
      "Place small predictions in busy markets once a week; do not chase long odds. A $10-50 bankroll is plenty to register activity.",
      "Stay active across several market cycles instead of one big bet — consistency is the signal these programs score.",
    ],
    "Risk Curators": [
      "Deposit into a curated vault with a small amount ($50-200) and leave it for a full quarter; curator points accrue over time, not per click.",
      "Check the vault's underlying markets monthly and exit if allocations move into assets you do not understand.",
    ],
    "RWA": [
      "Complete any KYC the issuer requires first — real-world-asset programs almost always gate distribution on identity checks.",
      "Hold a small position for 60+ days and reinvest any yield; cost is the position itself plus a few dollars of gas.",
    ],
    "Restaking": [
      "Restake a modest amount through the official app and delegate to an operator with a public track record; leave it staked 60+ days.",
      "Understand the slashing risk before depositing: restaked funds can be penalised for operator faults, so size small.",
    ],
    "Yield": [
      "Deposit into a main vault and let it compound for 30-90 days; frequent hopping usually resets loyalty-style points.",
      "Harvest rewards monthly rather than daily to keep gas under a few dollars total.",
    ],
    "Basis Trading": [
      "Deposit a small amount into the basis vault and hold through at least one funding-rate cycle (about a month).",
      "Watch the vault's reported APY weekly; if it collapses or turns negative for two weeks, withdraw and reassess.",
    ],
    "Chain": [
      "Bridge a small amount in and use two or three native apps weekly — chain airdrops reward breadth of activity over 8+ weeks.",
      "Keep at least a few dollars of the gas token in the wallet so you are never stuck unable to transact.",
    ],
    "CDP": [
      "Mint a small amount of the stablecoin against collateral you understand, keeping the ratio comfortably above liquidation.",
      "Hold the position 30+ days and repay in full once, so both mint and repay activity are on record.",
    ],
  };
  const specific = byCategory[cat] ?? [
    `Use ${p.name}'s main ${cat} feature with a small amount once a week for 8+ weeks; regular use is what distribution programs measure.`,
    "Follow the official announcement channel for points or testnet phases, and join only through links from the official site.",
  ];
  return [
    `Open ${p.name} only from its official site or the DefiLlama listing — never from a DM or comment link; that is the most common phishing route. Takes 2 minutes.`,
    "Use a fresh wallet kept only for farming, funded with a small amount you can afford to lose. Never farm from your main wallet.",
    ...specific,
    "Budget honestly: a few dollars of gas per protocol per month is normal. If farming one protocol would cost more than about $25 in fees, skip it and pick another row.",
    "At launch, check before buying: is liquidity locked, is mint authority revoked, and does one wallet hold over 20%? Any bad answer means walk away.",
    "Claim any airdrop only from the site the official account announces. No real claim ever asks for a seed phrase — anyone asking is a scammer.",
  ];
}

// --- Build the board ---------------------------------------------------------
type Row = ReturnType<typeof buildRow>;
function buildRow(p: Protocol) {
  const v = impliedValue(p);
  const lf = launchFactors(p);
  const rf = riskFactors(p);
  const launchScore = lf.reduce((s, f) => s + f.points, 0);
  const riskScore = rf.reduce((s, f) => s + f.points, 0);
  return {
    slug: p.slug,
    name: p.name,
    rank: 0, // filled after sorting
    implied_value_usd: v.value,
    farm_steps: farmSteps(p),
    category: p.category ?? "Uncategorised",
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    listed_at: p.listed_at,
    age_days: ageDays(p),
    on_watchlist: watchlist.has(p.slug),
    peer_multiple: Number(v.multiple.toFixed(3)),
    peer_count: v.peers,
    value_basis: v.basis,
    momentum_factor: Number(momentumFactor(p).toFixed(3)),
    patience_factor: patienceFactor(p),
    launch_score: launchScore,
    launch_factors: lf,
    risk_score: riskScore,
    risk_level: riskScore >= 55 ? "HIGH" : riskScore >= 35 ? "MEDIUM" : "LOW",
    risk_factors: rf,
    beginner_safe: riskScore < 35 && p.tvl_usd >= 50_000_000,
  };
}

const rows: Row[] = all
  .filter(isCandidate)
  .map(buildRow)
  .sort((a, b) =>
    b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug))
  .map((row, i) => ({ ...row, rank: i + 1 }));

// The already-trading side of the snapshot, shown separately on the page so
// a reader can see the peers that price the board — and never confuse a
// token that exists with one that is still to come.
const tradedPeers = all
  .filter((p) => alreadyTrades(p) && p.mcap_usd && p.tvl_usd >= 5_000_000)
  .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
  .slice(0, 24)
  .map((p) => ({
    slug: p.slug, name: p.name, category: p.category ?? "Uncategorised",
    tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd,
    multiple: Number(clamp((p.mcap_usd ?? 0) / p.tvl_usd, 0.01, 5).toFixed(3)),
  }));

const board = {
  title: "Neon Radar — pre-token protocols ranked by implied launch value",
  as_of: snapshot.as_of,
  source: snapshot.source,
  floor_usd: snapshot.floor_usd,
  methodology:
    "Candidates record no token on DefiLlama (no gecko_id, no symbol) and are not wrapped, staked, bridged or exchange products; " +
    "every watchlist slug is included and below-floor pre-token protocols join it. Implied value = TVL x median mcap/TVL of tokenized peers " +
    "in the same category (peers capped at 5x, median banded 0.05-3x, global median when a category has under 3 peers), tilted by bounded " +
    "7-day momentum (x0.80-1.25) and time-with-no-token (x0.90-1.15) factors. Launch and risk scores print every factor behind them.",
  count: rows.length,
  watchlist_covered: rows.filter((r) => r.on_watchlist).length,
  beginner_safe: rows.filter((r) => r.beginner_safe).length,
  rows,
};

// --- Write the output --------------------------------------------------------
// board.json for the gate, the dashboard copied through with its data file,
// screenshots copied through, then dossier.json exactly as buildDossier
// writes it from the output dashboard and screenshots. The data file is
// named z-data.js so that in the dossier's path-ordered source text the
// page's own html/css/js come before the generated data.
mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, "board.json"), JSON.stringify(board, null, 2));

cpSync(join(root, "dashboard"), join(outputDir, "dashboard"), {
  recursive: true,
});
cpSync(join(root, "screenshots"), join(outputDir, "screenshots"), {
  recursive: true,
});

const pageData = {
  as_of: snapshot.as_of,
  // No URL in the page data: the dashboard must render with no network and
  // name no network address anywhere in its files.
  source: snapshot.source.replace(/https?:\/\/\S+/g, "DefiLlama public API"),
  floor_usd: snapshot.floor_usd,
  global_multiple: Number(globalMultiple.toFixed(3)),
  rows,
  traded_peers: tradedPeers,
};
writeFileSync(
  join(outputDir, "dashboard", "z-data.js"),
  "// Generated by main.ts from the sealed snapshot. Do not edit by hand.\n" +
    "window.RADAR = " + JSON.stringify(pageData) + ";\n",
);

const dossier = buildDossier(outputDir, { text_max_bytes: 65_536 });
writeFileSync(join(outputDir, "dossier.json"), dossier);

console.log(
  `board.json: ${rows.length} rows, watchlist covered ` +
    `${board.watchlist_covered}/${watchlist.size}, beginner-safe ` +
    `${board.beginner_safe}, top = ${rows[0]?.name} ` +
    `(${fmtUsd(rows[0]?.implied_value_usd ?? 0)})`,
);
console.log(`dossier.json: ${dossier.length} bytes`);
