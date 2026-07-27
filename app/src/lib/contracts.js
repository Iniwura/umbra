// UMBRA: deployed contract addresses (Sepolia).
// Update these after every `npm run deploy:sepolia` in the contracts repo.

export const CHAIN_ID = 11155111;
export const CHAIN_ID_HEX = "0xaa36a7";

export const ADDR = {
  votes: "0x2b744Ff19B5b178dE69d66A9DA07e0301C911B4d",
  cusd: "0x3425492196a99B8FFdEB448abaA7D710f09E0Cf6",
  governor: "0x64F110afD26Dd41716791dc5F1C65f59d7da26f3",
  usdx: "0x055095E83789183D9930CEAAA0e06d437E36e767",
  gld: "0x8545F760A77f987A62fB9c51cb89be054223C0da",
  uniswapRouter: "0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3",
  profiles: "0x75dAB2A8fEd82d0B9428Df5Ce26359A6fc8E7AC0",
};

// Approx recent-block window for event feeds (public Sepolia RPCs cap
// getLogs ranges; ~45k blocks is roughly 1 week and stays under limits).
export const EVENT_LOOKBACK_BLOCKS = 45000;

export const GOVERNOR_ABI = [
  "function proposalCount() view returns (uint256)",
  "function quorumVotes() view returns (uint256)",
  "function proposalThreshold() view returns (uint256)",
  "function votingPeriod() view returns (uint48)",
  "function auditor() view returns (address)",
  "function admin() view returns (address)",
  "function hasVoted(uint256, address) view returns (bool)",
  "function state(uint256) view returns (uint8)",
  "function getProposal(uint256) view returns (address proposer, address recipient, string description, uint48 voteEnd, bool revealTallies, uint256 voterCount, bool finalized, bool settled, bool passed, bool executed, uint8 kind, address tokenIn, address tokenOut, bool canceled)",
  "function getHandles(uint256) view returns (bytes32 amount, bytes32 forTally, bytes32 againstTally, bytes32 abstainTally, bytes32 verdict)",
  "function propose(address recipient, string description, bool revealTallies, bytes32 amountHandle, bytes amountProof) returns (uint256)",
  "function proposeSwap(string description, bool revealTallies, address tokenIn, address tokenOut, bytes32 amountHandle, bytes amountProof) returns (uint256)",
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
