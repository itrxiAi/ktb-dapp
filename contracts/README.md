# KTB Contracts

KTB Polygon PoS 合约子工程，包含：

- `contracts/KTB.sol`：固定供应 ERC20，买入 0 税、卖出可配置税（默认 6%）、P2P 0 税，支持 pair 免税名单、pool burn keeper。
- `contracts/Staking.sol`：活期 / 180 天 / 360 天内部 position 质押，lazy accrual、定期线性释放、仓位转移、涡轮领取收益；使用 UUPS proxy，可由 owner 升级实现。

工具链：Hardhat + ethers v6 + TypeChain + OpenZeppelin 5 / contracts-upgradeable + Solidity 0.8.24。

## 目录

```text
contracts/           Solidity 合约与测试 mock
test/                Hardhat + chai 测试
scripts/config.ts    部署参数读取、KTB constructor args 与 Staking initializer args 生成
scripts/deploy.ts    KTB + Staking proxy 部署脚本
scripts/verify.ts    已部署合约 verify 脚本
scripts/upgrade.ts   Staking UUPS 升级脚本
typechain-types/     编译生成的 TypeScript 类型，供后端/前端引用
```

## 本地开发

```bash
cd contracts
npm install --legacy-peer-deps
npm run compile
npm test
npx tsc --noEmit

# 可选：真实 Polygon QuickSwap fork 集成测试，需要可用 Polygon RPC
POLYGON_RPC=https://polygon.drpc.org npm run test:fork
```

说明：`hardhat` 固定为 `2.22.13`，避免更高版本 EDR 对 Node.js 22 的要求；但当前若干 Hardhat 插件 minor version 已声明更新的 hardhat peer，且 toolbox/gas-reporter 组合也与 HAK 参考工程一样存在 peer 声明冲突，因此安装需要使用 `--legacy-peer-deps`。编译、测试和 fork 测试运行时功能不受影响。

## KTB Token 规则

- constructor 一次性把固定供应 mint 给 `KTB_INITIAL_HOLDER`，没有后续 mint 接口。
- `from` 是注册 pair（买入）：0% 税，任何人可买。
- `to` 是注册 pair（卖出）：按 `sellTaxBps` 征税，默认 `600` bps = 6%，税币直接进入 `taxWallet`。
- 普通 P2P 转账：0% 税。
- `isFeeExempt` 任一方命中则免税；部署时合约自身、taxWallet、hotWallet、treasury 免税。
- owner 可注册 pair、调整免税名单、rotating taxWallet/burner；owner 或 taxAdmin 可调卖税。
- 合约不做 auto-swap；税币变现和分发全部由链下 keeper 执行。

### pool burn keeper

`burner` 是与 owner 分离的 hot key，调用：

```solidity
burnFromPair(pair)
```

每次销毁 pair 当前 KTB 余额的 1%，然后调用 pair `sync()`。销毁额度受部署时 `POOL_FLOOR` 限制，不会把 pair 余额烧穿地板线。

 keeper 操作建议：

1. burner 使用独立 hot key，只放少量 POL gas。
2. owner/cold key 可通过 `setBurner` 轮换。
3. keeper 定时检查每个注册 pair 的 `burnableFromPair(pair)`，大于 0 再调用。
4. `POOL_FLOOR` 在 `.env` 中按“整枚 KTB”填写，部署脚本会转成 18 位 wei 单位。

## Staking 规则

### 仓位

- position 只是合约内部结构体，不发 ERC721/ERC1155。
- 一个地址可创建多个 position；`positionsOfOwner` 可读取索引，indexer 应主要依赖事件。
- 类型：`0=FLEXIBLE`、`1=FIXED_180`、`2=FIXED_360`。

### lazy accrual

```text
每 6 小时收益 = 计息金额 × 总年化 ÷ 1460
总年化 = baseAprBps + bonusAprBps
计息金额 = principal + unclaimedReward
```

- 合约不做全网 crank；质押、激活、赎回、领取、转移时补算完整 6h 周期。
- 多周期补算按周期逐次复利，未领取收益参与下一周期计息，但仍保持 reward 属性。
- 定期仓位到期后停息。
- 会计规则按已确认公式字面执行：只要仍有未领取收益，它仍计入 `principal + unclaimedReward` 计息基数；即使本金已全部赎回，未领取收益也会继续复利，直到领取或仓位关闭。
- 年化参数是 owner 可调配置。最简 lazy 实现不保存历史利率，因此调参会影响尚未触发结算的旧周期；上线运营如需严格按生效时间分段计息，应先让用户结算或安排升级。

### 本金赎回

- 活期：24h 冷却后可赎回，可全额或部分赎回；未赎回部分继续计息。`activate()` 只是 DApp 状态标记，不影响计息，也不是赎回前置条件。
- 24h–30h 窗口没有额外特殊分支：lazy accrual 只计算已完成 6h 周期，当前未完成周期自然不计；但按复利规则，未领取收益仍继续参与后续计息。
- 定期：本金按 `初始本金 × 已完成期数 / 总期数` 累计线性释放；可多次赎回已释放部分，未释放部分不可提前赎回。
- 已释放未赎回本金仍留在 `principal` 中继续计息；赎回后该部分停止计息。

### 涡轮领取

收益只能通过 `claimReward` 领取：

```solidity
claimReward(positionId, rewardAmount, usdtAmountIn, minKtbOut, deadline)
```

流程：

1. 用户先 approve 质押合约花费 `usdtAmountIn` USDT。
2. 合约先检查 `router.factory().getPair(USDT, KTB)` 与部署时配置的 `pair` 一致，再使用 QuickSwap V2 兼容 router 调用 `swapExactTokensForTokensSupportingFeeOnTransferTokens`。
3. 实际买入 KTB 数量必须同时满足用户 `minKtbOut` 和合约配置的最低比例 `rewardAmount * turboRatioBps / 10000`。
4. `rewardAmount` 立即转给用户；实际买入的全部 KTB 由合约托管并锁定 24h。
5. 锁定到期后用户调用 `withdrawTurbo(lockIndex)` 提取。

`turboRatioBps=10000` 表示 1:1。实际成交多于最低要求时，不多退少补，全部实际买入数量进入 lock。

### 奖励池

- `fundRewards(amount)`：项目方 approve 后调用，增加 `rewardPool`。
- 也可以直接 transfer KTB 到质押合约；下一次用户操作或任何人调用 `syncRewardPool()` 时，会把未记账余额归入 `rewardPool`。
- `rewardPool` 是未预留的全局奖励库存。合约不为每个用户预存/冻结奖励；领取时库存不足会 revert `InsufficientRewardPool`，后台应监听事件并提前补币。
- `totalStakedPrincipal`、`totalTurboLocked`、`rewardPool` 分开记账，本金赎回不占用奖励池。

## 部署参数

复制 `.env.example` 为 `.env` 后填写。

### 必填

```bash
DEPLOYER_PRIVATE_KEY=
KTB_TAX_WALLET=
USDT_ADDRESS=
QUICKSWAP_ROUTER=
POLYGONSCAN_API_KEY=   # verify 时需要
```

### KTB 参数

| env | 默认 | 说明 |
|---|---:|---|
| `KTB_NAME` / `KTB_SYMBOL` | `KTB` | 名称/符号 |
| `KTB_INITIAL_SUPPLY` | `210000000` | 整枚固定供应 |
| `KTB_INITIAL_HOLDER` | deployer | 初始供应接收地址 |
| `KTB_TAX_WALLET` | 无 | 卖税归集钱包，必填 |
| `KTB_HOT_WALLET` | deployer | 运营 hot wallet，部署即免税 |
| `KTB_TREASURY` | deployer | treasury，部署即免税 |
| `KTB_OWNER` | deployer | Ownable2Step owner |
| `KTB_BURNER` | owner | pool burn keeper hot key |
| `KTB_POOL_FLOOR` | `21000000` | 整枚地板线，脚本转 wei |
| `KTB_SELL_TAX_BPS` | `600` | 卖出税，bps |

### Staking / DEX 参数

| env | 默认 | 说明 |
|---|---:|---|
| `USDT_ADDRESS` | 无 | Polygon USDT 或测试网 mock USDT |
| `QUICKSWAP_ROUTER` | 无 | QuickSwap V2 兼容 router |
| `QUICKSWAP_FACTORY` | 无 | `CREATE_PAIR=true` 时必填 |
| `KTB_USDT_PAIR` | 空 | 已有 pair 地址；会写入 Staking 并用于 turbo 前校验；留空且 `CREATE_PAIR=true` 时脚本创建 |
| `CREATE_PAIR` | `true` | 是否通过 factory 创建 KTB/USDT pair |
| `STAKING_OWNER` | `KTB_OWNER`/deployer | 质押合约 owner |
| `STAKE_BASE_APR_*_BPS` | `0` | 三档基础年化，上线前填正式值 |
| `STAKE_BONUS_APR_*_BPS` | `0` | 三档超额年化，上线前填正式值；活期按当前业务应保持 0 |
| `TURBO_RATIO_BPS` | `10000` | 涡轮最低买入/领取比例，10000=1:1 |

Polygon mainnet QuickSwap V2 参考地址（仍以官方文档为准）：

```text
Router:  0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff
Factory: 0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32
USDT:    0xc2132D05D31c914a87C6611C10748AEb04B58e8F
```

Amoy 没有假定固定的 QuickSwap 部署；测试网需要先部署或选择兼容 Uniswap V2 interface 的 router/factory/mock USDT，并把地址写入 `.env`。

## 部署

### Amoy

```bash
cd contracts
cp .env.example .env   # 然后编辑参数
npm run deploy:amoy
```

### Polygon mainnet

```bash
npm run deploy:polygon
```

脚本流程：

1. 部署 KTB。
2. 如果提供 `KTB_USDT_PAIR` 直接使用；否则 `CREATE_PAIR=true` 时通过 factory 创建 pair。
3. 部署 Staking implementation + ERC1967 UUPS proxy，并在 proxy 创建交易中执行 `initialize`。
4. 当 deployer 就是 KTB owner 时，自动：
   - `KTB.setFeeExempt(staking, true)`
   - 有 pair 时 `KTB.setPair(pair, true)`
5. 输出 `KTB_ADDRESS` / `STAKING_ADDRESS` / `STAKING_IMPLEMENTATION_ADDRESS` / `KTB_USDT_PAIR`。`STAKING_ADDRESS` 是长期不变的 proxy 地址，后端/前端/ indexer 都应使用它。

如果 owner 不是 deployer，脚本只会提示；需要用 owner key 手动执行免税和 pair 注册。

真实网络部署后，`hardhat-upgrades` 生成的 `.openzeppelin/` network manifest 必须随项目保存/备份；后续 `upgradeProxy` 会用它识别 proxy 类型并校验 storage layout。

## Verify

部署输出后把地址写进 `.env`：

```bash
KTB_ADDRESS=0x...
STAKING_ADDRESS=0x...
```

verify 会用当前 `.env` 重新构造 KTB constructor args，因此不要改动部署时使用的 KTB 参数。Staking 是 UUPS proxy，`hardhat-upgrades` 会自动识别 proxy 并验证 implementation、proxy 及相关合约；不需要传 Staking initializer args：

```bash
npm run verify:amoy
# 或
npm run verify:polygon
```

也可以在部署时直接设置：

```bash
VERIFY=true npm run deploy:polygon
```

## Staking UUPS 升级

Staking 使用 UUPS proxy：

- `STAKING_ADDRESS` 是 proxy 地址，长期不变，所有用户、后端、indexer 都使用这个地址交互。
- implementation 可以升级，因此 owner 有能力修改质押逻辑。生产环境 owner 不应使用普通 EOA，建议使用 multisig，并向用户明确披露升级权。
- KTB token 本身不是 proxy，不可升级。

升级流程：

1. 在同一 storage layout 约束下修改/新增实现合约；不要重排、删除或改变已有 state variables 类型。`__gap` 预留给未来变量。
2. 将新实现合约名写入环境变量（默认同名 `Staking`）：

```bash
STAKING_ADDRESS=0xproxy...
STAKING_CONTRACT_NAME=Staking

# 可选：如果升级后需要执行 reinitializer/迁移函数
STAKING_UPGRADE_CALL_FN=initializeV2
STAKING_UPGRADE_CALL_ARGS=[]
```

3. 用 owner key 执行：

```bash
npm run upgrade:amoy
# 或
npm run upgrade:polygon
```

脚本会调用 `upgrades.upgradeProxy` 做 storage layout 校验、部署新 implementation 并执行 `upgradeToAndCall`。如需验证：

```bash
VERIFY=true npm run upgrade:polygon
```

注意：升级不能修复已经因错误逻辑造成的损失；升级前仍需要审计、测试网演练和公告窗口。

## 运维注意事项

### 添加/撤出流动性必须用免税钱包

任何地址向 pair 转账 KTB（包括加流动性）都会命中"卖出"路径被扣 6% 税。因此项目方添加或撤出流动性时，必须使用 fee-exempt 名单中的钱包操作（部署时 `KTB_HOT_WALLET`、`KTB_TREASURY` 已默认免税）。操作前先通过 `KTB.isFeeExempt(operator)` 确认，避免流动性被税收损耗。

### 本金赎回后未领取收益仍复利（已知行为，不修复）

按已确认规则，计息基数是 `principal + unclaimedReward`。因此活期仓位本金全部赎回后，只要还有未领取收益，这些收益会继续以自身为基数复利，直到领取或仓位关闭。由于收益只能通过涡轮 1:1 买入提取，实际经济影响有限，按评审结论保留现状、不改逻辑。

### 老仓位 lazy accrual 的 gas/RPC 成本

lazy accrual 按经过的 6h 周期数循环结算。长期不操作的仓位（如 3 年 ≈ 4380 期）单次操作的 gas 成本线性增长；`previewPosition` 对这类仓位的 RPC 调用也会变慢。实际影响可控（用户任何操作都会结算清零），但前端/indexer 需要注意：

- 前端读取仓位时设置超时兜底，不要把 `previewPosition` 当作即时返回。
- 后台如需监控仓位，优先用事件（`RewardAccrued`/`Staked`/`PrincipalRedeemed` 等）维护状态，而不是高频轮询 `previewPosition`。

## indexer 事件

KTB：`Transfer`、`PairUpdated`、`FeeExemptUpdated`、`TaxUpdated`、`PoolBurned`、`TaxWalletUpdated`、`BurnerUpdated`、`TaxAdminUpdated`。

Staking：`Staked`、`RewardAccrued`、`RewardClaimed`、`PrincipalRedeemed`、`PositionTransferred`、`Activated`、`PositionClosed`、`TurboBought`、`TurboWithdrawn`、`RewardsFunded`、`BaseAprUpdated`、`BonusAprUpdated`、`TurboRatioUpdated`；UUPS 升级相关还会有 ERC1967 `Upgraded` / OpenZeppelin `Initialized` 等标准事件。

`RewardsFunded` 的 `funder=address(0)` 表示该笔奖励来自直接 transfer，经 `syncRewardPool` 归账，链上无法还原真实打款人；后台如需准确付款方，应要求项目方使用 `fundRewards`。
