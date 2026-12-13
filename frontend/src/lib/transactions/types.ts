export type TransactionType = 'income' | 'expense' | 'transfer';

export type CategoryKind = 'income' | 'expense';

export interface AccountRef {
	id: number;
	name: string;
}

export interface Category {
	id: number;
	name: string;
	kind: CategoryKind;
}

export interface SubcategoryNested {
	id: number;
	name: string;
	category: Category;
}

export interface Subcategory {
	id: number;
	name: string;
	category: number;
}

export interface Account {
	id: number;
	name: string;
	is_active: boolean;
}

export interface Transaction {
	id: number;
	type: TransactionType;
	tx_date: string;
	amount: string;
	comment: string;
	source_account: AccountRef | null;
	destination_account: AccountRef | null;
	subcategory: SubcategoryNested | null;
	/** False for a net-worth-only revaluation (excluded from cashflow/spending/budgets). */
	affects_cashflow: boolean;
	// The wish this spending pays for (fully or partially), if any.
	wishlist_item: { id: number; name: string } | null;
}

export interface Paginated<T> {
	count: number;
	next: string | null;
	previous: string | null;
	results: T[];
}

export interface SpendingSubcategory {
	id: number;
	name: string;
	total: string;
}

export interface SpendingCategory {
	id: number;
	name: string;
	/** Category kind. */
	kind: string;
	total: string;
	subcategories: SpendingSubcategory[];
}

export interface SpendingReport {
	date_from: string | null;
	date_to: string | null;
	total: string;
	categories: SpendingCategory[];
}

export interface SpendingMonthlyCategory {
	id: number;
	name: string;
	total: string;
}

/** One category's spending within a period, split by subcategory. */
export interface SpendingPeriodCategory {
	id: number;
	total: string;
	subcategories: { id: number; total: string }[];
}

export interface SpendingMonth {
	/** "YYYY-MM" */
	month: string;
	total: string;
	categories: SpendingPeriodCategory[];
}

export interface SpendingMonthlyReport {
	date_from: string | null;
	date_to: string | null;
	/** Every category in the range, largest total first. */
	categories: SpendingMonthlyCategory[];
	months: SpendingMonth[];
}

export interface SpendingDay {
	/** "YYYY-MM-DD" */
	date: string;
	total: string;
	categories: SpendingPeriodCategory[];
}

export interface SpendingDailyReport {
	date_from: string | null;
	date_to: string | null;
	/** Every category in the range, largest total first. */
	categories: SpendingMonthlyCategory[];
	days: SpendingDay[];
}
