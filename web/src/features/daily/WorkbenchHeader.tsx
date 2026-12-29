import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Brain,
  Check,
  Edit3,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
} from "lucide-react";
import { api } from "../../api/client";
import { OrchestratorProfileIcon } from "../../utils/orchestratorIcons";
import { BranchWorktreePopover } from "../../components/BranchWorktreePopover";
import { MorphActionButton, type MorphButtonStatus } from "../../components/MorphActionButton";
import { openPluginFloatingWindow } from "../../components/PluginDockBar";
import { renderPluginIcon } from "../../components/PluginMiniWidget";
import { ProjectPickerPopover } from "../../components/ProjectPickerPopover";
import { SelectPopover } from "../../components/SelectPopover";
import { SessionOverviewPopover } from "../../components/SessionOverviewPopover";
import { makePluginWorkbenchTab, useGraphStore } from "../../stores/graphStore";
import {
  resolveHeaderVisible,
  resolvePluginHeaderAction,
  usePluginUiStore,
} from "../../stores/pluginUiStore";
import { useRunStore } from "../../stores/runStore";
import { NO_PROJECT_ID } from "../../stores/workbenchStore";
import { useWindowStore } from "../../stores/windowStore";
import {
  getHomeLayoutOptions,
  saveUiPrefs,
  type ChatWidthPreset,
  type HomeLayoutPreset,
  type TraceDisplayMode,
} from "../../utils/uiPrefs";
import { localizeOrchestratorProfile, useI18n } from "../../i18n";
import type {
  BackgroundTaskItem,
  DelegationItem,
  OrchestratorProfile,
  PluginInfo,
  ProjectInfo,
  SupervisorSessionDetail,
} from "../../types";

export interface WorkbenchHeaderProps {
  activeThreadId: string | null;
  detail: SupervisorSessionDetail | null;
  setDetail: React.Dispatch<React.SetStateAction<SupervisorSessionDetail | null>>;
  turning: boolean;
  isLive: boolean;
  connecting: boolean;
  projects: ProjectInfo[];
  activeProject: ProjectInfo | null;
  currentBranch?: string;
  useWorktreeForNew: boolean;
  setUseWorktreeForNew: (v: boolean) => void;
  onBranchChanged: () => void;
  onSwitchWorktree: (opts: {
    worktree_path?: string | null;
    create_worktree_task?: string;
  }) => Promise<void>;
  setSelectedProjectId: (id: string) => void;
  onPickNewProjectFolder: () => void;
  onRenameThread: (sessionId: string, title: string) => Promise<boolean>;
  onResume: () => void;
  runningQa: string | null;
  onRunQuickAction: (actionId: string, label: string) => void;
  orchProfiles: OrchestratorProfile[];
  orchProfileId: string;
  setOrchProfileId: (id: string) => void;
  messagesCount: number;
  extractStatus: MorphButtonStatus;
  extractingMemory: boolean;
  onExtractMemory: () => void;
  chatWidth: ChatWidthPreset;
  setChatWidth: (w: ChatWidthPreset) => void;
  homeLayout: HomeLayoutPreset;
  setHomeLayout: (layout: HomeLayoutPreset) => void;
  traceDisplayMode: TraceDisplayMode;
  setTraceDisplayMode: (mode: TraceDisplayMode) => void;
  diffFilesCount: number;
  hasQaOutput: boolean;
  drawerOpen: boolean;
  drawerTab: "diff" | "actions";
  setDrawerOpen: (open: boolean) => void;
  setDrawerTab: (tab: "diff" | "actions") => void;
  terminalOpen: boolean;
  onToggleTerminal: () => void;
  overviewOpen: boolean;
  onOverviewOpenChange: (open: boolean) => void;
  bgTasks: BackgroundTaskItem[];
  onSelectBgTask: (taskId: string) => void;
  onStopBgTask: (taskId: string) => Promise<void>;
  onRemoveBgTask: (taskId: string) => Promise<void>;
  onClearFinishedBgTasks: (sessionId?: string) => Promise<void>;
  delegations: DelegationItem[];
  activeSubSessionId: string | null;
  onOpenSubSession: (dlg: DelegationItem) => void;
  onStopDelegation: (dlg: DelegationItem) => Promise<void>;
  swarmBoardsCount?: number;
  swarmBoardActiveCount?: number;
  isSwarmProfile?: boolean;
  swarmBoardOpen?: boolean;
  onOpenSwarmBoard?: (tab?: "overview" | "graph" | "board" | "roster") => void;
  onCloseSwarmBoard?: () => void;
  activePluginSplitId?: string | null;
  onTogglePluginSplit?: (plugin: PluginInfo) => void;
  showToast: (msg: string, tone?: "ok" | "error" | "info") => void;
}

function renderWidthGlyph(preset: ChatWidthPreset, size = 14) {
  const barX = preset === "narrow" ? 4.5 : preset === "standard" ? 3 : 1.5;
  const barW = preset === "narrow" ? 5 : preset === "standard" ? 8 : 11;
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path
        d="M1.25 2.5V11.5M12.75 2.5V11.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity={preset === "wide" ? 0.35 : 0.45}
      />
      <rect x={barX} y="3.2" width={barW} height="1.5" rx="0.75" fill="currentColor" />
      <rect x={barX} y="6.25" width={barW} height="1.5" rx="0.75" fill="currentColor" />
      <rect
        x={barX}
        y="9.3"
        width={Math.max(3.5, barW * 0.72)}
        height="1.5"
        rx="0.75"
        fill="currentColor"
        opacity="0.75"
      />
    </svg>
  );
}

function shortOrchLabel(name: string): string {
  const clean = name.replace(/[（(][^）)]*[）)]/g, "").trim();
  return clean || name;
}

export const WorkbenchHeader: React.FC<WorkbenchHeaderProps> = ({
  activeThreadId,
  detail,
  setDetail,
  turning,
  isLive,
  connecting,
  projects,
  activeProject,
  currentBranch,
  useWorktreeForNew,
  setUseWorktreeForNew,
  onBranchChanged,
  onSwitchWorktree,
  setSelectedProjectId,
  onPickNewProjectFolder,
  onRenameThread,
  onResume,
  runningQa,
  onRunQuickAction,
  orchProfiles,
  orchProfileId,
  setOrchProfileId,
  messagesCount,
  extractStatus,
  extractingMemory,
  onExtractMemory,
  chatWidth,
  setChatWidth,
  homeLayout,
  setHomeLayout,
  traceDisplayMode,
  setTraceDisplayMode,
  diffFilesCount,
  hasQaOutput,
  drawerOpen,
  drawerTab,
  setDrawerOpen,
  setDrawerTab,
  terminalOpen,
  onToggleTerminal,
  overviewOpen,
  onOverviewOpenChange,
  bgTasks,
  onSelectBgTask,
  onStopBgTask,
  onRemoveBgTask,
  onClearFinishedBgTasks,
  delegations,
  activeSubSessionId,
  onOpenSubSession,
  onStopDelegation,
  swarmBoardsCount = 0,
  swarmBoardActiveCount = 0,
  isSwarmProfile = false,
  swarmBoardOpen = false,
  onOpenSwarmBoard,
  onCloseSwarmBoard,
  activePluginSplitId = null,
  onTogglePluginSplit,
  showToast,
}) => {
  const { locale, t, pick } = useI18n();
  const homeLayoutOptions = getHomeLayoutOptions(locale);
  const overview = useRunStore((s) => s.overview);
  const activeTab = useGraphStore((s) => s.activeTab);
  const setActiveTab = useGraphStore((s) => s.setActiveTab);
  const headerVisible = usePluginUiStore((s) => s.headerVisible);
  const openDockPopoverId = usePluginUiStore((s) => s.openDockPopoverId);
  const setOpenDockPopoverId = usePluginUiStore((s) => s.setOpenDockPopoverId);
  const togglePluginSplitPane = usePluginUiStore((s) => s.togglePluginSplitPane);
  const openWindows = useWindowStore((s) => s.windows);
  const focusWindow = useWindowStore((s) => s.focusWindow);

  const headerPlugins = useMemo(() => {
    const list = (overview?.plugins || []) as PluginInfo[];
    return list
      .filter((p) => resolveHeaderVisible(p, headerVisible))
      .sort((a, b) => {
        const ao = typeof a.ui?.header_order === "number" ? a.ui.header_order : 100;
        const bo = typeof b.ui?.header_order === "number" ? b.ui.header_order : 100;
        if (ao !== bo) return ao - bo;
        return (a.label || a.tool_id || "").localeCompare(b.label || b.tool_id || "");
      });
  }, [overview?.plugins, headerVisible]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [widthMenuOpen, setWidthMenuOpen] = useState(false);
  const [widthHoverPill, setWidthHoverPill] = useState<{ y: number; h: number; visible: boolean; instant: boolean }>({
    y: 0,
    h: 32,
    visible: false,
    instant: true,
  });
  const widthMenuRef = useRef<HTMLDivElement | null>(null);
  const [reconnectPhase, setReconnectPhase] = useState<"idle" | "done" | "exiting">("idle");
  const prevThreadLiveRef = useRef<{ id: string | null; isLive: boolean }>({
    id: activeThreadId,
    isLive,
  });

  useEffect(() => {
    setEditingTitle(false);
    setWidthMenuOpen(false);
    setReconnectPhase("idle");
    prevThreadLiveRef.current = { id: activeThreadId, isLive };
  }, [activeThreadId]);

  useEffect(() => {
    const prev = prevThreadLiveRef.current;
    prevThreadLiveRef.current = { id: activeThreadId, isLive };
    if (!activeThreadId || prev.id !== activeThreadId) return;
    if (!prev.isLive && isLive) {
      setReconnectPhase("done");
      const tFade = window.setTimeout(() => setReconnectPhase("exiting"), 950);
      const tEnd = window.setTimeout(() => setReconnectPhase("idle"), 1200);
      return () => {
        window.clearTimeout(tFade);
        window.clearTimeout(tEnd);
      };
    }
    if (!isLive && reconnectPhase !== "idle") {
      setReconnectPhase("idle");
    }
  }, [activeThreadId, isLive]);

  useEffect(() => {
    if (!widthMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (widthMenuRef.current && !widthMenuRef.current.contains(e.target as Node)) {
        setWidthMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setWidthMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [widthMenuOpen]);

  const handleSelectChatWidth = (nextWidth: ChatWidthPreset) => {
    setChatWidth(nextWidth);
    saveUiPrefs({ chatWidth: nextWidth });
    setWidthMenuOpen(false);
  };

  const handleSelectHomeLayout = (nextLayout: HomeLayoutPreset, label: string) => {
    setHomeLayout(nextLayout);
    saveUiPrefs({ homeLayout: nextLayout });
    setWidthMenuOpen(false);
    showToast(pick(`已切换新会话布局：${label}`, `Home layout switched to ${label}`), "ok");
  };

  const handleSelectTraceDisplayMode = (nextMode: TraceDisplayMode, label: string) => {
    setTraceDisplayMode(nextMode);
    saveUiPrefs({ traceDisplayMode: nextMode });
    setWidthMenuOpen(false);
    showToast(pick(`已切换执行过程风格：${label}`, `Trace style switched to ${label}`), "ok");
  };

  return (
    <header className="ade-header">
      <div className="ade-header-left">
        {activeThreadId && detail ? (
          editingTitle ? (
            <form
              className="ade-title-form"
              onSubmit={(e) => {
                e.preventDefault();
                const clean = titleDraft.trim();
                if (clean && clean !== detail.title) {
                  void onRenameThread(activeThreadId, clean).then((ok) => {
                    if (ok) {
                      setDetail((d) => (d ? { ...d, title: clean } : d));
                      showToast(pick("已重命名会话", "Chat renamed"), "ok");
                    }
                  });
                }
                setEditingTitle(false);
              }}
            >
              <span className="ade-title-sizer" aria-hidden="true">
                {titleDraft || detail.title || pick("日常会话", "Chat")}
              </span>
              <input
                className="ade-title-input"
                autoFocus
                size={1}
                aria-label={pick("重命名会话标题", "Rename chat title")}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setTitleDraft(detail.title || "");
                    setEditingTitle(false);
                  }
                }}
                onBlur={() => setEditingTitle(false)}
              />
            </form>
          ) : (
            <button
              type="button"
              className="ade-thread-heading"
              title={pick("点击重命名会话", "Click to rename chat")}
              onClick={() => {
                setTitleDraft(detail.title || "");
                setEditingTitle(true);
              }}
            >
              {turning && (
                <Loader2
                  size={12}
                  className="spin"
                  style={{ color: "var(--accent)", flexShrink: 0 }}
                  aria-label={pick("运行中", "Running")}
                />
              )}
              <span className="ade-thread-heading-text">{detail.title || pick("日常会话", "Chat")}</span>
              <Edit3 size={12} className="ade-heading-edit-ico" />
            </button>
          )
        ) : (
          <div className="ade-new-head">
            <ProjectPickerPopover
              size="xs"
              preferDirection="down"
              style={{ maxWidth: 230 }}
              projects={projects}
              selectedProjectId={activeProject?.id || NO_PROJECT_ID}
              onSelectProject={(val) => setSelectedProjectId(val)}
              onPickNewFolder={onPickNewProjectFolder}
            />
          </div>
        )}

        {(activeProject || (activeThreadId && detail)) && (
          <div className="ade-header-meta">
            {activeProject && activeProject.is_git && (
              <BranchWorktreePopover
                activeProject={activeProject}
                activeThreadId={activeThreadId}
                activeWorktreePath={detail?.worktree_path}
                currentBranch={currentBranch}
                turning={turning}
                useWorktreeForNew={useWorktreeForNew}
                setUseWorktreeForNew={setUseWorktreeForNew}
                onBranchChanged={onBranchChanged}
                onSwitchWorktree={onSwitchWorktree}
                showToast={showToast}
              />
            )}

            {activeThreadId && detail && (!isLive || reconnectPhase !== "idle") && (() => {
              const isDone = reconnectPhase === "done" || reconnectPhase === "exiting";
              const isConnecting = !isDone && connecting;
              const isDormant = !isDone && !isConnecting;
              const phaseClass = isDone
                ? reconnectPhase === "exiting"
                  ? "is-done is-exiting"
                  : "is-done"
                : isConnecting
                  ? "is-connecting"
                  : "is-dormant";
              return (
                <button
                  type="button"
                  className={`wf-morph-btn ade-reconnect-orb ${phaseClass}`}
                  data-testid="header-reconnect-orb"
                  title={
                    isDone
                      ? pick("已恢复实时连接", "Live connection restored")
                      : isConnecting
                        ? pick("正在恢复会话连接…", "Reconnecting session…")
                        : pick("会话连接已休眠，点击恢复连接", "Session connection idle, click to reconnect")
                  }
                  aria-label={
                    isDone
                      ? pick("已恢复实时连接", "Live connection restored")
                      : isConnecting
                        ? pick("正在恢复连接", "Reconnecting")
                        : pick("恢复会话连接", "Reconnect session")
                  }
                  disabled={isConnecting || isDone}
                  onClick={onResume}
                >
                  <span
                    className={`wf-morph-slot ${isDormant ? "is-active" : "is-hidden-above"}`}
                    aria-hidden={!isDormant}
                  >
                    <RefreshCw size={12} strokeWidth={2} />
                  </span>
                  <span
                    className={`wf-morph-slot ${
                      isConnecting
                        ? "is-active"
                        : isDone
                          ? "is-hidden-above"
                          : "is-hidden-below"
                    }`}
                    aria-hidden={!isConnecting}
                  >
                    <Loader2 size={12.5} className="spin" />
                  </span>
                  <span
                    className={`wf-morph-slot ${isDone ? "is-active" : "is-hidden-below"}`}
                    aria-hidden={!isDone}
                  >
                    <svg
                      width="12.5"
                      height="12.5"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        className="wf-morph-check-path"
                        d="M3.2 8.4L6.5 11.6L12.8 4.8"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </button>
              );
            })()}
          </div>
        )}
      </div>

      <div className="ade-header-right">
        {activeThreadId && orchProfiles.length > 0 && (() => {
          const curProf = orchProfiles.find((p) => p.id === orchProfileId);
          const curLoc = curProf
            ? localizeOrchestratorProfile(curProf, locale)
            : { shortName: shortOrchLabel(orchProfileId) };
          return (
            <SelectPopover
              size="xs"
              preferDirection="down"
              minMenuWidth={280}
              maxMenuWidth={380}
              ariaLabel={pick("切换模型编排模式", "Switch orchestration profile")}
              leadingIcon={
                <OrchestratorProfileIcon
                  icon={curProf?.icon}
                  mode={curProf?.mode}
                  size={12.5}
                  className="ade-header-orch-ico"
                />
              }
              className={`ade-header-orch ${orchProfileId !== "single" ? "is-multi" : ""}`}
              title={pick(
                `编排模式：${curLoc.shortName} · 点击切换当前会话的多 ACP 模型编排`,
                `Orchestration: ${curLoc.shortName} · Click to switch multi-ACP profile`
              )}
              value={orchProfileId}
              options={orchProfiles.map((p) => {
                const loc = localizeOrchestratorProfile(p, locale);
                return {
                  value: p.id,
                  label: loc.name,
                  shortLabel: loc.shortName,
                  subtitle: loc.description,
                  icon: <OrchestratorProfileIcon icon={p.icon} mode={p.mode} size={13} />,
                };
              })}
              onChange={(val) => {
                setOrchProfileId(val);
                const nextProf = orchProfiles.find((p) => p.id === val);
                const nextShort = nextProf
                  ? localizeOrchestratorProfile(nextProf, locale).shortName
                  : shortOrchLabel(val);
                void api
                  .setSessionOrchestratorProfile(activeThreadId, val)
                  .then(() =>
                    showToast(
                      pick(`已切换编排模式：${nextShort}`, `Switched orchestration: ${nextShort}`),
                      "ok"
                    )
                  )
                  .catch(() => {});
              }}
            />
          );
        })()}

        {activeThreadId && messagesCount >= 2 && (
          <MorphActionButton
            status={extractStatus}
            idleLabel={pick("提炼记忆", "Extract Memory")}
            loadingLabel={pick("提炼中…", "Extracting…")}
            doneLabel={pick("已提炼", "Extracted")}
            idleIcon={<Brain size={13} />}
            className="btn btn-xs btn-ghost ade-header-extract-btn"
            title={pick("从当前会话提炼长期记忆与阶段摘要到记忆库", "Extract long-term memories from this chat")}
            disabled={extractingMemory}
            onClick={onExtractMemory}
          />
        )}

        <span className="ade-header-sep" aria-hidden="true" />

        <SessionOverviewPopover
          open={overviewOpen}
          onOpenChange={(nextOpen) => {
            if (nextOpen) setWidthMenuOpen(false);
            onOverviewOpenChange(nextOpen);
          }}
          activeThreadId={activeThreadId}
          activeProject={activeProject}
          diffFilesCount={diffFilesCount}
          terminalOpen={terminalOpen}
          onOpenDiffDrawer={() => {
            setDrawerTab("diff");
            setDrawerOpen(true);
          }}
          onToggleTerminal={onToggleTerminal}
          runningQa={runningQa}
          onRunQuickAction={(id, label) => {
            setDrawerTab("actions");
            setDrawerOpen(true);
            onRunQuickAction(id, label);
          }}
          delegations={delegations}
          activeSubSessionId={activeSubSessionId}
          onOpenSubSession={onOpenSubSession}
          onStopDelegation={onStopDelegation}
          bgTasks={bgTasks}
          onSelectBgTask={onSelectBgTask}
          onStopBgTask={onStopBgTask}
          onRemoveBgTask={onRemoveBgTask}
          onClearFinishedBgTasks={onClearFinishedBgTasks}
        />

        <div className="ade-width-menu-wrap" ref={widthMenuRef}>
          <button
            type="button"
            className={`btn btn-xs btn-ghost ade-width-trigger ${widthMenuOpen ? "ade-header-toggle-active" : ""}`}
            aria-haspopup="menu"
            aria-expanded={widthMenuOpen}
            aria-label={t("appearance.chatWidth")}
            data-testid="chat-width-selector"
            title={pick(
              `页面排版：${chatWidth === "narrow" ? "窄屏精读" : chatWidth === "wide" ? "宽屏展示" : "标准宽度"} · 新会话布局：${homeLayoutOptions.find((o) => o.id === homeLayout)?.label || "经典居中"}（点击切换）`,
              `Width: ${chatWidth} · Home layout: ${homeLayoutOptions.find((o) => o.id === homeLayout)?.label || "Classic"}`
            )}
            onClick={() => {
              setWidthHoverPill((prev) => ({ ...prev, visible: false, instant: true }));
              setWidthMenuOpen((v) => !v);
            }}
          >
            {renderWidthGlyph(chatWidth, 14)}
          </button>
          {widthMenuOpen && (
            <div className="ade-width-popover" role="menu" aria-label={t("appearance.chatWidth")}>
              <div className="ade-width-popover-head">{pick("阅读宽度", "Reading Width")}</div>
              <div
                className="ade-width-popover-list"
                onMouseLeave={() => setWidthHoverPill((prev) => ({ ...prev, visible: false }))}
              >
                <span
                  aria-hidden="true"
                  className={`ade-width-hover-pill ${widthHoverPill.instant ? "is-instant" : ""}`}
                  style={{
                    opacity: widthHoverPill.visible ? 1 : 0,
                    height: widthHoverPill.h,
                    transform: `translate3d(0, ${widthHoverPill.y}px, 0)`,
                  }}
                />
                {([
                  { id: "narrow" as ChatWidthPreset, label: pick("窄屏精读", "Narrow") },
                  { id: "standard" as ChatWidthPreset, label: pick("标准宽度", "Standard") },
                  { id: "wide" as ChatWidthPreset, label: pick("宽屏展示", "Wide") },
                ]).map((opt) => {
                  const active = chatWidth === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      data-testid={`chat-width-${opt.id}`}
                      className={`ade-width-popover-item ${active ? "active" : ""}`}
                      onMouseEnter={(e) => {
                        const el = e.currentTarget;
                        setWidthHoverPill((prev) => ({
                          y: el.offsetTop,
                          h: el.offsetHeight,
                          visible: true,
                          instant: !prev.visible,
                        }));
                      }}
                      onClick={() => handleSelectChatWidth(opt.id)}
                    >
                      <span className="ade-width-popover-ico">{renderWidthGlyph(opt.id, 14)}</span>
                      <span className="ade-width-popover-label">{opt.label}</span>
                      <span className="ade-width-popover-check">
                        {active ? <Check size={12} /> : null}
                      </span>
                    </button>
                  );
                })}
                <div className="ade-width-popover-sep" role="separator" />
                <div className="ade-width-popover-subhead">{pick("新会话布局", "Home Layout")}</div>
                {homeLayoutOptions.map((opt) => {
                  const active = homeLayout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      data-testid={`header-home-layout-${opt.id}`}
                      className={`ade-width-popover-item ${active ? "active" : ""}`}
                      onMouseEnter={(e) => {
                        const el = e.currentTarget;
                        setWidthHoverPill((prev) => ({
                          y: el.offsetTop,
                          h: el.offsetHeight,
                          visible: true,
                          instant: !prev.visible,
                        }));
                      }}
                      onClick={() => handleSelectHomeLayout(opt.id, opt.label)}
                    >
                      <span className="ade-width-popover-label">{opt.label}</span>
                      <span className="ade-width-popover-meta">
                        {opt.id === "antigravity"
                          ? pick("底舱", "Dock")
                          : opt.id === "codex"
                          ? pick("看板", "Board")
                          : opt.id === "docked"
                          ? pick("极简", "Minimal")
                          : pick("居中", "Center")}
                      </span>
                      <span className="ade-width-popover-check">
                        {active ? <Check size={12} /> : null}
                      </span>
                    </button>
                  );
                })}
                <div className="ade-width-popover-sep" role="separator" />
                <div className="ade-width-popover-subhead">{t("appearance.traceMode")}</div>
                {([
                  {
                    id: "segmented" as TraceDisplayMode,
                    label: t("appearance.traceSegmented"),
                    meta: pick("流式", "Flow"),
                  },
                  {
                    id: "unified" as TraceDisplayMode,
                    label: t("appearance.traceUnified"),
                    meta: pick("聚合", "Fold"),
                  },
                ]).map((opt) => {
                  const active = traceDisplayMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      data-testid={`header-trace-mode-${opt.id}`}
                      className={`ade-width-popover-item ${active ? "active" : ""}`}
                      onMouseEnter={(e) => {
                        const el = e.currentTarget;
                        setWidthHoverPill((prev) => ({
                          y: el.offsetTop,
                          h: el.offsetHeight,
                          visible: true,
                          instant: !prev.visible,
                        }));
                      }}
                      onClick={() => handleSelectTraceDisplayMode(opt.id, opt.label)}
                    >
                      <span className="ade-width-popover-label">{opt.label}</span>
                      <span className="ade-width-popover-meta">{opt.meta}</span>
                      <span className="ade-width-popover-check">
                        {active ? <Check size={12} /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {headerPlugins.map((p) => {
          const pid = p.tool_id || p.id || "";
          const action = resolvePluginHeaderAction(p);
          const win = openWindows.find((w) => w.id === `plugin-console-${pid}`);
          const isActive =
            action === "split_pane"
              ? activePluginSplitId === pid
              : action === "floating"
                ? Boolean(win && !win.minimized)
                : action === "popover"
                  ? openDockPopoverId === pid
                  : activeTab === makePluginWorkbenchTab(pid);
          const label =
            (p.ui?.header_label || "").trim() ||
            (p.ui?.split_pane_title || "").trim() ||
            (p.label || "").trim() ||
            pid;
          const iconName = p.ui?.header_icon || p.ui?.nav_icon;
          return (
            <button
              key={pid}
              type="button"
              className={`btn btn-xs btn-ghost ade-header-icon-btn ${
                isActive ? "ade-header-toggle-active is-active" : ""
              }`}
              data-testid={`header-plugin-btn-${pid}`}
              aria-pressed={isActive}
              aria-label={label}
              title={label}
              onClick={() => {
                if (action === "split_pane") {
                  if (onTogglePluginSplit) {
                    onTogglePluginSplit(p);
                  } else {
                    togglePluginSplitPane(pid);
                  }
                  return;
                }
                if (action === "floating") {
                  if (win) {
                    focusWindow(win.id);
                  } else {
                    openPluginFloatingWindow(p);
                  }
                  return;
                }
                if (action === "popover") {
                  setOpenDockPopoverId(openDockPopoverId === pid ? null : pid);
                  return;
                }
                setActiveTab(makePluginWorkbenchTab(pid));
              }}
            >
              {renderPluginIcon(iconName, pid, 14)}
            </button>
          );
        })}

        {onOpenSwarmBoard &&
          (orchProfileId !== "single" ||
            isSwarmProfile ||
            swarmBoardsCount > 0 ||
            swarmBoardOpen ||
            bgTasks.length > 0 ||
            delegations.length > 0) && (() => {
            const runningBgCount = bgTasks.filter((t) => t.status === "running").length;
            const badgeCount =
              isSwarmProfile && swarmBoardActiveCount > 0
                ? swarmBoardActiveCount
                : runningBgCount > 0
                  ? runningBgCount
                  : 0;
            const targetTab = isSwarmProfile && swarmBoardsCount > 0 ? "graph" : "overview";
            const tooltip = swarmBoardOpen
              ? pick("关闭右侧协作分栏", "Close collaboration split pane")
              : isSwarmProfile
                ? pick("打开编排总视图 / 蜂群分栏", "Open SwarmBoard & overview split pane")
                : pick("打开编排总视图 / 协作分栏", "Open orchestration overview split pane");
            return (
              <button
                type="button"
                className={`btn btn-xs btn-ghost ade-header-icon-btn ade-header-swarm-btn ${
                  swarmBoardOpen ? "ade-header-toggle-active is-active" : ""
                }`}
                data-testid="header-swarm-board-btn"
                aria-pressed={swarmBoardOpen}
                aria-label={tooltip}
                title={tooltip}
                onClick={() => {
                  if (swarmBoardOpen && onCloseSwarmBoard) {
                    onCloseSwarmBoard();
                  } else {
                    onOpenSwarmBoard(targetTab);
                  }
                }}
              >
                {swarmBoardOpen ? (
                  <PanelRightClose size={14} strokeWidth={1.85} aria-hidden="true" />
                ) : (
                  <PanelRightOpen size={14} strokeWidth={1.85} aria-hidden="true" />
                )}
                {badgeCount > 0 && (
                  <span className="ade-header-swarm-badge mono" aria-hidden="true">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })()}

        {(activeProject?.is_git || diffFilesCount > 0 || hasQaOutput) && (
          <button
            type="button"
            className={`btn btn-xs ade-header-drawer-btn ${drawerOpen ? "ade-header-toggle-active" : ""}`}
            title={pick("查看 Git 变更与工作分支 (Ctrl+Shift+D)", "Git Changes & Branches (Ctrl+Shift+D)")}
            onClick={() => {
              React.startTransition(() => {
                if (!drawerOpen && drawerTab === "actions" && !hasQaOutput) setDrawerTab("diff");
                setDrawerOpen(!drawerOpen);
              });
            }}
          >
            {drawerOpen ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
            <span>{t("daily.openChanges")}</span>
            {diffFilesCount > 0 && (
              <span className="ade-diff-badge mono">{diffFilesCount}</span>
            )}
          </button>
        )}
      </div>
    </header>
  );
};
