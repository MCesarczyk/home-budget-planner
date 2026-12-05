import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { ApiError } from '$lib/api/client';
import { auth } from '$lib/auth/auth.store.svelte';
import type { Category, Paginated, Subcategory, Transaction } from '$lib/transactions/types';
import {
	currentMonth,
	currentYear,
	monthRange,
	shiftMonth,
	yearRange
} from '$lib/transactions/helpers';
import * as api from '$lib/transactions/api';
import { resetNav, setUrl } from './nav.mock.svelte';
import Page from './+page.svelte';

// Filters live in the URL, so mock $app/state + $app/navigation with a shared
// reactive URL (see nav.mock) that `goto` rewrites.
vi.mock('$app/state', async () => ({ page: (await import('./nav.mock.svelte')).page }));
vi.mock('$app/navigation', async () => ({ goto: (await import('./nav.mock.svelte')).goto }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/transactions/api', () => ({
	fetchTransactions: vi.fn(),
	fetchCategories: vi.fn(),
	fetchSubcategories: vi.fn(),
	fetchSpending: vi.fn(),
	fetchSpendingMonthly: vi.fn(),
	fetchSpendingDaily: vi.fn(),
	fetchAccounts: vi.fn(),
	createTransaction: vi.fn(),
	updateTransaction: vi.fn(),
	deleteTransaction: vi.fn(),
	PAGE_SIZE: 50
}));

const fetchTransactions = vi.mocked(api.fetchTransactions);
const fetchCategories = vi.mocked(api.fetchCategories);
const fetchSubcategories = vi.mocked(api.fetchSubcategories);
const fetchSpending = vi.mocked(api.fetchSpending);
const fetchSpendingMonthly = vi.mocked(api.fetchSpendingMonthly);
const fetchSpendingDaily = vi.mocked(api.fetchSpendingDaily);
const fetchAccounts = vi.mocked(api.fetchAccounts);

const emptyReport = { date_from: null, date_to: null, total: '0.00', categories: [] };

const categories: Category[] = [
	{ id: 1, name: 'Food', kind: 'expense' },
	{ id: 2, name: 'Work', kind: 'income' }
];
const subcategories: Subcategory[] = [
	{ id: 10, name: 'Groceries', category: 1 },
	{ id: 11, name: 'Salary', category: 2 }
];

const expense: Transaction = {
	id: 1,
	type: 'expense',
	tx_date: '2026-07-01',
	amount: '12.50',
	comment: 'lunch',
	affects_cashflow: true,
	source_account: { id: 1, name: 'Checking' },
	destination_account: null,
	subcategory: { id: 1, name: 'Groceries', category: { id: 1, name: 'Food', kind: 'expense' } }
};
const income: Transaction = {
	id: 2,
	type: 'income',
	tx_date: '2026-07-02',
	amount: '100.00',
	comment: '',
	affects_cashflow: true,
	source_account: null,
	destination_account: { id: 2, name: 'Savings' },
	subcategory: { id: 2, name: 'Salary', category: { id: 2, name: 'Work', kind: 'income' } }
};
const transfer: Transaction = {
	id: 3,
	type: 'transfer',
	tx_date: '2026-07-03',
	amount: '50.00',
	comment: '',
	affects_cashflow: true,
	source_account: { id: 1, name: 'Checking' },
	destination_account: { id: 2, name: 'Savings' },
	subcategory: null
};

function envelope(results: Transaction[], count = results.length): Paginated<Transaction> {
	return { count, next: null, previous: null, results };
}

beforeEach(async () => {
	// Layout is breakpoint-driven, so pin a desktop viewport unless a test opts out.
	await page.viewport(1024, 768);
	vi.clearAllMocks();
	resetNav();
	fetchCategories.mockResolvedValue(categories);
	fetchSubcategories.mockResolvedValue(subcategories);
	fetchSpending.mockResolvedValue(emptyReport);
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
	fetchAccounts.mockResolvedValue([]);
	auth.user = { id: 1, username: 'ada', email: 'a@b.c', is_staff: false };
	auth.loading = false;
});
afterEach(() => {
	auth.user = null;
	auth.loading = true;
});

describe('transactions page', () => {
	it('renders a row per transaction with derived type, signed amount and category', async () => {
		fetchTransactions.mockResolvedValue(envelope([expense, income, transfer]));
		render(Page);

		await expect.element(page.getByText('Food · Groceries')).toBeInTheDocument();
		await expect.element(page.getByText('−12.50')).toBeInTheDocument();
		await expect.element(page.getByText('+100.00')).toBeInTheDocument();
		await expect.element(page.getByText('lunch')).toBeInTheDocument();
	});

	it('labels a transfer with both account legs and no category', async () => {
		fetchTransactions.mockResolvedValue(envelope([transfer]));
		render(Page);

		await expect.element(page.getByText('Checking → Savings')).toBeInTheDocument();
		await expect.element(page.getByText('—')).toBeInTheDocument();
	});

	it('shows the error detail when the request fails', async () => {
		fetchTransactions.mockRejectedValue(new ApiError(500, 'Server exploded.'));
		render(Page);

		await expect.element(page.getByText('Server exploded.')).toBeInTheDocument();
	});

	it('defaults to the current month and switches to no filter when All is chosen', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		expect(fetchTransactions).toHaveBeenCalledWith(monthRange(currentMonth()), 1);

		await page.getByRole('button', { name: 'All' }).click();

		await expect.element(page.getByText('No transactions yet.')).toBeInTheDocument();
		await vi.waitFor(() => expect(fetchTransactions).toHaveBeenLastCalledWith({}, 1));
	});

	it('filters by the whole calendar year when Year is chosen', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		await page.getByRole('button', { name: 'Year' }).click();

		await expect.element(page.getByText('No transactions this year.')).toBeInTheDocument();
		await vi.waitFor(() =>
			expect(fetchTransactions).toHaveBeenLastCalledWith(yearRange(currentYear()), 1)
		);
	});

	it('reloads with the previous month when stepping back', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		await page.getByRole('button', { name: 'Previous month' }).click();

		const expected = monthRange(shiftMonth(currentMonth(), -1));
		await vi.waitFor(() => expect(fetchTransactions).toHaveBeenLastCalledWith(expected, 1));
	});

	it('steps forward a page and requests the next page from the server', async () => {
		fetchTransactions.mockResolvedValue(envelope([expense], 120));
		render(Page);

		await expect.element(page.getByText('Page 1 of 3')).toBeInTheDocument();
		await page.getByRole('button', { name: 'Next page' }).click();

		await expect.element(page.getByText('Page 2 of 3')).toBeInTheDocument();
		await vi.waitFor(() =>
			expect(fetchTransactions).toHaveBeenLastCalledWith(monthRange(currentMonth()), 2)
		);
	});

	it('resets to the first page when the filter changes', async () => {
		fetchTransactions.mockResolvedValue(envelope([expense], 120));
		render(Page);

		await expect.element(page.getByText('Page 1 of 3')).toBeInTheDocument();
		await page.getByRole('button', { name: 'Next page' }).click();
		await expect.element(page.getByText('Page 2 of 3')).toBeInTheDocument();

		await page.getByRole('button', { name: 'All' }).click();

		await expect.element(page.getByText('Page 1 of 3')).toBeInTheDocument();
		await vi.waitFor(() => expect(fetchTransactions).toHaveBeenLastCalledWith({}, 1));
	});

	it('filters by the selected category alongside the period', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');

		await vi.waitFor(() =>
			expect(fetchTransactions).toHaveBeenLastCalledWith(
				{ ...monthRange(currentMonth()), category: 1 },
				1
			)
		);
	});

	it('narrows the subcategory options to the chosen category', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');

		await expect.element(page.getByRole('option', { name: 'Groceries' })).toBeInTheDocument();
		await expect.element(page.getByRole('option', { name: 'Salary' })).not.toBeInTheDocument();
	});

	it('filters by the selected subcategory', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		await page.getByRole('combobox', { name: 'Subcategory' }).selectOptions('10');

		await vi.waitFor(() =>
			expect(fetchTransactions).toHaveBeenLastCalledWith(
				{ ...monthRange(currentMonth()), subcategory: 10 },
				1
			)
		);
	});

	it('loads the spending report for the current period', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		expect(fetchSpending).toHaveBeenCalledWith(monthRange(currentMonth()));

		await page.getByRole('button', { name: 'Year' }).click();
		await vi.waitFor(() =>
			expect(fetchSpending).toHaveBeenLastCalledWith(yearRange(currentYear()))
		);
	});

	it('loads spending per day in the month view and per month in the year/all views', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		expect(fetchSpendingDaily).toHaveBeenLastCalledWith(monthRange(currentMonth()));
		expect(fetchSpendingMonthly).not.toHaveBeenCalled();
		await expect.element(page.getByText('Spending by day')).toBeInTheDocument();

		await page.getByRole('button', { name: 'Year' }).click();
		await vi.waitFor(() =>
			expect(fetchSpendingMonthly).toHaveBeenLastCalledWith(yearRange(currentYear()))
		);
		await expect.element(page.getByText('Spending by month')).toBeInTheDocument();

		await page.getByRole('button', { name: 'All' }).click();
		await vi.waitFor(() => expect(fetchSpendingMonthly).toHaveBeenLastCalledWith({}));
	});

	it('does not re-scope the spending report by the category filter (dates only)', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		const before = fetchSpending.mock.calls.length;

		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');
		await vi.waitFor(() =>
			expect(fetchTransactions).toHaveBeenLastCalledWith(
				{ ...monthRange(currentMonth()), category: 1 },
				1
			)
		);

		expect(fetchSpending.mock.calls.length).toBe(before);
	});

	it('reads its filters from the URL on load (deep link)', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		setUrl('/transactions?month=2023-12&category=1');
		render(Page);

		await vi.waitFor(() =>
			expect(fetchTransactions).toHaveBeenLastCalledWith(
				{ ...monthRange('2023-12'), category: 1 },
				1
			)
		);
		await expect
			.element(page.getByRole('combobox', { name: 'Category', exact: true }))
			.toHaveValue('1');
	});

	it('writes the chosen filter into the URL', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');

		const { page: navPage } = await import('./nav.mock.svelte');
		await vi.waitFor(() => expect(navPage.url.searchParams.get('category')).toBe('1'));
	});

	it('renders the table on screens at or above the sm breakpoint', async () => {
		await page.viewport(1024, 768);
		fetchTransactions.mockResolvedValue(envelope([expense]));
		render(Page);

		await expect.element(page.getByRole('table')).toBeInTheDocument();
	});

	it('replaces the table with tiles below the sm breakpoint', async () => {
		await page.viewport(375, 812);
		fetchTransactions.mockResolvedValue(envelope([expense]));
		render(Page);

		await expect.element(page.getByText('Food · Groceries')).toBeInTheDocument();
		await expect.element(page.getByRole('table')).not.toBeInTheDocument();
	});

	it('opens the edit modal from a tile below the sm breakpoint', async () => {
		await page.viewport(375, 812);
		fetchTransactions.mockResolvedValue(envelope([expense]));
		render(Page);

		await page.getByRole('button', { name: /Food · Groceries/ }).click();

		await expect.element(page.getByRole('button', { name: 'Save' })).toBeInTheDocument();
	});

	it('opens the new-transaction modal from the toolbar button', async () => {
		fetchTransactions.mockResolvedValue(envelope([]));
		render(Page);

		await expect.element(page.getByText('No transactions this month.')).toBeInTheDocument();
		await page.getByRole('button', { name: 'New transaction' }).click();

		await expect.element(page.getByRole('button', { name: 'Save' })).toBeInTheDocument();
	});
});
