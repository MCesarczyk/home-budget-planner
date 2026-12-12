import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import TransactionForm from './TransactionForm.svelte';
import { today } from './helpers';
import type { Account, Category, Subcategory } from './types';

const accounts: Account[] = [
	{ id: 1, name: 'Checking', is_active: true },
	{ id: 2, name: 'Savings', is_active: true },
	{ id: 3, name: 'Archived', is_active: false }
];
const categories: Category[] = [
	{ id: 1, name: 'Food', kind: 'expense' },
	{ id: 2, name: 'Salary', kind: 'income' }
];
const subcategories: Subcategory[] = [
	{ id: 10, name: 'Groceries', category: 1 },
	{ id: 20, name: 'Paycheck', category: 2 }
];

function setup(props: Record<string, unknown> = {}) {
	const onsubmit = vi.fn();
	const oncancel = vi.fn();
	render(TransactionForm, { accounts, categories, subcategories, onsubmit, oncancel, ...props });
	return { onsubmit, oncancel };
}

describe('TransactionForm', () => {
	it('submits an expense with the source account and subcategory', async () => {
		const { onsubmit } = setup();

		await page.getByRole('textbox', { name: 'Amount' }).fill('12.50');
		await page.getByRole('combobox', { name: 'Account', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'Subcategory' }).selectOptions('10');
		await page.getByRole('button', { name: 'Save' }).click();

		expect(onsubmit).toHaveBeenCalledWith({
			tx_date: today(),
			amount: '12.5',
			comment: '',
			subcategory: 10,
			source_account: 1,
			destination_account: null
		});
	});

	it('submits an income with the destination account', async () => {
		const { onsubmit } = setup();

		await page.getByRole('button', { name: 'Income' }).click();
		await page.getByRole('textbox', { name: 'Amount' }).fill('100');
		await page.getByRole('combobox', { name: 'Account', exact: true }).selectOptions('2');
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('2');
		await page.getByRole('combobox', { name: 'Subcategory' }).selectOptions('20');
		await page.getByRole('button', { name: 'Save' }).click();

		expect(onsubmit).toHaveBeenCalledWith(
			expect.objectContaining({ amount: '100', destination_account: 2, subcategory: 20 })
		);
	});

	it('rejects a self-transfer', async () => {
		const { onsubmit } = setup();

		await page.getByRole('button', { name: 'Transfer' }).click();
		await page.getByRole('textbox', { name: 'Amount' }).fill('50');
		await page.getByRole('combobox', { name: 'From account', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'To account', exact: true }).selectOptions('1');
		await page.getByRole('button', { name: 'Save' }).click();

		await expect.element(page.getByText('The two accounts must differ.')).toBeInTheDocument();
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('submits an uncategorised transfer', async () => {
		const { onsubmit } = setup();

		await page.getByRole('button', { name: 'Transfer' }).click();
		await page.getByRole('textbox', { name: 'Amount' }).fill('50');
		await page.getByRole('combobox', { name: 'From account', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'To account', exact: true }).selectOptions('2');
		await page.getByRole('button', { name: 'Save' }).click();

		expect(onsubmit).toHaveBeenCalledWith({
			tx_date: today(),
			amount: '50',
			comment: '',
			source_account: 1,
			destination_account: 2,
			subcategory: null
		});
	});

	it('submits a transfer with a subcategory', async () => {
		const { onsubmit } = setup();

		await page.getByRole('button', { name: 'Transfer' }).click();
		await page.getByRole('textbox', { name: 'Amount' }).fill('50');
		await page.getByRole('combobox', { name: 'From account', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'To account', exact: true }).selectOptions('2');
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'Subcategory' }).selectOptions('10');
		await page.getByRole('button', { name: 'Save' }).click();

		expect(onsubmit).toHaveBeenCalledWith(
			expect.objectContaining({ source_account: 1, destination_account: 2, subcategory: 10 })
		);
	});

	it('rejects a transfer with a category but no subcategory', async () => {
		const { onsubmit } = setup();

		await page.getByRole('button', { name: 'Transfer' }).click();
		await page.getByRole('textbox', { name: 'Amount' }).fill('50');
		await page.getByRole('combobox', { name: 'From account', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'To account', exact: true }).selectOptions('2');
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');
		await page.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(page.getByText('Select a subcategory, or clear the category.'))
			.toBeInTheDocument();
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('keeps category and subcategory when switching expense to transfer', async () => {
		const { onsubmit } = setup();

		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'Subcategory' }).selectOptions('10');
		await page.getByRole('button', { name: 'Transfer' }).click();
		await page.getByRole('textbox', { name: 'Amount' }).fill('50');
		await page.getByRole('combobox', { name: 'From account', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'To account', exact: true }).selectOptions('2');
		await page.getByRole('button', { name: 'Save' }).click();

		expect(onsubmit).toHaveBeenCalledWith(expect.objectContaining({ subcategory: 10 }));
	});

	it('clears category when switching to a type with a different category kind', async () => {
		setup();

		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');
		await page.getByRole('button', { name: 'Income' }).click();

		await expect
			.element(page.getByRole('combobox', { name: 'Category', exact: true }))
			.toHaveValue('');
	});

	it('carries the expense account to the transfer source and back', async () => {
		setup();

		await page.getByRole('combobox', { name: 'Account', exact: true }).selectOptions('2');
		await page.getByRole('button', { name: 'Transfer' }).click();
		await expect
			.element(page.getByRole('combobox', { name: 'From account', exact: true }))
			.toHaveValue('2');

		await page.getByRole('combobox', { name: 'From account', exact: true }).selectOptions('1');
		await page.getByRole('button', { name: 'Expense' }).click();
		await expect
			.element(page.getByRole('combobox', { name: 'Account', exact: true }))
			.toHaveValue('1');
	});

	it('carries the income account to the transfer destination', async () => {
		setup();

		await page.getByRole('button', { name: 'Income' }).click();
		await page.getByRole('combobox', { name: 'Account', exact: true }).selectOptions('2');
		await page.getByRole('button', { name: 'Transfer' }).click();
		await expect
			.element(page.getByRole('combobox', { name: 'To account', exact: true }))
			.toHaveValue('2');
	});

	it('keeps the account when switching expense to income', async () => {
		setup();

		await page.getByRole('combobox', { name: 'Account', exact: true }).selectOptions('2');
		await page.getByRole('button', { name: 'Income' }).click();
		await expect
			.element(page.getByRole('combobox', { name: 'Account', exact: true }))
			.toHaveValue('2');
	});

	it('submits the result of an amount formula', async () => {
		const { onsubmit } = setup();

		const amount = page.getByRole('textbox', { name: 'Amount' });
		await amount.fill('12.50+7,30+3');
		await expect.element(page.getByText('= 22.80')).toBeInTheDocument();
		await userEvent.keyboard('{Enter}');
		await expect.element(amount).toHaveValue('22.8');
		expect(onsubmit).not.toHaveBeenCalled();
		await page.getByRole('combobox', { name: 'Account', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'Category', exact: true }).selectOptions('1');
		await page.getByRole('combobox', { name: 'Subcategory' }).selectOptions('10');
		await page.getByRole('button', { name: 'Save' }).click();

		expect(onsubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: '22.8' }));
	});

	it('replaces a formula with its result when the field loses focus', async () => {
		setup();

		const amount = page.getByRole('textbox', { name: 'Amount' });
		await amount.fill('10*2');
		await page.getByRole('textbox', { name: 'Comment' }).click();

		await expect.element(amount).toHaveValue('20');
	});

	it('rejects an invalid amount formula', async () => {
		const { onsubmit } = setup();

		await page.getByRole('textbox', { name: 'Amount' }).fill('12+');
		await expect.element(page.getByText('Invalid formula')).toBeInTheDocument();
		await page.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(page.getByText('Amount is not a valid number or formula.'))
			.toBeInTheDocument();
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('requires a positive amount', async () => {
		const { onsubmit } = setup();

		await page.getByRole('button', { name: 'Save' }).click();

		await expect.element(page.getByText('Amount must be greater than 0.')).toBeInTheDocument();
		expect(onsubmit).not.toHaveBeenCalled();
	});

	it('offers only expense categories and active accounts for an expense', async () => {
		setup();

		await expect.element(page.getByRole('option', { name: 'Food' })).toBeInTheDocument();
		await expect.element(page.getByRole('option', { name: 'Salary' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('option', { name: 'Archived' })).not.toBeInTheDocument();
	});
});
