<script lang="ts">
	import { ApiError } from '$lib/api/client';
	import Modal from '$lib/components/Modal.svelte';
	import { fetchCategories, fetchSubcategories } from '$lib/transactions/api';
	import type { Category, Subcategory } from '$lib/transactions/types';
	import BalanceAdjustForm from './BalanceAdjustForm.svelte';
	import { adjustBalance } from './api';
	import type { Account, BalanceAdjustmentInput } from './types';

	let {
		open,
		account,
		onclose,
		onsaved
	}: {
		open: boolean;
		account: Account | null;
		onclose: () => void;
		onsaved: () => void;
	} = $props();

	let categories = $state<Category[]>([]);
	let subcategories = $state<Subcategory[]>([]);
	let loaded = $state(false);
	let submitting = $state(false);
	let error = $state('');

	$effect(() => {
		if (open) error = '';
	});

	$effect(() => {
		if (open && !loaded) loadOptions();
	});

	async function loadOptions() {
		try {
			const [c, s] = await Promise.all([fetchCategories(), fetchSubcategories()]);
			categories = c;
			subcategories = s;
			loaded = true;
		} catch {
			error = 'Failed to load categories.';
		}
	}

	async function handleSubmit(input: BalanceAdjustmentInput) {
		if (!account) return;
		submitting = true;
		error = '';
		try {
			await adjustBalance(account.id, input);
			onsaved();
			onclose();
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'Failed to update balance.';
		} finally {
			submitting = false;
		}
	}
</script>

<Modal {open} title="Update balance" {onclose}>
	{#if account}
		{#key account.id}
			<BalanceAdjustForm
				{account}
				{categories}
				{subcategories}
				{submitting}
				{error}
				onsubmit={handleSubmit}
				oncancel={onclose}
			/>
		{/key}
	{/if}
</Modal>
