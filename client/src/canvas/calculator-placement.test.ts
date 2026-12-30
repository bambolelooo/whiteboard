import { describe, expect, it } from 'vitest';
import { placeResult, type Box } from './calculator-placement';

const result = { width: 320, height: 180 };
const view = { width: 1440, height: 850 };
const at = (left: number, top: number, w = 300, h = 100): Box => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});

describe('placeResult', () => {
  it('goes above, or below a sum near the top', () => {
    expect(placeResult(result, at(500, 400), view, null)).toEqual({ side: 'above', x: 500, y: 212 });
    expect(placeResult(result, at(500, 80), view, null)).toEqual({ side: 'below', x: 500, y: 188 });
  });

  it('covers neither the sum nor anything level with it', () => {
    for (let x = 0; x <= 1100; x += 50) {
      for (let y = 10; y <= 740; y += 10) {
        const sum = at(x, y);
        const p = placeResult(result, sum, view, null);
        const level = p.y < sum.bottom && p.y + result.height > sum.top;
        expect(level, `sum at ${x},${y}`).toBe(false);
      }
    }
  });

  it('stands to the left of a sum too tall for above or below', () => {
    const sum = at(500, 100, 300, 650);
    const p = placeResult(result, sum, view, null);
    expect(p.side).toBe('left');
    expect(p.x + result.width).toBeLessThanOrEqual(sum.left);
  });

  it('keeps its side while that still fits', () => {
    const near = at(500, 210);
    expect(placeResult(result, near, view, 'above').side).toBe('above');
    expect(placeResult(result, near, view, null).side).toBe('below');
    expect(placeResult(result, at(500, 100), view, 'above').side).toBe('below');
  });
});
