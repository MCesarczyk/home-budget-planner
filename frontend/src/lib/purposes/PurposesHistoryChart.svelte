<script lang="ts">
	import type { PurposesHistoryReport } from './types';
	import Modal from '$lib/components/Modal.svelte';
	import GearIcon from '$lib/components/GearIcon.svelte';

	let {
		report,
		loading,
		error
	}: {
		report: PurposesHistoryReport | null;
		loading: boolean;
		error: string;
	} = $props();

	const PALETTE = [
		['#257de0', '#338ced'],
		['#f47230', '#e76624'],
		['#00b894', '#00a888'],
		['#f2a600', '#d28e05'],
		['#ee7fac', '#e24d8b'],
		['#008a17', '#0aac23'],
		['#6a4ce2', '#9887ef'],
		['#ec4647', '#eb6263']
	] as const;

	type Kind = 'purpose' | 'liability';

	function dashFor(kind: Kind, slot: number): string {
		const second = slot >= PALETTE.length;
		if (kind === 'purpose') return second ? '1 4' : '';
		return second ? '8 3 1 3' : '6 4';
	}

	const MONTH_NAMES = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec'
	];
	function fmtMonth(m: string): string {
		const [year, month] = m.split('-');
		return `${MONTH_NAMES[Number(month) - 1]} ${year.slice(2)}`;
	}

	function short(v: number): string {
		const a = Math.abs(v);
		if (a >= 1000) return `${(v / 1000).toFixed(a >= 10000 ? 0 : 1)}k`;
		return String(Math.round(v));
	}

	const W = 640;
	const H = 200;
	const PAD_L = 44;
	const PAD_R = 12;
	const PAD_T = 12;
	const PAD_B = 28;
	const plotW = W - PAD_L - PAD_R;
	const plotH = H - PAD_T - PAD_B;

	let months = $derived(report?.months ?? []);

	let series = $derived.by(() => {
		const build = (kind: Kind, list: { id: number; name: string; balances: string[] }[]) =>
			list.map((item, slot) => ({
				key: `${kind}:${item.id}`,
				kind,
				name: item.name,
				values: item.balances.map(Number),
				raw: item.balances,
				light: PALETTE[slot % PALETTE.length][0],
				dark: PALETTE[slot % PALETTE.length][1],
				dash: dashFor(kind, slot)
			}));
		return [
			...build('purpose', report?.purposes ?? []),
			...build('liability', report?.liabilities ?? [])
		];
	});
	type Series = (typeof series)[number];

	let groups = $derived(
		(
			[
				['purpose', 'Purposes'],
				['liability', 'Liabilities']
			] as const
		)
			.map(([kind, label]) => ({ kind, label, items: series.filter((s) => s.kind === kind) }))
			.filter((g) => g.items.length > 0)
	);

	let settingsOpen = $state(false);
	let hidden = $state<Record<string, boolean>>({});
	let visible = $derived(series.filter((s) => !hidden[s.key]));
	let allShown = $derived(visible.length === series.length);
	let allHidden = $derived(visible.length === 0);

	function setAll(hide: boolean) {
		hidden = Object.fromEntries(series.map((s) => [s.key, hide]));
	}

	let all = $derived(visible.flatMap((s) => s.values));
	let maxV = $derived(Math.max(1, ...all));
	let minV = $derived(Math.min(0, ...all));
	let ppu = $derived(plotH / (maxV - minV));
	let zeroY = $derived(PAD_T + maxV * ppu);
	let colW = $derived(months.length ? plotW / months.length : plotW);
	let labelStep = $derived(Math.ceil(months.length / 12));

	const y = (v: number): number => zeroY - v * ppu;
	const cx = (i: number): number => PAD_L + colW * (i + 0.5);

	function linePath(values: number[]): string {
		return values.map((v, i) => `${i === 0 ? 'M' : 'L'}${cx(i)},${y(v)}`).join(' ');
	}

	const colorVars = (s: Series): string => `--c: ${s.light}; --cd: ${s.dark}`;

	let hovered = $state<number | null>(null);
	let tipRows = $derived(
		hovered === null
			? []
			: visible
					.map((s) => ({ s, v: s.values[hovered!], raw: s.raw[hovered!] }))
					.sort((a, b) => b.v - a.v)
	);
</script>

{#snippet swatch(s: Series)}
	<svg width="14" height="6" class="shrink-0" aria-hidden="true">
		<line
			x1="1"
			y1="3"
			x2="13"
			y2="3"
			stroke-width="2"
			stroke-linecap="round"
			stroke-dasharray={s.dash
				? s.dash.replace(/\d+/g, (n) => String(Math.ceil(+n / 2)))
				: undefined}
			class="stroke-(--c) dark:stroke-(--cd)"
			style={colorVars(s)}
		/>
	</svg>
{/snippet}

<div
	class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div
		class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800"
	>
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
			Purposes &amp; liabilities over time
		</h2>
		{#if series.length > 0 && months.length}
			<button
				type="button"
				aria-label="Chart visibility"
				title="Choose what the chart shows"
				onclick={() => (settingsOpen = true)}
				class="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 focus:ring-2 focus:ring-slate-400 focus:outline-none dark:text-slate-300 dark:hover:bg-slate-800"
			>
				<GearIcon />
			</button>
		{/if}
	</div>

	{#if loading}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if months.length === 0 || series.length === 0}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No history yet.</p>
	{:else}
		<div class="relative px-2 py-3">
			{#if visible.length}
				<div
					class="mb-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 px-2 text-xs text-slate-600 dark:text-slate-300"
					data-testid="chart-legend"
				>
					{#each visible as s (s.key)}
						<span class="flex items-center gap-1.5">{@render swatch(s)}{s.name}</span>
					{/each}
				</div>
			{/if}

			{#if allHidden}
				<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
					Everything is hidden — choose what to show in the chart settings.
				</p>
			{:else}
				<svg
					viewBox="0 0 {W} {H}"
					class="w-full"
					role="img"
					aria-label="Month-end balance of each purpose and liability over time"
					onpointerleave={() => (hovered = null)}
				>
					<line
						x1={PAD_L}
						y1={PAD_T}
						x2={W - PAD_R}
						y2={PAD_T}
						class="stroke-slate-100 dark:stroke-slate-800"
					/>
					<text x={PAD_L - 6} y={PAD_T + 4} text-anchor="end" class="fill-slate-400 text-[10px]"
						>{short(maxV)}</text
					>
					{#if minV < 0}
						<line
							x1={PAD_L}
							y1={PAD_T + plotH}
							x2={W - PAD_R}
							y2={PAD_T + plotH}
							class="stroke-slate-100 dark:stroke-slate-800"
						/>
						<text
							x={PAD_L - 6}
							y={PAD_T + plotH + 4}
							text-anchor="end"
							class="fill-slate-400 text-[10px]">{short(minV)}</text
						>
					{/if}
					<line
						x1={PAD_L}
						y1={zeroY}
						x2={W - PAD_R}
						y2={zeroY}
						class="stroke-slate-300 dark:stroke-slate-600"
					/>
					<text x={PAD_L - 6} y={zeroY + 4} text-anchor="end" class="fill-slate-400 text-[10px]"
						>0</text
					>

					{#each months as m, i (m)}
						{#if i % labelStep === 0}
							<text x={cx(i)} y={H - 10} text-anchor="middle" class="fill-slate-400 text-[10px]"
								>{fmtMonth(m)}</text
							>
						{/if}
					{/each}

					{#if hovered !== null}
						<line
							x1={cx(hovered)}
							y1={PAD_T}
							x2={cx(hovered)}
							y2={PAD_T + plotH}
							class="stroke-slate-300 dark:stroke-slate-600"
							stroke-dasharray="3 3"
						/>
					{/if}

					{#each visible as s (s.key)}
						{@const d = linePath(s.values)}
						<path
							{d}
							fill="none"
							stroke-width="5"
							stroke-linejoin="round"
							class="stroke-white dark:stroke-slate-900"
						/>
						<path
							{d}
							fill="none"
							stroke-width="2"
							stroke-linejoin="round"
							stroke-linecap="round"
							stroke-dasharray={s.dash || undefined}
							class="stroke-(--c) dark:stroke-(--cd)"
							style={colorVars(s)}
							data-testid="series-line"
							data-kind={s.kind}
						/>
					{/each}

					{#if hovered !== null}
						{#each visible as s (s.key)}
							<circle
								cx={cx(hovered)}
								cy={y(s.values[hovered])}
								r="4"
								stroke-width="2"
								class="fill-(--c) stroke-white dark:fill-(--cd) dark:stroke-slate-900"
								style={colorVars(s)}
							/>
						{/each}
					{/if}

					{#each months as m, i (m)}
						<rect
							x={PAD_L + colW * i}
							y={PAD_T}
							width={colW}
							height={plotH}
							fill="transparent"
							role="presentation"
							data-testid="chart-hit"
							onpointerenter={() => (hovered = i)}
						/>
					{/each}
				</svg>

				{#if hovered !== null && tipRows.length}
					<div
						role="tooltip"
						class="pointer-events-none absolute top-8 z-10 min-w-40 rounded-md bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700"
						style="left: {(cx(hovered) / W) * 100}%; transform: translateX({hovered <
						months.length / 2
							? '8px'
							: 'calc(-100% - 8px)'})"
					>
						<p class="mb-1 font-semibold text-slate-800 dark:text-slate-100">
							{fmtMonth(months[hovered])}
						</p>
						{#each tipRows as row (row.s.key)}
							<p class="flex justify-between gap-4 text-slate-600 dark:text-slate-300">
								<span class="flex items-center gap-1.5">{@render swatch(row.s)}{row.s.name}</span
								><span class="tabular-nums">{row.raw}</span>
							</p>
						{/each}
					</div>
				{/if}
			{/if}
		</div>
	{/if}
</div>

<Modal open={settingsOpen} title="Chart visibility" onclose={() => (settingsOpen = false)}>
	<div class="space-y-4">
		<div class="flex gap-2">
			<button
				type="button"
				disabled={allShown}
				onclick={() => setAll(false)}
				class="rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
			>
				Show all
			</button>
			<button
				type="button"
				disabled={allHidden}
				onclick={() => setAll(true)}
				class="rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
			>
				Hide all
			</button>
		</div>
		{#each groups as group (group.kind)}
			<fieldset>
				<legend class="mb-1 text-sm font-medium text-slate-700 dark:text-slate-300">
					{group.label}
				</legend>
				<div class="space-y-1">
					{#each group.items as s (s.key)}
						<label
							class="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
						>
							<input
								type="checkbox"
								checked={!hidden[s.key]}
								onchange={() => (hidden[s.key] = !hidden[s.key])}
								class="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-800"
							/>
							{@render swatch(s)}
							<span>{s.name}</span>
						</label>
					{/each}
				</div>
			</fieldset>
		{/each}
	</div>
</Modal>
