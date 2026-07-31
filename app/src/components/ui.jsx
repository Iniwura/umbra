import React, { useEffect, useState, useRef } from "react";
import { Interface } from "ethers";
import { GOVERNOR_ABI, VOTES_ABI } from "../lib/contracts";

// Every custom error from every contract, merged into one interface.
// This exists because wallet-level estimateGas failures don't always
// get auto-decoded by ethers, they come back as raw revert data through
// a different code path than a normal mined-transaction revert. Rather
// than hope ethers catches it, decode the selector ourselves, always.
const ERROR_INTERFACE = new Interface([...GOVERNOR_ABI, ...VOTES_ABI].filter((f) => f.startsWith("error ")));

const FRIENDLY_ERRORS = {
  NoVotingPower: "This wallet had no voting power when this proposal was created. Claiming or delegating after a proposal already exists doesn't apply to it retroactively, only to proposals created after.",
  AlreadyVoted: "This wallet already voted on this proposal.",
  VotingClosed: "Voting has already closed on this proposal.",
  VotingStillOpen: "Voting is still open, this isn't available yet.",
  AlreadyFinalized: "This proposal has already been finalized.",
  NotFinalized: "This proposal hasn't been finalized yet.",
  AlreadySettled: "This proposal has already been settled.",
  NotSettled: "This proposal hasn't been settled yet.",
  NotPassed: "This proposal didn't pass, there's nothing to execute.",
  AlreadyExecuted: "This proposal has already been executed.",
  InvalidRecipient: "That address isn't valid.",
  NotAdmin: "Only the DAO admin can do this.",
  NotProposer: "Only the original proposer can do this.",
  AlreadyCanceled: "This proposal was already canceled.",
  WrongKind: "That action doesn't apply to this kind of proposal.",
  NoClearanceRight: "Only the proposer or recipient can share clearance on this proposal.",
  BelowProposalThreshold: "This wallet doesn't hold enough voting weight to create a proposal yet.",
  InvalidVotingDuration: "That voting duration is outside the allowed range.",
  AlreadyClaimed: "This wallet already claimed its one-time UMV allotment.",
};

// Pull raw revert data out of an error object, whatever shape the
// wallet or ethers happened to wrap it in, then decode it ourselves.
function manuallyDecodeRevert(e) {
  const data = e?.data || e?.info?.error?.data || e?.error?.data || e?.revert?.data;
  if (typeof data !== "string" || !data.startsWith("0x") || data.length < 10) return null;
  try {
    const parsed = ERROR_INTERFACE.parseError(data);
    if (!parsed) return null;
    return FRIENDLY_ERRORS[parsed.name] || parsed.name;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- CountUp
// Shared animated number, used on the landing page and now the app's
// Dashboard, so motion isn't a one-off landing trick.

export function CountUp({ to, decimals = 0, duration = 1200, prefix = "", suffix = "" }) {
  const [val, setVal] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    let started = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const run = () => {
      if (started) return;
      started = true;
      if (reduced) return setVal(to);
      const t0 = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / duration);
        setVal(to * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && run());
    if (ref.current) io.observe(ref.current);
    else run();
    return () => io.disconnect();
  }, [to, duration]);
  return <span ref={ref} className="stat-anim">{prefix}{val.toFixed(decimals)}{suffix}</span>;
}

// ---------------------------------------------------------- ErrorBoundary

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("UMBRA crashed:", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ maxWidth: 480, margin: "80px auto", textAlign: "center" }}>
          <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: 28 }}>Something broke</h2>
          <p style={{ color: "var(--ink-soft)", fontSize: 14, margin: "10px 0 20px" }}>
            {this.state.error?.message || "An unexpected error occurred."}
          </p>
          <button className="btn" onClick={() => { this.setState({ error: null }); window.location.reload(); }}>
            Reload UMBRA
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---------------------------------------------------------------- Redacted
// The signature element. An encrypted value renders as a classified-style
// redaction bar; if the connected wallet has clearance, Decrypt slides the
// bar away and reveals the plaintext in mono.

export function Redacted({ label = "encrypted", value, onDecrypt, canTry = true, busy = false }) {
  if (value !== null && value !== undefined) {
    return <span className="revealed">{value}</span>;
  }
  return (
    <span className="redacted">
      <span className="redacted-bar">
        <span>{label}</span>
      </span>
      {onDecrypt && (
        <button className="btn-decrypt" onClick={onDecrypt} disabled={!canTry || busy}>
          {busy ? "Decrypting…" : "Decrypt"}
        </button>
      )}
    </span>
  );
}

// ------------------------------------------------------------------- Chip

export function StateChip({ state, names, classes }) {
  return <span className={"chip " + classes[state]}>{names[state]}</span>;
}

// -------------------------------------------------------------- Countdown

export function Countdown({ until }) {
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  const left = until - now;
  if (left <= 0) return <span className="countdown">voting closed</span>;
  const m = Math.floor(left / 60);
  const s = left % 60;
  return (
    <span className="countdown">
      {m}m {String(s).padStart(2, "0")}s left
    </span>
  );
}

// ------------------------------------------------------------------ Toasts

let pushToastExternal = null;

export function toast(msg, kind = "info") {
  if (pushToastExternal) pushToastExternal(msg, kind);
}

export function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    pushToastExternal = (msg, kind) => {
      const id = Math.random().toString(36).slice(2);
      setItems((xs) => [...xs, { id, msg, kind }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 6000);
    };
    return () => {
      pushToastExternal = null;
    };
  }, []);
  return (
    <div className="toast-wrap">
      {items.map((t) => (
        <div key={t.id} className={"toast " + t.kind}>
          <span className="toast-ico">{t.kind === "ok" ? "✓" : t.kind === "err" ? "!" : "…"}</span>
          <span>{t.msg}</span>
          <span className="toast-bar" />
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ utils

export function short(addr) {
  if (!addr) return "";
  return addr.slice(0, 6) + "…" + addr.slice(-4);
}

export const CATEGORIES = ["Governance", "Treasury", "Grant", "Partnership", "Protocol Upgrade", "Parameter Change", "Community", "Staking", "Security", "Other"];

const CATEGORY_RE = /^\[([^\]]+)\]\s*/;

// Category rides inside the title as a "[Category] " prefix, same string
// on-chain, no new field, no redeploy, parsed back out for display.
export function parseCategory(title) {
  const m = (title || "").match(CATEGORY_RE);
  if (!m) return { category: null, title: title || "" };
  return { category: m[1], title: title.slice(m[0].length) };
}

export function splitProposalText(description) {
  const idx = (description || "").indexOf("\n\n");
  if (idx === -1) return { title: description || "", body: "" };
  return { title: description.slice(0, idx), body: description.slice(idx + 2) };
}

export function errMsg(e) {
  console.error("UMBRA error:", e);
  const decoded = manuallyDecodeRevert(e);
  if (decoded) return decoded;
  const m = e?.reason || e?.shortMessage || e?.message || String(e);
  if (m.includes("user rejected")) return "Transaction rejected in wallet.";
  if (m.length > 160) return m.slice(0, 160) + "…";
  return m;
}
