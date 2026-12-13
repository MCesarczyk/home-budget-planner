import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from '../api/client';
import {
	clearWishlistDeposit,
	createWishlistItem,
	deleteWishlistItem,
	fetchWishlistDepositSuggestion,
	fetchWishlistReport,
	fetchWishlistSettings,
	setWishlistDeposit,
	setWishlistDepositSubcategory,
	setWishlistPurpose,
	updateWishlistItem
} from './api';
import type { WishlistItemInput } from './types';

vi.mock('../api/client', () => ({ apiJson: vi.fn() }));

const apiJson = vi.mocked(client.apiJson);

beforeEach(() => vi.clearAllMocks());

const input: WishlistItemInput = {
	name: 'Espresso',
	month: '2027-02-01',
	amount: '1700',
	kind: 'want',
	note: '',
	is_bought: false
};

describe('wishlist api', () => {
	it('fetchWishlistReport GETs the report endpoint', async () => {
		apiJson.mockResolvedValueOnce({});
		await fetchWishlistReport();
		expect(apiJson.mock.calls[0][0]).toBe('/reports/wishlist/');
	});

	it('fetchWishlistSettings GETs the settings endpoint', async () => {
		apiJson.mockResolvedValueOnce({ purpose: null });
		await expect(fetchWishlistSettings()).resolves.toEqual({ purpose: null });
		expect(apiJson.mock.calls[0][0]).toBe('/wishlist/');
	});

	it('setWishlistPurpose PATCHes the purpose id (or null)', async () => {
		apiJson.mockResolvedValue({ purpose: null });
		await setWishlistPurpose(7);
		await setWishlistPurpose(null);
		const [path, opts] = apiJson.mock.calls[0];
		expect(path).toBe('/wishlist/');
		expect((opts as RequestInit).method).toBe('PATCH');
		expect(JSON.parse((opts as RequestInit).body as string)).toEqual({ purpose: 7 });
		expect(JSON.parse((apiJson.mock.calls[1][1] as RequestInit).body as string)).toEqual({
			purpose: null
		});
	});

	it('setWishlistDepositSubcategory PATCHes the budget line', async () => {
		apiJson.mockResolvedValueOnce({});
		await setWishlistDepositSubcategory(50);
		const [path, opts] = apiJson.mock.calls[0];
		expect(path).toBe('/wishlist/');
		expect((opts as RequestInit).method).toBe('PATCH');
		expect(JSON.parse((opts as RequestInit).body as string)).toEqual({ deposit_subcategory: 50 });
	});

	it('setWishlistDeposit PUTs the amount for a month', async () => {
		apiJson.mockResolvedValueOnce({});
		await setWishlistDeposit('2027-03', '150.00');
		const [path, opts] = apiJson.mock.calls[0];
		expect(path).toBe('/wishlist/deposits/2027-03/');
		expect((opts as RequestInit).method).toBe('PUT');
		expect(JSON.parse((opts as RequestInit).body as string)).toEqual({ amount: '150.00' });
	});

	it('clearWishlistDeposit DELETEs the month', async () => {
		apiJson.mockResolvedValueOnce(undefined);
		await clearWishlistDeposit('2027-03');
		const [path, opts] = apiJson.mock.calls[0];
		expect(path).toBe('/wishlist/deposits/2027-03/');
		expect((opts as RequestInit).method).toBe('DELETE');
	});

	it('fetchWishlistDepositSuggestion maps planned deposits by month for the line', async () => {
		apiJson.mockImplementation(
			(path: string) =>
				Promise.resolve(
					path === '/wishlist/'
						? {
								purpose: null,
								deposit_subcategory: { id: 50, name: 'W', category: { id: 5, name: 'S' } }
							}
						: {
								months: [
									{ month: '2026-11-01', planned_deposit: '250.00' },
									{ month: '2026-12-01', planned_deposit: null }
								]
							}
				) as never
		);
		await expect(fetchWishlistDepositSuggestion()).resolves.toEqual({
			subcategory: 50,
			byMonth: { '2026-11': '250.00' }
		});
	});

	it('fetchWishlistDepositSuggestion is null without a deposit line', async () => {
		apiJson.mockImplementation(
			(path: string) =>
				Promise.resolve(
					path === '/wishlist/' ? { purpose: null, deposit_subcategory: null } : { months: [] }
				) as never
		);
		await expect(fetchWishlistDepositSuggestion()).resolves.toBeNull();
	});

	it('createWishlistItem POSTs the payload', async () => {
		apiJson.mockResolvedValueOnce({ id: 1, ...input });
		await createWishlistItem(input);
		const [path, opts] = apiJson.mock.calls[0];
		expect(path).toBe('/wishlist-items/');
		expect((opts as RequestInit).method).toBe('POST');
		expect(JSON.parse((opts as RequestInit).body as string)).toEqual(input);
	});

	it('updateWishlistItem PATCHes a partial payload', async () => {
		apiJson.mockResolvedValueOnce({});
		await updateWishlistItem(4, { is_bought: true });
		const [path, opts] = apiJson.mock.calls[0];
		expect(path).toBe('/wishlist-items/4/');
		expect((opts as RequestInit).method).toBe('PATCH');
		expect(JSON.parse((opts as RequestInit).body as string)).toEqual({ is_bought: true });
	});

	it('deleteWishlistItem DELETEs the item', async () => {
		apiJson.mockResolvedValueOnce(undefined);
		await deleteWishlistItem(4);
		const [path, opts] = apiJson.mock.calls[0];
		expect(path).toBe('/wishlist-items/4/');
		expect((opts as RequestInit).method).toBe('DELETE');
	});
});
