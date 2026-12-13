const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-11-01" -> "Nov 2026"
export function fmtMonth(iso: string): string {
	const [year, month] = iso.split('-');
	return `${MONTHS[Number(month) - 1]} ${year}`;
}

export function isNegative(amount: string): boolean {
	return amount.trim().startsWith('-');
}
