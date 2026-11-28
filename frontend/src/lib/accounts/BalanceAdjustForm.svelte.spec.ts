import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { Category, Subcategory } from '$lib/transactions/types';
import BalanceAdjustForm from './BalanceAdjustForm.svelte';
import type { Account } from './types';

const account: Account = {
	id: 5,
	name: 'Deposit',
	type: 'savings',
	opening_balance: '10000.00',
	purpose: null,
	is_active: true,
	balance: '10000.00',
	is_liability: false
};

const categories: Category[] = [
	{ id: 1, name: 'Investments', kind: 'income' },
	{ id: 2, name: 'Investment costs', kind: 'expense' }
];
const subcategories: Subcategory[] = [
	{ id: 10, name: 'Interest', category: 1 },
	{ id: 20, name: 'Losses', category: 2 }
];

function setup(acc: Account = account) {
	const onsubmit = vi.fn();
	const oncancel = vi.fn();
	render(BalanceAdjustForm, { account: acc, categories, subcategories, onsubmit, oncancel });
	return { onsubmit, oncancel };
}

describe('BalanceAdjustForm', () => {
	it('shows a gain as income and submits the target balance', async () => {
		const { onsubmit } = setup();

		await page.getByLabelText('New balance').fill('10250');
		await expect.element(page.getByTestId('adj-diff')).toHaveTextContent('+250.00 → income');

		await page.getByLabelText('Category', { exact: true }).selectOptions('Investments');
		await page.getByLabelText('Subcategory').selectOptions('Interest');
		await page.getByRole('button', { name: 'Save' }).click();

		expect(onsubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				target_balance: '10250.00',
				subcategory: 10,
				comment: 'Balance adjustment'
			})
		);
	});

	it('shows a loss as expense and offers only expense categories', async () => {
		setup();

		await page.getByLabelText('New balance').fill('9880.5');
		await expect.element(page.getByTestId('adj-diff')).toHaveTextContent('−119.50 → expense');

		const category = page.getByLabelText('Category', { exact: true });
		await expect
			.element(category.getByRole('option', { name: 'Investment costs' }))
			.toBeInTheDocument();
		expect(category.getByRole('option', { name: 'Investments' }).query()).toBeNull();
	});

	it('disables Save when the balance is unchanged', async () => {
		setup();

		await page.getByLabelText('New balance').fill('10000');
		await expect.element(page.getByTestId('adj-diff')).toHaveTextContent('No change');
		await expect.element(page.getByRole('button', { name: 'Save' })).toBeDisabled();
	});

	it('defaults to net worth only for a liability and submits without a category', async () => {
		const loan: Account = {
			...account,
			name: 'Mortgage',
			type: 'liability',
			balance: '-5000.00',
			is_liability: true
		};
		const { onsubmit } = setup(loan);

		await expect.element(page.getByLabelText('Affects cash flow')).not.toBeChecked();
		await page.getByLabelText('New balance').fill('-5300');
		await expect
			.element(page.getByTestId('adj-diff'))
			.toHaveTextContent('−300.00 → net worth only');
		expect(page.getByLabelText('Category', { exact: true }).query()).toBeNull();

		await page.getByRole('button', { name: 'Save' }).click();
		expect(onsubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				target_balance: '-5300.00',
				subcategory: null,
				affects_cashflow: false
			})
		);
	});

	it('defaults to affecting cash flow for a savings account', async () => {
		setup();
		await expect.element(page.getByLabelText('Affects cash flow')).toBeChecked();
	});
});
