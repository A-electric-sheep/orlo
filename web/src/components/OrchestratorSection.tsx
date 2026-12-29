import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AutoGrowTextarea } from "./AutoGrowTextarea";
import {
  ArrowRight,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { api } from "../api/client";
import { localizeOrchestratorProfile, useI18n } from "../i18n";
import { useRunStore } from "../stores/runStore";
import { HarnessAvatar } from "./HarnessAvatar";
import { ModalDialog } from "./ModalDialog";
import { SelectPopover, type SelectOption } from "./SelectPopover";
import {
  ORCHESTRATOR_ICON_OPTIONS,
  OrchestratorProfileIcon,
  getOrchestratorModeMeta,
  resolveOrchestratorIconKey,
} from "../utils/orchestratorIcons";
import type {
  OrchestratorCatalog,
  OrchestratorGroupBinding,
  OrchestratorProfile,
  OrchestratorRoleBinding,
  SwarmBoardPolicy,
} from "../types";

const DEFAULT_ROLES = ["planner", "coder", "researcher", "reviewer", "browser"] as const;
const ROLE_ORDER = ["planner", "researcher", "coder", "backend", "frontend", "browser", "reviewer", "verifier"];

const DEFAULT_BOARD_POLICY: SwarmBoardPolicy = {
  max_members: 6,
  max_wakeups_total: 24,
  max_wakeups_per_member: 6,
  max_ping_pong_pair: 3,
  wall_clock_sec: 600,
  auto_worktree_for_writers: true,
  allow_peer_mentions: true,
};

const ROLE_LABELS: Record<string, string> = {
  planner: "规划 / 架构 (planner)",
  coder: "编码 / 实现 (coder)",
  researcher: "检索 / 调研 (researcher)",
  reviewer: "只读审阅 (reviewer)",
  backend: "后端施工 (backend)",
  frontend: "前端施工 (frontend)",
  browser: "极速浏览器代理 (browser · 默认 Flash)",
  verifier: "独立只读验收 (verifier)",
};

const ROLE_META: Record<string, { short: string; tone: string }> = {
  planner: { short: "规划", tone: "role-violet" },
  researcher: { short: "检索", tone: "role-cyan" },
  coder: { short: "编码", tone: "role-amber" },
  backend: { short: "后端", tone: "role-amber" },
  frontend: { short: "前端", tone: "role-cyan" },
  browser: { short: "浏览器", tone: "role-cyan" },
  reviewer: { short: "审阅", tone: "role-emerald" },
  verifier: { short: "验收", tone: "role-emerald" },
};

function getModeMeta(mode: string) {
  return getOrchestratorModeMeta(mode);
}

function getRoleMeta(role: string): { short: string; tone: string } {
  return ROLE_META[role] || { short: role, tone: "role-slate" };
}

function sortRoleEntries(entries: Array<[string, OrchestratorRoleBinding]>): Array<[string, OrchestratorRoleBinding]> {
  return [...entries].sort(([a], [b]) => {
    const ia = ROLE_ORDER.indexOf(a);
    const ib = ROLE_ORDER.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

interface OrchestratorSectionProps {
  searchQuery?: string;
  onClearSearch?: () => void;
  onMatchCountChange?: (count: number) => void;
}

export const OrchestratorSection: React.FC<OrchestratorSectionProps> = ({
  searchQuery = "",
  onClearSearch,
  onMatchCountChange,
}) => {
  const { locale, pick } = useI18n();
  const showToast = useRunStore((s) => s.showToast);
  const overviewProviders = useRunStore((s) => s.overview?.acp_providers || []);
  const defaultOverviewPid = useRunStore((s) => s.overview?.default_provider_id || "");
  const [catalog, setCatalog] = useState<OrchestratorCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [multiAgentApproval, setMultiAgentApproval] = useState<boolean>(true);
  const [togglingApproval, setTogglingApproval] = useState(false);

  // Editor modal state
  const [editing, setEditing] = useState<OrchestratorProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [newRoleId, setNewRoleId] = useState("");
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [probedModelOptions, setProbedModelOptions] = useState<Record<string, any>>({});
  const [probingProviders, setProbingProviders] = useState<Record<string, boolean>>({});
  const autoProbedRef = React.useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getOrchestratorCatalog();
      setCatalog(res);
      if (typeof res.multi_agent_approval_enabled === "boolean") {
        setMultiAgentApproval(res.multi_agent_approval_enabled);
      }
    } catch {
      // Ignore if backend not restarted yet
    } finally {
      setLoading(false);
    }
  }, []);

  const handleToggleMultiAgentApproval = async (nextVal: boolean) => {
    setTogglingApproval(true);
    setMultiAgentApproval(nextVal);
    try {
      await api.updateSettings({ general: { multi_agent_approval_enabled: nextVal } });
      showToast(
        nextVal
          ? "已开启多 Agent 审批开关 (Beta)：委派子任务前需人工确认"
          : "已关闭多 Agent 审批开关 (Beta)：允许主会话自动委派（仍受隐私模式与关键确认保护）",
        "ok"
      );
      await load();
    } catch (err: any) {
      setMultiAgentApproval(!nextVal);
      showToast(err?.message || "更新多 Agent 审批开关失败", "error");
    } finally {
      setTogglingApproval(false);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  const handleSetDefault = async (profileId: string) => {
    try {
      await api.setDefaultOrchestratorProfile(profileId);
      const target = catalog?.profiles?.find((p) => p.id === profileId);
      showToast(`已切换默认编排：${target?.name || profileId}`, "ok");
      await load();
    } catch (err: any) {
      showToast(err?.message || "设置默认预设失败", "error");
    }
  };

  const handleDelete = async (profileId: string) => {
    try {
      await api.deleteOrchestratorProfile(profileId);
      showToast("已删除编排预设", "info");
      await load();
    } catch (err: any) {
      showToast(err?.message || "删除失败", "error");
    }
  };

  const profiles = catalog?.profiles || [];
  const providers = useMemo<OrchestratorCatalog["providers"]>(() => {
    if (Array.isArray(catalog?.providers) && catalog.providers.length > 0) {
      return catalog.providers;
    }
    return overviewProviders.map((p) => ({
      provider_id: p.provider_id,
      label: p.label || p.provider_id,
      available: Boolean(p.available),
      is_default: p.provider_id === defaultOverviewPid,
      default_model: null,
      model_config_option: null,
      modes: ["triage", "dev"],
    }));
  }, [catalog?.providers, overviewProviders, defaultOverviewPid]);

  const preferredProviders = useMemo(() => {
    const readyReal = providers.filter((p) => p.available && p.provider_id !== "mock-acp");
    if (readyReal.length > 0) return readyReal;
    const anyReal = providers.filter((p) => p.provider_id !== "mock-acp");
    return anyReal.length > 0 ? anyReal : providers;
  }, [providers]);

  const modeSelectOptions = useMemo<SelectOption[]>(
    () => [
      {
        value: "single",
        label: "单引擎直连",
        subtitle: "由当前会话 ACP 引擎直接执行",
        icon: <OrchestratorProfileIcon mode="single" size={13} />,
        statusDot: "none",
      },
      {
        value: "lead_worker",
        label: "主从委派",
        subtitle: "主控规划统筹，子任务委派执行",
        icon: <OrchestratorProfileIcon mode="lead_worker" size={13} />,
        statusDot: "none",
      },
      {
        value: "builder_reviewer",
        label: "写审分离",
        subtitle: "编码与只读审阅交由不同引擎",
        icon: <OrchestratorProfileIcon mode="builder_reviewer" size={13} />,
        statusDot: "none",
      },
      {
        value: "role_router",
        label: "多角色路由",
        subtitle: "按角色自动路由给目标 ACP 引擎",
        icon: <OrchestratorProfileIcon mode="role_router" size={13} />,
        statusDot: "none",
      },
      {
        value: "swarm_board",
        label: "异构蜂群协作",
        subtitle: "共享留言板 + @mention 休眠唤醒 + 写角色自动隔离 Worktree",
        icon: <OrchestratorProfileIcon mode="swarm_board" size={13} />,
        statusDot: "none",
      },
    ],
    []
  );

  const supervisionSelectOptions = useMemo<SelectOption[]>(
    () => [
      { value: "triage", label: "只读 (triage)", subtitle: "仅检索分析，不修改工作区文件", statusDot: "none" },
      { value: "dev", label: "可写 (dev)", subtitle: "允许编辑工作区文件与执行命令", statusDot: "none" },
    ],
    []
  );

  const buildProviderOptions = useCallback(
    (currentPid: string): SelectOption[] => {
      const list: SelectOption[] = [];
      if (currentPid && !providers.some((p) => p.provider_id === currentPid)) {
        list.push({
          value: currentPid,
          label: currentPid,
          subtitle: "自定义/未登记引擎",
          statusDot: "none",
        });
      }
      for (const p of providers) {
        list.push({
          value: p.provider_id,
          label: p.label && p.label !== p.provider_id ? p.label : p.provider_id,
          subtitle: p.provider_id,
          badge: p.available === false ? "未就绪" : undefined,
          statusDot: "none",
        });
      }
      return list;
    },
    [providers]
  );

  const openNew = () => {
    const firstPid = preferredProviders[0]?.provider_id || "agy-acp";
    const secondPid = preferredProviders[1]?.provider_id || firstPid;
    setNewRoleId("");
    setNewRoleLabel("");
    setNewGroupName("");
    setEditing({
      id: `custom_${Date.now().toString(36).slice(-4)}`,
      name: "自定义多 ACP 编排",
      mode: "role_router",
      description: "支持任意自定义角色、分组并发队列（最高 128+ 任务）与 Warm 进程复用。",
      max_tasks_per_turn: 32,
      max_concurrency: 4,
      warm_pool: true,
      roles: {
        planner: { label: "规划架构", provider_id: firstPid, model: "", effort: "high", supervision_mode: "triage" },
        coder: { label: "编码实现", provider_id: secondPid, model: "", effort: "high", supervision_mode: "dev" },
        reviewer: { label: "只读审阅", provider_id: firstPid, model: "", effort: "high", supervision_mode: "triage" },
      },
      groups: [],
      system_instruction:
        "可按角色或分组调用 orlo_acp_delegate / orlo_acp_fanout，或在对话中用 @角色 / @组名 / /swarm 显式并发派发。",
    });
  };

  const getProviderModelConfig = useCallback(
    (pid: string): any => {
      if (probedModelOptions[pid]) return probedModelOptions[pid];
      const hit = providers.find((p) => p.provider_id === pid);
      return hit?.model_config_option || null;
    },
    [probedModelOptions, providers]
  );

  const probeProviderModels = useCallback(
    async (pid: string, silent = false) => {
      const clean = (pid || "").trim();
      if (!clean || probingProviders[clean]) return;
      setProbingProviders((prev) => ({ ...prev, [clean]: true }));
      try {
        const res: any = await api.testAcpProvider(clean);
        const opts = Array.isArray(res?.config_options) ? res.config_options : [];
        const modelOpt = opts.find(
          (o: any) =>
            (o?.id === "model" || o?.category === "model") &&
            Array.isArray(o?.options) &&
            o.options.length > 0
        );
        if (modelOpt) {
          setProbedModelOptions((prev) => ({ ...prev, [clean]: modelOpt }));
          if (!silent) showToast(`已更新「${clean}」可用模型列表`, "ok");
        } else if (!silent) {
          showToast(
            res?.ok ? `「${clean}」未返回可选模型列表，请使用默认模型` : res?.error || `探测「${clean}」模型失败`,
            res?.ok ? "info" : "error"
          );
        }
      } catch (err: any) {
        if (!silent) showToast(err?.message || `探测「${clean}」模型失败`, "error");
      } finally {
        setProbingProviders((prev) => ({ ...prev, [clean]: false }));
      }
    },
    [probingProviders, showToast]
  );

  const flattenProviderModels = useCallback(
    (providerId: string) => {
      const opt = getProviderModelConfig(providerId);
      const rawEntries = Array.isArray(opt?.options) ? opt.options : [];
      const flat: Array<{
        value: string;
        label: string;
        group?: string;
        description?: string;
      }> = [];
      for (const entry of rawEntries) {
        if (entry && typeof entry === "object" && Array.isArray(entry.options)) {
          const groupName = String(entry.name || entry.group || "").trim();
          for (const sub of entry.options) {
            const val = String(sub?.value ?? "").trim();
            if (!val) continue;
            if (/(^|[/:])custom_model_/i.test(val)) continue;
            flat.push({
              value: val,
              label: String(sub?.name || sub?.label || val).trim(),
              group: groupName || undefined,
              description: typeof sub?.description === "string" ? sub.description.trim() : undefined,
            });
          }
        } else if (entry && typeof entry === "object") {
          const val = String(entry.value ?? "").trim();
          if (!val) continue;
          if (/(^|[/:])custom_model_/i.test(val)) continue;
          flat.push({
            value: val,
            label: String(entry.name || entry.label || val).trim(),
            description: typeof entry.description === "string" ? entry.description.trim() : undefined,
          });
        }
      }
      const labelCounts = new Map<string, number>();
      for (const it of flat) {
        labelCounts.set(it.label, (labelCounts.get(it.label) || 0) + 1);
      }
      return { flat, labelCounts };
    },
    [getProviderModelConfig]
  );

  const buildModelOptions = useCallback(
    (providerId: string, currentModel: string, roleName?: string): SelectOption[] => {
      const { flat, labelCounts } = flattenProviderModels(providerId);
      const out: SelectOption[] = [
        {
          value: "",
          label: "默认模型",
          subtitle: "留空，使用引擎当前默认模型",
          statusDot: "none",
        },
      ];
      const cleanCur = (currentModel || "").trim();
      if (roleName === "browser" || cleanCur.toLowerCase() === "auto:flash") {
        out.push({
          value: "auto:flash",
          label: "自动匹配极速 Flash 模型",
          subtitle: "由当前引擎自动选择最快的 Flash 模型与最低思考深度",
          statusDot: "none",
        });
      }
      for (const it of flat) {
        const isDup = (labelCounts.get(it.label) || 0) > 1;
        const sourceTag = it.group || (it.value !== it.label ? it.value : "");
        out.push({
          value: it.value,
          label: it.label,
          shortLabel: isDup && sourceTag ? `${it.label} (${sourceTag})` : it.label,
          subtitle:
            it.description ||
            (it.value !== it.label ? it.value : isDup && it.group ? it.group : undefined),
          badge: isDup && it.group ? it.group : undefined,
          group: it.group,
          statusDot: "none",
        });
      }
      if (
        cleanCur &&
        cleanCur.toLowerCase() !== "auto:flash" &&
        !flat.some((it) => it.value === cleanCur)
      ) {
        out.push({
          value: cleanCur,
          label: cleanCur,
          subtitle: "已保存配置（点击右侧刷新可探测最新模型）",
          statusDot: "none",
        });
      }
      return out;
    },
    [flattenProviderModels]
  );

  const resolveDisplayModel = useCallback(
    (providerId: string, rawModel?: string): string => {
      const clean = (rawModel || "").trim();
      if (!clean) return "";
      if (clean.toLowerCase() === "auto:flash") return "自动 Flash";
      const { flat, labelCounts } = flattenProviderModels(providerId);
      const hit = flat.find((it) => it.value === clean);
      if (!hit) return clean;
      const isDup = (labelCounts.get(hit.label) || 0) > 1;
      return isDup && hit.group ? `${hit.label} (${hit.group})` : hit.label;
    },
    [flattenProviderModels]
  );

  // Silently probe uncached available providers once when the editor opens
  useEffect(() => {
    if (!editing) return;
    const rolePids = Object.values(editing.roles || {}).map((r) => r.provider_id);
    const uniquePids = Array.from(new Set(rolePids.filter(Boolean)));
    for (const pid of uniquePids) {
      if (autoProbedRef.current.has(pid)) continue;
      if (getProviderModelConfig(pid)) continue;
      const info = providers.find((p) => p.provider_id === pid);
      if (info && info.available === false) continue;
      autoProbedRef.current.add(pid);
      void probeProviderModels(pid, true);
    }
  }, [editing, providers, getProviderModelConfig, probeProviderModels]);

  const updateRoleField = (roleName: string, field: keyof OrchestratorRoleBinding, val: any) => {
    if (!editing) return;
    const prev = editing.roles?.[roleName] || {
      provider_id: preferredProviders[0]?.provider_id || "agy-acp",
      model: "",
      effort: "default",
      supervision_mode: "triage",
    };
    let nextRole: OrchestratorRoleBinding = { ...prev, [field]: val };
    if (field === "provider_id" && val !== prev.provider_id) {
      const { flat } = flattenProviderModels(String(val));
      const keepAutoFlash = (prev.model || "").trim().toLowerCase() === "auto:flash";
      if (!keepAutoFlash && prev.model && flat.length > 0 && !flat.some((it) => it.value === prev.model)) {
        nextRole = { ...nextRole, model: "" };
      } else if (!keepAutoFlash && prev.model && flat.length === 0) {
        nextRole = { ...nextRole, model: "" };
      }
      const nextPid = String(val);
      if (!autoProbedRef.current.has(nextPid) && !getProviderModelConfig(nextPid)) {
        const info = providers.find((p) => p.provider_id === nextPid);
        if (!info || info.available !== false) {
          autoProbedRef.current.add(nextPid);
          void probeProviderModels(nextPid, true);
        }
      }
    }
    setEditing({
      ...editing,
      roles: {
        ...editing.roles,
        [roleName]: nextRole,
      },
    });
  };

  const addCustomRole = () => {
    if (!editing) return;
    const raw = newRoleId.trim().replace(/\s+/g, "_");
    if (!raw) {
      showToast("请输入自定义角色 ID（如 security / tester / worker_a）", "error");
      return;
    }
    if (editing.roles?.[raw]) {
      showToast(`角色「${raw}」已存在`, "info");
      return;
    }
    setEditing({
      ...editing,
      roles: {
        ...(editing.roles || {}),
        [raw]: {
          label: newRoleLabel.trim() || raw,
          provider_id: preferredProviders[0]?.provider_id || "agy-acp",
          model: "",
          effort: "default",
          supervision_mode: "triage",
          warm_pool: true,
        },
      },
    });
    setNewRoleId("");
    setNewRoleLabel("");
  };

  const removeCustomRole = (roleName: string) => {
    if (!editing) return;
    const next = { ...(editing.roles || {}) };
    delete next[roleName];
    setEditing({ ...editing, roles: next });
  };

  const addGroup = () => {
    if (!editing) return;
    const existing = editing.groups || [];
    const idx = existing.length + 1;
    const gname = newGroupName.trim() || `并行组 ${idx}`;
    const gid = `grp_${idx}_${Date.now().toString(36).slice(-3)}`;
    const nextGroup: OrchestratorGroupBinding = {
      id: gid,
      name: gname,
      provider_id: preferredProviders[0]?.provider_id || "agy-acp",
      model: "",
      supervision_mode: "triage",
      max_instances: 32,
      max_concurrency: 4,
      warm_pool: true,
    };
    setEditing({ ...editing, groups: [...existing, nextGroup] });
    setNewGroupName("");
  };

  const updateGroupField = (gid: string, field: keyof OrchestratorGroupBinding, val: any) => {
    if (!editing) return;
    const next = (editing.groups || []).map((g) => (g.id === gid ? { ...g, [field]: val } : g));
    setEditing({ ...editing, groups: next });
  };

  const removeGroup = (gid: string) => {
    if (!editing) return;
    setEditing({ ...editing, groups: (editing.groups || []).filter((g) => g.id !== gid) });
  };

  const updateBoardPolicyField = <K extends keyof SwarmBoardPolicy>(
    field: K,
    val: SwarmBoardPolicy[K]
  ) => {
    if (!editing) return;
    const prev: SwarmBoardPolicy = {
      ...DEFAULT_BOARD_POLICY,
      ...(editing.board_policy || {}),
    };
    setEditing({
      ...editing,
      board_policy: {
        ...prev,
        [field]: val,
      },
    });
  };

  const toggleRoleEnabled = (roleName: string) => {
    if (!editing) return;
    const next = { ...(editing.roles || {}) };
    if (next[roleName]) {
      delete next[roleName];
    } else {
      next[roleName] =
        roleName === "browser"
          ? {
              label: "浏览器",
              provider_id: preferredProviders[0]?.provider_id || "agy-acp",
              model: "auto:flash",
              effort: "low",
              supervision_mode: "dev",
              warm_pool: true,
            }
          : {
              provider_id: preferredProviders[0]?.provider_id || "agy-acp",
              model: "",
              effort: "default",
              supervision_mode: roleName === "coder" ? "dev" : "triage",
            };
    }
    setEditing({ ...editing, roles: next });
  };

  const handleSave = async () => {
    if (!editing || !editing.id.trim()) return;
    setSaving(true);
    try {
      await api.upsertOrchestratorProfile(editing.id.trim(), editing);
      showToast(`已保存编排预设「${editing.name}」`, "ok");
      setEditing(null);
      await load();
    } catch (err: any) {
      showToast(err?.message || "保存预设失败", "error");
    } finally {
      setSaving(false);
    }
  };

  const getProviderLabel = useCallback(
    (providerId: string) => {
      const hit = providers.find((p) => p.provider_id === providerId);
      return hit?.label || providerId;
    },
    [providers]
  );

  const defaultProfile = profiles.find((p) => p.id === catalog?.default_profile);
  const queryLower = searchQuery.trim().toLowerCase();

  const filteredProfiles = useMemo(() => {
    if (!queryLower) return profiles;
    return profiles.filter((prof) => {
      const modeLabel = getModeMeta(prof.mode).label;
      const roleHay = Object.entries(prof.roles || {})
        .map(([rn, rc]) => `${rn} ${getRoleMeta(rn).short} ${rc.provider_id} ${rc.model || ""}`)
        .join(" ");
      const loc = localizeOrchestratorProfile(prof, locale);
      const hay = `${prof.name} ${loc.name} ${prof.id} ${prof.mode} ${modeLabel} ${prof.description || ""} ${loc.description} ${roleHay}`.toLowerCase();
      return hay.includes(queryLower);
    });
  }, [profiles, queryLower]);

  useEffect(() => {
    onMatchCountChange?.(filteredProfiles.length);
  }, [filteredProfiles.length, onMatchCountChange]);

  return (
    <section className="ade-dir-section">
      <div
        className="ade-dir-section-head"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}
      >
        <div>
          <h3>多 ACP 模型编排器</h3>
          <p>
            按角色在多个本机 ACP 引擎间协同规划、编码与只读审阅（共 {profiles.length} 套预设
            {defaultProfile ? ` · 默认：${defaultProfile.name}` : ""}）。
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <label
            className="ade-switch"
            style={{
              padding: "4px 11px 4px 6px",
              borderRadius: 999,
              border: "1px solid var(--border)",
              background: "var(--surface-card, var(--bg-card))",
              gap: 7,
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
            title="开启后（默认），主会话发起多子任务委派前会先征求确认；不影响隐私模式与关键节点确认"
          >
            <input
              type="checkbox"
              checked={multiAgentApproval}
              disabled={togglingApproval}
              data-testid="orch-multi-agent-approval-toggle"
              onChange={(e) => void handleToggleMultiAgentApproval(e.target.checked)}
            />
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text)" }}>多 Agent 审批</span>
            <span className="ade-beta-badge">Beta</span>
          </label>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            style={{ whiteSpace: "nowrap" }}
            onClick={openNew}
          >
            <Plus size={13} />
            <span>新建编排预设</span>
          </button>
        </div>
      </div>

      {loading && profiles.length === 0 ? (
        <div className="ade-dir-empty">正在加载编排预设...</div>
      ) : filteredProfiles.length === 0 ? (
        <div className="ade-dir-empty" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <span>{queryLower ? "没有匹配的编排预设" : "暂无编排预设"}</span>
          {queryLower && onClearSearch && (
            <button type="button" className="btn btn-xs btn-secondary" onClick={onClearSearch}>
              清空搜索
            </button>
          )}
        </div>
      ) : (
        <div className="orch-grid">
          {filteredProfiles.map((prof) => {
            const isDefault = catalog?.default_profile === prof.id;
            const roleEntries = sortRoleEntries(Object.entries(prof.roles || {}));
            const modeMeta = getModeMeta(prof.mode);

            return (
              <div
                key={prof.id}
                role="button"
                tabIndex={0}
                aria-pressed={isDefault}
                data-testid={`orch-card-${prof.id}`}
                title={isDefault ? "当前默认编排预设" : "点击切换为默认编排预设"}
                className={`orch-card ${isDefault ? "is-default" : ""}`}
                onClick={() => {
                  if (!isDefault) void handleSetDefault(prof.id);
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !isDefault) {
                    e.preventDefault();
                    void handleSetDefault(prof.id);
                  }
                }}
              >
                <div className="orch-card-head">
                  <div className="orch-card-identity">
                    <span className={`orch-mode-icon ${modeMeta.tone}`} aria-hidden="true">
                      <OrchestratorProfileIcon icon={prof.icon} mode={prof.mode} size={16} />
                    </span>
                    <div className="orch-card-title-block">
                      <div className="orch-card-name">{localizeOrchestratorProfile(prof, locale).name}</div>
                      <div className="orch-card-sub">
                        <span className="orch-mode-tag" title={prof.mode}>
                          {modeMeta.label}
                        </span>
                        <span className="orch-sub-dot" aria-hidden="true">·</span>
                        <span>
                          {roleEntries.length > 0
                            ? pick(`${roleEntries.length} 个角色`, `${roleEntries.length} roles`)
                            : pick("单引擎直连", "Single engine")}
                          {(prof.groups?.length || 0) > 0
                            ? pick(` · ${prof.groups!.length} 分组`, ` · ${prof.groups!.length} groups`)
                            : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="orch-card-status" onClick={(e) => e.stopPropagation()}>
                    {isDefault ? (
                      <span className="orch-active-pill">
                        <span className="orch-active-dot" aria-hidden="true" />
                        <span>{pick("默认生效", "Default")}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="orch-default-btn"
                        title={pick("设为新建会话默认编排模式", "Set as default profile for new chats")}
                        onClick={() => void handleSetDefault(prof.id)}
                      >
                        <Check size={12} />
                        <span>{pick("设为默认", "Set default")}</span>
                      </button>
                    )}
                  </div>
                </div>

                {localizeOrchestratorProfile(prof, locale).description && (
                  <p className="orch-card-desc">
                    {localizeOrchestratorProfile(prof, locale).description}
                  </p>
                )}

                <div className="orch-topology">
                  {roleEntries.length > 0 ? (
                    <div className="orch-route-list">
                      {roleEntries.map(([rname, rcfg]) => {
                        const rmeta = getRoleMeta(rname);
                        const isWritable = rcfg.supervision_mode === "dev";
                        const pLabel = getProviderLabel(rcfg.provider_id);
                        return (
                          <div
                            key={rname}
                            className="orch-route-row"
                            title={`${rname} → ${pLabel} (${rcfg.provider_id})${rcfg.model ? ` / ${rcfg.model}` : ""} · ${
                              isWritable ? pick("可写", "Writable") : pick("只读", "Read-only")
                            }`}
                          >
                            <span className={`orch-route-role ${rmeta.tone}`}>{rmeta.short}</span>
                            <ArrowRight size={11} className="orch-route-arrow" aria-hidden="true" />
                            <div className="orch-route-target">
                              <HarnessAvatar providerId={rcfg.provider_id} size={14} className="orch-route-avatar" />
                              <span className="orch-route-provider">{rcfg.provider_id}</span>
                              {rcfg.model && (
                                <span className="orch-route-model mono" title={rcfg.model}>
                                  {resolveDisplayModel(rcfg.provider_id, rcfg.model)}
                                </span>
                              )}
                            </div>
                            <span className={`orch-perm-chip ${isWritable ? "writable" : "readonly"}`}>
                              {isWritable ? "可写" : "只读"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="orch-direct-bar">
                      <Zap size={13} className="orch-direct-icon" aria-hidden="true" />
                      <span className="orch-direct-text">由当前会话所选 ACP 引擎直连执行</span>
                      <span className="orch-direct-badge">零委派开销</span>
                    </div>
                  )}
                </div>

                <div className="orch-card-foot">
                  <div className="orch-card-foot-meta">
                    <span className="orch-card-id mono">{prof.id}</span>
                    {prof.mode === "swarm_board" ? (
                      <span
                        className="orch-auto-tag mono"
                        data-testid={`orch-board-policy-chip-${prof.id}`}
                        title="异构蜂群硬护栏：成员上限 · 总唤醒上限 · 乒乓互@上限"
                      >
                        成员 ≤{prof.board_policy?.max_members ?? DEFAULT_BOARD_POLICY.max_members} · 唤醒 ≤
                        {prof.board_policy?.max_wakeups_total ?? DEFAULT_BOARD_POLICY.max_wakeups_total} · 乒乓 ≤
                        {prof.board_policy?.max_ping_pong_pair ?? DEFAULT_BOARD_POLICY.max_ping_pong_pair}
                      </span>
                    ) : prof.mode !== "single" ? (
                      <span className="orch-auto-tag">
                        队列 {prof.max_tasks_per_turn || 32} · 并发 {prof.max_concurrency || 4}
                        {prof.warm_pool !== false ? " · Warm" : ""}
                      </span>
                    ) : null}
                    {prof.auto_review_on_diff && (
                      <span className="orch-auto-tag">Diff 自动审阅</span>
                    )}
                  </div>
                  <div className="orch-card-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="orch-foot-btn"
                      data-testid={`orch-edit-btn-${prof.id}`}
                      title="编辑角色路由表"
                      onClick={() => setEditing(JSON.parse(JSON.stringify(prof)))}
                    >
                      <Pencil size={12} />
                      <span>编辑</span>
                    </button>
                    {prof.id !== "single" && (
                      <button
                        type="button"
                        className="orch-foot-btn orch-del-btn"
                        title="删除预设"
                        onClick={() => void handleDelete(prof.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Role Routing Editor Modal (Native Top-Layer <dialog>) */}
      <ModalDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        ariaLabel={editing ? `配置编排预设 · ${editing.name}` : "配置编排预设"}
        testId="orch-editor-modal"
      >
        {editing && (
          <div className="modal-card orch-editor-modal">
            <div className="modal-header">
              <h3 className="orch-editor-head-title" style={{ margin: 0, textWrap: "balance" }}>
                <OrchestratorProfileIcon
                  icon={editing.icon}
                  mode={editing.mode}
                  size={15}
                  className="orch-editor-head-ico"
                />
                <span>配置编排预设 · {editing.name}</span>
              </h3>
              <button type="button" className="ade-icon-btn" aria-label="关闭" onClick={() => setEditing(null)}>
                <X size={15} />
              </button>
            </div>

            <div className="modal-body orch-editor-body">
              <div className="orch-editor-grid">
                <div>
                  <label className="field-label">预设名称</label>
                  <input
                    className="input orch-editor-input"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">编排模式</label>
                  <SelectPopover
                    size="md"
                    testId="orch-mode-select"
                    value={editing.mode}
                    options={modeSelectOptions}
                    leadingIcon={<OrchestratorProfileIcon mode={editing.mode} size={13} />}
                    minMenuWidth={240}
                    maxMenuWidth={360}
                    ariaLabel="编排模式"
                    onChange={(val) =>
                      setEditing({
                        ...editing,
                        mode: val,
                        ...(val === "swarm_board" && !editing.board_policy
                          ? { board_policy: { ...DEFAULT_BOARD_POLICY } }
                          : {}),
                      })
                    }
                  />
                </div>
              </div>

              {/* Configurable Mode / Profile Icon Picker */}
              <div className="ade-orch-icon-picker-wrap">
                <div className="ade-orch-icon-picker-head">
                  <label className="field-label" style={{ margin: 0 }}>
                    模式图标（可为每套编排预设自定义独立图标）
                  </label>
                  {editing.icon && (
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      onClick={() => setEditing({ ...editing, icon: undefined })}
                    >
                      恢复模式默认
                    </button>
                  )}
                </div>
                <div
                  className="ade-orch-icon-picker"
                  role="radiogroup"
                  aria-label="选择编排预设图标"
                  data-testid="orch-icon-picker"
                >
                  {ORCHESTRATOR_ICON_OPTIONS.map((opt) => {
                    const activeKey = resolveOrchestratorIconKey(editing.icon, editing.mode);
                    const isSelected = activeKey === opt.id;
                    const IconC = opt.Icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        data-testid={`orch-icon-opt-${opt.id}`}
                        className={`ade-orch-icon-opt ${isSelected ? "active" : ""}`}
                        title={`${opt.label} (${opt.id})`}
                        onClick={() => setEditing({ ...editing, icon: opt.id })}
                      >
                        <IconC size={14} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="field-label">说明</label>
                <input
                  className="input orch-editor-input"
                  value={editing.description || ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>

              {editing.mode === "swarm_board" && (() => {
                const bp: SwarmBoardPolicy = {
                  ...DEFAULT_BOARD_POLICY,
                  ...(editing.board_policy || {}),
                };
                return (
                  <div className="ade-orch-board-policy" data-testid="orch-board-policy-editor">
                    <div className="ade-orch-board-policy-head">
                      <span className="ade-orch-board-policy-title">
                        <ShieldAlert size={13.5} style={{ color: "var(--accent)" }} aria-hidden="true" />
                        <span>异构蜂群护栏（SwarmBoard 硬熔断策略）</span>
                      </span>
                      <span className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
                        防互怼 · 预算封顶 · 写隔离
                      </span>
                    </div>

                    <div className="ade-orch-board-policy-grid">
                      <label className="ade-orch-scale-field">
                        <span>最大成员数 (1–16)</span>
                        <input
                          type="number"
                          min={1}
                          max={16}
                          className="input mono"
                          data-testid="orch-bp-max-members"
                          value={bp.max_members}
                          onChange={(e) =>
                            updateBoardPolicyField(
                              "max_members",
                              Math.max(1, Math.min(16, Number(e.target.value) || DEFAULT_BOARD_POLICY.max_members))
                            )
                          }
                        />
                      </label>
                      <label className="ade-orch-scale-field">
                        <span>总唤醒上限 (1–128)</span>
                        <input
                          type="number"
                          min={1}
                          max={128}
                          className="input mono"
                          data-testid="orch-bp-max-wakeups-total"
                          value={bp.max_wakeups_total}
                          onChange={(e) =>
                            updateBoardPolicyField(
                              "max_wakeups_total",
                              Math.max(
                                1,
                                Math.min(128, Number(e.target.value) || DEFAULT_BOARD_POLICY.max_wakeups_total)
                              )
                            )
                          }
                        />
                      </label>
                      <label className="ade-orch-scale-field">
                        <span>单人唤醒上限 (1–32)</span>
                        <input
                          type="number"
                          min={1}
                          max={32}
                          className="input mono"
                          data-testid="orch-bp-max-wakeups-member"
                          value={bp.max_wakeups_per_member}
                          onChange={(e) =>
                            updateBoardPolicyField(
                              "max_wakeups_per_member",
                              Math.max(
                                1,
                                Math.min(32, Number(e.target.value) || DEFAULT_BOARD_POLICY.max_wakeups_per_member)
                              )
                            )
                          }
                        />
                      </label>
                      <label className="ade-orch-scale-field">
                        <span>乒乓互@上限 (1–12)</span>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          className="input mono"
                          data-testid="orch-bp-max-ping-pong"
                          value={bp.max_ping_pong_pair}
                          onChange={(e) =>
                            updateBoardPolicyField(
                              "max_ping_pong_pair",
                              Math.max(
                                1,
                                Math.min(12, Number(e.target.value) || DEFAULT_BOARD_POLICY.max_ping_pong_pair)
                              )
                            )
                          }
                        />
                      </label>
                      <label className="ade-orch-scale-field">
                        <span>墙钟超时 (30–3600s)</span>
                        <input
                          type="number"
                          min={30}
                          max={3600}
                          className="input mono"
                          data-testid="orch-bp-wall-clock"
                          value={bp.wall_clock_sec}
                          onChange={(e) =>
                            updateBoardPolicyField(
                              "wall_clock_sec",
                              Math.max(
                                30,
                                Math.min(3600, Number(e.target.value) || DEFAULT_BOARD_POLICY.wall_clock_sec)
                              )
                            )
                          }
                        />
                      </label>
                    </div>

                    <div className="ade-orch-board-policy-toggles">
                      <label className="ade-orch-board-toggle">
                        <input
                          type="checkbox"
                          data-testid="orch-bp-auto-worktree"
                          checked={bp.auto_worktree_for_writers !== false}
                          onChange={(e) =>
                            updateBoardPolicyField("auto_worktree_for_writers", e.target.checked)
                          }
                        />
                        <span>多写角色自动隔离 Git Worktree</span>
                      </label>
                      <label className="ade-orch-board-toggle">
                        <input
                          type="checkbox"
                          data-testid="orch-bp-allow-peer-mentions"
                          checked={bp.allow_peer_mentions !== false}
                          onChange={(e) =>
                            updateBoardPolicyField("allow_peer_mentions", e.target.checked)
                          }
                        />
                        <span>允许成员横向 @mention 互相唤醒</span>
                      </label>
                    </div>
                  </div>
                );
              })()}

                {editing.mode === "single" && (() => {
                  const cfg = editing.roles?.browser;
                  const rmeta = getRoleMeta("browser");
                  return (
                    <div className="orch-editor-list" data-testid="orch-single-browser-role">
                      <div className={`orch-editor-row ${cfg ? "is-enabled" : ""}`}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <label className="orch-editor-role-check">
                            <input
                              type="checkbox"
                              className="orch-role-checkbox"
                              checked={Boolean(cfg)}
                              onChange={() => toggleRoleEnabled("browser")}
                            />
                            <span className={`orch-route-role ${rmeta.tone}`}>
                              {cfg?.label || rmeta.short}
                            </span>
                            <span className="orch-editor-role-label">
                              {ROLE_LABELS.browser}
                            </span>
                            {cfg && (
                              <span className="orch-editor-role-avatar">
                                <HarnessAvatar providerId={cfg.provider_id} size={14} />
                              </span>
                            )}
                          </label>
                        </div>
                        {cfg && (
                          <div className="orch-editor-fields">
                            <SelectPopover
                              size="md"
                              value={cfg.provider_id}
                              options={buildProviderOptions(cfg.provider_id)}
                              minMenuWidth={220}
                              maxMenuWidth={320}
                              leadingIcon={<HarnessAvatar providerId={cfg.provider_id} size={13} />}
                              ariaLabel="browser 目标 ACP 引擎"
                              onChange={(val) => updateRoleField("browser", "provider_id", val)}
                            />
                            <div className="orch-model-picker-wrap">
                              <SelectPopover
                                size="md"
                                testId="orch-role-model-browser"
                                value={cfg.model || ""}
                                options={buildModelOptions(cfg.provider_id, cfg.model || "", "browser")}
                                minMenuWidth={240}
                                maxMenuWidth={360}
                                placeholder="默认模型"
                                ariaLabel="browser 目标模型"
                                onChange={(val) => updateRoleField("browser", "model", val)}
                              />
                              <button
                                type="button"
                                className="btn btn-xs btn-ghost orch-model-refresh-btn"
                                data-testid="orch-role-model-refresh-browser"
                                title="探测该引擎最新可用模型列表"
                                aria-label={`刷新 ${cfg.provider_id} 模型列表`}
                                disabled={Boolean(probingProviders[cfg.provider_id])}
                                onClick={() => void probeProviderModels(cfg.provider_id, false)}
                              >
                                <RefreshCw
                                  size={12.5}
                                  className={probingProviders[cfg.provider_id] ? "spin" : ""}
                                />
                              </button>
                            </div>
                            <SelectPopover
                              size="md"
                              value={cfg.supervision_mode || "dev"}
                              options={supervisionSelectOptions}
                              minMenuWidth={180}
                              maxMenuWidth={240}
                              ariaLabel="browser 权限模式"
                              onChange={(val) => updateRoleField("browser", "supervision_mode", val)}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {editing.mode !== "single" && (
                  <>
                    {/* Global Queue Cap / Concurrency Window / Warm Pool */}
                    <div className="ade-orch-scale-bar" data-testid="orch-scale-bar">
                      <label className="ade-orch-scale-field">
                        <span>单轮任务上限（支持 1–256）</span>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input
                            type="number"
                            min={1}
                            max={256}
                            className="input mono"
                            style={{ width: 82 }}
                            data-testid="orch-max-tasks-input"
                            value={editing.max_tasks_per_turn ?? 32}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                max_tasks_per_turn: Math.max(1, Math.min(256, Number(e.target.value) || 32)),
                              })
                            }
                          />
                          {[16, 64, 128].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className={`btn btn-xs ${(editing.max_tasks_per_turn ?? 32) === preset ? "btn-primary" : "btn-secondary"}`}
                              onClick={() => setEditing({ ...editing, max_tasks_per_turn: preset })}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </label>
                      <label className="ade-orch-scale-field">
                        <span>全局并发窗口（1–32）</span>
                        <input
                          type="number"
                          min={1}
                          max={32}
                          className="input mono"
                          style={{ width: 76 }}
                          data-testid="orch-max-conc-input"
                          value={editing.max_concurrency ?? 4}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              max_concurrency: Math.max(1, Math.min(32, Number(e.target.value) || 4)),
                            })
                          }
                        />
                      </label>
                      <label
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 7,
                          fontSize: 12,
                          cursor: "pointer",
                          alignSelf: "flex-end",
                          paddingBottom: 6,
                        }}
                        title="开启后同配置子 Agent 在批处理/Swarm 队列间复用常驻 ACP 进程，减少冷启动开销"
                      >
                        <input
                          type="checkbox"
                          data-testid="orch-warm-pool-checkbox"
                          checked={editing.warm_pool !== false}
                          onChange={(e) => setEditing({ ...editing, warm_pool: e.target.checked })}
                        />
                        <span>Warm 进程池复用</span>
                      </label>
                    </div>

                    {/* Roles (Built-in + Unlimited Custom Roles) */}
                    <div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                        <label className="field-label" style={{ margin: 0 }}>
                          角色路由表（可自由增删自定义角色，对话中用 <code className="mono">@角色ID</code> 必触发）
                        </label>
                      </div>
                      <div className="orch-editor-list">
                        {Array.from(
                          new Set([
                            ...DEFAULT_ROLES,
                            ...Object.keys(editing.roles || {}),
                          ])
                        ).map((rname) => {
                          const cfg = editing.roles?.[rname];
                          const isBuiltInRole = (DEFAULT_ROLES as readonly string[]).includes(rname);
                          const rmeta = getRoleMeta(rname);
                          return (
                            <div key={rname} className={`orch-editor-row ${cfg ? "is-enabled" : ""}`}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                <label className="orch-editor-role-check">
                                  <input
                                    type="checkbox"
                                    className="orch-role-checkbox"
                                    checked={Boolean(cfg)}
                                    onChange={() => toggleRoleEnabled(rname)}
                                  />
                                  <span className={`orch-route-role ${rmeta.tone}`}>
                                    {cfg?.label || rmeta.short}
                                  </span>
                                  <span className="orch-editor-role-label">
                                    {ROLE_LABELS[rname] || `${cfg?.label || rname} (${rname})`}
                                  </span>
                                  {cfg && (
                                    <span className="orch-editor-role-avatar">
                                      <HarnessAvatar providerId={cfg.provider_id} size={14} />
                                    </span>
                                  )}
                                </label>
                                {!isBuiltInRole && (
                                  <button
                                    type="button"
                                    className="ade-dir-icon-btn danger"
                                    title={`删除自定义角色 ${rname}`}
                                    onClick={() => removeCustomRole(rname)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                              {cfg && (
                                <div className="orch-editor-fields">
                                  <SelectPopover
                                    size="md"
                                    value={cfg.provider_id}
                                    options={buildProviderOptions(cfg.provider_id)}
                                    minMenuWidth={220}
                                    maxMenuWidth={320}
                                    leadingIcon={<HarnessAvatar providerId={cfg.provider_id} size={13} />}
                                    ariaLabel={`${rname} 目标 ACP 引擎`}
                                    onChange={(val) => updateRoleField(rname, "provider_id", val)}
                                  />
                                  <div className="orch-model-picker-wrap">
                                    <SelectPopover
                                      size="md"
                                      testId={`orch-role-model-${rname}`}
                                      value={cfg.model || ""}
                                      options={buildModelOptions(cfg.provider_id, cfg.model || "", rname)}
                                      minMenuWidth={240}
                                      maxMenuWidth={360}
                                      placeholder="默认模型"
                                      ariaLabel={`${rname} 目标模型`}
                                      onChange={(val) => updateRoleField(rname, "model", val)}
                                    />
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-ghost orch-model-refresh-btn"
                                      data-testid={`orch-role-model-refresh-${rname}`}
                                      title="探测该引擎最新可用模型列表"
                                      aria-label={`刷新 ${cfg.provider_id} 模型列表`}
                                      disabled={Boolean(probingProviders[cfg.provider_id])}
                                      onClick={() => void probeProviderModels(cfg.provider_id, false)}
                                    >
                                      <RefreshCw
                                        size={12.5}
                                        className={probingProviders[cfg.provider_id] ? "spin" : ""}
                                      />
                                    </button>
                                  </div>
                                  <SelectPopover
                                    size="md"
                                    value={cfg.supervision_mode || "triage"}
                                    options={supervisionSelectOptions}
                                    minMenuWidth={180}
                                    maxMenuWidth={240}
                                    ariaLabel={`${rname} 权限模式`}
                                    onChange={(val) => updateRoleField(rname, "supervision_mode", val)}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Add Custom Role Inline Bar */}
                      <div className="ade-orch-add-bar">
                        <input
                          className="input mono"
                          style={{ flex: "1 1 130px" }}
                          data-testid="orch-new-role-id"
                          placeholder="自定义角色 ID（如 security / qa_bot）"
                          value={newRoleId}
                          onChange={(e) => setNewRoleId(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addCustomRole();
                            }
                          }}
                        />
                        <input
                          className="input"
                          style={{ flex: "1 1 120px" }}
                          placeholder="中文简称（可选）"
                          value={newRoleLabel}
                          onChange={(e) => setNewRoleLabel(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          style={{ whiteSpace: "nowrap", flexShrink: 0 }}
                          data-testid="orch-add-role-btn"
                          onClick={addCustomRole}
                        >
                          <Plus size={12} />
                          <span>添加角色</span>
                        </button>
                      </div>
                    </div>

                    {/* Worker Groups (Swarm Pools with Per-Group Concurrency & Warm Pool) */}
                    <div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                        <label className="field-label" style={{ margin: 0 }}>
                          协作分组（Swarm 分组池 · 可设每组 128 级队列上限与组内并发窗口）
                        </label>
                      </div>
                      {(editing.groups || []).length > 0 && (
                        <div className="orch-editor-list" style={{ marginBottom: 8 }}>
                          {(editing.groups || []).map((grp) => (
                            <div key={grp.id} className="orch-editor-row is-enabled" data-testid={`orch-group-${grp.id}`}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                                  <input
                                    className="input"
                                    style={{ width: 130, height: 28, fontSize: 12 }}
                                    value={grp.name}
                                    placeholder="分组名"
                                    onChange={(e) => updateGroupField(grp.id, "name", e.target.value)}
                                  />
                                  <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                                    @{grp.id}
                                  </span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                                  <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, cursor: "pointer" }}>
                                    <input
                                      type="checkbox"
                                      checked={grp.warm_pool !== false}
                                      onChange={(e) => updateGroupField(grp.id, "warm_pool", e.target.checked)}
                                    />
                                    <span>Warm</span>
                                  </label>
                                  <button
                                    type="button"
                                    className="ade-dir-icon-btn danger"
                                    title="删除分组"
                                    onClick={() => removeGroup(grp.id)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                              <div className="orch-editor-fields" style={{ gridTemplateColumns: "1.2fr 1fr 0.7fr 0.7fr" }}>
                                <SelectPopover
                                  size="sm"
                                  value={grp.provider_id}
                                  options={buildProviderOptions(grp.provider_id)}
                                  minMenuWidth={200}
                                  maxMenuWidth={300}
                                  leadingIcon={<HarnessAvatar providerId={grp.provider_id} size={13} />}
                                  ariaLabel={`${grp.name} 引擎`}
                                  onChange={(val) => updateGroupField(grp.id, "provider_id", val)}
                                />
                                <SelectPopover
                                  size="sm"
                                  value={grp.supervision_mode || "triage"}
                                  options={supervisionSelectOptions}
                                  minMenuWidth={160}
                                  maxMenuWidth={220}
                                  ariaLabel={`${grp.name} 权限`}
                                  onChange={(val) => updateGroupField(grp.id, "supervision_mode", val)}
                                />
                                <input
                                  type="number"
                                  min={1}
                                  max={256}
                                  className="input mono"
                                  title="组内最大任务数（最高 256）"
                                  placeholder="上限"
                                  value={grp.max_instances ?? 32}
                                  onChange={(e) =>
                                    updateGroupField(
                                      grp.id,
                                      "max_instances",
                                      Math.max(1, Math.min(256, Number(e.target.value) || 32))
                                    )
                                  }
                                />
                                <input
                                  type="number"
                                  min={1}
                                  max={32}
                                  className="input mono"
                                  title="组内并发窗口（1-32）"
                                  placeholder="并发"
                                  value={grp.max_concurrency ?? 4}
                                  onChange={(e) =>
                                    updateGroupField(
                                      grp.id,
                                      "max_concurrency",
                                      Math.max(1, Math.min(32, Number(e.target.value) || 4))
                                    )
                                  }
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="ade-orch-add-bar">
                        <input
                          className="input"
                          style={{ flex: 1 }}
                          data-testid="orch-new-group-name"
                          placeholder="新建协作分组名称（如 并发检索组 / 安全审查组）"
                          value={newGroupName}
                          onChange={(e) => setNewGroupName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addGroup();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          style={{ whiteSpace: "nowrap", flexShrink: 0 }}
                          data-testid="orch-add-group-btn"
                          onClick={addGroup}
                        >
                          <Plus size={12} />
                          <span>新增分组</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div className="field-group">
                  <label className="field-label">编排提示词（注入主控 ACP 系统上下文）</label>
                  <AutoGrowTextarea
                    className="input textarea orch-editor-textarea"
                    minHeight={84}
                    maxHeight={260}
                    value={editing.system_instruction || ""}
                    onChange={(e) => setEditing({ ...editing, system_instruction: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>
                  取消
                </button>
                <button type="button" className="btn btn-sm btn-primary" disabled={saving} onClick={() => void handleSave()}>
                  <Save size={13} />
                  <span>{saving ? "保存中..." : "保存预设"}</span>
                </button>
              </div>
            </div>
        )}
      </ModalDialog>
    </section>
  );
};
