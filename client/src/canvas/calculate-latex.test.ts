import { describe, expect, it } from 'vitest';
import { calculateLatex } from './calculate-latex';

const text = (latex: string) => calculateLatex(latex).text;

describe('calculateLatex', () => {
  it.each([
    ['2+3\\times4', '14'],
    ['10-4-3', '3'],
    ['12\\div4\\cdot2', '6'],
    ['2(3+4)', '14'],
    ['\\left(1+2\\right)\\left[5-1\\right]', '12'],
    ['0.1+0.2', '0.3'],
    ['0.3-0.1-0.2', '0'],
    ['.5+1.', '1.5'],
    ['1{,}000+2,500', '3500'],
    ['1 0 . 5 + \\frac { 1 2 } { 4 }', '13.5'],
    // Powers
    ['2^{10}', '1024'],
    ['-2^2', '-4'],
    ['(-2)^2', '4'],
    ['2^{-2}', '0.25'],
    ['2^{3^2}', '512'],
    ['10^{-20}', '1e-20'],
    ['2^{5}3^{2}', '288'],
    // Radicals
    ['\\sqrt{3^2+4^2}', '5'],
    ['\\sqrt2\\sqrt{8}', '4'],
    ['3\\sqrt{16}', '12'],
    ['\\sqrt[3]{27}', '3'],
    ['\\sqrt[3]{-8}', '-2'],
    ['\\sqrt{\\sqrt{81}}', '3'],
    // Fractions
    ['\\frac{1}{2}+\\dfrac{1}{4}', '0.75'],
    ['\\frac12', '0.5'],
    ['2\\frac{1}{2}', '2.5'],
    ['-2\\frac{1}{2}', '-2.5'],
    ['2\\frac{3}{2}', '3'],
    ['\\frac{\\frac{1}{2}}{4}', '0.125'],
    // The rest
    ['5!', '120'],
    ['\\left|3-10\\right|', '7'],
    ['2\\pi', '6.28318530718'],
    ['3+4=', '7'],
    ['3+4=8', '7'],
    ['\\begin{aligned}3+4\\end{aligned}', '7'],
  ])('%s → %s', (latex, answer) => {
    expect(text(latex)).toBe(answer);
  });

  it('says when an answer is rounded', () => {
    expect(calculateLatex('\\frac{1}{3}')).toEqual({ text: '0.333333333333', exact: false });
    expect(calculateLatex('\\sqrt{2}').exact).toBe(false);
    expect(calculateLatex('\\frac{1}{8}').exact).toBe(true);
    expect(calculateLatex('(\\sqrt{2})^2')).toEqual({ text: '2', exact: true });
    expect(calculateLatex('25!').exact).toBe(false);
  });

  it.each([
    ['x+1', 'Only numbers'],
    ['2x', 'Only numbers'],
    ['\\sin 30', 'Only numbers'],
    ['\\pitchfork', 'Only numbers'],
    ['3+', 'incomplete'],
    ['(3+4', 'incomplete'],
    ['3+4)', 'incomplete'],
    ['\\frac{1}{}', 'incomplete'],
    ['', 'Nothing'],
    ['=4', 'Nothing'],
    ['3,5+1', 'point for decimals'],
    ['\\frac{1}{0}', 'divide by zero'],
    ['0^{-1}', 'divide by zero'],
    ['\\sqrt{-4}', 'No real answer'],
    ['2.5!', 'whole number'],
    ['200!', 'too large'],
    // TeX sets this as 2¹0, so it is not 1024 and is refused, not guessed at.
    ['2^10', 'brackets'],
    ['3+\\text{?}', "Couldn't read"],
    ['1+1\\\\2+2', 'one calculation'],
  ])('refuses %s', (latex, reason) => {
    expect(() => calculateLatex(latex)).toThrow(reason);
  });
});
