import React, { useEffect, useState } from "react";
import { fetchActivity, timeAgo } from "../lib/events";
import { toast, errMsg } from "./ui";

// Full public activity feed. The DAO's process is transparent even while
// its content stays confidential. Every row is a real on-chain event.

export default function Activity({ proposals, onOpen }) {
  const [items, setItems] = useState(null);

  useEffect(() => {
    fetchActivity()
      .then(setItems)
      .catch((e) => { toast(errMsg(e), "err"); setItems([]); });
  }, []);

  const executed = (proposals || []).filter(({ st }) => st === 4).length;
  const voters = items ? new Set(items.filter((e) => e.name === "VoteCast").map((e) => e.args.voter)).size : 0;
  const ballots = items ? items.filter((e) => e.name === "VoteCast").length : 0;

  return (
    <div className="tabpane">
      <h1 className="page-title">Activity</h1>
      <p className="page-sub">
        Transparency of process, confidentiality of content: every step is publicly
        auditable: proposals, ballots cast, verdicts proven, executions, while
        choices and amounts stay sealed.
      </p>

      <div className="card">
        <div className="grid2" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
          <div className="kv"><div className="kv-label">Proposals</div><div className="kv-value">{proposals?.length ?? "…"}</div></div>
          <div className="kv"><div className="kv-label">Executed</div><div className="kv-value">{executed}</div></div>
          <div className="kv"><div className="kv-label">Ballots cast</div><div className="kv-value">{ballots}</div></div>
          <div className="kv"><div className="kv-label">Unique voters</div><div className="kv-value">{voters}</div></div>
        </div>
      </div>

      <div className="card">
        {items === null ? (
          <p className="card-desc">Reading the event log…</p>
        ) : items.length === 0 ? (
          <div className="empty"><div className="big">No events yet</div><p>Create the first proposal to start the record.</p></div>
        ) : (
          items.map((e, i) => (
            <div key={i} className="act-item" style={{ cursor: e.proposalId ? "pointer" : "default" }} onClick={() => e.proposalId && onOpen(e.proposalId)}>
              <div className="act-ico">{e.icon}</div>
              <div className="act-text">
                {e.text}
                <div className="mono muted" style={{ fontSize: 10.5, marginTop: 2 }}>{e.tx.slice(0, 22)}…</div>
              </div>
              <div className="act-time">{timeAgo(e.time)}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
