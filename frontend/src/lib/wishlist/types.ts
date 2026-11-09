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
	purpose: { id: number; name: string } | null;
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
}

export interface WishlistReport {
	purpose: { id: number; name: string; current_amount: string } | null;
	totals: WishlistAmounts;
	monthly_average: WishlistAmounts;
	months: WishlistMonth[];
	items: WishlistReportItem[];
	overdue_count: number;
}
