// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface IVault {
    /// @notice 将金库中的真 USDT 转给收款方
    function dispatchRealUsdt(address to, uint256 amount) external;
}

/**
 * @title FakeUSDT
 * @notice 假 USDT，用于底池交易。
 *         小数位固定为 6，与 Polygon 主网真 USDT 一致，
 *         保证 FakeUSDT 与真 USDT 按 1:1 数量兑付时单位对齐。
 *
 *         当底池地址（pair）因卖出而向其他地址转账时，自动调用 Vault
 *         将等量真 USDT 从金库转给收款方。
 *
 *         区分卖币与撤池子：lpManager 发起 removeLiquidity 时不触发 Vault，
 *         其他人从 pair 收 FakeUSDT 视为卖币，触发 Vault 转真 USDT。
 */
contract FakeUSDT is ERC20, ERC20Burnable, Ownable {
    /// @dev 底池地址（QuickSwap Pair），只有该地址转出时才触发 Vault 调用
    address public pair;

    /// @dev Vault 合约地址
    address public vault;

    /// @dev 禁止 swap 的池子地址（如 FakeUSDT/USDT 池，只允许 lpManager 加减池子）
    address public noSwapPair;
    /// @dev 唯一允许对 noSwapPair 加减池子的地址
    address public lpManager;

    event PairUpdated(address indexed oldPair, address indexed newPair);
    event VaultUpdated(address indexed oldVault, address indexed newVault);
    event RealUsdtDispatched(address indexed from, address indexed to, uint256 amount);
    event NoSwapPairUpdated(address indexed oldPair, address indexed newPair);
    event LpManagerUpdated(address indexed oldManager, address indexed newManager);

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 initialSupply,
        address initialOwner
    ) ERC20(name_, symbol_) Ownable(initialOwner) {
        lpManager = initialOwner;
        _mint(initialOwner, initialSupply * 10 ** decimals());
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    function setPair(address _pair) external onlyOwner {
        emit PairUpdated(pair, _pair);
        pair = _pair;
    }

    function setVault(address _vault) external onlyOwner {
        emit VaultUpdated(vault, _vault);
        vault = _vault;
    }

    /**
     * @notice 设置禁止 swap 的池子（如 FakeUSDT/USDT 池）。
     *         该池只允许 lpManager 加减池子，其他地址涉及该池的转账全部拒绝。
     */
    function setNoSwapPair(address _pair) external onlyOwner {
        emit NoSwapPairUpdated(noSwapPair, _pair);
        noSwapPair = _pair;
    }

    /**
     * @notice 设置唯一允许对 noSwapPair 加减池子的地址。
     */
    function setLpManager(address _manager) external onlyOwner {
        emit LpManagerUpdated(lpManager, _manager);
        lpManager = _manager;
    }

    /**
     * @dev 重写 _update：当 FakeUSDT 从 pair 流出（from==pair, to!=pair）时，
     *      判断是卖币还是撤池子：
     *      - tx.origin == lpManager → 撤池子（lpManager 发起 removeLiquidity）→ 不触发 Vault
     *      - 其他 → 卖币（swap）→ 触发 Vault 转真 USDT
     */
    function _update(address from, address to, uint256 value) internal virtual override {
        // ── noSwapPair 检查：只允许 lpManager 加减池子，禁止任何 swap ──
        if (noSwapPair != address(0) && (from == noSwapPair || to == noSwapPair)) {
            require(tx.origin == lpManager, "FakeUSDT: only lpManager can interact with noSwapPair");
        }

        super._update(from, to, value);

        if (pair == address(0) || vault == address(0)) return;
        if (from != pair || to == pair) return;

        // lpManager 撤池子，不触发 Vault
        if (tx.origin == lpManager) return;

        // 其他人卖币（swap），触发 Vault 转真 USDT
        IVault(vault).dispatchRealUsdt(to, value);
        emit RealUsdtDispatched(from, to, value);
    }
}
