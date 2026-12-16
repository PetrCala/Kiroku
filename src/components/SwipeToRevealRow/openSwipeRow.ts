/**
 * The one row whose buttons are out. Opening another closes it, the way lists
 * of rows behave on a phone.
 */
let closeRow: (() => void) | undefined;

/** `close` belongs to the row that's being opened. */
function setOpenSwipeRow(close: () => void): void {
  if (closeRow !== close) {
    closeRow?.();
  }
  closeRow = close;
}

/** The row with this `close` is gone, or shows something else now. */
function forgetOpenSwipeRow(close: () => void): void {
  if (closeRow === close) {
    closeRow = undefined;
  }
}

/** Put the open row back, if there is one. For a list that starts to scroll. */
function closeOpenSwipeRow(): void {
  closeRow?.();
  closeRow = undefined;
}

export {closeOpenSwipeRow, forgetOpenSwipeRow, setOpenSwipeRow};
