<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth } from '$lib/auth/auth.store.svelte';
	import { ApiError } from '$lib/api/client';
	import { fetchPurposeList } from '$lib/purposes/api';
	import type { Purpose } from '$lib/purposes/types';
	import {
		clearWishlistDeposit,
		fetchWishlistReport,
		fetchWishlistSettings,
		setWishlistDeposit,
		setWishlistDepositSubcategory,
		setWishlistPurpose,
		updateWishlistItem
	} from '$lib/wishlist/api';
	import type {
		WishlistItem,
		WishlistReport,
		WishlistReportItem,
		WishlistSettings
	} from '$lib/wishlist/types';
	import { fetchCategories, fetchSubcategories } from '$lib/transactions/api';
	import type { Category, Subcategory } from '$lib/transactions/types';
	import WishlistSchedule from '$lib/wishlist/WishlistSchedule.svelte';
	import WishlistChart from '$lib/wishlist/WishlistChart.svelte';
	import WishlistItems from '$lib/wishlist/WishlistItems.svelte';
	import WishlistItemModal from '$lib/wishlist/WishlistItemModal.svelte';
	import TransactionModal from '$lib/transactions/TransactionModal.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import type { WishPaymentPreset } from '$lib/wishlist/types';

	let report = $state<WishlistReport | null>(null);
	let loading = $state(true);
	let error = $state('');
	let actionError = $state('');

	let purposes = $state<Purpose[]>([]);
	let settings = $state<WishlistSettings | null>(null);
	let categories = $state<Category[]>([]);
	let subcategories = $state<Subcategory[]>([]);
	// Expense subcategories grouped by category, for the deposit budget line picker.
	let depositLineGroups = $derived(
		categories
			.filter((c) => c.kind === 'expense')
			.map((c) => ({ category: c, subs: subcategories.filter((s) => s.category === c.id) }))
			.filter((g) => g.subs.length > 0)
	);

	let settingsOpen = $state(false);

	let modalOpen = $state(false);
	let editingItem = $state<WishlistItem | null>(null);

	let payOpen = $state(false);
	let payPreset = $state<WishPaymentPreset | null>(null);
	let canPay = $derived((report?.purpose?.account_ids.length ?? 0) > 0);

	let reqId = 0;

	$effect(() => {
		if (!auth.loading && !auth.isAuthenticated) goto(resolve('/login'));
	});

	$effect(() => {
		if (!auth.isAuthenticated) return;
		// untrack: loadReport reads `report`, which must not become a dependency
		// of this effect (it would re-run on every load).
		untrack(() => {
			loadReport();
			fetchPurposeList()
				.then((list) => (purposes = list))
				.catch(() => (purposes = []));
			fetchWishlistSettings()
				.then((s) => (settings = s))
				.catch(() => (settings = null));
			Promise.all([fetchCategories(), fetchSubcategories()])
				.then(([c, s]) => {
					categories = c;
					subcategories = s;
				})
				.catch(() => {});
		});
	});

	async function loadReport() {
		const rid = ++reqId;
		// Only show the spinner on first load; refreshes keep the current view.
		if (!report) loading = true;
		error = '';
		try {
			const data = await fetchWishlistReport();
			if (rid === reqId) report = data;
		} catch (e) {
			if (rid === reqId) error = e instanceof ApiError ? e.message : 'Failed to load the wishlist.';
		} finally {
			if (rid === reqId) loading = false;
		}
	}

	async function onPurposeChange(e: Event) {
		const raw = (e.currentTarget as HTMLSelectElement).value;
		actionError = '';
		try {
			await setWishlistPurpose(raw ? Number(raw) : null);
			await loadReport();
		} catch (err) {
			actionError = err instanceof ApiError ? err.message : 'Failed to change the purpose.';
		}
	}

	async function onDepositLineChange(e: Event) {
		const raw = (e.currentTarget as HTMLSelectElement).value;
		actionError = '';
		try {
			settings = await setWishlistDepositSubcategory(raw ? Number(raw) : null);
			await loadReport();
		} catch (err) {
			actionError = err instanceof ApiError ? err.message : 'Failed to change the budget line.';
		}
	}

	async function saveDeposit(month: string, amount: string | null) {
		actionError = '';
		try {
			if (amount === null) await clearWishlistDeposit(month);
			else await setWishlistDeposit(month, amount);
			await loadReport();
		} catch (err) {
			actionError = err instanceof ApiError ? err.message : 'Failed to save the deposit.';
		}
	}

	async function toggleBought(item: WishlistReportItem) {
		actionError = '';
		try {
			await updateWishlistItem(item.id, { is_bought: !item.is_bought });
			await loadReport();
		} catch (err) {
			actionError = err instanceof ApiError ? err.message : 'Failed to update the item.';
		}
	}

	function openNew() {
		editingItem = null;
		modalOpen = true;
	}

	// Pay a wish: an expense from the first funding account, prefilled with what
	// is left of the estimate. The form lets the user adjust it and decide "done".
	function openPay(item: WishlistReportItem) {
		const remaining = Number(item.remaining);
		payPreset = {
			wishlistItem: item.id,
			accountId: report?.purpose?.account_ids[0] ?? null,
			amount: remaining > 0 ? remaining : null
		};
		payOpen = true;
	}

	function openEdit(item: WishlistReportItem) {
		editingItem = item;
		modalOpen = true;
	}
</script>

<svelte:head><title>Wishlist</title></svelte:head>

<main class="min-h-[calc(100vh-3.5rem)] bg-slate-50 p-4 dark:bg-slate-950">
	<div class="mx-auto max-w-2xl lg:max-w-6xl">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
			<h1 class="text-lg font-semibold text-slate-900 dark:text-slate-100">Wishlist</h1>
			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					aria-label="Wishlist settings"
					title="Wishlist settings"
					onclick={() => (settingsOpen = true)}
					class="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 focus:ring-2 focus:ring-slate-400 focus:outline-none dark:text-slate-300 dark:hover:bg-slate-800"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<circle cx="12" cy="12" r="3" />
						<path
							d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
						/>
					</svg>
				</button>
				<button
					type="button"
					onclick={openNew}
					class="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
				>
					Add wish
				</button>
			</div>
		</div>

		{#if actionError && !settingsOpen}
			<div
				role="alert"
				class="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900"
			>
				{actionError}
			</div>
		{/if}

		{#if report}
			<p class="mb-4 text-sm text-slate-600 dark:text-slate-400">
				{#if report.purpose}
					Funded by <span class="font-medium text-slate-900 dark:text-slate-100"
						>{report.purpose.name}</span
					>
					· balance
					<span class="font-medium text-slate-900 tabular-nums dark:text-slate-100"
						>{report.purpose.current_amount}</span
					>
				{:else}
					Choose a purpose whose accounts fund the wishlist.
				{/if}
			</p>
		{/if}

		<div class="grid gap-4 lg:grid-cols-2 lg:items-start">
			<div class="space-y-4">
				<WishlistSchedule {report} {loading} {error} ondeposit={saveDeposit} />
				<WishlistChart {report} {loading} {error} />
			</div>
			<WishlistItems
				{report}
				{loading}
				{error}
				onedit={openEdit}
				ontogglebought={toggleBought}
				onpay={canPay ? openPay : undefined}
			/>
		</div>
	</div>

	<WishlistItemModal
		open={modalOpen}
		item={editingItem}
		onclose={() => (modalOpen = false)}
		onsaved={loadReport}
	/>

	<Modal open={settingsOpen} title="Wishlist settings" onclose={() => (settingsOpen = false)}>
		<div class="space-y-4">
			<label class="block">
				<span class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
					>Funding purpose</span
				>
				<select
					value={report?.purpose?.id ?? ''}
					onchange={onPurposeChange}
					class="w-full rounded-md border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
				>
					<option value="">— no funding purpose —</option>
					{#each purposes as purpose (purpose.id)}
						<option value={purpose.id}>{purpose.name}</option>
					{/each}
				</select>
				<span class="mt-1 block text-xs text-slate-500 dark:text-slate-400"
					>The purpose whose accounts fund the wishlist.</span
				>
			</label>
			<label class="block">
				<span class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
					>Deposit budget line</span
				>
				<select
					value={settings?.deposit_subcategory?.id ?? ''}
					onchange={onDepositLineChange}
					class="w-full rounded-md border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
				>
					<option value="">— no budget line —</option>
					{#each depositLineGroups as group (group.category.id)}
						<optgroup label={group.category.name}>
							{#each group.subs as sub (sub.id)}
								<option value={sub.id}>{sub.name}</option>
							{/each}
						</optgroup>
					{/each}
				</select>
				<span class="mt-1 block text-xs text-slate-500 dark:text-slate-400"
					>The budget line whose planned amount is each month's deposit.</span
				>
			</label>
			{#if actionError}
				<p role="alert" class="text-sm text-red-700 dark:text-red-300">{actionError}</p>
			{/if}
		</div>
	</Modal>

	<TransactionModal
		open={payOpen}
		preset={payPreset}
		onclose={() => (payOpen = false)}
		onsaved={loadReport}
	/>
</main>
