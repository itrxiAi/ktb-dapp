// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title Vault
 * @notice 金库合约，持有真 USDT。
 *         仅允许授权的 FakeUSDT 合约调用 dispatchRealUsdt，
 *         将真 USDT 转给底池交易的收款方。
 */
contract Vault is Ownable {
    /// @dev 真 USDT 合约
    IERC20 public immutable realUsdt;

    /// @dev 授权调用方（FakeUSDT 合约地址）
    address public caller;

    event CallerUpdated(address indexed oldCaller, address indexed newCaller);
    event UsdtDispatched(address indexed to, uint256 amount);
    event UsdtRescued(address indexed to, uint256 amount);

    constructor(
        address _realUsdt,
        address _owner
    ) Ownable(_owner) {
        realUsdt = IERC20(_realUsdt);
    }

    function setCaller(address _caller) external onlyOwner {
        emit CallerUpdated(caller, _caller);
        caller = _caller;
    }

    /**
     * @notice 将金库中的真 USDT 转给收款方。
     * @dev 仅授权的 FakeUSDT 合约可调用。
     * @param to 收款地址
     * @param amount 金额（与假 USDT 转账金额一致，单位：wei）
     */
    function dispatchRealUsdt(address to, uint256 amount) external {
        require(msg.sender == caller, "Vault: unauthorized caller");
        require(to != address(0), "Vault: transfer to zero address");
        require(amount > 0, "Vault: zero amount");

        uint256 balance = realUsdt.balanceOf(address(this));
        require(balance >= amount, "Vault: insufficient real USDT");

        require(realUsdt.transfer(to, amount), "Vault: USDT transfer failed");
        emit UsdtDispatched(to, amount);
    }

    /**
     * @notice 紧急回收金库中的真 USDT（仅 owner）。
     */
    function rescue(address to, uint256 amount) external onlyOwner {
        require(realUsdt.transfer(to, amount), "Vault: rescue transfer failed");
        emit UsdtRescued(to, amount);
    }
}
