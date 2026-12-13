import type { DepositSource, WishlistMonth, WishlistReport } from './types';

function month(
	m: string,
	opening: string,
	closing: string,
	source: DepositSource = 'budget',
	fromMonth = source === 'budget' ? '2026-10-01' : m
): WishlistMonth {
	const deposit = { actual: '300.00', budget: '1141.67', manual: '200.00', none: '0.00' }[source];
	return {
		month: m,
		opening,
		deposit,
		withdrawn: '0.00',
		need: '0.00',
		want: '0.00',
		outflow: '0.00',
		closing,
		is_actual: source === 'actual',
		deposit_source: source,
		deposit_from_month: source === 'actual' || source === 'none' ? null : fromMonth,
		planned_deposit: source === 'none' || source === 'actual' ? null : deposit
	};
}

// A small but realistic report: Nov 2026 window, one shortfall month.
export function makeReport(overrides: Partial<WishlistReport> = {}): WishlistReport {
	return {
		purpose: {
			id: 7,
			name: 'Irregular expenses',
			current_amount: '1700.00',
			account_ids: [21, 22]
		},
		totals: { need: '12000.00', want: '1700.00', total: '13700.00' },
		monthly_average: { need: '1000.00', want: '141.67', total: '1141.67' },
		months: [
			month('2026-11-01', '1500.00', '1800.00', 'actual'),
			{ ...month('2026-12-01', '1800.00', '-9058.33'), need: '12000.00', outflow: '12000.00' },
			month('2027-01-01', '-9058.33', '-8858.33', 'manual'),
			month('2027-02-01', '-8858.33', '-8858.33', 'none'),
			// March has its own plan; December above inherits October's.
			month('2027-03-01', '-8858.33', '-7716.66', 'budget', '2027-03-01'),
			// April carries forward the amount entered for January.
			month('2027-04-01', '-7716.66', '-7516.66', 'manual', '2027-01-01')
		],
		items: [
			{
				id: 1,
				name: 'Orthodontist',
				month: '2026-12-01',
				amount: '12000.00',
				kind: 'need',
				note: 'braces',
				is_bought: false,
				is_overdue: false,
				paid: '500.00',
				remaining: '11500.00',
				payment_count: 1
			},
			{
				id: 2,
				name: 'Vet',
				month: '2026-08-01',
				amount: '400.00',
				kind: 'need',
				note: '',
				is_bought: false,
				is_overdue: true,
				paid: '0.00',
				remaining: '400.00',
				payment_count: 0
			},
			{
				id: 3,
				name: 'Espresso machine',
				month: '2027-02-01',
				amount: '1700.00',
				kind: 'want',
				note: '',
				is_bought: true,
				is_overdue: false,
				paid: '1850.00',
				remaining: '0.00',
				payment_count: 2
			}
		],
		overdue_count: 1,
		...overrides
	};
}
