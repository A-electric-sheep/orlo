import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clearFloatingEscapeHandled,
  consumeRecentFloatingEscapeHandled,
  markFloatingEscapeHandled,
  resolveFloatingLayerPromotion,
  shouldFloatingLayerHandleEscape,
  shouldModalDeferEscape,
} from "../src/utils/floatingLayer.ts";

describe("floatingLayer Top-Layer state helpers", () => {
  it("stays in normal DOM and handles Escape when no dialog is open", () => {
    const promoteAboveDialog = resolveFloatingLayerPromotion({
      activeDialogConnected: false,
      sameDialog: false,
      hasWindows: true,
    });
    assert.equal(promoteAboveDialog, false);
    assert.equal(
      shouldFloatingLayerHandleEscape({
        hasOpenDialog: false,
        promoteAboveDialog,
        hasVisibleWindows: true,
      }),
      true
    );
  });

  it("defers Escape to modal when dialog opens after an existing floating window", () => {
    const promoteAboveDialog = resolveFloatingLayerPromotion({
      activeDialogConnected: true,
      sameDialog: false,
      hasWindows: true,
    });
    assert.equal(promoteAboveDialog, false);
    assert.equal(
      shouldFloatingLayerHandleEscape({
        hasOpenDialog: true,
        promoteAboveDialog,
        hasVisibleWindows: true,
      }),
      false
    );
    assert.equal(
      shouldModalDeferEscape({
        hasInlinePopover: false,
        hasVisibleTopLayerFloatingWindow: false,
      }),
      false
    );
  });

  it("promotes floating layer and lets it handle Escape first when opened above active dialog", () => {
    const promoteAboveDialog = resolveFloatingLayerPromotion({
      activeDialogConnected: true,
      sameDialog: true,
      hasWindows: true,
    });
    assert.equal(promoteAboveDialog, true);
    assert.equal(
      shouldFloatingLayerHandleEscape({
        hasOpenDialog: true,
        promoteAboveDialog,
        hasVisibleWindows: true,
      }),
      true
    );
    assert.equal(
      shouldModalDeferEscape({
        hasInlinePopover: false,
        hasVisibleTopLayerFloatingWindow: true,
      }),
      true
    );
  });

  it("keeps dock interactive while promoted when all windows are minimized, without trapping Escape", () => {
    const promoteAboveDialog = resolveFloatingLayerPromotion({
      activeDialogConnected: true,
      sameDialog: true,
      hasWindows: true,
    });
    assert.equal(promoteAboveDialog, true);
    assert.equal(
      shouldFloatingLayerHandleEscape({
        hasOpenDialog: true,
        promoteAboveDialog,
        hasVisibleWindows: false,
      }),
      false
    );
    assert.equal(
      shouldModalDeferEscape({
        hasInlinePopover: false,
        hasVisibleTopLayerFloatingWindow: false,
      }),
      false
    );
  });

  it("drops promotion when a newer nested dialog opens", () => {
    const promoteAboveDialog = resolveFloatingLayerPromotion({
      activeDialogConnected: true,
      sameDialog: false,
      hasWindows: true,
    });
    assert.equal(promoteAboveDialog, false);
  });

  it("returns to normal DOM when the active dialog closes or disconnects", () => {
    const promoteAboveDialog = resolveFloatingLayerPromotion({
      activeDialogConnected: false,
      sameDialog: true,
      hasWindows: true,
    });
    assert.equal(promoteAboveDialog, false);
  });

  it("consumes the Escape keydown guard once so the first Esc closes only the floating window and a fast second Esc closes the modal", () => {
    clearFloatingEscapeHandled();
    assert.equal(consumeRecentFloatingEscapeHandled(1000), false);

    markFloatingEscapeHandled(1000);
    assert.equal(
      shouldModalDeferEscape({
        hasInlinePopover: false,
        hasVisibleTopLayerFloatingWindow: false,
        handledByFloatingLayer: consumeRecentFloatingEscapeHandled(1050),
      }),
      true
    );
    assert.equal(consumeRecentFloatingEscapeHandled(1060), false);

    markFloatingEscapeHandled(2000);
    clearFloatingEscapeHandled();
    assert.equal(consumeRecentFloatingEscapeHandled(2010), false);

    markFloatingEscapeHandled(3000);
    assert.equal(consumeRecentFloatingEscapeHandled(3600), false);
  });
});
