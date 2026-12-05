<script lang="ts">
	import { shiftMonth, shiftYear, type PeriodMode } from './helpers';

	let {
		mode,
		month,
		year,
		onmode,
		onmonth,
		onyear
	}: {
		mode: PeriodMode;
		month: string;
		year: string;
		onmode: (mode: PeriodMode) => void;
		onmonth: (month: string) => void;
		onyear: (year: string) => void;
	} = $props();

	const MODES: { value: PeriodMode; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'month', label: 'Month' },
		{ value: 'year', label: 'Year' }
	];

	const toggleClass = (active: boolean): string =>
		active
			? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
			: 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';

	const stepClass =
		'rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800';
	const inputClass =
		'rounded-md border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200';
</script>

<div class="flex w-full flex-col items-center gap-3 sm:flex-row">
	<div
		class="grid w-full grid-cols-3 overflow-hidden rounded-md ring-1 ring-slate-300 dark:ring-slate-700"
	>
		{#each MODES as m (m.value)}
			<button
				type="button"
				onclick={() => onmode(m.value)}
				aria-pressed={mode === m.value}
				class="px-3 py-1.5 text-sm font-medium {toggleClass(mode === m.value)}"
			>
				{m.label}
			</button>
		{/each}
	</div>

	{#if mode === 'month'}
		<div class="inline-flex items-center gap-1">
			<button
				type="button"
				aria-label="Previous month"
				onclick={() => onmonth(shiftMonth(month, -1))}
				class={stepClass}
			>
				‹
			</button>
			<input
				type="month"
				aria-label="Month"
				value={month}
				onchange={(e) => onmonth(e.currentTarget.value)}
				class={inputClass}
			/>
			<button
				type="button"
				aria-label="Next month"
				onclick={() => onmonth(shiftMonth(month, 1))}
				class={stepClass}
			>
				›
			</button>
		</div>
	{:else if mode === 'year'}
		<div class="inline-flex items-center gap-1">
			<button
				type="button"
				aria-label="Previous year"
				onclick={() => onyear(shiftYear(year, -1))}
				class={stepClass}
			>
				‹
			</button>
			<input
				type="number"
				aria-label="Year"
				value={year}
				onchange={(e) => onyear(e.currentTarget.value)}
				class="w-20 {inputClass}"
			/>
			<button
				type="button"
				aria-label="Next year"
				onclick={() => onyear(shiftYear(year, 1))}
				class={stepClass}
			>
				›
			</button>
		</div>
	{/if}
</div>
