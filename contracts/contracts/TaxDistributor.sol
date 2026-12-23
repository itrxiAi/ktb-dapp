// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface IUniswapV2Router02 {
    function getAmountsOut(uint256 amountIn, address[] calldata path) external view returns (uint256[] memory amounts);
    function swapExactTokensForTokensSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

/**
 * @title TaxDistributor
 * @notice KTB 卖税归集与分发合约，替代归集钱包 EOA。
 *
 *         流程：KTB 合约把卖税（KTB）归集到本合约 → 任何人可调用 execute()
 *         → 合约把全部 KTB 余额经 QuickSwap 沿 KTB/fUSDT 池卖出；
 *         池子转出 fUSDT 时 FakeUSDT 钩子自动从 Vault 兑付等量真 USDT 到本合约
 *         → 按实际到手的真 USDT 三份分发：生态/指定/创世分红热钱包。
 *
 *         残留的 fUSDT（记账符号，无价值）沉淀在合约内，可由 owner rescue 处理。
 *
 *         - 资金只能流向预设地址，触发者不接触资金，服务器无需持币私钥
 *         - minExecuteUsdt 实现"累计 50u 开始卖"：预期产出低于阈值时 execute 直接 revert
 *         - 分配比例、收款地址、滑点 owner 可调（丢权限后锁死）
 *         - 后端监听 Distributed 事件即可获得创世分红部分的准确金额
 */
contract TaxDistributor is Ownable {
    using SafeERC20 for IERC20;

    uint16 public constant BPS_DENOMINATOR = 10_000;

    IERC20 public immutable ktb;
    /// @dev 真 USDT：分发用代币（Vault 兑付到账）
    IERC20 public immutable usdt;
    /// @dev FakeUSDT：swap 路径输出代币（KTB/fUSDT 池的计价侧）
    IERC20 public immutable swapToken;
    IUniswapV2Router02 public immutable router;

    address public ecosystemWallet;
    address public designatedWallet;
    address public hotWallet;

    /// @dev 分配比例（基点）：生态/指定各占 ecosystemBps/designatedBps，剩余归创世分红
    uint16 public ecosystemBps = 2_500;
    uint16 public designatedBps = 2_500;

    /// @dev swap 滑点容差（基点），默认 100 = 1%
    uint16 public slippageBps = 100;

    /// @dev 预期 USDT 产出低于该值时 execute 拒绝执行（最小单位，6 位）
    uint256 public minExecuteUsdt;

    event Distributed(
        uint256 ktbSold,
        uint256 usdtReceived,
        uint256 ecosystemAmount,
        uint256 designatedAmount,
        uint256 hotWalletAmount
    );
    event WalletsUpdated(address ecosystemWallet, address designatedWallet, address hotWallet);
    event SplitUpdated(uint16 ecosystemBps, uint16 designatedBps);
    event SlippageUpdated(uint16 slippageBps);
    event MinExecuteUsdtUpdated(uint256 minExecuteUsdt);

    constructor(
        address ktb_,
        address usdt_,
        address swapToken_,
        address router_,
        address ecosystemWallet_,
        address designatedWallet_,
        address hotWallet_,
        address initialOwner
    ) Ownable(initialOwner) {
        require(
            ktb_ != address(0) && usdt_ != address(0) && swapToken_ != address(0) && router_ != address(0) &&
            ecosystemWallet_ != address(0) && designatedWallet_ != address(0) && hotWallet_ != address(0),
            "TaxDistributor: zero address"
        );
        ktb = IERC20(ktb_);
        usdt = IERC20(usdt_);
        swapToken = IERC20(swapToken_);
        router = IUniswapV2Router02(router_);
        ecosystemWallet = ecosystemWallet_;
        designatedWallet = designatedWallet_;
        hotWallet = hotWallet_;
        emit WalletsUpdated(ecosystemWallet_, designatedWallet_, hotWallet_);
    }

    function setWallets(address ecosystemWallet_, address designatedWallet_, address hotWallet_) external onlyOwner {
        require(
            ecosystemWallet_ != address(0) && designatedWallet_ != address(0) && hotWallet_ != address(0),
            "TaxDistributor: zero address"
        );
        ecosystemWallet = ecosystemWallet_;
        designatedWallet = designatedWallet_;
        hotWallet = hotWallet_;
        emit WalletsUpdated(ecosystemWallet_, designatedWallet_, hotWallet_);
    }

    /// @notice 两者之和必须小于 10000，差额即创世分红份额
    function setSplit(uint16 ecosystemBps_, uint16 designatedBps_) external onlyOwner {
        require(uint32(ecosystemBps_) + uint32(designatedBps_) < BPS_DENOMINATOR, "TaxDistributor: split too large");
        ecosystemBps = ecosystemBps_;
        designatedBps = designatedBps_;
        emit SplitUpdated(ecosystemBps_, designatedBps_);
    }

    function setSlippageBps(uint16 slippageBps_) external onlyOwner {
        require(slippageBps_ <= 2_000, "TaxDistributor: slippage too large");
        slippageBps = slippageBps_;
        emit SlippageUpdated(slippageBps_);
    }

    function setMinExecuteUsdt(uint256 minExecuteUsdt_) external onlyOwner {
        minExecuteUsdt = minExecuteUsdt_;
        emit MinExecuteUsdtUpdated(minExecuteUsdt_);
    }

    /// @notice 当前 KTB 余额的预期 USDT 产出（不考虑手续费折扣，仅供前端展示/阈值判断）
    function quoteUsdtOut() public view returns (uint256) {
        uint256 balance = ktb.balanceOf(address(this));
        if (balance == 0) return 0;
        address[] memory path = new address[](2);
        path[0] = address(ktb);
        path[1] = address(swapToken);
        try router.getAmountsOut(balance, path) returns (uint256[] memory amounts) {
            return amounts[amounts.length - 1];
        } catch {
            return 0;
        }
    }

    /**
     * @notice 把合约内全部 KTB 沿 KTB/fUSDT 池卖出，Vault 兑付的真 USDT 按比例分发。任何人可触发。
     *         预期产出低于 minExecuteUsdt 时拒绝执行（"累计 50u 开始卖"）。
     */
    function execute() external {
        uint256 balance = ktb.balanceOf(address(this));
        require(balance > 0, "TaxDistributor: nothing to sell");

        address[] memory path = new address[](2);
        path[0] = address(ktb);
        path[1] = address(swapToken);

        uint256[] memory amounts = router.getAmountsOut(balance, path);
        uint256 expectedOut = amounts[amounts.length - 1];
        require(expectedOut >= minExecuteUsdt, "TaxDistributor: below threshold");

        uint256 amountOutMin = expectedOut * uint256(BPS_DENOMINATOR - slippageBps) / uint256(BPS_DENOMINATOR);

        ktb.forceApprove(address(router), balance);
        uint256 beforeBal = usdt.balanceOf(address(this));
        router.swapExactTokensForTokensSupportingFeeOnTransferTokens(
            balance,
            amountOutMin,
            path,
            address(this),
            block.timestamp + 600
        );
        uint256 received = usdt.balanceOf(address(this)) - beforeBal;
        require(received > 0, "TaxDistributor: nothing received");

        uint256 ecosystemAmount = received * uint256(ecosystemBps) / uint256(BPS_DENOMINATOR);
        uint256 designatedAmount = received * uint256(designatedBps) / uint256(BPS_DENOMINATOR);
        uint256 hotWalletAmount = received - ecosystemAmount - designatedAmount;

        usdt.safeTransfer(ecosystemWallet, ecosystemAmount);
        usdt.safeTransfer(designatedWallet, designatedAmount);
        usdt.safeTransfer(hotWallet, hotWalletAmount);

        emit Distributed(balance, received, ecosystemAmount, designatedAmount, hotWalletAmount);
    }

    /// @notice 回收误转入的代币（owner）。KTB/USDT 本身也可回收，owner 本就掌握分配参数。
    function rescue(address token, address to, uint256 amount) external onlyOwner {
        require(to != address(0), "TaxDistributor: zero address");
        IERC20(token).safeTransfer(to, amount);
    }
}
