<script lang="ts">
	import { fmtMonth } from './format';
	import WishPayments from './WishPayments.svelte';
	import type { WishlistReport, WishlistReportItem } from './types';

	let {
		report,
		loading,
		error,
		onedit,
		ontogglebought,
		onpay
	}: {
		report: WishlistReport | null;
		loading: boolean;
		error: string;
		onedit: (item: WishlistReportItem) => void;
		ontogglebought: (item: WishlistReportItem) => void;
		onpay?: (item: WishlistReportItem) => void;
	} = $props();

	let expanded = $state<Record<number, boolean>>({});

	// "+X over" once payments exceed the estimate, else nothing.
	function overBy(item: WishlistReportItem): string | null {
		const diff = Number(item.paid) - Number(item.amount);
		return diff > 0 ? diff.toFixed(2) : null;
	}

	// Overdue items are grouped under the current month, where the report
	// charges them.
	let groups = $derived.by(() => {
		if (!report) return [];
		const current = report.months[0]?.month;
		const byMonth: Record<string, WishlistReportItem[]> = {};
		for (const item of report.items) {
			const key = item.is_overdue && current ? current : item.month;
			(byMonth[key] ??= []).push(item);
		}
		return Object.keys(byMonth)
			.sort()
			.map((month) => ({ month, items: byMonth[month] }));
	});
</script>

<div
	class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div class="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Wishes</h2>
		{#if report}
			<dl class="mt-2 grid grid-cols-3 gap-2 text-xs">
				{#each [['Need', 'need'], ['Want', 'want'], ['Total', 'total']] as const as [label, key] (key)}
					<div>
						<dt class="text-slate-500 dark:text-slate-400">{label}</dt>
						<dd class="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
							{report.totals[key]}
						</dd>
						<dd class="text-slate-500 tabular-nums dark:text-slate-400">
							{report.monthly_average[key]} / mo
						</dd>
					</div>
				{/each}
			</dl>
		{/if}
	</div>

	{#if loading}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if groups.length === 0}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
			No wishes in the next 12 months.
		</p>
	{:else}
		{#each groups as group (group.month)}
			<h3
				class="bg-slate-50 px-4 py-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:bg-slate-800/50 dark:text-slate-400"
			>
				{fmtMonth(group.month)}
			</h3>
			<ul class="divide-y divide-slate-100 dark:divide-slate-800">
				{#each group.items as item (item.id)}
					{@const over = overBy(item)}
					<li>
						<div class="flex items-center gap-3 px-4 py-2 text-sm">
							<input
								type="checkbox"
								checked={item.is_bought}
								onchange={() => ontogglebought(item)}
								aria-label="Bought: {item.name}"
							/>
							<button
								type="button"
								onclick={() => onedit(item)}
								class="flex min-w-0 flex-1 flex-col items-start text-left sm:flex-row sm:items-baseline sm:gap-2"
							>
								<span
									class="truncate font-medium {item.is_bought
										? 'text-slate-400 line-through dark:text-slate-500'
										: 'text-slate-800 dark:text-slate-200'}">{item.name}</span
								>
								<span class="flex items-center gap-1.5">
									<span
										class="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase {item.kind ===
										'need'
											? 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'
											: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300'}"
										>{item.kind}</span
									>
									{#if item.is_overdue}
										<span
											class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 uppercase dark:bg-amber-900/40 dark:text-amber-300"
											>overdue · {fmtMonth(item.month)}</span
										>
									{/if}
									{#if item.note}
										<span class="truncate text-xs text-slate-400 dark:text-slate-500"
											>{item.note}</span
										>
									{/if}
								</span>
							</button>
							<span class="flex flex-col items-end text-right tabular-nums">
								{#if item.payment_count > 0}
									<button
										type="button"
										onclick={() => (expanded[item.id] = !expanded[item.id])}
										aria-expanded={!!expanded[item.id]}
										class="text-slate-700 hover:underline dark:text-slate-300"
										title="Show payments">{item.paid} / {item.amount}</button
									>
									{#if over}
										<span class="text-[11px] text-amber-700 dark:text-amber-400">+{over} over</span>
									{:else if !item.is_bought && Number(item.remaining) > 0}
										<span class="text-[11px] text-slate-500 dark:text-slate-400"
											>{item.remaining} left</span
										>
									{/if}
								{:else}
									<span class="text-slate-700 dark:text-slate-300">{item.amount}</span>
								{/if}
							</span>
							{#if onpay && !item.is_bought}
								<button
									type="button"
									onclick={() => onpay(item)}
									aria-label="Pay: {item.name}"
									class="rounded-md px-2 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-300 hover:bg-slate-100 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800"
								>
									Pay
								</button>
							{/if}
						</div>
						{#if expanded[item.id]}
							<WishPayments wishId={item.id} />
						{/if}
					</li>
				{/each}
			</ul>
		{/each}
	{/if}
</div>
