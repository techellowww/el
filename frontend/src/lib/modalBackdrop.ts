import type { MouseEvent } from "react";

// There is one mouse, so one shared record of the latest press and release is enough.
let pressedOutside = false;
let releasedOutside = false;

const isBackdropItself = (e: MouseEvent) => e.target === e.currentTarget;

/**
 * Props for a modal's backdrop: <div className="modal-backdrop" {...closeOnBackdropClick(close)}>
 * Closes only when the mouse is both pressed and released on the backdrop. The browser also reports a
 * click on the backdrop when a drag (e.g. selecting text) starts or ends inside the box; that is ignored.
 */
export function closeOnBackdropClick(onClose: () => void) {
  return {
    onMouseDown: (e: MouseEvent) => {
      pressedOutside = isBackdropItself(e);
      releasedOutside = false;
    },
    onMouseUp: (e: MouseEvent) => {
      releasedOutside = isBackdropItself(e);
    },
    onClick: (e: MouseEvent) => {
      if (isBackdropItself(e) && pressedOutside && releasedOutside) onClose();
    },
  };
}
