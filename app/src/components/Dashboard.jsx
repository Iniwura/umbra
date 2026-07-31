import React, { useEffect, useState } from "react";
import { formatEther, Contract } from "ethers";
import { getSession, decryptWithRetry, ZERO_HANDLE } from "../lib/nox";
import { ADDR, ERC20_ABI, STATE_NAMES, STATE_CHIPS } from "../lib/contracts";
import { fetchActivity, timeAgo } from "../lib/events";
import { Redacted, StateChip, Countdown, toast, short, errMsg, CountUp, splitProposalText, parseCategory } from "./ui";

export default function Dashboard({ proposals, loadError, onRetry, onOpen, onGoTab }) {
  const s = getSession();
  const [votes, setVotes] = useState(null);
  const [delegatee, setDelegatee] = useState(null);
  const [busy, setBusy] = useState("");
  const [myBalance, setMyBalance] = useState(null);
  const [swapBalances, setSwapBalances] = useState(null);
  const [recent, setRecent] = useState(null);
  const [claimed, setClaimed] = useState(null);

  async function load() {
    const [v, d, c] = await Promise.all([
      s.votes.getVotes(s.address),
      s.votes.delegates(s.address),
      s.votes.hasClaimedFaucet(s.address).catch(() => false),
    ]);
    setVotes(formatEther(v));
    setDelegatee(d);
    setClaimed(c);
    if (ADDR.usdx && ADDR.gld) {
      const usdx = new Contract(ADDR.usdx, ERC20_ABI, s.signer);
      const gld = new Contract(ADDR.gld, ERC20_ABI, s.signer);
      const [ub, gb] = await Promise.all([usdx.balanceOf(ADDR.governor), gld.balanceOf(ADDR.governor)]);
      setSwapBalances({ usdx: formatEther(ub), gld: formatEther(gb) });
    }
  }

  useEffect(() => {
    load().catch((e) => toast(errMsg(e), "err"));
    fetchActivity().then((a) => setRecent(a.slice(0, 4))).catch(() => setRecent([]));
  }, []);

  async function claim() {
    setBusy("faucet");
    try {
      const tx = await s.votes.faucet();
      await tx.wait();
      toast("Claimed 100 UMV.", "ok");
      await load();
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  async function selfDelegate() {
    setBusy("delegate");
    try {
      const tx = await s.votes.delegate(s.address);
      await tx.wait();
      toast("Self-delegated. Your weight counts on future proposals.", "ok");
      await load();
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  async function decryptMine() {
    setBusy("mine");
    try {
      const handle = await s.cusd.confidentialBalanceOf(s.address);
      if (handle === ZERO_HANDLE) { toast("No cUSD balance yet. Receive a payout first."); return; }
      const { value } = await decryptWithRetry(handle);
      setMyBalance(formatEther(value) + " cUSD");
    } catch (e) { toast(errMsg(e), "err"); } finally { setBusy(""); }
  }

  const needsVote = (proposals || []).filter(
    ({ st, p, hasVoted }) => st === 0 && !hasVoted && Math.floor(Date.now() / 1000) <= Number(p.voteEnd)
  );
  const totalBallots = (proposals || []).reduce((sum, { p }) => sum + Number(p.voterCount), 0);
  const myBallotCount = (proposals || []).filter((x) => x.hasVoted).length;
  const needsDelegation = delegatee === "0x0000000000000000000000000000000000000000";

  return (
    <div className="tabpane">
      <h1 className="page-title">Dashboard</h1>
      <p className="page-sub">Everything that needs your attention, in one place.</p>

      {loadError && proposals === null ? (
        <div className="card retry-box">
          <p>Couldn't load your DAO data: {loadError}</p>
          <button className="btn" onClick={onRetry}>Retry</button>
        </div>
      ) : (
      <div className="dash-grid">
        <div className="dash-hero">
          <div>
            <div className="stat-big">
              <CountUp to={proposals ? proposals.length : 0} /> proposals · <CountUp to={totalBallots} /> ballots cast
            </div>
            <div className="stat-label">across the whole DAO, not just you. Live on Sepolia, updates as anyone votes.</div>
          </div>
          <div style={{ marginLeft: "auto", textAlign: "right" }}>
            <div className="stat-mid" style={{ color: "#fff" }}>{votes ?? "…"} UMV</div>
            <div className="stat-label">your active voting weight</div>
            <div className="stat-label" style={{ marginTop: 6 }}>
              you've voted on {myBallotCount} of {proposals ? proposals.length : 0} proposals
            </div>
          </div>
        </div>

        <div className="card" style={{ margin: 0 }}>
          <h3 className="card-title">Needs your vote</h3>
          {needsVote.length === 0 ? (
            <p className="card-desc">Nothing pending. All caught up.</p>
          ) : (
            needsVote.map(({ id, p }) => (
              <div key={id} className="card-row" style={{ marginTop: 12, cursor: "pointer" }} onClick={() => onOpen(id)}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>#{id}: {parseCategory(splitProposalText(p.description).title).title}</span>
                <span style={{ flex: 1 }} />
                <Countdown until={Number(p.voteEnd)} />
              </div>
            ))
          )}
        </div>

        <div className="card" style={{ margin: 0 }}>
          <h3 className="card-title">Voting power</h3>
          <p className="card-desc">
            <strong>UMV</strong> is your governance weight, one claim per wallet, ever
            (enforced on-chain). Claiming doesn't count until you self-delegate.
          </p>
          {needsDelegation && (
            <div className="notice warn" style={{ marginTop: 10 }}>
              You haven't delegated. OZ Votes only counts delegated weight. Self-delegate, then vote on proposals created after that.
            </div>
          )}
          <div className="btn-row" style={{ marginTop: 12 }}>
            {claimed ? (
              <span className="muted small">Already claimed. One claim per wallet.</span>
            ) : (
              <button className="btn" onClick={claim} disabled={Boolean(busy)}>
                {busy === "faucet" ? <span className="spin" /> : null}Claim 100 UMV (once)
              </button>
            )}
            <button className="btn-ghost" onClick={selfDelegate} disabled={Boolean(busy)}>
              {busy === "delegate" ? <span className="spin dark" /> : null}Self-delegate
            </button>
          </div>
        </div>

        <div className="card" style={{ margin: 0 }}>
          <h3 className="card-title">Your confidential balance</h3>
          <p className="card-desc">
            <strong>cUSD</strong> is the DAO's private payout currency. You'll hold some
            once a passed proposal pays you. The amount stays encrypted until you decrypt it.
          </p>
          <div style={{ marginTop: 12 }}>
            <Redacted label="encrypted" value={myBalance} onDecrypt={decryptMine} busy={busy === "mine"} />
          </div>
          <div className="field-hint" style={{ marginTop: 8 }}>Only your wallet holds viewer clearance.</div>
        </div>

        <div className="card" style={{ margin: 0 }}>
          <h3 className="card-title">Swap treasury</h3>
          <p className="card-desc">
            <strong>USDX / GLD</strong> are plain demo tokens for the treasury-swap feature
            only, separate from UMV (voting) and cUSD (payouts). Their balances are public;
            what stays sealed is how much a passed proposal will trade.
          </p>
          {swapBalances ? (
            <div className="grid2" style={{ marginTop: 12 }}>
              <div className="kv"><div className="kv-label">USDX</div><div className="kv-value">{swapBalances.usdx}</div></div>
              <div className="kv"><div className="kv-label">GLD</div><div className="kv-value">{swapBalances.gld}</div></div>
            </div>
          ) : (
            <p className="card-desc">Loading…</p>
          )}
        </div>

        <div className="card" style={{ margin: 0, gridColumn: "1 / -1" }}>
          <div className="card-row">
            <h3 className="card-title">Recent activity</h3>
            <span style={{ flex: 1 }} />
            <button className="btn-ghost" onClick={() => onGoTab("activity")}>View all</button>
          </div>
          {recent === null ? (
            <>
              <div className="skel skel-line" style={{ width: "70%" }} />
              <div className="skel skel-line" style={{ width: "55%" }} />
              <div className="skel skel-line" style={{ width: "60%" }} />
            </>
          ) : recent.length === 0 ? (
            <p className="card-desc">No recent events in the lookback window.</p>
          ) : (
            recent.map((e, i) => (
              <div key={i} className="act-item" style={{ cursor: e.proposalId ? "pointer" : "default" }} onClick={() => e.proposalId && onOpen(e.proposalId)}>
                <div className="act-ico">{e.icon}</div>
                <div className="act-text">{e.text}</div>
                <div className="act-time">{timeAgo(e.time)}</div>
              </div>
            ))
          )}
        </div>
      </div>
      )}
    </div>
  );
}
