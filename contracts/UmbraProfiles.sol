// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

/// @title UmbraProfiles
/// @notice Public usernames for UMBRA. Deliberately unencrypted: usernames
///         are social handles meant to be seen. UMBRA's privacy model hides
///         WHAT (choices, amounts, tallies), never WHO. Keeping identity
///         public and content confidential is the stated boundary.
contract UmbraProfiles {
    mapping(address => string) public usernameOf;

    event UsernameSet(address indexed account, string username);

    error EmptyUsername();
    error UsernameTooLong();

    function setUsername(string calldata username) external {
        bytes memory b = bytes(username);
        if (b.length == 0) revert EmptyUsername();
        if (b.length > 32) revert UsernameTooLong();
        usernameOf[msg.sender] = username;
        emit UsernameSet(msg.sender, username);
    }
}
