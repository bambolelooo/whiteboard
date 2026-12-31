/** A pen quiet for this long is not drawing: tablets can drop its release. */
const PEN_STALE_MS = 500;

type PointerSample = Pick<
  PointerEvent,
  'type' | 'pointerType' | 'clientX' | 'clientY' | 'buttons' | 'timeStamp'
>;

/**
 * Tells, for each pointer event in turn, whether it is the mouse intruding on
 * the pen.
 *
 * A pen and a mouse are separate pointers, and with a tablet a browser may
 * report the parked mouse just as the pen lands. The mouse only takes over from
 * the pen by pressing or really moving, and not while the pen is drawing.
 */
export function createPenGuard(): (event: PointerSample) => boolean {
  let mouse: { x: number; y: number } | null = null;
  let pen: { drawing: boolean; at: number } | null = null;
  return (event) => {
    if (event.pointerType === 'pen') {
      pen = { drawing: event.buttons !== 0, at: event.timeStamp };
    }
    if (event.pointerType !== 'mouse') return false;
    const parked = mouse?.x === event.clientX && mouse.y === event.clientY;
    mouse = { x: event.clientX, y: event.clientY };
    if (!pen) return false;
    if (pen.drawing && event.timeStamp - pen.at < PEN_STALE_MS) return true;
    if (parked && event.type !== 'pointerdown') return true;
    pen = null;
    return false;
  };
}
