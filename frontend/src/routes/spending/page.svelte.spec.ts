import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { ApiError } from '$lib/api/client';
import { auth } from '$lib/auth/auth.store.svelte';
import { currentMonth, currentYear, monthRange, yearRange } from '$lib/transactions/helpers';
import type { SpendingReport } from '$lib/transactions/types';
import * as api from '$lib/transactions/api';
import { resetNav, setUrl } from '../transactions/nav.mock.svelte';
import Page from './+page.svelte';

// The period lives in the URL, so mock $app/state + $app/navigation with the
// shared reactive URL (see transactions/nav.mock) that `goto` rewrites.
vi.mock('$app/state', async () => ({
	page: (await import('../transactions/nav.mock.svelte')).page
}));
vi.mock('$app/navigation', async () => ({
	goto: (await import('../transactions/nav.mock.svelte')).goto
}));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/transactions/api', () => ({
	fetchSpending: vi.fn(),
	fetchSpendingDaily: vi.fn(),
	fetchSpendingMonthly: vi.fn()
}));

const fetchSpending = vi.mocked(api.fetchSpending);
const fetchSpendingDaily = vi.mocked(api.fetchSpendingDaily);
const fetchSpendingMonthly = vi.mocked(api.fetchSpendingMonthly);

const report: SpendingReport = {
	date_from: null,
	date_to: null,
	total: '1512.50',
	categories: [
		{
			id: 1,
			name: 'Food',
			kind: 'expense',
			total: '12.50',
			subcategories: [{ id: 10, name: 'Groceries', total: '12.50' }]
		},
		{
			id: 3,
			name: 'Housing',
			kind: 'expense',
			total: '1500.00',
			subcategories: [{ id: 30, name: 'Rent', total: '1500.00' }]
		}
	]
};

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.removeItem('spending.excluded');
	resetNav();
	setUrl('/spending');
	fetchSpending.mockResolvedValue(report);
	fetchSpendingDaily.mockResolvedValue({
		date_from: null,
		date_to: null,
		categories: [],
		days: []
	});
	fetchSpendingMonthly.mockResolvedValue({
		date_from: null,
		date_to: null,
		categories: [],
		months: []
	});
	auth.user = { id: 1, username: 'ada', email: 'a@b.c', is_staff: false };
	auth.loading = false;
});
afterEach(() => {
	auth.user = null;
	auth.loading = true;
});

describe('spending page', () => {
	it('loads the summary and the per-day chart for the current month by default', async () => {
		render(Page);

		await expect.element(page.getByText('Housing')).toBeInTheDocument();
		expect(fetchSpending).toHaveBeenCalledWith(monthRange(currentMonth()));
		expect(fetchSpendingDaily).toHaveBeenCalledWith(monthRange(currentMonth()));
		expect(fetchSpendingMonthly).not.toHaveBeenCalled();
		await expect.element(page.getByText('Spending by day')).toBeInTheDocument();
	});

	it('switches both reports to per-month data for the year and all-time views', async () => {
		render(Page);
		await expect.element(page.getByText('Housing')).toBeInTheDocument();

		await page.getByRole('button', { name: 'Year', exact: true }).click();
		await vi.waitFor(() => {
			expect(fetchSpending).toHaveBeenLastCalledWith(yearRange(currentYear()));
			expect(fetchSpendingMonthly).toHaveBeenLastCalledWith(yearRange(currentYear()));
		});
		await expect.element(page.getByText('Spending by month')).toBeInTheDocument();

		await page.getByRole('button', { name: 'All', exact: true }).click();
		await vi.waitFor(() => {
			expect(fetchSpending).toHaveBeenLastCalledWith({});
			expect(fetchSpendingMonthly).toHaveBeenLastCalledWith({});
		});
	});

	it('reads the period from the URL (deep link)', async () => {
		setUrl('/spending?month=2023-12');
		render(Page);

		await vi.waitFor(() => expect(fetchSpending).toHaveBeenLastCalledWith(monthRange('2023-12')));
		expect(fetchSpendingDaily).toHaveBeenLastCalledWith(monthRange('2023-12'));
	});

	it('links categories and subcategories to their transactions for the same period', async () => {
		setUrl('/spending?mode=year&year=2024');
		render(Page);

		await expect
			.element(page.getByRole('link', { name: 'Show Housing transactions' }))
			.toHaveAttribute('href', '/transactions?mode=year&year=2024&category=3');

		await page.getByRole('button', { name: /Food/ }).click();
		await expect
			.element(page.getByRole('link', { name: /Groceries/ }))
			.toHaveAttribute('href', '/transactions?mode=year&year=2024&subcategory=10');
	});

	it('unfolds a category in the list when it is clicked on the chart', async () => {
		fetchSpendingDaily.mockResolvedValue({
			date_from: null,
			date_to: null,
			categories: [{ id: 3, name: 'Housing', total: '1500.00' }],
			days: [
				{
					date: '2026-11-02',
					total: '1500.00',
					categories: [{ id: 3, total: '1500.00', subcategories: [{ id: 30, total: '1500.00' }] }]
				}
			]
		});
		render(Page);

		await page.getByRole('button', { name: 'Show Housing in the list' }).click();
		await expect
			.element(page.getByRole('button', { name: /Housing/, expanded: true }))
			.toBeInTheDocument();
		await expect.element(page.getByText('Rent')).toBeInTheDocument();
	});

	it('unticking a category leaves it out of the list total and the chart, and remembers it', async () => {
		fetchSpendingDaily.mockResolvedValue({
			date_from: null,
			date_to: null,
			categories: [
				{ id: 3, name: 'Housing', total: '1500.00' },
				{ id: 1, name: 'Food', total: '12.50' }
			],
			days: [
				{
					date: '2026-11-02',
					total: '1512.50',
					categories: [
						{ id: 3, total: '1500.00', subcategories: [{ id: 30, total: '1500.00' }] },
						{ id: 1, total: '12.50', subcategories: [{ id: 10, total: '12.50' }] }
					]
				}
			]
		});
		render(Page);

		const legend = page.getByRole('list', { name: 'Categories' });
		await expect.element(legend.getByText('Housing')).toBeInTheDocument();
		await page.getByRole('checkbox', { name: 'Include Housing' }).click();

		await expect.element(page.getByText('Total of selected')).toBeInTheDocument();
		await expect.element(legend.getByText('Housing')).not.toBeInTheDocument();
		await expect.element(legend.getByText('Food')).toBeInTheDocument();
		expect(JSON.parse(localStorage.getItem('spending.excluded')!)).toEqual([30]);

		const all = page.getByRole('checkbox', { name: 'Include all' });
		await all.click();
		await expect.element(legend.getByText('Housing')).toBeInTheDocument();
		expect(JSON.parse(localStorage.getItem('spending.excluded')!)).toEqual([]);

		await all.click();
		await expect.element(page.getByText(/Nothing selected/)).toBeInTheDocument();
		expect(JSON.parse(localStorage.getItem('spending.excluded')!).sort()).toEqual([10, 30]);
	});

	it('restores unticked subcategories from a previous visit', async () => {
		localStorage.setItem('spending.excluded', JSON.stringify([30]));
		render(Page);

		await expect.element(page.getByRole('checkbox', { name: 'Include Housing' })).not.toBeChecked();
		await expect.element(page.getByText('Total of selected')).toBeInTheDocument();
	});

	it('shows the error detail when a report fails', async () => {
		fetchSpending.mockRejectedValue(new ApiError(500, 'Boom'));
		render(Page);
		await expect.element(page.getByText('Boom')).toBeInTheDocument();
	});
});
