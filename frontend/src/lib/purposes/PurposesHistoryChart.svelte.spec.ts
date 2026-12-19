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
	],
	liabilities: [{ id: 9, name: 'Car loan', balances: ['-2000.00', '-1500.00', '-1000.00'] }]
};

const props = (overrides: Partial<PurposesHistoryReport> = {}) => ({
	report: { ...report, ...overrides },
	loading: false,
	error: ''
});

function lines(container: HTMLElement) {
	return [...container.querySelectorAll<SVGPathElement>('[data-testid="series-line"]')];
}

describe('PurposesHistoryChart', () => {
	it('draws a line per purpose and liability, grouped in the legend', async () => {
		const { container } = render(PurposesHistoryChart, props());
		const legend = page.getByTestId('chart-legend');
		await expect.element(legend).toHaveTextContent(/Purposes.*Emergency Fund.*Vacation/);
		await expect.element(legend).toHaveTextContent(/Liabilities.*Car loan/);
		await expect.element(page.getByText('Jan 26', { exact: true })).toBeInTheDocument();
		expect(lines(container).map((l) => l.dataset.kind)).toEqual([
			'purpose',
			'purpose',
			'liability'
		]);
	});

	it('dashes liabilities and keeps purposes solid', async () => {
		const { container } = render(PurposesHistoryChart, props());
		const [fund, , loan] = lines(container);
		expect(fund.getAttribute('stroke-dasharray')).toBeNull();
		expect(loan.getAttribute('stroke-dasharray')).toBe('6 4');
	});

	it('hides and shows any series from the legend', async () => {
		const { container } = render(PurposesHistoryChart, props());
		const loan = page.getByRole('button', { name: 'Car loan' });
		await loan.click();
		await expect.element(loan).toHaveAttribute('aria-pressed', 'false');
		expect(lines(container).map((l) => l.dataset.kind)).toEqual(['purpose', 'purpose']);
		await page.getByRole('button', { name: 'Vacation' }).click();
		expect(lines(container)).toHaveLength(1);
		await loan.click();
		expect(lines(container)).toHaveLength(2);
	});

	it('hides and shows everything at once', async () => {
		const { container } = render(PurposesHistoryChart, props());
		const showAll = page.getByRole('button', { name: 'Show all' });
		await expect.element(showAll).toBeDisabled();
		await page.getByRole('button', { name: 'Hide all' }).click();
		await expect.element(page.getByText('Everything is hidden')).toBeInTheDocument();
		expect(lines(container)).toHaveLength(0);
		await showAll.click();
		expect(lines(container)).toHaveLength(3);
	});

	it('keeps each series colour when another is hidden', async () => {
		const { container } = render(PurposesHistoryChart, props());
		const style = () => lines(container).map((l) => l.getAttribute('style'));
		const [, vacation, loan] = style();
		await page.getByRole('button', { name: 'Emergency Fund' }).click();
		expect(style()).toEqual([vacation, loan]);
	});

	it('gives every purpose its own toggle, even past the eighth colour', async () => {
		const many = Array.from({ length: 10 }, (_, i) => ({
			id: i + 1,
			name: `P${i + 1}`,
			target_amount: null,
			balances: ['10.00', '20.00', '30.00']
		}));
		const { container } = render(PurposesHistoryChart, props({ purposes: many }));
		await expect.element(page.getByRole('button', { name: 'P10' })).toBeInTheDocument();
		const purposeLines = lines(container).filter((l) => l.dataset.kind === 'purpose');
		expect(purposeLines).toHaveLength(10);
		// The ninth repeats the first hue, told apart by its line pattern.
		expect(purposeLines[8].getAttribute('style')).toBe(purposeLines[0].getAttribute('style'));
		expect(purposeLines[8].getAttribute('stroke-dasharray')).toBe('1 4');
	});

	it('lists every visible series for the hovered month', async () => {
		const { container } = render(PurposesHistoryChart, props());
		container
			.querySelectorAll('[data-testid="chart-hit"]')[1]
			.dispatchEvent(new PointerEvent('pointerenter'));
		const tip = page.getByRole('tooltip');
		await expect.element(tip).toHaveTextContent('Feb 26');
		await expect.element(tip).toHaveTextContent('Emergency Fund1500.00');
		await expect.element(tip).toHaveTextContent('Vacation0.00');
		await expect.element(tip).toHaveTextContent('Car loan-1500.00');
	});

	it('renders the empty state when there is no history', async () => {
		render(PurposesHistoryChart, props({ months: [] }));
		await expect.element(page.getByText('No history yet.')).toBeInTheDocument();
	});

	it('shows the error message', async () => {
		render(PurposesHistoryChart, { report: null, loading: false, error: 'History failed.' });
		await expect.element(page.getByText('History failed.')).toBeInTheDocument();
	});
});
