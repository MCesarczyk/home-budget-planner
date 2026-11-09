<script lang="ts">
	import { currentMonth } from '$lib/transactions/helpers';
	import type { WishlistItem, WishlistItemInput, WishlistKind } from './types';

	let {
		initial = null,
		submitting = false,
		deleting = false,
		error = '',
		onsubmit,
		oncancel,
		ondelete
	}: {
		initial?: WishlistItem | null;
		submitting?: boolean;
		deleting?: boolean;
		error?: string;
		onsubmit: (input: WishlistItemInput) => void;
		oncancel: () => void;
		ondelete?: () => void;
	} = $props();

	function seed() {
		return {
			name: initial?.name ?? '',
			month: initial ? initial.month.slice(0, 7) : currentMonth(),
			amount: initial ? Number(initial.amount) : null,
			kind: (initial?.kind ?? 'need') as WishlistKind,
			note: initial?.note ?? '',
			bought: initial?.is_bought ?? false
		};
	}
	const seeded = seed();

	let name = $state(seeded.name);
	let month = $state(seeded.month);
	let amount = $state<number | null>(seeded.amount);
	let kind = $state<WishlistKind>(seeded.kind);
	let note = $state(seeded.note);
	let bought = $state(seeded.bought);
	let validationError = $state('');
	let confirmingDelete = $state(false);

	const fieldClass =
		'w-full rounded-md border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
	const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400';

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		validationError = '';
		if (!name.trim()) {
			validationError = 'Name is required.';
			return;
		}
		if (!/^\d{4}-\d{2}$/.test(month)) {
			validationError = 'Month is required.';
			return;
		}
		if (amount === null || !(amount > 0)) {
			validationError = 'Amount must be greater than zero.';
			return;
		}
		onsubmit({
			name: name.trim(),
			month: `${month}-01`,
			amount: String(amount),
			kind,
			note: note.trim(),
			is_bought: bought
		});
	}
</script>

<form onsubmit={handleSubmit} class="space-y-4">
	<div>
		<label class={labelClass} for="wishlist-name">Name</label>
		<input id="wishlist-name" type="text" bind:value={name} class={fieldClass} />
	</div>

	<div class="grid grid-cols-2 gap-3">
		<div>
			<label class={labelClass} for="wishlist-month">Month</label>
			<input id="wishlist-month" type="month" bind:value={month} class={fieldClass} />
		</div>
		<div>
			<label class={labelClass} for="wishlist-amount">Amount</label>
			<input
				id="wishlist-amount"
				type="number"
				step="0.01"
				min="0"
				bind:value={amount}
				class={fieldClass}
			/>
		</div>
	</div>

	<fieldset>
		<legend class={labelClass}>Kind</legend>
		<div class="flex gap-4 text-sm text-slate-700 dark:text-slate-300">
			<label class="flex items-center gap-2">
				<input type="radio" name="wishlist-kind" value="need" bind:group={kind} />
				Need
			</label>
			<label class="flex items-center gap-2">
				<input type="radio" name="wishlist-kind" value="want" bind:group={kind} />
				Want
			</label>
		</div>
	</fieldset>

	<div>
		<label class={labelClass} for="wishlist-note">Note</label>
		<input id="wishlist-note" type="text" bind:value={note} class={fieldClass} />
	</div>

	<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
		<input id="wishlist-bought" type="checkbox" bind:checked={bought} />
		Bought
	</label>

	{#if validationError || error}
		<div
			role="alert"
			class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900"
		>
			{validationError || error}
		</div>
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
