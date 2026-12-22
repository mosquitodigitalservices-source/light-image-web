// Draws one image with its computed layout. The preview and the export use this same
// function, so what you see is what gets saved.
export function drawLayout(canvas, bitmap, layout, scale = 1) {
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, layout.width, layout.height);

  const { frame, image } = layout;
  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.x, frame.y, frame.width, frame.height);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, image.x, image.y, image.width, image.height);
  ctx.restore();
  return canvas;
}

export function encodeCanvas(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('encode failed'))), mimeType, quality);
  });
}
