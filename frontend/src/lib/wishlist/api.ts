import { apiJson } from '../api/client';
import type {
	WishlistDepositSuggestion,
	WishlistItem,
	WishlistItemInput,
	WishlistReport,
	WishlistSettings
} from './types';

// The rolling 12-month fund schedule plus the items in (or overdue before) it.
export function fetchWishlistReport(): Promise<WishlistReport> {
	return apiJson<WishlistReport>('/reports/wishlist/');
}

// Singleton settings: which purpose funds the wishlist.
export function fetchWishlistSettings(): Promise<WishlistSettings> {
	return apiJson<WishlistSettings>('/wishlist/');
}

function patchWishlistSettings(
	patch: Partial<{ purpose: number | null; deposit_subcategory: number | null }>
): Promise<WishlistSettings> {
	return apiJson<WishlistSettings>('/wishlist/', {
		method: 'PATCH',
		body: JSON.stringify(patch)
	});
}

export function setWishlistPurpose(purpose: number | null): Promise<WishlistSettings> {
	return patchWishlistSettings({ purpose });
}

// The budget line whose planned amount is each month's deposit.
export function setWishlistDepositSubcategory(
	subcategory: number | null
): Promise<WishlistSettings> {
	return patchWishlistSettings({ deposit_subcategory: subcategory });
}

// A manual deposit for a month (YYYY-MM), used when the budget plans none.
export function setWishlistDeposit(month: string, amount: string): Promise<unknown> {
	return apiJson(`/wishlist/deposits/${month}/`, {
		method: 'PUT',
		body: JSON.stringify({ amount })
	});
}

export function clearWishlistDeposit(month: string): Promise<void> {
	return apiJson<void>(`/wishlist/deposits/${month}/`, { method: 'DELETE' });
}

export function createWishlistItem(input: WishlistItemInput): Promise<WishlistItem> {
	return apiJson<WishlistItem>('/wishlist-items/', {
		method: 'POST',
		body: JSON.stringify(input)
	});
}

export function updateWishlistItem(
	id: number,
	input: Partial<WishlistItemInput>
): Promise<WishlistItem> {
	return apiJson<WishlistItem>(`/wishlist-items/${id}/`, {
		method: 'PATCH',
		body: JSON.stringify(input)
	});
}

export function deleteWishlistItem(id: number): Promise<void> {
	return apiJson<void>(`/wishlist-items/${id}/`, { method: 'DELETE' });
}

export async function fetchWishlistDepositSuggestion(): Promise<WishlistDepositSuggestion | null> {
	const [settings, report] = await Promise.all([fetchWishlistSettings(), fetchWishlistReport()]);
	const line = settings.deposit_subcategory;
	if (!line) return null;
	const byMonth: Record<string, string> = {};
	for (const row of report.months) {
		if (row.planned_deposit !== null) byMonth[row.month.slice(0, 7)] = row.planned_deposit;
	}
	return { subcategory: line.id, byMonth };
}
