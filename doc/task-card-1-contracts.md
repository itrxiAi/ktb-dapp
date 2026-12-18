# 任务卡 1：KTB 智能合约开发（Token + 质押/涡轮）

> 项目：KTB（Polygon 上的代币质押/推广 DApp）
> 本卡目标：开发并测试两个合约——**KTB Token（带税 ERC20）** 和 **质押合约（含涡轮机制）**。
> 完整业务背景见同目录 `ktb-design.md`（第 2/3/5 章），本卡已内联全部开发所需规则，可直接独立执行。

---

## 1. 工程搭建

- 在仓库根目录新建 `contracts/` 子工程，**Hardhat + ethers v6 + typechain + OpenZeppelin 5 + Solidity 0.8.24**
- 参考工程：`~/Downloads/projects/hak/app/contracts`（HAK 项目，成熟生产代码），工具链/目录结构/部署脚本风格照搬
- 目标链：**Polygon PoS**；测试用 hardhat 本地网络 + Polygon fork 测试
- DEX：**QuickSwap V2**（Uniswap V2 fork）
  - Router: `0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff`
  - Factory: `0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32`
  - **pair/router 地址全部做成部署参数，不写死**

## 2. 合约一：KTB Token（带税 ERC20）

**大量参考 `HAK.sol`**（路径见上），但注意下列差异，**不可照抄**：

### 税费规则

| 场景 | 税率 |
|---|---|
| 买入（`from` 是注册的 pair） | **0%，不征税** |
| 卖出（`to` 是注册的 pair） | **6%**，税以 KTB 形式转进 `taxWallet`（归集钱包） |
| P2P 普通转账 | 不征税 |

- 税率 bps 精度、owner/taxAdmin 可调（参考 HAK `setTaxBps`）
- `isPair` 映射注册池子；`isFeeExempt` 免税名单（归集钱包/质押合约/涡轮合约/项目方钱包都加）
- **禁止照抄 HAK 的买单白名单**（KTB 必须任何人自由买入）和跌价惩罚税（无此需求）
- 合约内**不做** auto-swap——变现分发全走链下 keeper，合约唯一职责是收税

### 底池每日通缩销毁 1%

照抄 HAK 模式：`burner` 角色（与 owner 分离的 hot key）调用 `burnFromPair(pair)`，销毁 pair 余额的 1%，然后调 pair 的 `sync()`。设地板线 `POOL_FLOOR`（部署参数）防止烧穿。

### 供应与安全性

- **固定供应**，constructor 一次性 mint 给 `initialHolder`，**不留 mint 接口**
- Ownable2Step + Pausable（参考 HAK）
- 合约自身免税

### 事件（供 indexer 索引，必须完整）

标准 ERC20 Transfer + `PairUpdated` / `FeeExemptUpdated` / `TaxUpdated` / `PoolBurned` / `TaxWalletUpdated` 等管理事件。

## 3. 合约二：质押合约（含涡轮）

这是核心合约，无参考实现，从零开发。

### 3.1 质押三档

| 类型 | 计息规则 | 本金规则 |
|---|---|---|
| 活期 FLEXIBLE | 不赎回就一直计息 | 冷却期 24h 后可赎回（见 3.4） |
| 定期 180 天 FIXED_180 | 期内计息，到期停息 | 本金按 180 天线性释放 |
| 定期 360 天 FIXED_360 | 同上 | 按 360 天线性释放 |

### 3.2 收益计算（lazy accrual，核心会计规则）

```
每 6 小时收益 = 计息金额 × 总年化 ÷ 1460
总年化 = 基础年化 + 超额年化
```

- 一年 365 天 × 4 期 = 1460；活期超额年化 = 0，180/360 超额年化可配
- **计息金额 = 本金 + 未领取收益**（复利）
- 实现 **lazy accrual**：不做全网主动结算。每个 position 记录 `lastSettledPeriod`，用户任何操作（质押/领取/赎回/转移）时按经过的 6h 周期数一次性补算
- 基础/超额年化均为 owner 可调参数（bps），**数值留空上线前填**，写测试时用示例值
- **未领取收益参与计息，但保持"收益"属性**——不变成本金，领取时必须走涡轮流程（见 3.5）

### 3.3 定期本金释放

- 本金按天线性释放：每 6 小时产生 `本金 ÷ (天数×4)` 的可赎回额度
- **已释放未赎回**的本金继续计息；赎回后该部分停止计息
- **未释放本金不允许提前赎回**
- 到期后停止计息（已释放未赎回部分也不再计息）

### 3.4 活期赎回规则

- 质押后冷却期 **24 小时**；冷却期内不可赎回
- 冷却期结束后的 **24h–30h 窗口内**赎回：只能拿走已结算（已爆块）的收益，当前未完成周期的未结算收益作废
- 超过 30h 未赎回则继续正常计息，之后随时可赎（按 lazy accrual 正常结算）
- 活期质押 24h 后用户需手动"激活"一次（confirm），激活前仓位在 DApp 显示为待激活状态（合约提供一个 `activate()` 方法，仅作状态标记用）

### 3.5 涡轮（加速奖励池）——收益领取的唯一通道

**领取收益必须走涡轮，本金赎回不需要涡轮。**

流程（比例 1:1，参数可配）：

1. 用户要提取 X 枚收益 → 必须同时支付 USDT 买入 X 枚 KTB
2. 用户 USDT 授权给质押合约 → 合约调 QuickSwap router 用 USDT 市价买入 KTB（**必须用 `swapExactTokensForTokensSupportingFeeOnTransferTokens` 路径**，KTB 是 fee-on-transfer 代币；虽然买入税为 0，仍按规范走该路径）
3. 成交后：
   - **收益的 X 枚**：立即转给用户（秒到钱包）
   - **买进的 KTB**（实际成交数量）：合约托管，锁定 **24 小时**
4. 锁定满 24h 后用户手动提取买进的币；**锁定期间不计息、不可质押**（纯锁死）
5. 实际成交数量与 X 的差额处理：按实际买入数量锁定即可，滑点保护参数由用户传入

### 3.6 仓位转移

- position 是合约**内部结构体**（**不发 ERC721/ERC1155**）
- `transferPosition(positionId, to)`：仅活期仓位的 owner 可转；转移后 owner 变更，**全部未领取收益随仓位一起转移**
- 定期仓位不可转移（需求未提，不做）

### 3.7 奖励资金

- KTB 固定供应；质押奖励由项目方**手动转入质押合约**（合约提供 `fundRewards(amount)` 或直接用 transfer 打进合约地址）
- 合约记账 `rewardPool`：用户领取/赎回时从池里出；**余额不足时 revert 并报自定义错误**（后台靠事件预警，合约不做预留逻辑）
- 用户质押的本金与奖励池**账目分离**：本金赎回永远优先保证（合约设计本金池与奖励池分开记账）

### 3.8 position 数据结构建议

```solidity
struct Position {
    address owner;
    uint8 stakeType;        // 0=FLEXIBLE 1=FIXED_180 2=FIXED_360
    uint256 principal;      // 本金（随赎回减少）
    uint256 unclaimedReward;// 未领取收益（参与计息，保持收益属性）
    uint256 redeemablePrincipal; // 已释放未赎回本金（定期）
    uint256 startTime;
    uint256 lastSettledPeriod;   // 上次结算到第几个 6h 周期
    uint256 activatedAt;    // 活期激活时间（0=未激活）
    bool closed;
}
```

### 3.9 事件（indexer 依赖，必须完整覆盖）

`Staked` / `RewardAccrued`（lazy accrual 补算时）/ `RewardClaimed`（走涡轮）/ `PrincipalRedeemed` / `PositionTransferred` / `Activated` / `PositionClosed` / `TurboBought`（含 USDT 花费、买入数量、锁定时长）/ `TurboWithdrawn` / `RewardsFunded` / 参数变更事件

### 3.10 安全要求

- ReentrancyGuard 覆盖所有外部调用路径（涡轮 swap、转账）
- 质押/赎回/领取全部 checks-effects-interactions
- USDT 地址、KTB 地址、router/pair 全部部署参数
- owner 参数调整用 Ownable2Step；不做 timelock/multisig

## 4. 测试要求（hardhat + chai，仿 HAK test 风格）

- 税率方向：买入 0% / 卖出 6% / P2P 0% / 免税名单生效
- burnFromPair 地板线与 sync
- lazy accrual 数学：跨多个 6h 周期补算精度（用 hardhat time travel）
- 复利语义：未领取收益计入计息基数但保持收益属性
- 定期本金线性释放 + 到期停息 + 未释放不可提前赎回
- 活期冷却期/24–30h 赎回窗口边界（用 time travel 精确卡边界）
- 涡轮全流程：USDT 买入（fork 测试或 mock router）、收益秒到、买进锁 24h、静默期不可提取
- 仓位转移：owner 变更 + 收益随仓位
- 奖励池余额不足 revert

## 5. 交付物

1. `contracts/contracts/KTB.sol`、`contracts/contracts/Staking.sol`
2. 完整测试（上述用例全过）
3. 部署脚本（Polygon mainnet/amoy 测试网参数化）+ verify 脚本
4. `contracts/README.md`：部署步骤、参数清单、keeper 角色说明（burner hot key）
5. ABI/typechain 输出放在 `contracts/typechain-types`，供后端/前端引用

## 6. 约束（最重要）

- **最简实现**：需求没写的一概不做——不做 NFT 凭证、不做自动复利结算 crank、不做链上推荐关系、不做多池/multicall 优化
- 数值参数（年化/超额年化/涡轮比例/POOL_FLOOR）全部留部署参数或 owner 可调
- 有任何规则歧义，先查 `doc/ktb-design.md` 第 2.4 节与第 10 章决策表；仍有歧义就在 PR 描述里列出，不要自行发挥
