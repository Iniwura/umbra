import React, { useState } from "react";

// First-run walkthrough. Skippable, reopenable from the header help icon.
// Persisted in localStorage (fine here: this is a standalone Vite app).

const STEPS = [
  {
    label: "Step 1 of 4",
    title: "Your ballot is encrypted before it leaves your browser",
    body: "When you vote, your choice (for, against, or abstain) is encrypted locally by the Nox SDK. The chain receives only an opaque handle. Even this app never sees your choice.",
    visual: (
      <span className="redacted-bar" style={{ minWidth: 200 }}>
        <span>your ballot</span>
      </span>
    ),
  },
  {
    label: "Step 2 of 4",
    title: "Tallies are computed blind",
    body: "Inside a trusted execution environment, your weight is added to the right tally without any plaintext branch ever observing which one. The running counts themselves stay encrypted.",
    visual: (
      <div style={{ display: "flex", gap: 10 }}>
        <span className="redacted-bar" style={{ minWidth: 90 }}><span>for</span></span>
        <span className="redacted-bar" style={{ minWidth: 90 }}><span>against</span></span>
        <span className="redacted-bar" style={{ minWidth: 90 }}><span>abstain</span></span>
      </div>
    ),
  },
  {
    label: "Step 3 of 4",
    title: "Only the outcome is revealed",
    body: "After voting closes, quorum and majority are checked in encrypted arithmetic and one bit goes public: passed or defeated, verified on-chain with a decryption proof. Counts stay sealed unless the proposer opted to reveal them.",
    visual: <span className="revealed">PASSED</span>,
  },
  {
    label: "Step 4 of 4",
    title: "Execution is confidential too",
    body: "Payouts move as encrypted ERC-7984 transfers only the recipient can read. Treasury swaps stay sealed through the whole vote and unseal only inside the execution transaction itself, too late to front-run.",
    visual: (
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <span className="redacted-bar" style={{ minWidth: 110 }}><span>amount</span></span>
        <span style={{ color: "var(--ink-faint)" }}>→</span>
        <span className="revealed">delivered</span>
      </div>
    ),
  },
];

export default function Onboarding({ onDone }) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  function finish() {
    try { localStorage.setItem("umbra_onboarded", "1"); } catch {}
    onDone();
  }

  return (
    <div className="onb-veil" onClick={finish}>
      <div className="onb" onClick={(e) => e.stopPropagation()}>
        <div className="onb-step-label">{step.label}</div>
        <h2>{step.title}</h2>
        <div className="onb-dots">
          {STEPS.map((_, d) => <i key={d} className={d <= i ? "on" : ""} />)}
        </div>
        <div className="onb-visual">{step.visual}</div>
        <p>{step.body}</p>
        <div className="btn-row" style={{ marginTop: 18 }}>
          <button className="btn" onClick={() => (last ? finish() : setI(i + 1))}>
            {last ? "Enter UMBRA" : "Next"}
          </button>
          {!last && (
            <button className="btn-ghost" onClick={finish}>Skip</button>
          )}
          {i > 0 && (
            <button className="btn-ghost" onClick={() => setI(i - 1)}>Back</button>
          )}
        </div>
      </div>
    </div>
  );
}
