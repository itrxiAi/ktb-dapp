export const erc20Abi = [
  {
    type: 'event',
    name: 'Transfer',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'from', type: 'address' },
      { indexed: true, name: 'to', type: 'address' },
      { indexed: false, name: 'value', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'Approval',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: true, name: 'spender', type: 'address' },
      { indexed: false, name: 'value', type: 'uint256' },
    ],
  },
  {
    type: 'function',
    name: 'transfer',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
  },
] as const;

export const pairAbi = [
  {
    type: 'function',
    name: 'getReserves',
    stateMutability: 'view',
    inputs: [],
    outputs: [
      { name: 'reserve0', type: 'uint112' },
      { name: 'reserve1', type: 'uint112' },
      { name: 'blockTimestampLast', type: 'uint32' },
    ],
  },
  {
    type: 'function',
    name: 'token0',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'token1',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
] as const;

export const quickSwapRouterAbi = [
  {
    type: 'function',
    name: 'getAmountsOut',
    stateMutability: 'view',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'path', type: 'address[]' },
    ],
    outputs: [{ name: 'amounts', type: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'swapExactTokensForTokensSupportingFeeOnTransferTokens',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

export const stakingAbi = [
  {
    type: 'event',
    name: 'Staked',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: true, name: 'stakeType', type: 'uint8' },
      { indexed: false, name: 'amount', type: 'uint256' },
      { indexed: false, name: 'startTime', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'RewardAccrued',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: false, name: 'periods', type: 'uint256' },
      { indexed: false, name: 'amount', type: 'uint256' },
      { indexed: false, name: 'unclaimedReward', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'RewardClaimed',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'PrincipalRedeemed',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
      { indexed: false, name: 'remainingPrincipal', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'PositionTransferred',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'from', type: 'address' },
      { indexed: true, name: 'to', type: 'address' },
    ],
  },
  {
    type: 'event',
    name: 'Activated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: false, name: 'activatedAt', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'PositionClosed',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'owner', type: 'address' },
    ],
  },
  {
    type: 'event',
    name: 'TurboBought',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'positionId', type: 'uint256' },
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: true, name: 'lockIndex', type: 'uint256' },
      { indexed: false, name: 'usdtSpent', type: 'uint256' },
      { indexed: false, name: 'ktbBought', type: 'uint256' },
      { indexed: false, name: 'requiredKtb', type: 'uint256' },
      { indexed: false, name: 'lockDuration', type: 'uint256' },
      { indexed: false, name: 'unlockTime', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'TurboWithdrawn',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'owner', type: 'address' },
      { indexed: true, name: 'lockIndex', type: 'uint256' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'RewardsFunded',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'funder', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
      { indexed: false, name: 'rewardPool', type: 'uint256' },
    ],
  },

  {
    type: 'event',
    name: 'BaseAprUpdated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'stakeType', type: 'uint8' },
      { indexed: false, name: 'oldBps', type: 'uint256' },
      { indexed: false, name: 'newBps', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'BonusAprUpdated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'stakeType', type: 'uint8' },
      { indexed: false, name: 'oldBps', type: 'uint256' },
      { indexed: false, name: 'newBps', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'TurboRatioUpdated',
    anonymous: false,
    inputs: [
      { indexed: false, name: 'oldBps', type: 'uint256' },
      { indexed: false, name: 'newBps', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'OwnershipTransferStarted',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'previousOwner', type: 'address' },
      { indexed: true, name: 'newOwner', type: 'address' },
    ],
  },
  {
    type: 'event',
    name: 'OwnershipTransferred',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'previousOwner', type: 'address' },
      { indexed: true, name: 'newOwner', type: 'address' },
    ],
  },
  {
    type: 'function',
    name: 'stake',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'stakeType', type: 'uint8' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: 'positionId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'activate',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'positionId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'redeemPrincipal',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'positionId', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'transferPosition',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'positionId', type: 'uint256' },
      { name: 'to', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'claimReward',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'positionId', type: 'uint256' },
      { name: 'rewardAmount', type: 'uint256' },
      { name: 'usdtAmountIn', type: 'uint256' },
      { name: 'minKtbOut', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'lockIndex', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'withdrawTurbo',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'lockIndex', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'fundRewards',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'amount', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'syncRewardPool',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'totalStakedPrincipal',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'rewardPool',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'positionsOfOwner',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'positions',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'uint256' }],
    outputs: [
      { name: 'owner', type: 'address' },
      { name: 'stakeType', type: 'uint8' },
      { name: 'principal', type: 'uint256' },
      { name: 'initialPrincipal', type: 'uint256' },
      { name: 'unclaimedReward', type: 'uint256' },
      { name: 'redeemablePrincipal', type: 'uint256' },
      { name: 'startTime', type: 'uint256' },
      { name: 'lastSettledPeriod', type: 'uint256' },
      { name: 'activatedAt', type: 'uint256' },
      { name: 'closed', type: 'bool' },
    ],
  },
  {
    type: 'function',
    name: 'totalAprBps',
    stateMutability: 'view',
    inputs: [{ name: 'stakeType', type: 'uint8' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'totalTurboLocked',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'turboRatioBps',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'turboLocksOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [
      {
        name: '',
        type: 'tuple[]',
        components: [
          { name: 'amount', type: 'uint256' },
          { name: 'unlockTime', type: 'uint256' },
          { name: 'withdrawn', type: 'bool' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'getTurboLock',
    stateMutability: 'view',
    inputs: [
      { name: 'account', type: 'address' },
      { name: 'lockIndex', type: 'uint256' },
    ],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'amount', type: 'uint256' },
          { name: 'unlockTime', type: 'uint256' },
          { name: 'withdrawn', type: 'bool' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'previewPosition',
    stateMutability: 'view',
    inputs: [{ name: 'positionId', type: 'uint256' }],
    outputs: [
      { name: 'accruedSinceLastSettlement', type: 'uint256' },
      { name: 'currentUnclaimedReward', type: 'uint256' },
      { name: 'redeemableNow', type: 'uint256' },
      { name: 'settledPeriods', type: 'uint256' },
    ],
  },
] as const;

export const ktbTokenAbi = [
  ...erc20Abi,
  {
    type: 'event',
    name: 'PairUpdated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'pair', type: 'address' },
      { indexed: false, name: 'isPair', type: 'bool' },
    ],
  },
  {
    type: 'event',
    name: 'FeeExemptUpdated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'account', type: 'address' },
      { indexed: false, name: 'exempt', type: 'bool' },
    ],
  },
  {
    type: 'event',
    name: 'TaxUpdated',
    anonymous: false,
    inputs: [
      { indexed: false, name: 'oldTaxBps', type: 'uint16' },
      { indexed: false, name: 'newTaxBps', type: 'uint16' },
    ],
  },
  {
    type: 'event',
    name: 'TaxWalletUpdated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'previousWallet', type: 'address' },
      { indexed: true, name: 'newWallet', type: 'address' },
    ],
  },
  {
    type: 'event',
    name: 'TaxAdminUpdated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'account', type: 'address' },
      { indexed: false, name: 'allowed', type: 'bool' },
    ],
  },
  {
    type: 'event',
    name: 'BurnerUpdated',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'previousBurner', type: 'address' },
      { indexed: true, name: 'newBurner', type: 'address' },
    ],
  },
  {
    type: 'event',
    name: 'PoolBurned',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'pair', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'Paused',
    anonymous: false,
    inputs: [{ indexed: false, name: 'account', type: 'address' }],
  },
  {
    type: 'event',
    name: 'Unpaused',
    anonymous: false,
    inputs: [{ indexed: false, name: 'account', type: 'address' }],
  },
  {
    type: 'event',
    name: 'OwnershipTransferStarted',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'previousOwner', type: 'address' },
      { indexed: true, name: 'newOwner', type: 'address' },
    ],
  },
  {
    type: 'event',
    name: 'OwnershipTransferred',
    anonymous: false,
    inputs: [
      { indexed: true, name: 'previousOwner', type: 'address' },
      { indexed: true, name: 'newOwner', type: 'address' },
    ],
  },
  {
    type: 'function',
    name: 'taxWallet',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'isFeeExempt',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'burner',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'burnFromPair',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'pair', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'burnableFromPair',
    stateMutability: 'view',
    inputs: [{ name: 'pair', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const;

export const taxDistributorAbi = [
  {
    type: 'function',
    name: 'execute',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'quoteUsdtOut',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'minExecuteUsdt',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'ecosystemWallet',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'designatedWallet',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'hotWallet',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'event',
    name: 'Distributed',
    anonymous: false,
    inputs: [
      { indexed: false, name: 'ktbSold', type: 'uint256' },
      { indexed: false, name: 'usdtReceived', type: 'uint256' },
      { indexed: false, name: 'ecosystemAmount', type: 'uint256' },
      { indexed: false, name: 'designatedAmount', type: 'uint256' },
      { indexed: false, name: 'hotWalletAmount', type: 'uint256' },
    ],
  },
] as const;
