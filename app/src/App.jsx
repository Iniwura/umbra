import React, { useEffect, useState } from "react";
import { parseEther, formatEther, isAddress, Contract } from "ethers";
import { connect, getSession, disconnect, encryptUint256, resolveName, cachedName, decryptWithRetry, ZERO_HANDLE } from "./lib/nox";
import { ADDR, STATE_NAMES, STATE_CHIPS, KIND_SWAP, ERC20_ABI, CHAIN_ID } from "./lib/contracts";
import { buildNotifications, resolveInput, invalidateUsernameIndex } from "./lib/events";
import { Redacted, StateChip, Countdown, ToastHost, toast, short, errMsg, ErrorBoundary, CountUp, splitProposalText, parseCategory, CATEGORIES } from "./components/ui";
import ProposalDetail from "./components/ProposalDetail";
import Home from "./components/Home";
import Onboarding from "./components/Onboarding";
import Dashboard from "./components/Dashboard";
import Activity from "./components/Activity";

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}

function AppInner() {
  const [session, setSession] = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [tab, setTab] = useState("home");
  const [selected, setSelected] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [proposals, setProposals] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [notifs, setNotifs] = useState([]);
  const [myName, setMyName] = useState("");
  const [namePrompt, setNamePrompt] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [wrongNetwork, setWrongNetwork] = useState(false);

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  // Network mismatch guard: watch for wallet-side chain switches after connect
  useEffect(() => {
    if (!window.ethereum) return;
    const check = async () => {
      try {
        const hex = await window.ethereum.request({ method: "eth_chainId" });
        setWrongNetwork(session && parseInt(hex, 16) !== CHAIN_ID);
      } catch {}
    };
    check();
    window.ethereum.on?.("chainChanged", check);
    return () => window.ethereum.removeListener?.("chainChanged", check);
  }, [session]);

  async function switchToSepolia() {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0xaa36a7" }],
      });
    } catch (e) {
      toast(errMsg(e), "err");
    }
  }

  async function doConnect() {
    try {
      const s = await connect();
      setSession({ ...s });
      toast("Connected " + short(s.address));
      const name = await resolveName(s.address);
      setMyName(name);
      if (!name) setNamePrompt(true);
      let seen = false;
      try { seen = localStorage.getItem("umbra_onboarded") === "1"; } catch {}
      if (!seen) setShowOnboarding(true);
      setTab("dashboard");
    } catch (e) {
      toast(errMsg(e), "err");
    }
  }

  function doDisconnect() {
    disconnect();
    setSession(null);
    setUserMenuOpen(false);
    setSelected(null);
    setProposals(null);
    setMyName("");
    setTab("home");
    toast("Disconnected.");
  }

  // Central proposal load: shared by Dashboard, Proposals, Activity, bell
  useEffect(() => {
    if (!session) return;
    setLoadError(null);
    (async () => {
      const s = getSession();
      const count = Number(await s.governor.proposalCount());
      const ids = Array.from({ length: count }, (_, i) => count - i);
      const rows = await Promise.all(
        ids.map(async (id) => {
          const [p, st, hv] = await Promise.all([
            s.governor.getProposal(id),
            s.governor.state(id),
            s.governor.hasVoted(id, s.address),
          ]);
          return { id, p, st: Number(st), hasVoted: hv };
        })
      );
      setProposals(rows);
      setNotifs(await buildNotifications(rows));
    })().catch((e) => {
      setLoadError(errMsg(e));
      toast(errMsg(e), "err");
    });
  }, [session, refreshKey]);

  const openProposal = (id) => { setSelected(id); setBellOpen(false); };

  return (
    <>
      <header className="hdr">
        <div className="hdr-brand" style={{ cursor: "pointer" }} onClick={() => { setSelected(null); setTab("home"); }}>
          UMBRA
        </div>
        <div className="hdr-tag">Confidential governance</div>
        <div className="hdr-spacer" />
        {session && (
          <>
            <button className="hdr-icon" title="New proposal" onClick={() => setDrawer(true)}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
            </button>
            <div className="bell-wrap">
              <button className="hdr-icon" title="Notifications" onClick={() => setBellOpen(!bellOpen)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/>
                  <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                </svg>
                {notifs.length > 0 && <span className="dot" />}
              </button>
              {bellOpen && (
                <div className="bell-menu">
                  <div className="bell-head">Notifications</div>
                  {notifs.length === 0 ? (
                    <div className="bell-empty">Nothing needs your attention.</div>
                  ) : (
                    notifs.map((n, i) => (
                      <div key={i} className="bell-item" onClick={() => openProposal(n.proposalId)}>
                        {n.icon} {n.text}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
            <button className="hdr-icon" title="How it works" onClick={() => setShowOnboarding(true)}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 2-3 5"/><path d="M12 17.5v.01"/>
              </svg>
            </button>
          </>
        )}
        <div className="hdr-net">Sepolia · Nox</div>
        {session ? (
          <div className="bell-wrap">
            <button className="user-chip" onClick={() => setUserMenuOpen(!userMenuOpen)}>
              <span className="avatar" />
              {myName || short(session.address)}
            </button>
            {userMenuOpen && (
              <div className="bell-menu">
                <div className="bell-head">{myName || short(session.address)}</div>
                <div className="bell-item" onClick={() => { setUserMenuOpen(false); setNamePrompt(true); }}>
                  {myName ? "Change username" : "Set username"}
                </div>
                <div className="bell-item" onClick={doDisconnect}>Disconnect</div>
              </div>
            )}
          </div>
        ) : (
          <button className="btn-wallet" onClick={doConnect}>Connect wallet</button>
        )}
      </header>

      {session && wrongNetwork && (
        <div className="net-banner">
          Wrong network. UMBRA runs on Sepolia.
          <button className="btn-ghost" onClick={switchToSepolia}>Switch to Sepolia</button>
        </div>
      )}

      {!selected && (
        <nav className="tabs">
          {[
            ["home", "Home"],
            ["dashboard", "Dashboard"],
            ["proposals", "Proposals"],
            ["treasury", "Treasury"],
            ["activity", "Activity"],
            ["auditor", "Auditor"],
          ].map(([key, label]) => (
            <button
              key={key}
              className={"tab" + (tab === key ? " on" : "")}
              onClick={() => { setTab(key); setSelected(null); }}
            >
              {label}
            </button>
          ))}
        </nav>
      )}

      <main className="main">
        {selected !== null ? (
          <ProposalDetail id={selected} onBack={() => setSelected(null)} refreshKey={refreshKey} bumpRefresh={bumpRefresh} />
        ) : tab === "home" ? (
          <Home connected={Boolean(session)} onConnect={doConnect} onGoTab={setTab} />
        ) : !session ? (
          <ConnectGate onConnect={doConnect} />
        ) : tab === "dashboard" ? (
          <Dashboard proposals={proposals} loadError={loadError} onRetry={bumpRefresh} onOpen={openProposal} onGoTab={setTab} />
        ) : tab === "proposals" ? (
          <Proposals proposals={proposals} loadError={loadError} onRetry={bumpRefresh} onOpen={openProposal} onNew={() => setDrawer(true)} />
        ) : tab === "treasury" ? (
          <Treasury />
        ) : tab === "activity" ? (
          <Activity proposals={proposals} onOpen={openProposal} />
        ) : (
          <AuditorSettings />
        )}
      </main>

      {drawer && session && (
        <>
          <div className="drawer-veil" onClick={() => setDrawer(false)} />
          <div className="drawer">
            <div className="drawer-head">
              <h2>New proposal</h2>
              <button className="drawer-x" onClick={() => setDrawer(false)}>×</button>
            </div>
            <NewProposal onCreated={() => { bumpRefresh(); setDrawer(false); setTab("proposals"); }} />
          </div>
        </>
      )}

      {showOnboarding && <Onboarding onDone={() => setShowOnboarding(false)} />}
      {namePrompt && session && (
        <UsernamePrompt
          current={myName}
          onClose={() => setNamePrompt(false)}
          onSet={(n) => { setMyName(n); setNamePrompt(false); }}
        />
      )}
      <ToastHost />
    </>
  );
}

// ------------------------------------------------------------ ConnectGate

function ConnectGate({ onConnect }) {
  return (
    <div style={{ maxWidth: 520, margin: "70px auto", textAlign: "center" }} className="tabpane">
      <h1 className="page-title" style={{ fontSize: 36 }}>Connect to enter</h1>
      <p className="page-sub" style={{ margin: "10px auto 26px" }}>
        Sepolia testnet. Your wallet is your identity, visible by design.
        Your choices and amounts are what stay sealed.
      </p>
      <button className="btn" onClick={onConnect}>Connect wallet</button>
    </div>
  );
}

// --------------------------------------------------------- UsernamePrompt

function UsernamePrompt({ current, onClose, onSet }) {
  const s = getSession();
  const [name, setName] = useState(current || "");
  const [busy, setBusy] = useState(false);
  const disabled = !s.profiles;

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return toast("Enter a username.", "err");
    if (trimmed.length > 32) return toast("Max 32 characters.", "err");
    setBusy(true);
    try {
      const tx = await s.profiles.setUsername(trimmed);
      await tx.wait();
      invalidateUsernameIndex();
      toast("Username set: " + trimmed, "ok");
      onSet(trimmed);
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onb-veil" onClick={onClose}>
      <div className="onb" onClick={(e) => e.stopPropagation()}>
        <div className="onb-step-label">Optional</div>
        <h2>Pick a username</h2>
        <p>
          Stored on-chain, publicly visible. Usernames are social handles, not secrets.
          UMBRA hides what you decide, never who you are.
        </p>
        {disabled ? (
          <div className="notice warn">Profiles contract not configured yet. Set its address in contracts.js after deploy.</div>
        ) : (
          <div className="field">
            <input type="text" placeholder="e.g. iniwura" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} />
          </div>
        )}
        <div className="btn-row" style={{ marginTop: 14 }}>
          {!disabled && (
            <button className="btn" onClick={save} disabled={busy}>
              {busy ? <span className="spin" /> : null}Save username
            </button>
          )}
          <button className="btn-ghost" onClick={onClose}>{current ? "Close" : "Skip for now"}</button>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------- Proposals

function Proposals({ proposals, loadError, onRetry, onOpen, onNew }) {
  const [filter, setFilter] = useState("all");
  const [catFilter, setCatFilter] = useState("all");

  if (loadError && proposals === null) {
    return (
      <div className="tabpane retry-box">
        <p>Couldn't load proposals: {loadError}</p>
        <button className="btn" onClick={onRetry}>Retry</button>
      </div>
    );
  }
  if (proposals === null) {
    return (
      <div className="tabpane">
        <h1 className="page-title">Proposals</h1>
        <div className="card"><div className="skel skel-block" /></div>
        <div className="card"><div className="skel skel-block" /></div>
        <div className="card"><div className="skel skel-block" /></div>
      </div>
    );
  }

  const shown = proposals.filter(({ p, st }) => {
    if (filter === "active" && st !== 0) return false;
    if (filter === "payout" && Number(p.kind) === KIND_SWAP) return false;
    if (filter === "swap" && Number(p.kind) !== KIND_SWAP) return false;
    if (catFilter !== "all") {
      const { category } = parseCategory(splitProposalText(p.description).title);
      if (category !== catFilter) return false;
    }
    return true;
  });

  return (
    <div className="tabpane">
      <div className="card-row">
        <h1 className="page-title">Proposals</h1>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={onNew}>+ New proposal</button>
      </div>
      <p className="page-sub">
        Ballots are encrypted, tallies are computed blind, and only the outcome is published.
      </p>
      <div className="btn-row" style={{ marginBottom: 16, alignItems: "center" }}>
        {[["all", "All"], ["active", "Active"], ["payout", "Payouts"], ["swap", "Swaps"]].map(([k, l]) => (
          <button key={k} className={k === filter ? "btn" : "btn-ghost"} style={{ padding: "7px 14px", fontSize: 12.5 }} onClick={() => setFilter(k)}>{l}</button>
        ))}
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          style={{ marginLeft: 8, padding: "7px 10px", fontSize: 12.5, borderRadius: 7, border: "1px solid var(--line)", background: "var(--panel)", color: "var(--ink)" }}
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {shown.length === 0 ? (
        <div className="empty">
          <div className="big">Nothing here yet</div>
          <p>Create a proposal. The amount will be encrypted before it ever leaves your browser.</p>
        </div>
      ) : (
        shown.map(({ id, p, st }) => {
          const isSwap = Number(p.kind) === KIND_SWAP;
          const proposerName = cachedName(p.proposer);
          const { category: cat, title: cleanTitle } = parseCategory(splitProposalText(p.description).title);
          return (
            <div key={id} className="card" style={{ cursor: "pointer" }} onClick={() => onOpen(id)}>
              <div className="card-row">
                <h3 className="card-title">
                  #{id}: {cleanTitle}{" "}
                  {cat && <span className="chip chip-category">{cat}</span>}{" "}
                  <span className="chip chip-public" style={{ marginLeft: 4 }}>{isSwap ? "swap" : "payout"}</span>
                </h3>
                <span style={{ flex: 1 }} />
                <StateChip state={st} names={STATE_NAMES} classes={STATE_CHIPS} />
              </div>
              <p className="card-desc">
                by <span className="mono">{proposerName || short(p.proposer)}</span> ·{" "}
                {isSwap ? (
                  <>swaps <span className="mono">{short(p.tokenIn)}</span> → <span className="mono">{short(p.tokenOut)}</span></>
                ) : (
                  <>pays <span className="mono">{short(p.recipient)}</span></>
                )}{" "}
                · amount{" "}
                <span className="redacted-bar" style={{ minWidth: 90, height: 18, verticalAlign: "middle" }}>
                  <span>encrypted</span>
                </span>{" "}
                · {st === 0 ? <Countdown until={Number(p.voteEnd)} /> : <span className="muted small">{String(p.voterCount)} ballots</span>}
              </p>
            </div>
          );
        })
      )}
    </div>
  );
}

// ------------------------------------------------------------ NewProposal

function NewProposal({ onCreated }) {
  const s = getSession();
  const [step, setStep] = useState("form"); // "form" | "review"
  const [kind, setKind] = useState("payout");
  const [recipient, setRecipient] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [details, setDetails] = useState("");
  const [amount, setAmount] = useState("");
  const [tokenIn, setTokenIn] = useState(ADDR.usdx);
  const [tokenOut, setTokenOut] = useState(ADDR.gld);
  const [revealTallies, setRevealTallies] = useState(false);
  const [busy, setBusy] = useState(false);
  const [threshold, setThreshold] = useState(null);
  const [myWeight, setMyWeight] = useState(null);
  const [minPeriod, setMinPeriod] = useState(null);
  const [maxPeriod, setMaxPeriod] = useState(null);
  const [duration, setDuration] = useState(900); // 15 min default, adjusted once real bounds load
  const [resolvedRecipient, setResolvedRecipient] = useState(null);

  useEffect(() => {
    Promise.all([
      s.governor.proposalThreshold(),
      s.votes.getVotes(s.address),
      s.governor.minVotingPeriod(),
      s.governor.maxVotingPeriod(),
    ]).then(([t, w, mn, mx]) => {
      setThreshold(t);
      setMyWeight(w);
      setMinPeriod(Number(mn));
      setMaxPeriod(Number(mx));
      setDuration((d) => Math.min(Math.max(d, Number(mn)), Number(mx)));
    }).catch(() => {});
  }, []);

  const durationLabel = {
    900: "15 minutes", 3600: "1 hour", 86400: "1 day", 259200: "3 days", 604800: "7 days",
  }[duration] || `${Math.round(duration / 60)} minutes`;

  async function goReview() {
    if (!title.trim()) return toast("Add a title.", "err");
    let wei;
    try {
      wei = parseEther(amount);
      if (wei <= 0n) throw new Error();
    } catch {
      return toast("Amount must be a positive number.", "err");
    }
    if (kind === "payout") {
      const r = await resolveInput(recipient);
      if (!r) return toast("Recipient isn't a valid address or a known username.", "err");
      setResolvedRecipient(r);
    } else {
      if (!isAddress(tokenIn) || !isAddress(tokenOut)) return toast("Token addresses missing or invalid.", "err");
    }
    setStep("review");
  }

  async function submit() {
    const description = details.trim()
      ? `[${category}] ${title.trim()}\n\n${details.trim()}`
      : `[${category}] ${title.trim()}`;
    let wei;
    try { wei = parseEther(amount); } catch { return; }

    setBusy(true);
    try {
      toast("Encrypting the amount in your browser…");
      const { handle, handleProof } = await encryptUint256(wei, ADDR.governor);
      toast("Submitting proposal. The chain only ever sees the handle…");
      const tx =
        kind === "payout"
          ? await s.governor.propose(resolvedRecipient, description, revealTallies, duration, handle, handleProof)
          : await s.governor.proposeSwap(description, revealTallies, duration, tokenIn, tokenOut, handle, handleProof);
      await tx.wait();
      toast(kind === "payout" ? "Proposal created. Amount is sealed." : "Swap proposal created. Amount sealed until execution.", "ok");
      onCreated();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy(false);
    }
  }

  if (step === "review") {
    return (
      <div>
        <div className="field-hint" style={{ marginBottom: 16 }}>
          Nothing has been signed yet. This is exactly what will be submitted.
        </div>
        <div className="card" style={{ margin: "0 0 16px" }}>
          <div className="kv-label">{kind === "payout" ? "Payout" : "Treasury swap"} <span className="chip chip-category">{category}</span></div>
          <h3 style={{ margin: "6px 0 4px", fontSize: 20 }}>{title}</h3>
          {details && <p className="card-desc" style={{ whiteSpace: "pre-wrap" }}>{details}</p>}
        </div>
        <div className="grid2" style={{ marginBottom: 16 }}>
          {kind === "payout" ? (
            <div className="kv"><div className="kv-label">Recipient</div><div className="kv-value">{short(resolvedRecipient)}</div></div>
          ) : (
            <>
              <div className="kv"><div className="kv-label">Token in</div><div className="kv-value">{short(tokenIn)}</div></div>
              <div className="kv"><div className="kv-label">Token out</div><div className="kv-value">{short(tokenOut)}</div></div>
            </>
          )}
          <div className="kv"><div className="kv-label">Amount, will be encrypted</div><div className="kv-value">{amount} {kind === "payout" ? "cUSD" : "token-in units"}</div></div>
          <div className="kv"><div className="kv-label">Voting duration</div><div className="kv-value">{durationLabel}</div></div>
          <div className="kv"><div className="kv-label">Tally reveal</div><div className="kv-value">{revealTallies ? "On, publicly revealed after finalize" : "Off, result-only"}</div></div>
        </div>
        <div className="btn-row">
          <button className="btn-ghost" onClick={() => setStep("form")} disabled={busy}>Back and edit</button>
          <button className="btn" onClick={submit} disabled={busy}>
            {busy ? <span className="spin" /> : null}Confirm and create
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {threshold !== null && (
        myWeight >= threshold ? (
          <div className="field-hint" style={{ marginBottom: 14 }}>
            Requires {formatEther(threshold)} UMV to propose, you have {formatEther(myWeight)}.
          </div>
        ) : (
          <div className="notice warn" style={{ marginBottom: 14 }}>
            Requires {formatEther(threshold)} UMV to create a proposal, you have {formatEther(myWeight)}.
            Claim and self-delegate more weight on the Dashboard first.
          </div>
        )
      )}
      <div className="tabs" style={{ padding: 0, border: "none", marginBottom: 16, position: "static", background: "transparent" }}>
        <button className={"tab" + (kind === "payout" ? " on" : "")} onClick={() => setKind("payout")}>Payout</button>
        <button className={"tab" + (kind === "swap" ? " on" : "")} onClick={() => setKind("swap")}>Treasury swap</button>
      </div>
      {kind === "payout" ? (
        <div className="field">
          <label>Recipient</label>
          <input type="text" placeholder="0x… or username" value={recipient} onChange={(e) => setRecipient(e.target.value.trim())} />
        </div>
      ) : (
        <div className="grid2">
          <div className="field">
            <label>Token in (sell)</label>
            <input type="text" placeholder="0x…" value={tokenIn} onChange={(e) => setTokenIn(e.target.value.trim())} />
          </div>
          <div className="field">
            <label>Token out (buy)</label>
            <input type="text" placeholder="0x…" value={tokenOut} onChange={(e) => setTokenOut(e.target.value.trim())} />
          </div>
        </div>
      )}
      <div className="field">
        <label>Category</label>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="field">
        <label>Title</label>
        <input type="text" placeholder="Security audit grant: Nox integration review" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label>Details (optional)</label>
        <textarea placeholder="More context for anyone deciding how to vote." value={details} onChange={(e) => setDetails(e.target.value)} />
      </div>
      <div className="field">
        <label>Amount ({kind === "payout" ? "cUSD" : "token-in units"}), will be encrypted</label>
        <input type="number" min="0" step="any" placeholder={kind === "payout" ? "1234" : "5000"} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <div className="field-hint">
          {kind === "payout"
            ? "Nobody but the recipient (and auditor) will ever see this number."
            : "Sealed through the entire voting window. Only unsealed at execution, if the proposal passes."}
        </div>
      </div>
      <div className="field">
        <label>Voting duration</label>
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
          {[
            [900, "15 minutes"],
            [3600, "1 hour"],
            [86400, "1 day"],
            [259200, "3 days"],
            [604800, "7 days"],
          ]
            .filter(([secs]) => minPeriod === null || (secs >= minPeriod && secs <= maxPeriod))
            .map(([secs, label]) => (
              <option key={secs} value={secs}>{label}</option>
            ))}
        </select>
        <div className="field-hint">
          {minPeriod !== null
            ? `Bounded on-chain: ${minPeriod / 60} minutes to ${Math.round(maxPeriod / 86400)} days.`
            : "Loading allowed range…"}
        </div>
      </div>
      <div className="field toggle-row">
        <input id="rt" type="checkbox" checked={revealTallies} onChange={(e) => setRevealTallies(e.target.checked)} />
        <label htmlFor="rt" style={{ margin: 0 }}>Reveal exact tallies after the vote closes</label>
      </div>
      <div className="field-hint" style={{ marginTop: -8, marginBottom: 14 }}>
        Off = result-only disclosure: the world learns passed or defeated, never the counts.
      </div>
      <button className="btn" onClick={goReview} disabled={threshold !== null && myWeight < threshold}>
        Review proposal
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- Treasury

function Treasury() {
  const s = getSession();
  const [govBalance, setGovBalance] = useState(null);
  const [myBalance, setMyBalance] = useState(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [swapBalances, setSwapBalances] = useState(null);

  useEffect(() => {
    (async () => {
      if (!ADDR.usdx || !ADDR.gld) return;
      const usdx = new Contract(ADDR.usdx, ERC20_ABI, s.signer);
      const gld = new Contract(ADDR.gld, ERC20_ABI, s.signer);
      const [usdxBal, gldBal] = await Promise.all([
        usdx.balanceOf(ADDR.governor),
        gld.balanceOf(ADDR.governor),
      ]);
      setSwapBalances({ usdx: formatEther(usdxBal), gld: formatEther(gldBal) });
    })().catch(() => {});
  }, []);

  async function decryptMine() {
    setBusy("mine");
    setNote("");
    try {
      const handle = await s.cusd.confidentialBalanceOf(s.address);
      if (handle === ZERO_HANDLE) {
        setNote("You have no cUSD balance handle yet. Receive a payout first.");
        return;
      }
      const { value } = await decryptWithRetry(handle, (i, n) => setNote(`Gateway indexing, retry ${i}/${n}…`));
      setMyBalance(formatEther(value) + " cUSD");
      setNote("");
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
    }
  }

  async function tryDecryptTreasury() {
    setBusy("gov");
    setNote("");
    try {
      const handle = await s.cusd.confidentialBalanceOf(ADDR.governor);
      const { value } = await decryptWithRetry(handle);
      setGovBalance(formatEther(value) + " cUSD");
    } catch (e) {
      setNote("Denied, as designed: the treasury balance handle is viewable only by the governor contract itself. Even DAO members cannot read the pot.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div style={{ maxWidth: 640 }} className="tabpane">
      <h1 className="page-title">Treasury</h1>
      <p className="page-sub">
        The DAO holds two kinds of treasury asset: confidential cUSD for private payouts,
        and plain USDX for swaps, where privacy comes from the sealed proposal amount,
        not the asset itself.
      </p>
      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 12 }}>Confidential (cUSD)</h3>
        <div className="kv">
          <div className="kv-label">DAO treasury balance ({short(ADDR.governor)})</div>
          <Redacted label="encrypted" value={govBalance} onDecrypt={tryDecryptTreasury} busy={busy === "gov"} />
          <div className="field-hint">Try it. The denial is the feature.</div>
        </div>
        <div className="kv" style={{ marginTop: 20 }}>
          <div className="kv-label">Your cUSD balance</div>
          <Redacted label="encrypted" value={myBalance} onDecrypt={decryptMine} busy={busy === "mine"} />
          <div className="field-hint">Only your wallet holds viewer clearance on your own balance.</div>
        </div>
        {note && <div className="notice">{note}</div>}
      </div>

      {swapBalances && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Swap treasury (plain, decision stays private)</h3>
          <div className="grid2">
            <div className="kv"><div className="kv-label">USDX balance</div><div className="kv-value">{swapBalances.usdx} USDX</div></div>
            <div className="kv"><div className="kv-label">GLD balance</div><div className="kv-value">{swapBalances.gld} GLD</div></div>
          </div>
          <div className="field-hint" style={{ marginTop: 10 }}>
            These balances are public. That's fine. What stays sealed is the swap
            <em> decision</em>: how much a passed proposal will trade, hidden until execution.
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------- AuditorSettings

function AuditorSettings() {
  const s = getSession();
  const [auditor, setAuditor] = useState(null);
  const [admin, setAdmin] = useState(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const [a, ad] = await Promise.all([s.governor.auditor(), s.governor.admin()]);
      setAuditor(a);
      setAdmin(ad);
    })().catch((e) => toast(errMsg(e), "err"));
  }, []);

  const isAdmin = admin && admin.toLowerCase() === s.address.toLowerCase();
  const none = auditor === "0x0000000000000000000000000000000000000000";

  async function save() {
    const resolved = await resolveInput(input);
    if (!resolved) return toast("Not a valid address or a known username.", "err");
    setBusy(true);
    try {
      const tx = await s.governor.setAuditor(resolved);
      await tx.wait();
      toast("Auditor updated. Applies to proposals created from now on.", "ok");
      setAuditor(resolved);
      setInput("");
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ maxWidth: 560 }} className="tabpane">
      <h1 className="page-title">Auditor</h1>
      <p className="page-sub">
        Selective disclosure: payout amounts stay private to the public, but the DAO can
        designate one compliance auditor with standing clearance to read them.
        Private to the world, transparent to the regulator.
      </p>
      <div className="card">
        <div className="kv">
          <div className="kv-label">Current auditor</div>
          <div className="kv-value">{auditor === null ? "…" : none ? "none designated" : auditor}</div>
        </div>
        {isAdmin ? (
          <>
            <div className="field">
              <label>Set auditor address</label>
              <input type="text" placeholder="0x… or username" value={input} onChange={(e) => setInput(e.target.value.trim())} />
              <div className="field-hint">
                Applies to proposals created after the change. Clearance is per-handle, never retroactive.
              </div>
            </div>
            <button className="btn" onClick={save} disabled={busy}>
              {busy ? <span className="spin" /> : null}Save auditor
            </button>
          </>
        ) : (
          <div className="notice">Only the governor admin ({admin ? short(admin) : "…"}) can change the auditor.</div>
        )}
      </div>
    </div>
  );
}
