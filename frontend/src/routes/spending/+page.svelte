<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteSet, SvelteURLSearchParams } from 'svelte/reactivity';
	import { auth } from '$lib/auth/auth.store.svelte';
	import { ApiError } from '$lib/api/client';
	import {
		fetchSpending,
		fetchSpendingDaily,
		fetchSpendingMonthly,
		type DateRange
	} from '$lib/transactions/api';
	import {
		currentMonth,
		parsePeriod,
		periodLabel,
		periodQuery,
		periodRange,
		today,
		type PeriodMode
	} from '$lib/transactions/helpers';
	import type {
		SpendingDailyReport,
		SpendingMonthlyReport,
		SpendingReport
	} from '$lib/transactions/types';
	import PeriodSwitcher from '$lib/transactions/PeriodSwitcher.svelte';
	import SpendingSummary from '$lib/transactions/SpendingSummary.svelte';
	import SpendingTrendChart from '$lib/transactions/SpendingTrendChart.svelte';

	let params = $derived(page.url.searchParams);
	let period = $derived(parsePeriod(params));
	let dateRange = $derived<DateRange>(periodRange(period));
	let label = $derived(periodLabel(period.mode));

	let spending = $state<SpendingReport | null>(null);
	let spendingLoading = $state(true);
	let spendingError = $state('');

	let trend = $state<SpendingMonthlyReport | SpendingDailyReport | null>(null);
	let trendLoading = $state(true);
	let trendError = $state('');

	// A chart click asks the summary to unfold those categories; `seq` makes a
	// repeated click on the same category count again.
	let focus = $state<{ ids: number[]; seq: number } | null>(null);
	function focusCategories(ids: number[]) {
		focus = { ids, seq: (focus?.seq ?? 0) + 1 };
	}

	// Subcategories the user unticked in the list. Kept by id across periods and
	// visits (local storage), so a filter like "without Rent" sticks.
	const EXCLUDED_KEY = 'spending.excluded';
	function readExcluded(): number[] {
		try {
			const v = JSON.parse(localStorage.getItem(EXCLUDED_KEY) ?? '[]');
			return Array.isArray(v) ? v.filter((id) => Number.isInteger(id)) : [];
		} catch {
			return [];
		}
	}
	const excluded = new SvelteSet<number>(typeof window === 'undefined' ? [] : readExcluded());
	function toggleSubcategories(ids: number[], include: boolean) {
		for (const id of ids) {
			if (include) excluded.delete(id);
			else excluded.add(id);
		}
		localStorage.setItem(EXCLUDED_KEY, JSON.stringify([...excluded]));
	}

	let spendingReqId = 0;
	let trendReqId = 0;

	// A bar per day in the month view (today highlighted when it falls in the
	// month), a bar per month in the year and all-time views.
	let trendHighlight = $derived(
		period.mode === 'month' && period.month === currentMonth() ? today() : null
	);

	function categoryQuery(filter: { category?: number; subcategory?: number }): string {
		return periodQuery(period, filter);
	}

	$effect(() => {
		if (!auth.loading && !auth.isAuthenticated) goto(resolve('/login'));
	});

	$effect(() => {
		if (!auth.isAuthenticated) return;
		loadSpending(dateRange);
	});

	$effect(() => {
		if (!auth.isAuthenticated) return;
		loadTrend(dateRange, period.mode === 'month');
	});

	async function loadSpending(range: DateRange) {
		const id = ++spendingReqId;
		spendingLoading = true;
		spendingError = '';
		try {
			const data = await fetchSpending(range);
			if (id !== spendingReqId) return;
			spending = data;
		} catch (e) {
			if (id !== spendingReqId) return;
			spendingError = e instanceof ApiError ? e.message : 'Failed to load spending.';
		} finally {
			if (id === spendingReqId) spendingLoading = false;
		}
	}

	async function loadTrend(range: DateRange, daily: boolean) {
		const id = ++trendReqId;
		trendLoading = true;
		trendError = '';
		try {
			const data = await (daily ? fetchSpendingDaily(range) : fetchSpendingMonthly(range));
			if (id !== trendReqId) return;
			trend = data;
		} catch (e) {
			if (id !== trendReqId) return;
			trendError = e instanceof ApiError ? e.message : 'Failed to load spending trend.';
		} finally {
			if (id === trendReqId) trendLoading = false;
		}
	}

	function navigate(overrides: Record<string, string | null>) {
		const next = new SvelteURLSearchParams(params);
		for (const [key, value] of Object.entries(overrides)) {
			if (value === null || value === '') next.delete(key);
			else next.set(key, value);
		}
		const qs = next.toString();
		goto(qs ? resolve(`/spending?${qs}`) : resolve('/spending'), {
			keepFocus: true,
			noScroll: true
		});
	}

	function setMode(next: PeriodMode) {
		navigate({ mode: next === 'month' ? null : next });
	}
</script>

<svelte:head><title>Spending</title></svelte:head>

<main class="min-h-[calc(100vh-3.5rem)] bg-slate-50 p-4 dark:bg-slate-950">
	<div class="mx-auto max-w-6xl">
		<div class="mb-4 flex flex-col items-center gap-3 sm:flex-row">
			<PeriodSwitcher
				mode={period.mode}
				month={period.month}
				year={period.year}
				onmode={setMode}
				onmonth={(month) => navigate({ month })}
				onyear={(year) => navigate({ year })}
			/>
		</div>

		<div class="grid gap-4 lg:grid-cols-3">
			<div class="lg:col-span-2">
				<SpendingTrendChart
					report={trend}
					loading={trendLoading}
					error={trendError}
					{label}
					highlight={trendHighlight}
					{excluded}
					oncategoryclick={focusCategories}
				/>
			</div>
			<div class="lg:col-span-1">
				<SpendingSummary
					report={spending}
					loading={spendingLoading}
					error={spendingError}
					{label}
					transactionsQuery={categoryQuery}
					{focus}
					{excluded}
					ontoggle={toggleSubcategories}
				/>
			</div>
		</div>
	</div>
</main>
