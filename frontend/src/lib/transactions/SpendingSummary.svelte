<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import type { SpendingCategory, SpendingReport } from './types';

	let {
		report,
		loading,
		error,
		label,
		transactionsQuery,
		focus = null,
		excluded = new Set<number>(),
		ontoggle
	}: {
		report: SpendingReport | null;
		loading: boolean;
		error: string;
		label: string;
		/**
		 * When given, categories and subcategories link to /transactions with the
		 * query string this returns for them (e.g. the period plus the filter).
		 */
		transactionsQuery?: (filter: { category?: number; subcategory?: number }) => string;
		/**
		 * A request (e.g. from a chart click) to unfold these categories, scroll to
		 * the first and flash them. Bump `seq` to repeat a request for the same ids.
		 */
		focus?: { ids: number[]; seq: number } | null;
		/** Subcategory ids left out of the totals (shown unticked). */
		excluded?: ReadonlySet<number>;
		/**
		 * When given, every category and subcategory gets a checkbox; ticking or
		 * unticking reports the subcategory ids affected and whether to include them.
		 */
		ontoggle?: (subcategoryIds: number[], include: boolean) => void;
	} = $props();

	// Sum in cents so the filtered totals add up exactly.
	const cents = (amount: string) => Math.round(Number(amount) * 100);
	const money = (c: number) => (c / 100).toFixed(2);

	function includedCents(category: SpendingCategory): number {
		return category.subcategories.reduce(
			(sum, sub) => (excluded.has(sub.id) ? sum : sum + cents(sub.total)),
			0
		);
	}
	function categoryTotal(category: SpendingCategory): string {
		return excluded.size ? money(includedCents(category)) : category.total;
	}
	/** 'all' | 'some' | 'none' of the category's subcategories ticked. */
	function tickState(category: SpendingCategory): 'all' | 'some' | 'none' {
		const out = category.subcategories.filter((sub) => excluded.has(sub.id)).length;
		return out === 0 ? 'all' : out === category.subcategories.length ? 'none' : 'some';
	}

	let total = $derived(
		!report
			? ''
			: excluded.size
				? money(report.categories.reduce((sum, c) => sum + includedCents(c), 0))
				: report.total
	);
	let anyExcluded = $derived(
		!!report?.categories.some((c) => c.subcategories.some((sub) => excluded.has(sub.id)))
	);
	let allIds = $derived(report?.categories.flatMap((c) => c.subcategories.map((s) => s.id)) ?? []);
	let allExcluded = $derived(allIds.length > 0 && allIds.every((id) => excluded.has(id)));

	const expanded = new SvelteSet<number>();
	const flashed = new SvelteSet<number>();
	let listEl = $state<HTMLUListElement | null>(null);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		if (!focus) return;
		const { ids } = focus;
		untrack(() => {
			for (const id of ids) expanded.add(id);
			flashed.clear();
			for (const id of ids) flashed.add(id);
		});
		clearTimeout(flashTimer);
		flashTimer = setTimeout(() => flashed.clear(), 1500);
		tick().then(() => {
			const row = ids
				.map((id) => listEl?.querySelector(`[data-category-id="${id}"]`))
				.find(Boolean);
			row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		});
		return () => clearTimeout(flashTimer);
	});

	function toggle(id: number) {
		if (expanded.has(id)) expanded.delete(id);
		else expanded.add(id);
	}
</script>

<div
	class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div
		class="flex items-baseline justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800"
	>
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Spending</h2>
		<span class="text-xs text-slate-500 dark:text-slate-400">{label}</span>
	</div>

	{#if loading}
		<p class="p-6 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-6 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if !report || report.categories.length === 0}
		<p class="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
			No spending in this period.
		</p>
	{:else}
		<div class="flex items-center gap-2 px-4 py-3 text-sm">
			{#if ontoggle}
				<!-- Tick / untick everything; indeterminate when only part is ticked. -->
				<input
					type="checkbox"
					checked={!anyExcluded}
					{@attach (el) => {
						el.indeterminate = anyExcluded && !allExcluded;
					}}
					onchange={() => ontoggle(allIds, anyExcluded)}
					aria-label="Include all"
					title={anyExcluded ? 'Check all' : 'Uncheck all'}
					class="rounded border-slate-300 text-slate-700 dark:border-slate-600 dark:bg-slate-800"
				/>
			{/if}
			<span class="flex-1 font-medium text-slate-700 dark:text-slate-200">
				{anyExcluded ? 'Total of selected' : 'Total'}
			</span>
			<span class="font-semibold text-slate-900 dark:text-slate-100">{total}</span>
		</div>

		<ul bind:this={listEl} class="border-t border-slate-100 dark:border-slate-800">
			{#each report.categories as category (category.id)}
				{@const linked = !!transactionsQuery}
				{@const ticks = tickState(category)}
				<li
					data-category-id={category.id}
					class="border-b border-slate-100 transition-colors duration-500 last:border-b-0 dark:border-slate-800 {flashed.has(
						category.id
					)
						? 'bg-slate-100 dark:bg-slate-800'
						: ''}"
				>
					<div
						class="flex items-center hover:bg-slate-50 dark:hover:bg-slate-800/50 {ticks === 'none'
							? 'opacity-50'
							: ''}"
					>
						{#if ontoggle}
							<input
								type="checkbox"
								checked={ticks === 'all'}
								{@attach (el) => {
									el.indeterminate = ticks === 'some';
								}}
								onchange={() =>
									ontoggle(
										category.subcategories.map((sub) => sub.id),
										ticks !== 'all'
									)}
								aria-label="Include {category.name}"
								class="ml-4 rounded border-slate-300 text-slate-700 dark:border-slate-600 dark:bg-slate-800"
							/>
						{/if}
						<button
							type="button"
							onclick={() => toggle(category.id)}
							aria-expanded={expanded.has(category.id)}
							class="flex flex-1 items-center gap-2 py-2.5 text-left text-sm {ontoggle
								? 'pl-2'
								: 'pl-4'} {linked ? 'pr-2' : 'pr-4'}"
						>
							<span class="flex-1 text-slate-700 dark:text-slate-300">{category.name}</span>
							<span class="font-medium text-slate-900 dark:text-slate-100"
								>{categoryTotal(category)}</span
							>
						</button>
						{#if linked}
							<a
								href={resolve(`/transactions?${transactionsQuery!({ category: category.id })}`)}
								aria-label="Show {category.name} transactions"
								title="Show transactions"
								class="px-3 py-2.5 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
								>›</a
							>
						{/if}
					</div>

					{#if expanded.has(category.id)}
						<ul class="pb-2">
							{#each category.subcategories as sub (sub.id)}
								{@const included = !excluded.has(sub.id)}
								<li
									class="flex items-center text-sm text-slate-500 dark:text-slate-400 {included
										? ''
										: 'opacity-50'}"
								>
									{#if ontoggle}
										<input
											type="checkbox"
											checked={included}
											onchange={() => ontoggle([sub.id], !included)}
											aria-label="Include {sub.name}"
											class="ml-9 rounded border-slate-300 text-slate-700 dark:border-slate-600 dark:bg-slate-800"
										/>
									{/if}
									{#if linked}
										<a
											href={resolve(`/transactions?${transactionsQuery!({ subcategory: sub.id })}`)}
											class="flex flex-1 items-center justify-between py-1 pr-9 {ontoggle
												? 'pl-2'
												: 'pl-9'} hover:bg-slate-50 hover:text-slate-700 dark:hover:bg-slate-800/50 dark:hover:text-slate-200"
										>
											<span>{sub.name}</span>
											<span>{sub.total}</span>
										</a>
									{:else}
										<div
											class="flex flex-1 items-center justify-between py-1 pr-4 {ontoggle
												? 'pl-2'
												: 'pl-9'}"
										>
											<span>{sub.name}</span>
											<span>{sub.total}</span>
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
