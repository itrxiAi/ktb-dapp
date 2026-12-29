# KTB DApp

## 当前任务：参考站静态复刻

正在将参考站 `https://ktb.91kuaifa.com` 的页面静态复刻进本项目。

**开工前必读：`doc/replica-workflow.md`**——定义了角色分工、复刻边界（只静态页面、禁业务逻辑）、参考档案用法、验收流程。

参考档案在 `doc/ref-site/`（截图 + DOM + 菜单路由映射）。

## 技术栈

- Next.js 15 App Router + Tailwind + next-intl（10 语言，见 `messages/`）
- 页面在 `src/app/[locale]/` 下，共享组件在 `src/components/`
- 开发：`npm run dev`；类型检查：`npm run typecheck`
- `ui` 参考站文案翻译在 `messages/*.json` 中保存为 `{source, text}` 数组，不能用原文当 object key（`next-intl` 禁止 key 含 `.`）；新增文案时 10 个语言包都要补同一 `source`，并通过 `useUiText` / `getUiText` 读取。

## 业务接入口径（2026-12-18 后）

- 静态复刻骨架已完成；当前页面已逐步接真实后端。处理质押、节点、涡轮、提现、推荐关系等业务需求时，以用户最新需求为准，不再受“只静态页面、禁业务逻辑”的历史阶段限制。
- 邀请码体系已移除：邀请链接使用 `?ref=<上级钱包地址>`；新用户必须通过有效 ref 注册，不能事后再输入邀请码绑定。
- `ROOT_USER_ADDRESS`（server-only 环境变量）是可选的项目根地址，只允许该地址在无 ref 时完成初始化，用于空库冷启动；未配置则没有任何无 ref 注册入口。

## Admin 后台

- 入口 `/[locale]/admin/ktbadmin`，登录账号密码由 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 环境变量控制，登录后签发 `AUTH_BEARER` 作为 token（localStorage `ktb_admin_token`）
- tab 组件在 `src/components/pages/admin/`，API 在 `src/app/api/admin/`（均需 Bearer）
- 公告：`proclaim` 表驱动，按 locale 上架；某语言无后台公告时前台回退到 `notice-data.ts` 内置文案
- 首页轮播覆盖：config key `home.slideOverrides`（JSON，按 genesis/yield/team 槽位覆盖 image/tag/title/subtitle/link）
- 自定义监控钱包：config key `admin.watchWallets`

## 闪兑架构（2026-12 全 OTC 改造后）

- 买入/卖出都走后端 OTC：用户转币到归集钱包 → 签名 → `/api/swap/buy|sell` → 按池子储备比定价 → `transaction` OUT 异步发货。池子只承担价格展示，开放不锁定。
- 卖出扣 fee（默认 6%，config `OTC_SELL_FEE_BPS`），兑付真 USDT（`TokenType.REAL_USDT`）；1.5/1.5/3 分发在订单事务内纯后端记账。
- **turbo 额度只统计 `direction='buy'` 的 swap_order**——任何查 swap_order 的代码都要意识到 direction 维度。
- 镜像交易 keeper（`processMirrorTrading`，cron `MIRROR_TRADE_CRON`）把 OTC 净量 1:1 镜像进池子维持盘面；需 `MIRROR_KEEPER_PRIVATE_KEY`，镜像钱包须在 KTB `isFeeExempt`。
- Vault/TaxDistributor/VendingMachine/taxConversion 已退役，细节见 `doc/ktb-design.md` 附录。
