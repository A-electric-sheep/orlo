import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  CircleDot,
  ExternalLink,
  Eye,
  Globe,
  Maximize2,
  Minimize2,
  Minus,
  PanelRightOpen,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  SquareTerminal,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useRunStore } from "../stores/runStore";
import { resolveSplitPaneEnabled, usePluginUiStore } from "../stores/pluginUiStore";
import { useWindowStore, type FloatingWindowItem } from "../stores/windowStore";
import { AcpTerminalWindow } from "./AcpTerminalWindow";
import { ArtifactPreviewPane } from "./ArtifactPreviewPane";
import { GateReviewWindow } from "./GateReviewWindow";
import { PerformanceWindow } from "./PerformanceWindow";
import {
  hasNativePluginRenderer,
  NativePluginView,
  PluginGlyph,
  resolvePluginIframeUrl,
} from "./PluginMiniWidget";
import { DshPluginHost, type SplitPaneRuntimeBridge } from "./DshPluginHost";
import {
  clearFloatingEscapeHandled,
  markFloatingEscapeHandled,
  resolveFloatingLayerPromotion,
  shouldFloatingLayerHandleEscape,
} from "../utils/floatingLayer";

function findTopmostOpenDialog(): HTMLDialogElement | null {
  if (typeof document === "undefined") return null;
  const dialogs = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
  for (let i = dialogs.length - 1; i >= 0; i--) {
    const dlg = dialogs[i];
    if (dlg.isConnected && dlg.open) return dlg;
  }
  return null;
}

function hasFloatingOverlayOcclusion(winId: string, winZ: number, minimized: boolean): boolean {
  if (minimized) return true;
  if (typeof document === "undefined") return false;
  if (document.querySelector("dialog[open]")) return true;
  const openPopovers = document.querySelectorAll("[popover]:popover-open");
  for (const el of openPopovers) {
    if (
      !el.classList.contains("wf-toast-stack") &&
      !el.classList.contains("ade-thread-hover-card")
    ) {
      return true;
    }
  }
  const wins = useWindowStore.getState().windows;
  return wins.some((w) => w.id !== winId && !w.minimized && w.z > winZ);
}

const PluginConsoleWindow: React.FC<{
  win: FloatingWindowItem;
  pluginId?: string;
  url?: string;
  title: string;
  onToggleMaximize: () => void;
  onClose: () => void;
}> = ({ win, pluginId, url, title, onToggleMaximize, onClose }) => {
  const overview = useRunStore((s) => s.overview);
  const showToast = useRunStore((s) => s.showToast);
  const saved = usePluginUiStore((s) => (pluginId ? s.windowRects[pluginId] : undefined));
  const saveWindowRect = usePluginUiStore((s) => s.saveWindowRect);

  const plugin = (overview?.plugins || []).find((p) => (p.tool_id || p.id) === pluginId) || null;
  const hasDshBundle = Boolean(plugin?.has_client_bundle && pluginId);
  const canNative = hasDshBundle || hasNativePluginRenderer(plugin);

  const [zoom, setZoom] = useState(saved?.zoom ?? 0.9);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewMode, setViewMode] = useState<"native" | "web">(
    saved?.viewMode ? saved.viewMode : canNative && !url ? "native" : canNative ? "native" : "web"
  );
  const [overlayOccluded, setOverlayOccluded] = useState<boolean>(() =>
    hasFloatingOverlayOcclusion(win.id, win.z, win.minimized)
  );

  useEffect(() => {
    if (!hasDshBundle || !plugin?.has_embedded_webview || typeof document === "undefined") {
      setOverlayOccluded(Boolean(win.minimized));
      return;
    }
    let rafId = 0;
    const syncOccluded = () => {
      const next = hasFloatingOverlayOcclusion(win.id, win.z, win.minimized);
      setOverlayOccluded((prev) => (prev === next ? prev : next));
    };
    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncOccluded);
    };
    const unsubWins = useWindowStore.subscribe(schedule);
    document.addEventListener("toggle", schedule, true);
    document.addEventListener("close", schedule, true);
    syncOccluded();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      unsubWins();
      document.removeEventListener("toggle", schedule, true);
      document.removeEventListener("close", schedule, true);
    };
  }, [hasDshBundle, plugin?.has_embedded_webview, win.id, win.z, win.minimized]);

  const floatingSurfaceRuntime = React.useMemo<SplitPaneRuntimeBridge>(
    () => ({
      surface: "floating",
      surfaceRectKey: `${win.x},${win.y},${win.w},${win.h},${win.maximized ? 1 : 0},${win.minimized ? 1 : 0}`,
      layoutMode: win.maximized ? "full" : "split",
      aiTurning: false,
      overlayOccluded,
      closing: false,
      onToggleLayout: onToggleMaximize,
      onClose,
    }),
    [win.x, win.y, win.w, win.h, win.maximized, win.minimized, overlayOccluded, onToggleMaximize, onClose]
  );

  const updateZoom = (next: number) => {
    const clamped = Math.min(2, Math.max(0.5, Number(next.toFixed(2))));
    setZoom(clamped);
    if (pluginId) saveWindowRect(pluginId, { zoom: clamped });
  };

  const updateViewMode = (mode: "native" | "web") => {
    setViewMode(mode);
    if (pluginId) saveWindowRect(pluginId, { viewMode: mode });
  };

  const showToolbar = Boolean(url) || (canNative && Boolean(url));

  return (
    <div className="ade-plugin-console">
      {showToolbar && (
        <div className="ade-plugin-console-bar">
          {canNative && url && (
            <div className="ade-plugin-mode-switch" role="group" aria-label="视图模式">
              <button
                type="button"
                className={viewMode === "native" ? "active" : ""}
                title="低开销原生轻量面板"
                onClick={() => updateViewMode("native")}
              >
                原生
              </button>
              <button
                type="button"
                className={viewMode === "web" ? "active" : ""}
                title="完整 Web 控制台"
                onClick={() => updateViewMode("web")}
              >
                网页
              </button>
            </div>
          )}
          <span className="mono truncate" style={{ fontSize: 11, color: "var(--text-muted)", flex: 1 }}>
            {url || pluginId || ""}
          </span>
          {viewMode === "web" && (
            <>
              <div className="ade-zoom-group">
                <button
                  type="button"
                  className="btn btn-xs btn-ghost"
                  title="缩小控制台"
                  onClick={() => updateZoom(zoom - 0.1)}
                >
                  <ZoomOut size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-ghost mono"
                  title="重置 100%"
                  onClick={() => updateZoom(1)}
                  style={{ minWidth: 42 }}
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-ghost"
                  title="放大控制台"
                  onClick={() => updateZoom(zoom + 0.1)}
                >
                  <ZoomIn size={12} />
                </button>
              </div>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                title="刷新插件页面"
                onClick={() => setReloadKey((k) => k + 1)}
              >
                <RefreshCw size={12} />
              </button>
            </>
          )}
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-xs btn-ghost"
              title="在外部浏览器打开"
            >
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      )}
      {viewMode === "native" && hasDshBundle && pluginId ? (
        <div className="ade-plugin-console-native-wrap">
          <DshPluginHost
            pluginId={pluginId}
            routePrefix={pluginId}
            slotName="floating"
            fallbackToMain
            splitPaneRuntime={floatingSurfaceRuntime}
            fallback={
              plugin ? <NativePluginView plugin={plugin} onShowToast={showToast} /> : undefined
            }
          />
        </div>
      ) : viewMode === "native" && canNative && plugin ? (
        <div className="ade-plugin-console-native-wrap">
          <NativePluginView
            plugin={plugin}
            onShowToast={showToast}
          />
        </div>
      ) : url ? (
        <div className="ade-plugin-console-frame-wrap">
          <iframe
            key={reloadKey}
            src={resolvePluginIframeUrl(plugin, url)}
            title={title}
            style={{
              width: `${100 / zoom}%`,
              height: `${100 / zoom}%`,
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
              border: "none",
              background: "var(--bg-canvas)",
            }}
          />
        </div>
      ) : (
        <div className="ade-serial-empty" style={{ padding: 20 }}>
          未配置插件控制台地址。
        </div>
      )}
    </div>
  );
};

const RunLogsWindow: React.FC<{ runId: string }> = ({ runId }) => {
  const activeRun = useRunStore((s) => s.activeRun);
  const logs = activeRun?.run_id === runId ? activeRun.logs || [] : [];

  return (
    <div className="acp-stream" style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11.5 }}>
      {logs.length === 0 ? (
        <div style={{ color: "var(--text-subtle)", padding: 14 }}>暂无运行日志</div>
      ) : (
        logs.map((entry, idx) => (
          <div key={idx} style={{ display: "flex", gap: 8, lineHeight: 1.5 }}>
            <span style={{ color: "var(--text-subtle)", flexShrink: 0 }}>
              {entry.ts?.slice(11, 19) || ""}
            </span>
            <span
              style={{
                color:
                  entry.level === "ERROR"
                    ? "var(--danger)"
                    : entry.level === "WARN"
                    ? "var(--amber)"
                    : "var(--accent)",
                flexShrink: 0,
              }}
            >
              [{entry.step_id || "run"}]
            </span>
            <span style={{ color: "var(--text-secondary)", wordBreak: "break-word" }}>{entry.message}</span>
          </div>
        ))
      )}
    </div>
  );
};

const DraggableWindow: React.FC<{ win: FloatingWindowItem }> = ({ win }) => {
  const focusWindow = useWindowStore((s) => s.focusWindow);
  const closeWindow = useWindowStore((s) => s.closeWindow);
  const toggleMinimize = useWindowStore((s) => s.toggleMinimize);
  const toggleMaximize = useWindowStore((s) => s.toggleMaximize);
  const moveWindow = useWindowStore((s) => s.moveWindow);
  const resizeWindow = useWindowStore((s) => s.resizeWindow);
  const overview = useRunStore((s) => s.overview);
  const pluginInfo =
    win.kind === "plugin_console" && win.pluginId
      ? (overview?.plugins || []).find((p) => (p.tool_id || p.id) === win.pluginId) || null
      : null;

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);

  const onHeaderDown = (e: React.MouseEvent) => {
    if (win.maximized) return;
    if ((e.target as HTMLElement).closest("button")) return;
    focusWindow(win.id);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: win.x, origY: win.y };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      moveWindow(
        win.id,
        dragRef.current.origX + (ev.clientX - dragRef.current.startX),
        dragRef.current.origY + (ev.clientY - dragRef.current.startY)
      );
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (win.kind === "plugin_console" && win.pluginId) {
        const cur = useWindowStore.getState().windows.find((w) => w.id === win.id);
        if (cur) {
          usePluginUiStore.getState().saveWindowRect(win.pluginId, {
            x: cur.x,
            y: cur.y,
            w: cur.w,
            h: cur.h,
          });
        }
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const onResizeDown = (e: React.MouseEvent) => {
    if (win.maximized) return;
    e.stopPropagation();
    focusWindow(win.id);
    resizeRef.current = { startX: e.clientX, startY: e.clientY, origW: win.w, origH: win.h };
    const onMove = (ev: MouseEvent) => {
      if (!resizeRef.current) return;
      resizeWindow(
        win.id,
        resizeRef.current.origW + (ev.clientX - resizeRef.current.startX),
        resizeRef.current.origH + (ev.clientY - resizeRef.current.startY)
      );
    };
    const onUp = () => {
      resizeRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (win.kind === "plugin_console" && win.pluginId) {
        const cur = useWindowStore.getState().windows.find((w) => w.id === win.id);
        if (cur) {
          usePluginUiStore.getState().saveWindowRect(win.pluginId, {
            x: cur.x,
            y: cur.y,
            w: cur.w,
            h: cur.h,
          });
        }
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const Icon =
    win.kind === "gate"
      ? ShieldCheck
      : win.kind === "run_logs"
      ? ScrollText
      : win.kind === "plugin_console"
      ? Globe
      : win.kind === "artifact_preview"
      ? Eye
      : win.kind === "perf"
      ? Activity
      : SquareTerminal;
  const iconColor =
    win.kind === "gate"
      ? "var(--amber)"
      : win.kind === "run_logs"
      ? "var(--cyan)"
      : win.kind === "plugin_console"
      ? "var(--emerald)"
      : win.kind === "artifact_preview"
      ? "var(--accent)"
      : win.kind === "perf"
      ? "var(--emerald)"
      : "var(--violet)";

  const posStyle: React.CSSProperties = win.maximized
    ? { left: 16, top: 16, width: "calc(100vw - 32px)", height: "calc(100vh - 32px)" }
    : { left: win.x, top: win.y, width: win.w, height: win.h };

  return (
    <div
      className="float-win"
      role="dialog"
      aria-label={win.title}
      style={{
        ...posStyle,
        zIndex: win.z,
        display: win.minimized ? "none" : "flex",
      }}
      onMouseDown={() => focusWindow(win.id)}
    >
      <div className="float-win-header" onMouseDown={onHeaderDown} onDoubleClick={() => toggleMaximize(win.id)}>
        <div className="float-win-title">
          {win.kind === "plugin_console" && win.pluginId ? (
            <PluginGlyph plugin={pluginInfo} pluginId={win.pluginId} size={14} />
          ) : (
            <Icon size={14} style={{ color: iconColor, flexShrink: 0 }} />
          )}
          <span>{win.title}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
          {win.kind === "plugin_console" &&
            win.pluginId &&
            pluginInfo &&
            resolveSplitPaneEnabled(pluginInfo) && (
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                title="贴回右侧分栏"
                aria-label="贴回右侧分栏"
                data-testid="float-win-dock-back-btn"
                onClick={() => {
                  const pid = win.pluginId!;
                  closeWindow(win.id);
                  usePluginUiStore.getState().openPluginSplitPane(pid);
                }}
              >
                <PanelRightOpen size={12.5} />
              </button>
            )}
          {win.kind === "plugin_console" && win.pluginId && (
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              title="收起为三态悬浮球"
              onClick={() => {
                usePluginUiStore.getState().setBubbleEnabled(win.pluginId!, true);
                closeWindow(win.id);
              }}
            >
              <CircleDot size={12.5} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            title="最小化到底部栏"
            onClick={() => toggleMinimize(win.id)}
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            title={win.maximized ? "还原窗口" : "最大化"}
            onClick={() => toggleMaximize(win.id)}
          >
            {win.maximized ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            title="关闭窗口"
            onClick={() => closeWindow(win.id)}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="float-win-body">
        {win.kind === "acp" && (
          <AcpTerminalWindow
            windowId={win.id}
            runId={win.runId}
            stepId={win.stepId}
            initialProviderId={win.providerId}
            initialSessionId={win.sessionId}
          />
        )}
        {win.kind === "gate" && win.stepId && (
          <GateReviewWindow windowId={win.id} runId={win.runId} stepId={win.stepId} />
        )}
        {win.kind === "run_logs" && <RunLogsWindow runId={win.runId} />}
        {win.kind === "plugin_console" && (win.url || win.pluginId) && (
          <PluginConsoleWindow
            win={win}
            pluginId={win.pluginId}
            url={win.url}
            title={win.title}
            onToggleMaximize={() => toggleMaximize(win.id)}
            onClose={() => closeWindow(win.id)}
          />
        )}
        {win.kind === "artifact_preview" && win.artifact && (
          <ArtifactPreviewPane artifact={win.artifact} />
        )}
        {win.kind === "perf" && <PerformanceWindow />}
      </div>

      {!win.maximized && <div className="float-resize-handle" onMouseDown={onResizeDown} />}
    </div>
  );
};

export const FloatingWindowHost: React.FC = () => {
  const windows = useWindowStore((s) => s.windows);
  const topZ = useWindowStore((s) => s.topZ);
  const focusWindow = useWindowStore((s) => s.focusWindow);
  const closeWindow = useWindowStore((s) => s.closeWindow);
  const [activeDialog, setActiveDialog] = useState<HTMLDialogElement | null>(() =>
    findTopmostOpenDialog()
  );
  const [promotedDialog, setPromotedDialog] = useState<HTMLDialogElement | null>(null);
  const prevTopZRef = useRef(topZ);
  const layerRef = useRef<(HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null>(null);

  // Mutual exclusion: if a plugin opens in the right split pane (header, dock, ai_reveal,
  // or plugin splitPane.open()), close its floating console window so both surfaces never
  // contend for the same native child WebView2.
  useEffect(() => {
    return usePluginUiStore.subscribe((state, prev) => {
      const pid = state.activeSplitPluginId;
      if (!pid || pid === prev.activeSplitPluginId) return;
      const winId = `plugin-console-${pid}`;
      if (useWindowStore.getState().windows.some((w) => w.id === winId)) {
        useWindowStore.getState().closeWindow(winId);
      }
    });
  }, []);

  // Track topmost open native `<dialog>` so floating windows opened/focused from inside
  // a modal dialog can portal into it and promote above it via Popover Top Layer.
  useEffect(() => {
    if (typeof MutationObserver === "undefined" || !document.body) return;
    const syncDialog = () => {
      const topmost = findTopmostOpenDialog();
      setActiveDialog(topmost);
      setPromotedDialog((prev) =>
        prev && prev.isConnected && prev.open && prev === topmost ? prev : null
      );
    };
    syncDialog();
    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "attributes" && m.target instanceof HTMLDialogElement) {
          syncDialog();
          return;
        }
        if (m.type === "childList") {
          const touchesDialog = [...m.addedNodes, ...m.removedNodes].some(
            (n) =>
              n instanceof HTMLDialogElement ||
              (n instanceof Element && Boolean(n.querySelector("dialog")))
          );
          if (touchesDialog) {
            syncDialog();
            return;
          }
        }
      }
    });
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => mo.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (windows.length === 0) {
      prevTopZRef.current = topZ;
      setPromotedDialog(null);
      return;
    }
    if (topZ !== prevTopZRef.current) {
      prevTopZRef.current = topZ;
      const topmost = findTopmostOpenDialog();
      setActiveDialog(topmost);
      setPromotedDialog(topmost);
    }
  }, [topZ, windows.length]);

  const hasVisibleWindows = windows.some((w) => !w.minimized);
  const promoteAboveDialog = resolveFloatingLayerPromotion({
    activeDialogConnected: Boolean(activeDialog && activeDialog.isConnected && activeDialog.open),
    sameDialog: Boolean(activeDialog && promotedDialog === activeDialog),
    hasWindows: windows.length > 0,
  });

  useLayoutEffect(() => {
    const el = layerRef.current;
    if (!promoteAboveDialog || !el || typeof el.showPopover !== "function") return;
    try {
      if (el.matches(":popover-open")) el.hidePopover?.();
      el.showPopover();
    } catch {
      // graceful fallback when Popover API is unavailable
    }
    return () => {
      try {
        if (el.matches(":popover-open")) el.hidePopover?.();
      } catch {
        // ignore
      }
    };
  }, [promoteAboveDialog, activeDialog, topZ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(".ade-dsh-host-surface, .dshv-overlayDialog, .dshv-tour, input, textarea, select") ||
        document.querySelector(".modal-backdrop, .sp-popover, .model-picker-popover, .ade-qsearch-backdrop, .wf-switcher-popover, .dshv-overlayDialog")
      ) {
        clearFloatingEscapeHandled();
        return;
      }
      const visible = useWindowStore.getState().windows.filter((w) => !w.minimized);
      if (
        !shouldFloatingLayerHandleEscape({
          hasOpenDialog: Boolean(findTopmostOpenDialog()),
          promoteAboveDialog,
          hasVisibleWindows: visible.length > 0,
        })
      ) {
        clearFloatingEscapeHandled();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (promoteAboveDialog) {
        markFloatingEscapeHandled();
      } else {
        clearFloatingEscapeHandled();
      }
      const topWin = visible.reduce((a, b) => (b.z > a.z ? b : a));
      closeWindow(topWin.id);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [closeWindow, promoteAboveDialog]);

  const minimized = windows.filter((w) => w.minimized);

  const windowNodes = windows.map((win) => (
    <DraggableWindow key={win.id} win={win} />
  ));

  const dockNode =
    minimized.length > 0 ? (
      <div className="window-dock">
        {minimized.map((w) => (
          <button key={w.id} type="button" className="dock-pill" onClick={() => focusWindow(w.id)}>
            {w.kind === "gate" ? (
              <ShieldCheck size={13} style={{ color: "var(--amber)" }} />
            ) : w.kind === "run_logs" ? (
              <ScrollText size={13} style={{ color: "var(--cyan)" }} />
            ) : w.kind === "plugin_console" ? (
              <PluginGlyph
                plugin={
                  (useRunStore.getState().overview?.plugins || []).find(
                    (p) => (p.tool_id || p.id) === w.pluginId
                  ) || null
                }
                pluginId={w.pluginId}
                size={13}
              />
            ) : (
              <SquareTerminal size={13} style={{ color: "var(--violet)" }} />
            )}
            <span>{w.title}</span>
          </button>
        ))}
      </div>
    ) : null;

  if (promoteAboveDialog && activeDialog && activeDialog.isConnected) {
    return createPortal(
      <div
        ref={layerRef}
        className="floating-layer is-top-layer"
        data-has-visible={hasVisibleWindows ? "true" : "false"}
        {...({ popover: "manual" } as Record<string, string>)}
      >
        {windowNodes}
        {dockNode}
      </div>,
      activeDialog
    );
  }

  return (
    <>
      <div className="floating-layer">{windowNodes}</div>
      {dockNode}
    </>
  );
};
