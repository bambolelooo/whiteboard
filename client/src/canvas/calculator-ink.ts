/**
 * The calculator's own copy of some handwriting: how it is drawn, framed, added
 * to and turned into a picture for the reader. Nothing here touches the board.
 */
import {
  genId,
  pointsBounds,
  unionBounds,
  type Bounds,
  type DrawPoint,
  type DrawShape,
} from '@whiteboard/shared';
import { shapeRotatedBounds } from './shape-bounds';
import { buildInkRender, drawUtil, type InkRender } from './shapes/draw';
import { editor } from './use-document-store';

/** The handwriting among `ids`. A highlighter wash would only blot it out. */
export function inkStrokes(ids: readonly string[]): DrawShape[] {
  return ids.flatMap((id) => {
    const shape = editor.getShape(id);
    return shape?.type === 'draw' && shape.props.inkKind !== 'highlight'
      ? [shape]
      : [];
  });
}

/** World bounds of the strokes, or null when there are none. */
export function inkBounds(strokes: readonly DrawShape[]): Bounds | null {
  return strokes
    .map(shapeRotatedBounds)
    .reduce<Bounds | null>((all, b) => (all ? unionBounds(all, b) : b), null);
}

/** A stroke's path, always as plain solid ink. */
export function inkRender({ props }: DrawShape): InkRender {
  return buildInkRender(
    { ...props, dash: 'solid', fillStyle: 'none' },
    props.points,
    false,
    0,
  );
}

/** Where a stroke's path sits: its position, and its turn about its own center. */
export function inkPlacement(shape: DrawShape) {
  const b = pointsBounds(shape.props.points);
  return {
    x: shape.x,
    y: shape.y,
    degrees: (shape.rotation * 180) / Math.PI,
    cx: (b.minX + b.maxX) / 2,
    cy: (b.minY + b.maxY) / 2,
  };
}

/** A stroke written in the calculator, in the same world units as the rest. */
export function newStroke(points: DrawPoint[], size: number): DrawShape {
  return {
    id: genId(),
    type: 'draw',
    x: 0,
    y: 0,
    rotation: 0,
    index: 'a0',
    props: { ...drawUtil.getDefaultProps(), points, size },
  } as DrawShape;
}

/** Longest side of the picture the reader gets, in pixels. */
const PICTURE_PX = 1024;
/** Its white border, as a share of the longest side. */
const PICTURE_MARGIN = 0.04;

/** The strokes as black ink on white, whatever their color or the theme. */
export async function inkPicture(strokes: readonly DrawShape[]): Promise<Blob> {
  const bounds = inkBounds(strokes);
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
    const { x, y, cx, cy } = inkPlacement(stroke);
    const render = inkRender(stroke);
    ctx.setTransform(scale, 0, 0, scale, margin, margin);
    ctx.translate(x - bounds.minX + cx, y - bounds.minY + cy);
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
