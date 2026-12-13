<script lang="ts">
	import { fetchTransactions } from '$lib/transactions/api';
	import type { Transaction } from '$lib/transactions/types';

	let { wishId }: { wishId: number } = $props();

	let payments = $state<Transaction[]>([]);
	let loading = $state(true);
	let error = $state('');

	$effect(() => {
		load(wishId);
	});

	async function load(id: number) {
		loading = true;
		error = '';
		try {
			payments = (await fetchTransactions({ wishlist_item: id })).results;
		} catch {
			error = 'Failed to load payments.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="pr-4 pb-2 pl-11 text-xs text-slate-500 dark:text-slate-400">
	{#if loading}
		<p>Loading payments…</p>
	{:else if error}
		<p class="text-red-600 dark:text-red-400">{error}</p>
	{:else if payments.length === 0}
		<p>No payments yet.</p>
	{:else}
		<ul class="space-y-0.5">
			{#each payments as tx (tx.id)}
				<li class="flex justify-between gap-3">
					<span>{tx.tx_date} · {tx.source_account?.name ?? '—'}</span>
					<span class="text-slate-700 tabular-nums dark:text-slate-300">{tx.amount}</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
