import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { ApiError } from '$lib/api/client';
import { auth } from '$lib/auth/auth.store.svelte';
import * as netWorthApi from '$lib/net-worth/api';
import * as purposesApi from '$lib/purposes/api';
import * as cashflowApi from '$lib/cashflow/api';
import type { NetWorthReport } from '$lib/net-worth/types';
import type { PurposesHistoryReport, PurposesReport } from '$lib/purposes/types';
import type { CashflowReport } from '$lib/cashflow/types';
import Page from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/net-worth/api', () => ({ fetchNetWorth: vi.fn() }));
vi.mock('$lib/purposes/api', () => ({ fetchPurposes: vi.fn(), fetchPurposesHistory: vi.fn() }));
vi.mock('$lib/cashflow/api', () => ({ fetchCashflow: vi.fn() }));

const fetchNetWorth = vi.mocked(netWorthApi.fetchNetWorth);
const fetchPurposes = vi.mocked(purposesApi.fetchPurposes);
const fetchCashflow = vi.mocked(cashflowApi.fetchCashflow);
const fetchPurposesHistory = vi.mocked(purposesApi.fetchPurposesHistory);

const netWorth: NetWorthReport = {
	assets: [{ id: 1, name: 'Checking', type: 'checking', balance: '100.00' }],
	total_assets: '100.00',
	liabilities: [],
	total_liabilities: '0.00',
	net_worth: '100.00'
};

const purposes: PurposesReport = {
	purposes: [
		{
			id: 3,
			name: 'Emergency Fund',
			target_amount: '10000.00',
			current_amount: '6500.00',
			progress: 0.65,
			accounts: [{ id: 2, name: 'Savings', balance: '6500.00' }]
		}
	]
};

const history: PurposesHistoryReport = {
	date_from: null,
	date_to: null,
	months: ['2025-12'],
	purposes: [{ id: 4, name: 'Vacation', target_amount: null, balances: ['800.00'] }],
	liabilities: [{ id: 9, name: 'Car loan', balances: ['-1500.00'] }]
};

const cashflow: CashflowReport = {
	date_from: null,
	date_to: null,
	months: [{ month: '2026-01', income: '5000.00', expense: '3200.00', net: '1800.00' }],
	totals: { income: '5000.00', expense: '3200.00', net: '1800.00' }
};

beforeEach(() => {
	vi.clearAllMocks();
	fetchNetWorth.mockResolvedValue(netWorth);
	fetchPurposes.mockResolvedValue(purposes);
	fetchCashflow.mockResolvedValue(cashflow);
	fetchPurposesHistory.mockResolvedValue(history);
	auth.user = { id: 1, username: 'ada', email: 'a@b.c', is_staff: false };
	auth.loading = false;
});
afterEach(() => {
	auth.user = null;
	auth.loading = true;
});

describe('finances page', () => {
	it('loads and renders the net-worth, cash-flow and purposes sections', async () => {
		render(Page);

		await expect.element(page.getByText('Checking')).toBeInTheDocument();
		await expect.element(page.getByText('Cash flow')).toBeInTheDocument();
		await expect.element(page.getByText('Jan 26', { exact: true })).toBeInTheDocument();
		await expect.element(page.getByText('Emergency Fund')).toBeInTheDocument();
		await expect.element(page.getByText('Purposes & liabilities over time')).toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Vacation' })).toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Car loan' })).toBeInTheDocument();
		expect(fetchNetWorth).toHaveBeenCalled();
		expect(fetchPurposes).toHaveBeenCalled();
		expect(fetchCashflow).toHaveBeenCalled();
		expect(fetchPurposesHistory).toHaveBeenCalled();
	});

	it('surfaces each section error independently', async () => {
		fetchNetWorth.mockRejectedValue(new ApiError(500, 'Net worth failed.'));
		fetchPurposes.mockRejectedValue(new ApiError(500, 'Purposes failed.'));
		fetchCashflow.mockRejectedValue(new ApiError(500, 'Cash flow failed.'));
		fetchPurposesHistory.mockRejectedValue(new ApiError(500, 'History failed.'));
		render(Page);

		await expect.element(page.getByText('Net worth failed.')).toBeInTheDocument();
		await expect.element(page.getByText('Purposes failed.')).toBeInTheDocument();
		await expect.element(page.getByText('Cash flow failed.')).toBeInTheDocument();
		await expect.element(page.getByText('History failed.')).toBeInTheDocument();
	});
});
