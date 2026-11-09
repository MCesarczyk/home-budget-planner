<script lang="ts">
	import { ApiError } from '$lib/api/client';
	import Modal from '$lib/components/Modal.svelte';
	import TransactionForm from './TransactionForm.svelte';
	import {
		createTransaction,
		deleteTransaction,
		fetchAccounts,
		fetchCategories,
		fetchSubcategories,
		updateTransaction,
		type TransactionCreateInput
	} from './api';
	import type { Account, Category, Subcategory, Transaction } from './types';
	import { fetchWishlistReport } from '$lib/wishlist/api';
	import type { WishOption, WishPaymentPreset } from '$lib/wishlist/types';

	let {
		open,
		transaction = null,
		preset = null,
		onclose,
		onsaved
	}: {
		open: boolean;
		transaction?: Transaction | null;
		preset?: WishPaymentPreset | null;
		onclose: () => void;
		onsaved: () => void;
	} = $props();

	let accounts = $state<Account[]>([]);
	let categories = $state<Category[]>([]);
	let subcategories = $state<Subcategory[]>([]);
	let wishes = $state<WishOption[]>([]);
	let fundingAccountIds = $state<number[]>([]);
	let loaded = $state(false);
	let submitting = $state(false);
	let deleting = $state(false);
	let error = $state('');

	$effect(() => {
		if (open) error = '';
	});

	$effect(() => {
		if (open && !loaded) loadOptions();
	});

	// Wishes are refreshed on every open (remaining amounts change with each
	// payment). Optional: without them the form just has no wish picker.
	$effect(() => {
		if (open) loadWishes();
	});

	async function loadWishes() {
		try {
			const report = await fetchWishlistReport();
			fundingAccountIds = report.purpose?.account_ids ?? [];
			wishes = report.items.map((i) => ({
				id: i.id,
				name: i.name,
				remaining: i.remaining,
				is_bought: i.is_bought
			}));
		} catch {
			fundingAccountIds = [];
			wishes = [];
		}
	}

	async function loadOptions() {
		try {
			const [a, c, s] = await Promise.all([
				fetchAccounts(),
				fetchCategories(),
				fetchSubcategories()
			]);
			accounts = a;
			categories = c;
			subcategories = s;
			loaded = true;
		} catch {
			error = 'Failed to load form options.';
		}
	}

	async function handleSubmit(input: TransactionCreateInput) {
		submitting = true;
		error = '';
		try {
			if (transaction) await updateTransaction(transaction.id, input);
			else await createTransaction(input);
			onsaved();
			onclose();
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'Failed to save transaction.';
		} finally {
			submitting = false;
		}
	}

	async function handleDelete() {
		if (!transaction) return;
		deleting = true;
		error = '';
		try {
			await deleteTransaction(transaction.id);
			onsaved();
			onclose();
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'Failed to delete transaction.';
		} finally {
			deleting = false;
		}
	}
</script>

<Modal {open} title={transaction ? 'Edit transaction' : 'New transaction'} {onclose}>
	{#key `${transaction?.id ?? 'new'}-${preset?.wishlistItem ?? ''}`}
		<TransactionForm
			{accounts}
			{categories}
			{subcategories}
			{wishes}
			{fundingAccountIds}
			{preset}
			initial={transaction}
			{submitting}
			{deleting}
			{error}
			onsubmit={handleSubmit}
			oncancel={onclose}
			ondelete={transaction ? handleDelete : undefined}
		/>
	{/key}
</Modal>
