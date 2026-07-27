import React, { useEffect, useState } from "react";
import { getSession } from "../lib/nox";
import { timeAgo, queryLogsChunked } from "../lib/events";

// Real lifecycle timeline for a single proposal. Every timestamp comes
// from an actual on-chain event, queried directly for this proposal id.
// Pattern lifted from Tally's proposal "status timeline".

const STAGES = [
  { key: "created", name: "Created", ev: "ProposalCreated" },
  { key: "voting", name: "Voting", ev: null }, // implicit: starts at creation
  { key: "finalized", name: "Finalized", ev: "Finalized" },
  { key: "settled", name: "Settled", ev: "Settled" },
  { key: "done", name: "Executed", ev: "Executed" },
];

export default function StatusTimeline({ id, state, isSwap }) {
  const [times, setTimes] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = getSession();
        const latest = await s.provider.getBlockNumber();
        const from = Math.max(0, latest - 45000);
        const evNames = ["ProposalCreated", "Finalized", "Settled", isSwap ? "SwapExecuted" : "Executed"];
        const results = {};
        for (const name of evNames) {
          const logs = await queryLogsChunked(s.governor, s.governor.filters[name](id), from, latest);
          if (logs[0]) {
            const b = await s.provider.getBlock(logs[0].blockNumber);
            results[name] = b ? Number(b.timestamp) : null;
          }
        }
        if (!cancelled) setTimes(results);
      } catch (e) {
        console.error("UMBRA: status timeline query failed", e);
        if (!cancelled) setTimes({});
      }
    })();
    return () => { cancelled = true; };
  }, [id, state, isSwap]);

  // Contract state 0 (Active) means voting is the CURRENT stage, not
  // Created, Created already happened by the time a proposal exists at
  // all. So the stage index is state + 1, not state directly.
  const doneIndex = state === 5 ? 0 : Math.min(state + 1, STAGES.length - 1);
  const execEvent = isSwap ? "SwapExecuted" : "Executed";

  return (
    <div className="timeline">
      {STAGES.map((stage, i) => {
        const isDone = i <= doneIndex && state !== 5 || (state === 5 && i === 0);
        const isCurrent = i === doneIndex && state !== 4 && state !== 2 && state !== 5;
        const ts =
          stage.key === "created" ? times?.ProposalCreated :
          stage.key === "finalized" ? times?.Finalized :
          stage.key === "settled" ? times?.Settled :
          stage.key === "done" ? times?.[execEvent] :
          null;
        return (
          <div key={stage.key} className={"tl-step" + (isDone ? " done" : "") + (isCurrent ? " current" : "")}>
            <div className="tl-dot" />
            <div className="tl-name">{stage.name}</div>
            <div className="tl-time">{ts ? timeAgo(ts) : times === null ? "…" : ""}</div>
          </div>
        );
      })}
    </div>
  );
}
