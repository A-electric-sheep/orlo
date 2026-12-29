export interface FloatingLayerPromotionInput {
  activeDialogConnected: boolean;
  sameDialog: boolean;
  hasWindows: boolean;
}

export interface FloatingLayerEscapeInput {
  hasOpenDialog: boolean;
  promoteAboveDialog: boolean;
  hasVisibleWindows: boolean;
}

export interface ModalDeferEscapeInput {
  hasInlinePopover: boolean;
  hasVisibleTopLayerFloatingWindow: boolean;
  handledByFloatingLayer?: boolean;
}

const FLOATING_ESC_WINDOW_MS = 500;
let lastFloatingEscapeHandledAt = -1;

/**
 * Records that the current Escape keydown was consumed by closing a floating window
 * promoted above an open modal `<dialog>`.
 */
export function markFloatingEscapeHandled(now = Date.now()): void {
  lastFloatingEscapeHandledAt = now;
}

/**
 * Clears any pending Escape guard (called when an Escape keydown is NOT handled
 * by the floating layer so a fast second Escape press can dismiss the modal).
 */
export function clearFloatingEscapeHandled(): void {
  lastFloatingEscapeHandledAt = -1;
}

/**
 * Returns true once if a promoted floating window consumed Escape on the matching
 * keydown immediately preceding a native `<dialog>` `cancel` event.
 */
export function consumeRecentFloatingEscapeHandled(now = Date.now()): boolean {
  if (lastFloatingEscapeHandledAt < 0) return false;
  const recent = now - lastFloatingEscapeHandledAt <= FLOATING_ESC_WINDOW_MS;
  lastFloatingEscapeHandledAt = -1;
  return recent;
}

/**
 * Decides whether FloatingWindowHost should portal into the active native `<dialog>`
 * and promote itself above the modal via Popover Top Layer.
 */
export function resolveFloatingLayerPromotion({
  activeDialogConnected,
  sameDialog,
  hasWindows,
}: FloatingLayerPromotionInput): boolean {
  return activeDialogConnected && sameDialog && hasWindows;
}

/**
 * Decides whether FloatingWindowHost's Escape listener should close the topmost
 * visible floating window instead of deferring to an open native `<dialog>`.
 */
export function shouldFloatingLayerHandleEscape({
  hasOpenDialog,
  promoteAboveDialog,
  hasVisibleWindows,
}: FloatingLayerEscapeInput): boolean {
  return hasVisibleWindows && (!hasOpenDialog || promoteAboveDialog);
}

/**
 * Decides whether ModalDialog should ignore its own Escape cancel event because
 * an inline popover or a promoted visible floating window sits above it.
 */
export function shouldModalDeferEscape({
  hasInlinePopover,
  hasVisibleTopLayerFloatingWindow,
  handledByFloatingLayer = false,
}: ModalDeferEscapeInput): boolean {
  return hasInlinePopover || hasVisibleTopLayerFloatingWindow || handledByFloatingLayer;
}
