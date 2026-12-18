# 复刻接口契约（subagent 必读）

> 配合 `doc/replica-workflow.md` 与 `doc/ref-site/README.md` 使用。本契约定义文件归属与路由映射，**严格遵守可避免并行冲突**。

## 总则

1. 纯静态复刻：所有数据 mock 写死，**禁止** fetch `/api/*`、禁止合约交互、禁止业务逻辑
2. 文案直接硬编码繁体中文（从参考站 DOM 提取），不改 `messages/*.json`
3. 素材路径直接用 `/static/...`（已复制到 `public/static/`，与原站路径一致）
4. 参考依据优先级：`doc/ref-site/menu-<页>/screenshot-full.png` 视觉 → `dom.html` 文案结构 → `doc/ref-site/bundle/chunks/*.css` 精确样式值
5. 原站 rem 基准：设计宽 375px、1rem=16px，即 `rem值×16` = 设计像素；实现用 Tailwind px 值即可
6. **不要启动自己的 dev server**（3000 端口已有实例运行）；写完用 `npm run typecheck` 或 `npx tsc --noEmit` 验证即可
7. 深色主题：深蓝紫背景、紫/品红渐变强调、霓虹渐变描边卡片、大圆角

## 文件归属（严格）

| 角色 | 可写文件 | 禁止碰 |
|---|---|---|
| 骨架 agent | `src/components/layout/**`、`src/app/[locale]/client-layout.tsx`、`src/app/globals.css`、`tailwind.config.js` | 任何 page.tsx、`messages/` |
| 页面 agent X | 自己路由的 `page.tsx` + `src/components/pages/<页名>/**`（可选） | 其他页面、layout、共享组件、`messages/` |

页面 agent 之间文件零重叠。不要新建路由之外的全局文件。

## 路由映射（菜单 → 本项目路由）

| 菜单项 | 档案目录 | 目标文件 |
|---|---|---|
| 首頁 | menu-首頁 | `src/app/[locale]/page.tsx` |
| 儀表盤 | menu-儀表盤 | `src/app/[locale]/dashboard/page.tsx` |
| 交易 | menu-交易 | `src/app/[locale]/swap/page.tsx` |
| 活期質押 | menu-活期質押 | `src/app/[locale]/stake/page.tsx` |
| 長期質押 | menu-長期質押 | `src/app/[locale]/stake/longterm/page.tsx` |
| 獎勵池 | menu-獎勵池 | `src/app/[locale]/turbine/page.tsx` |
| 邀請 | menu-邀請 | `src/app/[locale]/team/page.tsx` |
| 全球節點 | menu-全球節點 | `src/app/[locale]/node/page.tsx` |
| 公告 | menu-公告 + menu-公告详情 | `src/app/[locale]/notice/page.tsx` + `notice/detail/page.tsx` |
| 借貸/K盟/全球通 | 无（占位） | 不做页面，菜单里 toast「即將開放」 |

已有 page.tsx 的全部重写为静态复刻版（旧内容无需保留，git 可恢复）。

## 骨架契约（页面 agent 依赖假设）

- 页面内容会被包裹在共享布局中：顶部 header（高约 57px，深色透明）+ 右侧抽屉菜单
- 页面只需写自己的内容区，不用写 header/导航
- 页面根容器不需要设置整体背景色（布局提供深色底），内容区块自带给定样式
- 移动端优先：以 390px 宽为第一目标，桌面端自适应即可（原站本质是移动 H5）
