// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title FakeUSDT
 * @notice 假 USDT，用于底池交易。
 *         小数位固定为 6，与 Polygon 主网真 USDT 一致。
 *
 *         假 USDT 只是池子的计价符号，没有任何兑付承诺：
 *         真实买卖全部走链下 OTC 通道，池子只承担价格展示职能。
 *
 *         noSwapPair 机制保留：锚定池（FakeUSDT/真USDT）禁止 swap，
 *         只允许 lpManager 加减池子，防止假U换走真U或污染锚定价。
 */
contract FakeUSDT is ERC20, ERC20Burnable, Ownable {
    /// @dev 禁止 swap 的池子地址（如 FakeUSDT/USDT 池，只允许 lpManager 加减池子）
    address public noSwapPair;
    /// @dev 唯一允许对 noSwapPair 加减池子的地址
    address public lpManager;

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
     * @dev 重写 _update：涉及 noSwapPair 的转账，只有 lpManager 发起的交易才放行。
     *      主池（KTB/FakeUSDT）不受限——池子保持开放，价格展示需要正常 swap。
     */
    function _update(address from, address to, uint256 value) internal virtual override {
        if (noSwapPair != address(0) && (from == noSwapPair || to == noSwapPair)) {
            require(tx.origin == lpManager, "FakeUSDT: only lpManager can interact with noSwapPair");
        }

        super._update(from, to, value);
    }
}
