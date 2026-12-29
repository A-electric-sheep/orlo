import type { RunLogEntry } from "../types";

const RUST_LOG_LINE_RE = /^\[([^\]]+)\]\s+\[([^\]]+)\]\s+\[([^\]]+)\]\s*(.*)$/s;

/**
 * Normalizes a workflow run log entry coming from either:
 * - Rust backend (`logs: Vec<String>` formatted as `"[<ISO_TS>] [<LEVEL>] [<STEP_ID>] <MESSAGE>"`), or
 * - Structured `RunLogEntry` objects (`{ ts, level, step_id, message }`).
 */
export function normalizeRunLogEntry(
  raw: RunLogEntry | string | null | undefined
): RunLogEntry {
  if (typeof raw === "string") {
    const match = RUST_LOG_LINE_RE.exec(raw);
    if (match) {
      return {
        ts: match[1].trim(),
        level: (match[2].trim() || "INFO").toUpperCase(),
        step_id: match[3].trim() || "run",
        message: match[4],
      };
    }
    return {
      ts: "",
      level: "INFO",
      step_id: "run",
      message: raw,
    };
  }
  if (raw && typeof raw === "object") {
    return {
      ts: typeof raw.ts === "string" ? raw.ts : "",
      level:
        typeof raw.level === "string" && raw.level.trim()
          ? raw.level.trim().toUpperCase()
          : "INFO",
      step_id: raw.step_id ? String(raw.step_id) : null,
      message: raw.message != null ? String(raw.message) : "",
    };
  }
  return {
    ts: "",
    level: "INFO",
    step_id: "run",
    message: "",
  };
}

/**
 * Formats an ISO timestamp for compact display inside the Run Logs window.
 */
export function formatRunLogTime(ts: string): string {
  if (!ts) return "";
  return ts.length >= 19 && ts.includes("T") ? ts.slice(11, 19) : ts;
}
