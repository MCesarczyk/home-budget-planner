<script lang="ts">
	import type { TransactionCreateInput } from './api';
	import { evaluateAmount, isAmountFormula, today } from './helpers';
	import type { Account, Category, Subcategory, Transaction, TransactionType } from './types';

	let {
		accounts,
		categories,
		subcategories,
		initial = null,
		submitting = false,
		deleting = false,
		error = '',
		onsubmit,
		oncancel,
		ondelete
	}: {
		accounts: Account[];
		categories: Category[];
		subcategories: Subcategory[];
		initial?: Transaction | null;
		submitting?: boolean;
		deleting?: boolean;
		error?: string;
		onsubmit: (input: TransactionCreateInput) => void;
		oncancel: () => void;
		ondelete?: () => void;
	} = $props();

	// Seed field state once from the record being edited (null for a new one).
	function seed() {
		const accountId =
			initial?.type === 'expense'
				? (initial.source_account?.id ?? '')
				: initial?.type === 'income'
					? (initial.destination_account?.id ?? '')
					: '';
		return {
			type: initial?.type ?? 'expense',
			amount: initial ? String(Number(initial.amount)) : '',
			txDate: initial?.tx_date ?? today(),
			comment: initial?.comment ?? '',
			accountId: String(accountId),
			sourceId: initial?.source_account ? String(initial.source_account.id) : '',
			destinationId: initial?.destination_account ? String(initial.destination_account.id) : '',
			categoryId: initial?.subcategory ? String(initial.subcategory.category.id) : '',
			subcategoryId: initial?.subcategory ? String(initial.subcategory.id) : '',
			netWorthOnly: initial?.affects_cashflow === false
		};
	}
	const seeded = seed();

	let type = $state<TransactionType>(seeded.type);
	let amount = $state(seeded.amount);
	// The amount field accepts a formula ("12.50+7.30"); preview its result while typing.
	let amountIsFormula = $derived(isAmountFormula(amount));
	let amountValue = $derived(evaluateAmount(amount));
	let txDate = $state(seeded.txDate);
	let comment = $state(seeded.comment);
	let accountId = $state(seeded.accountId);
	let sourceId = $state(seeded.sourceId);
	let destinationId = $state(seeded.destinationId);
	let categoryId = $state(seeded.categoryId);
	let subcategoryId = $state(seeded.subcategoryId);
	let validationError = $state('');
	let confirmingDelete = $state(false);
	// A net-worth-only revaluation (from "Update balance") needs no category.
	const netWorthOnly = seeded.netWorthOnly;

	let isTransfer = $derived(type === 'transfer');
	let expectedKind = $derived(type === 'income' ? 'income' : 'expense');
	let activeAccounts = $derived(accounts.filter((a) => a.is_active));
	let categoryOptions = $derived(categories.filter((c) => c.kind === expectedKind));
	let subcategoryOptions = $derived(
		categoryId ? subcategories.filter((s) => s.category === Number(categoryId)) : []
	);

	function setType(next: TransactionType) {
		// Carry the chosen account across types: an expense's account is a
		// transfer's source, an income's account is a transfer's destination.
		if (next === 'transfer' && type !== 'transfer') {
			if (accountId) {
				if (type === 'expense') sourceId = accountId;
				else destinationId = accountId;
			}
		} else if (type === 'transfer' && next !== 'transfer') {
			const carried = next === 'expense' ? sourceId : destinationId;
			if (carried) accountId = carried;
		}
		type = next;
		// Keep the chosen category/subcategory when it is still valid for the new
		// type (expense ↔ transfer share expense categories); clear it otherwise.
		const nextKind = next === 'income' ? 'income' : 'expense';
		const selected = categories.find((c) => String(c.id) === categoryId);
		if (selected && selected.kind !== nextKind) {
			categoryId = '';
			subcategoryId = '';
		}
		validationError = '';
	}

	/** Replace a typed formula with its result (on blur or Enter). */
	function applyAmountFormula() {
		if (amountIsFormula && amountValue !== null) amount = String(amountValue);
	}

	function onAmountKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && amountIsFormula) {
			e.preventDefault();
			applyAmountFormula();
		}
	}

	function onCategoryChange() {
		subcategoryId = '';
	}

	const fieldClass =
		'w-full rounded-md border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
	const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400';

	const typeClass = (active: boolean): string =>
		active
			? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
			: 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300';

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		validationError = '';

		if (amountValue === null && amount.trim()) {
			validationError = 'Amount is not a valid number or formula.';
			return;
		}
		if (!(amountValue !== null && amountValue > 0)) {
			validationError = 'Amount must be greater than 0.';
			return;
		}
		applyAmountFormula();

		const base = { tx_date: txDate, amount: String(amountValue), comment };

		if (type === 'transfer') {
			if (!sourceId || !destinationId) {
				validationError = 'Select both accounts.';
				return;
			}
			if (sourceId === destinationId) {
				validationError = 'The two accounts must differ.';
				return;
			}
			if (categoryId && !subcategoryId) {
				validationError = 'Select a subcategory, or clear the category.';
				return;
			}
			onsubmit({
				...base,
				source_account: Number(sourceId),
				destination_account: Number(destinationId),
				subcategory: subcategoryId ? Number(subcategoryId) : null
			});
			return;
		}

		if (!accountId) {
			validationError = 'Select an account.';
			return;
		}
		if (!subcategoryId && !netWorthOnly) {
			validationError = 'Select a subcategory.';
			return;
		}
		onsubmit({
			...base,
			subcategory: subcategoryId ? Number(subcategoryId) : null,
			source_account: type === 'expense' ? Number(accountId) : null,
			destination_account: type === 'income' ? Number(accountId) : null
		});
	}
</script>

<form onsubmit={handleSubmit} class="space-y-4">
	<div class="inline-flex overflow-hidden rounded-md ring-1 ring-slate-300 dark:ring-slate-700">
		<button
			type="button"
			onclick={() => setType('expense')}
			class="px-3 py-1.5 text-sm font-medium {typeClass(type === 'expense')}">Expense</button
		>
		<button
			type="button"
			onclick={() => setType('income')}
			class="px-3 py-1.5 text-sm font-medium {typeClass(type === 'income')}">Income</button
		>
		<button
			type="button"
			onclick={() => setType('transfer')}
			class="px-3 py-1.5 text-sm font-medium {typeClass(type === 'transfer')}">Transfer</button
		>
	</div>

	<div class="grid grid-cols-2 gap-3">
		<div>
			<label class={labelClass} for="tx-amount">Amount</label>
			<input
				id="tx-amount"
				type="text"
				inputmode="decimal"
				autocomplete="off"
				placeholder="e.g. 12.50+7.30"
				bind:value={amount}
				onblur={applyAmountFormula}
				onkeydown={onAmountKeydown}
				aria-describedby={amountIsFormula ? 'tx-amount-preview' : undefined}
				class={fieldClass}
			/>
			{#if amountIsFormula}
				<p
					id="tx-amount-preview"
					class="mt-1 text-xs {amountValue === null
						? 'text-red-600 dark:text-red-400'
						: 'text-slate-500 dark:text-slate-400'}"
				>
					{amountValue === null ? 'Invalid formula' : `= ${amountValue.toFixed(2)}`}
				</p>
			{/if}
		</div>
		<div>
			<label class={labelClass} for="tx-date">Date</label>
			<input id="tx-date" type="date" bind:value={txDate} class={fieldClass} />
		</div>
	</div>

	{#if type === 'transfer'}
		<div>
			<label class={labelClass} for="tx-source">From account</label>
			<select id="tx-source" bind:value={sourceId} class={fieldClass}>
				<option value="">Select account…</option>
				{#each activeAccounts as account (account.id)}
					<option value={String(account.id)}>{account.name}</option>
				{/each}
			</select>
		</div>
		<div>
			<label class={labelClass} for="tx-destination">To account</label>
			<select id="tx-destination" bind:value={destinationId} class={fieldClass}>
				<option value="">Select account…</option>
				{#each activeAccounts as account (account.id)}
					<option value={String(account.id)}>{account.name}</option>
				{/each}
			</select>
		</div>
	{:else}
		<div>
			<label class={labelClass} for="tx-account">Account</label>
			<select id="tx-account" bind:value={accountId} class={fieldClass}>
				<option value="">Select account…</option>
				{#each activeAccounts as account (account.id)}
					<option value={String(account.id)}>{account.name}</option>
				{/each}
			</select>
		</div>
	{/if}

	<div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label class={labelClass} for="tx-category">Category</label>
				<select
					id="tx-category"
					bind:value={categoryId}
					onchange={onCategoryChange}
					class={fieldClass}
				>
					<option value="">{isTransfer ? 'Uncategorised' : 'Select category…'}</option>
					{#each categoryOptions as category (category.id)}
						<option value={String(category.id)}>{category.name}</option>
					{/each}
				</select>
			</div>
			<div>
				<label class={labelClass} for="tx-subcategory">Subcategory</label>
				<select id="tx-subcategory" bind:value={subcategoryId} class={fieldClass}>
					<option value="">{isTransfer ? 'Uncategorised' : 'Select subcategory…'}</option>
					{#each subcategoryOptions as subcategory (subcategory.id)}
						<option value={String(subcategory.id)}>{subcategory.name}</option>
					{/each}
				</select>
			</div>
		</div>
		{#if isTransfer}
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">*optional</p>
		{:else if netWorthOnly}
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
				Net worth only — a value change that doesn't count in cashflow; category optional.
			</p>
		{/if}
	</div>

	<div>
		<label class={labelClass} for="tx-comment">Comment</label>
		<input id="tx-comment" type="text" bind:value={comment} class={fieldClass} />
	</div>

	{#if validationError || error}
		<p class="text-sm text-red-600 dark:text-red-400">{validationError || error}</p>
	{/if}

	<div class="flex items-center justify-between gap-3 pt-2">
		<div>
			{#if ondelete}
				{#if confirmingDelete}
					<div class="flex items-center gap-2 text-sm">
						<span class="text-slate-600 dark:text-slate-400">Delete?</span>
						<button
							type="button"
							onclick={ondelete}
							disabled={deleting}
							class="rounded-md px-2 py-1 font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-900/30"
						>
							{deleting ? 'Deleting…' : 'Confirm'}
						</button>
						<button
							type="button"
							onclick={() => (confirmingDelete = false)}
							class="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
						>
							Keep
						</button>
					</div>
				{:else}
					<button
						type="button"
						onclick={() => (confirmingDelete = true)}
						class="rounded-md px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30"
					>
						Delete
					</button>
				{/if}
			{/if}
		</div>

		<div class="flex gap-3">
			<button
				type="button"
				onclick={oncancel}
				class="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
			>
				Cancel
			</button>
			<button
				type="submit"
				disabled={submitting}
				class="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
			>
				{submitting ? 'Saving…' : 'Save'}
			</button>
		</div>
	</div>
</form>
