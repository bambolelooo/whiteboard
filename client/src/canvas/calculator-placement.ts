/** A box in screen pixels. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Size {
  width: number;
  height: number;
}

export type ResultSide = 'above' | 'below' | 'left';

/** Between the frame and the result. */
const GAP = 8;
/** The board's own bars, along the top and the bottom of the window. */
const TOP_BAR = 64;
const BOTTOM_BAR = 124;
const EDGE = 8;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

/**
 * Where the result of a framed sum goes: above it, else below, else to the
 * left. Never to the right, which is where the answer gets written. `current`
 * is kept while it fits, so a pan does not flip the result back and forth.
 */
export function placeResult(
  result: Size,
  frame: Box,
  view: Size,
  current: ResultSide | null,
): { x: number; y: number; side: ResultSide } {
  const x = {
    above: frame.left,
    below: frame.left,
    left: frame.left - GAP - result.width,
  };
  const y = {
    above: frame.top - GAP - result.height,
    below: frame.bottom + GAP,
    left: clamp(
      (frame.top + frame.bottom - result.height) / 2,
      EDGE,
      view.height - result.height - EDGE,
    ),
  };
  const fits = (side: ResultSide, top: number, bottom: number) =>
    side === 'left'
      ? x.left >= EDGE
      : y[side] >= (side === 'above' ? top : EDGE) &&
        y[side] + result.height <= view.height - (side === 'below' ? bottom : EDGE);

  const sides: ResultSide[] = ['above', 'below', 'left'];
  const side =
    (current && fits(current, EDGE, EDGE) ? current : null) ??
    // Clear of the bars if it can be, over them rather than over the sum.
    sides.find((s) => fits(s, TOP_BAR, BOTTOM_BAR)) ??
    sides.find((s) => fits(s, EDGE, EDGE)) ??
    'above';
  return {
    side,
    x: clamp(x[side], EDGE, view.width - result.width - EDGE),
    y: clamp(y[side], EDGE, view.height - result.height - EDGE),
  };
}
