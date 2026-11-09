import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import WishlistItems from './WishlistItems.svelte';
import { makeReport } from './fixtures';

function props(overrides = {}) {
	return {
		report: makeReport(),
		loading: false,
		error: '',
		onedit: vi.fn(),
		ontogglebought: vi.fn(),
		...overrides
	};
}

describe('WishlistItems', () => {
	it('shows totals and monthly averages', async () => {
		render(WishlistItems, props());
		await expect.element(page.getByText('13700.00')).toBeInTheDocument();
		await expect.element(page.getByText('1141.67 / mo')).toBeInTheDocument();
	});

	it('groups items by month and rolls overdue ones into the current month', async () => {
		render(WishlistItems, props());
		await expect.element(page.getByText('Orthodontist')).toBeInTheDocument();
		await expect.element(page.getByText('braces')).toBeInTheDocument();
		await expect.element(page.getByText('overdue · Aug 2026')).toBeInTheDocument();
		// Group headers: Nov (overdue Vet), Dec, Feb — no Aug header.
		await expect.element(page.getByRole('heading', { name: 'Nov 2026' })).toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: 'Feb 2027' })).toBeInTheDocument();
		expect(page.getByRole('heading', { name: 'Aug 2026' }).elements()).toHaveLength(0);
	});

	it('marks bought items and toggles them', async () => {
		const p = props();
		render(WishlistItems, p);
		const box = page.getByRole('checkbox', { name: 'Bought: Espresso machine' });
		await expect.element(box).toBeChecked();
		await page.getByRole('checkbox', { name: 'Bought: Orthodontist' }).click();
		expect(p.ontogglebought).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
	});

	it('opens an item for editing', async () => {
		const p = props();
		render(WishlistItems, p);
		await page.getByText('Orthodontist').click();
		expect(p.onedit).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
	});

	it('shows an empty state', async () => {
		render(WishlistItems, props({ report: makeReport({ items: [] }) }));
		await expect.element(page.getByText('No wishes in the next 12 months.')).toBeInTheDocument();
	});

	it('shows paid / estimate, what is left, and overspend', async () => {
		render(WishlistItems, props());
		await expect
			.element(page.getByRole('button', { name: '500.00 / 12000.00' }))
			.toBeInTheDocument();
		await expect.element(page.getByText('11500.00 left')).toBeInTheDocument();
		await expect.element(page.getByText('+150.00 over')).toBeInTheDocument();
	});

	it('offers Pay for open wishes only', async () => {
		const onpay = vi.fn();
		render(WishlistItems, props({ onpay }));
		await page.getByRole('button', { name: 'Pay: Orthodontist' }).click();
		expect(onpay).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
		expect(page.getByRole('button', { name: 'Pay: Espresso machine' }).elements()).toHaveLength(0);
	});
});
