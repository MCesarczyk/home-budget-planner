export interface PurposeAccount {
	id: number;
	name: string;
	balance: string;
}

export interface PurposeProgress {
	id: number;
	name: string;
	target_amount: string | null;
	current_amount: string;
	progress: number | null;
	accounts: PurposeAccount[];
}

export interface PurposesReport {
	purposes: PurposeProgress[];
}

export interface Purpose {
	id: number;
	name: string;
	description: string;
	target_amount: string | null;
	is_off_budget: boolean;
}

export interface PurposeInput {
	name: string;
	description: string;
	target_amount: string | null;
	is_off_budget: boolean;
}

export interface PurposeHistory {
	id: number;
	name: string;
	target_amount: string | null;
	balances: string[];
}

export interface PurposesHistoryReport {
	date_from: string | null;
	date_to: string | null;
	months: string[];
	purposes: PurposeHistory[];
	liabilities: LiabilityHistory[];
}

export interface LiabilityHistory {
	id: number; // the liability account
	name: string;
	balances: string[];
}
