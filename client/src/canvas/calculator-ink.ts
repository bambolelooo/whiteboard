/** The handwriting the calculator works on, and its picture for the reader. */
import {
  pointsBounds,
  unionBounds,
  type Bounds,
  type DrawShape,
  type Shape,
} from '@whiteboard/shared';
import { shapeRotatedBounds } from './shape-bounds';
import { buildInkRender } from './shapes/draw';

/** Handwriting to read. A highlighter wash would only blot it out. */
export function isInk(shape: Shape | undefined): shape is DrawShape {
  return shape?.type === 'draw' && shape.props.inkKind !== 'highlight';
}

/** The box around `shapes` on the page, or null when there are none. */
export function boundsOf(shapes: readonly Shape[]): Bounds | null {
  return shapes
    .map(shapeRotatedBounds)
    .reduce<Bounds | null>((all, b) => (all ? unionBounds(all, b) : b), null);
}

/**
 * Whether `shape` belongs to the sum framed by `frame`. Its middle decides, so
 * a digit may stick out, and an equals sign written against the edge is not in.
 */
export function isFramed(shape: Shape, frame: Bounds): boolean {
  const b = shapeRotatedBounds(shape);
  const x = (b.minX + b.maxX) / 2;
  const y = (b.minY + b.maxY) / 2;
  return x >= frame.minX && x <= frame.maxX && y >= frame.minY && y <= frame.maxY;
}

/** Longest side of the picture the reader gets, in pixels. */
const PICTURE_PX = 1024;
/** Its white border, as a share of the longest side. */
const PICTURE_MARGIN = 0.04;

/** The strokes as black ink on white, whatever their color or the theme. */
export async function inkPicture(strokes: readonly DrawShape[]): Promise<Blob> {
  const bounds = boundsOf(strokes);
  if (!bounds) throw new Error('Nothing to work out');
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const margin = PICTURE_PX * PICTURE_MARGIN;
  const scale = (PICTURE_PX - margin * 2) / Math.max(w, h, 1);

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale + margin * 2);
  canvas.height = Math.ceil(h * scale + margin * 2);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ctx.strokeStyle = '#000';
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    const { points } = stroke.props;
    const own = pointsBounds(points);
    const cx = (own.minX + own.maxX) / 2;
    const cy = (own.minY + own.maxY) / 2;
    const render = buildInkRender(
      { ...stroke.props, dash: 'solid', fillStyle: 'none' },
      points,
      false,
      0,
    );
    ctx.setTransform(scale, 0, 0, scale, margin, margin);
    ctx.translate(stroke.x - bounds.minX + cx, stroke.y - bounds.minY + cy);
    ctx.rotate(stroke.rotation);
    ctx.translate(-cx, -cy);
    if (render.stroked) {
      ctx.lineWidth = stroke.props.size;
      ctx.stroke(new Path2D(render.d));
    } else {
      ctx.fill(new Path2D(render.d));
    }
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Calculation failed'))),
      'image/png',
    ),
  );
}
