import { memo, useRef, useState, type PointerEvent } from 'react';
import type { DrawPoint, DrawShape, Point } from '@whiteboard/shared';
import {
  inkBounds,
  inkPlacement,
  inkRender,
  newStroke,
} from '@/canvas/calculator-ink';
import { drawUtil } from '@/canvas/shapes/draw';
import { EraserGlyph, PenGlyph } from '@/components/ui/glyphs';

/** Room to write around the original, as a share of its longest side. */
const MARGIN = 0.12;
/** How near the eraser has to pass, in screen pixels. */
const ERASER_PX = 4;

type PadTool = 'pen' | 'eraser';

/**
 * The handwriting being worked out, on a small pad of its own: rub out what was
 * misread and write it again. It edits a copy, so the board stays as it was.
 */
export function CalculatorPad({
  strokes,
  onChange,
}: {
  strokes: DrawShape[];
  onChange: (update: (strokes: DrawShape[]) => DrawShape[]) => void;
}) {
  const [tool, setTool] = useState<PadTool>('pen');
  const [live, setLive] = useState<DrawPoint[] | null>(null);
  const lastErased = useRef<Point | null>(null);
  // Both are read once: the pad must not reframe under a moving pen, and new
  // ink should match what is already there even after all of that is erased.
  const [viewBox] = useState(() => {
    const b = inkBounds(strokes)!;
    const pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * MARGIN;
    return `${b.minX - pad} ${b.minY - pad} ${b.maxX - b.minX + pad * 2} ${b.maxY - b.minY + pad * 2}`;
  });
  const [size] = useState(() => {
    const sizes = strokes.map((s) => s.props.size).sort((a, b) => a - b);
    return sizes[sizes.length >> 1]!;
  });

  const toWorld = (e: PointerEvent<SVGSVGElement>): DrawPoint[] => {
    const toLocal = e.currentTarget.getScreenCTM()!.inverse();
    // Safari before 18.2 has no coalesced events, and an empty list means the
    // event stands for itself.
    const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
    return (samples.length ? samples : [e.nativeEvent]).map((s) => {
      const { x, y } = new DOMPoint(s.clientX, s.clientY).matrixTransform(toLocal);
      return { x, y, pressure: s.pressure || 0.5 };
    });
  };

  /** Erase whole strokes from the last sample to `to`, so a quick swipe misses none. */
  const eraseTo = (to: Point, unitsPerPx: number) => {
    const from = lastErased.current ?? to;
    lastErased.current = to;
    const radius = ERASER_PX * unitsPerPx;
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / radius) || 1;
    const hit = (shape: DrawShape) => {
      for (let i = 1; i <= steps; i += 1) {
        const p = {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        };
        if (drawUtil.hitTest(shape, p, radius)) return true;
      }
      return false;
    };
    onChange((all) => {
      const kept = all.filter((shape) => !hit(shape));
      return kept.length === all.length ? all : kept;
    });
  };

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const points = toWorld(e);
    if (tool === 'pen') setLive((drawn) => [...(drawn ?? []), ...points]);
    else {
      const unitsPerPx = 1 / e.currentTarget.getScreenCTM()!.a;
      for (const point of points) eraseTo(point, unitsPerPx);
    }
  };

  const finish = () => {
    lastErased.current = null;
    if (!live) return;
    onChange((all) => [...all, newStroke(live, size)]);
    setLive(null);
  };

  return (
    <>
      <div className="tbar-section-head fxp-calc-head">
        <span>Calculator</span>
        <span role="group" aria-label="Correct the handwriting">
          <PadKey label="Pen" active={tool === 'pen'} onClick={() => setTool('pen')}>
            <PenGlyph />
          </PadKey>
          <PadKey
            label="Eraser"
            active={tool === 'eraser'}
            onClick={() => setTool('eraser')}
          >
            <EraserGlyph />
          </PadKey>
        </span>
      </div>
      <svg
        role="img"
        aria-label="Handwriting"
        viewBox={viewBox}
        data-tool={tool}
        className="fxp-calc-pad"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          onPointer(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) onPointer(e);
        }}
        onLostPointerCapture={finish}
      >
        {strokes.map((stroke) => (
          <Ink key={stroke.id} stroke={stroke} />
        ))}
        {live && <Ink stroke={newStroke(live, size)} />}
      </svg>
    </>
  );
}

const Ink = memo(function Ink({ stroke }: { stroke: DrawShape }) {
  const { x, y, degrees, cx, cy } = inkPlacement(stroke);
  const { d, stroked } = inkRender(stroke);
  return (
    <path
      d={d}
      transform={`translate(${x} ${y}) rotate(${degrees} ${cx} ${cy})`}
      {...(stroked
        ? {
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: stroke.props.size,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          }
        : { fill: 'currentColor' })}
    />
  );
});

function PadKey({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className="fxp-key"
    >
      {children}
    </button>
  );
}
