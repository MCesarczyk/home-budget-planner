<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import type { SpendingReport } from './types';

	let {
		report,
		loading,
		error,
		label,
		transactionsQuery,
		focus = null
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
	} = $props();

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
		<div class="flex items-baseline justify-between px-4 py-3 text-sm">
			<span class="font-medium text-slate-700 dark:text-slate-200">Total</span>
			<span class="font-semibold text-slate-900 dark:text-slate-100">{report.total}</span>
		</div>

		<ul bind:this={listEl} class="border-t border-slate-100 dark:border-slate-800">
			{#each report.categories as category (category.id)}
				<!-- The synthetic "Transfers to own accounts" group (kind transfer) is split by
				     account, which the transactions list can't filter by: no links. -->
				{@const linked = transactionsQuery && category.kind !== 'transfer'}
				<li
					data-category-id={category.id}
					class="border-b border-slate-100 transition-colors duration-500 last:border-b-0 dark:border-slate-800 {flashed.has(
						category.id
					)
						? 'bg-slate-100 dark:bg-slate-800'
						: ''}"
				>
					<div class="flex items-center hover:bg-slate-50 dark:hover:bg-slate-800/50">
						<button
							type="button"
							onclick={() => toggle(category.id)}
							aria-expanded={expanded.has(category.id)}
							class="flex flex-1 items-center gap-2 py-2.5 pl-4 text-left text-sm {linked
								? 'pr-2'
								: 'pr-4'}"
						>
							<span class="w-3 text-xs text-slate-400 dark:text-slate-500">
								{expanded.has(category.id) ? '▾' : '▸'}
							</span>
							<span class="flex-1 text-slate-700 dark:text-slate-300">{category.name}</span>
							<span class="font-medium text-slate-900 dark:text-slate-100">{category.total}</span>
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
								<li class="text-sm text-slate-500 dark:text-slate-400">
									{#if linked}
										<a
											href={resolve(`/transactions?${transactionsQuery!({ subcategory: sub.id })}`)}
											class="flex items-center justify-between py-1 pr-9 pl-9 hover:bg-slate-50 hover:text-slate-700 dark:hover:bg-slate-800/50 dark:hover:text-slate-200"
										>
											<span>{sub.name}</span>
											<span>{sub.total}</span>
										</a>
									{:else}
										<div class="flex items-center justify-between py-1 pr-4 pl-9">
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
