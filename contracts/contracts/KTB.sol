// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

interface IUniswapV2Pair {
    function sync() external;
}

/**
 * @title KTB token
 * @notice Fixed-supply ERC-20 with a sell-only DEX tax and keeper-driven pool deflation.
 *
 * - Buys from registered pairs and plain P2P transfers are tax-free.
 * - Sells to registered pairs pay `sellTaxBps` to `taxWallet` in KTB.
 * - The contract never swaps tax tokens; realization and distribution are off-chain keeper jobs.
 * - `burner` can burn 1% of a registered pair's KTB balance, capped by `POOL_FLOOR`, then syncs the pair.
 */
contract KTB is ERC20, Ownable2Step, Pausable {
    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant POOL_DECAY_BPS = 100;

    /// @notice Sell tax in basis points. Default deployment value is 600 (6%).
    uint16 public sellTaxBps;

    /// @notice Minimum KTB balance that must remain in a pair after pool deflation.
    uint256 public immutable POOL_FLOOR;

    /// @notice Wallet receiving the sell tax in KTB.
    address public taxWallet;

    /// @notice Hot keeper key authorized to call `burnFromPair`, separated from owner.
    address public burner;

    /// @notice Registered DEX pair addresses.
    mapping(address => bool) public isPair;
    /// @notice Addresses exempt from sell tax on either side of a transfer.
    mapping(address => bool) public isFeeExempt;
    /// @notice Addresses authorized to update the sell tax.
    mapping(address => bool) public isTaxAdmin;

    event PairUpdated(address indexed pair, bool isPair);
    event FeeExemptUpdated(address indexed account, bool exempt);
    event TaxUpdated(uint16 oldTaxBps, uint16 newTaxBps);
    event TaxWalletUpdated(address indexed previousWallet, address indexed newWallet);
    event TaxAdminUpdated(address indexed account, bool allowed);
    event BurnerUpdated(address indexed previousBurner, address indexed newBurner);
    event PoolBurned(address indexed pair, uint256 amount);

    error ZeroAddress();
    error SameAddress();
    error NotAPair();
    error NotBurner();
    error NotTaxAdmin();
    error InvalidTaxBps();
    error PoolFloorReached();
    error NothingToBurn();
    error TaxWalletMustBeExempt();

    modifier onlyBurner() {
        if (msg.sender != burner) revert NotBurner();
        _;
    }

    /**
     * @param name_             Token name.
     * @param symbol_           Token symbol.
     * @param initialSupply     Initial supply in whole tokens; minted once to `initialHolder`.
     * @param initialHolder     Recipient of the fixed initial supply.
     * @param taxWallet_        Initial receiver of the sell tax.
     * @param hotWallet         Operational hot wallet, fee-exempted at construction.
     * @param treasury          Treasury wallet, fee-exempted at construction.
     * @param initialOwner      Initial contract owner.
     * @param burner_           Initial keeper authorized to call `burnFromPair`.
     * @param poolFloor_        Pair KTB balance floor, in token wei units.
     * @param initialSellTaxBps_ Initial sell-only tax in bps.
     */
    constructor(
        string memory name_,
        string memory symbol_,
        uint256 initialSupply,
        address initialHolder,
        address taxWallet_,
        address hotWallet,
        address treasury,
        address initialOwner,
        address burner_,
        uint256 poolFloor_,
        uint16 initialSellTaxBps_
    ) ERC20(name_, symbol_) Ownable(initialOwner) {
        if (
            initialHolder == address(0) ||
            taxWallet_ == address(0) ||
            hotWallet == address(0) ||
            treasury == address(0) ||
            initialOwner == address(0) ||
            burner_ == address(0)
        ) revert ZeroAddress();
        if (initialSellTaxBps_ > BPS_DENOMINATOR) revert InvalidTaxBps();

        sellTaxBps = initialSellTaxBps_;
        emit TaxUpdated(0, initialSellTaxBps_);

        POOL_FLOOR = poolFloor_;

        taxWallet = taxWallet_;
        emit TaxWalletUpdated(address(0), taxWallet_);

        burner = burner_;
        emit BurnerUpdated(address(0), burner_);

        _setFeeExempt(address(this), true);
        _setFeeExempt(taxWallet_, true);
        _setFeeExempt(hotWallet, true);
        _setFeeExempt(treasury, true);

        _mint(initialHolder, initialSupply * (10 ** decimals()));
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    function setPair(address pair, bool isPair_) external onlyOwner {
        if (pair == address(0)) revert ZeroAddress();
        isPair[pair] = isPair_;
        emit PairUpdated(pair, isPair_);
    }

    function setFeeExempt(address account, bool exempt) external onlyOwner {
        if (account == taxWallet && !exempt) revert TaxWalletMustBeExempt();
        _setFeeExempt(account, exempt);
    }

    function _setFeeExempt(address account, bool exempt) internal {
        if (account == address(0)) revert ZeroAddress();
        isFeeExempt[account] = exempt;
        emit FeeExemptUpdated(account, exempt);
    }

    function setTaxWallet(address newWallet) external onlyOwner {
        if (newWallet == address(0)) revert ZeroAddress();
        address previous = taxWallet;
        if (newWallet == previous) revert SameAddress();
        taxWallet = newWallet;
        _setFeeExempt(newWallet, true);
        emit TaxWalletUpdated(previous, newWallet);
    }

    function setSellTaxBps(uint16 newTaxBps) external {
        if (msg.sender != owner() && !isTaxAdmin[msg.sender]) revert NotTaxAdmin();
        if (newTaxBps > BPS_DENOMINATOR) revert InvalidTaxBps();
        emit TaxUpdated(sellTaxBps, newTaxBps);
        sellTaxBps = newTaxBps;
    }

    function setTaxAdmin(address account, bool allowed) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        isTaxAdmin[account] = allowed;
        emit TaxAdminUpdated(account, allowed);
    }

    function setBurner(address newBurner) external onlyOwner {
        if (newBurner == address(0)) revert ZeroAddress();
        address previous = burner;
        if (newBurner == previous) revert SameAddress();
        burner = newBurner;
        emit BurnerUpdated(previous, newBurner);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ---------------------------------------------------------------------
    // Pool deflation
    // ---------------------------------------------------------------------

    /// @notice Burn 1% of a registered pair's KTB balance, capped by POOL_FLOOR, then call `sync()`.
    function burnFromPair(address pair) external onlyBurner {
        if (!isPair[pair]) revert NotAPair();
        uint256 balance = balanceOf(pair);
        if (balance <= POOL_FLOOR) revert PoolFloorReached();

        uint256 desiredBurn = (balance * POOL_DECAY_BPS) / BPS_DENOMINATOR;
        uint256 maxBurn = balance - POOL_FLOOR;
        uint256 toBurn = desiredBurn > maxBurn ? maxBurn : desiredBurn;
        if (toBurn == 0) revert NothingToBurn();

        _burn(pair, toBurn);
        IUniswapV2Pair(pair).sync();
        emit PoolBurned(pair, toBurn);
    }

    /// @notice Amount that can still be burned from `pair` before reaching POOL_FLOOR.
    function burnableFromPair(address pair) external view returns (uint256) {
        if (!isPair[pair]) return 0;
        uint256 balance = balanceOf(pair);
        return balance > POOL_FLOOR ? balance - POOL_FLOOR : 0;
    }

    // ---------------------------------------------------------------------
    // Transfer hook
    // ---------------------------------------------------------------------

    function _update(address from, address to, uint256 value) internal override whenNotPaused {
        if (from == address(0) || to == address(0)) {
            super._update(from, to, value);
            return;
        }

        if (isFeeExempt[from] || isFeeExempt[to]) {
            super._update(from, to, value);
            return;
        }

        // Only sells into a registered pair are taxed. Buys from a pair and P2P transfers are free.
        if (isPair[to]) {
            uint256 fee = (value * sellTaxBps) / BPS_DENOMINATOR;
            if (fee > 0) {
                super._update(from, taxWallet, fee);
            }
            super._update(from, to, value - fee);
            return;
        }

        super._update(from, to, value);
    }
}
