// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Staking} from "../Staking.sol";

contract StakingV2 is Staking {
    function stakingImplementationVersion() external pure returns (uint256) {
        return 2;
    }
}
