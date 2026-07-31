const { ethers } = require("hardhat");
const { createEthersHandleClient } = require("@iexec-nox/handle");
require("dotenv").config();

// UMBRA end-to-end loop test: Sepolia
//
// Exercises: propose (encrypted amount) -> castVote (encrypted choice)
//            -> finalize -> publicDecrypt verdict -> settle -> execute
//            -> recipient decrypts their confidential payout
//
// Uses ONE signer for every role (proposer/voter/recipient) for simplicity;
// swap in more Wallets from other private keys to test cross-account ACL.

// Fill these in from your `npm run deploy:sepolia` output:
const VOTES_TOKEN = process.env.VOTES_TOKEN || "";
const CUSD_TOKEN = process.env.CUSD_TOKEN || "";
const GOVERNOR = process.env.GOVERNOR || "";

const PAYOUT_AMOUNT = 1234n * 10n ** 18n; // 1,234 cUSD, kept encrypted end to end
const VOTE_CHOICE_FOR = 1n; // 1 = for, 0 = against

async function main() {
  if (!VOTES_TOKEN || !CUSD_TOKEN || !GOVERNOR) {
    throw new Error(
      "Set VOTES_TOKEN, CUSD_TOKEN, GOVERNOR in .env before running this script"
    );
  }

  const [signer] = await ethers.getSigners();
  console.log("Signer:", signer.address);

  const handleClient = await createEthersHandleClient(signer);

  const governor = await ethers.getContractAt("UmbraGovernor", GOVERNOR, signer);
  const cusd = await ethers.getContractAt("ConfidentialUSD", CUSD_TOKEN, signer);

  // ---------------------------------------------------------------- propose
  console.log("\n[1/6] Encrypting payout amount...");
  const { handle: amountHandle, handleProof: amountProof } =
    await handleClient.encryptInput(PAYOUT_AMOUNT, "uint256", GOVERNOR);
  console.log("  amount handle:", amountHandle);

  console.log("[1/6] Submitting proposal...");
  let tx = await governor.propose(
    signer.address, // recipient = self, for this test
    "Fund contributor for Q3 audit work",
    true, // revealTallies = true, so we can also see the encrypted tallies decrypt
    15 * 60, // 15 minute voting window, well within the contract's min/max bounds
    amountHandle,
    amountProof
  );
  let receipt = await tx.wait();
  const proposalId = await governor.proposalCount();
  console.log("  proposal id:", proposalId.toString(), "| tx:", receipt.hash);

  // ------------------------------------------------------------- castVote
  console.log("\n[2/6] Encrypting vote choice (FOR)...");
  const { handle: choiceHandle, handleProof: choiceProof } =
    await handleClient.encryptInput(VOTE_CHOICE_FOR, "uint256", GOVERNOR);

  console.log("[2/6] Casting vote...");
  tx = await governor.castVote(proposalId, choiceHandle, choiceProof);
  receipt = await tx.wait();
  console.log("  vote tx:", receipt.hash);

  // ------------------------------------------------------- wait for window
  const proposal = await governor.getProposal(proposalId);
  const voteEnd = Number(proposal.voteEnd);
  const now = Math.floor(Date.now() / 1000);
  const waitMs = Math.max(0, (voteEnd - now + 5) * 1000); // +5s buffer
  console.log(`\n[3/6] Waiting ${Math.ceil(waitMs / 1000)}s for voting window to close...`);
  await new Promise((r) => setTimeout(r, waitMs));

  // -------------------------------------------------------------- finalize
  console.log("\n[4/6] Finalizing (computing encrypted verdict)...");
  tx = await governor.finalize(proposalId);
  receipt = await tx.wait();
  console.log("  finalize tx:", receipt.hash);

  const handles = await governor.getHandles(proposalId);
  console.log("  verdict handle:", handles.verdict);

  // ------------------------------------------------------ publicDecrypt
  console.log("\n[5/6] Fetching verdict decryption proof from Nox KMS...");
  const { value: verdictValue, decryptionProof } = await handleClient.publicDecrypt(
    handles.verdict
  );
  console.log("  off-chain decrypted verdict:", verdictValue, "(should be true)");

  console.log("[5/6] Submitting settle() with on-chain-verified proof...");
  tx = await governor.settle(proposalId, decryptionProof);
  receipt = await tx.wait();
  console.log("  settle tx:", receipt.hash);

  const state = await governor.state(proposalId);
  console.log("  proposal state:", ["Active", "Revealing", "Defeated", "Passed", "Executed"][state]);

  if (proposal.revealTallies) {
    const { value: forVal } = await handleClient.publicDecrypt(handles.forTally);
    const { value: againstVal } = await handleClient.publicDecrypt(handles.againstTally);
    console.log(`  revealed tallies -> for: ${forVal}, against: ${againstVal}`);
  }

  // -------------------------------------------------------------- execute
  console.log("\n[6/6] Executing confidential payout...");
  tx = await governor.execute(proposalId);
  receipt = await tx.wait();
  console.log("  execute tx:", receipt.hash);

  // ------------------------------------------------------ verify payout
  const balanceHandle = await cusd.confidentialBalanceOf(signer.address);
  const { value: balanceValue } = await handleClient.decrypt(balanceHandle);
  console.log("\nRecipient decrypted cUSD balance:", balanceValue.toString());
  console.log("Expected payout             :", PAYOUT_AMOUNT.toString());
  console.log(
    balanceValue === PAYOUT_AMOUNT
      ? "\n✅ FULL LOOP VERIFIED END TO END"
      : "\n⚠️  Balance does not match expected payout, investigate"
  );
}

main().catch((e) => {
  console.error("\n❌ Test failed:", e);
  process.exitCode = 1;
});
