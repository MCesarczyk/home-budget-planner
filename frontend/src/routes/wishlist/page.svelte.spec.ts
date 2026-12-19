import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { ApiError } from '$lib/api/client';
import { auth } from '$lib/auth/auth.store.svelte';
import * as purposesApi from '$lib/purposes/api';
import * as transactionsApi from '$lib/transactions/api';
import * as wishlistApi from '$lib/wishlist/api';
import { makeReport } from '$lib/wishlist/fixtures';
import Page from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/purposes/api', () => ({ fetchPurposeList: vi.fn() }));
vi.mock('$lib/transactions/api', () => ({
	fetchAccounts: vi.fn().mockResolvedValue([]),
	fetchCategories: vi.fn().mockResolvedValue([]),
	fetchSubcategories: vi.fn().mockResolvedValue([]),
	fetchTransactions: vi.fn().mockResolvedValue({ results: [] }),
	createTransaction: vi.fn(),
	updateTransaction: vi.fn(),
	deleteTransaction: vi.fn()
}));
vi.mock('$lib/wishlist/api', () => ({
	fetchWishlistReport: vi.fn(),
	fetchWishlistSettings: vi.fn(),
	setWishlistPurpose: vi.fn(),
	setWishlistDepositSubcategory: vi.fn(),
	setWishlistDeposit: vi.fn(),
	clearWishlistDeposit: vi.fn(),
	updateWishlistItem: vi.fn(),
	createWishlistItem: vi.fn(),
	deleteWishlistItem: vi.fn()
}));

const fetchPurposeList = vi.mocked(purposesApi.fetchPurposeList);
const fetchWishlistReport = vi.mocked(wishlistApi.fetchWishlistReport);
const setWishlistPurpose = vi.mocked(wishlistApi.setWishlistPurpose);
const updateWishlistItem = vi.mocked(wishlistApi.updateWishlistItem);
const fetchWishlistSettings = vi.mocked(wishlistApi.fetchWishlistSettings);
const setWishlistDepositSubcategory = vi.mocked(wishlistApi.setWishlistDepositSubcategory);
const setWishlistDeposit = vi.mocked(wishlistApi.setWishlistDeposit);
const clearWishlistDeposit = vi.mocked(wishlistApi.clearWishlistDeposit);
const fetchCategories = vi.mocked(transactionsApi.fetchCategories);
const fetchSubcategories = vi.mocked(transactionsApi.fetchSubcategories);

beforeEach(() => {
	vi.clearAllMocks();
	fetchWishlistReport.mockResolvedValue(makeReport());
	fetchPurposeList.mockResolvedValue([
		{
			id: 7,
			name: 'Irregular expenses',
			description: '',
			target_amount: null,
			is_off_budget: true
		},
		{ id: 8, name: 'Vacation', description: '', target_amount: null, is_off_budget: false }
	]);
	setWishlistPurpose.mockResolvedValue({
		purpose: { id: 8, name: 'Vacation', account_ids: [] },
		deposit_subcategory: null
	});
	fetchWishlistSettings.mockResolvedValue({
		purpose: { id: 7, name: 'Irregular expenses', account_ids: [21, 22] },
		deposit_subcategory: null
	});
	setWishlistDepositSubcategory.mockResolvedValue({
		purpose: { id: 7, name: 'Irregular expenses', account_ids: [21, 22] },
		deposit_subcategory: { id: 50, name: 'Wishlist', category: { id: 5, name: 'Savings' } }
	});
	setWishlistDeposit.mockResolvedValue({});
	clearWishlistDeposit.mockResolvedValue(undefined);
	fetchCategories.mockResolvedValue([
		{ id: 5, name: 'Savings', kind: 'expense' },
		{ id: 6, name: 'Salary', kind: 'income' }
	]);
	fetchSubcategories.mockResolvedValue([
		{ id: 50, name: 'Wishlist', category: 5 },
		{ id: 60, name: 'Paycheck', category: 6 }
	]);
	updateWishlistItem.mockResolvedValue({} as never);
	auth.user = { id: 1, username: 'ada', email: 'a@b.c', is_staff: false };
	auth.loading = false;
});
afterEach(() => {
	auth.user = null;
	auth.loading = true;
});

describe('wishlist page', () => {
	it('renders the funding purpose, schedule and items', async () => {
		render(Page);
		await expect.element(page.getByText('Fund schedule')).toBeInTheDocument();
		await expect.element(page.getByText('Orthodontist')).toBeInTheDocument();
		await expect.element(page.getByText('Funded by')).toBeInTheDocument();
	});

	it('keeps the settings dropdowns in a modal behind the settings button', async () => {
		render(Page);
		await expect.element(page.getByText('Orthodontist')).toBeInTheDocument();
		await expect
			.element(page.getByRole('combobox', { name: 'Funding purpose' }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('combobox', { name: 'Deposit budget line' }))
			.not.toBeInTheDocument();

		await page.getByRole('button', { name: 'Wishlist settings' }).click();
		const dialog = page.getByRole('dialog', { name: 'Wishlist settings' });
		await expect
			.element(dialog.getByRole('combobox', { name: 'Funding purpose' }))
			.toHaveValue('7');
		await expect
			.element(dialog.getByRole('combobox', { name: 'Deposit budget line' }))
			.toBeInTheDocument();

		await page.getByRole('button', { name: 'Close dialog' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('prompts to choose a purpose when none funds the wishlist', async () => {
		fetchWishlistReport.mockResolvedValue(makeReport({ purpose: null }));
		render(Page);
		await expect
			.element(page.getByText('Choose a purpose whose accounts fund the wishlist.'))
			.toBeInTheDocument();
	});

	it('switches the funding purpose and reloads', async () => {
		render(Page);
		await expect.element(page.getByText('Orthodontist')).toBeInTheDocument();
		await page.getByRole('button', { name: 'Wishlist settings' }).click();
		await page.getByRole('combobox', { name: 'Funding purpose' }).selectOptions('Vacation');
		await vi.waitFor(() => expect(setWishlistPurpose).toHaveBeenCalledWith(8));
		await vi.waitFor(() => expect(fetchWishlistReport).toHaveBeenCalledTimes(2));
	});

	it('offers only expense subcategories as the deposit budget line and saves it', async () => {
		render(Page);
		await page.getByRole('button', { name: 'Wishlist settings' }).click();
		const select = page.getByRole('combobox', { name: 'Deposit budget line' });
		await expect.element(select.getByRole('option', { name: 'Wishlist' })).toBeInTheDocument();
		await expect.element(select.getByRole('option', { name: 'Paycheck' })).not.toBeInTheDocument();

		await select.selectOptions('Wishlist');
		await vi.waitFor(() => expect(setWishlistDepositSubcategory).toHaveBeenCalledWith(50));
		await vi.waitFor(() => expect(fetchWishlistReport).toHaveBeenCalledTimes(2));
	});

	it('saves and clears a manual deposit, then reloads', async () => {
		render(Page);
		await page.getByRole('button', { name: 'Edit deposit for Feb 2027' }).click();
		await page.getByRole('textbox', { name: 'Deposit for Feb 2027' }).fill('100+50');
		await userEvent.keyboard('{Enter}');
		await vi.waitFor(() => expect(setWishlistDeposit).toHaveBeenCalledWith('2027-02', '150.00'));
		await vi.waitFor(() => expect(fetchWishlistReport).toHaveBeenCalledTimes(2));

		await page.getByRole('button', { name: 'Edit deposit for Jan 2027' }).click();
		await page.getByRole('textbox', { name: 'Deposit for Jan 2027' }).fill('');
		await userEvent.keyboard('{Enter}');
		await vi.waitFor(() => expect(clearWishlistDeposit).toHaveBeenCalledWith('2027-01'));
	});

	it('toggles bought and reloads', async () => {
		render(Page);
		await page.getByRole('checkbox', { name: 'Bought: Orthodontist' }).click();
		await vi.waitFor(() => expect(updateWishlistItem).toHaveBeenCalledWith(1, { is_bought: true }));
		await vi.waitFor(() => expect(fetchWishlistReport).toHaveBeenCalledTimes(2));
	});

	it('surfaces a load error', async () => {
		fetchWishlistReport.mockRejectedValue(new ApiError(500, 'Report failed.'));
		render(Page);
		await expect.element(page.getByText('Report failed.').first()).toBeInTheDocument();
	});

	it('opens a prefilled payment for a wish', async () => {
		render(Page);
		await page.getByRole('button', { name: 'Pay: Orthodontist' }).click();
		await expect.element(page.getByText('New transaction')).toBeInTheDocument();
	});
});
