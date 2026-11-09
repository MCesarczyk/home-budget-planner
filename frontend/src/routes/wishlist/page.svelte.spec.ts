import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { ApiError } from '$lib/api/client';
import { auth } from '$lib/auth/auth.store.svelte';
import * as purposesApi from '$lib/purposes/api';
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
	setWishlistPurpose: vi.fn(),
	updateWishlistItem: vi.fn(),
	createWishlistItem: vi.fn(),
	deleteWishlistItem: vi.fn()
}));

const fetchPurposeList = vi.mocked(purposesApi.fetchPurposeList);
const fetchWishlistReport = vi.mocked(wishlistApi.fetchWishlistReport);
const setWishlistPurpose = vi.mocked(wishlistApi.setWishlistPurpose);
const updateWishlistItem = vi.mocked(wishlistApi.updateWishlistItem);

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
	setWishlistPurpose.mockResolvedValue({ purpose: { id: 8, name: 'Vacation', account_ids: [] } });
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
		await expect.element(page.getByRole('combobox', { name: 'Funding purpose' })).toHaveValue('7');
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
		await page.getByRole('combobox', { name: 'Funding purpose' }).selectOptions('Vacation');
		await vi.waitFor(() => expect(setWishlistPurpose).toHaveBeenCalledWith(8));
		await vi.waitFor(() => expect(fetchWishlistReport).toHaveBeenCalledTimes(2));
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
