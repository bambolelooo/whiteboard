import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Loader2, X } from 'lucide-react';
import type { Bounds, DrawShape } from '@whiteboard/shared';
import { readHandwriting } from '@/board/handwriting';
import { calculateLatex } from '@/canvas/calculate-latex';
import { boundsOf, inkPicture, isFramed, isInk } from '@/canvas/calculator-ink';
import { placeResult, type ResultSide } from '@/canvas/calculator-placement';
import { worldToScreen } from '@/canvas/camera';
import { shapeStore } from '@/canvas/engine/shape-store';
import {
  requestEquationTypeset,
  useEquationRender,
} from '@/canvas/equation-render';
import {
  closeCalculator,
  useCalculatorStore,
} from '@/canvas/use-calculator-store';
import { useCameraPlacement } from '@/canvas/use-camera-interaction';
import { useCameraStore } from '@/canvas/use-camera-store';
import { editor, useDocumentStore } from '@/canvas/use-document-store';
import { useSelectionStore } from '@/canvas/use-selection-store';
import { shallowArrayEqual, useShape, useStoreValue } from '@/canvas/use-shapes';
import { useToolStore } from '@/canvas/use-tool-store';
import { EraserGlyph, PenGlyph } from '@/components/ui/glyphs';

/**
 * The frame's margins around the sum, in screen pixels. Tight at the sides, so
 * the equals sign can follow right after it.
 */
const MARGIN_X = 6;
const MARGIN_Y = 8;
/** The room for a formula, in pixels: a taller one shrinks, a wider one scrolls. */
const PREVIEW_W = 288;
const PREVIEW_H = 60;
/** Small ones grow into it, so a fraction in an exponent can be checked. */
const PREVIEW_MAX_SCALE = 1.5;
/** How long the ink has to rest before a correction is read again. */
const REST_MS = 700;

function message(err: unknown): string {
  return err instanceof Error ? err.message : 'Calculation failed';
}

/** The calculator, for as long as it is open. It belongs to one page. */
export function CalculatorLayer() {
  const ids = useCalculatorStore((s) => s.ids);
  const pageId = useDocumentStore((s) => s.currentPageId);
  useEffect(() => closeCalculator, [pageId]);
  return ids && <Calculator key={ids.join()} ids={ids} />;
}

/**
 * A frame around a sum on the board, with its answer above or below, under what
 * was read as the question: a misread digit gives a confident wrong answer, and
 * the preview is where it shows.
 *
 * The handwriting stays the board's own. Whatever is erased or written inside
 * the frame, with the board's own tools, is read again; what is written after
 * it is not part of the sum.
 */
function Calculator({ ids }: { ids: string[] }) {
  // Fixed once open: erasing the last digit must not pull the frame away from
  // where it is about to be written again.
  const [frame] = useState<Bounds | null>(() => {
    const b = boundsOf(ids.flatMap((id) => editor.getShape(id) ?? []));
    const { z } = useCameraStore.getState().camera;
    return (
      b && {
        minX: b.minX - MARGIN_X / z,
        minY: b.minY - MARGIN_Y / z,
        maxX: b.maxX + MARGIN_X / z,
        maxY: b.maxY + MARGIN_Y / z,
      }
    );
  });
  const first = useShape(ids[0]);
  const equation = first?.type === 'equation' ? first : null;
  const [typeset] = useState(equation !== null);

  const frameRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const side = useRef<ResultSide | null>(null);
  const place = useCameraPlacement<HTMLDivElement>((_, camera) => {
    const result = resultRef.current;
    if (!frame || !frameRef.current || !result) return;
    const from = worldToScreen({ x: frame.minX, y: frame.minY }, camera);
    const to = worldToScreen({ x: frame.maxX, y: frame.maxY }, camera);
    Object.assign(frameRef.current.style, {
      left: `${from.x}px`,
      top: `${from.y}px`,
      width: `${to.x - from.x}px`,
      height: `${to.y - from.y}px`,
    });
    const at = placeResult(
      { width: result.offsetWidth, height: result.offsetHeight },
      { left: from.x, top: from.y, right: to.x, bottom: to.y },
      { width: window.innerWidth, height: window.innerHeight },
      side.current,
    );
    side.current = at.side;
    result.style.left = `${at.x}px`;
    result.style.top = `${at.y}px`;
  });

  // The selection's handles would sit on the frame, and the next thing anyone
  // does here is write: a correction, or the answer.
  useEffect(() => {
    useSelectionStore.getState().clear();
    useToolStore.getState().setTool('draw');
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeCalculator();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const gone = !frame || (typeset && !equation);
  useEffect(() => {
    if (gone) closeCalculator();
  }, [gone]);
  if (gone) return null;

  return (
    <div ref={place} className="fxp-calc-layer">
      <div ref={frameRef} className="fxp-calc-frame" />
      <div
        ref={resultRef}
        data-ui-layer
        role="dialog"
        aria-label="Calculator"
        className="fxp-panel fxp-calc"
      >
        <div className="tbar-section-head fxp-calc-head">
          <span>Calculator</span>
          {!typeset && (
            <>
              <ToolKey tool="draw" label="Pen">
                <PenGlyph />
              </ToolKey>
              <ToolKey tool="eraser" label="Eraser">
                <EraserGlyph />
              </ToolKey>
            </>
          )}
          <button
            type="button"
            title="Close"
            aria-label="Close calculator"
            onClick={closeCalculator}
            className="fxp-key"
          >
            <X />
          </button>
        </div>
        <div className="fxp-calc-result">
          {equation ? (
            <Answer latex={equation.props.latex} />
          ) : (
            <Handwritten ids={ids} frame={frame} />
          )}
        </div>
      </div>
    </div>
  );
}

/** The board's own tool, within reach of the sum. */
function ToolKey({
  tool,
  label,
  children,
}: {
  tool: string;
  label: string;
  children: ReactNode;
}) {
  const active = useToolStore((s) => s.activeToolId === tool);
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={() => useToolStore.getState().setTool(tool)}
      className="fxp-key"
    >
      {children}
    </button>
  );
}

type Reading = { latex: string } | { error: string } | null;

function Handwritten({ ids, frame }: { ids: string[]; frame: Bounds }) {
  // Ink that already crossed the frame without being selected is not the sum's.
  const [others] = useState(
    () =>
      new Set(
        editor
          .getShapes()
          .map((shape) => shape.id)
          .filter((id) => !ids.includes(id)),
      ),
  );
  const strokes = useStoreValue<DrawShape[]>(
    () =>
      shapeStore.sorted
        .get()
        .filter(isInk)
        .filter((shape) => !others.has(shape.id) && isFramed(shape, frame)),
    [others, frame],
    shallowArrayEqual,
  );
  const original = useRef(strokes);
  const [reading, setReading] = useState<Reading>(null);

  // Closing the calculator or changing the ink drops a read still in flight.
  useEffect(() => {
    if (!strokes.length) {
      setReading({ error: 'Write a calculation in the frame' });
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

  if (!reading) {
    return (
      <p role="status" className="fxp-calc-note">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Reading…
      </p>
    );
  }
  if ('error' in reading) {
    return (
      <p role="alert" className="fxp-calc-note">
        {reading.error}
      </p>
    );
  }
  return <Answer latex={reading.latex} />;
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
