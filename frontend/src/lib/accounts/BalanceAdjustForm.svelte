<script lang="ts">
	import { today } from '$lib/transactions/helpers';
	import type { Category, Subcategory } from '$lib/transactions/types';
	import type { Account, BalanceAdjustmentInput } from './types';

	let {
		account,
		categories,
		subcategories,
		submitting = false,
		error = '',
		onsubmit,
		oncancel
	}: {
		account: Account;
		categories: Category[];
		subcategories: Subcategory[];
		submitting?: boolean;
		error?: string;
		onsubmit: (input: BalanceAdjustmentInput) => void;
		oncancel: () => void;
	} = $props();

	let newBalance = $state<number | null>(null);
	let txDate = $state(today());
	let comment = $state('Balance adjustment');
	let categoryId = $state('');
	let subcategoryId = $state('');
	let validationError = $state('');

	// Cash accounts' changes are real money (interest paid out); a liability's or
	// an investment/pension fund's change is usually a revaluation that only
	// moves net worth. Seeded once from the account type, then user-controlled.
	function defaultAffectsCashflow(): boolean {
		return account.type === 'checking' || account.type === 'savings';
	}
	let affectsCashflow = $state(defaultAffectsCashflow());

	const toCents = (v: string | number): number => Math.round(Number(v) * 100);

	// Difference in cents (integer math avoids float drift); null until a value is typed.
	let diffCents = $derived(
		newBalance === null || Number.isNaN(Number(newBalance))
			? null
			: toCents(newBalance) - toCents(account.balance)
	);
	let kind = $derived<'income' | 'expense' | null>(
		diffCents === null || diffCents === 0 ? null : diffCents > 0 ? 'income' : 'expense'
	);
	let diffLabel = $derived(
		diffCents === null
			? ''
			: diffCents === 0
				? 'No change'
				: `${diffCents > 0 ? '+' : '−'}${(Math.abs(diffCents) / 100).toFixed(2)} → ${
						affectsCashflow ? kind : 'net worth only'
					}`
	);
	let categoryOptions = $derived(kind ? categories.filter((c) => c.kind === kind) : []);
	let subcategoryOptions = $derived(
		categoryId ? subcategories.filter((s) => s.category === Number(categoryId)) : []
	);

	// Flipping between gain and loss invalidates the chosen category.
	let lastKind: 'income' | 'expense' | null = null;
	$effect(() => {
		if (kind && lastKind && kind !== lastKind) {
			categoryId = '';
			subcategoryId = '';
		}
		if (kind) lastKind = kind;
	});

	const fieldClass =
		'w-full rounded-md border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
	const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400';

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		validationError = '';
		if (!kind || newBalance === null) {
			validationError = 'Enter a balance that differs from the current one.';
			return;
		}
		if (affectsCashflow && !subcategoryId) {
			validationError = 'Select a subcategory.';
			return;
		}
		onsubmit({
			target_balance: (toCents(newBalance) / 100).toFixed(2),
			tx_date: txDate,
			subcategory: affectsCashflow ? Number(subcategoryId) : null,
			affects_cashflow: affectsCashflow,
			comment
		});
	}
</script>

<form onsubmit={handleSubmit} class="space-y-4">
	<p class="text-sm text-slate-600 dark:text-slate-400">
		Current balance of <span class="font-medium text-slate-900 dark:text-slate-100"
			>{account.name}</span
		>: <span class="font-medium text-slate-900 dark:text-slate-100">{account.balance}</span>
	</p>

	<div class="grid grid-cols-2 gap-3">
		<div>
			<label class={labelClass} for="adj-balance">New balance</label>
			<input
				id="adj-balance"
				type="number"
				step="0.01"
				bind:value={newBalance}
				class={fieldClass}
			/>
		</div>
		<div>
			<label class={labelClass} for="adj-date">Date</label>
			<input id="adj-date" type="date" bind:value={txDate} class={fieldClass} />
		</div>
	</div>

	{#if diffLabel}
		<p
			data-testid="adj-diff"
			class="text-sm font-medium {kind === 'income'
				? 'text-emerald-600 dark:text-emerald-400'
				: kind === 'expense'
					? 'text-red-600 dark:text-red-400'
					: 'text-slate-500 dark:text-slate-400'}"
		>
			{diffLabel}
		</p>
	{/if}

	<div>
		<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
			<input
				type="checkbox"
				bind:checked={affectsCashflow}
				class="rounded border-slate-300 dark:border-slate-600"
			/>
			Affects cash flow
		</label>
		<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
			{affectsCashflow
				? 'Money actually came in or went out: counts as income/expense in cashflow, spending and budgets.'
				: 'Value change only (e.g. debt rate, pension growth): updates the balance and net worth, not cashflow.'}
		</p>
	</div>

	{#if affectsCashflow}
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label class={labelClass} for="adj-category">Category</label>
				<select
					id="adj-category"
					bind:value={categoryId}
					onchange={() => (subcategoryId = '')}
					disabled={!kind}
					class={fieldClass}
				>
					<option value="">Select category…</option>
					{#each categoryOptions as category (category.id)}
						<option value={String(category.id)}>{category.name}</option>
					{/each}
				</select>
			</div>
			<div>
				<label class={labelClass} for="adj-subcategory">Subcategory</label>
				<select id="adj-subcategory" bind:value={subcategoryId} disabled={!kind} class={fieldClass}>
					<option value="">Select subcategory…</option>
					{#each subcategoryOptions as subcategory (subcategory.id)}
						<option value={String(subcategory.id)}>{subcategory.name}</option>
					{/each}
				</select>
			</div>
		</div>
	{/if}

	<div>
		<label class={labelClass} for="adj-comment">Comment</label>
		<input id="adj-comment" type="text" bind:value={comment} class={fieldClass} />
	</div>

	{#if validationError || error}
		<p class="text-sm text-red-600 dark:text-red-400">{validationError || error}</p>
	{/if}

	<div class="flex justify-end gap-3 pt-2">
		<button
			type="button"
			onclick={oncancel}
			class="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
		>
			Cancel
		</button>
		<button
			type="submit"
			disabled={submitting || !kind}
			class="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
		>
			{submitting ? 'Saving…' : 'Save'}
		</button>
	</div>
</form>
