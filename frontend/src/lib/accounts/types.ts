export type AccountType = 'checking' | 'savings' | 'investment' | 'liability';

export interface Account {
	id: number;
	name: string;
	type: AccountType;
	opening_balance: string;
	purpose: number | null;
	is_active: boolean;
	balance: string;
	is_liability: boolean;
}

export interface AccountInput {
	name: string;
	type: AccountType;
	opening_balance: string;
	purpose: number | null;
	is_active: boolean;
}

export interface PurposeOption {
	id: number;
	name: string;
}

export interface BalanceAdjustmentInput {
	target_balance: string;
	tx_date: string;
	subcategory: number | null;
	affects_cashflow: boolean;
	comment: string;
}

export interface BalanceAdjustmentResult {
	previous_balance: string;
	new_balance: string;
	transaction: { id: number; type: 'income' | 'expense'; amount: string };
}
