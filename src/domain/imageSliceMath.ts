export interface CropSliceRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export interface SlicePlan {
  isLongScreenshot: boolean;
  targetResizeWidth: number;
  slices: CropSliceRect[];
}

/**
 * Computes optimal overlapping vertical crop slices for tall mobile scrolling screenshots
 * so multimodal vision models never squash tiny Chinese text into unreadable mush.
 */
export function computeLongScreenshotSlices(
  width: number,
  height: number,
  options?: {
    maxWidth?: number;
    longRatioThreshold?: number;
    maxSlices?: number;
  }
): SlicePlan {
  const maxWidth = options?.maxWidth ?? 1280;
  const longRatioThreshold = options?.longRatioThreshold ?? 2.6;
  const maxSlices = options?.maxSlices ?? 6;

  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const targetResizeWidth = Math.min(safeW, maxWidth);

  if (safeH / safeW < longRatioThreshold) {
    return {
      isLongScreenshot: false,
      targetResizeWidth,
      slices: [{ originX: 0, originY: 0, width: safeW, height: safeH }],
    };
  }

  const overlap = Math.max(60, Math.round(safeW * 0.18));
  let sliceHeight = Math.round(safeW * 1.75);

  // Ensure total slices stay within maxSlices
  const minStepNeeded = Math.ceil((safeH - overlap) / maxSlices);
  if (sliceHeight - overlap < minStepNeeded) {
    sliceHeight = minStepNeeded + overlap;
  }

  const step = Math.max(1, sliceHeight - overlap);
  const slices: CropSliceRect[] = [];
  let y = 0;

  while (y < safeH && slices.length < maxSlices) {
    const remaining = safeH - y;
    const h = Math.min(sliceHeight, remaining);
    slices.push({
      originX: 0,
      originY: y,
      width: safeW,
      height: h,
    });
    if (y + h >= safeH) break;
    y += step;
  }

  return {
    isLongScreenshot: true,
    targetResizeWidth,
    slices,
  };
}
