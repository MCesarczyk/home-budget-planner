<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { auth } from '$lib/auth/auth.store.svelte';
	import { ApiError } from '$lib/api/client';
	import {
		fetchCategories,
		fetchSpending,
		fetchSpendingDaily,
		fetchSpendingMonthly,
		fetchSubcategories,
		fetchTransactions,
		PAGE_SIZE,
		type DateRange,
		type TransactionFilters
	} from '$lib/transactions/api';
	import {
		currentMonth,
		currentYear,
		monthRange,
		shiftMonth,
		shiftYear,
		today,
		yearRange
	} from '$lib/transactions/helpers';
	import type {
		Category,
		SpendingDailyReport,
		SpendingMonthlyReport,
		SpendingReport,
		Subcategory,
		Transaction
	} from '$lib/transactions/types';
	import SpendingSummary from '$lib/transactions/SpendingSummary.svelte';
	import SpendingTrendChart from '$lib/transactions/SpendingTrendChart.svelte';
	import TransactionModal from '$lib/transactions/TransactionModal.svelte';
	import { createMediaQuery, SM_QUERY } from '$lib/responsive.svelte';

	type Mode = 'all' | 'month' | 'year';

	const wide = createMediaQuery(SM_QUERY);

	let params = $derived(page.url.searchParams);
	let mode = $derived<Mode>(
		(['all', 'month', 'year'].includes(params.get('mode') ?? '')
			? params.get('mode')
			: 'month') as Mode
	);
	let month = $derived(params.get('month') || currentMonth());
	let year = $derived(params.get('year') || currentYear());
	let categoryId = $derived(params.get('category') ?? '');
	let subcategoryId = $derived(params.get('subcategory') ?? '');
	let pageNum = $derived(Math.max(1, Number(params.get('page')) || 1));

	let transactions = $state<Transaction[]>([]);
	let count = $state(0);
	let loading = $state(true);
	let error = $state('');

	let categories = $state<Category[]>([]);
	let subcategories = $state<Subcategory[]>([]);

	let spending = $state<SpendingReport | null>(null);
	let spendingLoading = $state(true);
	let spendingError = $state('');

	let trend = $state<SpendingMonthlyReport | SpendingDailyReport | null>(null);
	let trendLoading = $state(true);
	let trendError = $state('');

	let modalOpen = $state(false);
	let editing = $state<Transaction | null>(null);

	let reqId = 0;
	let spendingReqId = 0;
	let trendReqId = 0;
	let totalPages = $derived(Math.max(1, Math.ceil(count / PAGE_SIZE)));
	let periodLabel = $derived(
		mode === 'month' ? 'This month' : mode === 'year' ? 'This year' : 'All time'
	);
	let subcategoryOptions = $derived(
		categoryId ? subcategories.filter((s) => s.category === Number(categoryId)) : subcategories
	);

	$effect(() => {
		if (!auth.loading && !auth.isAuthenticated) goto(resolve('/login'));
	});

	$effect(() => {
		if (auth.isAuthenticated) loadOptions();
	});

	let dateRange = $derived<DateRange>(
		mode === 'month' ? monthRange(month) : mode === 'year' ? yearRange(year) : {}
	);

	let filters = $derived<TransactionFilters>({
		...dateRange,
		...(subcategoryId
			? { subcategory: Number(subcategoryId) }
			: categoryId
				? { category: Number(categoryId) }
				: {})
	});

	$effect(() => {
		if (!auth.isAuthenticated) return;
		load(filters, pageNum);
	});

	// The spending report is date-scoped only — it ignores the category filter.
	$effect(() => {
		if (!auth.isAuthenticated) return;
		loadSpending(dateRange);
	});

	// Spending over time for the selected period: a bar per day in the month
	// view (today highlighted when it falls in the month), a bar per month in the
	// year and all-time views.
	let trendHighlight = $derived(mode === 'month' && month === currentMonth() ? today() : null);
	$effect(() => {
		if (!auth.isAuthenticated) return;
		loadTrend(dateRange, mode === 'month');
	});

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

	async function loadOptions() {
		try {
			const [c, s] = await Promise.all([fetchCategories(), fetchSubcategories()]);
			categories = c;
			subcategories = s;
		} catch {
			// non-fatal: the selects just stay empty
		}
	}

	async function load(filters: TransactionFilters, page: number) {
		const id = ++reqId;
		loading = true;
		error = '';
		try {
			const data = await fetchTransactions(filters, page);
			if (id !== reqId) return;
			transactions = data.results;
			count = data.count;
		} catch (e) {
			if (id !== reqId) return;
			error = e instanceof ApiError ? e.message : 'Failed to load transactions.';
		} finally {
			if (id === reqId) loading = false;
		}
	}

	function navigate(overrides: Record<string, string | null>, keepPage = false) {
		const next = new SvelteURLSearchParams(params);
		if (!keepPage) next.delete('page');
		for (const [key, value] of Object.entries(overrides)) {
			if (value === null || value === '') next.delete(key);
			else next.set(key, value);
		}
		const qs = next.toString();
		goto(qs ? resolve(`/transactions?${qs}`) : resolve('/transactions'), {
			keepFocus: true,
			noScroll: true
		});
	}

	function setMode(next: Mode) {
		navigate({ mode: next === 'month' ? null : next });
	}
	function setMonth(next: string) {
		navigate({ month: next });
	}
	function setYear(next: string) {
		navigate({ year: next });
	}
	function onCategoryChange(e: Event) {
		navigate({ category: (e.currentTarget as HTMLSelectElement).value || null, subcategory: null });
	}
	function onSubcategoryChange(e: Event) {
		navigate({ subcategory: (e.currentTarget as HTMLSelectElement).value || null });
	}
	function reload() {
		load(filters, pageNum);
		loadSpending(dateRange);
		loadTrend(dateRange, mode === 'month');
	}
	function openNew() {
		editing = null;
		modalOpen = true;
	}
	function openEdit(tx: Transaction) {
		editing = tx;
		modalOpen = true;
	}
	function onRowKey(e: KeyboardEvent, tx: Transaction) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			openEdit(tx);
		}
	}
	function prevPage() {
		if (pageNum > 1) navigate({ page: String(pageNum - 1) }, true);
	}
	function nextPage() {
		if (pageNum < totalPages) navigate({ page: String(pageNum + 1) }, true);
	}

	const toggleClass = (active: boolean): string =>
		active
			? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
			: 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';

	const badgeClass: Record<Transaction['type'], string> = {
		income: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
		expense: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
		transfer: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'
	};

	function amountClass(type: Transaction['type']): string {
		if (type === 'income') return 'text-emerald-600 dark:text-emerald-400';
		if (type === 'expense') return 'text-red-600 dark:text-red-400';
		return 'text-slate-700 dark:text-slate-300';
	}

	function signedAmount(tx: Transaction): string {
		const sign = tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : '';
		return `${sign}${tx.amount}`;
	}

	function accountsLabel(tx: Transaction): string {
		const src = tx.source_account?.name;
		const dst = tx.destination_account?.name;
		if (tx.type === 'transfer') return `${src} → ${dst}`;
		if (tx.type === 'income') return dst ?? '';
		return src ?? '';
	}

	function categoryLabel(tx: Transaction): string {
		if (!tx.subcategory) return tx.affects_cashflow ? '—' : 'Net worth only';
		return `${tx.subcategory.category.name} · ${tx.subcategory.name}`;
	}
</script>

<svelte:head><title>Transactions</title></svelte:head>

<main class="min-h-[calc(100vh-3.5rem)] bg-slate-50 p-4 dark:bg-slate-950">
	<div class="mx-auto max-w-6xl">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
			<div class="flex w-full flex-col items-center gap-3 sm:flex-row">
				<div
					class="grid w-full grid-cols-3 overflow-hidden rounded-md ring-1 ring-slate-300 dark:ring-slate-700"
				>
					<button
						type="button"
						onclick={() => setMode('all')}
						class="px-3 py-1.5 text-sm font-medium {toggleClass(mode === 'all')}"
					>
						All
					</button>
					<button
						type="button"
						onclick={() => setMode('month')}
						class="px-3 py-1.5 text-sm font-medium {toggleClass(mode === 'month')}"
					>
						Month
					</button>
					<button
						type="button"
						onclick={() => setMode('year')}
						class="px-3 py-1.5 text-sm font-medium {toggleClass(mode === 'year')}"
					>
						Year
					</button>
				</div>

				{#if mode === 'month'}
					<div class="inline-flex items-center gap-1">
						<button
							type="button"
							aria-label="Previous month"
							onclick={() => setMonth(shiftMonth(month, -1))}
							class="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
						>
							‹
						</button>
						<input
							type="month"
							aria-label="Month"
							value={month}
							onchange={(e) => setMonth(e.currentTarget.value)}
							class="rounded-md border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
						/>
						<button
							type="button"
							aria-label="Next month"
							onclick={() => setMonth(shiftMonth(month, 1))}
							class="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
						>
							›
						</button>
					</div>
				{:else if mode === 'year'}
					<div class="inline-flex items-center gap-1">
						<button
							type="button"
							aria-label="Previous year"
							onclick={() => setYear(shiftYear(year, -1))}
							class="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
						>
							‹
						</button>
						<input
							type="number"
							aria-label="Year"
							value={year}
							onchange={(e) => setYear(e.currentTarget.value)}
							class="w-20 rounded-md border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
						/>
						<button
							type="button"
							aria-label="Next year"
							onclick={() => setYear(shiftYear(year, 1))}
							class="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
						>
							›
						</button>
					</div>
				{/if}
			</div>

			<div class="flex w-full flex-col items-center gap-3 sm:flex-row">
				<div class="flex w-full gap-3">
					<select
						aria-label="Category"
						value={categoryId}
						onchange={onCategoryChange}
						class="w-full rounded-md border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
					>
						<option value="">All categories</option>
						{#each categories as category (category.id)}
							<option value={String(category.id)}>{category.name}</option>
						{/each}
					</select>

					<select
						aria-label="Subcategory"
						value={subcategoryId}
						onchange={onSubcategoryChange}
						class="w-full rounded-md border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
					>
						<option value="">All subcategories</option>
						{#each subcategoryOptions as subcategory (subcategory.id)}
							<option value={String(subcategory.id)}>{subcategory.name}</option>
						{/each}
					</select>
				</div>

				<button
					type="button"
					onclick={openNew}
					class="w-full rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
				>
					New transaction
				</button>
			</div>
		</div>

		<div class="mb-4">
			<SpendingTrendChart
				report={trend}
				loading={trendLoading}
				error={trendError}
				label={periodLabel}
				highlight={trendHighlight}
			/>
		</div>

		<div class="grid gap-4 lg:grid-cols-3">
			<div class="overflow-auto lg:col-span-2">
				<div
					class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
				>
					{#if loading}
						<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
					{:else if error}
						<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
					{:else if transactions.length === 0}
						<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
							{mode === 'month'
								? 'No transactions this month.'
								: mode === 'year'
									? 'No transactions this year.'
									: 'No transactions yet.'}
						</p>
					{:else if !wide.matches}
						<ul class="divide-y divide-slate-100 dark:divide-slate-800">
							{#each transactions as tx (tx.id)}
								<li>
									<button
										type="button"
										onclick={() => openEdit(tx)}
										class="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
									>
										<div class="flex items-center justify-between gap-3">
											<span
												class="rounded-full px-2 py-0.5 text-xs font-medium {badgeClass[tx.type]}"
											>
												{tx.type}
											</span>
											<span class="font-medium whitespace-nowrap {amountClass(tx.type)}">
												{signedAmount(tx)}
											</span>
										</div>
										<span class="text-sm text-slate-700 dark:text-slate-300"
											>{categoryLabel(tx)}</span
										>
										{#if tx.comment}
											<span class="text-xs text-slate-400 dark:text-slate-500">{tx.comment}</span>
										{/if}
										<div
											class="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400"
										>
											<span class="whitespace-nowrap">{tx.tx_date}</span>
											<span class="truncate">{accountsLabel(tx)}</span>
										</div>
									</button>
								</li>
							{/each}
						</ul>
					{:else}
						<div class="max-h-[calc(100vh-13rem)] scrollbar-thin overflow-y-auto">
							<table class="w-full text-left text-sm">
								<thead
									class="sticky top-0 border-b border-slate-200 bg-white text-xs tracking-wide text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
								>
									<tr>
										<th class="px-4 py-3 font-medium">Date</th>
										<th class="px-4 py-3 font-medium">Type</th>
										<th class="px-4 py-3 font-medium">Category</th>
										<th class="px-4 py-3 font-medium">Account</th>
										<th class="px-4 py-3 text-right font-medium">Amount</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-slate-100 dark:divide-slate-800">
									{#each transactions as tx (tx.id)}
										<tr
											role="button"
											tabindex="0"
											onclick={() => openEdit(tx)}
											onkeydown={(e) => onRowKey(e, tx)}
											class="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
										>
											<td class="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300"
												>{tx.tx_date}</td
											>
											<td class="px-4 py-3">
												<span
													class="rounded-full px-2 py-0.5 text-xs font-medium {badgeClass[tx.type]}"
												>
													{tx.type}
												</span>
											</td>
											<td class="px-4 py-3 text-slate-700 dark:text-slate-300">
												{categoryLabel(tx)}
												{#if tx.comment}
													<span class="block text-xs text-slate-400 dark:text-slate-500"
														>{tx.comment}</span
													>
												{/if}
											</td>
											<td class="px-4 py-3 text-slate-600 dark:text-slate-300"
												>{accountsLabel(tx)}</td
											>
											<td
												class="px-4 py-3 text-right font-medium whitespace-nowrap {amountClass(
													tx.type
												)}"
											>
												{signedAmount(tx)}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>

				{#if !loading && !error && count > 0}
					<div
						class="mt-4 flex items-center justify-between text-sm text-slate-600 dark:text-slate-400"
					>
						<span>{count} transaction{count === 1 ? '' : 's'}</span>
						<div class="inline-flex items-center gap-3">
							<button
								type="button"
								aria-label="Previous page"
								onclick={prevPage}
								disabled={pageNum <= 1}
								class="rounded-md px-3 py-1.5 ring-1 ring-slate-300 hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40 dark:ring-slate-700 dark:hover:bg-slate-800"
							>
								‹ Prev
							</button>
							<span>Page {pageNum} of {totalPages}</span>
							<button
								type="button"
								aria-label="Next page"
								onclick={nextPage}
								disabled={pageNum >= totalPages}
								class="rounded-md px-3 py-1.5 ring-1 ring-slate-300 hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40 dark:ring-slate-700 dark:hover:bg-slate-800"
							>
								Next ›
							</button>
						</div>
					</div>
				{/if}
			</div>

			<aside class="lg:col-span-1">
				<SpendingSummary
					report={spending}
					loading={spendingLoading}
					error={spendingError}
					label={periodLabel}
				/>
			</aside>
		</div>
	</div>

	<TransactionModal
		open={modalOpen}
		transaction={editing}
		onclose={() => (modalOpen = false)}
		onsaved={reload}
	/>
</main>
