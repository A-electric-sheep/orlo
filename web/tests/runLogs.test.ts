import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatRunLogTime, normalizeRunLogEntry } from "../src/utils/runLogs.ts";

describe("runLogs utilities", () => {
  it("parses Rust log_line INFO/WARN/ERROR strings including brackets in message", () => {
    const info = normalizeRunLogEntry(
      "[2026-12-29T07:30:15Z] [INFO] [engine] Started workflow [quickstart_demo]"
    );
    assert.deepEqual(info, {
      ts: "2026-12-29T07:30:15Z",
      level: "INFO",
      step_id: "engine",
      message: "Started workflow [quickstart_demo]",
    });

    const warn = normalizeRunLogEntry(
      "[2026-12-29T07:30:16.123Z] [warn] [prepare_brief] Retry [1/3] scheduled"
    );
    assert.deepEqual(warn, {
      ts: "2026-12-29T07:30:16.123Z",
      level: "WARN",
      step_id: "prepare_brief",
      message: "Retry [1/3] scheduled",
    });

    const err = normalizeRunLogEntry(
      "[2026-12-29T07:30:17Z] [ERROR] [audit_node] Exit code 1: [stderr] failed"
    );
    assert.deepEqual(err, {
      ts: "2026-12-29T07:30:17Z",
      level: "ERROR",
      step_id: "audit_node",
      message: "Exit code 1: [stderr] failed",
    });
  });

  it("passes through structured RunLogEntry objects and normalizes level casing", () => {
    const obj = normalizeRunLogEntry({
      ts: "2026-12-29T08:01:02Z",
      level: "warn",
      step_id: "gate_l2",
      message: "Waiting for human approval",
    });
    assert.deepEqual(obj, {
      ts: "2026-12-29T08:01:02Z",
      level: "WARN",
      step_id: "gate_l2",
      message: "Waiting for human approval",
    });
  });

  it("falls back cleanly for unstructured strings and nullish values", () => {
    assert.deepEqual(normalizeRunLogEntry("Plain log message"), {
      ts: "",
      level: "INFO",
      step_id: "run",
      message: "Plain log message",
    });

    assert.deepEqual(normalizeRunLogEntry(null), {
      ts: "",
      level: "INFO",
      step_id: "run",
      message: "",
    });
  });

  it("formats ISO timestamps and preserves empty or custom strings", () => {
    assert.equal(formatRunLogTime("2026-12-29T07:30:15Z"), "07:30:15");
    assert.equal(formatRunLogTime("2026-12-29T07:30:15.123456Z"), "07:30:15");
    assert.equal(formatRunLogTime(""), "");
    assert.equal(formatRunLogTime("07:30"), "07:30");
  });
});
