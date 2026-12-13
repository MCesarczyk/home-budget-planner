<script lang="ts">
	import { ApiError } from '$lib/api/client';
	import Modal from '$lib/components/Modal.svelte';
	import WishlistItemForm from './WishlistItemForm.svelte';
	import { createWishlistItem, deleteWishlistItem, updateWishlistItem } from './api';
	import type { WishlistItem, WishlistItemInput } from './types';

	let {
		open,
		item = null,
		onclose,
		onsaved
	}: {
		open: boolean;
		item?: WishlistItem | null;
		onclose: () => void;
		onsaved: () => void;
	} = $props();

	let submitting = $state(false);
	let deleting = $state(false);
	let error = $state('');

	$effect(() => {
		if (open) error = '';
	});

	async function handleSubmit(input: WishlistItemInput) {
		submitting = true;
		error = '';
		try {
			if (item) await updateWishlistItem(item.id, input);
			else await createWishlistItem(input);
			onsaved();
			onclose();
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'Failed to save item.';
		} finally {
			submitting = false;
		}
	}

	async function handleDelete() {
		if (!item) return;
		deleting = true;
		error = '';
		try {
			await deleteWishlistItem(item.id);
			onsaved();
			onclose();
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'Failed to delete item.';
		} finally {
			deleting = false;
		}
	}
</script>

<Modal {open} title={item ? 'Edit wish' : 'New wish'} {onclose}>
	{#key item?.id ?? 'new'}
		<WishlistItemForm
			initial={item}
			{submitting}
			{deleting}
			{error}
			onsubmit={handleSubmit}
			oncancel={onclose}
			ondelete={item ? handleDelete : undefined}
		/>
	{/key}
</Modal>
