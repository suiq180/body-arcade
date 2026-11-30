export function cameraOverlayRect(bbox, sourceWidth, sourceHeight, width, height) {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite) ||
      bbox[2] <= 0 || bbox[3] <= 0 || ![sourceWidth, sourceHeight, width, height].every(value => Number.isFinite(value) && value > 0)) return null;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const x = (width - sourceWidth * scale) / 2 + bbox[0] * scale;
  const y = (height - sourceHeight * scale) / 2 + bbox[1] * scale;
  const right = x + bbox[2] * scale, bottom = y + bbox[3] * scale;
  const minWidth = Math.min(24, width), minHeight = Math.min(24, height);
  const left = Math.max(0, Math.min(width - minWidth, x));
  const top = Math.max(0, Math.min(height - minHeight, y));
  return {
    left, top,
    width: Math.max(minWidth, Math.min(width, right) - left),
    height: Math.max(minHeight, Math.min(height, bottom) - top)
  };
}
