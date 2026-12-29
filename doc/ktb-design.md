# KTB 项目设计文档

> 基于旧版 BGC 项目改造。本文档梳理新需求、系统架构、数据库设计、模块设计与待确认问题。
> 需求来源：4 张需求截图（原文有涂改痕迹，涂改处以"最终值"为准）。
> 已合并 `doc/ktb-design-review.md` 的最简实现审查结论（2026-12-13），全部业务规则闭环。

---

## 1. 项目概述

| 项 | 内容 |
|---|---|
| 项目名称 | KTB |
| 公链 | Polygon（马蹄链） |
| 代币 | KTB，交易对 KTB/USDT |
| 前端形态 | DApp（Next.js，沿用现有项目改造） |
| 后端 | Next.js API Routes + PostgreSQL + Redis + node-cron（沿用） |
| 多语言 | 英、日、韩、德、法、马来、印度（印地语?）、越南、繁体中文（香港）、台语（台湾），国旗图标显示 |
| 额外入口 | U 卡申请入口（不对接第三方 API，仅跳转知名 U 卡平台） |

### 与旧项目的核心差异

| 维度 | 旧项目 (BGC) | 新项目 (KTB) |
|---|---|---|
| 链 | Solana (+EVM 钱包登录) | Polygon（纯 EVM） |
| 资产形态 | 链下积分账本（usdt_points / token_points） | 链上代币为主，后台做索引与统计 |
| 质押 | 链下记账质押 | **链上质押合约**（币进币出、6 小时爆块） |
| 闪兑 | 链下积分闪兑 | **链上池子闪兑**（KTB/USDT） |
| 提现 | 后台审核发币 | **链下余额 + 提现钱包发币**（复用旧提现流程；原需求"hex 解压"语义已删除） |
| 奖励结算 | 链下每日结算 | 链上爆块，代数/团队奖励**链下每日结算**（已确认走方案 A） |

---

## 2. 业务需求梳理

### 2.1 代币与税费（Token 合约层）

- 代币：KTB，交易对 KTB/USDT
- **买税：0%**
- **卖税：6%**，以 **USDT** 形式分佣（实现口径：合约扣税收 KTB → 链下 keeper 攒够 50 U 变现后分发，见 5.1.2），累计 **50 U** 起卖（权限可调）：
  | 比例（最终值） | 去向 |
  |---|---|
  | 1.5% | 生态建设钱包（指定地址） |
  | 1.5% | 指定钱包 |
  | 3% | 创世节点分红（链下平分记账，见 5.1.2） |
- **底池每天通缩销毁 1%**（新增）
- 单地址直推最高 30 人（**已确认最简规则**：每个地址最多绑定 30 个直推，第 31 个绑定直接拒绝；不做"超出不计业绩"等复杂规则）
- 代币持币数检查：前十大持仓要识别出合约地址（ave 检测前十需有代币本链标识）——即合约/池子地址需做标识处理，避免被持仓排名误判

### 2.2 节点板块

**创世节点：**
- 全球 **300 个**创世节点
- 达标条件：前 300 个达到 **5 万 U**（已确认按涂改后）的地址，**金额可累计**
- 权益：享受卖税手续费 **3%** 的分红，**300 个节点平分**（已确认，按平分实现；加权与否不影响参数化设计）
- 节点主页面有介绍；前端显示倒计时：**30 天 + 15 天 + 15 天**（三个阶段窗口）

**节点代币认购（分阶段折扣，每日释放）：**

| 认购窗口 | 180 天周期折扣 | 360 天周期折扣 |
|---|---|---|
| 前 30 天 | 8 折 | 5 折 |
| 30–45 天 | 8 折 | 5 折 |
| 45–60 天 | 8.5 折 | 6 折 |

（已确认按涂改后定稿——前两窗口折扣相同是客户本意；折扣参数存 `config` 表，后期可调）

释放规则（举例，180 天 8 折）：
- 用户购买 100 U 额度，8 折 → 获得总价值 **125 U** 的代币额度
- 除以 180 天 → 每日解锁 **0.694 U** 等值代币
- **每天早上 9 点**按当时代币实时价格（博饼池/薄饼池价格）折算释放，如价格 1 U 则当天释放 0.694 枚 KTB
- 360 天 5 折同理：100 U → 200 U 总价值，每日 0.56 U 等值

**提币（已确认）：** 全部走链下——释放/奖励/分红计入链下可提余额，用户前端申请提现，后台从提现钱包发币（复用旧项目提现流程）。原需求"输入合约地址+十六进制解压"语义**已删除**，不再保留两套提币语义。

### 2.3 闪兑

- 系统建 KTB/USDT 链上池子闪兑
- 闪兑后按实际购买到的代币直接到用户 Web3 钱包地址
- **正常扣买卖税，不扣手续费**

### 2.4 质押（币进币出，升级合约）

**活期质押：**
- 冷却期 24 小时；24 小时到后需手动点一下确认（原需求要求"在 Web3 钱包显示质押凭证"——**已确认为内部 position 简化方案，钱包不可见，仅 DApp 展示**，见决策 21；手动确认动作保留）
- 每 **6 小时**爆块一次，产出一次收益（实现为 lazy accrual 补算，见通用规则）
- 24 小时后可赎回；24h–30h 周期内赎回，只能拿走**已爆块**的收益，未爆块收益拿不到
- 收益率按年化计算，**链上浮动**（最简理解：owner 可调合约参数，不做自动浮动公式）
- 没有额外收益（超额年化 = 0）
- **仓位可转移**给其他地址（合约内改 position owner，未领取收益随仓位走），接收地址在 DApp 里显示持有期的收益

**180 天 / 360 天定期质押：**
- 没有凭证
- 每 6 小时爆块一次，收益直接到**订单额度**里逐笔领取（不集中领取）
- 除年化收益率外，有额外的**浮动超额收益**
- 投入本金按 180/360 天总基数，每 6 小时释放可赎回额度
- 前端收益按**周期总收益**展示，不按年化显示

**通用规则（会计口径已确认，可直接作为合约开发依据）：**

*收益计算：*
```
每 6 小时收益 = 计息金额 × 总年化 ÷ 1460
总年化 = 基础年化 + 超额年化（活期超额为 0，180/360 可配）
```
- 一年 365 天 × 每天 4 个 6 小时周期 = 1460 期
- **计息金额 = 本金 + 未领取收益**（未领取收益参与复利）
- 链上不做全网主动结算，采用 **lazy accrual**：用户质押/领取/赎回/转移仓位时，按经过的 6 小时周期数一次性补算
- 收益率与超额年化均为**合约参数**（owner 可调）——"链上浮动"按最简理解即后台调参，不做自动浮动公式；具体数值上线前填（见第 9 章）

*自动复利语义：*
- 未领取收益计入下一期计息基数，但**保持"收益"属性不变成本金**——领取时仍按收益领取、必须走涡轮
- 例：本金 1000，一期收益 0.25 未领 → 下期按 1000.25 计息；这 0.25 仍是可领取收益

*本金释放与赎回：*
- **活期**：无固定到期日，不赎回就一直计息
- **定期**：期内计息，**到期后停止计息**；本金按 180/360 天线性释放，每 6 小时产生一部分可赎回本金
- 定期**已释放未赎回**的本金继续计息；赎回后该部分不再计息
- **未释放本金不允许提前赎回**（需求没提就按不允许）

*凭证与仓位转移（已确认最简方案）：*
- **不发 ERC721/ERC1155**，仓位仅为合约内部 position；钱包不可见，只在 DApp 展示（若客户日后强制要求钱包可见凭证，再升级 ERC721）
- 转移仓位 = 合约内改 position owner，**全部未领取收益随仓位一起转移**

*奖励代币来源（已确认）：*
- **KTB 固定供应，不做 mint/增发**
- 质押奖励：项目方手动把代币存入质押合约；推广/每日奖励：手动打入提现钱包走提现流程
- 最小约束：合约/提现钱包里有多少就只能付多少，**余额不足时后台预警 + 人工补充**

- 爆块收益不领取则**自动复利**（规则见上）
- 收益领取需要**涡轮（加速奖励池）**，本金赎回不需要涡轮，仅需 gas
- **涡轮机制**（细节已确认）：
  - **比例 1:1**：每提取 1 枚收益代币，需买进 1 枚代币（比例做成合约参数可配）
  - **买入路径**：涡轮合约代用户调 QuickSwap 真实买入（USDT 进池子，形成真实买盘），买进的币由合约托管
  - **静默 24 小时**：买进的币锁 24 小时才可提取；**锁定期间不计息、不可质押**（纯锁死，需求没写的一概不做）
  - 收益代币提取后秒到钱包；涡轮出来的代币可卖可质押
- 前端做一个**收益计算表**，显示质押金额和总获得收益

### 2.5 动态推广（收益按 35%–130% 浮动）

- **有效地址**：持有 100 U 价值的质押（节点也算）起算；领取后代币价值减少（即有效门槛按当前质押价值动态判断）

**4.1 代数奖励**（拿下级爆块收益的比例）：

> 口径已确认：表中"推荐账号数"指**有效直推**——被推荐人自身持仓（质押+节点）达到 100 U 有效门槛才计数，零持仓小号不算。


| 个人投资 (U) | 推荐账号数 | 代数 | 比例 |
|---|---|---|---|
| 100 | 1 | 1 | 15% |
| 200 | 2 | 2 | 10% |
| 500 | 3 | 3 | 6% |
| 800 | 4 | 4 | 5% |
| 1000 | 5 | 5 | 4% |
| 1500 | 6 | 6 | 4% |
| 2000 | 7 | 7 | 4% |
| 3000 | 8 | 8 | 4% |
| 5000 | 9 | 9 | 2% |
| 8000 | 10 | 10 | 2% |
| 10000 | 11 | 11 | 2% |

**4.2 团队级别 T1–T10：**

| 级别 | 条件 | 拿伞下总收益 |
|---|---|---|
| T1 | 直推 2 个以上，伞下 2 条线持仓金额各达 3 万 U | 5%–10% |
| T2 | 同上，各达 8 万 U | 10%–15% |
| T3 | 各达 15 万 U | 15%–20% |
| T4 | 各达 30 万 U | 20%–25% |
| T5 | 各达 50 万 U | 25%–50% |
| T6 | 各达 80 万 U | 30%–60% |
| T7 | 直推 2+，伞下 2 条线每条线各 1 个 T6 | 35%–70% |
| T8 | 每条线各 1 个 T7 | 40%–80% |
| T9 | 每条线各 1 个 T8 | 45%–90% |
| T10 | 每条线各 1 个 T9 | 50%–100% |

**前端展示**：直推质押币量、团队质押币量（币数量 + 实时金本位价值）、直推地址、直推持仓数量、团队持仓数量。

**后台统计（股东业绩）**：
- 统计股东会员伞下（含自己）金本位代币质押额和领取额
- 链上 RPC 读取实时价格结算到后台
- 可按周期筛选统计

---

## 3. 系统架构设计

```
┌─────────────────────────────────────────────────────┐
│                    DApp 前端 (Next.js)               │
│  首页 / 节点 / 质押 / 闪兑 / 团队 / 收益 / 我的 / 后台 │
└──────────────┬──────────────────────────────────────┘
               │
┌──────────────▼──────────────────────────────────────┐
│              后端 API (Next.js API Routes)            │
│  用户/推荐关系  统计报表  节点进度  收益展示  后台管理   │
├──────────────┬──────────────────────────────────────┤
│  Indexer     │  定时任务 (node-cron)                  │
│  链上事件索引  │  节点释放 9:00 / 业绩快照 / 价格同步    │
├──────────────┴──────────────────────────────────────┤
│  PostgreSQL（索引数据/统计/用户）  Redis（缓存/任务锁） │
└──────────────┬──────────────────────────────────────┘
               │ RPC / WebSocket
┌──────────────▼──────────────────────────────────────┐
│               Polygon 链上合约层                      │
│  KTB Token(卖税6%)  质押合约(含涡轮)                  │
│  KTB/USDT 池子(DEX闪兑，现成)                          │
└─────────────────────────────────────────────────────┘
```

### 3.1 合约范围（哪些要写合约、哪些不用）

**必须自行开发的合约（3 个核心 + 1 个可选）：**

| 合约 | 职责 |
|---|---|
| **KTB Token (ERC20)** | 参考 HAK.sol 成熟模式：基于 OpenZeppelin ERC20 重写 `_update` 钩子：`isPair` 映射识别池子，买入免税（0%）、卖出扣 6% **以 KTB 形式**进归集钱包（合约内不做 swap，变现走链下 keeper，见 5.1.2）；`isFeeExempt` 免税名单；bps 精度税率后台可调；底池每日通缩销毁 1%——照抄 HAK `burnFromPair`+`sync()`+地板线模式，keeper burner 角色与 owner 分离；Ownable2Step + Pausable。**注意不可照抄 HAK 的买单白名单**（KTB 闪兑/涡轮要求自由买入） |
| **质押合约（含涡轮）** | 活期/180/360 三档；lazy accrual 按 6 小时周期补算收益（公式见 2.4）；自动复利（未领取收益计息但保持收益属性）；**仓位为合约内部 position**（不发 NFT），可转移且未领取收益随仓位走；定期本金线性释放、未释放不可提前赎回、到期停息；涡轮：1:1 买入-QuickSwap 真实成交-静默 24h-提取；奖励由项目方手动充入合约，固定供应不增发 |
| ~~奖励分发合约~~ | **已确认不专门开发**：能 multitransfer 就直接批量发，否则后台逐笔 transfer；HAK 的 DualDisperse.sol 仅为可复用工具，非必须 |

**节点模块 —— 已确认：纯链下（方案一）：**
- 用户转 USDT 到归集钱包，indexer 扫到即创建认购订单
- 每日释放记链下可提余额；提取复用旧项目提现流程（`transaction` 表 + 后台转账）
- 折扣/阶段参数写 `config` 表，调整无需动合约
- 因此**必须自行开发的合约只剩 2 个**：KTB Token、质押合约（含涡轮）；外加 1 个可选的奖励分发合约

**在链上但不用自己写：**

| 功能 | 说明 |
|---|---|
| KTB/USDT 池子 + 闪兑 | **已确认用 QuickSwap V2**（PancakeSwap 不支持 Polygon PoS）：Router `0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff`，Factory `0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32`；Uniswap V2 兼容接口（reserves 定价/sync/router swap），pair/router 地址做成配置。创建交易对零合约开发；前端"闪兑"就是调 DEX 路由的 swap。注意：KTB 是 fee-on-transfer 代币，swap 必须走 `swapExactTokensForTokensSupportingFeeOnTransferTokens` 路径 |

**纯链下、不碰合约：** 推荐关系绑定、代数/团队奖励计算、业绩统计、价格/K线索引、节点进度展示、后台管理。

**核心设计决策：核心资产在链上，推广与统计在链下。**
- 质押/爆块/赎回/涡轮的资产流转在链上合约完成；**节点模块已确认纯链下**（后台台账+提币兑付）
- 后台职责：**链上数据索引 + 推荐关系维护 + 统计报表 + 前端展示支撑 + 后台管理**；若节点走链下方案，后台额外承担认购台账与提币兑付（复用旧项目模式）
- 节点与质押是**两个独立业务模块**：合约不互相调用、业务流程互不相读，可分开排期开发；但共享同一套 indexer/数据库/DApp，并在**统计层汇合**（有效地址判定、团队持仓业绩均为两者金本位之和）
- 推荐关系绑定：**纯链下**（已确认）——用户首次登录 DApp 时签名绑定上级，存 `user_info.superior` + `path`；业务上接受"必须通过 DApp 质押才算入推广体系"，绕过前端直投合约的用户不归因推荐关系

---

## 4. 数据库设计（PostgreSQL，改造现有 schema）

### 4.1 保留并改造的表

**`user_info`**（基本沿用，去掉 Solana 注释）：
```prisma
model user_info {
  id            Int      @id @default(autoincrement())
  address       String   @unique   // Polygon 钱包地址
  superior      String?            // 推荐人地址
  path          String?            // 物化路径，团队层级查询
  depth         Int      @default(0)
  team_level    Int      @default(0)   // T0-T10 团队级别
  referral_code String?  @unique
  is_valid      Boolean  @default(false) // 是否有效地址(>=100U质押)
  nonce         String?
  blacklist     Boolean?
  created_at    DateTime @default(now())
  updated_at    DateTime @updatedAt
  @@index([superior])
  @@index([path])
}
```
- 删除 `UserType`（NORMAL/GROUP/COMMUNITY/GALAXY），改为 `team_level` T1–T10
- 删除 `level`/`min_level`/`leader`/`interest_active` 等旧等级字段

### 4.2 新增表

**链上事件索引表 `chain_event`**（所有合约事件的原始索引）：
```prisma
model chain_event {
  id           Int      @id @default(autoincrement())
  tx_hash      String
  log_index    Int
  block_number Int
  contract     String   // token / staking / node / turbo / pool
  event_name   String   // Stake / Unstake / BlockReward / Subscribe / Claim / TurboBuy ...
  user_address String?
  data         Json     // 事件参数原文
  created_at   DateTime @default(now())
  @@unique([tx_hash, log_index])
  @@index([user_address, event_name])
  @@index([block_number])
}
```

**质押订单 `stake_order`**（索引+展示用，链上为准）：
```prisma
model stake_order {
  id              Int      @id @default(autoincrement())
  chain_order_id  String   @unique  // 链上订单 ID
  user_address    String
  stake_type      StakeType         // FLEXIBLE(活期) / FIXED_180 / FIXED_360
  amount          Decimal           // 质押币量
  start_at        DateTime
  end_at          DateTime?
  status          StakeStatus       // ACTIVE / REDEEMING / CLOSED
  total_reward    Decimal  @default(0)  // 累计爆块收益(索引汇总)
  claimed_reward  Decimal  @default(0)  // 已领取
  created_at      DateTime @default(now())
  updated_at      DateTime @updatedAt
  @@index([user_address, status])
}
```

**爆块收益记录 `block_reward`**：
```prisma
model block_reward {
  id             Int      @id @default(autoincrement())
  chain_order_id String
  user_address   String
  amount         Decimal  // 本次爆块收益(币)
  block_number   Int
  period_index   Int      // 第几个 6 小时周期
  claimed        Boolean  @default(false)
  created_at     DateTime @default(now())
  @@index([user_address, claimed])
}
```

**节点认购 `node_subscription`**：
```prisma
model node_subscription {
  id               Int      @id @default(autoincrement())
  user_address     String
  chain_order_id   String?  @unique
  phase            Int              // 1=前30天 2=30-45天 3=45-60天
  period_days      Int              // 180 / 360
  discount         Decimal          // 0.8 / 0.5 / 0.85 / 0.6
  invest_usdt      Decimal          // 认购 U 额
  total_value_usdt Decimal          // 折后总价值 (invest/discount)
  daily_release    Decimal          // 每日解锁 U 额
  released_usdt    Decimal  @default(0)
  claimed_token    Decimal  @default(0)
  start_at         DateTime
  status           String   @default("RELEASING")  // RELEASING / DONE
  created_at       DateTime @default(now())
  updated_at       DateTime @updatedAt
  @@index([user_address])
}
```

**创世节点 `genesis_node`**：
```prisma
model genesis_node {
  id           Int      @id @default(autoincrement())
  user_address String   @unique
  accumulated  Decimal  @default(0)  // 累计认购 U 额
  qualified    Boolean  @default(false) // 是否达标(5万U，已确认)
  rank         Int?                   // 达标顺序，前 300 有效
  dividend_total Decimal @default(0)  // 累计分红
  created_at   DateTime @default(now())
  updated_at   DateTime @updatedAt
}
```

**每日业绩快照 `performance_snapshot`**（替代 performance_history，团队统计用）：
```prisma
model performance_snapshot {
  id                    Int      @id @default(autoincrement())
  address               String
  // 持仓口径 C（已确认）：质押金本位 + 节点未释放余额金本位
  self_stake_usdt       Decimal  @default(0)  // 本人质押金本位
  self_node_usdt        Decimal  @default(0)  // 本人节点未释放余额金本位(随释放逐日衰减)
  self_holding_usdt     Decimal  @default(0)  // 本人持仓合计 = 质押 + 节点未释放
  team_holding_usdt     Decimal  @default(0)  // 伞下(含己)持仓合计
  direct_holding_usdt   Decimal  @default(0)  // 直推持仓合计
  team_claimed_usdt     Decimal  @default(0)  // 伞下(含己)累计领取金本位
  team_size             Int      @default(0)
  direct_count          Int      @default(0)
  team_level            Int      @default(0)  // 当日 T 级别
  token_price           Decimal               // 快照时价格
  year Int
  month Int
  day Int
  created_at            DateTime @default(now())
  @@unique([address, year, month, day])
}
```

**代数/团队奖励流水 `reward_flow`**：
```prisma
model reward_flow {
  id            Int      @id @default(autoincrement())
  user_address  String              // 获得者
  from_address  String              // 收益来源下级
  source_type   RewardType          // GENERATION(代数) / TEAM(团队级) / NODE_DIVIDEND
  generation    Int?                // 第几代(代数奖励用)
  amount        Decimal             // 奖励币量
  amount_usdt   Decimal             // 金本位
  tx_hash       String?             // 链上发放 hash（若链上发）
  status        TxFlowStatus        @default(PENDING)
  created_at    DateTime @default(now())
  @@index([user_address, source_type])
}
```

**节点释放任务 `node_release_log`**：
```prisma
model node_release_log {
  id              Int      @id @default(autoincrement())
  subscription_id Int
  release_usdt    Decimal
  token_price     Decimal   // 当日 9 点实时价格
  release_token   Decimal   // 折算币量
  executed_at     DateTime
  created_at      DateTime  @default(now())
  @@index([subscription_id])
}
```

### 4.3 删除/废弃

- `user_balance` 积分账本（资产改链上）
- `transaction` 提现审核流：**保留复用**（节点模块已确认链下，提币兑付走此流程）
- `tx_flow` 大部分类型废弃，保留的记账需求由 `reward_flow` / `chain_event` 承接
- `token_price_candle` 保留但数据源改为**池子价格**（RPC 读 reserves）

---

## 5. 模块设计

### 5.1 链上事件索引器（Indexer）

- 从 `schedule_process` 表记录各合约已扫描的 block height
- cron 每分钟扫新增块：`token` / `staking` / `pool` 合约事件 + USDT 归集钱包入账 → 写入 `chain_event`，并派生更新 `stake_order` / `block_reward` / `node_subscription` 等业务表
- 价格：`processTokenPrice` 改造 —— 从 **QuickSwap** KTB/USDT 池子合约 RPC 读 reserves 算实时价格，写 `token_price_candle` + Redis 缓存

#### 5.1.1 链上/链下状态一致性原则

**总原则：链上为准，链下为镜。** 链上合约是唯一真相源；链下数据库只是链上状态的只读镜像/缓存，为查询性能与多用户聚合统计服务，**永远不作为资产依据**。

**镜像范围：**
- `stake_order` / `block_reward`：质押合约状态镜像（质押/赎回/领取事件驱动更新）
- `chain_event`：原始事件完整副本——镜像表出错时可**重放事件重建**任意派生表
- `token_price_candle`：池子价格历史镜像

**为什么必须镜像（不能纯前端读链）：**
1. 团队聚合统计——"伞下 2 条线持仓各 X 万 U"需遍历整棵推荐树的仓位，不可能实时数百次 RPC
2. 历史快照——T 级判定、股东业绩按天回看，链上查历史状态依赖 archive 节点，贵且慢
3. 列表/排行类查询——创世节点进度、收益明细的分页筛选必须落库

**数据读取模式：单点读链、聚合读库**
- 用户查看/操作自己的仓位：前端 wagmi 直接 RPC 读合约（实时、无索引延迟）
- 团队页、统计页、排行榜、后台报表：读镜像库

**一致性保障：**
1. **延迟**：indexer 每分钟扫块，镜像存在 1–2 分钟延迟——用户刚完成的操作前端直接读链兜底，不依赖镜像
2. **重组（reorg）**：事件待确认数（Polygon 建议 ≥ 128 块）再落库确认；落库事件带 `block_number`，检测重组时按块高回滚后重扫重建
3. **对账（reconciliation）**：每日抽查镜像汇总值 vs 合约全局变量（如 `totalStaked`），偏差超阈值报警；`chain_event` 原始数据支持全量重放修复

**永不镜像、永远实时读链的数据：**
- 用户点击领取/赎回时的**精确可领取数额**（避免镜像延迟导致显示与实际不符）
- 授权额度（allowance）、钱包余额等钱包级数据

### 5.1.2 卖税分佣流水线（已确认：HAK 模式，合约只收税、变现分发全链下）

```
用户卖出 KTB
  → 代币合约扣 6% 税，以 KTB 形式进归集钱包       【合约，唯一职责】
       （归集钱包在 isFeeExempt 名单，其卖出不再被征税）
  → keeper 监控归集钱包余额                        【链下】
  → 攒够价值 50 U（可调）→ keeper 钱包调 QuickSwap
    把税币 swap 成 USDT（走 SupportingFeeOnTransfer 路径）                            【链下 keeper 执行】
  → 1.5% → 生态建设钱包（keeper 直接转账）          【链下】
  → 1.5% → 指定钱包（keeper 直接转账）              【链下】
  → 3%   → 按 300 节点平分记入各自 USDT 收益余额     【链下台账】
      → 节点用户走统一提现流程提取                   【链下，复用 withdraw】
```

- 与 HAK 项目同一模式，团队已有成熟实现和运维经验；合约复杂度大降（无 router 交互、无滑点/重入风险面）
- 归集/变现/分发全程 indexer 可索引，后台报表可展示每笔分佣明细，透明度靠公示而非合约强制
- 节点分红走链下的原因不变：节点资格链下判定，避免链上名单同步的双向维护；与代数/团队奖励共用结算与提现基础设施

### 5.2 节点模块（认购 + 每日释放）

**认购创建（已确认链下方案 + 页面归因）：**
1. 用户在页面选择周期和金额
2. 用户钱包完成 USDT 转账（至归集钱包）
3. 前端把 `tx_hash`、付款地址、金额、周期提交给后端
4. 后端验证链上交易（付款方=本人、收款方=归集钱包、金额一致、未重复使用）
5. 验证通过创建 `node_subscription`；累计金额计入 `genesis_node.accumulated`，达标即获得创世节点资格

非页面流程的转账不自动创建订单（解决"纯扫归集钱包无法归因"问题）。

**创世节点资格（已确认最简规则）：** 以后台**收到并确认**认购的时间顺序为准，不做严格链上竞速；并发或人工处理导致实际略超 300 也业务可接受——前端文案不写"严格全球仅 300 个"，写"前 300 优先/约 300 个名额"。

**每日释放（每天 9:00 cron）：**
1. 取 9:00 实时价格（池子 RPC）
2. 扫所有 `status=RELEASING` 的 `node_subscription`
3. 每单按 `daily_release`（U 额）/ 当前价格 → 应释放币量，写 `node_release_log`
4. 兑付方式：累计进用户可提余额；用户前端点"提取"→ 写 `transaction` 提现单 → 后台（审核后）转账发币，**直接复用旧项目 withdraw 流程**

**与质押模块的关系：** 完全独立——不互相调用、可分开排期上线。仅在统计层汇合：有效地址判定的 100 U 门槛、团队持仓金额均为两者金本位之和（节点侧按未释放余额还是累计认购额计，见待确认问题）

### 5.3 质押收益展示

- 前端数据全部来自索引表：`stake_order` + `block_reward`
- 收益计算表：质押金额、已爆块收益、已领取、待领取、按周期总收益展示（180/360 不按年化）
- 活期特殊逻辑（冷却期 24h、24–30h 赎回窗口、凭证转移）**在合约内实现**，前端做状态展示和操作入口

### 5.4 动态推广结算（已确认：方案 A —— 链下结算）

**方案 A —— 链下结算、批量链上发放（已确认采用）**：
1. Indexer 已索引每笔爆块收益（`block_reward`）
2. 每日结算 cron：对每个有效用户，沿推荐链向上最多 11 代，按代数比例计算上级应得奖励；再按团队级别 T1–T10 算团队收益

**奖励分配规则（已确认）：**
- **级差制**：团队奖励中，高级别只拿"自身比例 − 伞下已分配比例"的差额。例：链上李四 T3(20%) → 王五 T5(50%) → 赵六 T7(70%)，下级 100 U 收益：李四 20 U，王五 50−20=30% 即 30 U，赵六 70−50=20% 即 20 U，总发放封顶于链上最高级别比例
- **代数/团队互斥就高**：同一笔收益、同一上级，代数奖励与团队奖励**不叠加**，只发较高的一份（分别计算后取大）
- **级差按实际发放消耗（已确认）**：只有下级**实际拿到了团队奖励**，他的 T 级比例才消耗上级的级差；下级选了代数奖励、无资格或未发放的，不占级差。例：B(T1) 选了 15% 代数奖励，A(T5) 仍拿满 25%，不扣 B 的 5%
- **T 级比例取值（已确认）**：按区间**下限**实施，写死在 `src/constants.ts` 配置文件（不写数据库），改参数=改文件重新部署：

  | 级别 | T1 | T2 | T3 | T4 | T5 | T6 | T7 | T8 | T9 | T10 |
  |---|---|---|---|---|---|---|---|---|---|---|
  | 比例 | 5% | 10% | 15% | 20% | 25% | 30% | 35% | 40% | 45% | 50% |

  代数奖励比例表（4.1 节）同样写死配置文件。若客户日后答复"档内进阶"或浮动机制，再补对应开发
- "动态收益 35%–130% 浮动"按**结果描述**理解（链条完整度不同导致总分发自然落在该区间），不实现额外浮动机制
3. 写入 `reward_flow`，后台/keeper 用分发合约批量 `transfer` 发放（或记入可 claim 额度，用户主动 claim）
4. 优点：实现快、比例参数可调；缺点：中心化信任

**方案 B —— 全链上（已否决）**：爆块时合约内直接分发，11 代循环 gas 高、团队级动态判断难上链，不可行。

合约只保留质押/爆块/涡轮/节点核心资产逻辑；推荐关系链下绑定，无需上链。

### 5.5 团队级别判定（每日快照 cron）

**持仓口径（已确认，口径 C）：** 持仓金额 = **质押金本位 + 节点未释放余额金本位**
- 质押部分：按快照时价格折算用户 ACTIVE 订单的币量
- 节点部分：认购总额的**未释放余额**（已释放部分不再计入），随每日释放逐日衰减，释放完毕归零——避免"冲一笔大额认购永久占业绩"的漏洞
- 该口径同时适用于：T1–T10 团队持仓判定、**有效地址 100 U 门槛**（与需求"节点也算"一致）

**判定流程：**
- 按 `path` 物化路径聚合：每条线的持仓金额（金本位，按快照时价格）
- 判定 T1–T10 条件（含"每条线各 1 个 T6/T7/T8/T9"的递归条件）
- 写 `performance_snapshot`，供后台股东业绩统计和前端团队页展示
- 有效地址判断：持仓合计 ≥ 100 U，领取/释放后持仓下降则重新评估（失效后暂停代数/团队奖励）

### 5.6 后台管理（股东业绩统计）

- 股东业绩报表：伞下含己质押额（金本位）、领取额（金本位），按周期筛选（日/周/月/自定义）
- 复用现有 admin 框架：`api/admin/*` + `admin/scitsitats` 页面改造
- 节点管理：创世节点进度、达标名单、分红发放记录
- 参数配置：卖税分佣起卖点（50 U）、释放时间、价格源等写 `config` 表

**钱包管理（已确认最简规则，不做 multisig/timelock/多人审批）：**
- **归集钱包与提现钱包分离**：归集钱包收款（节点认购 USDT、卖税归集 KTB），提现钱包只放少量资金用于日常兑付
- 需要兑付时人工/后台从归集或国库向提现钱包补充
- 奖励资金：质押奖励手动充入质押合约，推广/每日奖励手动充入提现钱包；**余额不足后台预警 + 人工补充**

---

## 6. 前端设计

### 6.1 页面结构（改造现有）

| 页面 | 说明 |
|---|---|
| `/` 首页 | 项目介绍、KTB 价格/K线、U 卡申请入口（跳转第三方平台） |
| `/node` 节点 | 创世节点介绍、倒计时（30+15+15）、认购入口、我的认购/释放记录、达标进度 |
| `/stake` 质押 | 活期/180/360 三档、质押/赎回操作、收益计算表、爆块收益逐笔领取、涡轮提取 |
| `/swap` 闪兑 | 池子闪兑界面（或内嵌聚合器/自建池 UI） |
| `/team` 团队 | 直推列表（地址/质押量）、团队质押币量+金本位、T 级别进度、代数收益 |
| `/earnings` 收益 | 静态收益、代数奖励、团队奖励、节点分红明细 |
| `/my` 我的 | 推荐码/邀请、提现记录、燃烧（如保留） |
| `/admin` 后台 | 股东业绩统计、节点管理、参数配置、用户管理 |

### 6.2 多语言（next-intl，改造现有 messages/）

locale 已确认为 10 种：`en`、`ja`、`ko`、`de`、`fr`、`ms`（马来）、`hi`（印地语）、`vi`、`zh-HK`（繁体·香港旗）、`zh-TW`（台语·台湾旗）。现有 `zh/ja/en/ko/vi/zh-Hant` 部分可复用，新增 `de/fr/ms/hi` 需翻译。

### 6.3 钱包

- 去掉 Solana wallet-adapter 全家桶，保留 EVM：wagmi + Reown AppKit
- 切链到 Polygon；登录用签名 nonce 验证（沿用现有 auth 方案）

---

## 7. 定时任务规划（node-cron）

| 任务 | 频率 | 说明 |
|---|---|---|
| `indexer` | 每分钟 | 扫链上事件，索引入表 |
| `tokenPrice` | 每分钟 | RPC 读池子价格，写 K 线 + 缓存 |
| `nodeRelease` | 每天 9:00 | 节点认购每日释放 |
| `performanceSnapshot` | 每天 0:00 UTC | 团队业绩快照 + T 级别判定 |
| `rewardSettlement` | 每天（快照后） | 代数/团队奖励结算 |
| `validAddressCheck` | 每天 | 有效地址状态刷新 |
| `poolDeflation` | 每天 | keeper 调代币合约 `burnFromPair` 执行底池 1% 通缩销毁（burner 角色 hot key） |
| `taxConversion` | 每小时/每天 | keeper 监控归集钱包税币余额，够 50U 触发变现+分佣（可先人工后自动化） |
| `rewardFundingWatch` | 每小时 | 监控质押合约/提现钱包奖励余额，不足预警 |

---

## 8. 改造策略（沿用 vs 重写）

**合约参考工程（HAK，位于 ~/Downloads/projects/hak/app/contracts）：**
- `HAK.sol`：带税 ERC20 范本——`_update` 钩子扣税、`isPair`/`isFeeExempt`、`burnFromPair` 池子销毁+地板线+sync、keeper 角色分离、reserves 价格读取，大量借用
- `DualDisperse.sol`：批量分发合约，奖励发放可复用
- `ActivationProcessor.sol`：PancakeRouter swap 写法参考
- 工具链脚手架：hardhat + ethers v6 + typechain + OpenZeppelin 5，网络配置改 Polygon
- 不可照抄：HAK 的买单白名单（KTB 需自由买入）、跌价惩罚税（KTB 无此需求）

**可沿用：**
- Next.js + next-intl + Tailwind 整体框架
- 钱包登录/签名验证（`utils/auth.ts`）、限流 middleware
- prisma/redis/config/taskCache/schedule_process 基础设施
- cron 任务框架（`tasks/index.ts` 幂等模式）
- admin 后台框架、proclaim 公示、operation-records
- K 线组件与 `token_price_candle` 结构

**需重写：**
- 所有积分账本逻辑（`lib/balance.ts`、`tasks/reward.ts` 大部分）
- 质押/闪兑/提现业务 → 改为合约交互 + 索引
- 用户等级体系 → T1–T10 团队体系
- Solana 相关依赖全部移除

**实施顺序建议：**
1. 合约先行（token/质押/涡轮共 2 个合约）——**已确认由我们开发**，仓库内新增 `contracts/`（Foundry 或 Hardhat，见第 10 章）；节点模块纯链下，无合约依赖，可与合约开发并行
2. 后端：schema 改造 → indexer → 价格服务 → 快照/结算 cron
3. 前端：钱包切换 → 质押/节点/团队页面 → 后台统计
4. 多语言补齐

节点与质押两个模块可并行或分期开发（如先质押后节点），互无依赖；但**团队持仓口径必须在统计上线前确认**，否则 `performance_snapshot` 返工

---

## 9. 待确认问题（需求原文歧义/缺失）

业务规则已全部闭环，仅剩：

1. **U 卡平台**：跳哪家（Dupay / OneKey Card / infini 等）？是否每个语言区不同？——上线前定即可

**上线配置项（不影响开发，上线前填入）：**
- 活期/180/360 的**基础年化收益率**与 180/360 的**超额年化**数值

---



## 10. 已确认决策汇总

| # | 决策点 | 结论 |
|---|---|---|
| 1 | 推荐关系存储 | 纯链下，首次登录签名绑定；必须经 DApp 质押才计入推广体系 |
| 2 | 动态奖励结算 | 方案 A：链下每日结算 + 批量发放 |
| 3 | 节点模块形态 | 纯链下（页面认购提交 tx_hash 归因 + 后台台账 + 复用旧提现流程兑付）；"hex 解压"语义已删除 |
| 4 | 团队持仓口径 | 口径 C：质押金本位 + 节点未释放余额金本位（逐日衰减）；同口径用于有效地址 100 U 门槛 |
| 5 | 链上/链下状态 | 链上为准、链下为镜；单点读链、聚合读库；128 块确认 + 每日对账 |
| 6 | 创世节点门槛 | **5 万 U**（可累计），前 300 名 |
| 7 | 合约开发方 | **我们开发**（KTB Token + 质押合约含涡轮）；仓库新增 `contracts/` |
| 8 | 节点分红 3% 分配 | 300 节点**平分** |
| 9 | 三期折扣 | 按涂改后定稿（前 30 天与 30–45 天相同）；参数存 config 可调 |
| 10 | 团队奖励计算方式 | **级差制**：高级别拿自身比例减伞下已分配比例的差额 |
| 11 | 代数/团队奖励关系 | **互斥就高**：同一笔收益同一上级只发较高的一份 |
| 12 | 奖励/涡轮代币来源 | **KTB 固定供应，不做 mint/增发**；质押奖励项目方手动充入质押合约，推广/每日奖励手动充入提现钱包；余额不足后台预警+人工补充 |
| 13 | 卖税分佣 | HAK 模式：合约只收税（KTB 进归集钱包）；**变现+分发全链下**——keeper 攒够 50U 手动/定时 swap 成 USDT，1.5/1.5 转账，3% 平分记账走统一提现 |
| 14 | DEX/池子 | **QuickSwap V2**（PancakeSwap 不支持 Polygon PoS），价格从池子 reserves 读取；pair/router 地址可配置 |
| 15 | 语言清单 | en/ja/ko/de/fr/ms/**hi**/vi/zh-HK/zh-TW 共 10 种 |
| 16 | 涡轮机制 | 提取比例 **1:1**（参数可配）；买入经 QuickSwap 真实成交（U 进池子），买进币由涡轮合约托管；静默 24h 期间**不计息、不可质押** |
| 17 | T 级/代数比例参数 | 按下限实施（T1=5%…T10=50%）；**写死 `src/constants.ts` 配置文件**，不入数据库；客户若提档内进阶/浮动机制再补开发 |
| 18 | 质押收益公式 | `每6h收益 = 计息金额 × 总年化 ÷ 1460`；总年化=基础+超额；lazy accrual 链上补算 |
| 19 | 自动复利语义 | 未领取收益计入计息基数但**保持收益属性**，领取仍走涡轮 |
| 20 | 定期本金规则 | 线性释放（每 6h）；已释放未赎回继续计息；**未释放不可提前赎回**；到期停息；活期不赎回一直计息 |
| 21 | 活期凭证/仓位 | **合约内部 position**，不发 ERC721/ERC1155；转移=改 owner，未领取收益随仓位走；钱包不可见仅 DApp 展示 |
| 22 | 直推 30 人 | 每地址最多绑 30 个直推，第 31 个直接拒绝 |
| 23 | 创世节点排序 | 按后台**确认时间**顺序，不做链上竞速；略超 300 可接受，前端文案写"约 300 名额" |
| 24 | 钱包治理 | 归集/提现钱包分离，提现钱包只放少量资金；不做 multisig/timelock/多人审批 |
| 25 | 奖励分发方式 | 不开发分发合约，multitransfer 或逐笔 transfer；DualDisperse 仅可复用工具 |
| 26 | 收益率参数 | 活期/180/360 基础年化+超额年化均为合约参数（owner 可调="链上浮动"最简理解）；数值上线前填 |
| 27 | 35%–130% 浮动 | **不作为程序规则**，不实现浮动机制；按级差+互斥就高+下限比例结算 |
| 28 | 快照规模 | 用户量按 1 万评估，每日全量快照（年约 365 万行），PG 可承受，不做分区裁剪 |
| 29 | 节点认购归因 | **仅页面流程**：前端提交 tx_hash+付款地址+金额+周期，后端验证链上交易后创建订单；非页面转账不创建订单 |
| 30 | 节点/奖励提币 | 全部链下：链下可提余额 + 提现钱包发币，复用旧项目提现流程 |

---

## 附录：全 OTC 闪兑架构（2026-12 改造，替代原池子闪兑口径）

原设计"卖出走 QuickSwap 池子 + Vault 钩子自动兑付真 U"已整体废弃。原因：金库钩子是无需许可的自动付款机，配合池子自由交易构成循环套利（卖 KTB 同时拿真 U + 假 U 回执，回执再买回币，一轮只亏 6.5% 成本却能抽走金库）；且"Vault 空着就安全"不成立——任何人可自垫 U 触发兑付绕过。

### 终态架构

```
【价格】池子 = 唯一价格载体与 K 线展示，保持完全开放（ave/GoPlus 检测需要）。
         价格驱动力 = 每日 burn 1% 通缩 + 镜像交易反映业务流。
         池内 FakeUSDT 是纯记账符号，永不兑付，回执循环无利可图。

【买入】用户转真 USDT 到归集钱包 → 后端验链 → 按池子储备比定价发 KTB。
        （原有逻辑不变：/api/swap/buy → transaction OUT + swap_order direction='buy'）

【卖出】用户转 KTB 到归集钱包（P2P 转账不进池，无链上税）→ /api/swap/sell 验链
        → 按池子储备比折毛 U，扣 fee（默认 6%，config OTC_SELL_FEE_BPS）
        → 净额真 USDT 经提现管线发货（TokenType.REAL_USDT，热钱包支付）
        → swap_order direction='sell'，usdt_amount=用户实收净额，fee_usdt=费用额

【卖税分发】1.5/1.5/3 在订单事务内纯后端记账（distributeSellFee）：
        - 生态/指定：累加进 config 计数器 sell_tax_accrued_ecosystem / _designated，运营定期结算
        - 创世 3%：按合格创世节点 shares 比例，写 reward_flow(NODE_DIVIDEND) + creditOffchainBalance
        比例可调：OTC_SELL_DIST_ECOSYSTEM_BPS / _DESIGNATED_BPS / _GENESIS_BPS（默认 150/150/300）

【镜像交易】cron mirrorTrade（MIRROR_TRADE_CRON，默认每 20 分钟）：
        汇总未镜像订单（mirrored_at IS NULL），按方向各一笔原子 swap 打进池子——
        买单净额用假 U 买 KTB，卖单净额卖 KTB 进池。成功后标记 mirrored_at。
        原子性保证无部分状态：失败方向下次自动重试，不会重复镜像。
        需要 MIRROR_KEEPER_PRIVATE_KEY；镜像钱包须持有假 U 库存 + KTB + POL，
        且必须在 KTB 的 isFeeExempt 名单（否则镜像卖单白交 6% 税）。

【已退役】Vault 合约、TaxDistributor、VendingMachine、taxConversion cron、
        QuickSwap 卖出路径、滑点/最少获得/金库检查等 AMM 前端遗留。
        合约源码留档未删，新部署脚本（deploy-all.ts / migrate-fakeu.ts）不再包含它们。
```

### 关键约束

- turbo 额度只统计 direction='buy' 的订单（卖单不消耗/不产生额度）。
- 发货失败（热钱包余额不足等）订单标 SWAP_ORDER_FAILED，运营人工处理；用户付款已在链上，不会自动退款。
- OTC 定价锚定池子储备比（非恒定乘积，无滑点）——池子 40M 深度下操纵成本远高于套利收益；镜像交易本身是项目方行为，不构成操纵面。
- 假 U/真 U 锚定池（noSwapPair）在新部署中保留机制但仅为 1 美分粉尘展示。

### 生产迁移步骤（migrate-fakeu.ts 执行顺序）

1. 跑 prisma migration `20261229090000_otc_sell`
2. 部署新 FakeUSDT（无钩子）→ 建 KTB/新假U 池 → 注入流动性（按迁移时价格开盘）
3. `KTB.setPair` 注册新池；lpManager 撤旧池回收 KTB
4. config 表更新 PAIR_USDT_ADDRESS / KTB_USDT_PAIR_ADDRESS
5. 配置 MIRROR_KEEPER_PRIVATE_KEY，镜像钱包转入假 U 库存 + KTB + POL，加入 isFeeExempt
6. 提现热钱包备足真 USDT（卖出兑付用，与既有假 U 提现库存分开管理）
7. 验证：小额买→卖端到端；镜像 keeper 手动触发一次；GoPlus/ave 复测
