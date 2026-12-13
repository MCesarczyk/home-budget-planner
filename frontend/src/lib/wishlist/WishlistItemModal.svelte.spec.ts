import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { ApiError } from '$lib/api/client';
import WishlistItemModal from './WishlistItemModal.svelte';
import * as api from './api';
import type { WishlistItem } from './types';

vi.mock('./api', () => ({
	createWishlistItem: vi.fn(),
	updateWishlistItem: vi.fn(),
	deleteWishlistItem: vi.fn()
}));

const createWishlistItem = vi.mocked(api.createWishlistItem);
const updateWishlistItem = vi.mocked(api.updateWishlistItem);
const deleteWishlistItem = vi.mocked(api.deleteWishlistItem);

const existing: WishlistItem = {
	id: 5,
	name: 'Espresso machine',
	month: '2027-02-01',
	amount: '1700.00',
	kind: 'want',
	note: '',
	is_bought: false
};

beforeEach(() => {
	vi.clearAllMocks();
	createWishlistItem.mockResolvedValue(existing);
	updateWishlistItem.mockResolvedValue(existing);
	deleteWishlistItem.mockResolvedValue(undefined);
});

describe('WishlistItemModal', () => {
	it('creates an item with month, amount and kind', async () => {
		const onclose = vi.fn();
		const onsaved = vi.fn();
		render(WishlistItemModal, { open: true, onclose, onsaved });

		await page.getByRole('textbox', { name: 'Name' }).fill('Trainer');
		await page.getByLabelText('Month').fill('2027-09');
		await page.getByRole('spinbutton', { name: 'Amount' }).fill('2000');
		await page.getByRole('radio', { name: 'Want' }).click();
		await page.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() =>
			expect(createWishlistItem).toHaveBeenCalledWith({
				name: 'Trainer',
				month: '2027-09-01',
				amount: '2000',
				kind: 'want',
				note: '',
				is_bought: false
			})
		);
		await vi.waitFor(() => expect(onsaved).toHaveBeenCalled());
		expect(onclose).toHaveBeenCalled();
	});

	it('validates the amount', async () => {
		render(WishlistItemModal, { open: true, onclose: vi.fn(), onsaved: vi.fn() });
		await page.getByRole('textbox', { name: 'Name' }).fill('Trainer');
		await page.getByRole('button', { name: 'Save' }).click();
		await expect.element(page.getByText('Amount must be greater than zero.')).toBeInTheDocument();
		expect(createWishlistItem).not.toHaveBeenCalled();
	});

	it('updates an existing item', async () => {
		render(WishlistItemModal, {
			open: true,
			item: existing,
			onclose: vi.fn(),
			onsaved: vi.fn()
		});
		await expect.element(page.getByText('Edit wish')).toBeInTheDocument();
		await page.getByRole('checkbox', { name: 'Bought' }).click();
		await page.getByRole('button', { name: 'Save' }).click();
		await vi.waitFor(() =>
			expect(updateWishlistItem).toHaveBeenCalledWith(
				5,
				expect.objectContaining({ month: '2027-02-01', is_bought: true })
			)
		);
	});

	it('deletes after confirmation', async () => {
		const onsaved = vi.fn();
		render(WishlistItemModal, { open: true, item: existing, onclose: vi.fn(), onsaved });
		await page.getByRole('button', { name: 'Delete' }).click();
		await page.getByRole('button', { name: 'Confirm' }).click();
		await vi.waitFor(() => expect(deleteWishlistItem).toHaveBeenCalledWith(5));
		expect(onsaved).toHaveBeenCalled();
	});

	it('shows API errors', async () => {
		createWishlistItem.mockRejectedValue(new ApiError(400, 'amount must be positive.'));
		render(WishlistItemModal, { open: true, onclose: vi.fn(), onsaved: vi.fn() });
		await page.getByRole('textbox', { name: 'Name' }).fill('X');
		await page.getByRole('spinbutton', { name: 'Amount' }).fill('1');
		await page.getByRole('button', { name: 'Save' }).click();
		await expect.element(page.getByText('amount must be positive.')).toBeInTheDocument();
	});
});
