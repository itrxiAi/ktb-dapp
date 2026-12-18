# KTB DApp

## 当前任务：参考站静态复刻

正在将参考站 `https://ktb.91kuaifa.com` 的页面静态复刻进本项目。

**开工前必读：`doc/replica-workflow.md`**——定义了角色分工、复刻边界（只静态页面、禁业务逻辑）、参考档案用法、验收流程。

参考档案在 `doc/ref-site/`（截图 + DOM + 菜单路由映射）。

## 技术栈

- Next.js 15 App Router + Tailwind + next-intl（10 语言，见 `messages/`）
- 页面在 `src/app/[locale]/` 下，共享组件在 `src/components/`
- 开发：`npm run dev`；类型检查：`npm run typecheck`
