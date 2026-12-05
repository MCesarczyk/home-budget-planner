import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import PeriodSwitcher from './PeriodSwitcher.svelte';

function setup(mode: 'all' | 'month' | 'year') {
	const props = {
		mode,
		month: '2026-11',
		year: '2026',
		onmode: vi.fn(),
		onmonth: vi.fn(),
		onyear: vi.fn()
	};
	render(PeriodSwitcher, props);
	return props;
}

describe('PeriodSwitcher', () => {
	it('marks the active mode and reports mode changes', async () => {
		const props = setup('month');
		await expect
			.element(page.getByRole('button', { name: 'Month', exact: true }))
			.toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: 'Year', exact: true }).click();
		expect(props.onmode).toHaveBeenCalledWith('year');
	});

	it('steps the month in month mode', async () => {
		const props = setup('month');
		await page.getByRole('button', { name: 'Previous month' }).click();
		expect(props.onmonth).toHaveBeenCalledWith('2026-10');
		await page.getByRole('button', { name: 'Next month' }).click();
		expect(props.onmonth).toHaveBeenLastCalledWith('2026-12');
	});

	it('steps the year in year mode', async () => {
		const props = setup('year');
		await page.getByRole('button', { name: 'Next year' }).click();
		expect(props.onyear).toHaveBeenCalledWith('2027');
	});

	it('shows no stepper for all time', async () => {
		setup('all');
		await expect
			.element(page.getByRole('button', { name: 'Previous month' }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Previous year' }))
			.not.toBeInTheDocument();
	});
});
