// @vitest-environment happy-dom
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useHoverCursor } from './use-hover-cursor';

vi.mock('@/canvas/container-rect', () => ({
  getContainerRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
}));

function Harness() {
  const container = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  useHoverCursor(container, cursor);
  return (
    <div ref={container} id="surface">
      <div ref={cursor} id="cursor" />
    </div>
  );
}

let root: Root;
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.innerHTML = '<div id="host"></div>';
  root = createRoot(document.getElementById('host')!);
  await act(() => root.render(<Harness />));
});
afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
});

function send(type: string, pointerType: string, x: number, y: number, at: number, buttons = 0) {
  const event = new PointerEvent(type, {
    bubbles: type !== 'pointerleave',
    pointerType,
    clientX: x,
    clientY: y,
    buttons,
  });
  Object.defineProperty(event, 'timeStamp', { value: at });
  document.getElementById('surface')!.dispatchEvent(event);
}

/** Where the cursor is drawn, or null while hidden. */
function shown(): [number, number] | null {
  const { style } = document.getElementById('cursor')!;
  const at = /translate3d\(([\d.]+)px, ([\d.]+)px/.exec(style.transform);
  return style.opacity === '1' && at ? [Number(at[1]), Number(at[2])] : null;
}

it('stays with the pen when the parked mouse is reported', () => {
  send('pointermove', 'mouse', 100, 100, 0);
  send('pointermove', 'pen', 600, 400, 10);
  send('pointermove', 'mouse', 100, 100, 20);
  expect(shown()).toEqual([600, 400]);
  send('pointerdown', 'pen', 610, 400, 30, 1);
  send('pointermove', 'mouse', 100, 100, 40);
  send('pointerleave', 'mouse', 100, 100, 50);
  expect(shown()).toEqual([610, 400]);
});

it('ignores a jogged mouse while the pen is drawing', () => {
  send('pointerdown', 'pen', 600, 400, 0, 1);
  send('pointermove', 'mouse', 120, 100, 10);
  expect(shown()).toEqual([600, 400]);
});

it('shows where a pen lands that never hovered', () => {
  send('pointerdown', 'pen', 700, 300, 0, 1);
  expect(shown()).toEqual([700, 300]);
});

it('goes back to the mouse once it moves', () => {
  send('pointermove', 'mouse', 100, 100, 0);
  send('pointerdown', 'pen', 600, 400, 10, 1);
  send('pointerup', 'pen', 600, 400, 20);
  send('pointermove', 'mouse', 130, 110, 30);
  expect(shown()).toEqual([130, 110]);
  send('pointermove', 'mouse', 130, 110, 40);
  expect(shown()).toEqual([130, 110]);
});

it('lets the mouse back when the pen release was dropped', () => {
  send('pointerdown', 'pen', 600, 400, 0, 1);
  send('pointermove', 'mouse', 100, 100, 900);
  expect(shown()).toEqual([100, 100]);
});
