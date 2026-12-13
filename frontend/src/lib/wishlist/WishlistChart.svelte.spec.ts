import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import WishlistChart from './WishlistChart.svelte';
import { makeReport } from './fixtures';

describe('WishlistChart', () => {
	it('draws a balance line, and a deposit and outflow bar per month where non-zero', async () => {
		const report = makeReport();
		render(WishlistChart, { report, loading: false, error: '' });

		await expect.element(page.getByRole('img', { name: /fund balance/ })).toBeInTheDocument();
		await expect.element(page.getByTestId('balance-line')).toBeInTheDocument();
		const legend = page.getByTestId('chart-legend');
		await expect.element(legend.getByText('Balance')).toBeInTheDocument();
		await expect.element(legend.getByText('Deposits')).toBeInTheDocument();
		await expect.element(legend.getByText('Outflows')).toBeInTheDocument();

		const drawn = (id: string) =>
			page
				.getByTestId(id)
				.elements()
				.filter((el) => el.getAttribute('d'));
		const deposits = report.months.filter((m) => Number(m.deposit) > 0).length;
		const outflows = report.months.filter((m) => Number(m.outflow) > 0).length;
		expect(drawn('deposit-bar')).toHaveLength(deposits);
		expect(drawn('outflow-bar')).toHaveLength(outflows);
	});

	it('shows a tooltip with the month figures on hover', async () => {
		render(WishlistChart, { report: makeReport(), loading: false, error: '' });

		await page.getByTestId('chart-hit').nth(1).hover();
		const tip = page.getByRole('tooltip');
		await expect.element(tip).toHaveTextContent('Dec 2026');
		await expect.element(tip).toHaveTextContent('+1141.67');
		await expect.element(tip).toHaveTextContent('−12000.00');
		await expect.element(tip).toHaveTextContent('-9058.33');
	});

	it('labels the lowest negative balance and the end of the line', async () => {
		render(WishlistChart, { report: makeReport(), loading: false, error: '' });
		await expect.element(page.getByText('-9.1k', { exact: true })).toBeInTheDocument();
		await expect.element(page.getByText('-7.5k', { exact: true })).toBeInTheDocument();
	});

	it('shows loading and error states', async () => {
		const { rerender } = render(WishlistChart, { report: null, loading: true, error: '' });
		await expect.element(page.getByText('Loading…')).toBeInTheDocument();
		await rerender({ report: null, loading: false, error: 'Boom.' });
		await expect.element(page.getByText('Boom.')).toBeInTheDocument();
	});
});
