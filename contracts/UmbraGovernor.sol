// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

/// ============================================================================
/// UMBRA: Confidential governance + treasury execution for OZ Votes DAOs
/// ----------------------------------------------------------------------------
/// Voting weight comes from an UNMODIFIED OpenZeppelin ERC20Votes token
/// (checkpointed via getPastVotes). What UMBRA adds on top, using iExec Nox:
///
///   1. Encrypted ballots: each voter's choice is an encrypted handle.
///      The chain records THAT you voted, never HOW.
///   2. Encrypted tallies: for/against are euint256, updated with
///      Nox.select so no branch ever observes the plaintext choice.
///   3. Result-only reveal: finalize() computes an encrypted pass/fail
///      verdict and marks ONLY that boolean publicly decryptable.
///      Individual votes stay encrypted forever; tallies are revealed
///      only if the proposer opted in at creation (selective disclosure).
///   4. Confidential execution: a passed proposal pays its recipient in
///      an ERC-7984 confidential token. The payout amount is encrypted at
///      proposal time and is never revealed on-chain; only the recipient
///      (granted via ACL) can decrypt what they were paid.
///
/// Reveal flow is two transactions by design:
///   finalize(id)            -> computes ebool verdict, allows public decryption
///   settle(id, proof)       -> anyone submits the KMS decryption proof;
///                              Nox.publicDecrypt verifies it on-chain.
/// ============================================================================

import {
    Nox,
    ebool,
    euint256,
    externalEuint256
} from "@iexec-nox/nox-protocol-contracts/contracts/sdk/Nox.sol";
import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC7984} from "@iexec-nox/nox-confidential-contracts/contracts/interfaces/IERC7984.sol";

/// Minimal interface for the canonical Uniswap V2 router (unmodified,
/// already deployed by Uniswap on Sepolia).
interface IUniswapV2Router02 {
    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external returns (uint256[] memory amounts);
}

contract UmbraGovernor {
    // ---------------------------------------------------------------- types

    enum ProposalState {
        Active,     // voting window open
        Revealing,  // finalized on-chain, awaiting decryption proof
        Defeated,   // settled: did not pass
        Passed,     // settled: passed, awaiting execution
        Executed,   // treasury action done
        Canceled    // withdrawn by proposer before finalize
    }

    enum ProposalKind {
        Payout,     // confidential ERC-7984 transfer, amount encrypted forever
        Swap        // treasury swap on Uniswap, amount sealed until execution
    }

    struct Proposal {
        address proposer;
        address recipient;        // payout target (Payout kind only)
        string description;
        uint256 snapshot;         // block number for getPastVotes
        uint48 voteEnd;           // unix timestamp
        bool revealTallies;       // proposer opt-in: also reveal exact tallies
        euint256 amount;          // ENCRYPTED: payout amount OR swap amountIn
        euint256 forTally;        // ENCRYPTED running tally
        euint256 againstTally;    // ENCRYPTED running tally
        euint256 abstainTally;    // ENCRYPTED running tally (quorum-only weight)
        ebool verdict;            // ENCRYPTED pass/fail, set at finalize
        bool finalized;
        bool settled;
        bool passed;              // plaintext, set at settle
        bool executed;
        bool canceled;
        uint256 voterCount;       // public: participation is visible, choices are not
        ProposalKind kind;
        address tokenIn;          // Swap kind: treasury asset to sell
        address tokenOut;         // Swap kind: asset to buy
    }

    // ------------------------------------------------------------- storage

    IVotes public immutable votesToken;      // unmodified OZ ERC20Votes
    IERC7984 public immutable treasuryToken; // ERC-7984 confidential asset
    IUniswapV2Router02 public immutable swapRouter; // canonical Uniswap V2 router

    uint256 public immutable quorumVotes;    // min total weight for validity
    uint256 public immutable proposalThreshold; // min weight to CREATE a proposal
    uint48 public immutable minVotingPeriod; // seconds, floor on proposer's choice
    uint48 public immutable maxVotingPeriod; // seconds, ceiling on proposer's choice

    uint256 public proposalCount;
    mapping(uint256 => Proposal) internal _proposals;
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    /// @notice Optional compliance auditor. When set, every proposal's
    ///         encrypted payout amount is made viewable by this address,
    ///         private to the public, transparent to the designated
    ///         auditor/regulator. Selective disclosure via Nox ACL.
    address public auditor;
    address public immutable admin; // may set/rotate the auditor

    // -------------------------------------------------------------- events

    event ProposalCreated(
        uint256 indexed id,
        address indexed proposer,
        address indexed recipient,
        string description,
        uint48 voteEnd,
        bool revealTallies
    );
    event VoteCast(uint256 indexed id, address indexed voter, uint256 weight);
    event Finalized(uint256 indexed id, bytes32 verdictHandle);
    event Settled(uint256 indexed id, bool passed);
    event Executed(uint256 indexed id, address indexed recipient);
    event SwapExecuted(uint256 indexed id, uint256 amountIn, uint256 amountOut);
    event Canceled(uint256 indexed id);
    event ClearanceShared(uint256 indexed id, address indexed viewer, address indexed grantor);
    event AuditorSet(address indexed auditor);

    // -------------------------------------------------------------- errors

    error VotingClosed();
    error VotingStillOpen();
    error AlreadyVoted();
    error NoVotingPower();
    error AlreadyFinalized();
    error NotFinalized();
    error AlreadySettled();
    error NotSettled();
    error NotPassed();
    error AlreadyExecuted();
    error InvalidRecipient();
    error NotAdmin();
    error NotProposer();
    error AlreadyCanceled();
    error WrongKind();
    error BelowProposalThreshold();
    error InvalidVotingDuration();
    error NoClearanceRight();

    // --------------------------------------------------------- constructor

    constructor(
        IVotes votesToken_,
        IERC7984 treasuryToken_,
        IUniswapV2Router02 swapRouter_,
        uint256 quorumVotes_,
        uint256 proposalThreshold_,
        uint48 minVotingPeriod_,
        uint48 maxVotingPeriod_
    ) {
        votesToken = votesToken_;
        treasuryToken = treasuryToken_;
        swapRouter = swapRouter_;
        quorumVotes = quorumVotes_;
        proposalThreshold = proposalThreshold_;
        minVotingPeriod = minVotingPeriod_;
        maxVotingPeriod = maxVotingPeriod_;
        admin = msg.sender;
    }

    // ------------------------------------------------------------- auditor

    /// @notice Designate (or rotate) the compliance auditor. Applies to
    ///         proposals created AFTER the change; existing handles keep
    ///         their ACLs (grants are per-handle, on purpose. An auditor
    ///         appointed later cannot retroactively read old payouts
    ///         unless explicitly granted).
    function setAuditor(address auditor_) external {
        if (msg.sender != admin) revert NotAdmin();
        auditor = auditor_;
        emit AuditorSet(auditor_);
    }

    // ------------------------------------------------------------- propose

    /// @notice Create a proposal to pay `recipient` an ENCRYPTED amount of
    ///         the treasury token. The amount is encrypted client-side with
    ///         the Nox JS SDK and submitted as a handle + proof.
    /// @param revealTallies if true, exact tallies are publicly revealed at
    ///        finalize; if false, only pass/fail ever becomes public.
    function propose(
        address recipient,
        string calldata description,
        bool revealTallies,
        uint48 votingDuration,
        externalEuint256 amountHandle,
        bytes calldata amountProof
    ) external returns (uint256 id) {
        if (recipient == address(0)) revert InvalidRecipient();
        id = _initProposal(description, revealTallies, votingDuration, amountHandle, amountProof);
        Proposal storage p = _proposals[id];
        p.kind = ProposalKind.Payout;
        p.recipient = recipient;
        Nox.allow(p.amount, recipient);     // recipient may verify the offer
        if (auditor != address(0)) {
            // Selective disclosure: private to the public, transparent to
            // the designated compliance auditor.
            Nox.allow(p.amount, auditor);
        }
        emit ProposalCreated(id, msg.sender, recipient, description, p.voteEnd, revealTallies);
    }

    /// @notice Create a proposal for a treasury swap on Uniswap. The
    ///         amountIn is ENCRYPTED and stays sealed through the entire
    ///         voting window. The market cannot see the DAO's intended
    ///         size and pre-position against it. It is disclosed only if
    ///         the proposal passes, atomically at execution.
    function proposeSwap(
        string calldata description,
        bool revealTallies,
        uint48 votingDuration,
        address tokenIn,
        address tokenOut,
        externalEuint256 amountHandle,
        bytes calldata amountProof
    ) external returns (uint256 id) {
        if (tokenIn == address(0) || tokenOut == address(0)) revert InvalidRecipient();
        id = _initProposal(description, revealTallies, votingDuration, amountHandle, amountProof);
        Proposal storage p = _proposals[id];
        p.kind = ProposalKind.Swap;
        p.tokenIn = tokenIn;
        p.tokenOut = tokenOut;
        if (auditor != address(0)) {
            Nox.allow(p.amount, auditor);
        }
        emit ProposalCreated(id, msg.sender, address(0), description, p.voteEnd, revealTallies);
    }

    /// @notice Proposer picks the voting window per proposal, bounded by
    ///         minVotingPeriod/maxVotingPeriod so nobody can sneak a
    ///         proposal through on a near-zero window, or leave one that
    ///         never resolves.
    function _initProposal(
        string calldata description,
        bool revealTallies,
        uint48 votingDuration,
        externalEuint256 amountHandle,
        bytes calldata amountProof
    ) internal returns (uint256 id) {
        if (votesToken.getVotes(msg.sender) < proposalThreshold) revert BelowProposalThreshold();
        if (votingDuration < minVotingPeriod || votingDuration > maxVotingPeriod) {
            revert InvalidVotingDuration();
        }

        id = ++proposalCount;
        Proposal storage p = _proposals[id];

        p.proposer = msg.sender;
        p.description = description;
        p.snapshot = block.number - 1; // OZ Votes checkpoint: past block only
        p.voteEnd = uint48(block.timestamp) + votingDuration;
        p.revealTallies = revealTallies;

        // Verify the encryption proof and take ownership of the amount.
        euint256 amount = Nox.fromExternal(amountHandle, amountProof);
        p.amount = amount;
        Nox.allowThis(amount);            // contract reuses it at execute

        // Tallies start at encrypted zero.
        euint256 zero = Nox.toEuint256(0);
        p.forTally = zero;
        p.againstTally = zero;
        p.abstainTally = zero;
        Nox.allowThis(zero);
    }

    /// @notice Proposer may withdraw a proposal any time before finalize.
    function cancel(uint256 id) external {
        Proposal storage p = _proposals[id];
        if (msg.sender != p.proposer) revert NotProposer();
        if (p.finalized) revert AlreadyFinalized();
        if (p.canceled) revert AlreadyCanceled();
        p.canceled = true;
        emit Canceled(id);
    }

    /// @notice The proposer or the recipient may extend amount-visibility
    ///         to any address: a council member, co-signer, or advisor.
    ///         User-controlled selective disclosure via the Nox ACL.
    function shareAmountClearance(uint256 id, address viewer) external {
        Proposal storage p = _proposals[id];
        if (msg.sender != p.proposer && msg.sender != p.recipient) revert NoClearanceRight();
        Nox.allow(p.amount, viewer);
        emit ClearanceShared(id, viewer, msg.sender);
    }

    // ------------------------------------------------------------ castVote

    /// @notice Cast an encrypted ballot. `choiceHandle` encrypts 1 (for),
    ///         0 (against), or 2 (abstain, counts toward quorum but not
    ///         the majority, exact OZ GovernorCountingSimple semantics).
    ///         Weight is the voter's checkpointed OZ voting power at the
    ///         proposal snapshot, public by design (balances already
    ///         are); the CHOICE is what stays private. Any other encoding
    ///         burns the ballot: it counts as participation but adds no
    ///         weight to any tally.
    function castVote(
        uint256 id,
        externalEuint256 choiceHandle,
        bytes calldata choiceProof
    ) external {
        Proposal storage p = _proposals[id];
        if (block.timestamp > p.voteEnd || p.voteEnd == 0) revert VotingClosed();
        if (p.canceled) revert AlreadyCanceled();
        if (hasVoted[id][msg.sender]) revert AlreadyVoted();

        uint256 weight = votesToken.getPastVotes(msg.sender, p.snapshot);
        if (weight == 0) revert NoVotingPower();

        hasVoted[id][msg.sender] = true;
        p.voterCount += 1;

        euint256 choice = Nox.fromExternal(choiceHandle, choiceProof);
        ebool isFor = Nox.eq(choice, Nox.toEuint256(1));
        ebool isAgainst = Nox.eq(choice, Nox.toEuint256(0));
        ebool isAbstain = Nox.eq(choice, Nox.toEuint256(2));

        euint256 w = Nox.toEuint256(weight);
        euint256 zero = Nox.toEuint256(0);

        // Branchless: add weight to exactly one tally without ever
        // observing which. No plaintext path depends on the choice.
        p.forTally = Nox.add(p.forTally, Nox.select(isFor, w, zero));
        p.againstTally = Nox.add(p.againstTally, Nox.select(isAgainst, w, zero));
        p.abstainTally = Nox.add(p.abstainTally, Nox.select(isAbstain, w, zero));

        // #1 Nox pitfall: transient access dies at end-of-tx. Re-grant
        // persistent access to the NEW tally handles every single time.
        Nox.allowThis(p.forTally);
        Nox.allowThis(p.againstTally);
        Nox.allowThis(p.abstainTally);

        emit VoteCast(id, msg.sender, weight);
    }

    // ------------------------------------------------------------ finalize

    /// @notice Compute the encrypted verdict after voting ends and mark it
    ///         publicly decryptable. Quorum AND majority are combined in
    ///         encrypted arithmetic. The chain never sees the tallies.
    function finalize(uint256 id) external {
        Proposal storage p = _proposals[id];
        if (p.voteEnd == 0 || block.timestamp <= p.voteEnd) revert VotingStillOpen();
        if (p.canceled) revert AlreadyCanceled();
        if (p.finalized) revert AlreadyFinalized();
        p.finalized = true;

        euint256 one = Nox.toEuint256(1);
        euint256 zero = Nox.toEuint256(0);

        // Quorum counts ALL participation (for + against + abstain);
        // majority ignores abstentions: OZ counting semantics.
        euint256 total = Nox.add(Nox.add(p.forTally, p.againstTally), p.abstainTally);
        ebool quorumOk = Nox.ge(total, Nox.toEuint256(quorumVotes));
        ebool majority = Nox.gt(p.forTally, p.againstTally);

        // AND of two ebools via arithmetic select (no boolean ops on ebool):
        // combined = quorumOk ? (majority ? 1 : 0) : 0
        euint256 mNum = Nox.select(majority, one, zero);
        euint256 combined = Nox.select(quorumOk, mNum, zero);
        ebool verdict = Nox.eq(combined, one);

        p.verdict = verdict;
        Nox.allowThis(verdict);
        Nox.allowPublicDecryption(verdict); // ONLY the verdict goes public

        if (p.revealTallies) {
            Nox.allowPublicDecryption(p.forTally);
            Nox.allowPublicDecryption(p.againstTally);
            Nox.allowPublicDecryption(p.abstainTally);
        }

        emit Finalized(id, ebool.unwrap(verdict));
    }

    // -------------------------------------------------------------- settle

    /// @notice Submit the KMS decryption proof for the verdict. Anyone may
    ///         call. The proof is verified on-chain by NoxCompute, so the
    ///         caller cannot lie about the result. For passed SWAP
    ///         proposals, this is also the moment the sealed amountIn
    ///         becomes decryptable, so execution can follow immediately.
    function settle(uint256 id, bytes calldata decryptionProof) external {
        Proposal storage p = _proposals[id];
        if (!p.finalized) revert NotFinalized();
        if (p.settled) revert AlreadySettled();

        bool passed = Nox.publicDecrypt(p.verdict, decryptionProof);
        p.settled = true;
        p.passed = passed;

        if (passed && p.kind == ProposalKind.Swap) {
            // The swap size stayed sealed through the ENTIRE governance
            // window. Only now, after the vote has irreversibly passed,
            // does it become decryptable, for the execution step.
            Nox.allowPublicDecryption(p.amount);
        }

        emit Settled(id, passed);
    }

    // ------------------------------------------------------------- execute

    /// @notice Execute a passed PAYOUT proposal: confidential ERC-7984
    ///         transfer of the encrypted amount from this contract's
    ///         treasury balance to the recipient. The amount is never
    ///         exposed on-chain.
    function execute(uint256 id) external {
        Proposal storage p = _proposals[id];
        if (p.kind != ProposalKind.Payout) revert WrongKind();
        if (!p.settled) revert NotSettled();
        if (!p.passed) revert NotPassed();
        if (p.executed) revert AlreadyExecuted();
        p.executed = true;

        // The token contract computes on the amount handle inside this tx.
        Nox.allowTransient(p.amount, address(treasuryToken));
        treasuryToken.confidentialTransfer(p.recipient, p.amount);

        emit Executed(id, p.recipient);
    }

    /// @notice Execute a passed SWAP proposal. The executor fetches the
    ///         decryption proof for the sealed amountIn off-chain (it only
    ///         became decryptable at settle) and submits it here; the
    ///         plaintext is verified against the handle on-chain, then the
    ///         swap routes through the canonical, unmodified Uniswap
    ///         router. Reveal and execution land in the same transaction.
    /// @dev    amountOutMin is 0 for the testnet demo pool; a production
    ///         deployment must derive it from an oracle or TWAP quote.
    function executeSwap(uint256 id, bytes calldata amountProof) external {
        Proposal storage p = _proposals[id];
        if (p.kind != ProposalKind.Swap) revert WrongKind();
        if (!p.settled) revert NotSettled();
        if (!p.passed) revert NotPassed();
        if (p.executed) revert AlreadyExecuted();
        p.executed = true;

        uint256 amountIn = Nox.publicDecrypt(p.amount, amountProof);

        IERC20(p.tokenIn).approve(address(swapRouter), amountIn);
        address[] memory path = new address[](2);
        path[0] = p.tokenIn;
        path[1] = p.tokenOut;
        uint256[] memory amounts = swapRouter.swapExactTokensForTokens(
            amountIn,
            0,
            path,
            address(this),
            block.timestamp + 600
        );

        emit SwapExecuted(id, amountIn, amounts[amounts.length - 1]);
    }

    // -------------------------------------------------------------- views

    function state(uint256 id) external view returns (ProposalState) {
        Proposal storage p = _proposals[id];
        if (p.canceled) return ProposalState.Canceled;
        if (p.executed) return ProposalState.Executed;
        if (p.settled) return p.passed ? ProposalState.Passed : ProposalState.Defeated;
        if (p.finalized) return ProposalState.Revealing;
        return ProposalState.Active;
    }

    function getProposal(uint256 id)
        external
        view
        returns (
            address proposer,
            address recipient,
            string memory description,
            uint48 voteEnd,
            bool revealTallies,
            uint256 voterCount,
            bool finalized,
            bool settled,
            bool passed,
            bool executed,
            uint8 kind,
            address tokenIn,
            address tokenOut,
            bool canceled
        )
    {
        Proposal storage p = _proposals[id];
        return (
            p.proposer,
            p.recipient,
            p.description,
            p.voteEnd,
            p.revealTallies,
            p.voterCount,
            p.finalized,
            p.settled,
            p.passed,
            p.executed,
            uint8(p.kind),
            p.tokenIn,
            p.tokenOut,
            p.canceled
        );
    }

    /// @notice Raw encrypted handles, for the frontend to request
    ///         decryption where the caller has ACL rights.
    function getHandles(uint256 id)
        external
        view
        returns (
            bytes32 amount,
            bytes32 forTally,
            bytes32 againstTally,
            bytes32 abstainTally,
            bytes32 verdict
        )
    {
        Proposal storage p = _proposals[id];
        return (
            euint256.unwrap(p.amount),
            euint256.unwrap(p.forTally),
            euint256.unwrap(p.againstTally),
            euint256.unwrap(p.abstainTally),
            ebool.unwrap(p.verdict)
        );
    }
}
