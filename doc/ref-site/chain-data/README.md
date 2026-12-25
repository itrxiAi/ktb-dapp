# 原版 KTB 链上数据镜像

老系统（NodeSale `0x1865168E…5f0e` / Registry `0x7Da7B8Bc…9993`，Polygon）的链上事件导出，供迁移与分析参考。**只读参考数据，不参与本系统业务逻辑。**

## 文件

| 文件 | 内容 |
|---|---|
| `orig-binds.csv` | 推荐绑定：用户、原始推荐人、置换后推荐人、时间、tx |
| `orig-purchases.csv` | 节点购买：买家、订单号、本金、额度、周期、阶段、时间、tx |
| `orig-genesis.csv` | 创世节点：地址、序号、时间、tx |
| `orig-chain-cache.json` | 同步 checkpoint + 解码事件缓存（增量同步的状态，勿手改） |

## 关键事实（扫描核实）

- 开售时间：`2026-10-29 16:00:00 +08`（链上 initialize 参数，unix 1793260800）
- 阶段划分：30 天/阶段，从开售起算；第 1 阶段 360 天 5 折、第 2 阶段 6 折与规格一致；开售当晚曾短暂跑过 6.8/7.5 折后修正
- 原版推荐树根：`0xface9a543a9ef7ed2e3c838920b20ba4521dd3f8`（链上唯一无上级地址）
- 创世门槛实证 5 万 U：3 个创世恰为累计投入 top3 且全部过线
- 金额口径：链上事件为 18 位精度 USD，导出已转为人类单位

## 增量同步

```bash
# 只更新 CSV（默认；CSV 每次必出）
node scripts/sync-orig-chain.mjs

# 写本地库（.env 的 DATABASE_URL）
node scripts/sync-orig-chain.mjs --db local

# 写生产库（.env 的 PROD_DATABASE_URL，自动经 SSH 隧道 root@8.216.2.141 连接；
# 首次自动建镜像表；两个目标二选一，不会同时写）
node scripts/sync-orig-chain.mjs --db prod

# 把原版 root 置换成我们的根地址（影响 parent_mapped 列）
node scripts/sync-orig-chain.mjs --db prod --root 0x<我们的root>

# 全量重扫 / 换 RPC / 换输出目录
node scripts/sync-orig-chain.mjs --full --rpc https://... --out <dir>
```

注意：公开 RPC 对 `eth_getLogs` 有跨度限制（quicknode 公共节点 1 万块/次，脚本已自动分段）；Alchemy 免费层仅 10 块/次不可用。DB 目标用 `DATABASE_URL` 控制——在服务器上跑即写生产库。
