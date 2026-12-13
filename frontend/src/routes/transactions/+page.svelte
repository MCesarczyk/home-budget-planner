<script lang="ts">
	import { scrollFade } from '$lib/actions/scrollFade';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { auth } from '$lib/auth/auth.store.svelte';
	import { ApiError } from '$lib/api/client';
	import {
		fetchCategories,
		fetchSubcategories,
		fetchTransactions,
		PAGE_SIZE,
		type DateRange,
		type TransactionFilters
	} from '$lib/transactions/api';
	import { parsePeriod, periodRange, type PeriodMode } from '$lib/transactions/helpers';
	import type {
		Category,
		CategoryKind,
		Subcategory,
		Transaction,
		TransactionType
	} from '$lib/transactions/types';
	import PeriodSwitcher from '$lib/transactions/PeriodSwitcher.svelte';
	import TransactionModal from '$lib/transactions/TransactionModal.svelte';
	import { createMediaQuery, SM_QUERY } from '$lib/responsive.svelte';

	const wide = createMediaQuery(SM_QUERY);

	let params = $derived(page.url.searchParams);
	let period = $derived(parsePeriod(params));
	const TYPES: { value: TransactionType; label: string }[] = [
		{ value: 'expense', label: 'Expenses' },
		{ value: 'income', label: 'Income' },
		{ value: 'transfer', label: 'Transfers' }
	];
	let txType = $derived(TYPES.find((t) => t.value === params.get('type'))?.value);
	let subcategoryId = $derived(params.get('subcategory') ?? '');
	let pageNum = $derived(Math.max(1, Number(params.get('page')) || 1));

	let transactions = $state<Transaction[]>([]);
	let count = $state(0);
	let loading = $state(true);
	let error = $state('');

	let categories = $state<Category[]>([]);
	let subcategories = $state<Subcategory[]>([]);
	// A subcategory implies its category, so fill the category in when a link
	// (e.g. from Spending) carries only the subcategory.
	let categoryId = $derived(
		params.get('category') ??
			String(subcategories.find((s) => String(s.id) === subcategoryId)?.category ?? '')
	);

	let modalOpen = $state(false);
	let editing = $state<Transaction | null>(null);

	let reqId = 0;
	let totalPages = $derived(Math.max(1, Math.ceil(count / PAGE_SIZE)));
	// Income uses income categories; expenses and (categorised) transfers use
	// expense ones — so a chosen type narrows both dropdowns.
	function kindFor(type: TransactionType | undefined): CategoryKind | undefined {
		if (!type) return undefined;
		return type === 'income' ? 'income' : 'expense';
	}
	function categoriesFor(type: TransactionType | undefined): Category[] {
		const kind = kindFor(type);
		return kind ? categories.filter((c) => c.kind === kind) : categories;
	}
	function subcategoriesFor(type: TransactionType | undefined, category: string): Subcategory[] {
		if (category) return subcategories.filter((s) => s.category === Number(category));
		const allowed = new Set(categoriesFor(type).map((c) => c.id));
		return subcategories.filter((s) => allowed.has(s.category));
	}
	let categoryOptions = $derived(categoriesFor(txType));
	let subcategoryOptions = $derived(subcategoriesFor(txType, categoryId));

	$effect(() => {
		if (!auth.loading && !auth.isAuthenticated) goto(resolve('/login'));
	});

	$effect(() => {
		if (auth.isAuthenticated) loadOptions();
	});

	let dateRange = $derived<DateRange>(periodRange(period));

	let filters = $derived<TransactionFilters>({
		...dateRange,
		...(txType ? { type: txType } : {}),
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

	function setMode(next: PeriodMode) {
		navigate({ mode: next === 'month' ? null : next });
	}
	function setMonth(next: string) {
		navigate({ month: next });
	}
	function setYear(next: string) {
		navigate({ year: next });
	}
	function onTypeChange(e: Event) {
		const value = (e.currentTarget as HTMLSelectElement).value;
		const type = TYPES.find((t) => t.value === value)?.value;
		// Drop a category / subcategory the new type can't have.
		const keepCategory =
			!categoryId || categoriesFor(type).some((c) => String(c.id) === categoryId);
		const keepSubcategory =
			keepCategory &&
			(!subcategoryId ||
				subcategoriesFor(type, categoryId).some((s) => String(s.id) === subcategoryId));
		navigate({
			type: type ?? null,
			...(keepCategory ? {} : { category: null }),
			...(keepSubcategory ? {} : { subcategory: null })
		});
	}
	function onCategoryChange(e: Event) {
		navigate({ category: (e.currentTarget as HTMLSelectElement).value || null, subcategory: null });
	}
	function onSubcategoryChange(e: Event) {
		const value = (e.currentTarget as HTMLSelectElement).value;
		const sub = subcategories.find((s) => String(s.id) === value);
		navigate({ subcategory: value || null, ...(sub ? { category: String(sub.category) } : {}) });
	}
	let hasFilters = $derived(!!(txType || categoryId || subcategoryId));
	function resetFilters() {
		navigate({ type: null, category: null, subcategory: null });
	}
	function reload() {
		load(filters, pageNum);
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
			<PeriodSwitcher
				mode={period.mode}
				month={period.month}
				year={period.year}
				onmode={setMode}
				onmonth={setMonth}
				onyear={setYear}
			/>

			<div class="flex w-full flex-col items-center gap-3 sm:flex-row">
				<div class="flex w-full gap-3">
					<select
						aria-label="Type"
						value={txType ?? ''}
						onchange={onTypeChange}
						class="w-full rounded-md border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
					>
						<option value="">All types</option>
						{#each TYPES as t (t.value)}
							<option value={t.value}>{t.label}</option>
						{/each}
					</select>

					<select
						aria-label="Category"
						value={categoryId}
						onchange={onCategoryChange}
						class="w-full rounded-md border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
					>
						<option value="">All categories</option>
						{#each categoryOptions as category (category.id)}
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

					<button
						type="button"
						onclick={resetFilters}
						disabled={!hasFilters}
						title="Clear type and category filters"
						class="shrink-0 rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 ring-1 ring-slate-300 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800"
					>
						Reset
					</button>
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

		<div>
			<div class="overflow-auto">
				<div
					class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
				>
					{#if loading}
						<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
					{:else if error}
						<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
					{:else if transactions.length === 0}
						<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
							{period.mode === 'month'
								? 'No transactions this month.'
								: period.mode === 'year'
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
										{#if tx.wishlist_item}
											<span
												class="w-fit rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
												>wish: {tx.wishlist_item.name}</span
											>
										{/if}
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
						<div
							use:scrollFade={{ header: 'thead' }}
							class="max-h-[calc(100vh-13rem)] scrollbar-thin overflow-y-auto"
						>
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
												{#if tx.wishlist_item}
													<span
														class="ml-1 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
														>wish: {tx.wishlist_item.name}</span
													>
												{/if}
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
		</div>
	</div>

	<TransactionModal
		open={modalOpen}
		transaction={editing}
		onclose={() => (modalOpen = false)}
		onsaved={reload}
	/>
</main>
