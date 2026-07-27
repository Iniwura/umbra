import React from "react";

// Governance flow: same visual language as Tempo's connected-node
// diagram (boxes linked by lines, particles flowing along them to show
// movement), rebuilt to show UMBRA's actual pipeline instead of a
// generic payments network.

const NODES = [
  { name: "Voter", sub: "casts a choice", tag: "browser" },
  { name: "Encrypt", sub: "Nox SDK, client-side", tag: "handle+proof", sealed: true },
  { name: "Blind tally", sub: "for / against / abstain", tag: "euint256", sealed: true },
  { name: "Verdict", sub: "quorum + majority", tag: "ebool", sealed: true },
  { name: "Proof verified", sub: "on-chain, trustless", tag: "settle()", open: true },
  { name: "Execute", sub: "payout or sealed swap", tag: "confidential", open: true },
];

export default function GovernanceFlow() {
  return (
    <section className="flow-section">
      <div className="flow-head reveal">
        <h2>Confidential governance, structurally</h2>
        <p>Every step below is a real function call, not a simplified diagram.</p>
      </div>
      <div className="flow-row reveal">
        {NODES.map((n, i) => (
          <React.Fragment key={n.name}>
            <div className="flow-node">
              <div className={"flow-node-box" + (n.sealed ? " sealed" : "") + (n.open ? " open" : "")}>
                <span className="fx">{n.tag}</span>
              </div>
              <div className="flow-node-name">{n.name}</div>
              <div className="flow-node-sub">{n.sub}</div>
            </div>
            {i < NODES.length - 1 && (
              <div className="flow-link">
                <span className="flow-dot" />
                <span className="flow-dot" />
                <span className="flow-dot" />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </section>
  );
}
