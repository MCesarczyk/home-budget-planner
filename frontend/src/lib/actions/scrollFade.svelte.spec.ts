import { afterEach, describe, expect, it, vi } from 'vitest';
import { scrollFade } from './scrollFade';

let cleanup: (() => void) | undefined;

function mount(rows: number, options?: Parameters<typeof scrollFade>[1]) {
	const node = document.createElement('div');
	node.style.cssText = 'height: 100px; overflow-y: auto;';
	node.innerHTML =
		'<div class="head" style="height: 30px; position: sticky; top: 0"></div>' +
		Array.from({ length: rows }, () => '<div style="height: 40px"></div>').join('');
	document.body.append(node);
	const action = scrollFade(node, options);
	cleanup = () => {
		action?.destroy?.();
		node.remove();
	};
	return node;
}

afterEach(() => cleanup?.());

describe('scrollFade', () => {
	it('fades only the bottom edge at the top of an overflowing list', () => {
		const node = mount(10);
		expect(node.classList.contains('scroll-fade')).toBe(true);
		expect(node.hasAttribute('data-fade-top')).toBe(false);
		expect(node.hasAttribute('data-fade-bottom')).toBe(true);
	});

	it('fades both edges mid-scroll and only the top at the end', async () => {
		const node = mount(10);

		node.scrollTop = 100;
		node.dispatchEvent(new Event('scroll'));
		expect(node.hasAttribute('data-fade-top')).toBe(true);
		expect(node.hasAttribute('data-fade-bottom')).toBe(true);

		node.scrollTop = node.scrollHeight;
		node.dispatchEvent(new Event('scroll'));
		expect(node.hasAttribute('data-fade-top')).toBe(true);
		expect(node.hasAttribute('data-fade-bottom')).toBe(false);
	});

	it('shows no fade when the content fits', () => {
		const node = mount(1);
		expect(node.hasAttribute('data-fade-top')).toBe(false);
		expect(node.hasAttribute('data-fade-bottom')).toBe(false);
	});

	it('updates when rows are added', async () => {
		const node = mount(1);
		for (let i = 0; i < 5; i++) {
			const row = document.createElement('div');
			row.style.height = '40px';
			node.append(row);
		}
		await vi.waitFor(() => expect(node.hasAttribute('data-fade-bottom')).toBe(true));
	});

	it('starts the top fade below a sticky header', () => {
		const node = mount(10, { header: '.head' });
		expect(node.style.getPropertyValue('--fade-inset')).toBe('30px');
	});

	it('cleans up on destroy', () => {
		const node = mount(10);
		cleanup?.();
		cleanup = undefined;
		expect(node.classList.contains('scroll-fade')).toBe(false);
	});
});
