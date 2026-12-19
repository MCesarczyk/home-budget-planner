<script lang="ts">
	import type { PurposesHistoryReport } from './types';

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
	const OTHER_ID = -1;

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
		const list = report?.purposes ?? [];
		const named = list.slice(0, list.length > PALETTE.length ? PALETTE.length - 1 : list.length);
		const rest = list.slice(named.length);
		const out = named.map((p, i) => ({
			id: p.id,
			name: p.name,
			values: p.balances.map(Number),
			raw: p.balances,
			light: PALETTE[i][0],
			dark: PALETTE[i][1]
		}));
		if (rest.length) {
			const values = months.map((_, m) => rest.reduce((s, p) => s + Number(p.balances[m]), 0));
			out.push({
				id: OTHER_ID,
				name: `Other (${rest.length})`,
				values,
				raw: values.map((v) => v.toFixed(2)),
				light: PALETTE[PALETTE.length - 1][0],
				dark: PALETTE[PALETTE.length - 1][1]
			});
		}
		return out;
	});

	let hidden = $state<Record<number, boolean>>({});
	let visible = $derived(series.filter((s) => !hidden[s.id]));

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

	let hovered = $state<number | null>(null);
	let tipRows = $derived(
		hovered === null
			? []
			: visible
					.map((s) => ({ s, v: s.values[hovered!], raw: s.raw[hovered!] }))
					.sort((a, b) => b.v - a.v)
	);
</script>

<div
	class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div class="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Purposes over time</h2>
	</div>

	{#if loading}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if months.length === 0 || series.length === 0}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
			No purpose history yet.
		</p>
	{:else}
		<div class="relative px-2 py-3">
			<div
				class="mb-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-2 text-xs"
				data-testid="chart-legend"
			>
				{#each series as s (s.id)}
					<button
						type="button"
						aria-pressed={!hidden[s.id]}
						onclick={() => (hidden[s.id] = !hidden[s.id])}
						title={hidden[s.id] ? `Show ${s.name}` : `Hide ${s.name}`}
						class="flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 {hidden[
							s.id
						]
							? 'text-slate-400 line-through dark:text-slate-500'
							: 'text-slate-600 dark:text-slate-300'}"
					>
						<span
							class="inline-block h-0.5 w-3 rounded bg-(--c) dark:bg-(--cd) {hidden[s.id]
								? 'opacity-40'
								: ''}"
							style="--c: {s.light}; --cd: {s.dark}"
						></span>{s.name}
					</button>
				{/each}
			</div>

			<svg
				viewBox="0 0 {W} {H}"
				class="w-full"
				role="img"
				aria-label="Month-end balance of each purpose over time"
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

				{#each visible as s (s.id)}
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
						class="stroke-(--c) dark:stroke-(--cd)"
						style="--c: {s.light}; --cd: {s.dark}"
						data-testid="purpose-line"
					/>
				{/each}

				{#if hovered !== null}
					{#each visible as s (s.id)}
						<circle
							cx={cx(hovered)}
							cy={y(s.values[hovered])}
							r="4"
							stroke-width="2"
							class="fill-(--c) stroke-white dark:fill-(--cd) dark:stroke-slate-900"
							style="--c: {s.light}; --cd: {s.dark}"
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
					{#each tipRows as row (row.s.id)}
						<p class="flex justify-between gap-4 text-slate-600 dark:text-slate-300">
							<span class="flex items-center gap-1.5"
								><span
									class="inline-block h-2 w-2 rounded-sm bg-(--c) dark:bg-(--cd)"
									style="--c: {row.s.light}; --cd: {row.s.dark}"
								></span>{row.s.name}</span
							><span class="tabular-nums">{row.raw}</span>
						</p>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
