import { useEffect, useRef, useState, type RefObject } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Loader2 } from 'lucide-react';
import type { DrawShape } from '@whiteboard/shared';
import { readHandwriting } from '@/board/handwriting';
import { calculateLatex } from '@/canvas/calculate-latex';
import { inkPicture, inkStrokes } from '@/canvas/calculator-ink';
import {
  requestEquationTypeset,
  useEquationRender,
} from '@/canvas/equation-render';
import { editor } from '@/canvas/use-document-store';
import { CalculatorPad } from './calculator-pad';

/** The room for a formula, in pixels: a taller one shrinks, a wider one scrolls. */
const PREVIEW_W = 320;
const PREVIEW_H = 72;
/** Small ones grow into it, so a fraction in an exponent can be checked. */
const PREVIEW_MAX_SCALE = 1.5;
/** How long a pen has to rest before a correction is read again. */
const REST_MS = 700;

function message(err: unknown): string {
  return err instanceof Error ? err.message : 'Calculation failed';
}

/**
 * The answer to the selected calculation, under what was read as the question:
 * a misread digit gives a confident wrong answer, and the preview is where it
 * shows. Handwriting can be corrected on the spot; nothing on the board changes.
 */
export function CalculatorPopover({
  ids,
  anchor,
  side,
  onClose,
}: {
  ids: string[];
  anchor: RefObject<HTMLElement | null>;
  side: 'top' | 'bottom';
  onClose: () => void;
}) {
  const [equation] = useState(() => {
    const shape = editor.getShape(ids[0]!);
    return shape?.type === 'equation' ? shape.props.latex : null;
  });
  return (
    <Popover.Root open onOpenChange={(open) => !open && onClose()}>
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side={side}
          align="end"
          sideOffset={6}
          className="isolate z-50"
        >
          <Popover.Popup
            aria-label="Calculator"
            className="fxp-panel fxp-calc"
            // The board listens on the window: Delete pressed in here would
            // otherwise delete the very handwriting being worked out.
            onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}
          >
            {equation !== null ? (
              <>
                <div className="tbar-section-head">Calculator</div>
                <Answer latex={equation} />
              </>
            ) : (
              <Handwritten ids={ids} />
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

type Reading = { latex: string } | { error: string } | null;

function Handwritten({ ids }: { ids: string[] }) {
  const [strokes, setStrokes] = useState<DrawShape[]>(() => inkStrokes(ids));
  const [reading, setReading] = useState<Reading>(null);
  const original = useRef(strokes);

  // Closing the calculator or changing the ink drops a read still in flight.
  useEffect(() => {
    if (!strokes.length) {
      setReading({ error: 'Write a calculation' });
      return;
    }
    setReading(null);
    const controller = new AbortController();
    const { signal } = controller;
    const settle = (next: Reading) => !signal.aborted && setReading(next);
    const timer = setTimeout(
      () => {
        inkPicture(strokes)
          .then((picture) => readHandwriting(picture, signal))
          .then(
            (latex) => settle({ latex }),
            (err: unknown) => settle({ error: message(err) }),
          );
      },
      strokes === original.current ? 0 : REST_MS,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [strokes]);

  return (
    <>
      <CalculatorPad strokes={strokes} onChange={setStrokes} />
      <div className="fxp-calc-result">
        {!reading ? (
          <p role="status" className="fxp-calc-note">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Reading…
          </p>
        ) : 'error' in reading ? (
          <p role="alert" className="fxp-calc-note">
            {reading.error}
          </p>
        ) : (
          <Answer latex={reading.latex} />
        )}
      </div>
    </>
  );
}

function Answer({ latex }: { latex: string }) {
  const render = useEquationRender(latex);
  useEffect(() => requestEquationTypeset(latex), [latex]);

  let answer: string;
  let failed = false;
  try {
    const { text, exact } = calculateLatex(latex);
    answer = `${exact ? '=' : '≈'} ${text}`;
  } catch (err) {
    answer = message(err);
    failed = true;
  }

  const scale = render?.svg
    ? Math.min(
        PREVIEW_MAX_SCALE,
        PREVIEW_H / render.height,
        Math.max(1, PREVIEW_W / render.width),
      )
    : 1;
  return (
    <>
      <div className="fxp-calc-preview scrollbar-none">
        {render?.svg ? (
          <div
            role="img"
            aria-label={`Detected: ${latex}`}
            className="equation-output-preview"
            style={{ width: render.width * scale, height: render.height * scale }}
            dangerouslySetInnerHTML={{ __html: render.svg }}
          />
        ) : (
          latex
        )}
      </div>
      <p
        role={failed ? 'alert' : 'status'}
        className={failed ? 'fxp-calc-note' : 'fxp-calc-answer'}
      >
        {answer}
      </p>
    </>
  );
}
