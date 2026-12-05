import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import SpendingTrendChart from './SpendingTrendChart.svelte';
import type { SpendingMonthlyReport } from './types';

const report: SpendingMonthlyReport = {
	date_from: '2026-01-01',
	date_to: '2026-12-31',
	categories: [
		{ id: 1, name: 'Housing', total: '3000.00' },
		{ id: 2, name: 'Food', total: '900.00' }
	],
	months: [
		{
			month: '2026-01',
			total: '2000.00',
			categories: [
				{ id: 1, total: '1500.00', subcategories: [{ id: 11, total: '1500.00' }] },
				{ id: 2, total: '500.00', subcategories: [{ id: 21, total: '500.00' }] }
			]
		},
		{
			month: '2026-02',
			total: '1900.00',
			categories: [
				{ id: 1, total: '1500.00', subcategories: [{ id: 11, total: '1500.00' }] },
				{ id: 2, total: '400.00', subcategories: [{ id: 21, total: '400.00' }] }
			]
		}
	]
};

function manyCategories(n: number): SpendingMonthlyReport {
	const categories = Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		name: `Cat ${i + 1}`,
		total: String((n - i) * 100)
	}));
	return {
		date_from: null,
		date_to: null,
		categories,
		months: [
			{
				month: '2026-03',
				total: String(categories.reduce((s, c) => s + Number(c.total), 0)),
				categories: categories.map((c) => ({
					id: c.id,
					total: c.total,
					subcategories: [{ id: c.id * 10 + 1, total: c.total }]
				}))
			}
		]
	};
}

describe('SpendingTrendChart', () => {
	it('renders a legend entry per category and month labels', async () => {
		render(SpendingTrendChart, { report, loading: false, error: '', label: 'This year' });

		const legend = page.getByRole('list', { name: 'Categories' });
		await expect.element(legend.getByText('Housing')).toBeInTheDocument();
		await expect.element(legend.getByText('Food')).toBeInTheDocument();
		await expect.element(page.getByText('Jan 26', { exact: true })).toBeInTheDocument();
		await expect.element(page.getByText('Feb 26', { exact: true })).toBeInTheDocument();
	});

	it('stacks one segment per category per month', async () => {
		const { container } = render(SpendingTrendChart, {
			report,
			loading: false,
			error: '',
			label: 'This year'
		});
		// Bottom segments are rects, top segments rounded paths.
		expect(container.querySelectorAll('svg path').length).toBe(2);
		const segs = container.querySelectorAll('svg rect:not([data-testid="period-hit"])');
		expect(segs.length).toBe(2);
	});

	it('keeps eight categories as-is and folds the tail into Other past that', async () => {
		const eight = render(SpendingTrendChart, {
			report: manyCategories(8),
			loading: false,
			error: '',
			label: 'All time'
		});
		await expect.element(page.getByText('Cat 8')).toBeInTheDocument();
		eight.unmount();

		render(SpendingTrendChart, {
			report: manyCategories(10),
			loading: false,
			error: '',
			label: 'All time'
		});
		await expect.element(page.getByText('Cat 7')).toBeInTheDocument();
		await expect.element(page.getByText('Other (3)')).toBeInTheDocument();
		await expect.element(page.getByText('Cat 8')).not.toBeInTheDocument();
	});

	it('shows a per-month breakdown on hover', async () => {
		const { container } = render(SpendingTrendChart, {
			report,
			loading: false,
			error: '',
			label: 'This year'
		});
		const hit = container.querySelector('[data-testid="period-hit"]')!;
		hit.dispatchEvent(new MouseEvent('mouseenter'));

		const tooltip = page.getByRole('tooltip');
		await expect.element(tooltip).toBeInTheDocument();
		await expect.element(tooltip.getByText('Jan 26')).toBeInTheDocument();
		await expect.element(tooltip.getByText('Housing')).toBeInTheDocument();
	});

	it('fills months without spending so the time axis is continuous', async () => {
		render(SpendingTrendChart, {
			report: {
				date_from: '2026-01-01',
				date_to: '2026-04-30',
				categories: [{ id: 1, name: 'Housing', total: '1500.00' }],
				months: [
					{
						month: '2026-02',
						total: '1500.00',
						categories: [{ id: 1, total: '1500.00', subcategories: [{ id: 11, total: '1500.00' }] }]
					}
				]
			},
			loading: false,
			error: '',
			label: 'Last 12 months'
		});
		for (const m of ['Jan 26', 'Feb 26', 'Mar 26', 'Apr 26']) {
			await expect.element(page.getByText(m, { exact: true })).toBeInTheDocument();
		}
	});

	it('emphasises the highlighted month', async () => {
		const { container } = render(SpendingTrendChart, {
			report,
			loading: false,
			error: '',
			label: 'Last 12 months',
			highlight: '2026-02'
		});
		expect(container.querySelectorAll('[data-testid="highlight"]').length).toBe(1);
	});

	it('draws a bar slot per day of the month for a daily report', async () => {
		const { container } = render(SpendingTrendChart, {
			report: {
				date_from: '2026-11-01',
				date_to: '2026-11-30',
				categories: [{ id: 1, name: 'Food', total: '60.00' }],
				days: [
					{
						date: '2026-11-03',
						total: '40.00',
						categories: [{ id: 1, total: '40.00', subcategories: [{ id: 11, total: '40.00' }] }]
					},
					{
						date: '2026-11-17',
						total: '20.00',
						categories: [{ id: 1, total: '20.00', subcategories: [{ id: 11, total: '20.00' }] }]
					}
				]
			},
			loading: false,
			error: '',
			label: 'This month',
			highlight: '2026-11-17'
		});
		await expect.element(page.getByText('Spending by day')).toBeInTheDocument();
		expect(container.querySelectorAll('[data-testid="period-hit"]').length).toBe(30);
		expect(container.querySelectorAll('[data-testid="highlight"]').length).toBe(1);

		container
			.querySelectorAll('[data-testid="period-hit"]')[2]
			.dispatchEvent(new MouseEvent('mouseenter'));
		await expect.element(page.getByRole('tooltip').getByText('Tue 3 Nov')).toBeInTheDocument();
	});

	it('offers a table view', async () => {
		render(SpendingTrendChart, { report, loading: false, error: '', label: 'This year' });
		await page.getByRole('button', { name: 'Show as table' }).click();
		await expect.element(page.getByRole('table')).toBeInTheDocument();
		const table = page.getByRole('table');
		await expect.element(table.getByText('Housing')).toBeInTheDocument();
		await expect.element(table.getByText('2,000.00')).toBeInTheDocument();
	});

	it('has no clickable legend without oncategoryclick', async () => {
		render(SpendingTrendChart, { report, loading: false, error: '', label: 'This year' });
		await expect.element(page.getByText('Housing')).toBeInTheDocument();
		expect(page.getByRole('button', { name: /in the list/ }).elements()).toHaveLength(0);
	});

	it('reports the category of a clicked legend entry, all folded ids for Other', async () => {
		const oncategoryclick = vi.fn();
		render(SpendingTrendChart, {
			report: manyCategories(10),
			loading: false,
			error: '',
			label: 'All time',
			oncategoryclick
		});
		await page.getByRole('button', { name: 'Show Cat 2 in the list' }).click();
		expect(oncategoryclick).toHaveBeenLastCalledWith([2]);
		await page.getByRole('button', { name: 'Show Other (3) in the list' }).click();
		expect(oncategoryclick).toHaveBeenLastCalledWith([8, 9, 10]);
	});

	it('reports the category of a clicked bar segment', async () => {
		const oncategoryclick = vi.fn();
		const { container } = render(SpendingTrendChart, {
			report,
			loading: false,
			error: '',
			label: 'This year',
			oncategoryclick
		});
		await expect.element(page.getByText('Jan 26', { exact: true })).toBeInTheDocument();
		// January: Housing at the baseline (rect), Food on top (rounded path).
		const hit = container.querySelector('[data-testid="period-hit"]')!;
		const clickAt = (el: Element) => {
			const r = el.getBoundingClientRect();
			hit.dispatchEvent(
				new MouseEvent('click', {
					bubbles: true,
					clientX: r.left + r.width / 2,
					clientY: r.top + r.height / 2
				})
			);
		};
		clickAt(container.querySelector('svg path')!);
		expect(oncategoryclick).toHaveBeenLastCalledWith([2]);
		clickAt(container.querySelector('svg rect[style*="fill"]')!);
		expect(oncategoryclick).toHaveBeenLastCalledWith([1]);

		// An empty month (March has no spending): nothing.
		oncategoryclick.mockClear();
		const march = container.querySelectorAll('[data-testid="period-hit"]')[2];
		const box = march.getBoundingClientRect();
		march.dispatchEvent(
			new MouseEvent('click', {
				bubbles: true,
				clientX: box.left + box.width / 2,
				clientY: box.bottom - 2
			})
		);
		expect(oncategoryclick).not.toHaveBeenCalled();
	});

	it('renders the empty and error states', async () => {
		const empty = render(SpendingTrendChart, {
			report: { ...report, categories: [], months: [] },
			loading: false,
			error: '',
			label: 'This year'
		});
		await expect.element(page.getByText('No spending in this period.')).toBeInTheDocument();
		empty.unmount();

		render(SpendingTrendChart, {
			report: null,
			loading: false,
			error: 'Failed to load spending trend.',
			label: 'This year'
		});
		await expect.element(page.getByText('Failed to load spending trend.')).toBeInTheDocument();
	});

	it('leaves excluded subcategories out of the bars, legend and table', async () => {
		render(SpendingTrendChart, {
			report,
			loading: false,
			error: '',
			label: 'This year',
			excluded: new Set([21])
		});

		const legend = page.getByRole('list', { name: 'Categories' });
		await expect.element(legend.getByText('Housing')).toBeInTheDocument();
		await expect.element(legend.getByText('Food')).not.toBeInTheDocument();

		await page.getByRole('button', { name: 'Show as table' }).click();
		const table = page.getByRole('table');
		await expect.element(table.getByText('Food')).not.toBeInTheDocument();
		// Each month's total is Housing alone now.
		expect(table.getByText(/^1,?500\.00$/).elements().length).toBeGreaterThanOrEqual(4);
	});

	it("keeps a category's colour when another is excluded", async () => {
		const { container } = render(SpendingTrendChart, {
			report,
			loading: false,
			error: '',
			label: 'This year',
			excluded: new Set([11])
		});
		await expect
			.element(page.getByRole('list', { name: 'Categories' }).getByText('Food'))
			.toBeInTheDocument();
		const fills = [...container.querySelectorAll('svg rect, svg path')]
			.map((el) => (el as SVGElement).style.fill)
			.filter(Boolean);
		expect(fills.length).toBeGreaterThan(0);
		expect(new Set(fills)).toEqual(new Set(['var(--s2)']));
	});

	it('says nothing is selected when every category is excluded', async () => {
		render(SpendingTrendChart, {
			report,
			loading: false,
			error: '',
			label: 'This year',
			excluded: new Set([11, 21])
		});
		await expect.element(page.getByText(/Nothing selected/)).toBeInTheDocument();
	});
});
