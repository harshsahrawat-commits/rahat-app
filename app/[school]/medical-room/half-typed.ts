/**
 * Whether a time box holds a time typed only in part ("10:40" with am or pm
 * still blank). The browser then gives it as empty, which on the Medical
 * room page means "now", so the form must ask before it saves the wrong time.
 */
export function halfTyped(form: HTMLFormElement, id: string): boolean {
  const box = form.elements.namedItem(id);
  return box instanceof HTMLInputElement && box.validity.badInput;
}
