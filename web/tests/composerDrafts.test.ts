import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_THREAD_DRAFT,
  NEW_THREAD_DRAFT_KEY,
  resolveDraftKey,
  useWorkbenchStore,
} from "../src/stores/workbenchStore.ts";
import type { ChatAttachment } from "../src/types.ts";

function makeAtt(id: string): ChatAttachment {
  return {
    id,
    name: `${id}.png`,
    mime_type: "image/png",
    path: `runs/_attachments/${id}.png`,
    url: `/api/attachments/${id}.png`,
    size_bytes: 1024,
  };
}

describe("useWorkbenchStore per-thread composer draft isolation (orlo#14)", () => {
  beforeEach(() => {
    useWorkbenchStore.setState({ composerDrafts: {} });
  });

  it("isolates text, chips, and attachments independently per thread and __new__", () => {
    const store = useWorkbenchStore.getState();

    store.setThreadDraftText("thr_a", "draft for thread A");
    store.setThreadDraftChips("thr_a", [
      { id: "file:a.ts", kind: "file", label: "a.ts", value: "a.ts" },
    ]);
    store.setThreadDraftAttachments("thr_a", [makeAtt("img_a")]);

    store.setThreadDraftText("thr_b", "draft for thread B");
    store.setThreadDraftText(null, "draft for new conversation");

    const drafts = useWorkbenchStore.getState().composerDrafts;
    assert.equal(drafts["thr_a"]?.text, "draft for thread A");
    assert.equal(drafts["thr_a"]?.chips.length, 1);
    assert.equal(drafts["thr_a"]?.attachments[0]?.id, "img_a");

    assert.equal(drafts["thr_b"]?.text, "draft for thread B");
    assert.deepEqual(drafts["thr_b"]?.chips, []);
    assert.deepEqual(drafts["thr_b"]?.attachments, []);

    assert.equal(drafts[NEW_THREAD_DRAFT_KEY]?.text, "draft for new conversation");
    assert.equal(drafts["thr_unseen"] ?? EMPTY_THREAD_DRAFT, EMPTY_THREAD_DRAFT);
  });

  it("supports functional attachment updaters across async uploads and clears only target thread", () => {
    const store = useWorkbenchStore.getState();
    store.setThreadDraftAttachments("thr_a", [makeAtt("tmp_1")]);
    // User switches to thr_b while thr_a upload finishes asynchronously
    store.setThreadDraftText("thr_b", "typing in B");
    store.setThreadDraftAttachments("thr_a", (prev) =>
      prev.map((a) => (a.id === "tmp_1" ? makeAtt("uploaded_1") : a))
    );

    let drafts = useWorkbenchStore.getState().composerDrafts;
    assert.equal(drafts["thr_a"]?.attachments[0]?.id, "uploaded_1");
    assert.equal(drafts["thr_b"]?.text, "typing in B");
    assert.equal(drafts["thr_b"]?.attachments.length, 0);

    // Clearing thr_a leaves thr_b intact
    store.clearThreadDraft("thr_a");
    drafts = useWorkbenchStore.getState().composerDrafts;
    assert.equal("thr_a" in drafts, false);
    assert.equal(drafts["thr_b"]?.text, "typing in B");
  });

  it("prunes deleted thread draft without affecting __new__ or sibling threads", () => {
    const store = useWorkbenchStore.getState();
    store.setThreadDraftText(null, "keep new");
    store.setThreadDraftText("thr_del", "to delete");
    store.setThreadDraftText("thr_keep", "keep me");

    store.pruneThreadDraft("thr_del");
    store.pruneThreadDraft(NEW_THREAD_DRAFT_KEY); // never prunes __new__ via pruneThreadDraft

    const drafts = useWorkbenchStore.getState().composerDrafts;
    assert.equal("thr_del" in drafts, false);
    assert.equal(drafts[NEW_THREAD_DRAFT_KEY]?.text, "keep new");
    assert.equal(drafts["thr_keep"]?.text, "keep me");
    assert.equal(resolveDraftKey("  "), NEW_THREAD_DRAFT_KEY);
    assert.equal(resolveDraftKey("thr_1"), "thr_1");
  });
});
