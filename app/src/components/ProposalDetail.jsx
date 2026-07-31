import React, { useEffect, useState } from "react";
import { formatEther, isAddress } from "ethers";
import { getSession, publicDecryptWithRetry, decryptWithRetry, encryptUint256 } from "../lib/nox";
import { ADDR, STATE_NAMES, STATE_CHIPS, VOTE_FOR, VOTE_AGAINST, VOTE_ABSTAIN, KIND_SWAP, EVENT_LOOKBACK_BLOCKS } from "../lib/contracts";
import { Redacted, StateChip, Countdown, toast, short, errMsg, splitProposalText, parseCategory } from "./ui";
import StatusTimeline from "./StatusTimeline";
import { resolveInput, queryLogsChunked } from "../lib/events";

// Proposal detail: the split panel is the heart of the demo, the public
// record (what any block explorer sees) beside your clearance-gated view.
// Handles both proposal kinds: Payout (confidential ERC-7984 transfer) and
// Swap (amountIn sealed through the entire vote window, revealed only at
// execution, then routed through the unmodified Uniswap router).

export default function ProposalDetail({ id, onBack, refreshKey, bumpRefresh }) {
  const s = getSession();
  const [p, setP] = useState(null);
  const [state, setState] = useState(0);
  const [handles, setHandles] = useState(null);
  const [voted, setVoted] = useState(false);
  const [myWeight, setMyWeight] = useState(null); // real weight AT THIS PROPOSAL'S snapshot, not current
  const [currentWeight, setCurrentWeight] = useState(null); // live weight, for contrast in the message
  const [snapshotBlock, setSnapshotBlock] = useState(null);
  const [auditor, setAuditor] = useState(null);

  const [amountView, setAmountView] = useState(null);
  const [forView, setForView] = useState(null);
  const [againstView, setAgainstView] = useState(null);
  const [abstainView, setAbstainView] = useState(null);
  const [busy, setBusy] = useState("");
  const [retryNote, setRetryNote] = useState("");
  const [shareInput, setShareInput] = useState("");
  const [tick, setTick] = useState(0);
  const [quorum, setQuorum] = useState(null);

  useEffect(() => {
    s.governor.quorumVotes().then((q) => setQuorum(formatEther(q))).catch(() => {});
  }, []);

  // Heartbeat: re-render every second so time-gated actions (Finalize
  // becoming available the moment voting closes) stay in sync with the
  // on-screen countdown, instead of only updating on the next data reload.
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  async function load() {
    const [prop, st, h, hv, aud, live] = await Promise.all([
      s.governor.getProposal(id),
      s.governor.state(id),
      s.governor.getHandles(id),
      s.governor.hasVoted(id, s.address),
      s.governor.auditor(),
      s.votes.getVotes(s.address),
    ]);
    setP(prop);
    setState(Number(st));
    setHandles(h);
    setVoted(hv);
    setAuditor(aud);
    setCurrentWeight(live);

    // Find this proposal's real creation block from its own event, then
    // read the exact same historical checkpoint the contract itself
    // checks, rather than guessing from live weight. This is the only
    // way to give an accurate, proposal-specific answer instead of a
    // generic rule explanation.
    try {
      const latest = await s.provider.getBlockNumber();
      const from = Math.max(0, latest - EVENT_LOOKBACK_BLOCKS);
      const logs = await queryLogsChunked(s.governor, s.governor.filters.ProposalCreated(id), from, latest);
      if (logs[0]) {
        const snap = logs[0].blockNumber - 1;
        setSnapshotBlock(snap);
        const historical = await s.votes.getPastVotes(s.address, snap);
        setMyWeight(historical);
      } else {
        setMyWeight(null); // outside lookback window, can't determine precisely
      }
    } catch {
      setMyWeight(null);
    }
  }

  useEffect(() => {
    load().catch((e) => toast(errMsg(e), "err"));
  }, [id, refreshKey]);

  if (!p) return <div className="muted">Loading proposal…</div>;

  const isSwap = Number(p.kind) === KIND_SWAP;
  const isRecipient = !isSwap && p.recipient.toLowerCase() === s.address.toLowerCase();
  const isProposer = p.proposer.toLowerCase() === s.address.toLowerCase();
  const isAuditor = auditor && auditor.toLowerCase() === s.address.toLowerCase();
  const amountClearance = isRecipient
    ? "cleared: recipient"
    : isAuditor
    ? "cleared: auditor"
    : null;
  const votingOpen = state === 0 && Math.floor(Date.now() / 1000) <= Number(p.voteEnd);
  const votingClosed = Math.floor(Date.now() / 1000) > Number(p.voteEnd);

  const onRetryNote = (i, n) => setRetryNote(`Gateway still indexing, retry ${i}/${n}…`);

  async function vote(choice, label) {
    setBusy("vote");
    try {
      toast(`Encrypting your ${label} ballot locally…`);
      const { handle, handleProof } = await encryptUint256(choice, ADDR.governor);
      toast("Submitting encrypted ballot…");
      const tx = await s.governor.castVote(id, handle, handleProof);
      await tx.wait();
      toast("Ballot recorded. Your choice stays encrypted.", "ok");
      bumpRefresh();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
    }
  }

  async function cancelProposal() {
    setBusy("cancel");
    try {
      const tx = await s.governor.cancel(id);
      await tx.wait();
      toast("Proposal withdrawn.", "ok");
      bumpRefresh();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
    }
  }

  async function finalize() {
    setBusy("finalize");
    try {
      toast("Computing encrypted verdict on-chain…");
      const tx = await s.governor.finalize(id);
      await tx.wait();
      toast("Finalized. Verdict is ready for public reveal.", "ok");
      bumpRefresh();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
    }
  }

  async function settle() {
    setBusy("settle");
    setRetryNote("");
    try {
      toast("Fetching verdict proof from the Nox KMS…");
      const { decryptionProof } = await publicDecryptWithRetry(handles.verdict, onRetryNote);
      toast("Publishing result with on-chain proof verification…");
      const tx = await s.governor.settle(id, decryptionProof);
      await tx.wait();
      toast(
        isSwap
          ? "Result published. If passed, the swap amount is now sealed-until-execution → unsealing."
          : "Result published. Proof verified by the contract.",
        "ok"
      );
      bumpRefresh();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
      setRetryNote("");
    }
  }

  async function execute() {
    setBusy("execute");
    try {
      toast("Executing confidential payout…");
      const tx = await s.governor.execute(id);
      await tx.wait();
      toast("Paid. Amount remains encrypted. Only the recipient can read it.", "ok");
      bumpRefresh();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
    }
  }

  async function executeSwap() {
    setBusy("execute");
    setRetryNote("");
    try {
      toast("Fetching the swap-amount decryption proof (sealed until now)…");
      const { value, decryptionProof } = await publicDecryptWithRetry(handles.amount, onRetryNote);
      toast(`Amount unsealed: ${formatEther(value)}. Routing through Uniswap…`);
      const tx = await s.governor.executeSwap(id, decryptionProof);
      await tx.wait();
      toast("Swap executed through the unmodified Uniswap router.", "ok");
      bumpRefresh();
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
      setRetryNote("");
    }
  }

  async function decryptAmount() {
    setBusy("amount");
    setRetryNote("");
    try {
      const { value } = await decryptWithRetry(handles.amount, onRetryNote);
      setAmountView(formatEther(value) + (isSwap ? " tokenIn" : " cUSD"));
    } catch (e) {
      toast("Not cleared: " + errMsg(e), "err");
    } finally {
      setBusy("");
      setRetryNote("");
    }
  }

  async function decryptTallies() {
    setBusy("tallies");
    setRetryNote("");
    try {
      const f = await publicDecryptWithRetry(handles.forTally, onRetryNote);
      const a = await publicDecryptWithRetry(handles.againstTally, onRetryNote);
      const ab = await publicDecryptWithRetry(handles.abstainTally, onRetryNote);
      setForView(formatEther(f.value) + " UMV");
      setAgainstView(formatEther(a.value) + " UMV");
      setAbstainView(formatEther(ab.value) + " UMV");
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
      setRetryNote("");
    }
  }

  async function shareClearance() {
    const resolved = await resolveInput(shareInput);
    if (!resolved) return toast("Not a valid address or a known username.", "err");
    setBusy("share");
    try {
      const tx = await s.governor.shareAmountClearance(id, resolved);
      await tx.wait();
      toast(`Clearance granted to ${short(resolved)}.`, "ok");
      setShareInput("");
    } catch (e) {
      toast(errMsg(e), "err");
    } finally {
      setBusy("");
    }
  }

  const canCancel = isProposer && state === 0 && !p.canceled;

  return (
    <div>
      <button className="btn-ghost" onClick={onBack}>← All proposals</button>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-row">
          <h2 className="card-title" style={{ fontSize: 20 }}>
            #{String(id)}: {parseCategory(splitProposalText(p.description).title).title}{" "}
            {parseCategory(splitProposalText(p.description).title).category && (
              <span className="chip chip-category" style={{ marginLeft: 6 }}>
                {parseCategory(splitProposalText(p.description).title).category}
              </span>
            )}{" "}
            <span className="chip chip-public" style={{ marginLeft: 6 }}>
              {isSwap ? "swap" : "payout"}
            </span>
          </h2>
          <span style={{ flex: 1 }} />
          <StateChip state={state} names={STATE_NAMES} classes={STATE_CHIPS} />
        </div>
        {splitProposalText(p.description).body && (
          <p className="card-desc" style={{ whiteSpace: "pre-wrap" }}>
            {splitProposalText(p.description).body}
          </p>
        )}
        <p className="card-desc">
          Proposed by <span className="mono">{short(p.proposer)}</span>{" "}
          {isSwap ? (
            <>
              · swaps <span className="mono">{short(p.tokenIn)}</span> →{" "}
              <span className="mono">{short(p.tokenOut)}</span>
            </>
          ) : (
            <>
              · pays <span className="mono">{short(p.recipient)}</span>
            </>
          )}{" "}
          · {votingOpen ? <Countdown until={Number(p.voteEnd)} /> : <span className="muted small">voting closed</span>}
          {" · "}
          <span className="muted small">{String(p.voterCount)} ballot{Number(p.voterCount) === 1 ? "" : "s"} cast</span>
        </p>
        {quorum && (
          <div className="quorum-line">
            <span>{String(p.voterCount)} ballot{Number(p.voterCount) === 1 ? "" : "s"} cast toward quorum · weight sealed until reveal</span>
            <span className="mono">{quorum} UMV required</span>
          </div>
        )}
        <div style={{ marginTop: 18 }}>
          <StatusTimeline id={id} state={state} isSwap={isSwap} />
        </div>
      </div>

      {/* --------------------------------------------------- vote, front and center */}
      {votingOpen && !voted && myWeight !== null && myWeight === 0n && (
        <div className="notice warn">
          This wallet has 0 UMV as of block #{snapshotBlock} (when this proposal was
          created){currentWeight !== null && currentWeight > 0n
            ? `, even though it holds ${formatEther(currentWeight)} UMV right now. Voting
               weight is locked in at each proposal's own creation block, gaining weight
               afterward doesn't apply to a proposal that already existed.`
            : ". Claim UMV and self-delegate on the Dashboard first."}{" "}
          Vote on a proposal created after you gained weight instead.
        </div>
      )}
      {votingOpen && !voted && myWeight !== null && myWeight > 0n && (
        <div className="card" style={{ borderColor: "var(--violet)" }}>
          <h3 className="card-title">Cast your ballot</h3>
          <p className="card-desc">Encrypted client-side before it ever reaches the chain.</p>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn" onClick={() => vote(VOTE_FOR, "FOR")} disabled={Boolean(busy)}>
              {busy === "vote" ? <span className="spin" /> : null}Vote FOR
            </button>
            <button className="btn-ghost" onClick={() => vote(VOTE_AGAINST, "AGAINST")} disabled={Boolean(busy)}>
              Vote AGAINST
            </button>
            <button className="btn-ghost" onClick={() => vote(VOTE_ABSTAIN, "ABSTAIN")} disabled={Boolean(busy)}>
              Abstain
            </button>
          </div>
        </div>
      )}
      {votingOpen && voted && (
        <div className="notice">Your encrypted ballot is in. Nobody, including this app, can see which way you voted.</div>
      )}

      {/* ------------------------------------------------ split panel */}
      <div className="split">
        <div className="split-col public">
          <div className="split-head">
            Public record <span className="chip chip-public">what everyone sees</span>
          </div>
          <div className="kv">
            <div className="kv-label">{isSwap ? "Swap amount (sealed until execution)" : "Payout amount"}</div>
            <Redacted label="encrypted" value={null} />
          </div>
          <div className="kv">
            <div className="kv-label">Individual ballots</div>
            <Redacted label="never revealed" value={null} />
          </div>
          <div className="kv">
            <div className="kv-label">Tallies (for / against / abstain)</div>
            {p.revealTallies ? (
              state >= 1 ? (
                <span className="muted small">revealed after finalize (proposer opted in)</span>
              ) : (
                <Redacted label="sealed until finalize" value={null} />
              )
            ) : (
              <Redacted label="never revealed" value={null} />
            )}
          </div>
          <div className="kv">
            <div className="kv-label">Result</div>
            {state >= 2 && state !== 5 ? (
              <span className="revealed">{p.passed ? "PASSED" : "DEFEATED"}</span>
            ) : p.canceled ? (
              <span className="muted">withdrawn by proposer</span>
            ) : (
              <Redacted label="pending" value={null} />
            )}
          </div>
          <div className="kv">
            <div className="kv-label">Amount handle (on-chain)</div>
            <div className="kv-value muted">{handles ? handles.amount : ""}</div>
          </div>
        </div>

        <div className="split-col">
          <div className="split-head">
            Your view{" "}
            {amountClearance ? (
              <span className="chip chip-cleared">{amountClearance}</span>
            ) : (
              <span className="chip chip-public">no known clearance, try anyway</span>
            )}
          </div>
          <div className="kv">
            <div className="kv-label">{isSwap ? "Swap amount" : "Payout amount"}</div>
            <Redacted
              label="encrypted"
              value={amountView}
              onDecrypt={decryptAmount}
              canTry={true}
              busy={busy === "amount"}
            />
            {!amountClearance && (
              <div className="field-hint">
                Clearance can come from being the recipient, the designated auditor, or a direct
                grant via "Share amount clearance", the frontend can't know that in advance, only
                the Nox ACL can, so Decrypt is always worth trying.
              </div>
            )}
          </div>
          {p.revealTallies && state >= 1 && (
            <div className="kv">
              <div className="kv-label">Tallies (publicly revealed)</div>
              {forView ? (
                <div>
                  <div className="revealed">for: {forView}</div>
                  <div className="revealed" style={{ marginTop: 6 }}>against: {againstView}</div>
                  <div className="revealed" style={{ marginTop: 6 }}>abstain: {abstainView}</div>
                </div>
              ) : (
                <Redacted label="fetch reveal" value={null} onDecrypt={decryptTallies} busy={busy === "tallies"} />
              )}
            </div>
          )}
          {retryNote && <div className="notice warn">{retryNote}</div>}

          {/* -------------------------------------------- clearance sharing */}
          {(isProposer || isRecipient) && (
            <div className="kv" style={{ marginTop: 18 }}>
              <div className="kv-label">Share amount clearance</div>
              <div className="btn-row">
                <input
                  type="text"
                  placeholder="0x… or username (council member, auditor, co-signer)"
                  value={shareInput}
                  onChange={(e) => setShareInput(e.target.value.trim())}
                  style={{ flex: 1, minWidth: 200, border: "1px solid var(--line)", borderRadius: 6, padding: "8px 10px", fontFamily: "var(--font-mono)", fontSize: 12 }}
                />
                <button className="btn-ghost" onClick={shareClearance} disabled={busy === "share"}>
                  {busy === "share" ? <span className="spin dark" /> : null}Grant
                </button>
              </div>
              <div className="field-hint">User-controlled selective disclosure: extend read access to anyone, any time.</div>
            </div>
          )}
          {!isProposer && !isRecipient && (
            <div className="field-hint" style={{ marginTop: 18 }}>
              Only the proposer or recipient can share amount clearance on this proposal.
            </div>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ privacy budget */}
      <div className="card" style={{ marginTop: 16 }}>
        <h3 className="card-title">Who can read the amount</h3>
        <div className="budget">
          <div className="budget-bar">
            <div className="budget-seg bseg-encrypted" title="Sealed to everyone else" />
            {!isSwap && <div className="budget-seg bseg-recipient" title="Recipient clearance" />}
            {auditor && auditor !== "0x0000000000000000000000000000000000000000" && (
              <div className="budget-seg bseg-auditor" title="Auditor clearance" />
            )}
            {isSwap && state >= 3 && <div className="budget-seg bseg-public" title="Publicly decryptable since settle" />}
          </div>
          <div className="budget-legend">
            <span><i style={{ background: "var(--umbra)" }} /> sealed to the world</span>
            {!isSwap && <span><i style={{ background: "var(--violet)" }} /> recipient</span>}
            {auditor && auditor !== "0x0000000000000000000000000000000000000000" && (
              <span><i style={{ background: "#8d7ce0" }} /> auditor</span>
            )}
            {isSwap && (
              <span><i style={{ background: "var(--verified)" }} /> {state >= 3 ? "public since settle (execution unseal)" : "public only at execution, if passed"}</span>
            )}
          </div>
          <div className="field-hint" style={{ marginTop: 8 }}>
            Clearance is a per-handle permission on the Nox ACL, not a UI setting.
            {!isSwap && " Sharing clearance below extends this bar in real time."}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------ lifecycle actions */}
      <div className="card" style={{ marginTop: 16 }}>
        <h3 className="card-title">Actions</h3>
        <div className="btn-row" style={{ marginTop: 12 }}>
          {canCancel && (
            <button className="btn-ghost" onClick={cancelProposal} disabled={Boolean(busy)}>
              {busy === "cancel" ? <span className="spin dark" /> : null}Withdraw proposal
            </button>
          )}
          {state === 0 && votingClosed && !p.canceled && (
            <button className="btn" onClick={finalize} disabled={Boolean(busy)}>
              {busy === "finalize" ? <span className="spin" /> : null}Finalize: compute encrypted verdict
            </button>
          )}
          {state === 1 && (
            <button className="btn" onClick={settle} disabled={Boolean(busy)}>
              {busy === "settle" ? <span className="spin" /> : null}Publish result (proof-verified)
            </button>
          )}
          {state === 3 && !isSwap && (
            <button className="btn" onClick={execute} disabled={Boolean(busy)}>
              {busy === "execute" ? <span className="spin" /> : null}Execute confidential payout
            </button>
          )}
          {state === 3 && isSwap && (
            <button className="btn" onClick={executeSwap} disabled={Boolean(busy)}>
              {busy === "execute" ? <span className="spin" /> : null}Unseal amount &amp; execute swap on Uniswap
            </button>
          )}
          {state === 2 && <span className="muted">Defeated. Nothing to execute.</span>}
          {state === 4 && !isSwap && <span className="revealed">Executed. Payout delivered, amount still encrypted.</span>}
          {state === 4 && isSwap && <span className="revealed">Swap executed on Uniswap. Amount was sealed through the entire vote.</span>}
          {state === 5 && <span className="muted">Withdrawn by the proposer before finalize.</span>}
        </div>
      </div>
    </div>
  );
}
