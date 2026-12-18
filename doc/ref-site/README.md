# 参考站档案（ktb.91kuaifa.com）

> 2026-12-15 爬取。复刻的唯一事实来源，使用方法见 `doc/replica-workflow.md`。**不要依赖在线站点，一切以本档案为准。**

## 目录结构

- `menu-<页面名>/` — 每个菜单页一个目录
  - `screenshot-full.png`：移动端 390×844 整页截图（**视觉第一依据**）
  - `screenshot.png`：视口截图（部分页面有）
  - `dom.html`：完整 DOM 快照（**文案/结构提取来源**）
  - `meta.json`：路由 hash 等元信息
- `menu-map.json`：菜单项 → 路由 hash 映射；`coming-soon` 状态 = 借貸/K盟/全球通 仅 toast「即將開放」，无页面
- `capture-status.json`：抓取状态
- `assets/static/` — 原站图片素材（webp/png，含 logo、banner、图标、国旗）
- `bundle/` — 原站打包产物（**精确样式值来源**）
  - `uni.7ca330cd.css`、`index-Du1rAEOH.css`：全局样式
  - `chunks/*.css`：按页面懒加载的样式（hash 类名但样式值准确）
  - `index-BM5yR3xB.js`：主 JS bundle（可查文案/逻辑结构，仅供参考）

## 页面清单（9 + 1）

| 菜单项 | 档案目录 | 路由 hash |
|---|---|---|
| 首頁 | menu-首頁 | `#/` |
| 儀表盤 | menu-儀表盤 | `#/pages/dashboard/index` |
| 交易（闪兑） | menu-交易 | `#/pages/change/index` |
| 活期質押 | menu-活期質押 | `#/pages/staking/index` |
| 長期質押 | menu-長期質押 | `#/pages/staking/longterm` |
| 獎勵池（涡轮） | menu-獎勵池 | `#/pages/turbine/index` |
| 邀請（团队） | menu-邀請 | `#/pages/team/index` |
| 全球節點 | menu-全球節點 | `#/pages/node/index` |
| 公告列表 | menu-公告 | `#/pages/notice/index` |
| 公告详情 | menu-公告详情 | `#/pages/notice/detail` |

借貸 / K盟 / 全球通：菜单占位，点击 toast「即將開放」，无页面。質押菜单项仅展开子菜单（活期/長期）。

## 设计基调（速查）

- 深色主题：深蓝紫背景（近 `#0a0420` 级别），紫罗兰/品红渐变强调色
- 卡片：深色底 + 霓虹渐变描边（紫→蓝）、大圆角
- 字体：`KHTeka` / `KHTekaMono`（标题/数字），系统字体正文
- 图标字体：iconfont（alicdn font_5024693）
- 导航：顶部 logo + 语言 + 钱包按钮 + 汉堡抽屉菜单（无底部 tab bar）
- 语言：10 种（英日韩德法马来印度越南繁中台语）

## 补充：打包内素材（2026-12-15 追加）

除 `/static/` 外，原站部分图标/插图是打包资源 `/assets/*.png`（如节点页资格/权益图标 39/40）。已下载至 `assets/assets/` 并拷贝到项目 `public/assets/`，引用路径与原站一致（如 `/assets/40-B2n2XLPw.png`）。
