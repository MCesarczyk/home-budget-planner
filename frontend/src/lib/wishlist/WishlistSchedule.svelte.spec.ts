import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import WishlistSchedule from './WishlistSchedule.svelte';
import { makeReport } from './fixtures';

describe('WishlistSchedule', () => {
	it('renders one row per month with the running balance', async () => {
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '' });

		await expect.element(page.getByText('Nov 2026')).toBeInTheDocument();
		await expect.element(page.getByText('Dec 2026')).toBeInTheDocument();
		await expect.element(page.getByText('now')).toBeInTheDocument();
		await expect.element(page.getByText('= 1800.00')).toBeInTheDocument();
		expect(page.getByTestId('schedule-row').elements()).toHaveLength(2);
	});

	it('highlights a negative closing balance', async () => {
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '' });
		await expect.element(page.getByText('= -9058.33')).toHaveClass(/text-red-600/);
	});

	it('shows loading and error states', async () => {
		const { rerender } = render(WishlistSchedule, { report: null, loading: true, error: '' });
		await expect.element(page.getByText('Loading…')).toBeInTheDocument();
		await rerender({ report: null, loading: false, error: 'Boom.' });
		await expect.element(page.getByText('Boom.')).toBeInTheDocument();
	});
});
