import { afterEach, describe, expect, it } from 'vitest';
import { blurNumberInputOnWheel } from './numberWheel';

function mount(type: string): HTMLInputElement {
	const input = document.createElement('input');
	input.type = type;
	input.value = '100';
	document.body.appendChild(input);
	window.addEventListener('wheel', blurNumberInputOnWheel);
	return input;
}

afterEach(() => {
	window.removeEventListener('wheel', blurNumberInputOnWheel);
	document.body.innerHTML = '';
});

describe('blurNumberInputOnWheel', () => {
	it('blurs a focused number input on wheel and keeps its value', () => {
		const input = mount('number');
		input.focus();
		input.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
		expect(document.activeElement).not.toBe(input);
		expect(input.value).toBe('100');
	});

	it('leaves other focused inputs alone', () => {
		const input = mount('text');
		input.focus();
		input.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
		expect(document.activeElement).toBe(input);
	});
});
