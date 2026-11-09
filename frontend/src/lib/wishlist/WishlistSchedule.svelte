<script lang="ts">
	import { fmtMonth, isNegative } from './format';
	import type { WishlistReport } from './types';

	let {
		report,
		loading,
		error
	}: {
		report: WishlistReport | null;
		loading: boolean;
		error: string;
	} = $props();
</script>

<div
	class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div class="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Fund schedule</h2>
		<p class="text-xs text-slate-500 dark:text-slate-400">
			Next 12 months. This month uses real balances; later months assume the monthly average is
			deposited.
		</p>
	</div>

	{#if loading}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if report}
		<ul class="divide-y divide-slate-100 dark:divide-slate-800">
			{#each report.months as row (row.month)}
				<li
					class="flex flex-col gap-1 px-4 py-2 text-sm sm:flex-row sm:items-baseline sm:justify-between"
					data-testid="schedule-row"
				>
					<span class="font-medium text-slate-800 dark:text-slate-200">
						{fmtMonth(row.month)}
						{#if row.is_actual}
							<span
								class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:bg-slate-800 dark:text-slate-400"
								>now</span
							>
						{/if}
					</span>
					<span
						class="flex flex-wrap items-baseline gap-x-3 self-end text-xs text-slate-500 tabular-nums sm:self-auto dark:text-slate-400"
					>
						<span title="Opening balance">{row.opening}</span>
						<span class="text-emerald-600 dark:text-emerald-400" title="Deposit"
							>+{row.deposit}</span
						>
						<span class="text-slate-600 dark:text-slate-300" title="Outflow">−{row.outflow}</span>
						<span
							title="Closing balance"
							class="text-sm font-semibold {isNegative(row.closing)
								? 'text-red-600 dark:text-red-400'
								: 'text-slate-900 dark:text-slate-100'}">= {row.closing}</span
						>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
