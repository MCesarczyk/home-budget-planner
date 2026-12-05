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

	it('has no checkboxes without ontoggle', async () => {
		render(SpendingSummary, { report, loading: false, error: '', label: 'This month' });
		await expect.element(page.getByText('Food')).toBeInTheDocument();
		expect(page.getByRole('checkbox').elements()).toHaveLength(0);
	});

	it('leaves excluded subcategories out of the totals', async () => {
		render(SpendingSummary, {
			report,
			loading: false,
			error: '',
			label: 'This month',
			excluded: new Set([20]),
			ontoggle: () => {}
		});

		await expect.element(page.getByText('Total of selected')).toBeInTheDocument();
		await expect.element(page.getByText('200.00').first()).toBeInTheDocument();
		await expect.element(page.getByText('300.00')).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('checkbox', { name: 'Include Transport' }))
			.not.toBeChecked();
		await expect.element(page.getByRole('checkbox', { name: 'Include Food' })).toBeChecked();
	});

	it('shows a partly ticked category as indeterminate with the included total', async () => {
		render(SpendingSummary, {
			report: {
				...report,
				total: '250.00',
				categories: [
					{
						id: 1,
						name: 'Food',
						kind: 'expense',
						total: '250.00',
						subcategories: [
							{ id: 10, name: 'Groceries', total: '200.00' },
							{ id: 11, name: 'Restaurants', total: '50.00' }
						]
					}
				]
			},
			loading: false,
			error: '',
			label: 'This month',
			excluded: new Set([11]),
			ontoggle: () => {}
		});

		const food = page.getByRole('checkbox', { name: 'Include Food' });
		await expect.element(food).toBePartiallyChecked();
		expect(page.getByText('200.00').elements()).toHaveLength(2); // total + Food
		await page.getByRole('button', { name: /Food/ }).click();
		await expect
			.element(page.getByRole('checkbox', { name: 'Include Restaurants' }))
			.not.toBeChecked();
	});

	it('unticks everything from the Include all checkbox when all is ticked', async () => {
		const ontoggle = vi.fn();
		render(SpendingSummary, {
			report,
			loading: false,
			error: '',
			label: 'This month',
			ontoggle
		});

		const all = page.getByRole('checkbox', { name: 'Include all' });
		await expect.element(all).toBeChecked();
		await all.click();
		expect(ontoggle).toHaveBeenLastCalledWith([10, 20], false);
	});

	it('shows Include all unticked when everything is excluded', async () => {
		render(SpendingSummary, {
			report,
			loading: false,
			error: '',
			label: 'This month',
			excluded: new Set([10, 20]),
			ontoggle: () => {}
		});

		const all = page.getByRole('checkbox', { name: 'Include all' });
		await expect.element(all).not.toBeChecked();
		await expect.element(all).not.toBePartiallyChecked();
	});

	it('reports which subcategories a checkbox includes or excludes', async () => {
		const ontoggle = vi.fn();
		render(SpendingSummary, {
			report,
			loading: false,
			error: '',
			label: 'This month',
			excluded: new Set([20]),
			ontoggle
		});

		await page.getByRole('checkbox', { name: 'Include Food' }).click();
		expect(ontoggle).toHaveBeenLastCalledWith([10], false);
		await page.getByRole('checkbox', { name: 'Include Transport' }).click();
		expect(ontoggle).toHaveBeenLastCalledWith([20], true);

		await page.getByRole('button', { name: /Food/ }).click();
		await page.getByRole('checkbox', { name: 'Include Groceries' }).click();
		expect(ontoggle).toHaveBeenLastCalledWith([10], false);

		const all = page.getByRole('checkbox', { name: 'Include all' });
		await expect.element(all).toBePartiallyChecked();
		await all.click();
		expect(ontoggle).toHaveBeenLastCalledWith([10, 20], true);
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
