/**
 * Gives every element a box, for the duration of one test file. jsdom has no
 * layout engine: `offsetParent` is always null and every rectangle is empty,
 * so Fluent's focus management (tabster) considers nothing visible and
 * therefore nothing focusable.
 *
 * That matters as soon as a dialog is opened while tabster is already running
 * - which the application's header keeps it doing. Fluent then finds no
 * control to focus inside the dialog, focuses the dialog itself, and tabster
 * never activates the modal: it marks the dialog `aria-hidden`, and every
 * role query into it comes back empty. A browser focuses the first control
 * and none of this happens, so a test of nested dialogs opened from the header
 * needs the box to see what a reader gets.
 *
 * Opt-in rather than part of the global setup: components that measure
 * (the splitters, the thumbnail rail) are tested against jsdom's zeros.
 *
 * @returns the function that takes the box away again (call it in `afterAll`)
 */
export function giveElementsABox(): () => void {
  const prototype = HTMLElement.prototype;
  const offsetParent = Object.getOwnPropertyDescriptor(prototype, "offsetParent");
  const getBoundingClientRect = Object.getOwnPropertyDescriptor(prototype, "getBoundingClientRect");

  Object.defineProperty(prototype, "offsetParent", {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentElement;
    },
  });
  Object.defineProperty(prototype, "getBoundingClientRect", {
    configurable: true,
    writable: true,
    value: (): DOMRect =>
      ({ x: 0, y: 0, top: 0, left: 0, right: 10, bottom: 10, width: 10, height: 10, toJSON: () => ({}) }) as DOMRect,
  });

  return () => {
    for (const [name, descriptor] of [
      ["offsetParent", offsetParent],
      ["getBoundingClientRect", getBoundingClientRect],
    ] as const) {
      if (descriptor) {
        Object.defineProperty(prototype, name, descriptor);
      } else {
        delete (prototype as unknown as Record<string, unknown>)[name];
      }
    }
  };
}
