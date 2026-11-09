import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from '../api/client';
import {
	createWishlistItem,
	deleteWishlistItem,
	fetchWishlistReport,
	fetchWishlistSettings,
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
