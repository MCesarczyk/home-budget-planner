<script lang="ts">
	import { evaluateAmount } from '$lib/transactions/helpers';
	import { fmtMonth, isNegative } from './format';
	import type { WishlistMonth, WishlistReport } from './types';

	let {
		report,
		loading,
		error,
		ondeposit
	}: {
		report: WishlistReport | null;
		loading: boolean;
		error: string;
		// Save (amount) or clear (null) the manual deposit for a month ("YYYY-MM").
		// Without it, deposits are read-only.
		ondeposit?: (month: string, amount: string | null) => Promise<void>;
	} = $props();

	// The month whose deposit is being edited inline, and its draft value.
	let editing = $state<string | null>(null);
	let draft = $state('');
	let invalid = $state(false);
	let saving = $state(false);

	const tagClass = 'rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase';
	const SOURCE_TAG: Record<string, { label: string; cls: string } | undefined> = {
		budget: {
			label: 'budget',
			cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
		},
		manual: {
			label: 'manual',
			cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
		},
		none: {
			label: 'not planned',
			cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
		}
	};

	const isEditable = (row: WishlistMonth): boolean =>
		!!ondeposit && (row.deposit_source === 'manual' || row.deposit_source === 'none');

	function startEdit(row: WishlistMonth) {
		editing = row.month;
		draft = row.deposit_source === 'manual' ? String(Number(row.deposit)) : '';
		invalid = false;
	}

	function cancel() {
		editing = null;
		invalid = false;
	}

	async function commit(row: WishlistMonth) {
		if (editing !== row.month || saving || !ondeposit) return;
		const month = row.month.slice(0, 7);
		let amount: string | null;
		if (!draft.trim()) {
			// Empty clears a manual amount; on an unplanned month there is nothing to do.
			if (row.deposit_source !== 'manual') return cancel();
			amount = null;
		} else {
			const value = evaluateAmount(draft);
			if (value === null || value < 0) {
				invalid = true;
				return;
			}
			amount = value.toFixed(2);
		}
		saving = true;
		try {
			await ondeposit(month, amount);
		} finally {
			saving = false;
			cancel();
		}
	}

	function onKeydown(e: KeyboardEvent, row: WishlistMonth) {
		if (e.key === 'Enter') {
			e.preventDefault();
			commit(row);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			cancel();
		}
	}

	function focusOnMount(node: HTMLInputElement) {
		node.focus();
		node.select();
	}
</script>

<div
	class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div class="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Fund schedule</h2>
		<p class="text-xs text-slate-500 dark:text-slate-400">
			Next 12 months. This month uses real balances. Later months use the wishlist deposit from the
			budget plan in effect, or an amount you enter.
		</p>
	</div>

	{#if loading}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if report}
		<ul class="divide-y divide-slate-100 dark:divide-slate-800">
			{#each report.months as row (row.month)}
				{@const tag = SOURCE_TAG[row.deposit_source]}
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
						{#if editing === row.month}
							<input
								type="text"
								inputmode="decimal"
								autocomplete="off"
								aria-label="Deposit for {fmtMonth(row.month)}"
								aria-invalid={invalid}
								placeholder="0.00"
								bind:value={draft}
								oninput={() => (invalid = false)}
								onkeydown={(e) => onKeydown(e, row)}
								onblur={() => commit(row)}
								disabled={saving}
								use:focusOnMount
								class="w-24 rounded border-slate-300 bg-white px-1.5 py-0.5 text-right text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 {invalid
									? 'ring-2 ring-red-500'
									: ''}"
							/>
						{:else if isEditable(row)}
							<button
								type="button"
								onclick={() => startEdit(row)}
								aria-label="Edit deposit for {fmtMonth(row.month)}"
								title="Deposit — click to enter an amount"
								class="rounded text-emerald-600 underline decoration-dotted underline-offset-2 hover:text-emerald-700 dark:text-emerald-400"
								>+{row.deposit}</button
							>
						{:else}
							<span
								class="text-emerald-600 dark:text-emerald-400"
								title={row.deposit_plan_month
									? `Deposit from the budget plan for ${fmtMonth(row.deposit_plan_month)}`
									: 'Deposit'}>+{row.deposit}</span
							>
						{/if}
						{#if tag}
							<span class="{tagClass} {tag.cls}">{tag.label}</span>
						{/if}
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
