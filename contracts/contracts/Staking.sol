// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";

interface IUniswapV2Factory {
    function getPair(address tokenA, address tokenB) external view returns (address pair);
}

interface IUniswapV2Router02 {
    function factory() external view returns (address);

    function swapExactTokensForTokensSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

/**
 * @title KTB Staking
 * @notice Internal-position staking for FLEXIBLE / FIXED_180 / FIXED_360 with
 *         lazy accrual every six hours and turbo-gated reward claims.
 *
 *         Accounting rules implemented here:
 *         - reward per completed 6h period = (principal + unclaimedReward) * totalApr / 1460
 *         - unclaimed rewards compound but remain rewards, never principal
 *         - fixed positions release principal linearly every 6h and stop interest at maturity
 *         - flexible positions have a 24h cooldown and support partial/full redemption
 *         - rewards can only be claimed through the turbo buy path
 *         - staked principal, turbo locks and the reward pool are accounted separately
 */
contract Staking is Initializable, Ownable2StepUpgradeable, ReentrancyGuardUpgradeable, UUPSUpgradeable {
    using SafeERC20 for IERC20;

    uint256 public constant PERIOD = 6 hours;
    uint256 public constant PERIODS_PER_YEAR = 1460;
    uint256 public constant FLEXIBLE_COOLDOWN = 24 hours;
    uint256 public constant TURBO_LOCK_DURATION = 24 hours;
    uint256 public constant BPS_DENOMINATOR = 10_000;

    uint8 public constant FLEXIBLE = 0;
    uint8 public constant FIXED_180 = 1;
    uint8 public constant FIXED_360 = 2;

    struct Position {
        address owner;
        uint8 stakeType;        // 0=FLEXIBLE 1=FIXED_180 2=FIXED_360
        uint256 principal;      // remaining principal (decreases on redemption)
        uint256 initialPrincipal; // original principal, used for fixed linear release
        uint256 unclaimedReward;// unclaimed reward; compounds but keeps reward semantics
        uint256 redeemablePrincipal; // released but not yet redeemed principal (fixed terms)
        uint256 startTime;
        uint256 lastSettledPeriod;   // number of position-local 6h periods already settled
        uint256 activatedAt;    // flexible activation marker (0=not activated)
        bool closed;
    }

    struct TurboLock {
        uint256 amount;
        uint256 unlockTime;
        bool withdrawn;
    }

    IERC20 public ktb;
    IERC20 public usdt;
    IUniswapV2Router02 public router;
    address public pair;

    /// @notice KTB inventory accounting. rewardPool is unreserved reward funding;
    ///         accrued user rewards are liabilities but are not reserved per user.
    uint256 public rewardPool;
    uint256 public totalStakedPrincipal;
    uint256 public totalTurboLocked;

    /// @notice Required turbo buy amount per claimed reward, in bps. 10_000 = 1:1.
    uint256 public turboRatioBps;

    mapping(uint8 => uint256) public baseAprBps;
    mapping(uint8 => uint256) public bonusAprBps;

    uint256 public nextPositionId;
    mapping(uint256 => Position) public positions;
    mapping(address => uint256[]) internal userPositionIds;
    mapping(address => TurboLock[]) internal turboLocks;

    event Staked(
        uint256 indexed positionId,
        address indexed owner,
        uint8 indexed stakeType,
        uint256 amount,
        uint256 startTime
    );
    event RewardAccrued(
        uint256 indexed positionId,
        address indexed owner,
        uint256 periods,
        uint256 amount,
        uint256 unclaimedReward
    );
    event RewardClaimed(uint256 indexed positionId, address indexed owner, uint256 amount);
    event PrincipalRedeemed(
        uint256 indexed positionId,
        address indexed owner,
        uint256 amount,
        uint256 remainingPrincipal
    );
    event PositionTransferred(uint256 indexed positionId, address indexed from, address indexed to);
    event Activated(uint256 indexed positionId, address indexed owner, uint256 activatedAt);
    event PositionClosed(uint256 indexed positionId, address indexed owner);
    event TurboBought(
        uint256 indexed positionId,
        address indexed owner,
        uint256 indexed lockIndex,
        uint256 usdtSpent,
        uint256 ktbBought,
        uint256 requiredKtb,
        uint256 lockDuration,
        uint256 unlockTime
    );
    event TurboWithdrawn(address indexed owner, uint256 indexed lockIndex, uint256 amount);
    event RewardsFunded(address indexed funder, uint256 amount, uint256 rewardPool);
    event BaseAprUpdated(uint8 indexed stakeType, uint256 oldBps, uint256 newBps);
    event BonusAprUpdated(uint8 indexed stakeType, uint256 oldBps, uint256 newBps);
    event TurboRatioUpdated(uint256 oldBps, uint256 newBps);

    error ZeroAddress();
    error InvalidAmount();
    error InvalidStakeType();
    error InvalidPosition();
    error NotPositionOwner();
    error PositionAlreadyClosed();
    error NotFlexiblePosition();
    error FixedPositionNotTransferable();
    error CooldownNotElapsed(uint256 availableAt);
    error AlreadyActivated();
    error ExceedsRedeemable(uint256 requested, uint256 available);
    error InsufficientReward(uint256 requested, uint256 available);
    error InsufficientRewardPool(uint256 required, uint256 available);
    error TurboBuyInsufficient(uint256 bought, uint256 required);
    error TurboSlippageExceeded(uint256 bought, uint256 minOut);
    error InvalidTurboLock();
    error TurboLockStillLocked(uint256 unlockTime);
    error TurboLockAlreadyWithdrawn();
    error PairMismatch(address expected, address actual);

    /**
     * @param ktb_                  KTB token address.
     * @param usdt_                 USDT token address used for turbo buys.
     * @param router_               QuickSwap-compatible V2 router address.
     * @param pair_                 Configured KTB/USDT pair address.
     * @param initialOwner          Ownable2Step owner.
     * @param baseAprBps_           Base APR bps for [FLEXIBLE, FIXED_180, FIXED_360].
     * @param bonusAprBps_          Bonus APR bps for [FLEXIBLE, FIXED_180, FIXED_360].
     * @param turboRatioBps_        Required turbo buy / reward claim ratio in bps.
     */
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address ktb_,
        address usdt_,
        address router_,
        address pair_,
        address initialOwner,
        uint256[3] memory baseAprBps_,
        uint256[3] memory bonusAprBps_,
        uint256 turboRatioBps_
    ) external initializer {
        if (ktb_ == address(0) || usdt_ == address(0) || router_ == address(0) || pair_ == address(0) || initialOwner == address(0)) {
            revert ZeroAddress();
        }
        if (turboRatioBps_ == 0) revert InvalidAmount();

        __Ownable_init(initialOwner);
        __Ownable2Step_init();
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();

        nextPositionId = 1;
        ktb = IERC20(ktb_);
        usdt = IERC20(usdt_);
        router = IUniswapV2Router02(router_);
        pair = pair_;

        for (uint256 i = 0; i < 3; i++) {
            uint8 stakeType = uint8(i);
            baseAprBps[stakeType] = baseAprBps_[i];
            bonusAprBps[stakeType] = bonusAprBps_[i];
            emit BaseAprUpdated(stakeType, 0, baseAprBps_[i]);
            emit BonusAprUpdated(stakeType, 0, bonusAprBps_[i]);
        }

        turboRatioBps = turboRatioBps_;
        emit TurboRatioUpdated(0, turboRatioBps_);
    }

    // ---------------------------------------------------------------------
    // Staking and positions
    // ---------------------------------------------------------------------

    /// @notice Create a new internal position. Multiple positions per user are allowed.
    function stake(uint8 stakeType, uint256 amount) external nonReentrant returns (uint256 positionId) {
        _requireValidStakeType(stakeType);
        if (amount == 0) revert InvalidAmount();

        _syncRewardPool();

        positionId = nextPositionId++;
        Position storage pos = positions[positionId];
        pos.owner = msg.sender;
        pos.stakeType = stakeType;
        pos.principal = amount;
        pos.initialPrincipal = amount;
        pos.startTime = block.timestamp;
        pos.lastSettledPeriod = 0;

        totalStakedPrincipal += amount;
        userPositionIds[msg.sender].push(positionId);

        ktb.safeTransferFrom(msg.sender, address(this), amount);

        emit Staked(positionId, msg.sender, stakeType, amount, block.timestamp);
    }

    /// @notice Flexible-position activation marker. It does not change accrual semantics.
    function activate(uint256 positionId) external nonReentrant {
        Position storage pos = _ownedPosition(positionId);
        if (pos.stakeType != FLEXIBLE) revert NotFlexiblePosition();
        if (block.timestamp < pos.startTime + FLEXIBLE_COOLDOWN) {
            revert CooldownNotElapsed(pos.startTime + FLEXIBLE_COOLDOWN);
        }
        if (pos.activatedAt != 0) revert AlreadyActivated();

        _settlePosition(positionId, pos);
        pos.activatedAt = block.timestamp;
        emit Activated(positionId, msg.sender, block.timestamp);
    }

    /**
     * @notice Redeem principal. Flexible positions can be fully or partially redeemed
     *         after the 24h cooldown. Fixed positions can redeem only the already
     *         linearly released amount; unreleased principal cannot be redeemed.
     */
    function redeemPrincipal(uint256 positionId, uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        Position storage pos = _ownedPosition(positionId);
        _settlePosition(positionId, pos);

        if (pos.stakeType == FLEXIBLE) {
            if (block.timestamp < pos.startTime + FLEXIBLE_COOLDOWN) {
                revert CooldownNotElapsed(pos.startTime + FLEXIBLE_COOLDOWN);
            }
            if (amount > pos.principal) revert ExceedsRedeemable(amount, pos.principal);
        } else {
            if (amount > pos.redeemablePrincipal) {
                revert ExceedsRedeemable(amount, pos.redeemablePrincipal);
            }
            pos.redeemablePrincipal -= amount;
        }

        pos.principal -= amount;
        totalStakedPrincipal -= amount;

        emit PrincipalRedeemed(positionId, msg.sender, amount, pos.principal);
        _closeIfEmpty(positionId, pos);

        ktb.safeTransfer(msg.sender, amount);
    }

    /// @notice Transfer a flexible internal position. All unclaimed rewards move with it.
    function transferPosition(uint256 positionId, address to) external nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        Position storage pos = _ownedPosition(positionId);
        if (pos.stakeType != FLEXIBLE) revert FixedPositionNotTransferable();
        if (to == msg.sender) revert InvalidAmount();

        _settlePosition(positionId, pos);

        address from = pos.owner;
        pos.owner = to;
        _removeUserPosition(from, positionId);
        userPositionIds[to].push(positionId);

        emit PositionTransferred(positionId, from, to);
    }

    // ---------------------------------------------------------------------
    // Turbo reward claim
    // ---------------------------------------------------------------------

    /**
     * @notice Claim accrued reward through the turbo path.
     *
     *         The caller supplies exactly `usdtAmountIn` USDT. The contract swaps it
     *         through the configured V2 router using the fee-on-transfer-compatible
     *         method. The actual KTB output must satisfy both the caller's
     *         `minKtbOut` and the configured reward/buy ratio. All purchased KTB is
     *         locked for 24h; the requested reward amount is sent immediately.
     *
     * @return lockIndex Index of the created turbo lock for `msg.sender`.
     */
    function claimReward(
        uint256 positionId,
        uint256 rewardAmount,
        uint256 usdtAmountIn,
        uint256 minKtbOut,
        uint256 deadline
    ) external nonReentrant returns (uint256 lockIndex) {
        if (rewardAmount == 0 || usdtAmountIn == 0) revert InvalidAmount();
        Position storage pos = _ownedPosition(positionId);
        _syncRewardPool();
        _settlePosition(positionId, pos);

        if (rewardAmount > pos.unclaimedReward) {
            revert InsufficientReward(rewardAmount, pos.unclaimedReward);
        }
        if (rewardPool < rewardAmount) {
            revert InsufficientRewardPool(rewardAmount, rewardPool);
        }

        uint256 requiredKtb = (rewardAmount * uint256(turboRatioBps) + BPS_DENOMINATOR - 1) / BPS_DENOMINATOR;

        pos.unclaimedReward -= rewardAmount;
        rewardPool -= rewardAmount;

        address actualPair = IUniswapV2Factory(router.factory()).getPair(address(usdt), address(ktb));
        if (actualPair != pair) revert PairMismatch(pair, actualPair);

        uint256 ktbBefore = ktb.balanceOf(address(this));
        usdt.safeTransferFrom(msg.sender, address(this), usdtAmountIn);
        usdt.forceApprove(address(router), usdtAmountIn);

        address[] memory path = new address[](2);
        path[0] = address(usdt);
        path[1] = address(ktb);
        router.swapExactTokensForTokensSupportingFeeOnTransferTokens(
            usdtAmountIn,
            minKtbOut,
            path,
            address(this),
            deadline
        );
        usdt.forceApprove(address(router), 0);

        uint256 bought = ktb.balanceOf(address(this)) - ktbBefore;
        if (bought < minKtbOut) revert TurboSlippageExceeded(bought, minKtbOut);
        if (bought < requiredKtb) revert TurboBuyInsufficient(bought, requiredKtb);

        lockIndex = turboLocks[msg.sender].length;
        turboLocks[msg.sender].push(TurboLock({
            amount: bought,
            unlockTime: block.timestamp + TURBO_LOCK_DURATION,
            withdrawn: false
        }));
        totalTurboLocked += bought;

        emit TurboBought(
            positionId,
            msg.sender,
            lockIndex,
            usdtAmountIn,
            bought,
            requiredKtb,
            TURBO_LOCK_DURATION,
            block.timestamp + TURBO_LOCK_DURATION
        );
        emit RewardClaimed(positionId, msg.sender, rewardAmount);
        _closeIfEmpty(positionId, pos);

        ktb.safeTransfer(msg.sender, rewardAmount);
    }

    /// @notice Withdraw one turbo lock after its 24h silent period.
    function withdrawTurbo(uint256 lockIndex) external nonReentrant {
        TurboLock[] storage locks = turboLocks[msg.sender];
        if (lockIndex >= locks.length) revert InvalidTurboLock();
        TurboLock storage lockPosition = locks[lockIndex];
        if (lockPosition.withdrawn) revert TurboLockAlreadyWithdrawn();
        if (block.timestamp < lockPosition.unlockTime) {
            revert TurboLockStillLocked(lockPosition.unlockTime);
        }

        lockPosition.withdrawn = true;
        totalTurboLocked -= lockPosition.amount;

        emit TurboWithdrawn(msg.sender, lockIndex, lockPosition.amount);
        ktb.safeTransfer(msg.sender, lockPosition.amount);
    }

    // ---------------------------------------------------------------------
    // Reward funding
    // ---------------------------------------------------------------------

    /// @notice Fund reward inventory from an externally owned/project wallet.
    function fundRewards(uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        rewardPool += amount;
        emit RewardsFunded(msg.sender, amount, rewardPool);
        ktb.safeTransferFrom(msg.sender, address(this), amount);
    }

    /**
     * @notice Attribute direct KTB transfers to the reward pool.
     *         Anyone may call this; user operations also sync automatically.
     *         `funder = address(0)` in RewardsFunded means the transfer was not
     *         made through `fundRewards`, so the original funder is not knowable.
     */
    function syncRewardPool() external nonReentrant returns (uint256) {
        return _syncRewardPool();
    }

    function _syncRewardPool() internal returns (uint256 amount) {
        uint256 balance = ktb.balanceOf(address(this));
        uint256 accounted = totalStakedPrincipal + totalTurboLocked + rewardPool;
        if (balance <= accounted) return 0;
        amount = balance - accounted;
        rewardPool += amount;
        emit RewardsFunded(address(0), amount, rewardPool);
    }

    // ---------------------------------------------------------------------
    // UUPS upgrade authorization
    // ---------------------------------------------------------------------

    function _authorizeUpgrade(address) internal override onlyOwner {}

    // ---------------------------------------------------------------------
    // Admin parameters
    // ---------------------------------------------------------------------

    function setBaseAprBps(uint8 stakeType, uint256 newBps) external onlyOwner {
        _requireValidStakeType(stakeType);
        emit BaseAprUpdated(stakeType, baseAprBps[stakeType], newBps);
        baseAprBps[stakeType] = newBps;
    }

    function setBonusAprBps(uint8 stakeType, uint256 newBps) external onlyOwner {
        _requireValidStakeType(stakeType);
        emit BonusAprUpdated(stakeType, bonusAprBps[stakeType], newBps);
        bonusAprBps[stakeType] = newBps;
    }

    function setTurboRatioBps(uint256 newBps) external onlyOwner {
        if (newBps == 0) revert InvalidAmount();
        emit TurboRatioUpdated(turboRatioBps, newBps);
        turboRatioBps = newBps;
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function totalAprBps(uint8 stakeType) public view returns (uint256) {
        _requireValidStakeType(stakeType);
        return uint256(baseAprBps[stakeType]) + uint256(bonusAprBps[stakeType]);
    }

    function positionsOfOwner(address account) external view returns (uint256[] memory) {
        return userPositionIds[account];
    }

    function turboLocksOf(address account) external view returns (TurboLock[] memory) {
        return turboLocks[account];
    }

    function getTurboLock(address account, uint256 lockIndex) external view returns (TurboLock memory) {
        if (lockIndex >= turboLocks[account].length) revert InvalidTurboLock();
        return turboLocks[account][lockIndex];
    }

    /**
     * @notice Preview lazy accrual and currently redeemable principal without mutating state.
     * @return accruedSinceLastSettlement Reward that would be added now.
     * @return currentUnclaimedReward Stored reward plus the previewed accrual.
     * @return redeemableNow Principal redeemable at this timestamp.
     * @return settledPeriods Position-local completed periods at this timestamp.
     */
    function previewPosition(uint256 positionId)
        external
        view
        returns (
            uint256 accruedSinceLastSettlement,
            uint256 currentUnclaimedReward,
            uint256 redeemableNow,
            uint256 settledPeriods
        )
    {
        Position memory pos = positions[positionId];
        if (pos.owner == address(0)) revert InvalidPosition();

        settledPeriods = _elapsedPeriodsAt(pos.stakeType, pos.startTime, block.timestamp);
        uint256 periods = settledPeriods > pos.lastSettledPeriod ? settledPeriods - pos.lastSettledPeriod : 0;
        uint256 apr = uint256(baseAprBps[pos.stakeType]) + uint256(bonusAprBps[pos.stakeType]);
        uint256 interestBase = pos.principal + pos.unclaimedReward;

        // The accounting rule is literal: principal + unclaimedReward is the
        // interest base, so unclaimed rewards keep compounding while unclaimed.
        for (uint256 i = 0; i < periods; i++) {
            uint256 gain = Math.mulDiv(interestBase, apr, BPS_DENOMINATOR * PERIODS_PER_YEAR);
            accruedSinceLastSettlement += gain;
            interestBase += gain;
        }
        currentUnclaimedReward = pos.unclaimedReward + accruedSinceLastSettlement;

        if (pos.stakeType == FLEXIBLE) {
            redeemableNow = block.timestamp >= pos.startTime + FLEXIBLE_COOLDOWN ? pos.principal : 0;
        } else {
            uint256 totalPeriods = _termPeriods(pos.stakeType);
            uint256 released = Math.mulDiv(pos.initialPrincipal, settledPeriods, totalPeriods);
            uint256 redeemed = pos.initialPrincipal - pos.principal;
            redeemableNow = released > redeemed ? released - redeemed : 0;
        }
    }

    // ---------------------------------------------------------------------
    // Internal accounting
    // ---------------------------------------------------------------------

    function _ownedPosition(uint256 positionId) internal view returns (Position storage pos) {
        pos = positions[positionId];
        if (pos.owner == address(0)) revert InvalidPosition();
        if (pos.owner != msg.sender) revert NotPositionOwner();
        if (pos.closed) revert PositionAlreadyClosed();
    }

    function _settlePosition(uint256 positionId, Position storage pos) internal returns (uint256 accrued) {
        uint256 targetPeriod = _elapsedPeriodsAt(pos.stakeType, pos.startTime, block.timestamp);
        if (targetPeriod <= pos.lastSettledPeriod) return 0;

        uint256 periods = targetPeriod - pos.lastSettledPeriod;
        uint256 apr = uint256(baseAprBps[pos.stakeType]) + uint256(bonusAprBps[pos.stakeType]);
        uint256 interestBase = pos.principal + pos.unclaimedReward;

        // Unclaimed rewards remain in the interest base even when principal reaches zero.
        for (uint256 i = 0; i < periods; i++) {
            uint256 gain = Math.mulDiv(interestBase, apr, BPS_DENOMINATOR * PERIODS_PER_YEAR);
            accrued += gain;
            interestBase += gain;
        }

        if (accrued > 0) {
            pos.unclaimedReward += accrued;
        }
        pos.lastSettledPeriod = targetPeriod;

        if (pos.stakeType != FLEXIBLE) {
            uint256 released = Math.mulDiv(pos.initialPrincipal, targetPeriod, _termPeriods(pos.stakeType));
            uint256 redeemed = pos.initialPrincipal - pos.principal;
            pos.redeemablePrincipal = released > redeemed ? released - redeemed : 0;
        }

        emit RewardAccrued(positionId, pos.owner, periods, accrued, pos.unclaimedReward);
    }

    function _elapsedPeriodsAt(uint8 stakeType, uint256 startTime, uint256 timestamp)
        internal
        pure
        returns (uint256)
    {
        uint256 endTime = type(uint256).max;
        if (stakeType == FIXED_180) endTime = startTime + 180 days;
        if (stakeType == FIXED_360) endTime = startTime + 360 days;

        uint256 effectiveTime = timestamp > endTime ? endTime : timestamp;
        if (effectiveTime <= startTime) return 0;
        return (effectiveTime - startTime) / PERIOD;
    }

    function _termPeriods(uint8 stakeType) internal pure returns (uint256) {
        if (stakeType == FIXED_180) return 180 * 4;
        if (stakeType == FIXED_360) return 360 * 4;
        return 0;
    }

    function _closeIfEmpty(uint256 positionId, Position storage pos) internal {
        if (!pos.closed && pos.principal == 0 && pos.unclaimedReward == 0) {
            pos.closed = true;
            emit PositionClosed(positionId, pos.owner);
        }
    }

    function _removeUserPosition(address account, uint256 positionId) internal {
        uint256[] storage ids = userPositionIds[account];
        for (uint256 i = 0; i < ids.length; i++) {
            if (ids[i] == positionId) {
                ids[i] = ids[ids.length - 1];
                ids.pop();
                return;
            }
        }
        revert InvalidPosition();
    }

    function _requireValidStakeType(uint8 stakeType) internal pure {
        if (stakeType > FIXED_360) revert InvalidStakeType();
    }

    uint256[50] private __gap;
}
