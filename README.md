# UMBRA: Confidential Governance & Treasury Execution

**WTF !! Hackathon Summer Edition, iExec Nox**

DAOs leak everything: how whales vote, what the treasury is about to do, and how much contributors get paid. UMBRA fixes all three as a privacy layer on top of **unmodified OpenZeppelin Votes** governance, using **iExec Nox** confidential computing.

## Features

1. **Encrypted ballots**: voters encrypt their choice client-side (Nox JS SDK). The chain records *that* you voted, never *how*. Kills vote-buying: you cannot prove your vote even if you want to sell it.
2. **Three-way encrypted tallies**: For / Against / Abstain, computed branchlessly with `Nox.select`. Matches OpenZeppelin `GovernorCountingSimple` semantics: abstain counts toward quorum, not majority.
3. **Result-only disclosure**: `finalize()` combines quorum + majority *in encrypted arithmetic* and marks only the pass/fail verdict publicly decryptable, verified on-chain via the KMS proof. Exact tallies are revealed only if the proposer opted in at creation (selective disclosure per proposal).
4. **Confidential payouts**: a passed proposal pays its recipient in **ERC-7984** confidential tokens. The amount is encrypted at proposal time and never appears on-chain; only the recipient can decrypt what they were paid.
5. **Confidential treasury swaps**: a passed swap proposal's `amountIn` stays sealed through the *entire* voting window. It's unsealed only atomically, inside the execution transaction, then routed through the real, unmodified Uniswap V2 router on Sepolia. No front-running a DAO's telegraphed treasury move.
6. **Auditor selective disclosure**: the DAO can designate one compliance auditor with standing clearance to read payout amounts. Private to the public, transparent to the regulator.
7. **Shareable clearance**: the proposer or recipient can grant amount-visibility to *any* address, any time: a council member, a co-signer, a lawyer. User-controlled selective disclosure, not a fixed tier list.
8. **Cancel**: the proposer can withdraw a proposal before finalize.
9. **OZ ERC20Votes integration**: unmodified, checkpointed weights via `getPastVotes`. No fork.
10. **Proposal threshold**: a minimum voting weight is required just to create a proposal, separate from quorum (which governs whether a vote passes). Without this, any zero-weight wallet could spam proposals. Matches the same safeguard used in comparable confidential-governance reference implementations.
11. **Proposer-selected voting duration**: each proposal picks its own voting window (15 minutes to 7 days), bounded on-chain by a min/max the DAO set at deploy. Not a single fixed period baked in forever.

## The integration story

The "existing open-source protocol" here is **OpenZeppelin governance**, the framework behind Compound, Uniswap, and ENS governance, plus the **unmodified Uniswap V2 router** for the swap leg. `UmbraVotesToken` is stock OZ `ERC20Votes`. UMBRA adds confidentiality strictly in the layer above: no fork, no modification, full composability.

## Privacy model: what's hidden, what isn't, and why

UMBRA provides **confidentiality** (hiding *what*: amounts, choices, tallies), not **anonymity** (hiding *who*). Voter and proposer identities are always visible on-chain; only their choices and the numbers involved are encrypted. This is a deliberate boundary, not a limitation we're hiding:

- **Voting weight is public.** Token balances are already public on every ERC-20, so hiding weight buys no real privacy and costs a hard cross-contract encrypted-read problem. A comparable FHE-based confidential-voting implementation documents that *delegation* of encrypted weight leaks the account's encrypted balance to the delegatee, a leak channel that simply doesn't exist when weight is public by design. We cite this deliberately: public weight isn't a shortcut, it's the safer choice.
- **Anonymity (who voted) is out of scope.** True anonymous voting needs zero-knowledge identity proofs (published ZK+FHE hybrid designs explore exactly this combination), a different, complementary technology to Nox's TEE-based confidentiality. Nox's SDK also only supports encrypting `bool`/`uint16`/`uint256`/`int16`/`int256`, no encrypted strings, so sealed proposal *text* (as opposed to sealed proposal *numbers*) isn't achievable on Nox today either. See `feedback.md`.

## Architecture

```
Voter (browser) --encrypt choice--> Nox JS SDK --handle+proof--> UmbraGovernor
                                                                     |
        OZ ERC20Votes (unmodified) --getPastVotes (weight)-----------+
                                                                     |
              encrypted for/against/abstain tallies (Nox.select)     |
                                                                     v
finalize(): encrypted quorum+majority -> ebool verdict -> allowPublicDecryption
settle(proof): KMS decryption proof verified ON-CHAIN -> plaintext pass/fail
                                                                     |
                        ┌────────────────────────────────────────────┤
                        v                                            v
execute(): ERC-7984 confidentialTransfer          executeSwap(): amount unseals
  (payout amount stays encrypted forever)           HERE, then routes through
                                                      the unmodified Uniswap router
```

## Contracts (Sepolia)

| Contract | Address |
|---|---|
| UmbraVotesToken (OZ ERC20Votes) | `0x826602ce63633F7054De4cF1E737a4C48246a59D` |
| ConfidentialUSD (ERC-7984) | `0x21aB04885e54504d690ef8117CBA312312960efF` |
| USDX (swap demo token) | `0xA4930084c5ce6E2A13fde3974e77d1D57455E505` |
| GLD (swap demo token) | `0xD71B2Dca8300aBBb2c2209F123697733954d4Dc4` |
| UmbraGovernor | `0x93F4eaB672aF1404E16f56A4d54f1b76A1832cc8` |
| UmbraProfiles | `0x5A2059C6cdD17a85d2135BA13C675C343fcA6653` |
| Uniswap V2 Router (canonical, unmodified) | `0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3` |

## Quick start

See [docs/SETUP.md](docs/SETUP.md) for full setup, deployment, and usage: contracts and frontend.

```bash
npm install
cp .env.example .env   # add PRIVATE_KEY
npm run compile
npm run deploy:sepolia

cd app
npm install
npm run dev
```

## Built during the hackathon

Everything in this repository was designed and written during the WTF !! Summer Edition. Dependencies used as-is: OpenZeppelin Contracts v5, the canonical Uniswap V2 router/factory, `@iexec-nox/nox-protocol-contracts`, `@iexec-nox/nox-confidential-contracts`, `@iexec-nox/handle`.

## Explicitly out of scope (and why)

- **Encrypted voting weight**: a comparable confidential-voting implementation documents the delegation-leak this creates; see Privacy model above.
- **Multi-option N-way votes / bonded disputes / LP-style treasury diversification**: real feature depth, low demo value relative to build cost within the hackathon window.
- **Sealed proposal text**: blocked by Nox's current type support (numeric types only).

## Feedback for the iExec team

See [feedback.md](feedback.md).
