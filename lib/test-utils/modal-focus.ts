// What a browser does that happy-dom does not: while a modal box is open, nothing behind it can take the focus.
// Returns what puts the ordinary focus back.
export function blockFocusBehindModals(): () => void {
  const real = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    const box = this.ownerDocument.querySelector("dialog[open]");
    if (box && !box.contains(this)) return;
    real.call(this, options);
  };
  return () => {
    HTMLElement.prototype.focus = real;
  };
}
