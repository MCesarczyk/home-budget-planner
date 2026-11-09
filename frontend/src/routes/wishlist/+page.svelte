<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth } from '$lib/auth/auth.store.svelte';
	import { ApiError } from '$lib/api/client';
	import { fetchPurposeList } from '$lib/purposes/api';
	import type { Purpose } from '$lib/purposes/types';
	import { fetchWishlistReport, setWishlistPurpose, updateWishlistItem } from '$lib/wishlist/api';
	import type { WishlistItem, WishlistReport, WishlistReportItem } from '$lib/wishlist/types';
	import WishlistSchedule from '$lib/wishlist/WishlistSchedule.svelte';
	import WishlistItems from '$lib/wishlist/WishlistItems.svelte';
	import WishlistItemModal from '$lib/wishlist/WishlistItemModal.svelte';
	import TransactionModal from '$lib/transactions/TransactionModal.svelte';
	import type { WishPaymentPreset } from '$lib/wishlist/types';

	let report = $state<WishlistReport | null>(null);
	let loading = $state(true);
	let error = $state('');
	let actionError = $state('');

	let purposes = $state<Purpose[]>([]);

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
	<div class="mx-auto max-w-2xl">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
			<h1 class="text-lg font-semibold text-slate-900 dark:text-slate-100">Wishlist</h1>
			<div class="flex items-center gap-2">
				<select
					aria-label="Funding purpose"
					value={report?.purpose?.id ?? ''}
					onchange={onPurposeChange}
					class="rounded-md border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
				>
					<option value="">— no funding purpose —</option>
					{#each purposes as purpose (purpose.id)}
						<option value={purpose.id}>{purpose.name}</option>
					{/each}
				</select>
				<button
					type="button"
					onclick={openNew}
					class="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
				>
					Add wish
				</button>
			</div>
		</div>

		{#if actionError}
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

		<div class="space-y-4">
			<WishlistSchedule {report} {loading} {error} />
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

	<TransactionModal
		open={payOpen}
		preset={payPreset}
		onclose={() => (payOpen = false)}
		onsaved={loadReport}
	/>
</main>
