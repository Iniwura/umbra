// UMBRA: deployed contract addresses (Sepolia).
// Update these after every `npm run deploy:sepolia` in the contracts repo.

export const CHAIN_ID = 11155111;
export const CHAIN_ID_HEX = "0xaa36a7";

export const ADDR = {
  votes: "0x826602ce63633F7054De4cF1E737a4C48246a59D",
  cusd: "0x21aB04885e54504d690ef8117CBA312312960efF",
  governor: "0x93F4eaB672aF1404E16f56A4d54f1b76A1832cc8",
  usdx: "0xA4930084c5ce6E2A13fde3974e77d1D57455E505",
  gld: "0xD71B2Dca8300aBBb2c2209F123697733954d4Dc4",
  uniswapRouter: "0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3",
  profiles: "0x5A2059C6cdD17a85d2135BA13C675C343fcA6653",
};

// Approx recent-block window for event feeds (public Sepolia RPCs cap
// getLogs ranges; ~45k blocks is roughly 1 week and stays under limits).
export const EVENT_LOOKBACK_BLOCKS = 45000;

export const GOVERNOR_ABI = [
  "function proposalCount() view returns (uint256)",
  "function quorumVotes() view returns (uint256)",
  "function proposalThreshold() view returns (uint256)",
  "function minVotingPeriod() view returns (uint48)",
  "function maxVotingPeriod() view returns (uint48)",
  "function auditor() view returns (address)",
  "function admin() view returns (address)",
  "function hasVoted(uint256, address) view returns (bool)",
  "function state(uint256) view returns (uint8)",
  "function getProposal(uint256) view returns (address proposer, address recipient, string description, uint48 voteEnd, bool revealTallies, uint256 voterCount, bool finalized, bool settled, bool passed, bool executed, uint8 kind, address tokenIn, address tokenOut, bool canceled)",
  "function getHandles(uint256) view returns (bytes32 amount, bytes32 forTally, bytes32 againstTally, bytes32 abstainTally, bytes32 verdict)",
  "function propose(address recipient, string description, bool revealTallies, uint48 votingDuration, bytes32 amountHandle, bytes amountProof) returns (uint256)",
  "function proposeSwap(string description, bool revealTallies, uint48 votingDuration, address tokenIn, address tokenOut, bytes32 amountHandle, bytes amountProof) returns (uint256)",
  "function castVote(uint256 id, bytes32 choiceHandle, bytes choiceProof)",
  "function finalize(uint256 id)",
  "function settle(uint256 id, bytes decryptionProof)",
  "function execute(uint256 id)",
  "function executeSwap(uint256 id, bytes amountProof)",
  "function cancel(uint256 id)",
  "function shareAmountClearance(uint256 id, address viewer)",
  "function setAuditor(address)",
  "error VotingClosed()",
  "error VotingStillOpen()",
  "error AlreadyVoted()",
  "error NoVotingPower()",
  "error AlreadyFinalized()",
  "error NotFinalized()",
  "error AlreadySettled()",
  "error NotSettled()",
  "error NotPassed()",
  "error AlreadyExecuted()",
  "error InvalidRecipient()",
  "error NotAdmin()",
  "error NotProposer()",
  "error AlreadyCanceled()",
  "error WrongKind()",
  "error NoClearanceRight()",
  "error BelowProposalThreshold()",
  "error InvalidVotingDuration()",
  "event ProposalCreated(uint256 indexed id, address indexed proposer, address indexed recipient, string description, uint48 voteEnd, bool revealTallies)",
  "event VoteCast(uint256 indexed id, address indexed voter, uint256 weight)",
  "event Finalized(uint256 indexed id, bytes32 verdictHandle)",
  "event Settled(uint256 indexed id, bool passed)",
  "event Executed(uint256 indexed id, address indexed recipient)",
  "event SwapExecuted(uint256 indexed id, uint256 amountIn, uint256 amountOut)",
  "event Canceled(uint256 indexed id)",
  "event ClearanceShared(uint256 indexed id, address indexed viewer, address indexed grantor)",
  "event AuditorSet(address indexed auditor)",
];

export const PROFILES_ABI = [
  "function usernameOf(address) view returns (string)",
  "function setUsername(string username)",
  "event UsernameSet(address indexed account, string username)",
];

export const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function symbol() view returns (string)",
];

export const VOTES_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function getVotes(address) view returns (uint256)",
  "function getPastVotes(address, uint256) view returns (uint256)",
  "function delegates(address) view returns (address)",
  "function hasClaimedFaucet(address) view returns (bool)",
  "function faucet()",
  "function delegate(address)",
  "error AlreadyClaimed()",
];

export const CUSD_ABI = [
  "function confidentialBalanceOf(address) view returns (bytes32)",
];

export const STATE_NAMES = ["Active", "Revealing", "Defeated", "Passed", "Executed", "Canceled"];
export const STATE_CHIPS = ["chip-active", "chip-reveal", "chip-defeated", "chip-passed", "chip-executed", "chip-canceled"];

export const VOTE_FOR = 1n;
export const VOTE_AGAINST = 0n;
export const VOTE_ABSTAIN = 2n;

export const KIND_PAYOUT = 0;
export const KIND_SWAP = 1;
