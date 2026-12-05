import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import SpendingSummary from './SpendingSummary.svelte';
import type { SpendingReport } from './types';

vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

const report: SpendingReport = {
	date_from: '2026-07-01',
	date_to: '2026-07-31',
	total: '300.00',
	categories: [
		{
			id: 1,
			name: 'Food',
			kind: 'expense',
			total: '200.00',
			subcategories: [{ id: 10, name: 'Groceries', total: '200.00' }]
		},
		{
			id: 2,
			name: 'Transport',
			kind: 'expense',
			total: '100.00',
			subcategories: [{ id: 20, name: 'Fuel', total: '100.00' }]
		}
	]
};

describe('SpendingSummary', () => {
	it('shows the total and category rows', async () => {
		render(SpendingSummary, { report, loading: false, error: '', label: 'This month' });

		await expect.element(page.getByText('This month')).toBeInTheDocument();
		await expect.element(page.getByText('300.00')).toBeInTheDocument();
		await expect.element(page.getByText('Food')).toBeInTheDocument();
		await expect.element(page.getByText('Transport')).toBeInTheDocument();
	});

	it('hides subcategories until a category is expanded', async () => {
		render(SpendingSummary, { report, loading: false, error: '', label: 'This month' });

		await expect.element(page.getByText('Groceries')).not.toBeInTheDocument();
		await page.getByRole('button', { name: /Food/ }).click();
		await expect.element(page.getByText('Groceries')).toBeInTheDocument();
	});

	it('renders no transaction links by default', async () => {
		render(SpendingSummary, { report, loading: false, error: '', label: 'This month' });
		await expect.element(page.getByText('Food')).toBeInTheDocument();
		expect(page.getByRole('link').elements()).toHaveLength(0);
	});

	it('links categories and subcategories when transactionsQuery is given', async () => {
		render(SpendingSummary, {
			report,
			loading: false,
			error: '',
			label: 'This month',
			transactionsQuery: (f: { category?: number; subcategory?: number }) =>
				f.category ? `category=${f.category}` : `subcategory=${f.subcategory}`
		});

		await expect
			.element(page.getByRole('link', { name: 'Show Transport transactions' }))
			.toHaveAttribute('href', '/transactions?category=2');

		await page.getByRole('button', { name: /Food/ }).click();
		await expect
			.element(page.getByRole('link', { name: /Groceries/ }))
			.toHaveAttribute('href', '/transactions?subcategory=10');
	});

	it('does not link the synthetic transfers-to-own-accounts group', async () => {
		render(SpendingSummary, {
			report: {
				...report,
				categories: [
					...report.categories,
					{
						id: 0,
						name: 'Transfers to own accounts',
						kind: 'transfer',
						total: '250.00',
						subcategories: [{ id: -3, name: 'Everyday Savings', total: '250.00' }]
					}
				]
			},
			loading: false,
			error: '',
			label: 'This month',
			transactionsQuery: (f: { category?: number; subcategory?: number }) =>
				`category=${f.category ?? ''}`
		});

		await expect
			.element(page.getByRole('link', { name: 'Show Food transactions' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('link', { name: 'Show Transfers to own accounts transactions' }))
			.not.toBeInTheDocument();
		await page.getByRole('button', { name: /Transfers to own accounts/ }).click();
		await expect.element(page.getByText('Everyday Savings')).toBeInTheDocument();
		await expect
			.element(page.getByRole('link', { name: /Everyday Savings/ }))
			.not.toBeInTheDocument();
	});

	it('unfolds the categories in a focus request, again when seq changes', async () => {
		const props = $state({
			report,
			loading: false,
			error: '',
			label: 'This month',
			focus: { ids: [2], seq: 1 } as { ids: number[]; seq: number } | null
		});
		render(SpendingSummary, props);

		const transport = page.getByRole('button', { name: /Transport/ });
		await expect.element(transport).toHaveAttribute('aria-expanded', 'true');
		await expect.element(page.getByText('Fuel')).toBeInTheDocument();

		await transport.click();
		await expect.element(page.getByText('Fuel')).not.toBeInTheDocument();
		props.focus = { ids: [2], seq: 2 };
		await expect.element(page.getByText('Fuel')).toBeInTheDocument();
	});

	it('renders the empty state when there is no spending', async () => {
		render(SpendingSummary, {
			report: { date_from: null, date_to: null, total: '0.00', categories: [] },
			loading: false,
			error: '',
			label: 'All time'
		});

		await expect.element(page.getByText('No spending in this period.')).toBeInTheDocument();
	});

	it('shows the error message', async () => {
		render(SpendingSummary, {
			report: null,
			loading: false,
			error: 'Failed to load spending.',
			label: 'This month'
		});

		await expect.element(page.getByText('Failed to load spending.')).toBeInTheDocument();
	});
});
