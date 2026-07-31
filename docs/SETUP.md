# UMBRA: Setup, Deployment & Usage

## Prerequisites

- Node.js 18+
- A wallet funded with Sepolia ETH (faucet: https://sepoliafaucet.com)
- Git

## 1. Install (contracts)

```bash
git clone https://github.com/Iniwura/umbra.git
cd umbra
npm install
```

## 2. Configure

```bash
cp .env.example .env
```

Edit `.env`:
- `PRIVATE_KEY`: deployer key (0x-prefixed)
- `SEPOLIA_RPC_URL`: optional; public default included

## 3. Compile

```bash
npm run compile
```

Requires Solidity **0.8.35+** and EVM target **cancun** (already set in `hardhat.config.js`. OpenZeppelin v5 uses `mcopy`, which needs cancun; Hardhat's default solc 0.8.35 profile targets the older `paris` EVM, so this is set explicitly).

## 4. Deploy to Sepolia

```bash
npm run deploy:sepolia
```

Deploys: `UmbraVotesToken`, `ConfidentialUSD`, two demo ERC-20s (`USDX`/`GLD`) for the swap leg, and `UmbraGovernor`. It then seeds a `USDX`/`GLD` pair on the **canonical Sepolia Uniswap V2 factory/router** with real liquidity, faucets and self-delegates the deployer, and funds the governor's payout and swap treasuries. Save all printed addresses.

## 5. Run the frontend

```bash
cd app
npm install
npm run dev
```

Open the printed localhost URL with a browser wallet (Rabby or MetaMask) connected to Sepolia. Update `app/src/lib/contracts.js`'s `ADDR` object with your deployed addresses first.

## 6. Usage flow

### Get voting power
1. **Voting power** tab → Claim 100 UMV → Self-delegate (OZ Votes only counts delegated weight, required before any proposal snapshot you want to vote on)

### Create a proposal
- Requires holding at least the proposal threshold in voting weight, separate from quorum, this stops zero-weight wallets from spamming proposals. The drawer shows the real threshold and your current weight before you can submit.
- Pick a voting duration from 15 minutes to 7 days, bounded on-chain, not a single fixed window baked in at deploy.
- **Payout**: recipient address, description, amount (encrypted client-side)
- **Swap**: token-in / token-out addresses, description, amountIn (sealed through the entire vote)
- Toggle "reveal exact tallies" if you want counts public after finalize; otherwise only pass/fail ever becomes public

### Vote
- Encrypted choice: FOR, AGAINST, or ABSTAIN (abstain counts toward quorum, not majority, same semantics as OpenZeppelin `GovernorCountingSimple`)
- Weight = checkpointed voting power at the proposal snapshot block
- Proposer may **withdraw** the proposal any time before finalize

### Finalize & settle (after the voting window)
1. **Finalize**: computes the encrypted verdict, allows public decryption
2. **Publish result**: fetches the KMS decryption proof and settles on-chain (verified via the contract, not trusted); for swap proposals, a passing settle also unseals the swap amount for execution

### Execute
- **Payout**: confidential ERC-7984 transfer to the recipient. Amount never appears on-chain, only the recipient can decrypt their new balance
- **Swap**: the amount unseals in the same transaction that routes it through the real Uniswap V2 router. Sealed for the entire vote, revealed only at the moment of execution

### Selective disclosure
- **Share clearance** (proposal detail page): proposer or recipient can grant any address standing decryption rights on a payout amount
- **Auditor** tab: DAO admin designates one compliance address with standing clearance across all future proposals' amounts

## CLI test scripts (prove the loop without the UI)

```bash
npm run test:loop      # full payout loop: propose -> vote -> finalize -> settle -> execute -> verify
npm run test:resume    # resume a stalled test:loop run from wherever it stopped
npm run test:swap      # confidential swap loop: proposeSwap -> vote -> finalize -> settle -> executeSwap -> verify on-chain balances
```

`test:swap` needs `USDX_TOKEN` and `GLD_TOKEN` (printed by `deploy.js`) added to `.env` alongside the other addresses.

## Troubleshooting

- **Username/activity lookups silently return nothing, or an event-history feature seems empty**: some public RPC endpoints (drpc.org's free tier among them) cap `eth_getLogs` at 10,000 blocks per call. This app's lookback window is wider than that, so every event query goes through a chunked-query helper (`queryLogsChunked` in `app/src/lib/events.js`) that splits wide ranges into smaller pieces automatically. If you fork this code and add a new raw `contract.queryFilter(...)` call somewhere, route it through that helper too, or it will fail silently depending on which RPC the connected wallet happens to use.
- **"Nox: Unsupported chain"**: you are not on Sepolia (chainid 11155111)
- **`NoVotingPower`**: you delegated *after* the proposal snapshot; delegate first, then wait for the next proposal
- **Handle inaccessible on a later tx**: a code path is missing `Nox.allowThis` after producing a new handle (transient access dies at end-of-tx)
- **`publicDecrypt`/`decrypt` returns 403 "access_denied" right after an ACL change**: Handle Gateway indexing lag, not a real failure; the app and CLI scripts both auto-retry with backoff. See `feedback.md` item 7.
- **Compile errors about pragma**: compiler below 0.8.35; the docs' Hello World shows `^0.8.27` but the published packages require `^0.8.35`
- **`mcopy` / EVM version errors**: set `evmVersion: "cancun"` in `hardhat.config.js` (already done in this repo)
