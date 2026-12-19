import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Nav from './Nav.svelte';
import '../../routes/layout.css';

const route = vi.hoisted(() => ({ path: '/' }));

vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL('http://localhost' + route.path);
		}
	}
}));

async function expectAllLinks() {
	await expect.element(page.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/');
	await expect
		.element(page.getByRole('link', { name: 'Transactions' }))
		.toHaveAttribute('href', '/transactions');
	await expect
		.element(page.getByRole('link', { name: 'Spending' }))
		.toHaveAttribute('href', '/spending');
	await expect
		.element(page.getByRole('link', { name: 'Wishlist' }))
		.toHaveAttribute('href', '/wishlist');
	await expect
		.element(page.getByRole('link', { name: 'Finances' }))
		.toHaveAttribute('href', '/finances');
}

describe('Nav (wide screen)', () => {
	it('renders a link for each destination', async () => {
		await page.viewport(1024, 768);
		route.path = '/';
		render(Nav);
		await expectAllLinks();
		await expect.element(page.getByRole('button', { name: 'Open menu' })).not.toBeInTheDocument();
	});

	it('marks the link for the current route as current', async () => {
		await page.viewport(1024, 768);
		route.path = '/transactions';
		render(Nav);
		await expect
			.element(page.getByRole('link', { name: 'Transactions' }))
			.toHaveAttribute('aria-current', 'page');
		await expect
			.element(page.getByRole('link', { name: 'Settings' }))
			.not.toHaveAttribute('aria-current');
	});
});

describe('Nav (narrow screen)', () => {
	it('hides links behind a hamburger menu', async () => {
		await page.viewport(375, 700);
		route.path = '/';
		render(Nav);
		const toggle = page.getByRole('button', { name: 'Open menu' });
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByRole('link', { name: 'Transactions' })).not.toBeInTheDocument();

		await toggle.click();
		await expect
			.element(page.getByRole('button', { name: 'Close menu' }))
			.toHaveAttribute('aria-expanded', 'true');
		await expectAllLinks();
	});

	it('shows the current page and marks it in the open menu', async () => {
		await page.viewport(375, 700);
		route.path = '/budget';
		render(Nav);
		await expect.element(page.getByTestId('current-page')).toHaveTextContent('Budget');
		await page.getByRole('button', { name: 'Open menu' }).click();
		await expect
			.element(page.getByRole('link', { name: 'Budget' }))
			.toHaveAttribute('aria-current', 'page');
	});

	it('closes the menu on Escape', async () => {
		await page.viewport(375, 700);
		route.path = '/';
		render(Nav);
		await page.getByRole('button', { name: 'Open menu' }).click();
		await expect.element(page.getByRole('link', { name: 'Finances' })).toBeVisible();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await expect.element(page.getByRole('link', { name: 'Finances' })).not.toBeInTheDocument();
	});
});
