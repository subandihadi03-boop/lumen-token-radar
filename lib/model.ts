// Token launch radar, model "lumen-2".
//
// The implied value of a token that does not trade yet, if the protocol's record stayed as it is:
//
//   implied = TVL x M(category) x momentum(7d) x durability(age with no token) x reach(chains) x class
//
// M(category) is not a constant someone typed in. It is calibrated from the snapshot itself: every protocol
// in the file that already trades a token gives one market-cap-to-TVL ratio, and those ratios are pooled
// category -> family -> whole market with shrinkage, so a category with few traded peers leans on its family.
// No protocol is named anywhere in this file: the same function scores every row.

export interface Protocol {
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
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'lumen-2';

/** Every tunable number of the model, shown on the page's model card. */
export const K = {
  shrink_category: 5, // traded peers a category needs before its own ratio outweighs its family's
  shrink_family: 3, // the same for a family against the whole market
  ratio_floor: 0.01, // one traded ratio is clamped to [floor, cap] before pooling, so one outlier cannot steer a family
  ratio_cap: 40,
  momentum_floor: -40, // 7d change in %, clamped
  momentum_cap: 60,
  momentum_power: 0.75, // momentum = (1 + g)^power: a week moves value, but less than one for one
  durability_floor: 0.55, // a protocol listed today keeps 55% of its value: its TVL has not proved it stays
  durability_tau_days: 365, // and earns the rest as its record lengthens with no token
  unknown_age_days: 240, // DefiLlama gives no listing day: treated as a mid-age record
  reach_per_ln_chain: 0.05, // +5% per e-fold of chains, capped
  reach_cap: 1.15,
  community_share: 0.08, // the share of supply an airdrop hands to depositors, for the "drop per $1k" figure
  band_z: 0.674, // the value band is the middle half of the family's traded ratios around the estimate
};

/** Category -> family. Families pool traded peers for categories that have few of their own. */
const FAMILY: Record<string, string> = {
  'Risk Curators': 'vault', 'Onchain Capital Allocator': 'vault', Yield: 'vault', 'Yield Aggregator': 'vault',
  'Basis Trading': 'vault', 'Leveraged Farming': 'vault', 'Liquidity Manager': 'vault', 'Options Vault': 'vault',
  Farm: 'vault', Indexes: 'vault',
  Lending: 'lending', 'Uncollateralized Lending': 'lending', CDP: 'lending', 'CDP Manager': 'lending',
  'Collateral Markets': 'lending', 'Dual-Token Stablecoin': 'lending', 'Stablecoin Wrapper': 'lending',
  Dexs: 'trading', Derivatives: 'trading', 'Prediction Market': 'trading', 'OTC Marketplace': 'trading',
  'Interest Rate Derivatives': 'trading', 'Perps': 'trading', 'Options': 'trading',
  RWA: 'rwa', CeDeFi: 'rwa', Payments: 'rwa', 'Crypto Card Issuer': 'rwa', 'RWA Lending': 'rwa',
  Chain: 'infra', Restaking: 'infra', Privacy: 'infra', Insurance: 'infra', 'Governance Incentives': 'infra',
  'Anchor BTC': 'infra', 'Decentralized BTC': 'infra', 'Staking Pool': 'infra',
  Bridge: 'derivative', 'Canonical Bridge': 'derivative', 'Cross Chain Bridge': 'derivative',
  'Liquid Staking': 'derivative', 'Liquid Restaking': 'derivative', 'Restaked BTC': 'derivative',
};
export const FAMILIES = ['vault', 'lending', 'trading', 'rwa', 'infra', 'derivative', 'other'];
export const familyOf = (category: string | null): string => (category !== null && FAMILY[category]) || 'other';

/** The house's own wrapped/staked tests, applied to every protocol, not only to the watchlist. */
const DERIVATIVE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
const DERIVATIVE_NAME = /\b(wrapped|staked|staking)\b/i;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

export const recordsNoToken = (p: Protocol): boolean => p.gecko_id === null && p.symbol === null && p.mcap_usd === null;
export const tradesToken = (p: Protocol): boolean => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0;

/** A pre-token protocol the board may rank: not an exchange's custody wallet and not a versioned pool of a parent. */
export function rankable(p: Protocol): boolean {
  return recordsNoToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name) && !EXCHANGE_PREFIX.test(p.name);
}

export function isDerivative(p: Protocol): boolean {
  return (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) || DERIVATIVE_NAME.test(p.name);
}

const DAY = 86_400_000;
export function ageDays(asOf: string, listed: string | null): number | null {
  if (listed === null) return null;
  const d = Math.floor((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listed}T00:00:00Z`)) / DAY);
  return Number.isFinite(d) ? Math.max(0, d) : null;
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const round4 = (x: number): number => Math.round(x * 10_000) / 10_000;

export interface Multiple { key: string; n: number; multiple: number; sd_log: number; own: number | null }
export interface Calibration {
  samples: number;
  market: Multiple;
  families: Record<string, Multiple>;
  categories: Record<string, Multiple>;
}

/** Pool the snapshot's traded ratios into one multiple per category, shrunk toward its family and the market. */
export function calibrate(protocols: Protocol[]): Calibration {
  const traded = protocols.filter((p) => tradesToken(p) && p.category !== 'CEX');
  const logs = traded.map((p) => ({ p, l: Math.log(clamp(p.mcap_usd! / p.tvl_usd, K.ratio_floor, K.ratio_cap)) }));
  if (logs.length < 10) throw new Error(`only ${logs.length} traded protocols to calibrate on`);
  const all = logs.map((x) => x.l);
  const mLog = mean(all);
  const sd = (xs: number[], m: number): number => (xs.length < 2 ? 0 : Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)));
  const marketSd = sd(all, mLog);
  const market: Multiple = { key: 'market', n: all.length, multiple: round4(Math.exp(mLog)), sd_log: round4(marketSd), own: null };

  const families: Record<string, Multiple> = {};
  const famLog: Record<string, number> = {};
  for (const f of FAMILIES) {
    const xs = logs.filter((x) => familyOf(x.p.category) === f).map((x) => x.l);
    const own = xs.length ? mean(xs) : mLog;
    const l = (xs.length * own + K.shrink_family * mLog) / (xs.length + K.shrink_family);
    famLog[f] = l;
    families[f] = { key: f, n: xs.length, multiple: round4(Math.exp(l)), sd_log: round4(Math.max(0.6, xs.length > 2 ? sd(xs, own) : marketSd)), own: xs.length ? round4(Math.exp(own)) : null };
  }

  const categories: Record<string, Multiple> = {};
  const cats = new Set(protocols.map((p) => p.category ?? '(none)'));
  for (const c of [...cats].sort()) {
    const f = familyOf(c === '(none)' ? null : c);
    const xs = logs.filter((x) => (x.p.category ?? '(none)') === c).map((x) => x.l);
    const own = xs.length ? mean(xs) : famLog[f]!;
    const l = (xs.length * own + K.shrink_category * famLog[f]!) / (xs.length + K.shrink_category);
    categories[c] = { key: c, n: xs.length, multiple: round4(Math.exp(l)), sd_log: families[f]!.sd_log, own: xs.length ? round4(Math.exp(own)) : null };
  }
  return { samples: all.length, market, families, categories };
}

export type Window = 'fresh' | 'prime' | 'overdue' | 'unknown';
/** Where a protocol sits on the token clock: young, in the usual 6-24 month window, or past it. */
export const windowOf = (age: number | null): Window => (age === null ? 'unknown' : age < 180 ? 'fresh' : age <= 730 ? 'prime' : 'overdue');

export interface Valuation {
  multiple: number;
  momentum: number;
  durability: number;
  reach: number;
  implied: number;
  low: number;
  high: number;
  drop_per_1k: number;
  age_days: number | null;
}

export function value(p: Protocol, asOf: string, cal: Calibration): Valuation {
  const cat = cal.categories[p.category ?? '(none)'] ?? cal.families[familyOf(p.category)]!;
  const g = clamp(p.change_7d ?? 0, K.momentum_floor, K.momentum_cap) / 100;
  const momentum = (1 + g) ** K.momentum_power;
  const age = ageDays(asOf, p.listed_at);
  const durability = K.durability_floor + (1 - K.durability_floor) * (1 - Math.exp(-(age ?? K.unknown_age_days) / K.durability_tau_days));
  const reach = Math.min(K.reach_cap, 1 + K.reach_per_ln_chain * Math.log(Math.max(1, p.chains.length)));
  // The product runs on the 4-decimal factors board.json and the page show, so anyone can redo it exactly.
  const raw = p.tvl_usd * cat.multiple * round4(momentum) * round4(durability) * round4(reach);
  const implied = Math.max(1, Math.round(raw));
  const band = Math.exp(K.band_z * cat.sd_log);
  return {
    multiple: cat.multiple,
    momentum: round4(momentum),
    durability: round4(durability),
    reach: round4(reach),
    implied,
    low: Math.max(1, Math.round(raw / band)),
    high: Math.max(1, Math.round(raw * band)),
    drop_per_1k: Math.round((implied * K.community_share * 1000) / p.tvl_usd * 100) / 100,
    age_days: age,
  };
}

// ---------- farm plans: concrete steps, each with its cost and its time ----------

/** Typical cost of one transaction on a chain, in dollars. Unlisted chains get the alt-L1 figure. */
const GAS: Record<string, number> = {
  Ethereum: 3, Bitcoin: 2.5, Solana: 0.01, Tron: 1.5, Ripple: 0.01, Algorand: 0.01, Stellar: 0.01, Sui: 0.02,
  Base: 0.05, Arbitrum: 0.05, Optimism: 0.05, Unichain: 0.05, Ink: 0.05, Linea: 0.05, Scroll: 0.05, Katana: 0.05,
  'World Chain': 0.05, 'Robinhood Chain': 0.05, Polygon: 0.05, Binance: 0.05, Avalanche: 0.05, Sonic: 0.05,
  Monad: 0.05, 'Hyperliquid L1': 0.05, Plasma: 0.05, Stable: 0.05, Mantle: 0.05, Berachain: 0.05,
};
const gasOn = (chain: string): number => GAS[chain] ?? 0.1;
const usd = (x: number): string => (x < 1 ? `$${x.toFixed(2)}` : `$${Math.round(x).toLocaleString('en-US')}`);

/** The chain to farm on: the first of the protocol's top three that is strictly cheaper than mainnet-class gas, so a reader does not pay $3 a transaction for nothing. */
export function farmChain(p: Protocol): string {
  const top = p.chains.slice(0, 3);
  if (top.length === 0) return 'Ethereum';
  return top.reduce((best, c) => (gasOn(c) < gasOn(best) ? c : best), top[0]!);
}

interface Play { action: string; tx: number; minutes: number; capital: number }

/** The family's core position: what to deposit, how many transactions it takes, and the capital it ties up. */
function play(p: Protocol, chain: string, ticket: number): Play {
  const fam = familyOf(p.category);
  const c = p.category ?? 'protocol';
  switch (fam) {
    case 'vault':
      return { action: `Deposit ${usd(ticket)} of USDC into the largest ${p.name} vault on ${chain} (${c}); pick the vault with the most TVL, not the highest APY, since points usually track deposited dollars-days`, tx: 2, minutes: 15, capital: ticket };
    case 'lending':
      return { action: `Supply ${usd(ticket)} of a stablecoin to ${p.name} on ${chain}, then borrow 25% of it back (${usd(ticket * 0.25)}) and keep the loan open: lenders score both sides, and a 25% loan stays far from liquidation`, tx: 3, minutes: 20, capital: ticket };
    case 'trading':
      return { action: `Provide ${usd(ticket)} of liquidity to ${p.name}'s deepest stable or major pair on ${chain}, and make at least 3 swaps of ${usd(ticket * 0.1)} so the account shows as a trader as well as an LP`, tx: 5, minutes: 25, capital: ticket };
    case 'rwa':
      return { action: `Complete ${p.name}'s onboarding (KYC if it asks), then buy or mint ${usd(ticket)} of its main product on ${chain}; read the redemption terms first, since real-world products can lock funds for days`, tx: 2, minutes: 45, capital: ticket };
    case 'infra':
      return { action: `Bridge ${usd(ticket)} to ${chain} through the official bridge and use ${p.name} directly (stake, delegate or deposit, as its app offers); then touch 2 more apps on the same chain so the wallet looks like a real user`, tx: 4, minutes: 35, capital: ticket };
    default:
      return { action: `Open ${p.name}'s app on ${chain} and make its core deposit with ${usd(ticket)}; keep the transaction hashes, since an unknown category often runs a points sheet by hand`, tx: 2, minutes: 20, capital: ticket };
  }
}

/** How long to hold, by where the protocol sits on the token clock. */
const HOLD: Record<Window, { days: number; why: string }> = {
  fresh: { days: 90, why: 'it is under 6 months old, so the first points season is likely still open' },
  prime: { days: 60, why: 'it is 6 to 24 months old, the window most protocols launch in, so a snapshot can land any week' },
  overdue: { days: 45, why: 'it has run over 2 years with no token, so keep the stake small and the hold short until it shows a points program' },
  unknown: { days: 60, why: 'DefiLlama gives it no listing day, so its token clock is unknown' },
};

export function farmPlan(p: Protocol, v: Valuation): string[] {
  const chain = farmChain(p);
  const gas = gasOn(chain);
  // shortcut: ticket scales with TVL bands only, not with the reader's bankroll; add a bankroll input if readers ask
  const ticket = p.tvl_usd >= 500e6 ? 2000 : p.tvl_usd >= 100e6 ? 1000 : p.tvl_usd >= 25e6 ? 500 : 250;
  const w = windowOf(v.age_days);
  const pl = play(p, chain, ticket);
  const hold = HOLD[w];
  const falling = (p.change_7d ?? 0) <= -10;
  const steps: string[] = [];
  steps.push(`Set up a fresh wallet for ${p.name} and fund it on ${chain} with ${usd(ticket)} plus ${usd(Math.max(1, gas * 20))} for gas. Cost: ${usd(gas)} per transaction on ${chain}. Time: 10 minutes.`);
  if (falling) steps.push(`Its TVL fell ${Math.abs(p.change_7d!).toFixed(1)}% in 7 days, so start with a ${usd(ticket / 5)} test deposit and withdraw it once before committing the rest. Cost: ${usd(gas * 2)} of gas. Time: 15 minutes.`);
  steps.push(`${pl.action}. Cost: ${usd(pl.capital)} of capital and about ${usd(gas * pl.tx)} of gas over ${pl.tx} transactions. Time: ${pl.minutes} minutes.`);
  steps.push(`Come back once a week and make one real action (top up, claim and re-deposit, or a swap): activity across weeks counts for more than one large day. Cost: about ${usd(gas * 2)} of gas a week. Time: 5 minutes a week.`);
  steps.push(`Hold the position for ${hold.days} days, because ${hold.why}. Cost: the ${usd(pl.capital)} stays at work and at smart-contract risk. Time: ${hold.days} days.`);
  steps.push(`Check ${p.name}'s own points or rewards page each week, and claim only through a link the protocol itself posts; never sign an approval from a DM or an ad. Cost: free. Time: 2 minutes a week.`);
  steps.push(`What it is worth on this model: ${usd(v.drop_per_1k)} per $1,000 deposited, if ${Math.round(K.community_share * 100)}% of an implied ${usd(v.implied)} token goes to depositors pro rata to TVL, so about ${usd((v.drop_per_1k * pl.capital) / 1000)} on this ${usd(pl.capital)} ticket. Exit if TVL drops 30% in a week or a token is announced with no depositor share. Cost: ${usd(gas * 2)} to withdraw. Time: 10 minutes.`);
  return steps;
}

// ---------- the board ----------

export interface Row {
  rank: number;
  slug: string;
  name: string;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  token_status: 'pre-token';
  class: 'watchlist' | 'early';
  category: string | null;
  family: string;
  chains: string[];
  farm_chain: string;
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  window: Window;
  drop_per_1k_usd: number;
  model: { multiple: number; momentum: number; durability: number; reach: number };
  farm_steps: string[];
}

export interface Traded { slug: string; name: string; category: string | null; family: string; tvl_usd: number; mcap_usd: number; ratio: number; symbol: string | null }

export interface SetAside { slug: string; name: string; category: string | null; tvl_usd: number; why: string }

export function buildBoard(s: Snapshot): { rows: Row[]; cal: Calibration; traded: Traded[]; aside: SetAside[] } {
  const cal = calibrate(s.protocols);
  const watch = new Set(s.watchlist);
  // Wrapped, bridged and liquid-staked products ride a token that already trades: they leave the board, listed apart.
  const aside: SetAside[] = s.protocols
    .filter((p) => rankable(p) && isDerivative(p) && !watch.has(p.slug))
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, why: DERIVATIVE_NAME.test(p.name) ? 'name marks a wrapped or staked product' : `${p.category}: moves or stakes an asset that already trades` }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  const scored = s.protocols
    .filter((p) => watch.has(p.slug) || (rankable(p) && !isDerivative(p)))
    .map((p) => ({ p, v: value(p, s.as_of, cal) }))
    .sort((a, b) => b.v.implied - a.v.implied || a.p.slug.localeCompare(b.p.slug));
  const rows: Row[] = scored.map(({ p, v }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    implied_value_usd: v.implied,
    implied_low_usd: v.low,
    implied_high_usd: v.high,
    token_status: 'pre-token',
    class: watch.has(p.slug) ? 'watchlist' : 'early',
    category: p.category,
    family: familyOf(p.category),
    chains: p.chains,
    farm_chain: farmChain(p),
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    listed_at: p.listed_at,
    age_days: v.age_days,
    window: windowOf(v.age_days),
    drop_per_1k_usd: v.drop_per_1k,
    model: { multiple: v.multiple, momentum: v.momentum, durability: v.durability, reach: v.reach },
    farm_steps: farmPlan(p, v),
  }));
  const traded: Traded[] = s.protocols
    .filter((p) => tradesToken(p) && p.category !== 'CEX')
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, family: familyOf(p.category), tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, ratio: round4(p.mcap_usd! / p.tvl_usd), symbol: p.symbol }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd || a.slug.localeCompare(b.slug));
  return { rows, cal, traded, aside };
}

export function parseSnapshot(text: string): Snapshot {
  const s = JSON.parse(text) as Snapshot;
  if (typeof s.as_of !== 'string' || !Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) throw new Error('snapshot lacks as_of, protocols or watchlist');
  for (const p of s.protocols) {
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Array.isArray(p.chains)) throw new Error(`malformed protocol ${JSON.stringify(p).slice(0, 80)}`);
  }
  return s;
}

/** The gate's rules, checked before anything is written: null when the board passes. */
export function boardIssue(rows: Row[], s: Snapshot): string | null {
  const slugs = new Set(s.protocols.map((p) => p.slug));
  if (rows.length < 100 || rows.length > 4000) return `${rows.length} rows, need 100 to 4000`;
  const seen = new Set<string>();
  for (const [i, r] of rows.entries()) {
    if (!slugs.has(r.slug) || seen.has(r.slug) || /\s/.test(r.slug)) return `bad or repeated slug ${r.slug}`;
    seen.add(r.slug);
    if (r.rank !== i + 1) return `rank ${r.rank} at position ${i + 1}`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) return `bad implied value for ${r.slug}`;
    if (i > 0 && r.implied_value_usd > rows[i - 1]!.implied_value_usd) return `value rises at rank ${r.rank}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const t of r.farm_steps) if (t.trim().length < 20 || t.trim().length > 600) return `${r.slug} step of ${t.trim().length} chars`;
  }
  for (const w of s.watchlist) if (!seen.has(w)) return `watchlist slug ${w} missing`;
  if (new Set(rows.map((r) => r.implied_value_usd)).size < 2) return 'all implied values equal';
  return null;
}
