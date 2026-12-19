import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import PurposesHistoryChart from './PurposesHistoryChart.svelte';
import type { PurposesHistoryReport } from './types';

const report: PurposesHistoryReport = {
	date_from: null,
	date_to: null,
	months: ['2026-01', '2026-02', '2026-03'],
	purposes: [
		{
			id: 3,
			name: 'Emergency Fund',
			target_amount: '10000.00',
			balances: ['1000.00', '1500.00', '2000.00']
		},
		{ id: 4, name: 'Vacation', target_amount: null, balances: ['300.00', '0.00', '250.00'] }
	]
};

function purposes(n: number): PurposesHistoryReport {
	return {
		...report,
		purposes: Array.from({ length: n }, (_, i) => ({
			id: i + 1,
			name: `P${i + 1}`,
			target_amount: null,
			balances: ['10.00', '20.00', '30.00']
		}))
	};
}

describe('PurposesHistoryChart', () => {
	it('draws a line per purpose with a legend and month labels', async () => {
		const { container } = render(PurposesHistoryChart, { report, loading: false, error: '' });
		await expect.element(page.getByRole('button', { name: 'Emergency Fund' })).toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Vacation' })).toBeInTheDocument();
		await expect.element(page.getByText('Jan 26', { exact: true })).toBeInTheDocument();
		expect(container.querySelectorAll('[data-testid="purpose-line"]')).toHaveLength(2);
	});

	it('hides and shows a purpose from the legend', async () => {
		const { container } = render(PurposesHistoryChart, { report, loading: false, error: '' });
		const toggle = page.getByRole('button', { name: 'Vacation' });
		await toggle.click();
		await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
		expect(container.querySelectorAll('[data-testid="purpose-line"]')).toHaveLength(1);
		await toggle.click();
		expect(container.querySelectorAll('[data-testid="purpose-line"]')).toHaveLength(2);
	});

	it('keeps each purpose colour when another is hidden', async () => {
		const { container } = render(PurposesHistoryChart, { report, loading: false, error: '' });
		const lines = () =>
			[...container.querySelectorAll<SVGPathElement>('[data-testid="purpose-line"]')].map((l) =>
				l.getAttribute('style')
			);
		const [, vacationStyle] = lines();
		await page.getByRole('button', { name: 'Emergency Fund' }).click();
		expect(lines()).toEqual([vacationStyle]);
	});

	it('lists every visible purpose for the hovered month', async () => {
		const { container } = render(PurposesHistoryChart, { report, loading: false, error: '' });
		const hits = container.querySelectorAll('[data-testid="chart-hit"]');
		hits[1].dispatchEvent(new PointerEvent('pointerenter'));
		const tip = page.getByRole('tooltip');
		await expect.element(tip).toHaveTextContent('Feb 26');
		await expect.element(tip).toHaveTextContent('Emergency Fund1500.00');
		await expect.element(tip).toHaveTextContent('Vacation0.00');
	});

	it('folds purposes past the eighth colour into Other', async () => {
		const { container } = render(PurposesHistoryChart, {
			report: purposes(10),
			loading: false,
			error: ''
		});
		await expect.element(page.getByRole('button', { name: 'P7', exact: true })).toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Other (3)' })).toBeInTheDocument();
		expect(page.getByRole('button', { name: 'P8', exact: true }).elements()).toHaveLength(0);
		expect(container.querySelectorAll('[data-testid="purpose-line"]')).toHaveLength(8);
	});

	it('renders the empty state when there is no history', async () => {
		render(PurposesHistoryChart, {
			report: { ...report, months: [] },
			loading: false,
			error: ''
		});
		await expect.element(page.getByText('No purpose history yet.')).toBeInTheDocument();
	});

	it('shows the error message', async () => {
		render(PurposesHistoryChart, { report: null, loading: false, error: 'History failed.' });
		await expect.element(page.getByText('History failed.')).toBeInTheDocument();
	});
});
