# feedback.md: iExec Nox developer feedback (UMBRA / WTF Summer Edition)

Collected while building a confidential governance + treasury system. Ordered by impact.

## 1. Docs / package version drift
The Hello World guide shows `pragma solidity ^0.8.27`, but `@iexec-nox/nox-protocol-contracts@0.2.4` pins `pragma ^0.8.35`. First-contact developers hit a ParserError on the official tutorial code until they bump both the pragma and the compiler. Suggest updating the guide (and Remix default note) to 0.8.35.

## 2. No boolean combinators on `ebool`
`Nox` exposes comparisons producing `ebool`, and `select` consuming one, but no `and`/`or`/`not`. Combining conditions (e.g., quorum AND majority) requires an arithmetic detour:
```solidity
euint256 mNum = Nox.select(majority, one, zero);
euint256 combined = Nox.select(quorumOk, mNum, zero);
ebool verdict = Nox.eq(combined, one);
```
Works, but costs two extra TEE ops and obscures intent. Native `Nox.and(ebool, ebool)` would be a big DX win.

## 3. `select` has no `ebool` overload
Related to #2: `select(ebool cond, ebool ifTrue, ebool ifFalse)` doesn't exist, forcing the euint256 round-trip above.

## 4. State-mutating encrypted ops vs. OZ view conventions
Every Nox comparison/arithmetic call mutates state (it registers computation with NoxCompute), so encrypted logic cannot live in `view` functions. This makes strict OpenZeppelin `Governor` extension impossible: OZ's `_voteSucceeded()` is `view`. We had to run a parallel state machine with an explicit `finalize()` transaction instead. Worth documenting this pattern prominently: anyone integrating Nox into existing DeFi interfaces (which lean heavily on `view`) will hit it.

## 5. Two-step public decryption could be smoother
`allowPublicDecryption` → off-chain proof fetch → `publicDecrypt(handle, proof)` is sound, but the docs don't yet show an end-to-end example of the proof round-trip from the JS SDK to an on-chain `settle`-style function. We reconstructed it from the Solidity source (`validateDecryptionProof`).

## 6. What worked well
- `Nox.transfer/mint/burn` atomic token primitives with encrypted success flags: excellent building blocks; ERC7984Base is clean to extend.
- Baked-in `NoxCompute` address per chainid: zero infra setup to reach Sepolia.
- The handle + ACL model maps naturally onto selective disclosure (our per-proposal `revealTallies` flag took ~4 lines).
- The Hello World "Try it" widget (encrypt/decrypt in the docs page) is a genuinely great onboarding tool.

## 7. `publicDecrypt` fails with 403 immediately after the on-chain ACL flag flips

After calling `allowPublicDecryption(handle)` and having the transaction mined, an immediate `handleClient.publicDecrypt(handle)` call returns:

```
403 { "error": "access_denied", "message": "Access denied: not publicly decryptable" }
```

even though the on-chain `isPubliclyDecryptable(handle)` read (which the SDK itself checks first) returns `true`. This looks like propagation lag between the chain event and the Handle Gateway's own index. The gateway is presumably reading its own database/cache rather than the chain directly for this check, and hasn't caught up yet.

The SDK's built-in retry only fires on `404` (`NotYetComputedHandleError`); a `403` is treated as terminal and thrown immediately. In practice this means every `finalize → publicDecrypt` flow needs an application-level retry loop the docs don't currently mention. Waiting ~30-60s and retrying resolves it reliably. Suggest either (a) having the gateway retry against on-chain state before returning 403, or (b) documenting the expected propagation delay and recommending callers retry on 403 the same way they already do on 404.

_Additional entries will be appended as frontend integration proceeds._

## 8. No encrypted string/bytes support limits "confidential proposal text" use cases

`encryptInput` restricts encryption to `bool`, `uint16`, `uint256`, `int16`, `int256` (enforced in `encryptInput.ts`'s `NOX_SUPPORTED_TYPES`). This is fine for amounts, choices, and verdicts (everything UMBRA actually needed), but it rules out an entire adjacent category: sealed proposal *text* (e.g., a confidential M&A proposal visible only to board members until a vote concludes). Governance tooling in general wants this; worth a roadmap note for `ebytes`/`estring` support, even if only fixed-length/hashed variants initially.

_Additional entries will be appended as frontend integration proceeds._
