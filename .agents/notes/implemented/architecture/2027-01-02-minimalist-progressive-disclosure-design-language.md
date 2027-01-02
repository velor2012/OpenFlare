# Agent Note: 极简风格与渐进式披露设计语言

Status: implemented

## Problem

在上一轮组件库收敛（见 [2026-11-29-frontend-design-system](2026-11-29-frontend-design-system.md)）之后，项目消除了大部分内联样式重复与硬编码色值，但随着节点、缓存、WAF、SmartDNS、观测等业务不断增加，两个体验问题开始显现：

1. **视觉噪声偏高**：常规容器（卡片、表格、输入框、内嵌分组）大面积使用 `border-dashed`。当页面同时存在多层区块、表单项与子面板时，虚线轮廓密集叠加，削弱了主内容与关键状态的扫描效率。
2. **表单与配置项平铺过多**：多个配置页默认把所有低频和专家级参数一次性展示给用户，增加了首次上手与日常操作时的抉择成本。此前仅在站点缓存设置等个别页面手写了折叠分层，缺乏统一的通用复合组件和全站约定。

## Decision

### 1. 极简扁平视觉原则

- **保留骨架与令牌**：延续全宽 `PageContainer`、`PageHeader`、扁平无阴影与 `globals.css` 语义色令牌，色彩仅用于状态表达与主操作。
- **先结构后容器**：优先通过留白、对齐、字号对比与底部分隔线建立层级，再决定是否增加边框或卡片，避免卡片墙和边框嵌套。
- **细实线为主、虚线回归语义槽位**：常规容器（`Card`、`DataTableFrame`、`KeyValueGrid`、`SearchInput`、`CodeBlock`、`DocsTable`、`HtmlEditorWorkspace`、`TemporalEvidence`、`IPGroupQuickAdd`）统一收敛为 1px 细实线（`border`）或无外框分隔线；`border-dashed` 仅保留给 `EmptyState`、`LoadingState`（带框占位）、拖拽目标以及次级添加槽位按钮（`Button variant='dashed'`）。`KeyValueGrid` 新增 `bordered?: boolean`，保留 `dashed?: boolean` 兼容语义（`dashed={false}` 无框，`dashed={true}` 显式虚线，默认无框属性时为 1px 细实线）。
- **保持原有红线**：非浮层容器禁止 `shadow-*`、`backdrop-blur-*`、立体厚重边框、硬编码色值与渐变文字。

### 2. 三级渐进式披露与通用组件

在 `frontend/components/common/disclosure-section.tsx` 新增并从 `@/components/common` 导出两个复合组件：

- **`DisclosureSection`（L2 区块级折叠）**：基于 Radix `Collapsible`，支持受控与非受控模式；提供 `variant='card'`（独立区块，细实线圆角容器）与 `variant='plain'`（卡片或 `Sheet` 内部，无外框顶分隔线 `border-t`，防止边框嵌套）。存在非默认修改时通过 `activeCount` 展示 `tabular-nums` 计数徽章；`hasError` 在非受控模式下从 `false` 变为 `true` 时自动展开并显示校验错误徽章（受控模式由调用方管理 `open`）。
- **`MoreOptionsToggle`（L2 轻量行内切换）**：用于紧凑表单、工具栏或筛选区，输出 `aria-expanded`/`aria-controls` 与可选 `activeCount` 徽章，避免为单个次级选项引入整块卡片头。

| 层级 | 内容范围 | 交互与承载方式 |
| --- | --- | --- |
| **L1 核心参数** | 最高频修改、直接决定主要行为的参数或意图预设 | 默认直接展示，字段克制、标签与默认值明确 |
| **L2 次级/高级选项** | 覆盖多数进阶场景的调优项、排除规则、非核心开关 | `DisclosureSection` 或 `MoreOptionsToggle` 就地折叠；折叠态展示已修改计数，校验出错自动展开 |
| **L3 专家配置/重度编排** | 跨多区块、高风险或极低频的复杂编排 | 二级页面（`detail`/`editor`/`[id]`）或 `Sheet` 抽屉，支持刷新直达与列表上下文保留 |

三语共享文案（`moreOptions`、`lessOptions`、`modifiedCount`、`hasValidationError`）收口于 `frontend/messages/fragments/core.{zh-CN,en,ru}.json` 的 `common` 命名空间。

### 3. 示范页与存量边界

- `/admin/demo`（`page.tsx` 及 `tabs/{dashboard,table,controls}-tab.tsx`）已同步改用 `PageContainer`、`PageHeader`、`SectionCard`、`DataTableFrame`、`SearchInput`、`StatusBadge`、`DisclosureSection` 与 `MoreOptionsToggle`，不再展示已退役的硬编码状态色值与大面积虚线规范。
- 业务页面本身不作一次性批量改造；后续新增或重构页面时按 `AGENTS.md` 逐步对齐。

## Alternatives considered

**保留全站大面积 `border-dashed`，仅增加留白和折叠区**。改动成本最低，也能缓解参数过载问题；但在表单和表格密集的 IaaS 控制台中，大面积虚线框仍持续制造视觉碎片，因此把虚线收窄回空态/占位/辅助槽位。

**彻底转向暖白单色编辑型设计（同步替换主色令牌）**。能强化编辑感，但会偏离现有 IaaS 控制台体系，带来较大的暗色模式、语义色与图表对比度回归风险；本阶段聚焦于去噪声和信息分层，不调整主色与中性色令牌体系。

**采用二级简化折叠或顶部「精简 / 完整」全局开关**。二级折叠难以区分中频调优与高风险专家编排；全局开关会让用户在不需要全部字段时被迫一次性看到所有选项，且无法在局部标题直观反映哪些分区已被修改。

## Consequences

收益：核心共享组件层一次性完成去虚线噪声收敛，业务页无需逐个改容器类即可受益；`DisclosureSection` 与 `MoreOptionsToggle` 为后续渐进式披露提供统一交互、无障碍属性与三语文案；`/admin/demo` 与规范保持一致。

代价与风险：未迁移的业务页面若直接硬编码了 `border-dashed`，短期内仍会与新细实线容器并存；需在后续模块迭代中逐步清除冗余 `border-dashed`。若开发者将高频字段误归入 L2/L3，会增加点击次数、降低操作效率，评审时需结合真实修改频率检查。

验证：`frontend/tests/unit/ui-kit.test.tsx` 覆盖 `DisclosureSection` 折叠/计数/错误自动展开与 `MoreOptionsToggle` 交互及 `aria` 属性；同步执行全量 `vitest`、`tsc`、`check:i18n`、`check:test-locators`、`lint`、`format:check` 与 `build`（涉及公共 UI 组件与 `frontend/messages/`）。
