// Frame geometry for the crop tool. Pure functions: no DOM, so they run in node tests too.
//
// Rule: the output canvas is always 16:9. The source covers that canvas (cropping its
// overflow). The chosen format is then centred on the canvas: wider formats get black
// bars above and below, narrower ones get bars at the sides. In crop mode the output is
// just the format area, with no bars.
export const MODE_BARS = 'bars';
export const MODE_CROP = 'crop';
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;

const CANVAS_RATIO = 16 / 9;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function assertPositive(label, value) {
  if (!(value > 0)) throw new RangeError(`${label} must be a positive number`);
}

// Largest frame with the given ratio that fits inside width x height, centred.
function letterboxFrame(width, height, ratio) {
  const canvasIsWider = width / height > ratio;
  const frameWidth = canvasIsWider ? Math.round(height * ratio) : width;
  const frameHeight = canvasIsWider ? height : Math.round(width / ratio);
  return {
    x: Math.round((width - frameWidth) / 2),
    y: Math.round((height - frameHeight) / 2),
    width: frameWidth,
    height: frameHeight
  };
}

// The 16:9 canvas for a given output width.
export function canvasDimensions(width) {
  assertPositive('width', width);
  return { width, height: Math.round(width / CANVAS_RATIO) };
}

// Places the source so it covers the canvas. pan runs from -1 (left/top edge) to +1
// (right/bottom edge) and only has an effect where the image overflows the canvas.
function placeImage({ canvas, source, zoom, panX, panY }) {
  const scale = Math.max(canvas.width / source.width, canvas.height / source.height) * zoom;
  const width = source.width * scale;
  const height = source.height * scale;
  const slackX = Math.max(0, width - canvas.width);
  const slackY = Math.max(0, height - canvas.height);
  return {
    x: (canvas.width - width) / 2 - clamp(panX, -1, 1) * slackX / 2,
    y: (canvas.height - height) / 2 - clamp(panY, -1, 1) * slackY / 2,
    width,
    height
  };
}

// Pan after dragging the image deltaPx (output units). Dragging right moves the
// image right, which means its pan moves toward the left edge (-1).
export function panAfterDrag({ startPan, deltaPx, slackPx }) {
  if (!(slackPx > 0)) return clamp(startPan, -1, 1);
  return clamp(startPan - 2 * deltaPx / slackPx, -1, 1);
}

// Size of the exported image for these settings; it does not depend on the source.
export function outputDimensions({ mode, ratio, width }) {
  if (mode !== MODE_BARS && mode !== MODE_CROP) throw new RangeError(`unknown mode: ${mode}`);
  assertPositive('ratio', ratio);
  const canvas = canvasDimensions(width);
  if (mode === MODE_BARS) return canvas;
  const frame = letterboxFrame(canvas.width, canvas.height, ratio);
  return { width: frame.width, height: frame.height };
}

export function computeLayout({ mode, ratio, width, source, zoom = ZOOM_MIN, panX = 0, panY = 0 }) {
  assertPositive('source width', source.width);
  assertPositive('source height', source.height);
  assertPositive('ratio', ratio);

  const canvas = canvasDimensions(width);
  const canvasFrame = letterboxFrame(canvas.width, canvas.height, ratio);
  const canvasImage = placeImage({ canvas, source, zoom: clamp(zoom, ZOOM_MIN, ZOOM_MAX), panX, panY });
  if (mode === MODE_BARS) {
    return { width: canvas.width, height: canvas.height, frame: canvasFrame, image: canvasImage };
  }
  if (mode !== MODE_CROP) throw new RangeError(`unknown mode: ${mode}`);

  // Crop: the output is the format area itself, so both rectangles move to its origin.
  const frame = { x: 0, y: 0, width: canvasFrame.width, height: canvasFrame.height };
  const image = { ...canvasImage, x: canvasImage.x - canvasFrame.x, y: canvasImage.y - canvasFrame.y };
  return { width: frame.width, height: frame.height, frame, image };
}
