// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @dev Minimal Uniswap V2 pair stand-in: it can hold ERC20 balances and exposes sync().
contract MockPair {
    uint256 public syncCalls;

    function sync() external {
        syncCalls += 1;
    }
}
