import { describe, expect, it } from 'vitest';
import {
	currentMonth,
	currentYear,
	monthRange,
	parsePeriod,
	periodLabel,
	periodQuery,
	periodRange,
	shiftMonth,
	shiftYear,
	today,
	yearRange
} from './helpers';

describe('date filtering helpers', () => {
	it('currentMonth formats a date as YYYY-MM', () => {
		expect(currentMonth(new Date(2026, 6, 15))).toBe('2026-07');
	});

	it('today formats a date as YYYY-MM-DD', () => {
		expect(today(new Date(2026, 6, 5))).toBe('2026-07-05');
	});

	it('monthRange spans the first to the last day of the month', () => {
		expect(monthRange('2026-07')).toEqual({ dateFrom: '2026-07-01', dateTo: '2026-07-31' });
		expect(monthRange('2026-02')).toEqual({ dateFrom: '2026-02-01', dateTo: '2026-02-28' });
	});

	it('shiftMonth steps across year boundaries', () => {
		expect(shiftMonth('2026-12', 1)).toBe('2027-01');
		expect(shiftMonth('2026-01', -1)).toBe('2025-12');
	});
});

describe('year helpers', () => {
	it('currentYear formats a date as YYYY', () => {
		expect(currentYear(new Date(2026, 6, 15))).toBe('2026');
	});

	it('yearRange spans the whole calendar year', () => {
		expect(yearRange('2026')).toEqual({ dateFrom: '2026-01-01', dateTo: '2026-12-31' });
	});

	it('shiftYear steps by whole years', () => {
		expect(shiftYear('2026', 1)).toBe('2027');
		expect(shiftYear('2026', -1)).toBe('2025');
	});
});

describe('period helpers', () => {
	const now = new Date(2026, 10, 15);

	it('parsePeriod defaults to the current month', () => {
		expect(parsePeriod(new URLSearchParams(), now)).toEqual({
			mode: 'month',
			month: '2026-11',
			year: '2026'
		});
	});

	it('parsePeriod reads mode, month and year, ignoring an unknown mode', () => {
		expect(parsePeriod(new URLSearchParams('mode=year&year=2024'), now)).toMatchObject({
			mode: 'year',
			year: '2024'
		});
		expect(parsePeriod(new URLSearchParams('mode=bogus&month=2023-12'), now)).toMatchObject({
			mode: 'month',
			month: '2023-12'
		});
	});

	it('periodRange maps a period to date bounds', () => {
		const base = { month: '2026-02', year: '2025' };
		expect(periodRange({ ...base, mode: 'month' })).toEqual(monthRange('2026-02'));
		expect(periodRange({ ...base, mode: 'year' })).toEqual(yearRange('2025'));
		expect(periodRange({ ...base, mode: 'all' })).toEqual({});
	});

	it('periodQuery carries only the fields the mode uses, plus extras', () => {
		const base = { month: '2026-02', year: '2025' };
		expect(periodQuery({ ...base, mode: 'month' })).toBe('month=2026-02');
		expect(periodQuery({ ...base, mode: 'year' }, { category: 3, subcategory: undefined })).toBe(
			'mode=year&year=2025&category=3'
		);
		expect(periodQuery({ ...base, mode: 'all' })).toBe('mode=all');
	});

	it('periodLabel names the period', () => {
		expect(periodLabel('month')).toBe('This month');
		expect(periodLabel('year')).toBe('This year');
		expect(periodLabel('all')).toBe('All time');
	});
});
