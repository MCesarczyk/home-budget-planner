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

const openSettings = () => page.getByRole('button', { name: 'Chart visibility' }).click();
const toggle = (name: string) => page.getByRole('checkbox', { name });

function lines(container: HTMLElement) {
	return [...container.querySelectorAll<SVGPathElement>('[data-testid="series-line"]')];
}

describe('PurposesHistoryChart', () => {
	it('draws a line per purpose and liability with a compact legend', async () => {
		const { container } = render(PurposesHistoryChart, props());
		const legend = page.getByTestId('chart-legend');
		await expect.element(legend).toHaveTextContent(/Emergency Fund.*Vacation.*Car loan/);
		expect(page.getByRole('checkbox').elements()).toHaveLength(0);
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

	it('groups the visibility toggles in a settings modal', async () => {
		render(PurposesHistoryChart, props());
		await openSettings();
		const dialog = page.getByRole('dialog', { name: 'Chart visibility' });
		await expect.element(dialog).toHaveTextContent(/Purposes.*Emergency Fund.*Vacation/);
		await expect.element(dialog).toHaveTextContent(/Liabilities.*Car loan/);
		await page.getByRole('button', { name: 'Close dialog' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('hides and shows any series', async () => {
		const { container } = render(PurposesHistoryChart, props());
		await openSettings();
		const loan = toggle('Car loan');
		await expect.element(loan).toBeChecked();
		await loan.click();
		await expect.element(loan).not.toBeChecked();
		expect(lines(container).map((l) => l.dataset.kind)).toEqual(['purpose', 'purpose']);
		await expect.element(page.getByTestId('chart-legend')).not.toHaveTextContent('Car loan');
		await toggle('Vacation').click();
		expect(lines(container)).toHaveLength(1);
		await loan.click();
		expect(lines(container)).toHaveLength(2);
	});

	it('hides and shows everything at once', async () => {
		const { container } = render(PurposesHistoryChart, props());
		await openSettings();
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
		await openSettings();
		await toggle('Emergency Fund').click();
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
		await openSettings();
		await expect.element(toggle('P10')).toBeInTheDocument();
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
