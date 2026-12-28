# 异构蜂群编排（`swarm_board`）与多工程统筹边界架构规范

> **状态**：已核准并落地实施（Phase 1–3 全量闭环，遵循 [VERSION_COMPATIBILITY.md](./VERSION_COMPATIBILITY.md) 与 [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)）。
>
> **设计目标**：吸收原生 `/swarm` 的核心优势（共享留言板 + `@角色` 休眠唤醒横向协作 + Verifier 独立打回验证），同时**彻底消除**与现有「多 ACP 编排」和「多工程统筹（`Program`）」的功能重叠，构建 **跨引擎异构蜂群（Heterogeneous Multi-ACP Swarm）**。
>
> **核心原则**：做减法、不加新顶层入口、不重写运行时底座，100% 复用 `SupervisorManager` + `OrchestratorManager` + `SwarmEngine` + `Worktree` + `narrow_only` + `PrivacyGate` + `L2` 硬门禁。

---

## 1. 总体分层与零重复边界

三块能力严格按 **上层业务场景（容器） × 底层协作模式（引擎）** 两层解耦，绝不并列重复：

```mermaid
flowchart TD
  subgraph L1["上层场景视图（按任务作用域划分，互不重叠）"]
    S1["日常对话 DailyWorkbench (单工程即席开发)"]
    S2["多工程统筹 Program (跨多目录治理 · L0降熵 · 对账 · BoardReview签批)"]
    S3["画布工作流 GraphIR (固化可复现 · 确定性优先 · 可零LLM跑批)"]
  end

  subgraph L2["统一多 Agent 编排底座（唯一调度核心）"]
    O1["OrchestratorManager (异构ACP路由 · 权限收敛 · 审批 · Worktree)"]
    O2["SwarmEngine (实例树 · 熔断护栏 · 共享留言板Board · 外部控制面)"]
    M1["模式 A：星型委派 (lead_worker / builder_reviewer / role_router)"]
    M2["模式 B：异构蜂群 (swarm_board · 共享留言板 + @mention唤醒)"]
  end

  subgraph L3["基础设施层（共享）"]
    I1["SupervisorManager 连接池 (agy-acp / dsh-acp / opencode / mock-acp)"]
    I2["Git Worktree 隔离 · PrivacyGate 脱敏 · L2 审批门禁 · Memory FTS5"]
  end

  S1 --> O1
  S2 -->|"只读勘察 / 签批后单Unit施工"| O1
  S2 -->|"确定性校验切片"| S3
  S3 -->|"bot_unit 节点"| O2
  O1 --- O2
  O1 --> M1
  O1 --> M2
  M1 --> I1
  M2 --> I1
  I1 --- I2
```

### 1.1 「绝不重复造轮子」边界清单

| 维度 | 多工程统筹 `Program` (`crates/orlo-core/src/program.rs`) | 编排引擎 · 星型模式 (`crates/orlo-core/src/orchestrator.rs`) | 编排引擎 · 蜂群模式 (`swarm_board`) |
| :--- | :--- | :--- | :--- |
| **定位** | 战略级 · 跨 `N` 个独立工程目录统筹与治理 | 战术级 · 单工程主从分工 / 大批量分片扇出 | 战术级 · 单工程（或单 `ProjectUnit`）高耦合多角色并行施工 |
| **典型场景** | 跨多仓库协同升级、跨工程对账、共享协议拍板 | 批处理检索/生成（最多 128~256 切片）、明确分工的编码+审阅 | 前后端/多模块联调、需要 Coder 与 Verifier 反复 `@` 打回验证的大改造 |
| **Board 的本质** | **`BoardReview`（议会拍板）**：严格只读 `triage`、3 角色、最多 2 轮、60K/120s 熔断、产出对比表由人工 L2 签批 | 无共享群聊，主控单向收发 `reply_text` | **`SwarmBoard`（施工群聊）**：append-only 共享留言板，成员可写各自 Worktree，通过 `@角色` 互相唤醒协作 |
| **权限与隔离** | `Program` 总办恒定 `triage` 只读；各 `ProjectUnit` 独立 `EffectiveWorkspace` | `narrow_only` 缩权 + 多写 `fanout` 自动 Worktree | 继承 `narrow_only` + 写角色强制隔离 Worktree + Verifier 默认只读 `triage` |
| **UI 落点** | 左侧主导航「多工程统筹」+ 「待办审批 Inbox」 | 对话底部编排预设 + 折叠子轨迹卡 + 右侧后台任务分栏 | **复用同一编排预设切换器 + 右侧分栏新增「留言板 / 成员名册」Tab**（不增新一级导航） |

> [!IMPORTANT]
> **Anti-Bloat 硬护栏**
> 1. 不新增额外的一级导航菜单（不设独立“蜂群页面”）。
> 2. 不新建第二套子会话 / Worktree / 权限管理器，所有成员均由 `OrchestratorManager` + `SupervisorManager` 托管。
> 3. 不在跨工程决策时用自由群聊替代 `Program` 的有界 `BoardReview`，防止多工程失控修改与无限消耗 Token。

---

## 2. 异构蜂群模式（`swarm_board`）核心机制

### 2.1 协作时序（休眠零消耗 + `@mention` 唤醒）

```mermaid
sequenceDiagram
  participant User as 用户 / 主控 Coordinator (agy-acp)
  participant Board as SwarmBoard (SwarmEngine)
  participant C1 as "@backend" (dsh-acp · Worktree A)
  participant C2 as "@frontend" (dsh-acp · Worktree B)
  participant Ver as "@verifier" (agy-acp · triage只读)

  User->>Board: 启动蜂群 (roster: backend, frontend, verifier) + 发布初始 Brief
  Board-->>C1: 唤醒执行分片 A
  Board-->>C2: 唤醒执行分片 B
  C1->>Board: orlo_board_post("API schema 已定，@frontend 字段已对齐，@verifier 请检查")
  Note over C1: 进入 waiting 休眠态 (0 Token)
  Board-->>C2: 增量投递 @frontend 提及 (queue/steer)
  Board-->>Ver: 唤醒 @verifier 审阅 Worktree A diff
  Ver->>Board: orlo_board_post("@backend 发现边界用例失败，请修复空指针")
  Board-->>C1: 唤醒 @backend 带原上下文修复 (复用 sub_session_id)
  C1->>Board: orlo_board_post("@verifier 已修复并重跑单测通过")
  Ver->>Board: orlo_board_post("@coordinator 全部校验通过，可合入")
  Board-->>User: 汇总各 Worktree 分支与验证证据，等待人工确认合入
```

### 2.2 成员生命周期状态机

每个蜂群成员直接映射到 `SwarmEngine` 成员记录 + `SupervisorManager` 持久子会话（`sub_session_id`）：

- `spawning` → 初始化会话、绑定异构引擎/模型、按需创建独立 Git Worktree。
- `working` → 正在执行一轮 turn（实时流式事件复用既有 `bg_tasks` / `delegation_trace`）。
- `waiting` → **休眠态（零 Token 消耗）**，保留会话历史与 Worktree，等待被留言板 `@member_name` 唤醒。
- `paused` / `quarantined` / `pruned` → 外部实时控制面；`pause` / `quarantine` 立即取消在途轮次（`cancel_turn`）并阻止后续被异步回写覆盖；`prune` / `close_board` 关闭关联子会话（`close_session`）。
- `done` → 蜂群收官，保留 Worktree 分支与留言板审计记录供 Diff 审阅、复盘或合入。

---

## 3. 最小增量数据与协议契约

全部持久化扩展严格遵循 [VERSION_COMPATIBILITY.md](./VERSION_COMPATIBILITY.md) 的 **只增不删、`#[serde(default)]`、`#[serde(flatten)] pub extra: BTreeMap<String, Value>` 无损往返、不修改 SQLite `PRAGMA user_version = 0`** 约定。

### 3.1 编排预设扩展（`registry/orchestrator_profiles.json`）

新增 `mode: "swarm_board"`（与 `single` / `lead_worker` / `builder_reviewer` / `role_router` 并列），新增可选 `board_policy` 字段（缺省自动兜底），内置开箱即用的 `heterogeneous_swarm_agy_dsh` 预设（不抢占 `default_profile`）：

```json
{
  "id": "heterogeneous_swarm_agy_dsh",
  "name": "异构蜂群（AGY 统筹验收 + DSH 并行施工）",
  "mode": "swarm_board",
  "lead": { "provider_id": "agy-acp", "supervision_mode": "dev" },
  "roles": {
    "backend":  { "label": "后端施工", "provider_id": "dsh-acp", "supervision_mode": "dev" },
    "frontend": { "label": "前端施工", "provider_id": "dsh-acp", "supervision_mode": "dev" },
    "verifier": { "label": "独立验证", "provider_id": "agy-acp", "supervision_mode": "triage" }
  },
  "board_policy": {
    "max_members": 6,
    "max_wakeups_total": 24,
    "max_wakeups_per_member": 6,
    "max_ping_pong_pair": 3,
    "wall_clock_sec": 600,
    "auto_worktree_for_writers": true,
    "allow_peer_mentions": true
  }
}
```

### 3.2 `SwarmEngine` 增量结构与持久化（`crates/orlo-core/src/swarm.rs`）

在 `SwarmRunState` 上以 `#[serde(default)]` 增量追加：

- `board_messages: Vec<BoardMessage>`：`{ seq, msg_id, author, kind ("brief"|"update"|"handoff"|"verdict"|"human"|"system"), mentions, body, artifacts, created_at, extra }`
- `members: HashMap<String, SwarmMemberRecord>`：`{ member_name, role, provider_id, model, supervision_mode, permission_policy, sub_session_id, worktree_path, worktree_branch, state, wakeup_count, last_read_seq, last_summary, created_at, updated_at, extra }`
- `board_policy: SwarmBoardPolicy`（带 `extra` 透传与 `sanitized()` 边界裁剪）、`board_seq`、`wakeups_used`、`pair_counts`、`board_started_ms`、`board_closed`、`board_title`、`parent_session_id`。

持久化路径（位于 gitignored 的 `runs/` 下，不污染主对话表，重启后冷恢复回放）：
- 追加消息流：`runs/swarm_boards/<sanitized_scope_id>.jsonl`
- 状态快照：`runs/swarm_boards/<sanitized_scope_id>.state.json`

### 3.3 MCP 工具面（`crates/orlo-core/src/mcp_stdio.rs` & `supervisor/permissions.rs`）

在现有 `orlo_acp_*` 旁新增 3 个受 `McpRuntimePolicy`、`PrivacyGate` 与 `TRIAGE_ALLOWED_WF_TOOLS` 约束的轻量工具：

| MCP 工具 | 调用者 | 作用 |
| :--- | :--- | :--- |
| `orlo_board_spawn` | 主控 Coordinator | 拉起异构蜂群成员（支持一次批量建组 + 单次聚合人工审批），为写角色自动开隔离 Worktree，并向留言板发布初始 Brief；在 `readonly` / `triage` 环境下强制收敛子成员为 `triage` + `auto_wf_read`。 |
| `orlo_board_post` | 任意成员 / 主控 | 向共享留言板追加脱敏消息，解析正文 `@member_name` / `@all` / `@coordinator`（忽略邮箱地址），经熔断校验后自动唤醒休眠目标（工作中的成员自动 `queue` 排队）。 |
| `orlo_board_read` | 任意成员 / 主控 | 按 `since_seq` 增量拉取留言板消息、预算消耗与成员状态表，返回值统一经 `PrivacyGate::sanitize_json` 脱敏（列为 `SAFE_WF_READ_TOOLS`）。 |

> 既有 `orlo_acp_delegate` / `orlo_acp_fanout` / `orlo_acp_steer` 与星型模式保持 100% 兼容，所有 `L2` 人工门禁不可绕过。

### 3.4 REST & SSE 增量接口（`crates/orlo-server/src/routes/bots.rs` & `lib.rs`）

复用 `/api/swarm/boards/*` 命名空间：

- `GET  /api/swarm/boards?parent_session_id=<sid>` → 列出蜂群留言板摘要列表（冷启动自动从磁盘恢复）。
- `POST /api/swarm/boards/spawn` → 启动异构蜂群并发布初始 Brief。
- `GET  /api/swarm/boards/{scope_id}?since_seq=0&limit=200&reader=<member>` → 返回成员名册、策略预算消耗与增量留言流。
- `POST /api/swarm/boards/{scope_id}/post` → 人工或协调者发帖/插话（`author = "human"` 不受自动唤醒预算与互唤限额阻断，且允许在已关闭留言板上追加人工记录）。
- `POST /api/swarm/boards/{scope_id}/control` → 支持 `pause` / `resume` / `quarantine` / `unquarantine` / `prune` / `close_board` / `reopen_board`。
- SSE 复用主会话流与全局事件流，广播 `swarm_board_message` 与 `swarm_member_state` 两种轻量事件，不新增独立 SSE 长连接。

---

## 4. 安全边界与 6 条防失控硬熔断

1. **权限单调收敛（`narrow_only`）**：父会话为 `triage` 时，蜂群全部成员强制收敛为 `triage` 且权限上限受 `cap_permission_for_supervision_mode` 约束；`verifier` / `reviewer` / `researcher` / `scout` / `auditor` / `planner` 角色默认 `triage` 只读，只能看 diff / 跑只读检查 / 在留言板打回，不能直接改业务代码。
2. **写角色隔离硬规则**：蜂群内只要存在 `>= 2` 个 `dev` 可写成员，强制开启 `auto_worktree_for_writers`，为各写角色创建独立 Git Worktree；最终合入主工作区走人工 Diff 审阅确认，绝不静默覆盖。
3. **防互怼与预算熔断**：
   - 总唤醒上限 `max_wakeups_total`（默认 24，裁剪区间 1..=128）
   - 单成员唤醒上限 `max_wakeups_per_member`（默认 6，裁剪区间 1..=32）
   - 任意两成员无序对互 `@` 乒乓上限 `max_ping_pong_pair`（默认 3，裁剪区间 1..=12，超限停火并自动发 `system` 消息 `@coordinator` 升级人工裁决）
   - 总墙钟超时 `wall_clock_sec`（默认 600s，裁剪区间 30..=3600）
   - `allow_peer_mentions = false` 时阻断非主控/非人工的成员间横向唤醒
   - 人工发帖（`author = "human"`）豁免自动预算与乒乓熔断，随时可纠偏接管。
4. **单次聚合启动审批 + 运行中 L2 冒泡**：开启 `multi_agent_approval_enabled` 时，在 `orlo_board_spawn` 建组时弹一次汇总审批卡（`swarm_board_spawn`）；运行中成员正常 `@mention` 不重复打断，任意成员触发高危工具 / L2 门禁时照常冒泡至主会话审批坞。
5. **跨引擎隐私防泄漏**：跨 ACP 提供商流经留言板的标题、正文、唤醒上下文与读取响应均经 `PrivacyGate::redact_with_limit` / `sanitize_json` 脱敏。
6. **隔离成员立刻止血**：对异常成员执行 `quarantine` / `pause` 后立即调用 `cancel_turn` 中止在途轮次，同时阻断其发言与被 `@mention` 唤醒，并防止异步状态回写覆盖隔离态；执行 `prune` / `close_board` 时立即 `close_session` 释放资源。

---

## 5. 与「多工程统筹（`Program`）」的单向分层衔接

1. **跨工程勘察阶段**：`Program::dispatch_program` 保持只读 `triage` 扇出（`readonly_audit`）与确定性工作流切片（`workflow`），产出 L0 总表与跨工程对账告警。
2. **跨工程方案拍板阶段**：涉及跨工程方案分歧或共享协议变更，强制走有界 `BoardReview` + 人工 `L2` 签批；存在 `PENDING_HUMAN` 联席评审时阻断 `dispatch_program`。
3. **单 `ProjectUnit` 深度施工阶段（`slice.kind == "swarm_board"`）**：
   - 仅当目标 `ProjectUnit` 已通过双重授权进入 `access_mode == "worktree"` 或 `"writable"` 时才允许执行；`readonly` 单元严格拦截并报错 `PERMISSION_DENIED`；
   - `access_mode == "worktree"` 时自动为该子项目创建并锁定独立 Git Worktree（创建失败时以 `WORKTREE_REQUIRED` 显式失败，绝不回落写主分支）；
   - 蜂群收官后自动关闭留言板、刷新该 Unit 的 Git `DiffStats`，并将 `board_scope_id`、成员数、留言数、唤醒数与最终验证结论折算回 `UnitDigest` 与切片 `output_json`，保持 L0 矩阵总表降熵折叠，同时在 L2 钻取层支持按需只读复盘留言板。

---

## 6. UI 增量落点（零导航膨胀，严格遵循 Design System）

1. **编排配置页（`OrchestratorSection.tsx`）**：新增 `swarm_board` 模式选项（使用 `SelectPopover`，零原生 `<select>`），展开精简「蜂群护栏」配置区并在预设卡片展示预算摘要徽章。
2. **日常对话右侧分栏（复用 `BackgroundTaskSplitPane` / `DailyWorkbench` 分栏）**：顶部紧凑分段 Tab（`后台任务 | 留言板 | 成员名册`），留言板内置 `tabular-nums` 遥测条、时间线消息流、`@mention` 高亮、熔断系统提示与底部人工 `@成员` 干预输入；成员名册采用均匀 `1px` 细边卡片（严禁粗彩色 `border-left` 条纹），展示引擎/模型徽章、状态点、Worktree 分支与实时控制按钮。
3. **多工程统筹 L2 钻取层（`ProgramsView.tsx`）**：含 `swarm_board` / `board_scope_id` 的切片可一键展开只读 `<SwarmBoardPane scopeId={...} readOnly />` 复盘施工全过程。
