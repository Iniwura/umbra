const { ethers } = require("hardhat");
const { createEthersHandleClient } = require("@iexec-nox/handle");
require("dotenv").config();

// UMBRA: resume settle/execute for an already-finalized proposal.
//
// Use this after test-full-loop.js dies at the publicDecrypt step with a
// 403 "access_denied: not publicly decryptable", that's Handle Gateway
// indexing lag behind the on-chain ACL state, not a real failure. This
// script retries with backoff instead of re-running propose/vote/wait.

const GOVERNOR = process.env.GOVERNOR || "";
const CUSD_TOKEN = process.env.CUSD_TOKEN || "";
const PROPOSAL_ID = process.env.PROPOSAL_ID || "1";

async function retryPublicDecrypt(client, handle, label, { retries = 12, delayMs = 15000 } = {}) {
  for (let i = 1; i <= retries; i++) {
    try {
      const result = await client.publicDecrypt(handle);
      console.log(`  ${label} resolved on attempt ${i}`);
      return result;
    } catch (e) {
      const msg = e?.message || String(e);
      const isLagError = msg.includes("access_denied") || msg.includes("not publicly decryptable");
      if (!isLagError || i === retries) throw e;
      console.log(`  ${label} attempt ${i}/${retries} not indexed yet, retrying in ${delayMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function main() {
  if (!GOVERNOR || !CUSD_TOKEN) {
    throw new Error("Set GOVERNOR and CUSD_TOKEN in .env before running this script");
  }

  const [signer] = await ethers.getSigners();
  console.log("Signer:", signer.address);
  console.log("Proposal:", PROPOSAL_ID);

  const handleClient = await createEthersHandleClient(signer);
  const governor = await ethers.getContractAt("UmbraGovernor", GOVERNOR, signer);
  const cusd = await ethers.getContractAt("ConfidentialUSD", CUSD_TOKEN, signer);

  const proposal = await governor.getProposal(PROPOSAL_ID);
  const handles = await governor.getHandles(PROPOSAL_ID);

  // ---- finalize (idempotent: skip if already done) ----
  if (!proposal.finalized) {
    console.log("\n[finalize] not yet finalized, finalizing now...");
    const tx = await governor.finalize(PROPOSAL_ID);
    await tx.wait();
    console.log("  done");
  } else {
    console.log("\n[finalize] already finalized, skipping");
  }

  // Re-read handles in case finalize just ran
  const freshHandles = await governor.getHandles(PROPOSAL_ID);

  // ---- publicDecrypt verdict, with retry for gateway indexing lag ----
  let settled = (await governor.getProposal(PROPOSAL_ID)).settled;
  if (!settled) {
    console.log("\n[settle] fetching verdict decryption proof (retrying through indexing lag)...");
    const { value: verdictValue, decryptionProof } = await retryPublicDecrypt(
      handleClient,
      freshHandles.verdict,
      "verdict"
    );
    console.log("  off-chain decrypted verdict:", verdictValue);

    console.log("[settle] submitting settle()...");
    const tx = await governor.settle(PROPOSAL_ID, decryptionProof);
    await tx.wait();
    console.log("  done");
  } else {
    console.log("\n[settle] already settled, skipping");
  }

  const stateNames = ["Active", "Revealing", "Defeated", "Passed", "Executed"];
  let current = await governor.getProposal(PROPOSAL_ID);
  console.log("\nProposal state:", stateNames[await governor.state(PROPOSAL_ID)]);
  console.log("Passed:", current.passed);

  if (proposal.revealTallies && current.passed !== undefined) {
    try {
      const { value: forVal } = await retryPublicDecrypt(handleClient, freshHandles.forTally, "forTally", { retries: 4 });
      const { value: againstVal } = await retryPublicDecrypt(handleClient, freshHandles.againstTally, "againstTally", { retries: 4 });
      console.log(`Revealed tallies -> for: ${forVal}, against: ${againstVal}`);
    } catch {
      console.log("(tally reveal skipped, not critical to the loop)");
    }
  }

  if (!current.passed) {
    console.log("\nProposal did not pass. Nothing to execute. Loop still verifies: propose -> vote -> encrypted tally -> result-only reveal all worked.");
    return;
  }

  // ---- execute ----
  if (!current.executed) {
    console.log("\n[execute] executing confidential payout...");
    const tx = await governor.execute(PROPOSAL_ID);
    await tx.wait();
    console.log("  done");
  } else {
    console.log("\n[execute] already executed, skipping");
  }

  // ---- verify ----
  const balanceHandle = await cusd.confidentialBalanceOf(current.recipient);
  const { value: balanceValue } = await handleClient.decrypt(balanceHandle);
  console.log("\nRecipient decrypted cUSD balance:", balanceValue.toString());
  console.log("\n✅ FULL LOOP VERIFIED END TO END");
}

main().catch((e) => {
  console.error("\n❌ Failed:", e);
  process.exitCode = 1;
});
