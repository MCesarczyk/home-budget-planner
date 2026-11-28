/**
 * Browsers change a focused `<input type="number">` when the mouse wheel moves
 * over it, which silently alters money amounts while the user is just
 * scrolling the page or a modal. Blurring the field before the default action
 * runs keeps its value and lets the scroll go through to the page.
 *
 * Attached once on `window` in the root layout, so it covers every number field.
 */
export function blurNumberInputOnWheel(e: WheelEvent): void {
	const target = e.target;
	if (
		target instanceof HTMLInputElement &&
		target.type === 'number' &&
		target === document.activeElement
	) {
		target.blur();
	}
}
