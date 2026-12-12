import type { Action } from 'svelte/action';

export interface ScrollFadeOptions {
	/**
	 * Selector for a sticky header inside the scroll container (e.g. "thead").
	 * The top fade starts below it so the header stays crisp.
	 */
	header?: string;
}

/**
 * Fade the top/bottom edge of a scroll container while there is more content
 * to scroll in that direction. Sets `data-fade-top` / `data-fade-bottom`; the
 * visual is the `.scroll-fade` rule in layout.css.
 */
export const scrollFade: Action<HTMLElement, ScrollFadeOptions | undefined> = (node, options) => {
	let opts = options ?? {};
	node.classList.add('scroll-fade');

	function update() {
		const { scrollTop, scrollHeight, clientHeight } = node;
		node.toggleAttribute('data-fade-top', scrollTop > 1);
		node.toggleAttribute('data-fade-bottom', scrollTop + clientHeight < scrollHeight - 1);
		const header = opts.header ? node.querySelector<HTMLElement>(opts.header) : null;
		node.style.setProperty('--fade-inset', `${header?.offsetHeight ?? 0}px`);
	}

	// Content can grow or shrink without a scroll (filtering, adding a row,
	// resizing the window), so watch size and children as well.
	const resize = new ResizeObserver(update);
	const mutations = new MutationObserver(() => {
		resize.disconnect();
		resize.observe(node);
		for (const child of node.children) resize.observe(child);
		update();
	});

	resize.observe(node);
	for (const child of node.children) resize.observe(child);
	mutations.observe(node, { childList: true, subtree: true });
	node.addEventListener('scroll', update, { passive: true });
	update();

	return {
		update(next) {
			opts = next ?? {};
			update();
		},
		destroy() {
			node.removeEventListener('scroll', update);
			resize.disconnect();
			mutations.disconnect();
			node.classList.remove('scroll-fade');
		}
	};
};
