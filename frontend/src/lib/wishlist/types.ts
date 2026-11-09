export type WishlistKind = 'need' | 'want';

export interface WishlistItem {
	id: number;
	name: string;
	month: string; // YYYY-MM-01
	amount: string;
	kind: WishlistKind;
	note: string;
	is_bought: boolean;
}

export interface WishlistItemInput {
	name: string;
	month: string; // YYYY-MM-DD (any day; the API normalises to the 1st)
	amount: string;
	kind: WishlistKind;
	note: string;
	is_bought: boolean;
}

export interface WishlistSettings {
	purpose: { id: number; name: string; account_ids: number[] } | null;
}

export interface WishlistAmounts {
	need: string;
	want: string;
	total: string;
}

export interface WishlistMonth {
	month: string;
	opening: string;
	deposit: string;
	withdrawn: string;
	need: string;
	want: string;
	outflow: string;
	closing: string;
	is_actual: boolean;
}

export interface WishlistReportItem extends WishlistItem {
	is_overdue: boolean;
	paid: string;
	remaining: string;
	payment_count: number;
}

export interface WishlistReport {
	purpose: { id: number; name: string; current_amount: string; account_ids: number[] } | null;
	totals: WishlistAmounts;
	monthly_average: WishlistAmounts;
	months: WishlistMonth[];
	items: WishlistReportItem[];
	overdue_count: number;
}

// A wish as offered in the transaction form's "Wish" picker.
export interface WishOption {
	id: number;
	name: string;
	remaining: string | null; // null when unknown (outside the report window)
	is_bought: boolean;
}

// Prefill for paying a wish from the wishlist page.
export interface WishPaymentPreset {
	wishlistItem: number;
	accountId: number | null;
	amount: number | null;
}
