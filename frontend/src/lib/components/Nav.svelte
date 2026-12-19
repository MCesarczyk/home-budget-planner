<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';

	const links = [
		{ href: '/', label: 'Settings', icon: true },
		{ href: '/transactions', label: 'Transactions', icon: false },
		{ href: '/spending', label: 'Spending', icon: false },
		{ href: '/budget', label: 'Budget', icon: false },
		{ href: '/wishlist', label: 'Wishlist', icon: false },
		{ href: '/finances', label: 'Finances', icon: false }
	] as const;

	let open = $state(false);

	const current = $derived(links.find((l) => page.url.pathname === resolve(l.href)));

	$effect(() => {
		void page.url.pathname;
		open = false;
	});

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') open = false;
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet gearIcon()}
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
{/snippet}

<nav class="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
	<div class="mx-auto hidden max-w-4xl gap-1 px-4 sm:flex">
		{#each links as link (link.href)}
			{@const href = resolve(link.href)}
			{@const active = page.url.pathname === href}
			<a
				{href}
				aria-label={link.icon ? link.label : undefined}
				aria-current={active ? 'page' : undefined}
				class="flex items-center border-b-2 px-3 py-3 text-sm font-medium transition-colors {active
					? 'border-slate-900 text-slate-900 dark:border-slate-100 dark:text-slate-100'
					: 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}"
			>
				{#if link.icon}
					{@render gearIcon()}
				{:else}
					{link.label}
				{/if}
			</a>
		{/each}
	</div>

	<div class="sm:hidden">
		<div class="flex items-center gap-2 px-2 py-1">
			<button
				type="button"
				aria-label={open ? 'Close menu' : 'Open menu'}
				aria-expanded={open}
				aria-controls="mobile-nav-menu"
				onclick={() => (open = !open)}
				class="rounded-md p-2 text-slate-600 transition-colors hover:bg-slate-200/70 focus:ring-2 focus:ring-slate-400 focus:outline-none dark:text-slate-300 dark:hover:bg-slate-800"
			>
				<svg
					class="h-5 w-5"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					aria-hidden="true"
				>
					{#if open}
						<path d="M6 6l12 12M18 6L6 18" />
					{:else}
						<path d="M4 6h16M4 12h16M4 18h16" />
					{/if}
				</svg>
			</button>
			{#if current}
				<span
					data-testid="current-page"
					class="text-sm font-medium text-slate-900 dark:text-slate-100">{current.label}</span
				>
			{/if}
		</div>

		{#if open}
			<ul id="mobile-nav-menu" class="border-t border-slate-200 py-1 dark:border-slate-800">
				{#each links as link (link.href)}
					{@const href = resolve(link.href)}
					{@const active = page.url.pathname === href}
					<li>
						<a
							{href}
							aria-current={active ? 'page' : undefined}
							onclick={() => (open = false)}
							class="flex items-center gap-2 border-l-2 px-4 py-2.5 text-sm font-medium transition-colors {active
								? 'border-slate-900 bg-slate-100 text-slate-900 dark:border-slate-100 dark:bg-slate-800 dark:text-slate-100'
								: 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'}"
						>
							{#if link.icon}{@render gearIcon()}{/if}
							{link.label}
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</nav>
