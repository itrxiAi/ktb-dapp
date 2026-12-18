// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract MockTurboFactory {
    mapping(bytes32 => address) internal pairs;

    function setPair(address tokenA, address tokenB, address pair) external {
        pairs[keccak256(abi.encodePacked(tokenA, tokenB))] = pair;
        pairs[keccak256(abi.encodePacked(tokenB, tokenA))] = pair;
    }

    function getPair(address tokenA, address tokenB) external view returns (address) {
        return pairs[keccak256(abi.encodePacked(tokenA, tokenB))];
    }
}

/// @dev Test router with a configurable linear output rate. It must be pre-funded
///      with output tokens. The production integration only relies on the same
///      Uniswap-V2-compatible external interface and measures actual output.
contract MockTurboRouter {
    address public immutable factory;
    uint256 public outputRateBps = 10_000;
    uint256 public swapCalls;

    constructor(address factory_) {
        factory = factory_;
    }

    function setOutputRateBps(uint256 newRateBps) external {
        outputRateBps = newRateBps;
    }

    function swapExactTokensForTokensSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external {
        require(path.length == 2, "bad path");
        require(deadline >= block.timestamp, "expired");
        IERC20(path[0]).transferFrom(msg.sender, address(this), amountIn);
        uint256 amountOut = (amountIn * outputRateBps) / 10_000;
        require(amountOut >= amountOutMin, "slippage");
        IERC20(path[1]).transfer(to, amountOut);
        swapCalls += 1;
    }
}
