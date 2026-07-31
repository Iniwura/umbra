const { ethers } = require("hardhat");

// UMBRA deployment: Sepolia
// 1. UmbraVotesToken   (unmodified OZ ERC20Votes + faucet)
// 2. ConfidentialUSD   (ERC-7984 treasury asset for confidential payouts)
// 3. DemoERC20 x2      (USDX / GLD, plain tokens for the swap leg)
// 4. UmbraGovernor     (confidential voting + execution layer)
// 5. Uniswap: create USDX/GLD pair on the CANONICAL Sepolia factory and
//    seed liquidity through the CANONICAL router. Real protocol, no fork.
// 6. Seed: faucet + self-delegate deployer, fund governor with cUSD + USDX.

// Canonical Uniswap V2 on Sepolia (source: developers.uniswap.org/docs/protocols/v2/deployments)
const UNISWAP_V2_FACTORY = "0xF62c03E08ada871A0bEb309762E260a7a6a880E6";
const UNISWAP_V2_ROUTER = "0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3";

const QUORUM = ethers.parseEther("50"); // 50 UMV total weight required
const PROPOSAL_THRESHOLD = ethers.parseEther("10"); // min weight to CREATE a proposal, distinct from quorum
const MIN_VOTING_PERIOD = 5 * 60;   // 5 minutes, floor
const MAX_VOTING_PERIOD = 7 * 24 * 60 * 60; // 7 days, ceiling
const DEFAULT_VOTING_PERIOD = 15 * 60; // what the CLI test scripts use, well within bounds

const ROUTER_ABI = [
  "function addLiquidity(address tokenA, address tokenB, uint amountADesired, uint amountBDesired, uint amountAMin, uint amountBMin, address to, uint deadline) returns (uint amountA, uint amountB, uint liquidity)",
];

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log(
    "Balance :",
    ethers.formatEther(await ethers.provider.getBalance(deployer.address)),
    "ETH"
  );

  const Votes = await ethers.getContractFactory("UmbraVotesToken");
  const votes = await Votes.deploy();
  await votes.waitForDeployment();
  console.log("UmbraVotesToken:", await votes.getAddress());

  const CUSD = await ethers.getContractFactory("ConfidentialUSD");
  const cusd = await CUSD.deploy();
  await cusd.waitForDeployment();
  console.log("ConfidentialUSD:", await cusd.getAddress());

  const Demo = await ethers.getContractFactory("DemoERC20");
  const usdx = await Demo.deploy("DAO Dollar", "USDX");
  await usdx.waitForDeployment();
  console.log("USDX           :", await usdx.getAddress());
  const gld = await Demo.deploy("Sepolia Gold", "GLD");
  await gld.waitForDeployment();
  console.log("GLD            :", await gld.getAddress());

  const Governor = await ethers.getContractFactory("UmbraGovernor");
  const governor = await Governor.deploy(
    await votes.getAddress(),
    await cusd.getAddress(),
    UNISWAP_V2_ROUTER,
    QUORUM,
    PROPOSAL_THRESHOLD,
    MIN_VOTING_PERIOD,
    MAX_VOTING_PERIOD
  );
  await governor.waitForDeployment();
  console.log("UmbraGovernor  :", await governor.getAddress());

  const Profiles = await ethers.getContractFactory("UmbraProfiles");
  const profiles = await Profiles.deploy();
  await profiles.waitForDeployment();
  console.log("UmbraProfiles  :", await profiles.getAddress());

  // --- seed governance + payout treasury ---
  console.log("\nSeeding governance...");
  let tx = await votes.faucet();
  await tx.wait();
  tx = await votes.delegate(deployer.address); // OZ Votes: weight needs delegation
  await tx.wait();
  console.log("Deployer claimed 100 UMV and self-delegated");

  tx = await cusd.mint(await governor.getAddress(), ethers.parseEther("1000000"));
  await tx.wait();
  console.log("Governor payout treasury: 1,000,000 cUSD (encrypted balance)");

  // --- seed swap leg: mint, create canonical Uniswap pool, fund treasury ---
  console.log("\nSeeding Uniswap (canonical Sepolia V2)...");
  tx = await usdx.mint(deployer.address, ethers.parseEther("200000"));
  await tx.wait();
  tx = await gld.mint(deployer.address, ethers.parseEther("200000"));
  await tx.wait();

  const router = new ethers.Contract(UNISWAP_V2_ROUTER, ROUTER_ABI, deployer);
  tx = await usdx.approve(UNISWAP_V2_ROUTER, ethers.parseEther("100000"));
  await tx.wait();
  tx = await gld.approve(UNISWAP_V2_ROUTER, ethers.parseEther("100000"));
  await tx.wait();
  tx = await router.addLiquidity(
    await usdx.getAddress(),
    await gld.getAddress(),
    ethers.parseEther("100000"),
    ethers.parseEther("100000"),
    0,
    0,
    deployer.address,
    Math.floor(Date.now() / 1000) + 1200
  );
  await tx.wait();
  console.log("USDX/GLD pair created + 100k/100k liquidity added via canonical router");

  tx = await usdx.mint(await governor.getAddress(), ethers.parseEther("50000"));
  await tx.wait();
  console.log("Governor swap treasury: 50,000 USDX (plain, the sealed part is the decision)");

  console.log("\n=== Save these addresses ===");
  console.log("VOTES_TOKEN =", await votes.getAddress());
  console.log("CUSD_TOKEN  =", await cusd.getAddress());
  console.log("USDX_TOKEN  =", await usdx.getAddress());
  console.log("GLD_TOKEN   =", await gld.getAddress());
  console.log("GOVERNOR    =", await governor.getAddress());
  console.log("PROFILES    =", await profiles.getAddress());
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
