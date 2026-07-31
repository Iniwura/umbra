const { ethers } = require("hardhat");
const { createEthersHandleClient } = require("@iexec-nox/handle");
require("dotenv").config();

// UMBRA: confidential swap loop test.
//
// Exercises: proposeSwap (encrypted amountIn) -> castVote (FOR) -> wait
// -> finalize -> settle (verdict only) -> executeSwap (amount unseals
// HERE, atomically, then routes through the real Uniswap V2 router).

const GOVERNOR = process.env.GOVERNOR || "";
const USDX_TOKEN = process.env.USDX_TOKEN || "";
const GLD_TOKEN = process.env.GLD_TOKEN || "";

const SWAP_AMOUNT = 1000n * 10n ** 18n; // 1,000 USDX, sealed until execution

async function main() {
  if (!GOVERNOR || !USDX_TOKEN || !GLD_TOKEN) {
    throw new Error("Set GOVERNOR, USDX_TOKEN, GLD_TOKEN in .env before running this script");
  }

  const [signer] = await ethers.getSigners();
  console.log("Signer:", signer.address);

  const handleClient = await createEthersHandleClient(signer);
  const governor = await ethers.getContractAt("UmbraGovernor", GOVERNOR, signer);
  const gld = await ethers.getContractAt("DemoERC20", GLD_TOKEN, signer);

  console.log("\n[1/5] Encrypting swap amountIn (sealed through the entire vote)...");
  const { handle: amountHandle, handleProof: amountProof } =
    await handleClient.encryptInput(SWAP_AMOUNT, "uint256", GOVERNOR);

  console.log("[1/5] Submitting swap proposal...");
  let tx = await governor.proposeSwap(
    "Diversify treasury: USDX -> GLD",
    true,
    15 * 60, // 15 minute voting window, well within the contract's min/max bounds
    USDX_TOKEN,
    GLD_TOKEN,
    amountHandle,
    amountProof
  );
  await tx.wait();
  const proposalId = await governor.proposalCount();
  console.log("  proposal id:", proposalId.toString());

  console.log("\n[2/5] Encrypting FOR vote and casting...");
  const { handle: choiceHandle, handleProof: choiceProof } =
    await handleClient.encryptInput(1n, "uint256", GOVERNOR);
  tx = await governor.castVote(proposalId, choiceHandle, choiceProof);
  await tx.wait();

  const proposal = await governor.getProposal(proposalId);
  const voteEnd = Number(proposal.voteEnd);
  const waitMs = Math.max(0, (voteEnd - Math.floor(Date.now() / 1000) + 5) * 1000);
  console.log(`\n[3/5] Waiting ${Math.ceil(waitMs / 1000)}s for voting window to close...`);
  await new Promise((r) => setTimeout(r, waitMs));

  console.log("\n[4/5] Finalizing + settling...");
  tx = await governor.finalize(proposalId);
  await tx.wait();
  const handles = await governor.getHandles(proposalId);

  async function retryPublicDecrypt(handle, label) {
    for (let i = 1; i <= 12; i++) {
      try {
        return await handleClient.publicDecrypt(handle);
      } catch (e) {
        const m = e?.message || "";
        if (!m.includes("access_denied") && !m.includes("not publicly decryptable")) throw e;
        console.log(`  ${label} not indexed yet, retry ${i}/12...`);
        await new Promise((r) => setTimeout(r, 15000));
      }
    }
    throw new Error(`${label} never resolved`);
  }

  const { decryptionProof: verdictProof, value: passed } = await retryPublicDecrypt(handles.verdict, "verdict");
  console.log("  verdict:", passed);
  tx = await governor.settle(proposalId, verdictProof);
  await tx.wait();

  if (!passed) {
    console.log("\nProposal did not pass. Nothing to swap. Loop still verifies propose/vote/finalize/settle.");
    return;
  }

  console.log("\n[5/5] Amount now unsealed (settle triggered allowPublicDecryption on passed swap)...");
  const gldBefore = await gld.balanceOf(GOVERNOR);
  const { decryptionProof: amountProofOut, value: amountVal } = await retryPublicDecrypt(handles.amount, "swap amount");
  console.log("  unsealed amountIn:", amountVal.toString(), "(matches the value sealed at proposal time?", amountVal === SWAP_AMOUNT, ")");

  tx = await governor.executeSwap(proposalId, amountProofOut);
  const receipt = await tx.wait();
  console.log("  executeSwap tx:", receipt.hash);

  const gldAfter = await gld.balanceOf(GOVERNOR);
  console.log("\nGovernor GLD balance before:", ethers.formatEther(gldBefore));
  console.log("Governor GLD balance after :", ethers.formatEther(gldAfter));
  console.log(
    gldAfter > gldBefore
      ? "\n✅ CONFIDENTIAL SWAP VERIFIED END TO END. Amount was sealed through the entire vote, executed on real Uniswap"
      : "\n⚠️  GLD balance did not increase, investigate"
  );
}

main().catch((e) => {
  console.error("\n❌ Test failed:", e);
  process.exitCode = 1;
});
