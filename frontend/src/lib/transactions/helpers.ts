function pad(n: number): string {
	return String(n).padStart(2, '0');
}

function toKey(year: number, monthIndex: number): string {
	return `${year}-${pad(monthIndex + 1)}`;
}

export function currentMonth(now: Date = new Date()): string {
	return toKey(now.getFullYear(), now.getMonth());
}

export function today(now: Date = new Date()): string {
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function monthRange(ym: string): { dateFrom: string; dateTo: string } {
	const [year, month] = ym.split('-').map(Number);
	const lastDay = new Date(year, month, 0).getDate();
	return { dateFrom: `${year}-${pad(month)}-01`, dateTo: `${year}-${pad(month)}-${pad(lastDay)}` };
}

export function shiftMonth(ym: string, delta: number): string {
	const [year, month] = ym.split('-').map(Number);
	const d = new Date(year, month - 1 + delta, 1);
	return toKey(d.getFullYear(), d.getMonth());
}

export function currentYear(now: Date = new Date()): string {
	return String(now.getFullYear());
}

export function yearRange(year: string): { dateFrom: string; dateTo: string } {
	return { dateFrom: `${year}-01-01`, dateTo: `${year}-12-31` };
}

export function shiftYear(year: string, delta: number): string {
	return String(Number(year) + delta);
}

/** The period a page is scoped to — shared by the Transactions and Spending pages. */
export type PeriodMode = 'all' | 'month' | 'year';

export interface Period {
	mode: PeriodMode;
	/** "YYYY-MM", used in month mode */
	month: string;
	/** "YYYY", used in year mode */
	year: string;
}

const MODES: readonly PeriodMode[] = ['all', 'month', 'year'];

/** Read the period from URL params (`mode`, `month`, `year`); month mode by default. */
export function parsePeriod(params: URLSearchParams, now: Date = new Date()): Period {
	const raw = params.get('mode') ?? '';
	return {
		mode: (MODES as readonly string[]).includes(raw) ? (raw as PeriodMode) : 'month',
		month: params.get('month') || currentMonth(now),
		year: params.get('year') || currentYear(now)
	};
}

/** Inclusive date bounds for a period; empty for all time. */
export function periodRange(p: Period): { dateFrom?: string; dateTo?: string } {
	if (p.mode === 'month') return monthRange(p.month);
	if (p.mode === 'year') return yearRange(p.year);
	return {};
}

/**
 * Query string (without "?") that reproduces a period on another page, plus any
 * extra params (undefined ones skipped). Month mode is the default, so `mode` is
 * omitted for it; only the field the mode uses is carried.
 */
export function periodQuery(
	p: Period,
	extra: Record<string, string | number | undefined> = {}
): string {
	const q = new URLSearchParams();
	if (p.mode !== 'month') q.set('mode', p.mode);
	if (p.mode === 'month') q.set('month', p.month);
	if (p.mode === 'year') q.set('year', p.year);
	for (const [key, value] of Object.entries(extra)) {
		if (value !== undefined) q.set(key, String(value));
	}
	return q.toString();
}

export function periodLabel(mode: PeriodMode): string {
	return mode === 'month' ? 'This month' : mode === 'year' ? 'This year' : 'All time';
}
