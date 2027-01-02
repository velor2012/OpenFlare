---
name: "of-release-guide"
description: "项目专用：根据自上一个正式版本 Tag 以来的提交记录，整理生成中英文双语的 Version Bump Commit Message，用于发布双语 Release。"
---

# Release Commit Message Guide

## 目标

当用户准备发布新版本时，本 Skill 负责：

1. 根据上一正式版本 Tag 以来的提交，整理面向用户的中英文发版说明；
2. 同步落版中文更新日志 `docs/changelog/index.md` 与英文更新日志 `docs/en/changelog/index.md`（若有升级注意项，同步新增 `docs/changelog/upgrade/vX.Y.Z.md` 与 `docs/en/changelog/upgrade/vX.Y.Z.md` 并更新两处 `meta.json`）；
3. 新建 **独立的** `chore(release): vX.Y.Z` 提交。

## 硬性约束（禁止改写历史）

- **禁止** `git commit --amend` 修改任何**已经 push 到远端**的提交。
- **禁止** 为了发版去改写已有功能/修复提交的 message 或内容。
- **禁止** 发版流程中的 force-push（除非用户明确要求且知晓后果）。
- 发版提交必须是 **新增 commit**：在当前 `HEAD` 之上 `git commit` 一次。
- 默认 **不要 push、不要打 tag**；生成并完成本地 release commit 后，把后续 `push` / `git tag` 命令交给用户确认执行。

## 生成提交信息

将原始 commit log 整理为面向 Release 的更新说明。

要求：

1. 合并重复或相近提交。
2. 删除无意义提交，例如格式化、临时调试、无关重构。
3. 将内部实现描述改写为用户可理解的变更，说明“修复/优化了什么”以及“带来的效果”。
4. **不要写技术细节，也禁止过度细化**：只描述用户可感知的行为与效果，每条控制在 1–2 句，说清“是什么功能、在哪里使用/带来什么变化、是否有必要的升级提示”。
   - 禁止内部实现描述：字段名/表名/SQL（`node_id = ''`）、框架或组件名（shadcn、GORM、OpenResty、Redis、`localStorage`、`Card`/`Alert`）、配置键/协议名/任务名/工具路径（`site-cache-advanced-v1`、`push:send`、`tools/fetch-resource`）、内部 API 路径（`POST /api/v1/...`）、内部路由路径（`/admin/inbox`、`/admin/push?tab=...`）。改用控制台可见的菜单/图标名称（如「点击顶栏通知图标查看」「侧边栏『消息通知』」）。
   - 禁止过度罗列细节：不要把每个筛选条件、数值范围、按钮位置、分页条数、截断长度、超时容错、日志补齐或开发期参数调整全部写出来；需要操作指导的升级步骤放进 `docs/changelog/upgrade/vX.Y.Z.md` 并附链接。
   - 禁止混入纯研发工具变更：如 API 客户端代码生成、CI 流水线、lint 修复、测试夹具等面向开发者的内部改动不写入用户更新日志。
   - 数据库名称仅在说明受影响用户范围时使用（如「PostgreSQL 日志库下无数据」）。

正反例对比：

```text
❌ 过于细化（错误）：
- 管理员站内信、未读提醒与分级推送转发：新增 /admin/inbox、顶栏未读铃铛提醒与 /admin/push?tab=inbox-forwarding。支持按未读、优先级（P0–P3）和来源筛选、独立阅读状态与批量已读（带快照上界），移除临时提示触发的铃铛震动；自动接入节点连接/健康变化、后台任务最终失败（排除 push:send）及在线边缘节点观察告警（含每核负载评估、重复抑制与 P3 恢复，活跃状态与轮询租约经 Redis 持久化以防重启或多副本重复告警）；分级转发规则默认关闭……（POST /api/v1/admin/inbox/cleanup）。

✅ 精炼面向用户（正确）：
- **管理员站内信、未读提醒与分级推送转发**：新增站内信功能，点击顶栏通知图标或侧边栏「消息通知」查看，自动接入节点连接/健康变化、后台任务最终失败及在线边缘节点观察告警，支持按优先级转发至既有通知渠道与历史消息清理。
```
5. 如果某个分类没有内容，则省略。
6. **中英文双语格式**：commit message 正文须先完整提供**中文版**发版说明，随后使用独立分隔线 `---` 隔开，再补充内容一一对应的**英文版**发版说明。

固定使用以下分类：

```text
中文分类：
### ✨ 新功能
### 🛠 修复
### ⚡️ 优化与改进
### 💄 其他/体验

英文分类（与中文一一对应）：
### ✨ Features
### 🛠 Fixes
### ⚡️ Improvements
### 💄 Other / UX
```

分类规则：

- 新功能、新能力、新配置、新任务：放入 `### ✨ 新功能` / `### ✨ Features`
- Bug、异常行为、错误逻辑：放入 `### 🛠 修复` / `### 🛠 Fixes`
- 性能、稳定性、接口、架构、兼容性：放入 `### ⚡️ 优化与改进` / `### ⚡️ Improvements`
- 日志、文案、UI、文档、开发体验：放入 `### 💄 其他/体验` / `### 💄 Other / UX`

「修复/优化」与「新增」的判定（关键）：

- **判定标准是“该功能在上一正式版本中是否已存在”**：
  - 已存在 → 本次对其 bug 的修正可计入「🛠 修复」，对其行为/性能的改进可计入「⚡️ 优化与改进」；
  - 不存在（本版本新增）→ 该功能的一切内容——包括开发过程中修的 bug、做的性能优化、补的索引——都只属于新功能开发的一部分，不应该在发布说明中提及。
- 禁止把新功能的开发期修复/优化写进「修复」或「优化」：新功能此前版本没有，谈不上“修复/优化了旧行为”。

示例:

```
chore(release): v3.3.0

### ✨ 新功能
- 新增笔记库快照备份功能，支持定时备份与手动一键恢复（仅说明新增的功能, 禁止提及新功能开发时期的优化修复等内容）。

### 🛠 修复
- 修复首页「来源分布」卡片在 PostgreSQL/SQLite 日志库下无数据的问题。
- 修复源站错误页「仅针对 GET 请求」未真正透传非 GET 响应的问题：POST/PUT 等非 GET 请求现可完整看到源站原始报错内容。

### ⚡️ 优化与改进
- 优化了 WebGUI 登录机制，引入设备令牌自动轮转，减少因 IP 变化产生的冗余令牌。

### 💄 其他/体验
- 优化了 WebSocket 错误日志，增加请求路径信息，方便问题排查。

---

### ✨ Features
- Added snapshot backup for note libraries with scheduled backups and one-click manual restore.

### 🛠 Fixes
- Fixed an issue where the "Source Distribution" dashboard card showed no data when using PostgreSQL or SQLite as the log store.
- Fixed an issue where origin error page "GET requests only" failed to pass through non-GET responses; POST/PUT and other non-GET requests now receive the raw origin error content.

### ⚡️ Improvements
- Improved the WebGUI sign-in mechanism with automatic device token rotation, reducing redundant tokens caused by IP changes.

### 💄 Other / UX
- Improved WebSocket error logs by including the request path for easier troubleshooting.
```

## 提交步骤

1. 确认工作区干净，且 `HEAD` 与将要发布的代码一致（通常已与 `origin/main` 对齐或仅含未 push 的合法新提交）。
2. 同步更新中文 `docs/changelog/index.md` 与英文 `docs/en/changelog/index.md`：将 `[Unreleased]` 落版为 `[vX.Y.Z] - YYYY-MM-DD`（若有重大变更，同步补充顶部「重大变更」/ `Breaking Changes` 摘要，并在 `docs/changelog/upgrade/` 与 `docs/en/changelog/upgrade/` 维护对应 `vX.Y.Z.md` 与 `meta.json`）。**必须按上方规则重新精简改写**，严禁把 `[Unreleased]` 中堆满实现细节的开发流水原样搬进正式版本；中英文更新日志与 commit message 三者必须保持同一套精简、面向用户的口径且条目一一对应。新增英文升级说明时，须核对所有相对链接目标与锚点在中英文目录下均真实存在（中文与英文目录层级可能不同）。
3. **新建** release 提交（不要 amend）。若发版提交已经 push 或已打 tag，后续修正 changelog 须新增独立的 `docs(changelog): ...` 提交，严禁改写已推送历史。
4. 检查从上个版本到现在子项目是否更新, 如果有则推进一个小版本, 按照server版本规则, 如果server升级x.0.0一个大版本, 例如: server从1.2.3升级到1.3.0, 则子项目标签同样给大版本, 如果升级小版本则同样向后延一个小版本.

```bash
git add docs/changelog/index.md docs/en/changelog/index.md   # 如有升级说明，同步 add docs/{,en/}changelog/upgrade/{vX.Y.Z.md,meta.json}
git commit -m "$(cat <<'EOF'
chore(release): vX.Y.Z

### 🛠 修复
- ...

### ⚡️ 优化与改进
- ...

### 💄 其他/体验
- ...

---

### 🛠 Fixes
- ...

### ⚡️ Improvements
- ...

### 💄 Other / UX
- ...
EOF
)"
```

5. 向用户展示完整 commit message，并说明后续可由用户执行：

```bash
git push origin main
git tag vX.Y.Z
git tag edge-vX.Y.Z  #(如果有则加, 包括dns/tunnel/)
git push origin vX.Y.Z
```

（打 tag 后由 CI 根据该提交信息创建双语 Release。）

## 任务结束条件

本地已存在 **新的** `chore(release): vX.Y.Z` 提交，且中英文更新日志（`docs/changelog/index.md`、`docs/en/changelog/index.md`）与双语 commit message 已同步精简对齐；**未**改写任何已 push 提交、**未**擅自 push/tag。
