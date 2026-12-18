# 任务卡 2：KTB DApp + 后端改造

> 项目：把旧版 BGC Next.js 项目改造为 KTB DApp（Polygon）。
> 本卡目标：数据库 schema 改造、链上 indexer、价格服务、节点模块（纯链下）、动态奖励结算、提现流程复用、前端钱包切换与页面改造、多语言。
> 完整业务背景见同目录 `ktb-design.md`（master 文档），本卡已内联全部开发所需规则。
> **依赖**：任务卡 1 的合约（KTB Token + Staking）提供 ABI/地址；在此之前用 mock ABI 或占位地址开发，接口先行。

---

## 1. 技术基线

- Next.js 15 App Router + React 18 + TS + Prisma/PostgreSQL + Redis + node-cron + next-intl（全部沿用现有项目）
- 链：**Polygon PoS**；USDT 地址 `0xc2132D05D31c914a87C6611C10748AEb04B58e8F`
- DEX：**QuickSwap V2**（Router `0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff`），pair/router 地址入 `config` 表
- **删除 Solana 全部依赖**（@solana/*、bs58、tweetnacl 相关登录逻辑改为 EVM 签名）；钱包保留 wagmi + Reown AppKit，切链到 Polygon

## 2. 数据库改造（prisma/schema.prisma）

按 `ktb-design.md` 第 4 章执行，要点：

1. `user_info`：删 `UserType`/level/min_level/leader/interest_active；加 `team_level`（T0–T10）、`is_valid`（有效地址）
2. 新增表：`chain_event`、`stake_order`、`block_reward`、`node_subscription`、`genesis_node`、`performance_snapshot`、`reward_flow`、`node_release_log`（**字段定义直接抄设计文档 4.2 节**）
3. 删除 `user_balance` 积分账本；`transaction` 提现审核流**保留复用**；`tx_flow` 大部分类型废弃
4. `token_price_candle` 保留，数据源改为 QuickSwap 池子 reserves
5. 生成 migration，迁移脚本不保留旧数据（新项目重新开张）

## 3. 链上事件索引器（Indexer）+ 价格服务

**核心原则：链上为准、链下为镜；单点读链、聚合读库**（细则见设计文档 5.1.1，照抄执行）。

- cron 每分钟扫块（`schedule_process` 记录各合约 block height）：token/staking 合约事件 + USDT 归集钱包入账 → `chain_event` 落库，派生更新 `stake_order`/`block_reward`/`node_subscription`
- **重组保护**：事件 128 块确认后落库；带 block_number，可回滚重扫
- `chain_event` 是原始事件副本，任何镜像表可重放重建
- 对账 cron：每日比对镜像汇总 vs 合约 `totalStaked` 等全局变量，偏差报警（log + 后台展示）
- 价格：每分钟 RPC 读 QuickSwap pair reserves 算价，写 `token_price_candle` + Redis 缓存

## 4. 节点模块（纯链下，无合约）

**认购（页面归因流程）：**
1. 用户页面选周期（180/360）和金额 → 钱包转 USDT 到归集钱包
2. 前端提交 `tx_hash`+付款地址+金额+周期到 `POST /api/node/subscribe`
3. 后端验证链上交易（付款方=本人、收款=归集钱包、金额一致、tx 未被用过）→ 创建 `node_subscription`
4. **折扣按窗口期**：前 30 天 180 天 8 折/360 天 5 折；30–45 天同；45–60 天 8.5 折/6 折（参数存 `config` 表）
5. 折后总价值 = 付款 ÷ 折扣；每日释放 U 额 = 总价值 ÷ 天数
6. 累计认购计入 `genesis_node.accumulated`；**达 5 万 U 即获创世节点资格，按后台确认顺序取前 300**（不做竞速，文案写"约 300 名额"）

**每日释放（cron 每天 9:00）：** 取池子实时价 → 每单 `daily_release ÷ 价格` = 当日币量 → 写 `node_release_log` 并累计进用户链下可提余额

**提币：** 用户申请 → 写 `transaction` 提现单 → 后台审核/直接转账发币（**复用旧项目现有 withdraw 全流程**）

**节点分红：** 卖税的 3% 份额由 keeper 变现后，按 300 节点**平分**记入各自收益余额（见第 7 节 keeper）

## 5. 动态推广结算（每日 cron，链下）

**绑定：** 用户首次登录签名绑定上级（`superior`+`path` 物化路径）；每地址**最多绑 30 个直推，第 31 个拒绝**；必须经 DApp 质押才计入推广体系

**有效地址：** 持仓合计 ≥ 100 U（持仓口径 = 质押金本位 + 节点未释放余额金本位，随释放逐日衰减）；失效后暂停奖励

**结算规则：**
- 数据源：`block_reward`（indexer 已索引每笔爆块收益）
- **代数奖励**：沿推荐链向上最多 11 代，比例表：1 代 15%、2 代 10%、3 代 6%、4 代 5%、5–8 代 4%、9–11 代 2%；解锁代数 = 个人投资档位（100U=1 代、200U=2 代…10000U=11 代，表见设计文档 2.5 节）
- **团队奖励级差制**：T1–T10 比例按下限 5/10/15/20/25/30/35/40/45/50%，高级别只拿「自身比例 − 伞下已分配比例」的差额
- **代数/团队互斥就高**：同一笔收益同一上级，两种奖励分别计算后**只发较高一份**
- 比例全部写死 `src/constants.ts`（不入库）
- **35%–130% 浮动不作为程序规则**，不实现
- 结算结果写 `reward_flow` → 计入用户链下可提余额 → 走统一提现

**T 级判定（每日快照 cron 00:00 UTC）：** 按 `path` 聚合每条线持仓 → 判定 T1–T10（含"每条线各 1 个 T6/T7/T8/T9"递归条件）→ 写 `performance_snapshot`。用户量按 1 万设计，全量快照即可

## 6. 卖税分佣 keeper（链下）

1. 监控归集钱包 KTB 余额（token 合约收的 6% 卖税）
2. 价值攒够 50 U（`config` 可调）→ keeper 钱包调 QuickSwap 卖成 USDT（`swapExactTokensForTokensSupportingFeeOnTransferTokens`）
3. 按实际到手 USDT 分：1.5% 转生态建设钱包、1.5% 转指定钱包（两地址入 `config`）、3% 按 300 节点平分记入链下收益余额
4. 初期可人工执行，后台做一键操作界面即可；不追求全自动化

**另有每日 keeper 任务**：调 token 合约 `burnFromPair` 执行底池 1% 通缩销毁（burner hot key）；监控质押合约/提现钱包奖励余额，不足预警

## 7. 前端改造

**钱包**：删 Solana adapter；wagmi + Reown AppKit 切 Polygon；签名 nonce 登录沿用

**页面**（改造现有，文案多语言）：

| 页面 | 要点 |
|---|---|
| `/` 首页 | 价格/K线（lightweight-charts 沿用）、U 卡申请入口（外链跳转，平台待定先留配置位） |
| `/node` | 创世节点介绍、30+15+15 倒计时、认购流程（选期/金额→转账→提交 tx）、我的认购与每日释放记录、达标进度（"约 300 名额"文案） |
| `/stake` | 三档质押、赎回、爆块收益列表、**涡轮领取流程**（显示需买入数量、滑点、24h 锁定倒计时）、定期已释放本金赎回、仓位转移（活期）、收益计算表（按周期总收益，不按年化） |
| `/swap` | 内嵌 QuickSwap swap UI（或跳转链接） |
| `/team` | 直推列表（地址/持仓）、团队质押币量+金本位价值、T 级进度、代数/团队收益明细 |
| `/earnings` | 静态/代数/团队/节点分红收益明细 |
| `/my` | 推荐码、提现记录、可提余额与提现申请 |
| `/admin` | 股东业绩统计（伞下含己质押额+领取额，按周期筛选）、节点管理、分红记录、参数配置、用户管理、奖励余额预警 |

**数据读取原则**：用户看自己仓位 → 前端 wagmi 直接读合约；团队/统计/列表 → 后端镜像库 API

**多语言**：`en` `ja` `ko` `de` `fr` `ms` `hi` `vi` `zh-HK` `zh-TW` 共 10 种，国旗图标；现有 messages 部分复用，de/fr/ms/hi 机翻+人工占位即可

## 8. 执行顺序建议

1. schema 改造 + migration（一切的基础）
2. indexer + 价格服务（用 mock 合约地址也可先把框架跑通）
3. 节点模块全链路（不依赖合约，可最先完成业务闭环）
4. 快照 + T 级判定 + 奖励结算
5. 提现流程复用改造
6. 前端钱包切换 + 页面
7. keeper 工具 + 后台
8. 多语言补齐

## 9. 约束

- **最简实现**：需求没写的不做——不做 multisig/timelock、不做快照分区、不做自动浮动利率、不做链上竞速
- 规则歧义先查 `doc/ktb-design.md` 第 10 章 30 条决策表；仍有歧义在 PR 描述列出，不自行发挥
- 不要动 `.env`、`.env-product`；新增配置项写 `.env.example` 说明
