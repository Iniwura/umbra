import React, { useEffect, useRef } from "react";
import { CountUp } from "./ui";
import GovernanceFlow from "./GovernanceFlow";
import ThreeField from "./ThreeField";

// Home: the first tab in the site, not a separate gated page. Same
// header/nav as every other screen. Tempo's actual register: pure
// monochrome, bold grotesk type, generous whitespace, real metrics
// instead of marketing adjectives.

function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const els = ref.current?.querySelectorAll(".reveal");
    if (!els?.length) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add("in")),
      { threshold: 0.15 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return ref;
}

const FEATURES = [
  ["01", "Encrypted ballots", "The chain records that you voted, never how. You cannot prove your own vote, so nobody can buy it."],
  ["02", "Three-way blind tallies", "For, against, abstain, summed branchlessly on ciphertext. OpenZeppelin counting semantics, zero plaintext."],
  ["03", "Result-only disclosure", "Quorum and majority combine in encrypted arithmetic. The world learns passed or defeated. Counts can stay sealed forever."],
  ["04", "Confidential payouts", "Passed proposals pay in ERC-7984 confidential tokens. The amount never appears on-chain. Only the recipient can decrypt it."],
  ["05", "Sealed treasury swaps", "A swap's size stays encrypted through the entire vote, unsealing only inside the execution transaction, routed through the unmodified Uniswap router."],
  ["06", "Auditor clearance", "Private to the public, transparent to the regulator. One designated compliance address reads every amount, and nothing else."],
  ["07", "Shareable clearance", "Proposer or recipient can extend read access to any address: a co-signer, a council member, a lawyer. Disclosure as a user right."],
  ["08", "Proposer withdrawal", "Cancel any proposal before finalize. Standard governance hygiene, unchanged by the encryption underneath."],
  ["09", "Unmodified OZ Votes", "Voting weight comes from stock OpenZeppelin ERC20Votes checkpoints. No fork. Any OZ DAO can plug in."],
  ["10", "Proposal threshold", "A minimum voting weight is required just to create a proposal, separate from quorum. Stops zero-weight spam, matches comparable confidential-governance reference implementations."],
  ["11", "Proposer-selected duration", "Each proposal picks its own voting window, 15 minutes to 7 days, bounded on-chain by a min/max set at deploy. Not one fixed period baked in forever."],
];


export default function Home({ connected, onConnect, onGoTab }) {
  const ref = useReveal();
  return (
    <div className="landing" ref={ref} style={{ minHeight: "auto" }}>
      <ThreeField />
      <div className="home-content">
      <section className="hero">
        <div className="stagger">
          <div className="hero-eyebrow">Confidential governance, built on iExec Nox</div>
          <h1 className="hero-title">
            The ballot is secret.<br />
            The treasury is <span className="accent">discreet.</span>
          </h1>
          <p className="hero-sub">
            UMBRA adds encrypted voting and confidential execution on top of unmodified
            OpenZeppelin governance. Votes are counted without ever being seen. The result
            is proven on-chain, not just claimed.
          </p>
          <div className="hero-cta">
            {connected ? (
              <button className="btn-launch-lg" onClick={() => onGoTab("dashboard")}>Go to dashboard</button>
            ) : (
              <button className="btn-launch-lg" onClick={onConnect}>Connect wallet</button>
            )}
            <a className="btn-outline-lg" href="#features">See how it works</a>
          </div>
        </div>
      </section>

      <div className="stack-strip">
        <div className="stack-label">Built on, unmodified</div>
        <div className="stack-row">
          <span>OpenZeppelin</span>
          <span>iExec Nox</span>
          <span>Uniswap V2</span>
          <span>ERC-7984</span>
          <span>Sepolia</span>
        </div>
      </div>

      <section className="proof reveal">
        <div className="proof-cell">
          <div className="proof-num"><CountUp to={987.158} decimals={3} suffix=" GLD" /></div>
          <div className="proof-label">received in a live treasury swap whose size stayed sealed through the entire vote. Real Uniswap, real slippage</div>
        </div>
        <div className="proof-cell">
          <div className="proof-num"><CountUp to={100} /> / 0</div>
          <div className="proof-label">tallies revealed only after the vote closed, and only because the proposer opted in</div>
        </div>
        <div className="proof-cell">
          <div className="proof-num">1 tx</div>
          <div className="proof-label">to unseal and execute a passed swap. Reveal and settlement land atomically</div>
        </div>
      </section>

      <GovernanceFlow />

      <section className="manifesto" id="features">
        <h2 className="reveal">Eleven mechanisms. Zero forks.</h2>
        <p className="mani-kicker reveal">Every one of these runs live on Sepolia today.</p>
        {FEATURES.map(([num, name, desc]) => (
          <div className="mani-item reveal" key={num}>
            <div className="mani-num">{num}</div>
            <div>
              <p className="mani-name">{name}</p>
              <p className="mani-desc">{desc}</p>
            </div>
          </div>
        ))}
      </section>

      <footer className="land-footer">
        <div className="footer-cols">
          <div className="footer-col">
            <h4>UMBRA</h4>
            <p style={{ color: "#7a7a7a", fontSize: 13.5, lineHeight: 1.6, maxWidth: 280 }}>
              Confidential governance and treasury execution for OpenZeppelin DAOs, built during the WTF !! Hackathon Summer Edition.
            </p>
          </div>
          <div className="footer-col">
            <h4>Product</h4>
            <a href="#features">Features</a>
            <a href="https://docs.noxprotocol.io" target="_blank" rel="noreferrer">Nox docs</a>
            <a href="https://sepolia.etherscan.io" target="_blank" rel="noreferrer">Sepolia explorer</a>
          </div>
          <div className="footer-col">
            <h4>Developers</h4>
            <a href="https://github.com/Iniwura/umbra" target="_blank" rel="noreferrer">GitHub</a>
            <a href="https://github.com/Iniwura/umbra/blob/main/docs/SETUP.md" target="_blank" rel="noreferrer">Setup guide</a>
            <a href="https://github.com/Iniwura/umbra/blob/main/feedback.md" target="_blank" rel="noreferrer">Nox feedback</a>
          </div>
          <div className="footer-col">
            <h4>Community</h4>
            <a href="https://discord.gg/RXYHBJceMe" target="_blank" rel="noreferrer">Discord</a>
            <a href="https://dorahacks.io/hackathon/wtf-hackathon/detail" target="_blank" rel="noreferrer">WTF Hackathon</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 UMBRA. Built for the WTF !! Hackathon Summer Edition.</span>
          <span>Sepolia testnet only, no real value at risk.</span>
        </div>
      </footer>
      </div>
    </div>
  );
}
