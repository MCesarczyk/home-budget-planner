import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import WishlistSchedule from './WishlistSchedule.svelte';
import { makeReport } from './fixtures';

describe('WishlistSchedule', () => {
	it('renders one row per month with the running balance', async () => {
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '' });

		await expect.element(page.getByText('Nov 2026')).toBeInTheDocument();
		await expect.element(page.getByText('Dec 2026')).toBeInTheDocument();
		await expect.element(page.getByText('now')).toBeInTheDocument();
		await expect.element(page.getByText('= 1800.00')).toBeInTheDocument();
		expect(page.getByTestId('schedule-row').elements()).toHaveLength(6);
	});

	it('highlights a negative closing balance', async () => {
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '' });
		await expect.element(page.getByText('= -9058.33')).toHaveClass(/text-red-600/);
	});

	it('tags where each planned deposit comes from', async () => {
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '' });

		await expect.element(page.getByText('budget', { exact: true })).toBeInTheDocument();
		// Inherited amounts get no tag, just a muted colour.
		expect(page.getByText('inherited', { exact: true }).elements()).toHaveLength(0);
		expect(page.getByText('budget', { exact: true }).elements()).toHaveLength(1);
		await expect
			.element(page.getByTitle('Inherited from the budget plan for Oct 2026'))
			.toHaveClass(/text-emerald-600\/50/);
		await expect
			.element(page.getByTitle('From the budget plan for Mar 2027', { exact: true }))
			.not.toHaveClass(/text-emerald-600\/50/);
		await expect.element(page.getByText('manual', { exact: true })).toBeInTheDocument();
		await expect.element(page.getByText('not planned')).toHaveClass(/text-amber-700/);
		await expect
			.element(page.getByTitle('Inherited from the budget plan for Oct 2026'))
			.toHaveTextContent('+1141.67');
		await expect
			.element(page.getByTitle('From the budget plan for Mar 2027', { exact: true }))
			.toHaveTextContent('+1141.67');
	});

	it('lets every planned month be edited, but not the current one', async () => {
		render(WishlistSchedule, {
			report: makeReport(),
			loading: false,
			error: '',
			ondeposit: vi.fn()
		});

		await expect
			.element(page.getByRole('button', { name: 'Edit deposit for Jan 2027' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Edit deposit for Feb 2027' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Edit deposit for Dec 2026' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Edit deposit for Nov 2026' }))
			.not.toBeInTheDocument();
	});

	it('is read-only without an ondeposit handler', async () => {
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '' });
		await expect.element(page.getByText('Dec 2026')).toBeInTheDocument();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('saves a formula as the manual deposit', async () => {
		const ondeposit = vi.fn().mockResolvedValue(undefined);
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '', ondeposit });

		await page.getByRole('button', { name: 'Edit deposit for Jan 2027' }).click();
		const input = page.getByRole('textbox', { name: 'Deposit for Jan 2027' });
		await expect.element(input).toHaveValue('200');
		await input.fill('120+30');
		await userEvent.keyboard('{Enter}');

		expect(ondeposit).toHaveBeenCalledWith('2027-01', '150.00');
		await expect.element(input).not.toBeInTheDocument();
	});

	it('rejects an invalid amount and cancels with Escape', async () => {
		const ondeposit = vi.fn();
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '', ondeposit });

		await page.getByRole('button', { name: 'Edit deposit for Feb 2027' }).click();
		const input = page.getByRole('textbox', { name: 'Deposit for Feb 2027' });
		await input.fill('12+');
		await userEvent.keyboard('{Enter}');
		await expect.element(input).toHaveAttribute('aria-invalid', 'true');

		await userEvent.keyboard('{Escape}');
		await expect.element(input).not.toBeInTheDocument();
		expect(ondeposit).not.toHaveBeenCalled();
	});

	it('overrides a budget month, prefilled with the budget amount', async () => {
		const ondeposit = vi.fn().mockResolvedValue(undefined);
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '', ondeposit });

		await page.getByRole('button', { name: 'Edit deposit for Dec 2026' }).click();
		const input = page.getByRole('textbox', { name: 'Deposit for Dec 2026' });
		await expect.element(input).toHaveValue('1141.67');
		await input.fill('500');
		await userEvent.keyboard('{Enter}');

		expect(ondeposit).toHaveBeenCalledWith('2026-12', '500.00');
	});

	it('names the month an inherited entered amount comes from', async () => {
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '' });
		await expect
			.element(page.getByTitle('Inherited from the amount entered for Jan 2027'))
			.toHaveTextContent('+200.00');
	});

	it('does not clear an inherited entered amount when emptied', async () => {
		const ondeposit = vi.fn();
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '', ondeposit });

		await page.getByRole('button', { name: 'Edit deposit for Apr 2027' }).click();
		const input = page.getByRole('textbox', { name: 'Deposit for Apr 2027' });
		await expect.element(input).toHaveValue('200');
		await input.fill('');
		await userEvent.keyboard('{Enter}');

		await expect.element(input).not.toBeInTheDocument();
		expect(ondeposit).not.toHaveBeenCalled();
	});

	it('does nothing when a budget month is emptied without an override', async () => {
		const ondeposit = vi.fn();
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '', ondeposit });

		await page.getByRole('button', { name: 'Edit deposit for Dec 2026' }).click();
		const input = page.getByRole('textbox', { name: 'Deposit for Dec 2026' });
		await input.fill('');
		await userEvent.keyboard('{Enter}');

		await expect.element(input).not.toBeInTheDocument();
		expect(ondeposit).not.toHaveBeenCalled();
	});

	it('clears a manual deposit when emptied', async () => {
		const ondeposit = vi.fn().mockResolvedValue(undefined);
		render(WishlistSchedule, { report: makeReport(), loading: false, error: '', ondeposit });

		await page.getByRole('button', { name: 'Edit deposit for Jan 2027' }).click();
		await page.getByRole('textbox', { name: 'Deposit for Jan 2027' }).fill('');
		await userEvent.keyboard('{Enter}');

		expect(ondeposit).toHaveBeenCalledWith('2027-01', null);
	});

	it('shows loading and error states', async () => {
		const { rerender } = render(WishlistSchedule, { report: null, loading: true, error: '' });
		await expect.element(page.getByText('Loading…')).toBeInTheDocument();
		await rerender({ report: null, loading: false, error: 'Boom.' });
		await expect.element(page.getByText('Boom.')).toBeInTheDocument();
	});
});
