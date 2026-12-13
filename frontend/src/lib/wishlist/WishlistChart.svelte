<script lang="ts">
	import { fmtMonth } from './format';
	import type { WishlistReport } from './types';

	let {
		report,
		loading,
		error
	}: {
		report: WishlistReport | null;
		loading: boolean;
		error: string;
	} = $props();

	// Fixed SVG coordinate space; the element scales to its container width.
	const W = 640;
	const H = 220;
	const PAD_L = 52;
	const PAD_R = 16;
	const PAD_T = 14;
	const PAD_B = 26;
	const plotW = W - PAD_L - PAD_R;
	const plotH = H - PAD_T - PAD_B;

	// One signed money axis: deposits rise from zero, outflows drop below it, and
	// the fund balance (closing) is a line across both. Colours were checked for
	// colour-blind separation in light and dark mode; the schedule list beside the
	// chart is its table view.
	let rows = $derived(
		(report?.months ?? []).map((m) => ({
			month: m.month,
			deposit: Number(m.deposit),
			outflow: Number(m.outflow),
			closing: Number(m.closing),
			raw: m
		}))
	);
	let maxV = $derived(Math.max(1, ...rows.flatMap((r) => [r.deposit, r.closing])));
	let minV = $derived(Math.min(0, ...rows.flatMap((r) => [-r.outflow, r.closing])));
	let ppu = $derived(plotH / (maxV - minV));
	let zeroY = $derived(PAD_T + maxV * ppu);
	let colW = $derived(rows.length ? plotW / rows.length : plotW);
	let barW = $derived(Math.max(4, Math.min(18, colW * 0.45)));

	const y = (v: number): number => zeroY - v * ppu;
	const cx = (i: number): number => PAD_L + colW * (i + 0.5);

	// A bar from the zero line to `v`, with only its far end rounded (4px).
	function bar(x: number, v: number): string {
		const h = Math.abs(v) * ppu;
		if (h < 0.5) return '';
		const r = Math.min(4, h, barW / 2);
		const w = barW;
		const x0 = x - w / 2;
		if (v > 0) {
			const top = zeroY - h;
			return `M${x0},${zeroY} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + w - r} Q${x0 + w},${top} ${x0 + w},${top + r} V${zeroY} Z`;
		}
		const bottom = zeroY + h;
		return `M${x0},${zeroY} V${bottom - r} Q${x0},${bottom} ${x0 + r},${bottom} H${x0 + w - r} Q${x0 + w},${bottom} ${x0 + w},${bottom - r} V${zeroY} Z`;
	}

	let linePath = $derived(
		rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${cx(i)},${y(r.closing)}`).join(' ')
	);

	// Compact axis numbers: 12000 -> 12k.
	function short(v: number): string {
		const a = Math.abs(v);
		if (a >= 1000) return `${(v / 1000).toFixed(a >= 10000 ? 0 : 1)}k`;
		return String(Math.round(v));
	}
	const shortMonth = (iso: string): string => {
		const [mon, year] = fmtMonth(iso).split(' ');
		return `${mon} ${year.slice(2)}`;
	};

	// Value labels get a surface-coloured halo so they stay legible over bars.
	const valueLabel =
		'fill-slate-600 stroke-white text-[10px] font-medium [paint-order:stroke] [stroke-width:3px] dark:fill-slate-300 dark:stroke-slate-900';

	let hovered = $state<number | null>(null);
	let tip = $derived(hovered === null ? null : rows[hovered]);
	let last = $derived(rows.length ? rows[rows.length - 1] : null);
	let lowest = $derived(
		rows.reduce<{ i: number; v: number } | null>(
			(lo, r, i) => (lo === null || r.closing < lo.v ? { i, v: r.closing } : lo),
			null
		)
	);
</script>

<div
	class="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div
		class="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800"
	>
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">Fund over time</h2>
		{#if rows.length}
			<div
				class="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400"
				data-testid="chart-legend"
			>
				<span class="flex items-center gap-1.5">
					<span class="inline-block h-0.5 w-3 rounded bg-indigo-600 dark:bg-indigo-500"
					></span>Balance
				</span>
				<span class="flex items-center gap-1.5">
					<span class="inline-block h-2.5 w-2.5 rounded-sm bg-teal-600"></span>Deposits
				</span>
				<span class="flex items-center gap-1.5">
					<span class="inline-block h-2.5 w-2.5 rounded-sm bg-orange-500 dark:bg-orange-600"
					></span>Outflows
				</span>
			</div>
		{/if}
	</div>

	{#if loading}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if rows.length}
		<div class="relative px-2 py-3">
			<svg
				viewBox="0 0 {W} {H}"
				class="w-full"
				role="img"
				aria-label="Wishlist fund balance, deposits and outflows over the next 12 months"
				onpointerleave={() => (hovered = null)}
			>
				<!-- Recessive axes: top value, zero line, bottom value. -->
				<line
					x1={PAD_L}
					y1={PAD_T}
					x2={W - PAD_R}
					y2={PAD_T}
					class="stroke-slate-100 dark:stroke-slate-800"
				/>
				{#if minV < 0}
					<line
						x1={PAD_L}
						y1={PAD_T + plotH}
						x2={W - PAD_R}
						y2={PAD_T + plotH}
						class="stroke-slate-100 dark:stroke-slate-800"
					/>
				{/if}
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

				{#if hovered !== null}
					<rect
						x={PAD_L + colW * hovered}
						y={PAD_T}
						width={colW}
						height={plotH}
						class="fill-slate-100 dark:fill-slate-800/60"
					/>
				{/if}

				{#each rows as r, i (r.month)}
					<path d={bar(cx(i), r.deposit)} class="fill-teal-600" data-testid="deposit-bar" />
					<path
						d={bar(cx(i), -r.outflow)}
						class="fill-orange-500 dark:fill-orange-600"
						data-testid="outflow-bar"
					/>
					<text
						x={cx(i)}
						y={H - 8}
						text-anchor="middle"
						class="text-[10px] {r.raw.is_actual
							? 'fill-slate-600 font-semibold dark:fill-slate-300'
							: 'fill-slate-400'}">{shortMonth(r.month)}</text
					>
				{/each}

				<line
					x1={PAD_L}
					y1={zeroY}
					x2={W - PAD_R}
					y2={zeroY}
					class="stroke-slate-300 dark:stroke-slate-600"
				/>
				{#if minV < 0}
					<text x={PAD_L - 6} y={zeroY + 4} text-anchor="end" class="fill-slate-400 text-[10px]"
						>0</text
					>
				{/if}

				<!-- Balance line with a surface-coloured ring so it reads over the bars. -->
				<path
					d={linePath}
					fill="none"
					stroke-width="5"
					stroke-linejoin="round"
					class="stroke-white dark:stroke-slate-900"
				/>
				<path
					d={linePath}
					fill="none"
					stroke-width="2"
					stroke-linejoin="round"
					class="stroke-indigo-600 dark:stroke-indigo-500"
					data-testid="balance-line"
				/>
				{#each rows as r, i (r.month)}
					<circle
						cx={cx(i)}
						cy={y(r.closing)}
						r={hovered === i ? 5 : 4}
						stroke-width="2"
						class="fill-indigo-600 stroke-white dark:fill-indigo-500 dark:stroke-slate-900"
					/>
				{/each}

				<!-- Selective direct labels: the lowest balance (if negative) and the end. -->
				{#if lowest && lowest.v < 0 && lowest.i !== rows.length - 1}
					<text x={cx(lowest.i) + 9} y={y(lowest.v) + 15} text-anchor="start" class={valueLabel}
						>{short(lowest.v)}</text
					>
				{/if}
				{#if last}
					<text
						x={cx(rows.length - 1)}
						y={y(last.closing) - 9}
						text-anchor="middle"
						class={valueLabel}>{short(last.closing)}</text
					>
				{/if}

				<!-- Hit targets: a full-height column per month. -->
				{#each rows as r, i (r.month)}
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

			{#if tip && hovered !== null}
				<div
					role="tooltip"
					class="pointer-events-none absolute top-2 z-10 min-w-36 rounded-md bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700"
					style="left: {(cx(hovered) / W) * 100}%; transform: translateX({hovered < rows.length / 2
						? '8px'
						: 'calc(-100% - 8px)'})"
				>
					<p class="mb-1 font-semibold text-slate-800 dark:text-slate-100">
						{fmtMonth(tip.month)}{tip.raw.is_actual ? ' · now' : ''}
					</p>
					<p class="flex justify-between gap-4 text-slate-600 dark:text-slate-300">
						<span class="flex items-center gap-1.5"
							><span class="inline-block h-2 w-2 rounded-sm bg-teal-600"></span>Deposit</span
						><span class="tabular-nums">+{tip.raw.deposit}</span>
					</p>
					<p class="flex justify-between gap-4 text-slate-600 dark:text-slate-300">
						<span class="flex items-center gap-1.5"
							><span class="inline-block h-2 w-2 rounded-sm bg-orange-500 dark:bg-orange-600"
							></span>Outflow</span
						><span class="tabular-nums">−{tip.raw.outflow}</span>
					</p>
					<p
						class="mt-1 flex justify-between gap-4 border-t border-slate-100 pt-1 font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100"
					>
						<span class="flex items-center gap-1.5"
							><span class="inline-block h-0.5 w-2 rounded bg-indigo-600 dark:bg-indigo-500"
							></span>Balance</span
						><span class="tabular-nums">{tip.raw.closing}</span>
					</p>
				</div>
			{/if}
		</div>
	{/if}
</div>
