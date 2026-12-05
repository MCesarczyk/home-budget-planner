<script lang="ts">
	import type { SpendingDailyReport, SpendingMonthlyReport, SpendingPeriodCategory } from './types';

	let {
		report,
		loading,
		error,
		label,
		highlight = null,
		excluded = new Set<number>(),
		oncategoryclick
	}: {
		/** A monthly report draws a bar per month; a daily one a bar per day. */
		report: SpendingMonthlyReport | SpendingDailyReport | null;
		loading: boolean;
		error: string;
		label: string;
		/** Period key to emphasise — "YYYY-MM" (monthly) or "YYYY-MM-DD" (daily). */
		highlight?: string | null;
		/** Subcategory ids left out: their amounts drop out of the bars. */
		excluded?: ReadonlySet<number>;
		/**
		 * When given, bar segments and legend entries are clickable and report the
		 * category ids they stand for (all folded ids for "Other").
		 */
		oncategoryclick?: (categoryIds: number[]) => void;
	} = $props();

	// Eight categorical slots in fixed order (validated for colour-vision
	// deficiency on both surfaces). Slots go to categories by their total over the
	// range, largest first; past eight, the 8th slot becomes a neutral "Other".
	const MAX_NAMED = 7;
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
	const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

	let daily = $derived(report !== null && 'days' in report);

	// Normalised periods: { key, total, categories } whichever report we got.
	let periods = $derived(
		!report
			? []
			: 'days' in report
				? report.days.map((d) => ({ key: d.date, total: d.total, categories: d.categories }))
				: report.months.map((m) => ({ key: m.month, total: m.total, categories: m.categories }))
	);

	/** Axis label: "Nov 26" for a month, the day number for a day. */
	function fmtAxis(key: string): string {
		const [year, month, day] = key.split('-');
		return day ? String(Number(day)) : `${MONTH_NAMES[Number(month) - 1]} ${year.slice(2)}`;
	}

	/** Full label (tooltip, table): "Nov 26" for a month, "Mon 3 Nov" for a day. */
	function fmtFull(key: string): string {
		const [year, month, day] = key.split('-').map(Number);
		if (!day) return fmtAxis(key);
		const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
		return `${weekday} ${day} ${MONTH_NAMES[month - 1]}`;
	}

	function isWeekend(key: string): boolean {
		const [year, month, day] = key.split('-').map(Number);
		if (!day) return false;
		const wd = new Date(year, month - 1, day).getDay();
		return wd === 0 || wd === 6;
	}

	const fmt = new Intl.NumberFormat(undefined, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	});
	function fmtTick(v: number): string {
		return v >= 10_000 ? `${Math.round(v / 1000)}K` : v.toLocaleString();
	}

	interface Series {
		id: number;
		name: string;
		color: string;
		total: number;
		/** Category ids this series stands for: its own, or every folded one for "Other". */
		memberIds: number[];
	}

	let series = $derived.by<Series[]>(() => {
		const cats = report?.categories ?? [];
		// With ≤ 8 categories every one gets its own slot; past that the tail folds.
		const named = cats.length <= MAX_NAMED + 1 ? cats : cats.slice(0, MAX_NAMED);
		const out: Series[] = named.map((c, i) => ({
			id: c.id,
			name: c.name,
			color: `var(--s${i + 1})`,
			total: Number(c.total),
			memberIds: [c.id]
		}));
		const rest = cats.slice(named.length);
		if (rest.length) {
			out.push({
				id: OTHER_ID,
				name: `Other (${rest.length})`,
				color: 'var(--s-other)',
				total: rest.reduce((s, c) => s + Number(c.total), 0),
				memberIds: rest.map((c) => c.id)
			});
		}
		return out;
	});

	let seriesIndex = $derived(new Map(series.map((s, i) => [s.id, i])));

	/** A category's amount in a period, without its excluded subcategories. */
	function includedTotal(c: SpendingPeriodCategory): number {
		if (!excluded.size) return Number(c.total);
		return c.subcategories.reduce((s, sc) => (excluded.has(sc.id) ? s : s + Number(sc.total)), 0);
	}

	interface PeriodRow {
		/** "YYYY-MM" or "YYYY-MM-DD" */
		key: string;
		total: number;
		/** Value per series, in series order (0 when absent). */
		values: number[];
	}

	const pad = (n: number) => String(n).padStart(2, '0');

	function nextKey(key: string): string {
		const [y, m, d] = key.split('-').map(Number);
		if (!d) return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
		const next = new Date(y, m - 1, d + 1);
		return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
	}

	// The API only returns periods that have spending; fill the gaps (between the
	// requested bounds, or the first/last period when unbounded) with empty ones
	// so the time axis stays continuous.
	let rows = $derived.by<PeriodRow[]>(() => {
		if (!periods.length) return [];
		const byKey = new Map(periods.map((p) => [p.key, p]));
		const len = daily ? 10 : 7;
		const start = report?.date_from?.slice(0, len) ?? periods[0].key;
		const end = report?.date_to?.slice(0, len) ?? periods[periods.length - 1].key;
		const out: PeriodRow[] = [];
		for (let key = start; key <= end; key = nextKey(key)) {
			const values = series.map(() => 0);
			const p = byKey.get(key);
			for (const c of p?.categories ?? []) {
				const idx = seriesIndex.get(c.id) ?? seriesIndex.get(OTHER_ID);
				if (idx !== undefined) values[idx] += includedTotal(c);
			}
			out.push({ key, total: values.reduce((s, v) => s + v, 0), values });
		}
		return out;
	});

	// Series keep their slot (and colour) whatever is excluded; ones left with
	// nothing in the range just drop out of the legend and the table.
	let visible = $derived(series.map((_, k) => rows.some((r) => r.values[k] > 0)));
	let anyVisible = $derived(visible.some(Boolean));

	// Fixed SVG coordinate space; the element scales to its container width.
	const W = 640;
	const H = 220;
	const PAD_L = 44;
	const PAD_R = 12;
	const PAD_T = 12;
	const PAD_B = 28;
	const GAP = 2;
	const plotW = W - PAD_L - PAD_R;
	const plotH = H - PAD_T - PAD_B;

	function niceStep(max: number): number {
		const raw = max / 4;
		const mag = 10 ** Math.floor(Math.log10(raw));
		const n = raw / mag;
		return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
	}

	let step = $derived(niceStep(Math.max(1, ...rows.map((r) => r.total))));
	let maxV = $derived(step * Math.ceil(Math.max(1, ...rows.map((r) => r.total)) / step));
	let ticks = $derived(Array.from({ length: Math.round(maxV / step) + 1 }, (_, i) => i * step));
	let ppu = $derived(plotH / maxV);
	let slotW = $derived(plotW / Math.max(1, rows.length));
	let barW = $derived(Math.min(24, slotW * 0.6));
	let labelStep = $derived(Math.ceil(rows.length / (daily ? 16 : 12)));
	const baseY = PAD_T + plotH;

	interface Segment {
		y: number;
		h: number;
		color: string;
		top: boolean;
		/** Index into `series`. */
		series: number;
	}

	// Stack bottom-up in series order (largest category at the baseline), with a
	// 2px surface gap between touching segments.
	function segments(row: PeriodRow): Segment[] {
		const out: Segment[] = [];
		let y = baseY;
		row.values.forEach((v, i) => {
			if (v <= 0) return;
			const full = v * ppu;
			const h = Math.max(0.5, full - (out.length ? GAP : 0));
			y -= full;
			out.push({ y, h, color: series[i].color, top: false, series: i });
		});
		if (out.length) out[out.length - 1].top = true;
		return out;
	}

	// Rect with 4px rounded top corners only (square at the baseline side).
	function topRounded(x: number, y: number, w: number, h: number): string {
		const r = Math.min(4, w / 2, h);
		return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
	}

	let hovered = $state<number | null>(null);
	let showTable = $state(false);
	let svgEl = $state<SVGSVGElement | null>(null);

	// The hit rect sits above the bar, so resolve which segment was clicked from
	// the pointer's height in SVG coordinates.
	function onPeriodClick(e: MouseEvent, row: PeriodRow) {
		if (!oncategoryclick || !svgEl) return;
		const ctm = svgEl.getScreenCTM();
		if (!ctm) return;
		const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
		// Each segment owns its 2px gap below it, so a click there still counts.
		const seg = segments(row).find((s) => pt.y >= s.y && pt.y <= s.y + s.h + GAP);
		if (seg) oncategoryclick(series[seg.series].memberIds);
	}
</script>

<div
	class="trend overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
>
	<div
		class="flex items-baseline justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800"
	>
		<h2 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
			Spending by {daily ? 'day' : 'month'}
		</h2>
		<span class="text-xs text-slate-500 dark:text-slate-400">{label}</span>
	</div>

	{#if loading}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if periods.length === 0}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
			No spending in this period.
		</p>
	{:else if !anyVisible}
		<p class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
			Nothing selected — tick a category in the list.
		</p>
	{:else}
		<div class="px-2 py-3">
			<ul
				class="mb-2 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-slate-600 dark:text-slate-300"
				aria-label="Categories"
			>
				{#each series.filter((_, k) => visible[k]) as s (s.id)}
					<li>
						{#if oncategoryclick}
							<button
								type="button"
								onclick={() => oncategoryclick(s.memberIds)}
								aria-label="Show {s.name} in the list"
								class="flex items-center gap-1.5 rounded hover:text-slate-900 dark:hover:text-slate-100"
							>
								<span class="inline-block h-2.5 w-2.5 rounded-sm" style:background-color={s.color}
								></span>{s.name}
							</button>
						{:else}
							<span class="flex items-center gap-1.5">
								<span class="inline-block h-2.5 w-2.5 rounded-sm" style:background-color={s.color}
								></span>{s.name}
							</span>
						{/if}
					</li>
				{/each}
			</ul>

			<div class="relative">
				<svg
					bind:this={svgEl}
					viewBox="0 0 {W} {H}"
					class="w-full"
					role="img"
					aria-label="{daily ? 'Daily' : 'Monthly'} spending stacked by category"
				>
					{#each ticks as t (t)}
						{@const y = baseY - t * ppu}
						<line
							x1={PAD_L}
							y1={y}
							x2={W - PAD_R}
							y2={y}
							class={t === 0
								? 'stroke-slate-300 dark:stroke-slate-700'
								: 'stroke-slate-100 dark:stroke-slate-800'}
							stroke-width="1"
						/>
						<text x={PAD_L - 6} y={y + 4} text-anchor="end" class="fill-slate-400 text-[10px]"
							>{fmtTick(t)}</text
						>
					{/each}

					{#each rows as row, i (row.key)}
						{@const cx = PAD_L + slotW * (i + 0.5)}
						{@const x = cx - barW / 2}
						{#if hovered === i || row.key === highlight}
							<rect
								x={PAD_L + slotW * i}
								y={PAD_T}
								width={slotW}
								height={plotH}
								class="fill-slate-100 dark:fill-slate-800/60"
								data-testid={row.key === highlight ? 'highlight' : undefined}
							/>
						{:else if isWeekend(row.key)}
							<!-- Faint weekend band so the week rhythm reads at a glance. -->
							<rect
								x={PAD_L + slotW * i}
								y={PAD_T}
								width={slotW}
								height={plotH}
								class="fill-slate-50 dark:fill-slate-800/25"
							/>
						{/if}
						{#each segments(row) as seg, j (j)}
							{#if seg.top}
								<path d={topRounded(x, seg.y, barW, seg.h)} style:fill={seg.color} />
							{:else}
								<rect {x} y={seg.y} width={barW} height={seg.h} style:fill={seg.color} />
							{/if}
						{/each}
						{#if i % labelStep === 0 || row.key === highlight}
							<text
								x={cx}
								y={H - 10}
								text-anchor="middle"
								class={row.key === highlight
									? 'fill-slate-700 text-[10px] font-semibold dark:fill-slate-200'
									: 'fill-slate-400 text-[10px]'}
							>
								{fmtAxis(row.key)}
							</text>
						{/if}
						<!-- Full-height hit target, wider than the bar itself. Clicks map to a
						     segment; the legend buttons are the keyboard path. -->
						<rect
							x={PAD_L + slotW * i}
							y={PAD_T}
							width={slotW}
							height={plotH}
							fill="transparent"
							role="presentation"
							data-testid="period-hit"
							class={oncategoryclick ? 'cursor-pointer' : undefined}
							onmouseenter={() => (hovered = i)}
							onmouseleave={() => (hovered = null)}
							onclick={(e) => onPeriodClick(e, row)}
						/>
					{/each}
				</svg>

				{#if hovered !== null}
					{@const row = rows[hovered]}
					{@const leftPct = ((PAD_L + slotW * (hovered + 0.5)) / W) * 100}
					<div
						class="pointer-events-none absolute top-2 z-10 w-48 rounded-lg bg-white p-2.5 text-xs shadow-lg ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700"
						style:left="{leftPct}%"
						style:transform="translateX({leftPct > 60 ? 'calc(-100% - 12px)' : '12px'})"
						role="tooltip"
					>
						<div
							class="mb-1.5 flex justify-between font-semibold text-slate-900 dark:text-slate-100"
						>
							<span>{fmtFull(row.key)}</span>
							<span>{fmt.format(row.total)}</span>
						</div>
						<ul class="space-y-0.5">
							{#each series as s, k (s.id)}
								{#if row.values[k] > 0}
									<li class="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
										<span
											class="inline-block h-2 w-2 shrink-0 rounded-sm"
											style:background-color={s.color}
										></span>
										<span class="flex-1 truncate">{s.name}</span>
										<span class="tabular-nums">{fmt.format(row.values[k])}</span>
									</li>
								{/if}
							{/each}
						</ul>
					</div>
				{/if}
			</div>

			<div class="px-2 pt-1">
				<button
					type="button"
					onclick={() => (showTable = !showTable)}
					aria-expanded={showTable}
					class="text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
				>
					{showTable ? 'Hide table' : 'Show as table'}
				</button>
			</div>

			{#if showTable}
				<div class="mt-2 overflow-x-auto px-2">
					<table class="w-full text-xs">
						<thead>
							<tr class="text-left text-slate-500 dark:text-slate-400">
								<th class="py-1 pr-3 font-medium">{daily ? 'Day' : 'Month'}</th>
								{#each series as s, k (s.id)}
									{#if visible[k]}
										<th class="py-1 pr-3 text-right font-medium whitespace-nowrap">{s.name}</th>
									{/if}
								{/each}
								<th class="py-1 text-right font-medium">Total</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-100 dark:divide-slate-800">
							{#each rows as row (row.key)}
								<tr class="text-slate-700 dark:text-slate-300">
									<td class="py-1 pr-3 whitespace-nowrap">{fmtFull(row.key)}</td>
									{#each row.values as v, k (k)}
										{#if visible[k]}
											<td class="py-1 pr-3 text-right tabular-nums">{v ? fmt.format(v) : '–'}</td>
										{/if}
									{/each}
									<td class="py-1 text-right font-medium tabular-nums">{fmt.format(row.total)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.trend {
		--s1: #257de0;
		--s2: #f47230;
		--s3: #00b894;
		--s4: #f2a600;
		--s5: #ee7fac;
		--s6: #008a17;
		--s7: #6a4ce2;
		--s8: #ec4647;
		--s-other: #a3a3a3;
	}
	:global(.dark) .trend {
		--s1: #338ced;
		--s2: #e76624;
		--s3: #00a888;
		--s4: #d28e05;
		--s5: #e24d8b;
		--s6: #0aac23;
		--s7: #9887ef;
		--s8: #eb6263;
		--s-other: #6b6b6b;
	}
</style>
