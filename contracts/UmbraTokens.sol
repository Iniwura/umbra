// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

/// ============================================================================
/// UMBRA token pair
/// ----------------------------------------------------------------------------
/// UmbraVotesToken: plain OpenZeppelin ERC20Votes. Deliberately unmodified:
///                    this is the "existing open-source protocol" whose
///                    checkpointed voting power UMBRA builds on. Weight is
///                    public (ERC-20 balances already are); privacy is added
///                    in the layer above, never by forking the base.
///
/// ConfidentialUSD: ERC-7984 confidential token (iExec Nox implementation)
///                    used as the treasury asset. Balances and transfer
///                    amounts are encrypted handles. Mint amounts are public
///                    at mint time (demo faucet); everything after is private.
/// ============================================================================

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {Nox, euint256} from "@iexec-nox/nox-protocol-contracts/contracts/sdk/Nox.sol";
import {ERC7984} from "@iexec-nox/nox-confidential-contracts/contracts/token/ERC7984.sol";

contract UmbraVotesToken is ERC20, ERC20Permit, ERC20Votes {
    uint256 public constant FAUCET_AMOUNT = 100e18;

    /// @notice Tracks whether an address has already claimed the demo
    ///         faucet. Without this, voting weight would be mintable
    ///         without limit, defeating the entire point of a weighted
    ///         vote. One claim per address, enforced on-chain, not just
    ///         hidden behind a UI button.
    mapping(address => bool) public hasClaimedFaucet;

    error AlreadyClaimed();

    constructor() ERC20("Umbra Votes", "UMV") ERC20Permit("Umbra Votes") {}

    /// @notice Demo faucet: each address may claim a fixed allotment of
    ///         voting tokens exactly once, and is self-delegated in the
    ///         same transaction so the claim is immediately active weight.
    ///         `delegate(other)` remains available separately for anyone
    ///         who wants to hand their weight to a different address.
    function faucet() external {
        if (hasClaimedFaucet[msg.sender]) revert AlreadyClaimed();
        hasClaimedFaucet[msg.sender] = true;
        _mint(msg.sender, FAUCET_AMOUNT);
        if (delegates(msg.sender) == address(0)) {
            _delegate(msg.sender, msg.sender);
        }
    }

    // ---- required OZ v5 overrides ----

    function _update(address from, address to, uint256 value)
        internal
        override(ERC20, ERC20Votes)
    {
        super._update(from, to, value);
    }

    function nonces(address owner)
        public
        view
        override(ERC20Permit, Nonces)
        returns (uint256)
    {
        return super.nonces(owner);
    }
}

contract ConfidentialUSD is ERC7984, Ownable {
    constructor()
        ERC7984("Confidential USD", "cUSD", "")
        Ownable(msg.sender)
    {}

    /// @notice Owner mint for seeding the DAO treasury. The plaintext
    ///         amount is visible in this transaction only; the resulting
    ///         balance handle and all subsequent transfers are encrypted.
    function mint(address to, uint256 amount) external onlyOwner {
        euint256 encAmount = Nox.toEuint256(amount);
        _mint(to, encAmount);
    }
}

/// @notice Plain, unmodified-standard ERC-20 used for the confidential
///         treasury swap demo. The privacy in the swap flow comes from the
///         sealed DECISION (the encrypted amountIn held by the governor),
///         not from the asset. Uniswap requires standard ERC-20s.
contract DemoERC20 is ERC20, Ownable {
    constructor(string memory name_, string memory symbol_)
        ERC20(name_, symbol_)
        Ownable(msg.sender)
    {}

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
