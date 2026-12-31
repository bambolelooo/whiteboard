/** Mouse moves in a row, with none from the pen between, that are really a hand. */
const MOUSE_TAKEOVER_MOVES = 5;

/**
 * Tells whether a pointer event is the mouse intruding on a pen in use.
 *
 * With a tablet a browser may report the resting mouse, once or twice, around
 * the moment the pen lands. So after the pen, the first few mouse moves are not
 * believed; a mouse that is really being moved gets past them at once.
 */
export function createPenGuard() {
  let doubted = 0;
  let last = '';
  return (event: Pick<PointerEvent, 'pointerType' | 'clientX' | 'clientY'>): boolean => {
    if (event.pointerType === 'pen') doubted = MOUSE_TAKEOVER_MOVES;
    if (event.pointerType !== 'mouse') return false;
    const at = `${event.clientX},${event.clientY}`;
    if (at !== last && doubted > 0) doubted--;
    last = at;
    return doubted > 0;
  };
}
