import type { WishlistReport } from './types';

function month(m: string, opening: string, closing: string, actual = false) {
	return {
		month: m,
		opening,
		deposit: actual ? '300.00' : '1308.33',
		withdrawn: '0.00',
		need: '0.00',
		want: '0.00',
		outflow: '0.00',
		closing,
		is_actual: actual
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
			month('2026-11-01', '1500.00', '1800.00', true),
			{ ...month('2026-12-01', '1800.00', '-9058.33'), need: '12000.00', outflow: '12000.00' }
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
