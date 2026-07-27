import { getSession, cachedName, resolveName } from "./nox";
import { EVENT_LOOKBACK_BLOCKS } from "./contracts";

// Many public RPC endpoints (drpc.org's free tier among them) cap
// eth_getLogs to a 10,000 block range per call. Querying a wider
// lookback window in one shot doesn't error loudly on every provider,
// it can fail silently depending on the caller, so every event query in
// this app goes through this chunked helper instead of a single raw
// queryFilter call across the full range.
const MAX_CHUNK = 9000;

export async function queryLogsChunked(contract, filter, fromBlock, toBlock) {
  const all = [];
  let start = fromBlock;
  while (start <= toBlock) {
    const end = Math.min(start + MAX_CHUNK, toBlock);
    const logs = await contract.queryFilter(filter, start, end);
    all.push(...logs);
    start = end + 1;
  }
  return all;
}

// Username -> address resolution, built entirely from real on-chain
// UsernameSet events. No contract change needed: UmbraProfiles only
// exposes a forward lookup (address -> username), so the reverse index
// is built here, client-side, from event history, same pattern already
// used for the Activity feed.
//
// Known limitation, stated plainly: UmbraProfiles does not enforce
// unique usernames on-chain. If two addresses ever set the same name,
// resolution here takes whichever set it most recently (last event in
// block order wins). This is a real first-come-vs-last-write ambiguity,
// not something this index can silently paper over.

let usernameIndex = null;

export async function buildUsernameIndex(force = false) {
  const s = getSession();
  if (usernameIndex && !force) return usernameIndex;
  usernameIndex = new Map();
  if (!s?.profiles) {
    console.warn("UMBRA: no profiles contract configured, username resolution disabled");
    return usernameIndex;
  }
  try {
    const latest = await s.provider.getBlockNumber();
    const from = Math.max(0, latest - EVENT_LOOKBACK_BLOCKS);
    const logs = await queryLogsChunked(s.profiles, s.profiles.filters.UsernameSet(), from, latest);
    for (const log of logs) {
      const { account, username } = log.args;
      usernameIndex.set(username.toLowerCase(), account);
    }
    console.log(`UMBRA: username index built, ${usernameIndex.size} entries`);
  } catch (e) {
    console.error("UMBRA: failed to build username index", e);
  }
  return usernameIndex;
}

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

// Resolves a typed value that may be a raw address OR a username into a
// real address. Returns null if it's neither a valid address nor a
// known username, so callers can show a clear error instead of silently
// submitting garbage.
export function invalidateUsernameIndex() {
  usernameIndex = null;
}

export async function resolveInput(input) {
  const trimmed = (input || "").trim();
  if (ADDR_RE.test(trimmed)) return trimmed;
  const idx = await buildUsernameIndex();
  return idx.get(trimmed.toLowerCase()) || null;
}

// Reads the governor's real event log (recent window) and shapes it for
// the Activity feed and the personal Notifications bell. No backend, no
// mock data. Every row is an on-chain event.

const ICONS = {
  ProposalCreated: "✎",
  VoteCast: "▣",
  Finalized: "◍",
  Settled: "✓",
  Executed: "⇄",
  SwapExecuted: "⇄",
  Canceled: "✕",
  ClearanceShared: "☍",
  AuditorSet: "☰",
};

function label(name, args, me) {
  const you = (a) => a && me && a.toLowerCase() === me.toLowerCase();
  const who = (a) => (you(a) ? "You" : cachedName(a) || a.slice(0, 6) + "…" + a.slice(-4));
  switch (name) {
    case "ProposalCreated":
      return `${who(args.proposer)} created proposal #${args.id}`;
    case "VoteCast":
      return `${who(args.voter)} cast an encrypted ballot on #${args.id}`;
    case "Finalized":
      return `Proposal #${args.id} finalized, verdict computed encrypted`;
    case "Settled":
      return `Proposal #${args.id} ${args.passed ? "PASSED" : "was defeated"} (proof verified on-chain)`;
    case "Executed":
      return you(args.recipient)
        ? `You received a confidential payout from #${args.id}`
        : `Confidential payout executed for #${args.id}`;
    case "SwapExecuted":
      return `Treasury swap #${args.id} executed on Uniswap, amount was sealed through the vote`;
    case "Canceled":
      return `Proposal #${args.id} withdrawn by its proposer`;
    case "ClearanceShared":
      return you(args.viewer)
        ? `You were granted amount clearance on #${args.id}`
        : `${who(args.grantor)} shared clearance on #${args.id}`;
    case "AuditorSet":
      return `Compliance auditor updated`;
    default:
      return name;
  }
}

export async function fetchActivity() {
  const s = getSession();
  const latest = await s.provider.getBlockNumber();
  const from = Math.max(0, latest - EVENT_LOOKBACK_BLOCKS);
  const logs = await queryLogsChunked(s.governor, "*", from, latest);

  // Resolve usernames for the addresses involved (cached, best-effort)
  const addrs = new Set();
  for (const l of logs) {
    const a = l.args || {};
    for (const k of ["proposer", "voter", "recipient", "viewer", "grantor"]) {
      if (a[k]) addrs.add(a[k]);
    }
  }
  await Promise.all([...addrs].map((a) => resolveName(a)));

  const blockTimes = new Map();
  // Fetch timestamps for the (few) distinct blocks involved
  const blocks = [...new Set(logs.map((l) => l.blockNumber))];
  await Promise.all(
    blocks.map(async (bn) => {
      const b = await s.provider.getBlock(bn);
      blockTimes.set(bn, b ? Number(b.timestamp) : 0);
    })
  );

  return logs
    .filter((l) => l.fragment)
    .map((l) => ({
      name: l.fragment.name,
      args: l.args,
      icon: ICONS[l.fragment.name] || "•",
      text: label(l.fragment.name, l.args, s.address),
      time: blockTimes.get(l.blockNumber) || 0,
      block: l.blockNumber,
      proposalId: l.args?.id !== undefined ? Number(l.args.id) : null,
      tx: l.transactionHash,
    }))
    .sort((a, b) => b.block - a.block);
}

// Personal subset: things that concern the connected wallet right now.
export async function buildNotifications(proposals) {
  const s = getSession();
  const me = s.address.toLowerCase();
  const now = Math.floor(Date.now() / 1000);
  const items = [];

  for (const { id, p, st, hasVoted } of proposals) {
    if (st === 0 && now <= Number(p.voteEnd) && !hasVoted) {
      const mins = Math.max(1, Math.round((Number(p.voteEnd) - now) / 60));
      items.push({ icon: "▣", text: `Proposal #${id} needs your vote, ~${mins}m left`, proposalId: id });
    }
    if (st === 3) {
      items.push({ icon: "⇄", text: `Proposal #${id} passed, ready to execute`, proposalId: id });
    }
    if (st === 1) {
      items.push({ icon: "◍", text: `Proposal #${id} awaits its reveal proof, anyone can publish it`, proposalId: id });
    }
    if (st === 4 && Number(p.kind) === 0 && p.recipient.toLowerCase() === me) {
      items.push({ icon: "✓", text: `You received a confidential payout from #${id}`, proposalId: id });
    }
  }
  return items;
}

export function timeAgo(ts) {
  if (!ts) return "";
  const d = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (d < 60) return d + "s ago";
  if (d < 3600) return Math.floor(d / 60) + "m ago";
  if (d < 86400) return Math.floor(d / 3600) + "h ago";
  return Math.floor(d / 86400) + "d ago";
}
