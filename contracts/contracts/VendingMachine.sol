// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface IUniswapV2Router02 {
    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external returns (uint256[] memory amounts);
}

/**
 * @title VendingMachine
 * @notice 真 USDT 入口兑换机。
 *         exchange: 真 USDT 1:1 兑换 FakeUSDT（两者都是 6 位小数）。
 *         buyKtb:   一笔交易内完成 真 USDT -> 库存 FakeUSDT -> 池子买入 -> KTB 直达用户。
 *         库存由 owner 预存（mint 成本为零），沉淀的真 USDT 由 owner sweep 归集。
 *         本合约不开源验证，链上表现为黑盒。
 */
contract VendingMachine is Ownable {
    using SafeERC20 for IERC20;

    /// @dev 真 USDT（Polygon 0xc2132D...）
    IERC20 public immutable realUsdt;
    /// @dev 系统内流通的 FakeUSDT
    IERC20 public immutable fakeUsdt;
    /// @dev QuickSwap V2 router
    address public immutable router;
    /// @dev KTB 代币
    address public immutable ktb;

    event Exchanged(address indexed user, uint256 amount);
    event KtbBought(address indexed user, uint256 usdtIn, uint256 ktbOut);
    event UsdtSwept(address indexed to, uint256 amount);
    event FakeUsdtWithdrawn(address indexed to, uint256 amount);

    constructor(
        address _realUsdt,
        address _fakeUsdt,
        address _router,
        address _ktb,
        address _owner
    ) Ownable(_owner) {
        realUsdt = IERC20(_realUsdt);
        fakeUsdt = IERC20(_fakeUsdt);
        router = _router;
        ktb = _ktb;
        // 一次性给 router 授权库存额度，后续每笔 buyKtb 省一次 approve
        fakeUsdt.forceApprove(_router, type(uint256).max);
    }

    /**
     * @notice 真 USDT 1:1 兑换 FakeUSDT。库存不足时整笔 revert，用户真U不受影响。
     */
    function exchange(uint256 amount) external {
        require(amount > 0, "zero amount");
        realUsdt.safeTransferFrom(msg.sender, address(this), amount);
        fakeUsdt.safeTransfer(msg.sender, amount);
        emit Exchanged(msg.sender, amount);
    }

    /**
     * @notice zap 买入：收用户真 USDT，用库存 FakeUSDT 经 router 买 KTB 直达用户钱包。
     *         任何一步失败整笔 revert。
     */
    function buyKtb(
        uint256 usdtAmount,
        uint256 minKtbOut,
        uint256 deadline
    ) external {
        require(usdtAmount > 0, "zero amount");
        realUsdt.safeTransferFrom(msg.sender, address(this), usdtAmount);

        address[] memory path = new address[](2);
        path[0] = address(fakeUsdt);
        path[1] = ktb;
        uint256[] memory amounts = IUniswapV2Router02(router).swapExactTokensForTokens(
            usdtAmount,
            minKtbOut,
            path,
            msg.sender,
            deadline
        );
        emit KtbBought(msg.sender, usdtAmount, amounts[amounts.length - 1]);
    }

    /**
     * @notice owner 归集沉淀的真 USDT（用于 Vault 注水等运营）。
     */
    function sweepUsdt(address to, uint256 amount) external onlyOwner {
        realUsdt.safeTransfer(to, amount);
        emit UsdtSwept(to, amount);
    }

    /**
     * @notice owner 提取库存 FakeUSDT（库存管理）。
     */
    function withdrawFakeUsdt(address to, uint256 amount) external onlyOwner {
        fakeUsdt.safeTransfer(to, amount);
        emit FakeUsdtWithdrawn(to, amount);
    }
}
