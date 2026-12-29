import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  Archive,
  ArchiveRestore,
  Blocks,
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  FolderGit2,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  FolderX,
  Focus,
  GitBranch,
  GitFork,
  HelpCircle,
  History,
  Inbox,
  LayoutGrid,
  Layers,
  Loader2,
  Moon,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  SquareTerminal,
  Sun,
  Trash2,
  Webhook,
  Workflow,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { formatRelativeTimeI18n, useI18n, type ResolvedLocale } from "../i18n";
import {
  loadUiPrefs,
  resolveSidebarItemPlacement,
  saveUiPrefs,
  subscribeUiPrefs,
  type SidebarItemPlacement,
  type SidebarMode,
} from "../utils/uiPrefs";
import { SmoothCollapse } from "./SmoothCollapse";
import { openProjectInSettings } from "./CreateProjectModal";
import {
  makePluginWorkbenchTab,
  useGraphStore,
  type StudioTab,
} from "../stores/graphStore";
import { resolveWorkbenchVisible, usePluginUiStore } from "../stores/pluginUiStore";
import { useRunStore } from "../stores/runStore";
import { NO_PROJECT_ID, useWorkbenchStore } from "../stores/workbenchStore";
import { useWindowStore } from "../stores/windowStore";
import type { BotInfo, DelegationItem, PluginNavPlacement, ProjectInfo, SupervisorSessionSummary, WorkflowMeta } from "../types";

interface AppSidebarProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onOpenQuickSearch: () => void;
}

type PinnedKey = string; // "bot:<id>" | "wf:<id>"

const PINNED_ITEMS_KEY = "wf_sidebar_pinned_items_v1";
const PREFERRED_WF_ORDER = ["quickstart_demo", "pr_code_audit", "research_swarm_report"];

type ConfigurableBuiltinTab = "inbox" | "plugins" | "studio" | "programs" | "history" | "bots" | "memory";

const CONFIGURABLE_BUILTIN_TABS: readonly ConfigurableBuiltinTab[] = [
  "inbox",
  "plugins",
  "studio",
  "programs",
  "history",
  "bots",
  "memory",
] as const;

function loadPinnedKeys(): PinnedKey[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PINNED_ITEMS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((x): x is string => typeof x === "string" && (x.startsWith("bot:") || x.startsWith("wf:")));
  } catch {
    return null;
  }
}

function savePinnedKeys(keys: PinnedKey[]) {
  try {
    window.localStorage.setItem(PINNED_ITEMS_KEY, JSON.stringify(keys));
  } catch {
    // ignore storage errors
  }
}

function formatRelativeTime(iso?: string, locale?: ResolvedLocale): string {
  return formatRelativeTimeI18n(iso, locale);
}

type ThreadActivityKey = "running" | "warn" | "error" | "online" | "idle";

interface ThreadStatusMeta {
  key: ThreadActivityKey;
  dotClass: string;
  label: string | null;
  tooltip: string;
}

function getThreadStatus(t: SupervisorSessionSummary, isEn = false): ThreadStatusMeta {
  const st = String(t.status || "").toUpperCase();
  if (st === "RUNNING") {
    return {
      key: "running",
      dotClass: "running",
      label: isEn ? "Running" : "运行中",
      tooltip: isEn ? "Agent is running" : "正在运行",
    };
  }
  if (st === "WAITING_PERMISSION") {
    return {
      key: "warn",
      dotClass: "warn",
      label: isEn ? "Approval" : "待授权",
      tooltip: isEn ? "Waiting for tool approval" : "等待工具确认",
    };
  }
  if (st === "ERROR") {
    return {
      key: "error",
      dotClass: "error",
      label: isEn ? "Error" : "异常",
      tooltip: isEn ? "Execution failed, click to inspect" : "执行出错，点击查看",
    };
  }
  return {
    key: "idle",
    dotClass: "",
    label: null,
    tooltip: "",
  };
}

function shortProvider(pid?: string): string {
  if (!pid) return "acp";
  return pid.replace(/-acp$/i, "");
}

function getBotIcon(bot: BotInfo): React.ReactNode {
  const tk = String(bot.trigger?.kind || "manual").toLowerCase();
  if (tk === "cron") return <Clock size={13} />;
  if (tk === "file_watch") return <FolderSearch size={13} />;
  if (tk === "git_watch") return <GitBranch size={13} />;
  if (tk === "webhook") return <Webhook size={13} />;
  return <Bot size={13} />;
}

function getWorkflowIcon(wf: WorkflowMeta): React.ReactNode {
  const tags = wf.tags || [];
  const steps = wf.steps || [];
  if (
    tags.some((t) => /swarm|bot|multi.?agent/i.test(t)) ||
    steps.some((s) => String(s.kind || "").toLowerCase() === "bot_unit")
  ) {
    return <Bot size={13} />;
  }
  if (
    Boolean(wf.has_ai_nodes) ||
    steps.some((s) => {
      const k = String(s.kind || "").toLowerCase();
      return k === "agent_skill" || k === "agent_router";
    })
  ) {
    return <Sparkles size={13} />;
  }
  return <Workflow size={13} />;
}

function renderWorkbenchIcon(navIcon?: string, size = 14): React.ReactNode {
  switch ((navIcon || "").trim().toLowerCase()) {
    case "folder-kanban":
    case "kanban":
      return <FolderKanban size={size} />;
    case "compass":
      return <Compass size={size} />;
    case "cpu":
      return <Cpu size={size} />;
    case "terminal":
      return <SquareTerminal size={size} />;
    case "sparkles":
      return <Sparkles size={size} />;
    case "git-branch":
      return <GitBranch size={size} />;
    case "activity":
      return <Activity size={size} />;
    default:
      return <Blocks size={size} />;
  }
}

export const AppSidebar: React.FC<AppSidebarProps> = ({ theme, onToggleTheme, onOpenQuickSearch }) => {
  const { locale, isEn, t, pick } = useI18n();
  const brandGradId = `ade-brand-bg-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const activeTab = useGraphStore((s) => s.activeTab);
  const settingsModalOpen = useGraphStore((s) => s.settingsModalOpen);
  const setActiveTab = useGraphStore((s) => s.setActiveTab);
  const activeGraph = useGraphStore((s) => s.activeGraph);
  const loadGraph = useGraphStore((s) => s.loadGraph);

  const overview = useRunStore((s) => s.overview);
  const overviewError = useRunStore((s) => s.overviewError);
  const refreshOverview = useRunStore((s) => s.refreshOverview);
  const runs = useRunStore((s) => s.runs);
  const runsTotal = useRunStore((s) => s.runsTotal);
  const bots = useRunStore((s) => s.bots);
  const botFeed = useRunStore((s) => s.botFeed);
  const toggleBotEnabled = useRunStore((s) => s.toggleBotEnabled);
  const focusedBotId = useRunStore((s) => s.focusedBotId);
  const focusBot = useRunStore((s) => s.focusBot);
  const openLaunchModal = useRunStore((s) => s.openLaunchModal);
  const viewMode = useRunStore((s) => s.viewMode);
  const setViewMode = useRunStore((s) => s.setViewMode);
  const sseConnected = useRunStore((s) => s.sseConnected);
  const setAddProjectOpen = useWorkbenchStore((s) => s.setAddProjectOpen);
  const showToast = useRunStore((s) => s.showToast);
  const openWindow = useWindowStore((s) => s.openWindow);
  const workbenchBadges = usePluginUiStore((s) => s.workbenchBadges);
  const [showSidebarPerfHud, setShowSidebarPerfHud] = useState<boolean>(() => Boolean(loadUiPrefs().showSidebarPerfHud));
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(() => loadUiPrefs().sidebarMode || "focus");
  const [sidebarItemPlacement, setSidebarItemPlacement] = useState<Record<string, SidebarItemPlacement>>(
    () => loadUiPrefs().sidebarItemPlacement || {}
  );
  const [showPinnedSection, setShowPinnedSection] = useState<boolean>(
    () => loadUiPrefs().showPinnedSection !== false
  );
  const [focusMoreOpen, setFocusMoreOpen] = useState<boolean>(false);
  const [customizeOpen, setCustomizeOpen] = useState<boolean>(false);
  const [customizePos, setCustomizePos] = useState<{ left: number; top: number }>({ left: 272, top: 48 });
  const [navCtxMenu, setNavCtxMenu] = useState<{
    itemId: string;
    label: string;
    configuredPlacement: SidebarItemPlacement;
    isInbox: boolean;
    x: number;
    y: number;
  } | null>(null);
  const sidebarAsideRef = useRef<HTMLElement | null>(null);
  const sidebarNavRef = useRef<HTMLElement | null>(null);
  const customizeBtnRef = useRef<HTMLButtonElement | null>(null);
  const customizePopRef = useRef<HTMLDivElement | null>(null);
  const navCtxMenuRef = useRef<HTMLDivElement | null>(null);
  const [privacyEnabled, setPrivacyEnabled] = useState<boolean>(true);
  const [togglingPrivacy, setTogglingPrivacy] = useState<boolean>(false);
  const [privacyAuditTotal, setPrivacyAuditTotal] = useState<number>(0);

  const workbenchPlugins = useMemo(
    () =>
      (overview?.plugins || [])
        .filter((p) => (p.tool_id || p.id) !== "orlo-runtime" && resolveWorkbenchVisible(p))
        .sort((a, b) => (a.ui?.nav_order ?? 0) - (b.ui?.nav_order ?? 0)),
    [overview?.plugins]
  );

  useEffect(
    () =>
      subscribeUiPrefs((next) => {
        setShowSidebarPerfHud(Boolean(next.showSidebarPerfHud));
        setSidebarMode(next.sidebarMode || "focus");
        setSidebarItemPlacement(next.sidebarItemPlacement || {});
        setShowPinnedSection(next.showPinnedSection !== false);
      }),
    []
  );

  const handleToggleSidebarMode = () => {
    const next: SidebarMode = sidebarMode === "focus" ? "full" : "focus";
    saveUiPrefs({ sidebarMode: next });
    showToast(next === "focus" ? t("nav.toastFocusOn") : t("nav.toastFocusOff"), "info");
  };

  const handleSetItemPlacement = useCallback((itemId: string, placement: SidebarItemPlacement) => {
    const cur = loadUiPrefs().sidebarItemPlacement || {};
    const next = { ...cur, [itemId]: placement };
    setSidebarItemPlacement(next);
    saveUiPrefs({ sidebarItemPlacement: next });
  }, []);

  const handleRestoreItemVisible = useCallback((itemId: string) => {
    const cur = loadUiPrefs().sidebarItemPlacement || {};
    if (!(itemId in cur)) return;
    const next = { ...cur };
    delete next[itemId];
    setSidebarItemPlacement(next);
    saveUiPrefs({ sidebarItemPlacement: next });
  }, []);

  const handleToggleShowPinnedSection = useCallback(() => {
    const next = !showPinnedSection;
    setShowPinnedSection(next);
    saveUiPrefs({ showPinnedSection: next });
  }, [showPinnedSection]);

  const handleResetSidebarCustomization = useCallback(() => {
    setSidebarItemPlacement({});
    setShowPinnedSection(true);
    saveUiPrefs({ sidebarItemPlacement: {}, showPinnedSection: true });
    showToast(t("nav.customizeResetToast"), "info");
  }, [showToast, t]);

  const hasCustomSidebarOverrides =
    Object.keys(sidebarItemPlacement).length > 0 || !showPinnedSection;

  useEffect(() => {
    const fetchPrivacyState = () => {
      void api
        .getPrivacyAudit(1)
        .then((res) => {
          if (typeof res?.enabled === "boolean") setPrivacyEnabled(res.enabled);
          setPrivacyAuditTotal(res?.summary?.total ?? 0);
        })
        .catch(() => {
          void api
            .getSettings()
            .then((res) => {
              if (typeof res?.privacy?.enabled === "boolean") {
                setPrivacyEnabled(res.privacy.enabled);
              }
            })
            .catch(() => {});
        });
    };
    fetchPrivacyState();
    const onPrivacyUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === "boolean") {
        setPrivacyEnabled(detail.enabled);
      }
      fetchPrivacyState();
    };
    const onAuditUpdated = () => fetchPrivacyState();
    window.addEventListener("wf:privacy-updated", onPrivacyUpdated);
    window.addEventListener("wf:privacy-audit-updated", onAuditUpdated);
    return () => {
      window.removeEventListener("wf:privacy-updated", onPrivacyUpdated);
      window.removeEventListener("wf:privacy-audit-updated", onAuditUpdated);
    };
  }, []);

  const openPrivacyLogs = () => {
    try {
      window.sessionStorage.setItem("wf_settings_subtab", "security");
    } catch {
      // ignore
    }
    setActiveTab("settings");
    window.dispatchEvent(new CustomEvent("wf:open-settings-tab", { detail: "security" }));
  };

  const handleTogglePrivacy = async () => {
    if (togglingPrivacy) return;
    const next = !privacyEnabled;
    setTogglingPrivacy(true);
    setPrivacyEnabled(next);
    try {
      await api.updateSettings({ privacy: { enabled: next } });
      window.dispatchEvent(new CustomEvent("wf:privacy-updated", { detail: { enabled: next } }));
      showToast(
        next
          ? "隐私模式已开启：敏感信息与密钥将自动隐藏保护"
          : "隐私模式已关闭：可随时再次点击开启",
        next ? "ok" : "info"
      );
    } catch (err: any) {
      setPrivacyEnabled(!next);
      showToast(err?.message || "切换隐私模式失败", "error");
    } finally {
      setTogglingPrivacy(false);
    }
  };

  const projects = useWorkbenchStore((s) => s.projects);
  const threads = useWorkbenchStore((s) => s.threads);
  const delegations = useWorkbenchStore((s) => s.delegations);
  const pinnedThreadIds = useWorkbenchStore((s) => s.pinnedThreadIds);
  const archivedThreadIds = useWorkbenchStore((s) => s.archivedThreadIds);
  const selectedProjectId = useWorkbenchStore((s) => s.selectedProjectId);
  const activeThreadId = useWorkbenchStore((s) => s.activeThreadId);
  const sidebarCollapsed = useWorkbenchStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useWorkbenchStore((s) => s.setSidebarCollapsed);
  const selectThread = useWorkbenchStore((s) => s.selectThread);
  const startNewThreadDraft = useWorkbenchStore((s) => s.startNewThreadDraft);
  const renameThread = useWorkbenchStore((s) => s.renameThread);
  const generateThreadTitle = useWorkbenchStore((s) => s.generateThreadTitle);
  const [generatingTitleId, setGeneratingTitleId] = useState<string | null>(null);
  const softDeleteThread = useWorkbenchStore((s) => s.softDeleteThread);
  const undoLastThreadDelete = useWorkbenchStore((s) => s.undoLastThreadDelete);
  const togglePinThread = useWorkbenchStore((s) => s.togglePinThread);
  const toggleArchiveThread = useWorkbenchStore((s) => s.toggleArchiveThread);
  const addProject = useWorkbenchStore((s) => s.addProject);
  const updateProject = useWorkbenchStore((s) => s.updateProject);
  const deleteProject = useWorkbenchStore((s) => s.deleteProject);
  const setGuideOpen = useWorkbenchStore((s) => s.setGuideOpen);

  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [pinnedSectionCollapsed, setPinnedSectionCollapsed] = useState(false);
  const [pinPickerOpen, setPinPickerOpen] = useState(false);
  const [customPinnedKeys, setCustomPinnedKeys] = useState<PinnedKey[] | null>(() => loadPinnedKeys());
  const [archivedCollapsed, setArchivedCollapsed] = useState(true);
  const [menuState, setMenuState] = useState<{ thread: SupervisorSessionSummary; x: number; y: number } | null>(null);
  const [projectMenuState, setProjectMenuState] = useState<{ project: ProjectInfo; x: number; y: number } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [projectRenameDraft, setProjectRenameDraft] = useState("");
  const menuRef = useRef<HTMLDivElement | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const pinPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuState && !projectMenuState) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuState && menuRef.current && !menuRef.current.contains(target)) {
        setMenuState(null);
      }
      if (projectMenuState && projectMenuRef.current && !projectMenuRef.current.contains(target)) {
        setProjectMenuState(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuState(null);
        setProjectMenuState(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuState, projectMenuState]);

  useEffect(() => {
    if (!pinPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (pinPickerRef.current && !pinPickerRef.current.contains(e.target as Node)) {
        setPinPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinPickerOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pinPickerOpen]);

  const handleCommitRename = async (sessionId: string) => {
    const next = renameDraft.trim();
    setRenamingId(null);
    if (!next) return;
    const ok = await renameThread(sessionId, next);
    if (ok) showToast("已重命名会话", "ok");
  };

  const handleCommitProjectRename = async (projectId: string, prevName: string) => {
    const next = projectRenameDraft.trim();
    setRenamingProjectId(null);
    if (!next || next === prevName) return;
    const updated = await updateProject(projectId, { name: next });
    if (updated) {
      showToast(`已重命名项目为「${updated.name}」`, "ok");
    } else {
      showToast("重命名项目失败", "error");
    }
  };

  const handleSoftDeleteThread = (sessionId: string) => {
    const removed = softDeleteThread(sessionId);
    if (!removed) return;
    showToast(`已删除会话「${removed.title || "未命名会话"}」`, "info", {
      actionLabel: "撤回",
      onAction: () => {
        const restored = undoLastThreadDelete();
        if (restored) {
          showToast(`已撤回删除「${restored.title || "未命名会话"}」`, "ok");
        }
      },
    });
  };

  const handleToggleArchiveWithUndo = (sessionId: string) => {
    const archived = toggleArchiveThread(sessionId);
    showToast(archived ? "已归档会话" : "已恢复会话", archived ? "info" : "ok", {
      actionLabel: "撤回",
      onAction: () => {
        const reverted = toggleArchiveThread(sessionId);
        showToast(reverted ? "已重新归档会话" : "已恢复会话", "ok");
      },
    });
  };

  const handleCopyThread = async (t: SupervisorSessionSummary) => {
    setMenuState(null);
    try {
      const res = await api.getSession(t.session_id);
      const msgs = (res.messages || []) as Array<{ role?: string; content?: string }>;
      const md = msgs
        .filter((m) => m.content && (m.role === "user" || m.role === "assistant"))
        .map((m) => `### ${m.role === "user" ? "User" : shortProvider(t.provider_id)}\n\n${m.content}`)
        .join("\n\n---\n\n");
      await navigator.clipboard.writeText(md || t.title || t.session_id);
      showToast("已复制会话 Markdown 记录", "ok");
    } catch {
      showToast("复制会话内容失败", "error");
    }
  };

  const inboxCount = overview?.inbox_count || 0;
  const locksCount = overview?.locks?.length || 0;
  const workflows = overview?.workflows || [];
  const workflowsCount = workflows.length;
  const programsCount = overview?.programs_count || 0;
  const botsCount = Math.max(overview?.bots_count || 0, bots.length);
  const plugins = (overview?.plugins || []).filter((p) => (p.tool_id || p.id) !== "orlo-runtime");
  const onlinePlugins = plugins.filter((p) => {
    const st = String(p.live_status || p.status || "").toUpperCase();
    return st === "ONLINE" || st === "READY";
  }).length;
  const availableProviders = (overview?.acp_providers || []).filter(
    (p) => p.available && !String(p.provider_id || p.id || "").toLowerCase().includes("mock")
  ).length;

  const groupedThreads = useMemo(() => {
    const pinnedSet = new Set(pinnedThreadIds);
    const archivedSet = new Set(archivedThreadIds);
    const byProject = new Map<string, SupervisorSessionSummary[]>();
    const ungrouped: SupervisorSessionSummary[] = [];
    const archived: SupervisorSessionSummary[] = [];
    const projIds = new Set(projects.map((p) => p.id));

    for (const p of projects) byProject.set(p.id, []);
    for (const t of threads) {
      if (archivedSet.has(t.session_id)) {
        archived.push(t);
        continue;
      }
      if (t.project_id && projIds.has(t.project_id)) {
        byProject.get(t.project_id)!.push(t);
      } else {
        ungrouped.push(t);
      }
    }
    const sortPinnedFirst = (list: SupervisorSessionSummary[]) =>
      list.sort((a, b) => Number(pinnedSet.has(b.session_id)) - Number(pinnedSet.has(a.session_id)));
    for (const list of byProject.values()) sortPinnedFirst(list);
    sortPinnedFirst(ungrouped);
    return { byProject, ungrouped, archived, pinnedSet, archivedSet };
  }, [projects, threads, pinnedThreadIds, archivedThreadIds]);

  const threadActivity = useMemo(() => {
    let running = 0;
    let warn = 0;
    let online = 0;
    for (const t of threads) {
      if (groupedThreads.archivedSet.has(t.session_id)) continue;
      const k = getThreadStatus(t).key;
      if (k === "running") running += 1;
      else if (k === "warn") warn += 1;
      else if (k === "online") online += 1;
    }
    return { running, warn, online };
  }, [threads, groupedThreads.archivedSet]);

  const workflowRunCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of runs) {
      map.set(r.workflow_id, (map.get(r.workflow_id) || 0) + 1);
    }
    return map;
  }, [runs]);

  const botRunCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of bots) {
      map.set(b.id, Math.max(b.today_hits || 0, b.recent_runs?.length || 0));
    }
    const feedCounts = new Map<string, number>();
    for (const fr of botFeed) {
      feedCounts.set(fr.bot_id, (feedCounts.get(fr.bot_id) || 0) + 1);
    }
    for (const [bid, cnt] of feedCounts.entries()) {
      map.set(bid, Math.max(map.get(bid) || 0, cnt));
    }
    return map;
  }, [bots, botFeed]);

  const pinnedItems = useMemo(() => {
    const botMap = new Map(bots.map((b) => [b.id, b]));
    const wfMap = new Map(workflows.map((w) => [w.id, w]));

    const resolved: Array<{ key: PinnedKey; kind: "bot"; bot: BotInfo } | { key: PinnedKey; kind: "wf"; wf: WorkflowMeta }> = [];
    if (customPinnedKeys !== null) {
      for (const key of customPinnedKeys) {
        if (key.startsWith("bot:")) {
          const b = botMap.get(key.slice(4));
          if (b) resolved.push({ key, kind: "bot", bot: b });
        } else if (key.startsWith("wf:")) {
          const w = wfMap.get(key.slice(3));
          if (w) resolved.push({ key, kind: "wf", wf: w });
        }
      }
      return resolved;
    }

    const orderedWfs = [
      ...PREFERRED_WF_ORDER.map((id) => wfMap.get(id)).filter((w): w is WorkflowMeta => Boolean(w)),
      ...workflows.filter((w) => !PREFERRED_WF_ORDER.includes(w.id)),
    ];
    for (const w of orderedWfs) {
      if (resolved.length >= 3) break;
      resolved.push({ key: `wf:${w.id}`, kind: "wf", wf: w });
    }
    const sortedBots = [...bots].sort((a, b) => {
      const ae = Number(Boolean(a.effective_enabled ?? a.enabled));
      const be = Number(Boolean(b.effective_enabled ?? b.enabled));
      if (ae !== be) return be - ae;
      return (botRunCounts.get(b.id) || 0) - (botRunCounts.get(a.id) || 0);
    });
    for (const b of sortedBots) {
      if (resolved.length >= 3) break;
      resolved.push({ key: `bot:${b.id}`, kind: "bot", bot: b });
    }
    return resolved;
  }, [bots, workflows, customPinnedKeys, botRunCounts]);

  const activePinnedKeySet = useMemo(() => new Set(pinnedItems.map((it) => it.key)), [pinnedItems]);

  const togglePinnedKey = (key: PinnedKey) => {
    const base = customPinnedKeys !== null ? [...customPinnedKeys] : pinnedItems.map((it) => it.key);
    const next = base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
    setCustomPinnedKeys(next);
    savePinnedKeys(next);
  };

  const resetPinnedKeys = () => {
    setCustomPinnedKeys(null);
    try {
      window.localStorage.removeItem(PINNED_ITEMS_KEY);
    } catch {
      // ignore
    }
  };

  const health24h = useMemo(() => {
    const startMs = Date.now() - 24 * 3600_000;
    let total24h = 0;
    let totalWarn = 0;
    let totalErr = 0;

    const record = (iso?: string, statusRaw?: string) => {
      if (!iso) return;
      const ts = Date.parse(iso);
      if (Number.isNaN(ts) || ts < startMs) return;
      const st = String(statusRaw || "").toUpperCase();
      total24h += 1;
      if (st === "FAILED" || st === "REJECTED" || st === "ERROR") {
        totalErr += 1;
      } else if (st === "WAITING_AI" || st === "WAITING_HUMAN" || st === "RETRY" || st === "SKIPPED") {
        totalWarn += 1;
      }
    };

    for (const r of runs) record(r.created_at, r.status);
    for (const br of botFeed) record(br.created_at, br.status);

    const attentionCount = totalWarn + totalErr;

    let state: "ok" | "warn" | "err" = "ok";
    let statusLabel = "系统健康";
    if (overviewError || totalErr > 0) {
      state = "err";
      statusLabel = "异常";
    } else if (inboxCount > 0 || attentionCount > 0 || !sseConnected) {
      state = "warn";
      statusLabel = inboxCount > 0 ? "待处理" : !sseConnected ? "重连中" : "需关注";
    }

    return { total24h, attentionCount, state, statusLabel };
  }, [runs, botFeed, overviewError, inboxCount, sseConnected]);

  const handleAddProject = () => {
    setAddProjectOpen(true);
  };

  const delegationsByParent = useMemo(() => {
    const map = new Map<string, DelegationItem[]>();
    for (const d of delegations) {
      if (!d.parent_session_id || !d.sub_session_id) continue;
      const list = map.get(d.parent_session_id);
      if (list) list.push(d);
      else map.set(d.parent_session_id, [d]);
    }
    return map;
  }, [delegations]);

  const renderThreadRow = (thread: SupervisorSessionSummary, archived = false) => {
    const childDelegations = !archived ? delegationsByParent.get(thread.session_id) || [] : [];
    const runningChildren = childDelegations.filter((d) => d.status === "running").length;
    const isActive = activeTab === "threads" && activeThreadId === thread.session_id;
    const isPinned = groupedThreads.pinnedSet.has(thread.session_id);
    const isMenuOpen = menuState?.thread.session_id === thread.session_id;
    const st = getThreadStatus(thread, isEn);
    return (
      <div
        key={thread.session_id}
        tabIndex={0}
        className={`ade-thread-item ${archived ? "is-archived" : ""} ${isActive ? "active" : ""} ${isMenuOpen ? "menu-open" : ""} is-state-${st.key}`}
        onClick={() => {
          if (renamingId === thread.session_id) return;
          setActiveTab("threads");
          selectThread(thread.session_id);
        }}
        onContextMenu={(e) => {
          if (renamingId === thread.session_id) return;
          e.preventDefault();
          e.stopPropagation();
          setProjectMenuState(null);
          setMenuState({
            thread,
            x: Math.min(e.clientX, window.innerWidth - 196),
            y: Math.min(e.clientY, window.innerHeight - 250),
          });
        }}
        onKeyDown={(e) => {
          if (renamingId === thread.session_id) return;
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setActiveTab("threads");
            selectThread(thread.session_id);
          } else if (e.key === "F2" && !archived) {
            e.preventDefault();
            setRenameDraft(thread.title || "");
            setRenamingId(thread.session_id);
          } else if (
            e.key === "Delete" ||
            ((e.ctrlKey || e.metaKey) && e.key === "Backspace")
          ) {
            e.preventDefault();
            e.stopPropagation();
            handleSoftDeleteThread(thread.session_id);
          }
        }}
      >
        {st.key !== "idle" && (
          <span className="ade-thread-status-ico" title={st.tooltip} aria-label={st.tooltip}>
            {st.key === "running" ? (
              <Loader2 size={11} className="ade-thread-spinner spin" />
            ) : (
              <span className={`dot ${st.dotClass}`} style={{ width: 6, height: 6 }} />
            )}
          </span>
        )}
        <div className="ade-thread-main">
          {renamingId === thread.session_id && !archived ? (
            <input
              className="ade-thread-rename-input"
              autoFocus
              value={renameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => void handleCommitRename(thread.session_id)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCommitRename(thread.session_id);
                if (e.key === "Escape") setRenamingId(null);
              }}
            />
          ) : (
            <div className="ade-thread-title" title={thread.title || thread.session_id}>
              {!archived && isPinned && <Pin size={10} className="ade-thread-pin-ico" />}
              <span>{thread.title || pick("未命名会话", "Untitled Chat")}</span>
            </div>
          )}
          <div className="ade-thread-meta">
            <span className="mono">{shortProvider(thread.provider_id)}</span>
            {st.label && (
              <span className={`ade-thread-state is-${st.key}`} title={st.tooltip}>
                {st.label}
              </span>
            )}
            {thread.worktree_path && !archived && (
              <span className="ade-wt-tag" title={thread.worktree_path}>
                <GitBranch size={10} />
                <span>WT</span>
              </span>
            )}
            {childDelegations.length > 0 && (
              <span
                className={`ade-thread-dlg-pill ${runningChildren > 0 ? "is-running" : ""}`}
                data-testid={`sidebar-thread-delegations-badge-${thread.session_id}`}
                title={
                  runningChildren > 0
                    ? `${runningChildren}/${childDelegations.length} 个子智能体运行中（在右上角概览面板中查看）`
                    : `${childDelegations.length} 个委派子智能体（在右上角概览面板中查看）`
                }
              >
                <GitFork size={9.5} aria-hidden="true" />
                <span>
                  {runningChildren > 0
                    ? `${runningChildren}/${childDelegations.length}`
                    : childDelegations.length}
                </span>
              </span>
            )}
            <span className="ade-thread-meta-dot" aria-hidden="true">·</span>
            <span className="ade-thread-time">{formatRelativeTime(thread.updated_at || thread.created_at, locale)}</span>
          </div>
        </div>
        <div className="ade-thread-actions">
          <button
            type="button"
            className="ade-thread-act-btn"
            title={archived ? t("nav.unarchive") : t("nav.archive")}
            onClick={(e) => {
              e.stopPropagation();
              handleToggleArchiveWithUndo(thread.session_id);
            }}
          >
            {archived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
          </button>
          <button
            type="button"
            className="ade-thread-act-btn"
            title={t("common.more")}
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              setMenuState(
                isMenuOpen
                  ? null
                  : { thread, x: rect.right + 4, y: Math.min(rect.top, window.innerHeight - 230) }
              );
            }}
          >
            <MoreVertical size={12} />
          </button>
        </div>
      </div>
    );
  };

  // Allow Ctrl+K Quick Search to open the Customize Sidebar popover directly
  useEffect(() => {
    const onOpenCustomize = () => {
      if (sidebarCollapsed) setSidebarCollapsed(false);
      setNavCtxMenu(null);
      setCustomizeOpen(true);
    };
    window.addEventListener("wf:open-sidebar-customize", onOpenCustomize);
    return () => window.removeEventListener("wf:open-sidebar-customize", onOpenCustomize);
  }, [sidebarCollapsed, setSidebarCollapsed]);

  // Close sidebar popovers cleanly when collapsing the sidebar
  useEffect(() => {
    if (sidebarCollapsed) {
      setCustomizeOpen(false);
      setNavCtxMenu(null);
    }
  }, [sidebarCollapsed]);

  // Promote Customize Sidebar popover into native Top-Layer and clamp to viewport
  useLayoutEffect(() => {
    if (!customizeOpen) return;
    const pop = customizePopRef.current;
    if (pop && typeof (pop as any).showPopover === "function") {
      try {
        (pop as any).showPopover();
      } catch {
        // already open
      }
    }
    const updatePos = () => {
      const btnEl = customizeBtnRef.current;
      const btnRect = btnEl?.getBoundingClientRect();
      const asideRect = sidebarAsideRef.current?.getBoundingClientRect();
      const navRect = sidebarNavRef.current?.getBoundingClientRect();
      const popW = pop?.offsetWidth || 264;
      const popH = pop?.offsetHeight || Math.min(440, window.innerHeight - 24);
      // Floor to the expanded 264px sidebar edge so opening via Ctrl+K while expanding
      // from the 52px collapsed rail never overlaps the sidebar during its 220ms width transition.
      const expandedRight = (asideRect?.left ?? 0) + 264;
      const anchorLeft = Math.max(asideRect?.right ?? 264, expandedRight) + 8;
      const triggerVisible = Boolean(
        btnEl &&
          btnRect &&
          btnRect.height > 0 &&
          btnRect.top > 0 &&
          btnEl.closest(".ade-collapse.is-open")
      );
      const anchorTop = triggerVisible
        ? btnRect!.top - 8
        : navRect && navRect.top > 0
          ? navRect.top
          : 96;
      const left = Math.max(12, Math.min(window.innerWidth - popW - 12, Math.round(anchorLeft)));
      const top = Math.max(12, Math.min(window.innerHeight - popH - 12, Math.round(anchorTop)));
      setCustomizePos({ left, top });
    };
    updatePos();
    const asideEl = sidebarAsideRef.current;
    const ro =
      asideEl && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => updatePos())
        : null;
    if (ro && asideEl) ro.observe(asideEl);
    window.addEventListener("resize", updatePos);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updatePos);
      if (pop && typeof (pop as any).hidePopover === "function") {
        try {
          (pop as any).hidePopover();
        } catch {
          // ignore
        }
      }
    };
  }, [customizeOpen]);

  useEffect(() => {
    if (!customizeOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (customizePopRef.current?.contains(target)) return;
      if (customizeBtnRef.current?.contains(target)) return;
      setCustomizeOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setCustomizeOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [customizeOpen]);

  // Promote Sidebar Nav Context Menu into native Top-Layer
  useLayoutEffect(() => {
    if (!navCtxMenu) return;
    const pop = navCtxMenuRef.current;
    if (pop && typeof (pop as any).showPopover === "function") {
      try {
        (pop as any).showPopover();
      } catch {
        // already open
      }
    }
    return () => {
      if (pop && typeof (pop as any).hidePopover === "function") {
        try {
          (pop as any).hidePopover();
        } catch {
          // ignore
        }
      }
    };
  }, [navCtxMenu]);

  useEffect(() => {
    if (!navCtxMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (navCtxMenuRef.current?.contains(target)) return;
      setNavCtxMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setNavCtxMenu(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [navCtxMenu]);

  interface SidebarNavEntry {
    itemId: string;
    kind: "builtin" | "plugin";
    builtinId?: ConfigurableBuiltinTab;
    pluginId?: string;
    plugin?: (typeof workbenchPlugins)[number];
    tabKey: StudioTab;
    label: string;
    title: string;
    configuredPlacement: SidebarItemPlacement;
    effectivePlacement: SidebarItemPlacement;
    forcedByL2: boolean;
  }

  const getBuiltinLabel = useCallback(
    (tab: ConfigurableBuiltinTab): string => {
      switch (tab) {
        case "inbox":
          return t("nav.inbox");
        case "plugins":
          return t("nav.plugins");
        case "studio":
          return t("nav.studio");
        case "programs":
          return t("nav.programs");
        case "history":
          return t("nav.history");
        case "bots":
          return t("nav.bots");
        case "memory":
          return t("nav.memory");
      }
    },
    [t]
  );

  const renderBuiltinIcon = (tab: ConfigurableBuiltinTab, size: number): React.ReactNode => {
    switch (tab) {
      case "inbox":
        return <Inbox size={size} />;
      case "plugins":
        return <Blocks size={size} />;
      case "studio":
        return <Workflow size={size} />;
      case "programs":
        return <Layers size={size} />;
      case "history":
        return <History size={size} />;
      case "bots":
        return <Bot size={size} />;
      case "memory":
        return <Brain size={size} />;
    }
  };

  const sidebarNavEntries = useMemo<SidebarNavEntry[]>(() => {
    const pluginsByAnchor = new Map<PluginNavPlacement, typeof workbenchPlugins>();
    for (const p of workbenchPlugins) {
      const anchor = (p.ui?.nav_after || "programs") as PluginNavPlacement;
      const list = pluginsByAnchor.get(anchor);
      if (list) list.push(p);
      else pluginsByAnchor.set(anchor, [p]);
    }

    const out: SidebarNavEntry[] = [];
    const pushPluginsForAnchor = (anchor: PluginNavPlacement) => {
      const list = pluginsByAnchor.get(anchor);
      if (!list) return;
      for (const p of list) {
        const pid = p.tool_id || p.id || "";
        if (!pid) continue;
        const tabKey = makePluginWorkbenchTab(pid);
        const navLabel = (p.ui?.nav_label || p.label || pid).trim();
        const defaultInFocusMore = anchor !== "inbox";
        const configured = resolveSidebarItemPlacement(
          tabKey,
          sidebarMode,
          sidebarItemPlacement,
          defaultInFocusMore
        );
        out.push({
          itemId: tabKey,
          kind: "plugin",
          pluginId: pid,
          plugin: p,
          tabKey,
          label: navLabel,
          title: p.description || navLabel,
          configuredPlacement: configured,
          effectivePlacement: configured,
          forcedByL2: false,
        });
      }
    };

    for (const tab of CONFIGURABLE_BUILTIN_TABS) {
      const configured = resolveSidebarItemPlacement(tab, sidebarMode, sidebarItemPlacement);
      const forcedByL2 = tab === "inbox" && inboxCount > 0 && configured !== "top";
      const effective: SidebarItemPlacement = tab === "inbox" && inboxCount > 0 ? "top" : configured;
      const label = getBuiltinLabel(tab);
      const title =
        tab === "plugins"
          ? pick(
              `${availableProviders} 个真实 ACP 引擎可用 · ${onlinePlugins}/${plugins.length} 个外部插件在线`,
              `${availableProviders} ACP engines available · ${onlinePlugins}/${plugins.length} external plugins online`
            )
          : tab === "inbox" && inboxCount > 0
            ? `${label} (${inboxCount})`
            : label;
      out.push({
        itemId: tab,
        kind: "builtin",
        builtinId: tab,
        tabKey: tab,
        label,
        title,
        configuredPlacement: configured,
        effectivePlacement: effective,
        forcedByL2,
      });
      pushPluginsForAnchor(tab as PluginNavPlacement);
    }

    return out;
  }, [
    availableProviders,
    getBuiltinLabel,
    inboxCount,
    onlinePlugins,
    pick,
    plugins.length,
    sidebarItemPlacement,
    sidebarMode,
    workbenchPlugins,
  ]);

  const memoryNavEntry = useMemo(
    () => sidebarNavEntries.find((e) => e.itemId === "memory") || null,
    [sidebarNavEntries]
  );
  const showFooterMemoryChip =
    sidebarMode === "full" && memoryNavEntry?.effectivePlacement === "top";

  const topNavEntries = useMemo(
    () =>
      sidebarNavEntries.filter(
        (e) => e.effectivePlacement === "top" && !(e.itemId === "memory" && showFooterMemoryChip)
      ),
    [sidebarNavEntries, showFooterMemoryChip]
  );

  const moreNavEntries = useMemo(
    () => sidebarNavEntries.filter((e) => e.effectivePlacement === "more"),
    [sidebarNavEntries]
  );

  const railNavEntries = useMemo(
    () => sidebarNavEntries.filter((e) => e.effectivePlacement !== "hidden"),
    [sidebarNavEntries]
  );

  const activeMoreLabel = useMemo(() => {
    const matched = moreNavEntries.find((e) => e.tabKey === activeTab);
    return matched ? matched.label : null;
  }, [activeTab, moreNavEntries]);

  // When navigating (e.g. via Ctrl+K) into an item folded inside "更多工作台", auto-expand so active item is visible.
  useEffect(() => {
    if (activeMoreLabel) {
      setFocusMoreOpen(true);
    }
  }, [activeMoreLabel]);

  const openNavContextMenu = (e: React.MouseEvent, entry: SidebarNavEntry) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuState(null);
    setProjectMenuState(null);
    const menuW = 204;
    const menuH = 168;
    setNavCtxMenu({
      itemId: entry.itemId,
      label: entry.label,
      configuredPlacement: entry.configuredPlacement,
      isInbox: entry.itemId === "inbox",
      x: Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8)),
      y: Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8)),
    });
  };

  const renderExpandedNavEntry = (entry: SidebarNavEntry) => {
    if (entry.kind === "plugin" && entry.plugin && entry.pluginId) {
      const pid = entry.pluginId;
      const rawBadge = workbenchBadges[pid];
      const badgeVal =
        rawBadge !== undefined && rawBadge !== null && String(rawBadge) !== ""
          ? rawBadge
          : pid === "project-mode"
            ? projects.length
            : null;
      return (
        <button
          key={entry.itemId}
          type="button"
          className={`ade-nav-item ${activeTab === entry.tabKey ? "active" : ""}`}
          data-testid={`sidebar-nav-plugin-${pid}`}
          title={entry.title}
          onClick={() => setActiveTab(entry.tabKey)}
          onContextMenu={(e) => openNavContextMenu(e, entry)}
        >
          {renderWorkbenchIcon(entry.plugin.ui?.nav_icon, 14)}
          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {entry.label}
          </span>
          {badgeVal !== null && badgeVal !== undefined && String(badgeVal) !== "" && (
            <span className="ade-nav-count mono">{badgeVal}</span>
          )}
        </button>
      );
    }

    const tab = entry.builtinId!;
    let badge: React.ReactNode = null;
    if (tab === "inbox") {
      badge = inboxCount > 0 ? <span className="ade-nav-pill amber mono">{inboxCount}</span> : null;
    } else if (tab === "studio") {
      badge = <span className="ade-nav-count mono">{workflowsCount}</span>;
    } else if (tab === "programs") {
      badge = <span className="ade-nav-count mono">{programsCount}</span>;
    } else if (tab === "history") {
      badge = <span className="ade-nav-count mono">{(runsTotal || runs.length) + botFeed.length}</span>;
    } else if (tab === "bots") {
      badge = <span className="ade-nav-count mono">{botsCount}</span>;
    } else if (tab === "plugins") {
      badge = (
        <span className="ade-nav-count mono">
          {onlinePlugins > 0 ? `${availableProviders}+${onlinePlugins}` : `${availableProviders}`}
        </span>
      );
    }

    return (
      <button
        key={entry.itemId}
        type="button"
        className={`ade-nav-item ${activeTab === entry.tabKey ? "active" : ""}`}
        data-testid={`sidebar-nav-${tab}`}
        title={entry.title}
        onClick={() => setActiveTab(entry.tabKey)}
        onContextMenu={(e) => openNavContextMenu(e, entry)}
      >
        {renderBuiltinIcon(tab, 14)}
        <span>{entry.label}</span>
        {badge}
      </button>
    );
  };

  const renderCollapsedRailEntry = (entry: SidebarNavEntry) => {
    if (entry.kind === "plugin" && entry.plugin && entry.pluginId) {
      return (
        <button
          key={entry.itemId}
          type="button"
          className={`ade-icon-btn ${activeTab === entry.tabKey ? "active" : ""}`}
          data-testid={`sidebar-rail-plugin-${entry.pluginId}`}
          title={entry.label}
          tabIndex={sidebarCollapsed ? 0 : -1}
          onClick={() => setActiveTab(entry.tabKey)}
        >
          {renderWorkbenchIcon(entry.plugin.ui?.nav_icon, 16)}
        </button>
      );
    }
    const tab = entry.builtinId!;
    return (
      <button
        key={entry.itemId}
        type="button"
        className={`ade-icon-btn ${activeTab === entry.tabKey ? "active" : ""}`}
        data-testid={`sidebar-rail-${tab}`}
        title={entry.title}
        tabIndex={sidebarCollapsed ? 0 : -1}
        onClick={() => setActiveTab(entry.tabKey)}
      >
        {renderBuiltinIcon(tab, 16)}
        {tab === "inbox" && inboxCount > 0 && <span className="ade-icon-badge">{inboxCount}</span>}
      </button>
    );
  };

  return (
    <aside ref={sidebarAsideRef} className={`ade-sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
      {/* Collapsed Icon Rail Layer */}
      <div
        className="ade-sidebar-collapsed-layer"
        aria-hidden={!sidebarCollapsed}
        inert={!sidebarCollapsed ? true : undefined}
      >
        <div className="ade-sidebar-top collapsed">
          <button
            type="button"
            className="ade-icon-btn ade-sidebar-toggle-btn"
            title={t("nav.expandSidebar")}
            tabIndex={sidebarCollapsed ? 0 : -1}
            onClick={() => setSidebarCollapsed(false)}
          >
            <PanelLeftOpen size={16} />
          </button>
          <button
            type="button"
            className="ade-icon-btn primary"
            title={t("nav.newChat")}
            tabIndex={sidebarCollapsed ? 0 : -1}
            onClick={() => {
              setActiveTab("threads");
              startNewThreadDraft();
            }}
          >
            <SquarePen size={15} />
          </button>
          <button
            type="button"
            className="ade-icon-btn"
            title={`${t("nav.quickSearch")} (Ctrl+K)`}
            tabIndex={sidebarCollapsed ? 0 : -1}
            onClick={onOpenQuickSearch}
          >
            <Search size={15} />
          </button>
        </div>

        <nav className="ade-rail-icons" data-testid="sidebar-collapsed-rail">
          {railNavEntries.map((entry) => renderCollapsedRailEntry(entry))}
        </nav>

        <div className="ade-sidebar-bottom collapsed">
          <button
            type="button"
            className="ade-icon-btn"
            style={{ color: privacyEnabled ? "var(--emerald)" : "var(--text-muted)" }}
            title={privacyEnabled ? t("nav.privacyOn") : t("nav.privacyOff")}
            disabled={togglingPrivacy}
            role="switch"
            aria-checked={privacyEnabled}
            tabIndex={sidebarCollapsed ? 0 : -1}
            onClick={() => void handleTogglePrivacy()}
          >
            {privacyEnabled ? <ShieldCheck size={15} /> : <ShieldOff size={15} />}
          </button>
          <button
            type="button"
            className={`ade-icon-btn ${activeTab === "settings" || settingsModalOpen ? "active" : ""}`}
            title={t("nav.settingsAndLogs")}
            tabIndex={sidebarCollapsed ? 0 : -1}
            onClick={() => setActiveTab("settings")}
          >
            <Settings size={15} />
          </button>
          <button
            type="button"
            className="ade-icon-btn"
            title={pick("使用指南与快捷键速查 (Ctrl+/ 或 ?)", "Guide & Keyboard Shortcuts (Ctrl+/ or ?)")}
            tabIndex={sidebarCollapsed ? 0 : -1}
            onClick={() => setGuideOpen(true, "all")}
          >
            <HelpCircle size={15} />
          </button>
          <button
            type="button"
            className="ade-icon-btn"
            title={theme === "dark" ? t("nav.switchLight") : t("nav.switchDark")}
            tabIndex={sidebarCollapsed ? 0 : -1}
            onClick={onToggleTheme}
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>

      {/* Expanded Full Sidebar Layer */}
      <div
        className="ade-sidebar-expanded-layer"
        aria-hidden={sidebarCollapsed}
        inert={sidebarCollapsed ? true : undefined}
      >
        {/* 1. Compact Brand Header + Quick Create (+) + Collapse */}
        <div className="ade-sidebar-top">
          <div className="ade-brand" onClick={() => setActiveTab("threads")}>
            <span className="ade-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="26" height="26" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id={brandGradId} x1="3" y1="3" x2="61" y2="61" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#faf8f4" />
                    <stop offset="100%" stopColor="#efece5" />
                  </linearGradient>
                </defs>
                <rect x="3" y="3" width="58" height="58" rx="14.5" fill={`url(#${brandGradId})`} stroke="rgba(15,23,42,0.14)" strokeWidth="1.2" />
                <path d="M17.3 20.2L29.1 32L17.3 43.8" stroke="#111317" strokeWidth="5.6" strokeLinecap="butt" strokeLinejoin="miter" />
                <path d="M23.7 26.6A12.16 12.16 0 1 1 27.1 41.6" stroke="#111317" strokeWidth="5.6" strokeLinecap="butt" />
                <circle cx="46.7" cy="32" r="4.65" fill="#111317" />
              </svg>
            </span>
            <span className="ade-brand-title">Workflow</span>
            <span className="ade-brand-divider" aria-hidden="true" />
            <button
              type="button"
              className={`ade-brand-engine-chip mono ${overviewError ? "is-error" : ""}`}
              data-testid="sidebar-brand-engines"
              title={
                overviewError
                  ? `加载概览失败：${overviewError}（点击重试）`
                  : `${availableProviders} 个本地引擎就绪 · 点击管理引擎与环境`
              }
              onClick={(e) => {
                e.stopPropagation();
                if (overviewError) {
                  void refreshOverview();
                } else {
                  setActiveTab("settings");
                }
              }}
            >
              {overviewError ? (
                <span>重试</span>
              ) : (
                <>
                  <Cpu size={11} aria-hidden="true" />
                  <span>{availableProviders}</span>
                </>
              )}
            </button>
          </div>
          <div className="ade-top-actions">
            <button
              type="button"
              className="ade-icon-btn sm ade-top-search-btn"
              title={`${t("nav.quickSearch")} (Ctrl+K)`}
              aria-label={`${t("nav.quickSearch")} (Ctrl+K)`}
              onClick={onOpenQuickSearch}
            >
              <Search size={14} />
            </button>
            <button
              type="button"
              className="ade-icon-btn sm ade-sidebar-toggle-btn"
              title={t("nav.collapseSidebar")}
              tabIndex={sidebarCollapsed ? -1 : 0}
              onClick={() => setSidebarCollapsed(true)}
            >
              <PanelLeftClose size={14} />
            </button>
          </div>
        </div>

        {/* 2. Prominent New Conversation Primary Action */}
        <div className="ade-new-thread-wrap">
          <button
            type="button"
            className="ade-new-thread-btn"
            onClick={() => {
              setActiveTab("threads");
              startNewThreadDraft();
            }}
          >
            <SquarePen size={14} className="ade-new-thread-ico" />
            <span>{t("nav.newChat")}</span>
            <Plus size={13} className="ade-new-thread-plus" aria-hidden="true" />
          </button>
        </div>

        {/* 3. Primary Navigation */}
        <nav
          ref={sidebarNavRef}
          className={`ade-nav-section ${sidebarMode === "focus" ? "is-focus-mode" : ""}`}
          aria-label={pick("主导航", "Primary Navigation")}
          data-testid="sidebar-primary-nav"
          data-sidebar-mode={sidebarMode}
        >
          {topNavEntries.map((entry) => renderExpandedNavEntry(entry))}

          <SmoothCollapse
            open={sidebarMode === "focus" || moreNavEntries.length > 0}
            durationMs={210}
            keepMounted
            className="ade-nav-more-toggle-collapse"
          >
            <div className={`ade-nav-more-row ${moreNavEntries.length === 0 ? "is-empty" : ""}`}>
              {moreNavEntries.length > 0 ? (
                <>
                  <button
                    type="button"
                    className={`ade-nav-item ade-nav-more-toggle ${focusMoreOpen ? "is-open" : ""} ${
                      activeMoreLabel ? "is-active-child" : ""
                    }`}
                    aria-expanded={focusMoreOpen}
                    data-testid="sidebar-more-toggle"
                    onClick={() => setFocusMoreOpen((v) => !v)}
                  >
                    <LayoutGrid size={14} />
                    <span className="ade-nav-more-label">{t("nav.moreWorkbench")}</span>
                    {!focusMoreOpen && activeMoreLabel && (
                      <span className="ade-nav-more-active-pill" title={activeMoreLabel}>
                        {activeMoreLabel}
                      </span>
                    )}
                    {!focusMoreOpen && !activeMoreLabel && locksCount > 0 && (
                      <span
                        className="ade-nav-pill mono"
                        title={pick(`${locksCount} 项活跃资源锁`, `${locksCount} active resource locks`)}
                      >
                        {locksCount}
                      </span>
                    )}
                    <ChevronDown size={13} className={`ade-nav-more-chevron ${focusMoreOpen ? "is-open" : ""}`} />
                  </button>
                  <button
                    ref={customizeBtnRef}
                    type="button"
                    className={`ade-nav-more-cust-btn ${customizeOpen ? "active" : ""}`}
                    data-testid="sidebar-customize-btn"
                    aria-haspopup="dialog"
                    aria-expanded={customizeOpen}
                    title={t("nav.customizeSidebar")}
                    aria-label={t("nav.customizeSidebar")}
                    onClick={(e) => {
                      e.stopPropagation();
                      setNavCtxMenu(null);
                      setCustomizeOpen((v) => !v);
                    }}
                  >
                    <SlidersHorizontal size={12.5} />
                  </button>
                </>
              ) : (
                <button
                  ref={customizeBtnRef}
                  type="button"
                  className={`ade-nav-item ade-nav-more-toggle ade-nav-more-empty-btn ${customizeOpen ? "active" : ""}`}
                  data-testid="sidebar-customize-btn"
                  aria-haspopup="dialog"
                  aria-expanded={customizeOpen}
                  title={t("nav.customizeSidebar")}
                  aria-label={t("nav.customizeSidebar")}
                  onClick={(e) => {
                    e.stopPropagation();
                    setNavCtxMenu(null);
                    setCustomizeOpen((v) => !v);
                  }}
                >
                  <SlidersHorizontal size={13} />
                  <span className="ade-nav-more-label">{t("nav.customizeSidebar")}</span>
                </button>
              )}
            </div>
          </SmoothCollapse>

          <SmoothCollapse
            open={moreNavEntries.length > 0 && focusMoreOpen}
            durationMs={220}
            keepMounted
            className="ade-nav-more-collapse"
          >
            <div
              className="ade-nav-more-list"
              data-testid="sidebar-more-list"
            >
              {moreNavEntries.map((entry) => renderExpandedNavEntry(entry))}
            </div>
          </SmoothCollapse>
        </nav>

        {/* 4. Scrollable Middle Area: Projects/Threads + Pinned Micro-Cards */}
        <div className="ade-tree-section">
          <div className="ade-tree-scroll">
            {/* Part A: Projects & Daily Threads */}
            <div className="ade-section-head">
              <div className="ade-section-head-left">
                <span>{t("nav.projectsAndChats")}</span>
                {threadActivity.running > 0 ? (
                  <span
                    className="ade-section-live-pill is-running"
                    title={pick(`${threadActivity.running} 个会话运行中`, `${threadActivity.running} chats running`)}
                  >
                    <Loader2 size={9} className="spin" />
                    <span>{threadActivity.running} {t("nav.statusRunning")}</span>
                  </span>
                ) : threadActivity.warn > 0 ? (
                  <span
                    className="ade-section-live-pill is-warn"
                    title={pick(`${threadActivity.warn} 个会话等待确认`, `${threadActivity.warn} chats waiting approval`)}
                  >
                    <span>{threadActivity.warn} {t("nav.statusWaitingPerm")}</span>
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className="ade-mini-action"
                title={t("settings.addProjectTip")}
                onClick={handleAddProject}
              >
                <FolderPlus size={13} />
              </button>
            </div>

            <div className="ade-tree-projects-stage" data-testid="sidebar-projects-tree">

            {projects.map((proj) => {
              const pThreads = groupedThreads.byProject.get(proj.id) || [];
              const isCollapsed = !!collapsedProjects[proj.id];
              const isProjSelected = selectedProjectId === proj.id && activeTab === "threads";
              const projHasRunning = pThreads.some((t) => getThreadStatus(t).key === "running");
              const projHasWarn = !projHasRunning && pThreads.some((t) => getThreadStatus(t).key === "warn");
              const projHasOnline = !projHasRunning && !projHasWarn && pThreads.some((t) => getThreadStatus(t).key === "online");
              return (
                <div key={proj.id} className="ade-project-group">
                  <div
                    className={`ade-project-row ${isProjSelected ? "selected" : ""} ${
                      projectMenuState?.project.id === proj.id ? "menu-open" : ""
                    }`}
                    onContextMenu={(e) => {
                      if (renamingProjectId === proj.id) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setMenuState(null);
                      setProjectMenuState({
                        project: proj,
                        x: Math.min(e.clientX, window.innerWidth - 208),
                        y: Math.min(e.clientY, window.innerHeight - 220),
                      });
                    }}
                  >
                    {renamingProjectId === proj.id ? (
                      <div className="ade-project-rename-wrap">
                        <FolderGit2 size={13} className="ade-project-ico" />
                        <input
                          className="ade-thread-rename-input"
                          autoFocus
                          value={projectRenameDraft}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setProjectRenameDraft(e.target.value)}
                          onBlur={() => void handleCommitProjectRename(proj.id, proj.name)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleCommitProjectRename(proj.id, proj.name);
                            if (e.key === "Escape") setRenamingProjectId(null);
                          }}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="ade-project-toggle"
                        aria-expanded={!isCollapsed}
                        onClick={() =>
                          setCollapsedProjects((prev) => ({ ...prev, [proj.id]: !prev[proj.id] }))
                        }
                      >
                        <ChevronDown
                          size={12}
                          className={`ade-proj-chevron ${isCollapsed ? "is-collapsed" : ""}`}
                        />
                        <FolderGit2 size={13} className="ade-project-ico" />
                        <span className="ade-project-name" title={proj.path}>
                          {proj.name}
                        </span>
                        {isCollapsed && (projHasRunning || projHasWarn || projHasOnline) && (
                          <span
                            className="ade-project-live-ico"
                            title={
                              projHasRunning
                                ? "该项目下有正在运行的会话"
                                : projHasWarn
                                  ? "该项目下有等待授权的会话"
                                  : "该项目下有在线的 ACP 会话"
                            }
                          >
                            {projHasRunning ? (
                              <Loader2 size={10} className="ade-thread-spinner spin" />
                            ) : (
                              <span
                                className={`dot ${projHasWarn ? "warn" : "online"}`}
                                style={{ width: 6, height: 6 }}
                              />
                            )}
                          </span>
                        )}
                      </button>
                    )}
                    <div className="ade-project-row-actions">
                      <button
                        type="button"
                        className="ade-project-add ade-project-cfg"
                        data-testid={`sidebar-project-settings-${proj.id}`}
                        title={pick(
                          `管理「${proj.name}」的插件、技能与 MCP 配置`,
                          `Manage plugins, skills, and MCP for "${proj.name}"`
                        )}
                        aria-label={pick(`项目设置：${proj.name}`, `Project settings: ${proj.name}`)}
                        onClick={() => openProjectInSettings(proj.id)}
                      >
                        <Settings size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="ade-project-add"
                        title={pick(`在 ${proj.name} 中新建会话`, `New chat in ${proj.name}`)}
                        onClick={() => {
                          setActiveTab("threads");
                          startNewThreadDraft(proj.id);
                        }}
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>

                  <SmoothCollapse open={!isCollapsed} keepMounted durationMs={150} className="ade-proj-collapse">
                    <div className="ade-thread-list">
                      {pThreads.length === 0 ? (
                        <div className="ade-thread-empty">{t("nav.noChatsYet")}</div>
                      ) : (
                        pThreads.map((t) => renderThreadRow(t, false))
                      )}
                    </div>
                  </SmoothCollapse>
                </div>
              );
            })}

            {groupedThreads.ungrouped.length > 0 && (
              <div className="ade-project-group">
                <div className={`ade-project-row ${selectedProjectId === NO_PROJECT_ID && activeTab === "threads" ? "selected" : ""}`}>
                  <div className="ade-project-toggle" style={{ cursor: "default" }}>
                    <FolderX size={12.5} className="ade-project-ico" />
                    <span className="ade-project-name">{t("nav.noProjectChats")}</span>
                  </div>
                  <button
                    type="button"
                    className="ade-project-add"
                    title={t("nav.newChat")}
                    onClick={() => {
                      setActiveTab("threads");
                      startNewThreadDraft(NO_PROJECT_ID);
                    }}
                  >
                    <Plus size={12} />
                  </button>
                </div>
                <div className="ade-thread-list">
                  {groupedThreads.ungrouped.map((t) => renderThreadRow(t, false))}
                </div>
              </div>
            )}

            {groupedThreads.archived.length > 0 && (
              <div className="ade-project-group">
                <div className="ade-project-row">
                  <button
                    type="button"
                    className="ade-project-toggle"
                    aria-expanded={!archivedCollapsed}
                    onClick={() => setArchivedCollapsed((v) => !v)}
                  >
                    <ChevronDown
                      size={12}
                      className={`ade-proj-chevron ${archivedCollapsed ? "is-collapsed" : ""}`}
                    />
                    <Archive size={12} className="ade-project-ico" />
                    <span className="ade-project-name">{t("nav.archived")}</span>
                  </button>
                  <span className="ade-nav-count mono" style={{ marginRight: 6 }}>
                    {groupedThreads.archived.length}
                  </span>
                </div>
                <SmoothCollapse open={!archivedCollapsed} keepMounted durationMs={150} className="ade-proj-collapse">
                  <div className="ade-thread-list">
                    {groupedThreads.archived.map((t) => renderThreadRow(t, true))}
                  </div>
                </SmoothCollapse>
              </div>
            )}
            </div>

            {/* Part B: Pinned Workflows & Bots (Calm Single-Row List) */}
            {showPinnedSection && (bots.length > 0 || workflows.length > 0) && (
              <div className="ade-pin-section" data-testid="sidebar-pinned-section">
                <div className="ade-section-head ade-pin-head">
                  <button
                    type="button"
                    className="ade-pin-head-toggle"
                    aria-expanded={!pinnedSectionCollapsed}
                    onClick={() => setPinnedSectionCollapsed((v) => !v)}
                  >
                    <ChevronDown
                      size={11}
                      className={`ade-proj-chevron ${pinnedSectionCollapsed ? "is-collapsed" : ""}`}
                    />
                    <span>{t("nav.pinned")}</span>
                  </button>
                  <div className="ade-pin-head-actions" ref={pinPickerRef}>
                    <button
                      type="button"
                      className={`ade-mini-action ${pinPickerOpen ? "active" : ""}`}
                      title={pick("自定义置顶的工作流 / 自动化", "Customize pinned workflows / automations")}
                      onClick={() => setPinPickerOpen((v) => !v)}
                    >
                      <SlidersHorizontal size={12} />
                    </button>
                    {pinPickerOpen && (
                      <div className="ade-pin-picker" onClick={(e) => e.stopPropagation()}>
                        <div className="ade-pin-picker-head">
                          <span>{pick("选择置顶项", "Select pinned items")}</span>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            {customPinnedKeys !== null && (
                              <button type="button" className="ade-pin-picker-reset" onClick={resetPinnedKeys}>
                                {pick("恢复默认", "Reset defaults")}
                              </button>
                            )}
                            <button
                              type="button"
                              className="ade-mini-action"
                              aria-label={pick("关闭置顶选择器", "Close pin picker")}
                              title={pick("关闭", "Close")}
                              onClick={() => setPinPickerOpen(false)}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="ade-pin-picker-list">
                          {bots.length > 0 && (
                            <div className="ade-pin-picker-sub">{pick("自动化", "Automations")}</div>
                          )}
                          {bots.map((b) => {
                            const k = `bot:${b.id}`;
                            const checked = activePinnedKeySet.has(k);
                            return (
                              <button
                                key={k}
                                type="button"
                                className={`ade-pin-picker-item ${checked ? "checked" : ""}`}
                                onClick={() => togglePinnedKey(k)}
                              >
                                <Bot size={12} />
                                <span className="ade-pin-picker-name">{b.name}</span>
                                {checked && <Check size={12} className="ade-pin-picker-check" />}
                              </button>
                            );
                          })}
                          {workflows.length > 0 && (
                            <div className="ade-pin-picker-sub">{pick("工作流", "Workflows")}</div>
                          )}
                          {workflows.map((w) => {
                            const k = `wf:${w.id}`;
                            const checked = activePinnedKeySet.has(k);
                            return (
                              <button
                                key={k}
                                type="button"
                                className={`ade-pin-picker-item ${checked ? "checked" : ""}`}
                                onClick={() => togglePinnedKey(k)}
                              >
                                <Workflow size={12} />
                                <span className="ade-pin-picker-name">{w.name}</span>
                                {checked && <Check size={12} className="ade-pin-picker-check" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <SmoothCollapse open={!pinnedSectionCollapsed} keepMounted durationMs={150} className="ade-proj-collapse">
                  <div className="ade-pin-list">
                    {pinnedItems.length === 0 ? (
                      <div className="ade-thread-empty">
                        {pick("点击右上角按钮添加置顶项", "Click top-right button to pin items")}
                      </div>
                    ) : (
                      pinnedItems.map((entry) => {
                        if (entry.kind === "bot") {
                          const bot = entry.bot;
                          const enabled = Boolean(bot.effective_enabled ?? bot.enabled);
                          const count = botRunCounts.get(bot.id) || 0;
                          const isFocusedBot = activeTab === "bots" && focusedBotId === bot.id;
                          return (
                            <div
                              key={entry.key}
                              className={`ade-pin-row ${enabled ? "" : "is-paused"} ${isFocusedBot ? "active" : ""}`}
                              onClick={() => {
                                focusBot(bot.id);
                                setActiveTab("bots");
                              }}
                              title={pick(
                                `${bot.name}（点击定位到该哨兵卡片，右侧开关可快速启停）`,
                                `${bot.name} (click to locate sentinel, toggle switch on the right)`
                              )}
                            >
                              <span className={`ade-pin-row-ico ${enabled ? "is-on" : ""}`}>
                                {getBotIcon(bot)}
                              </span>
                              <span className="ade-pin-row-name">{bot.name}</span>
                              {count > 0 ? (
                                <span className="ade-pin-row-meta mono">
                                  {pick(`${count}次`, `${count}x`)}
                                </span>
                              ) : !enabled ? (
                                <span className="ade-pin-row-meta">{pick("已暂停", "Paused")}</span>
                              ) : null}
                              <button
                                type="button"
                                role="switch"
                                aria-checked={enabled}
                                aria-label={
                                  enabled
                                    ? pick(`暂停 ${bot.name}`, `Pause ${bot.name}`)
                                    : pick(`启用 ${bot.name}`, `Enable ${bot.name}`)
                                }
                                className={`ade-mini-switch ${enabled ? "on" : ""}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void toggleBotEnabled(bot.id, !enabled);
                                }}
                              >
                                <span className="ade-mini-switch-thumb" />
                              </button>
                            </div>
                          );
                        }

                        const wf = entry.wf;
                        const wfCount = workflowRunCounts.get(wf.id) || 0;
                        const isActiveWf = activeTab === "studio" && activeGraph?.id === wf.id;
                        return (
                          <div
                            key={entry.key}
                            className={`ade-pin-row ${isActiveWf ? "active" : ""}`}
                            onClick={() => {
                              void loadGraph(wf.id);
                              setActiveTab("studio");
                            }}
                            title={wf.description || wf.name}
                          >
                            <span className="ade-pin-row-ico">{getWorkflowIcon(wf)}</span>
                            <span className="ade-pin-row-name">{wf.name}</span>
                            <span className="ade-pin-row-meta mono">
                              {wfCount > 0
                                ? pick(`${wfCount}次`, `${wfCount}x`)
                                : pick(`${wf.steps?.length || 0}步`, `${wf.steps?.length || 0} steps`)}
                            </span>
                            <button
                              type="button"
                              className="ade-pin-play-btn"
                              title={pick(`运行「${wf.name}」`, `Run "${wf.name}"`)}
                              onClick={(e) => {
                                e.stopPropagation();
                                openLaunchModal(wf.id);
                              }}
                            >
                              <Play size={11} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </SmoothCollapse>
              </div>
            )}

            {menuState &&
              createPortal(
                <div
                  ref={menuRef}
                  className="ade-thread-menu"
                  style={{ left: menuState.x, top: menuState.y }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => {
                      const target = menuState.thread;
                      setMenuState(null);
                      setRenameDraft(target.title || "");
                      setRenamingId(target.session_id);
                    }}
                  >
                    <Pencil size={13} />
                    <span>{t("common.rename")}</span>
                  </button>
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    disabled={generatingTitleId === menuState.thread.session_id}
                    onClick={() => {
                      const target = menuState.thread;
                      setMenuState(null);
                      setGeneratingTitleId(target.session_id);
                      showToast(pick("正在让 AI 概括任务标题…", "Generating title with AI…"), "info");
                      void generateThreadTitle(target.session_id)
                        .then((next) => {
                          if (next) {
                            showToast(pick(`已生成标题：${next}`, `Generated title: ${next}`), "ok");
                          } else {
                            showToast(pick("AI 未能生成有效标题，请重试", "Could not generate title, please retry"), "error");
                          }
                        })
                        .finally(() => {
                          setGeneratingTitleId((cur) => (cur === target.session_id ? null : cur));
                        });
                    }}
                  >
                    <Sparkles size={13} />
                    <span>{generatingTitleId === menuState.thread.session_id ? pick("正在生成…", "Generating…") : t("nav.aiRename")}</span>
                  </button>
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => {
                      const pinned = togglePinThread(menuState.thread.session_id);
                      setMenuState(null);
                      showToast(pinned ? pick("已置顶会话", "Chat pinned") : pick("已取消置顶", "Chat unpinned"), "info");
                    }}
                  >
                    {groupedThreads.pinnedSet.has(menuState.thread.session_id) ? <PinOff size={13} /> : <Pin size={13} />}
                    <span>{groupedThreads.pinnedSet.has(menuState.thread.session_id) ? t("nav.unpin") : t("nav.pin")}</span>
                  </button>
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => void handleCopyThread(menuState.thread)}
                  >
                    <Copy size={13} />
                    <span>{pick("复制对话记录", "Copy Transcript")}</span>
                  </button>
                  <div className="ade-thread-menu-sep" />
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => {
                      const id = menuState.thread.session_id;
                      setMenuState(null);
                      handleToggleArchiveWithUndo(id);
                    }}
                  >
                    {groupedThreads.archivedSet.has(menuState.thread.session_id) ? (
                      <ArchiveRestore size={13} />
                    ) : (
                      <Archive size={13} />
                    )}
                    <span>{groupedThreads.archivedSet.has(menuState.thread.session_id) ? t("nav.unarchive") : t("nav.archive")}</span>
                  </button>
                  <button
                    type="button"
                    className="ade-thread-menu-item danger"
                    title={pick("删除会话（支持 5 秒内撤回）", "Delete chat (undoable within 5s)")}
                    onClick={() => {
                      const id = menuState.thread.session_id;
                      setMenuState(null);
                      handleSoftDeleteThread(id);
                    }}
                  >
                    <Trash2 size={13} />
                    <span>{t("common.delete")}</span>
                  </button>
                </div>,
                document.body
              )}

            {projectMenuState &&
              createPortal(
                <div
                  ref={projectMenuRef}
                  className="ade-thread-menu"
                  data-testid="sidebar-project-context-menu"
                  style={{ left: projectMenuState.x, top: projectMenuState.y }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => {
                      const pid = projectMenuState.project.id;
                      setProjectMenuState(null);
                      setActiveTab("threads");
                      startNewThreadDraft(pid);
                    }}
                  >
                    <Plus size={13} />
                    <span>{t("nav.newChat")}</span>
                  </button>
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => {
                      const pid = projectMenuState.project.id;
                      setProjectMenuState(null);
                      openProjectInSettings(pid);
                    }}
                  >
                    <Settings size={13} />
                    <span>{t("nav.projectSettings")}</span>
                  </button>
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => {
                      const target = projectMenuState.project;
                      setProjectMenuState(null);
                      setProjectRenameDraft(target.name || "");
                      setRenamingProjectId(target.id);
                    }}
                  >
                    <Pencil size={13} />
                    <span>{t("common.rename")}</span>
                  </button>
                  <button
                    type="button"
                    className="ade-thread-menu-item"
                    onClick={() => {
                      const path = projectMenuState.project.path;
                      setProjectMenuState(null);
                      void api
                        .revealLocalPath(path)
                        .catch((err: any) => showToast(err?.message || pick("无法打开目录", "Unable to open folder"), "error"));
                    }}
                  >
                    <FolderOpen size={13} />
                    <span>{t("nav.openFolder")}</span>
                  </button>
                  <div className="ade-thread-menu-sep" />
                  <button
                    type="button"
                    className="ade-thread-menu-item danger"
                    title={pick("仅从工作台移出，不删除本地磁盘文件", "Removes from workbench only; local files stay intact")}
                    onClick={() => {
                      const target = projectMenuState.project;
                      setProjectMenuState(null);
                      void deleteProject(target.id).then((ok) => {
                        if (ok) {
                          showToast(pick(`已将项目「${target.name}」移出工作台`, `Removed "${target.name}" from workspace`), "ok");
                        } else {
                          showToast(pick("移出项目失败", "Failed to remove project"), "error");
                        }
                      });
                    }}
                  >
                    <Trash2 size={13} />
                    <span>{t("nav.removeProject")}</span>
                  </button>
                </div>,
                document.body
              )}
          </div>
        </div>

        {/* 5. Compact System Footer: Clean Row + Utility Bar */}
        <div className="ade-sidebar-bottom">
          <div className={`ade-sys-grid ${!showFooterMemoryChip ? "is-single" : ""}`}>
            <div
              className={`ade-sys-memory-slot ${!showFooterMemoryChip ? "is-hidden" : ""}`}
              aria-hidden={!showFooterMemoryChip}
            >
              <button
                type="button"
                className={`ade-sys-chip ${activeTab === "memory" ? "active" : ""}`}
                data-testid="sidebar-footer-memory"
                tabIndex={!showFooterMemoryChip ? -1 : 0}
                onClick={() => setActiveTab("memory")}
                onContextMenu={(e) => {
                  if (memoryNavEntry) openNavContextMenu(e, memoryNavEntry);
                }}
              >
                <Brain size={13.5} />
                <span>{t("nav.memory")}</span>
              </button>
            </div>
            <button
              type="button"
              className={`ade-sys-chip ${activeTab === "settings" || settingsModalOpen ? "active" : ""}`}
              onClick={() => setActiveTab("settings")}
              title={locksCount > 0 ? pick(`设置与日志（当前有 ${locksCount} 项活跃资源锁）`, `Settings & Logs (${locksCount} active locks)`) : t("nav.settingsAndLogs")}
            >
              <Settings size={13.5} />
              <span>{t("nav.settingsAndLogs")}</span>
              {locksCount > 0 && <span className="ade-sys-badge mono">{locksCount}</span>}
            </button>
          </div>

          <div className="ade-footer-bar">
            <div className="ade-privacy-group">
              <button
                type="button"
                className={`btn btn-xs btn-ghost wf-morph-btn ade-privacy-morph ${
                  togglingPrivacy ? "is-loading" : privacyEnabled ? "is-on" : "is-off"
                }`}
                data-testid="sidebar-privacy-toggle-btn"
                disabled={togglingPrivacy}
                role="switch"
                aria-checked={privacyEnabled}
                title={privacyEnabled ? t("nav.privacyOn") : t("nav.privacyOff")}
                onClick={() => void handleTogglePrivacy()}
              >
                <span
                  className={`wf-morph-slot ${
                    !togglingPrivacy && privacyEnabled ? "is-active" : "is-hidden-above"
                  }`}
                  aria-hidden={togglingPrivacy || !privacyEnabled}
                >
                  <ShieldCheck size={13} className="ade-privacy-on-ico" />
                  <span>{t("nav.privacyShortOn")}</span>
                </span>
                <span
                  className={`wf-morph-slot ${
                    togglingPrivacy ? "is-active" : privacyEnabled ? "is-hidden-below" : "is-hidden-above"
                  }`}
                  aria-hidden={!togglingPrivacy}
                >
                  <Loader2 size={12} className="spin" />
                  <span>{pick("切换中…", "Toggling…")}</span>
                </span>
                <span
                  className={`wf-morph-slot ${
                    !togglingPrivacy && !privacyEnabled ? "is-active" : "is-hidden-below"
                  }`}
                  aria-hidden={togglingPrivacy || privacyEnabled}
                >
                  <ShieldOff size={13} />
                  <span>{t("nav.privacyShortOff")}</span>
                </span>
              </button>
              <button
                type="button"
                className={`ade-privacy-log-btn ${privacyAuditTotal > 0 ? "has-hits" : ""}`}
                data-testid="sidebar-privacy-log-btn"
                title={
                  privacyAuditTotal > 0
                    ? pick(`已保护 ${privacyAuditTotal} 次（点击查看拦截与脱敏记录）`, `${privacyAuditTotal} redactions recorded (click to view audit log)`)
                    : pick("查看隐私拦截与脱敏记录", "View privacy redaction audit log")
                }
                aria-label={pick("查看隐私拦截与脱敏记录", "View privacy redaction audit log")}
                onClick={openPrivacyLogs}
              >
                <History size={12} />
                {privacyAuditTotal > 0 && (
                  <span className="mono">{privacyAuditTotal > 99 ? "99+" : privacyAuditTotal}</span>
                )}
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 3, flexShrink: 0 }}>
              {showSidebarPerfHud && (
                <button
                  type="button"
                  className="ade-icon-btn sm"
                  data-testid="sidebar-perf-hud-btn"
                  title={
                    overviewError
                      ? pick(`连接异常：${overviewError}（点击重试）`, `Connection error: ${overviewError} (click to retry)`)
                      : pick(
                          `${health24h.statusLabel} · 最近 24h ${health24h.total24h} 次运行（点击打开性能调试面板）`,
                          `24h runs: ${health24h.total24h} · ${sseConnected ? "Live stream connected" : "Reconnecting"} (open Performance HUD)`
                        )
                  }
                  onClick={() => {
                    if (overviewError) {
                      void refreshOverview();
                      return;
                    }
                    openWindow({
                      id: "perf-hud",
                      kind: "perf",
                      title: pick("性能调试面板 (Ctrl+Shift+P)", "Performance Monitor (Ctrl+Shift+P)"),
                      runId: "",
                      w: 620,
                      h: 470,
                    });
                  }}
                  style={{ position: "relative" }}
                >
                  <Activity size={13} />
                  <span
                    style={{
                      position: "absolute",
                      top: 4,
                      right: 4,
                      width: 5,
                      height: 5,
                      borderRadius: "50%",
                      background:
                        health24h.state === "err"
                          ? "var(--danger)"
                          : health24h.state === "warn"
                          ? "var(--amber)"
                          : "var(--emerald)",
                    }}
                  />
                </button>
              )}
              <button
                type="button"
                className={`ade-icon-btn sm ${sidebarMode === "focus" ? "is-mode-focus" : ""}`}
                data-testid="sidebar-mode-quick-toggle"
                title={t("nav.toggleFocusMode")}
                aria-label={t("nav.toggleFocusMode")}
                onClick={handleToggleSidebarMode}
              >
                {sidebarMode === "focus" ? <LayoutGrid size={13.5} /> : <Focus size={13.5} />}
              </button>
              <button
                type="button"
                className="ade-icon-btn sm"
                title={pick("使用指南与快捷键速查 (Ctrl+/ 或 ?)", "Guide & Shortcuts (Ctrl+/ or ?)")}
                onClick={() => setGuideOpen(true, "all")}
              >
                <HelpCircle size={14} />
              </button>
              <button
                type="button"
                className="ade-icon-btn sm"
                title={theme === "dark" ? t("nav.switchLight") : t("nav.switchDark")}
                onClick={onToggleTheme}
              >
                {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Top-Layer Customize Workbenches Popover (Scheme 1: Pill + Eye) */}
      {customizeOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={customizePopRef}
            {...({ popover: "manual" } as Record<string, string>)}
            role="dialog"
            aria-label={t("nav.customizeSidebar")}
            data-testid="sidebar-customize-popover"
            className="ade-sidebar-cust-popover"
            style={{ left: customizePos.left, top: customizePos.top }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ade-cust-head">
              <h3 className="ade-cust-title">{t("nav.customizeSidebar")}</h3>
              <button
                type="button"
                className={`ade-cust-reset-btn ${hasCustomSidebarOverrides ? "has-changes" : ""}`}
                data-testid="sidebar-customize-reset-btn"
                disabled={!hasCustomSidebarOverrides}
                onClick={handleResetSidebarCustomization}
              >
                {t("nav.customizeReset")}
              </button>
            </div>

            <div className="ade-cust-scroll">
              <div className="ade-cust-list">
                {sidebarNavEntries
                  .filter((e) => e.kind === "builtin")
                  .map((entry) => {
                    const tab = entry.builtinId!;
                    const cur = entry.configuredPlacement;
                    const isHidden = cur === "hidden";
                    const pillLabel =
                      cur === "top"
                        ? t("nav.placeTopPill")
                        : cur === "more"
                          ? t("nav.placeMorePill")
                          : t("nav.placeHiddenPill");
                    const pillTitle =
                      cur === "top"
                        ? t("nav.placeMore")
                        : cur === "more"
                          ? t("nav.placeTop")
                          : t("nav.customizeShowTip");
                    return (
                      <div
                        key={entry.itemId}
                        className={`ade-cust-row ${isHidden ? "is-hidden" : ""}`}
                        data-testid={`sidebar-cust-row-${tab}`}
                      >
                        <div className="ade-cust-row-main">
                          <span className="ade-cust-row-ico" aria-hidden="true">
                            {renderBuiltinIcon(tab, 13)}
                          </span>
                          <div className="ade-cust-row-text">
                            <div className="ade-cust-row-name-line">
                              <span className="ade-cust-row-name" title={entry.label}>
                                {entry.label}
                              </span>
                            </div>
                            {tab === "inbox" && cur !== "top" && (
                              <span className="ade-cust-row-sub" title={t("nav.customizeInboxL2Hint")}>
                                {t("nav.customizeInboxL2Hint")}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="ade-cust-row-controls">
                          <button
                            type="button"
                            className={`ade-cust-pill is-${cur}`}
                            data-testid={`sidebar-cust-pill-${tab}`}
                            title={pillTitle}
                            aria-label={`${entry.label}: ${pillLabel}`}
                            onClick={() => {
                              if (isHidden) {
                                handleRestoreItemVisible(entry.itemId);
                              } else {
                                handleSetItemPlacement(entry.itemId, cur === "top" ? "more" : "top");
                              }
                            }}
                          >
                            {pillLabel}
                          </button>
                          <button
                            type="button"
                            className={`ade-cust-eye-btn ${isHidden ? "is-hidden" : ""}`}
                            data-testid={`sidebar-cust-eye-${tab}`}
                            aria-pressed={isHidden}
                            title={isHidden ? t("nav.customizeShowTip") : t("nav.customizeHideTip")}
                            aria-label={`${entry.label}: ${isHidden ? t("nav.customizeShowTip") : t("nav.customizeHideTip")}`}
                            onClick={() => {
                              if (isHidden) {
                                handleRestoreItemVisible(entry.itemId);
                              } else {
                                handleSetItemPlacement(entry.itemId, "hidden");
                              }
                            }}
                          >
                            {isHidden ? <EyeOff size={12.5} /> : <Eye size={12.5} />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>

              {workbenchPlugins.length > 0 && (
                <>
                  <div className="ade-cust-sep" />
                  <div className="ade-cust-list">
                    <div className="ade-cust-group-label">{t("nav.customizePlugins")}</div>
                    {sidebarNavEntries
                      .filter((e) => e.kind === "plugin" && e.pluginId && e.plugin)
                      .map((entry) => {
                        const pid = entry.pluginId!;
                        const cur = entry.configuredPlacement;
                        const isHidden = cur === "hidden";
                        const pillLabel =
                          cur === "top"
                            ? t("nav.placeTopPill")
                            : cur === "more"
                              ? t("nav.placeMorePill")
                              : t("nav.placeHiddenPill");
                        const pillTitle =
                          cur === "top"
                            ? t("nav.placeMore")
                            : cur === "more"
                              ? t("nav.placeTop")
                              : t("nav.customizeShowTip");
                        return (
                          <div
                            key={entry.itemId}
                            className={`ade-cust-row ${isHidden ? "is-hidden" : ""}`}
                            data-testid={`sidebar-cust-row-plugin-${pid}`}
                          >
                            <div className="ade-cust-row-main">
                              <span className="ade-cust-row-ico" aria-hidden="true">
                                {renderWorkbenchIcon(entry.plugin!.ui?.nav_icon, 13)}
                              </span>
                              <div className="ade-cust-row-text">
                                <div className="ade-cust-row-name-line">
                                  <span className="ade-cust-row-name" title={entry.label}>
                                    {entry.label}
                                  </span>
                                  <span className="ade-cust-plugin-tag">{t("nav.customizePluginTag")}</span>
                                </div>
                              </div>
                            </div>
                            <div className="ade-cust-row-controls">
                              <button
                                type="button"
                                className={`ade-cust-pill is-${cur}`}
                                data-testid={`sidebar-cust-pill-plugin-${pid}`}
                                title={pillTitle}
                                aria-label={`${entry.label}: ${pillLabel}`}
                                onClick={() => {
                                  if (isHidden) {
                                    handleRestoreItemVisible(entry.itemId);
                                  } else {
                                    handleSetItemPlacement(entry.itemId, cur === "top" ? "more" : "top");
                                  }
                                }}
                              >
                                {pillLabel}
                              </button>
                              <button
                                type="button"
                                className={`ade-cust-eye-btn ${isHidden ? "is-hidden" : ""}`}
                                data-testid={`sidebar-cust-eye-plugin-${pid}`}
                                aria-pressed={isHidden}
                                title={isHidden ? t("nav.customizeShowTip") : t("nav.customizeHideTip")}
                                aria-label={`${entry.label}: ${isHidden ? t("nav.customizeShowTip") : t("nav.customizeHideTip")}`}
                                onClick={() => {
                                  if (isHidden) {
                                    handleRestoreItemVisible(entry.itemId);
                                  } else {
                                    handleSetItemPlacement(entry.itemId, "hidden");
                                  }
                                }}
                              >
                                {isHidden ? <EyeOff size={12.5} /> : <Eye size={12.5} />}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </>
              )}
            </div>

            <div className="ade-cust-sep" />

            <div
              className="ade-cust-switch-row"
              onClick={handleToggleShowPinnedSection}
            >
              <span className="ade-cust-row-name">{t("nav.customizeShowPinned")}</span>
              <button
                type="button"
                role="switch"
                aria-checked={showPinnedSection}
                aria-label={t("nav.customizeShowPinned")}
                data-testid="sidebar-toggle-pinned-section"
                className={`ade-mini-switch ${showPinnedSection ? "on" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleShowPinnedSection();
                }}
              >
                <span className="ade-mini-switch-thumb" />
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Top-Layer Quick Right-Click Context Menu for Sidebar Nav Items */}
      {navCtxMenu &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={navCtxMenuRef}
            {...({ popover: "manual" } as Record<string, string>)}
            role="menu"
            aria-label={navCtxMenu.label}
            data-testid="sidebar-nav-context-menu"
            className="ade-nav-ctx-menu"
            style={{ left: navCtxMenu.x, top: navCtxMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={navCtxMenu.configuredPlacement === "top"}
              className="ade-thread-menu-item"
              data-testid="sidebar-ctx-place-top"
              onClick={() => {
                handleSetItemPlacement(navCtxMenu.itemId, "top");
                setNavCtxMenu(null);
              }}
            >
              <Pin size={13} />
              <span>{t("nav.placeTop")}</span>
              {navCtxMenu.configuredPlacement === "top" && (
                <Check size={12.5} className="ade-nav-ctx-check" />
              )}
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={navCtxMenu.configuredPlacement === "more"}
              className="ade-thread-menu-item"
              data-testid="sidebar-ctx-place-more"
              onClick={() => {
                handleSetItemPlacement(navCtxMenu.itemId, "more");
                setNavCtxMenu(null);
              }}
            >
              <LayoutGrid size={13} />
              <span>{t("nav.placeMore")}</span>
              {navCtxMenu.configuredPlacement === "more" && (
                <Check size={12.5} className="ade-nav-ctx-check" />
              )}
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={navCtxMenu.configuredPlacement === "hidden"}
              className="ade-thread-menu-item"
              data-testid="sidebar-ctx-place-hidden"
              onClick={() => {
                handleSetItemPlacement(navCtxMenu.itemId, "hidden");
                setNavCtxMenu(null);
              }}
            >
              <EyeOff size={13} />
              <span>{t("nav.placeHidden")}</span>
              {navCtxMenu.configuredPlacement === "hidden" && (
                <Check size={12.5} className="ade-nav-ctx-check" />
              )}
            </button>
            <div className="ade-thread-menu-sep" />
            <button
              type="button"
              role="menuitem"
              className="ade-thread-menu-item"
              data-testid="sidebar-ctx-open-customize"
              onClick={() => {
                setNavCtxMenu(null);
                setCustomizeOpen(true);
              }}
            >
              <SlidersHorizontal size={13} />
              <span>{t("nav.openCustomizeSidebar")}</span>
            </button>
          </div>,
          document.body
        )}
    </aside>
  );
};
