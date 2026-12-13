<script lang="ts">
	import type { TransactionCreateInput } from './api';
	import { evaluateAmount, isAmountFormula, today } from './helpers';
	import type { Account, Category, Subcategory, Transaction, TransactionType } from './types';
	import type { WishOption, WishPaymentPreset } from '$lib/wishlist/types';

	let {
		accounts,
		categories,
		subcategories,
		initial = null,
		wishes = [],
		fundingAccountIds = [],
		preset = null,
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
		// Wishes that can be paid, and the accounts allowed to pay them (the
		// wishlist's funding purpose). Empty -> no wish picker.
		wishes?: WishOption[];
		fundingAccountIds?: number[];
		// Prefill when paying a wish from the wishlist page.
		preset?: WishPaymentPreset | null;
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
		if (preset) {
			return {
				type: 'expense' as TransactionType,
				amount: preset.amount != null ? String(preset.amount) : '',
				txDate: today(),
				comment: '',
				accountId: preset.accountId ? String(preset.accountId) : '',
				sourceId: '',
				destinationId: '',
				categoryId: '',
				subcategoryId: '',
				netWorthOnly: false,
				wishId: String(preset.wishlistItem)
			};
		}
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
			netWorthOnly: initial?.affects_cashflow === false,
			wishId: initial?.wishlist_item ? String(initial.wishlist_item.id) : ''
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
	let wishId = $state(seeded.wishId);
	// The done checkbox follows a suggestion until the user touches it.
	let wishDoneTouched = $state(false);
	let wishDoneChoice = $state(false);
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

	// Money for a wish must leave one of the funding accounts — and not land in
	// another one (an internal move isn't spending). Mirrors the server rule.
	let payingAccountId = $derived(
		type === 'transfer' ? sourceId : type === 'expense' ? accountId : ''
	);
	let canPayWish = $derived(
		fundingAccountIds.includes(Number(payingAccountId)) &&
			!(type === 'transfer' && fundingAccountIds.includes(Number(destinationId)))
	);
	let wishOptions = $derived.by((): WishOption[] => {
		const open = wishes.filter((w) => !w.is_bought || String(w.id) === wishId);
		const linked = initial?.wishlist_item;
		if (linked && !open.some((w) => w.id === linked.id)) {
			open.push({ id: linked.id, name: linked.name, remaining: null, is_bought: false });
		}
		return open;
	});
	let effectiveWishId = $derived(canPayWish ? wishId : '');
	let selectedWish = $derived(wishOptions.find((w) => String(w.id) === effectiveWishId));
	// Suggest "done" when this payment covers what is left of the estimate. When
	// editing a linked payment, its own amount is already counted in `remaining`.
	let suggestedDone = $derived.by(() => {
		if (!selectedWish) return false;
		if (selectedWish.is_bought) return true;
		if (selectedWish.remaining === null) return false;
		let left = Number(selectedWish.remaining);
		if (initial?.wishlist_item?.id === selectedWish.id) left += Number(initial.amount);
		return (amountValue ?? 0) >= left;
	});
	let wishDone = $derived(wishDoneTouched ? wishDoneChoice : suggestedDone);

	function onWishChange() {
		wishDoneTouched = false;
	}

	function onWishDoneChange(e: Event) {
		wishDoneTouched = true;
		wishDoneChoice = (e.currentTarget as HTMLInputElement).checked;
	}

	// Wish fields for the payload: link + decision, or an explicit unlink when an
	// edited payment loses its wish; omitted otherwise.
	function wishFields() {
		if (effectiveWishId) return { wishlist_item: Number(effectiveWishId), wish_done: wishDone };
		if (initial?.wishlist_item) return { wishlist_item: null };
		return {};
	}

	function fmtLeft(w: WishOption): string {
		return w.remaining === null ? w.name : `${w.name} — ${w.remaining} left`;
	}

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

		const base = { tx_date: txDate, amount: String(amountValue), comment, ...wishFields() };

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

	{#if canPayWish && wishOptions.length > 0}
		<div
			class="rounded-md bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-slate-800/50 dark:ring-slate-700"
		>
			<label class={labelClass} for="tx-wish">Wish</label>
			<select id="tx-wish" bind:value={wishId} onchange={onWishChange} class={fieldClass}>
				<option value="">— not a wish payment —</option>
				{#each wishOptions as wish (wish.id)}
					<option value={String(wish.id)}>{fmtLeft(wish)}</option>
				{/each}
			</select>
			{#if effectiveWishId}
				<label class="mt-2 flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
					<input
						id="tx-wish-done"
						type="checkbox"
						checked={wishDone}
						onchange={onWishDoneChange}
						class="mt-0.5"
					/>
					<span>
						Wish is done
						<span class="block text-xs text-slate-500 dark:text-slate-400">
							Leave unticked for a partial payment. The final price may differ from the estimate.
						</span>
					</span>
				</label>
			{/if}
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
