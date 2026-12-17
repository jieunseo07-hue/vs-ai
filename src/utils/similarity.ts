/**
 * Local deterministic image similarity evaluator.
 * Evaluates both player and AI rival drawings against the reference sketch
 * using the exact same function on final rendered canvases:
 *  - Aspect-preserving canonical rasterization (160 x 120) from FULL canvas
 *  - Ignores white/cream/transparent background
 *  - Scores blank and tiny isolated marks (e.g., 1–2 small eye taps) as 0 across all parts
 *  - Evaluates bidirectional near-neighbor outline match (윤곽 60),
 *    unshifted matched-ink spatial distribution (배치 25), and
 *    bidirectional matched stroke colors (색상 15)
 *  - Rounded rubric parts sum strictly to total (0..100)
 */

export const CANON_W = 160;
export const CANON_H = 120;
const ZONE_COLS = 5;
const ZONE_ROWS = 4;
const OUTLINE_SIGMA = 4.2; // Tolerant local outline radius (~2.6% of canonical width)
const INF_DIST = 1e6;

export interface SimilarityBreakdown {
  total: number;
  outline: number;
  placement: number;
  color: number;
}

export interface CanonicalRaster {
  width: number;
  height: number;
  mask: Uint8Array;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  inkCount: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface DistanceResult {
  dist: Float32Array;
  nearest: Int32Array;
}

export function isInkPixel(r: number, g: number, b: number, a: number): boolean {
  if (a <= 36) return false;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
  // Ignore near-white / near-cream background pixels
  if (lum > 228 && sat < 0.14) return false;
  return true;
}

/**
 * Rasterize an RGBA pixel buffer (already scaled to CANON_W x CANON_H) into CanonicalRaster.
 */
export function buildCanonicalRasterFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width = CANON_W,
  height = CANON_H,
): CanonicalRaster {
  const n = width * height;
  const mask = new Uint8Array(n);
  const rArr = new Uint8Array(n);
  const gArr = new Uint8Array(n);
  const bArr = new Uint8Array(n);

  let inkCount = 0;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pIdx = y * width + x;
      const idx = pIdx * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const a = rgba[idx + 3];

      if (!isInkPixel(r, g, b, a)) continue;

      mask[pIdx] = 1;
      rArr[pIdx] = r;
      gArr[pIdx] = g;
      bArr[pIdx] = b;
      inkCount++;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  return {
    width,
    height,
    mask,
    r: rArr,
    g: gArr,
    b: bArr,
    inkCount,
    minX,
    maxX,
    minY,
    maxY,
  };
}

/**
 * Aspect-preserving full-canvas rasterization onto 160x120 canonical coordinate space.
 * Never crops to the drawing's ink bounding box.
 */
export function rasterizeCanvasToCanonical(
  source: HTMLCanvasElement,
  shiftX = 0,
  shiftY = 0,
): CanonicalRaster {
  const off = document.createElement('canvas');
  off.width = CANON_W;
  off.height = CANON_H;
  const ctx = off.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    return buildCanonicalRasterFromRgba(new Uint8ClampedArray(CANON_W * CANON_H * 4));
  }

  const srcW = Math.max(1, source.width);
  const srcH = Math.max(1, source.height);
  const fitScale = Math.min(CANON_W / srcW, CANON_H / srcH);
  const drawW = srcW * fitScale;
  const drawH = srcH * fitScale;
  const offsetX = (CANON_W - drawW) / 2 + shiftX;
  const offsetY = (CANON_H - drawH) / 2 + shiftY;

  ctx.clearRect(0, 0, CANON_W, CANON_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, srcW, srcH, offsetX, offsetY, drawW, drawH);

  const { data } = ctx.getImageData(0, 0, CANON_W, CANON_H);
  return buildCanonicalRasterFromRgba(data, CANON_W, CANON_H);
}

/**
 * 2-pass Chamfer Euclidean distance transform tracking both distance and nearest ink pixel index.
 */
function computeDistanceTransform(mask: Uint8Array, w: number, h: number): DistanceResult {
  const n = w * h;
  const dist = new Float32Array(n);
  const nearest = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    if (mask[i]) {
      dist[i] = 0;
      nearest[i] = i;
    } else {
      dist[i] = INF_DIST;
      nearest[i] = -1;
    }
  }

  const relax = (idx: number, neighborIdx: number, stepCost: number) => {
    const candidateDist = dist[neighborIdx] + stepCost;
    if (candidateDist < dist[idx]) {
      dist[idx] = candidateDist;
      nearest[idx] = nearest[neighborIdx];
    }
  };

  // Forward pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (dist[idx] === 0) continue;
      if (x > 0) relax(idx, idx - 1, 1);
      if (y > 0) relax(idx, idx - w, 1);
      if (x > 0 && y > 0) relax(idx, idx - w - 1, Math.SQRT2);
      if (x < w - 1 && y > 0) relax(idx, idx - w + 1, Math.SQRT2);
    }
  }

  // Backward pass
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const idx = y * w + x;
      if (dist[idx] === 0) continue;
      if (x < w - 1) relax(idx, idx + 1, 1);
      if (y < h - 1) relax(idx, idx + w, 1);
      if (x < w - 1 && y < h - 1) relax(idx, idx + w + 1, Math.SQRT2);
      if (x > 0 && y < h - 1) relax(idx, idx + w - 1, Math.SQRT2);
    }
  }

  return { dist, nearest };
}

function computeColorMatch(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const rgbDist = Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  // Tolerate minor ink/shade differences (e.g. #D63A2C vs #D91E19), reject mismatched colors
  if (rgbDist <= 44) return 1;
  if (rgbDist >= 145) return 0;
  return 1 - (rgbDist - 44) / (145 - 44);
}

function hasExactIdentity(a: CanonicalRaster, b: CanonicalRaster): boolean {
  if (a.inkCount !== b.inkCount || a.mask.length !== b.mask.length) return false;
  for (let i = 0; i < a.mask.length; i++) {
    if (a.mask[i] !== b.mask[i]) return false;
    if (a.mask[i]) {
      const rgbDiff = Math.abs(a.r[i] - b.r[i]) + Math.abs(a.g[i] - b.g[i]) + Math.abs(a.b[i] - b.b[i]);
      if (rgbDiff > 24) return false;
    }
  }
  return true;
}

/**
 * Shift a CanonicalRaster by (dx, dy) in canonical pixel space for micro-tremor evaluation.
 */
function shiftCanonicalRaster(src: CanonicalRaster, dx: number, dy: number): CanonicalRaster {
  if (dx === 0 && dy === 0) return src;
  const { width, height } = src;
  const n = width * height;
  const mask = new Uint8Array(n);
  const r = new Uint8Array(n);
  const g = new Uint8Array(n);
  const b = new Uint8Array(n);

  let inkCount = 0;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const sy = y - dy;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < width; x++) {
      const sx = x - dx;
      if (sx < 0 || sx >= width) continue;
      const sIdx = sy * width + sx;
      if (!src.mask[sIdx]) continue;

      const dIdx = y * width + x;
      mask[dIdx] = 1;
      r[dIdx] = src.r[sIdx];
      g[dIdx] = src.g[sIdx];
      b[dIdx] = src.b[sIdx];
      inkCount++;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  return { width, height, mask, r, g, b, inkCount, minX, maxX, minY, maxY };
}

function measureContourAndColor(
  cand: CanonicalRaster,
  ref: CanonicalRaster,
  refDt: DistanceResult,
) {
  const { width, height } = ref;
  const candDt = computeDistanceTransform(cand.mask, width, height);
  const invTwoSigmaSq = 1 / (2 * OUTLINE_SIGMA * OUTLINE_SIGMA);

  let precisionSum = 0;
  let colorPrecNum = 0;
  let colorPrecDen = 0;

  let recallSum = 0;
  let colorRecNum = 0;
  let colorRecDen = 0;

  for (let i = 0; i < ref.mask.length; i++) {
    if (cand.mask[i]) {
      const d = refDt.dist[i];
      const w = Math.exp(-(d * d) * invTwoSigmaSq);
      precisionSum += w;
      const nearIdx = refDt.nearest[i];
      if (w >= 0.08 && nearIdx >= 0) {
        const cMatch = computeColorMatch(
          cand.r[i],
          cand.g[i],
          cand.b[i],
          ref.r[nearIdx],
          ref.g[nearIdx],
          ref.b[nearIdx],
        );
        colorPrecNum += w * cMatch;
        colorPrecDen += w;
      }
    }

    if (ref.mask[i]) {
      const d = candDt.dist[i];
      const w = Math.exp(-(d * d) * invTwoSigmaSq);
      recallSum += w;
      const nearIdx = candDt.nearest[i];
      if (w >= 0.08 && nearIdx >= 0) {
        const cMatch = computeColorMatch(
          ref.r[i],
          ref.g[i],
          ref.b[i],
          cand.r[nearIdx],
          cand.g[nearIdx],
          cand.b[nearIdx],
        );
        colorRecNum += w * cMatch;
        colorRecDen += w;
      }
    }
  }

  // Overdraw penalty prevents dark fills or dense scribbles from inflating recall/precision
  const maxAllowedInk = ref.inkCount * 1.85;
  const overdrawFactor = cand.inkCount > maxAllowedInk ? maxAllowedInk / cand.inkCount : 1;

  const rawPrecision = cand.inkCount > 0 ? precisionSum / cand.inkCount : 0;
  const precision = rawPrecision * overdrawFactor;
  const recall = ref.inkCount > 0 ? recallSum / ref.inkCount : 0;
  const contourF1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  const colorPrec = colorPrecDen > 0 ? colorPrecNum / colorPrecDen : 0;
  const colorRec = colorRecDen > 0 ? colorRecNum / colorRecDen : 0;
  const colorF1 = colorPrec + colorRec > 0 ? (2 * colorPrec * colorRec) / (colorPrec + colorRec) : 0;

  return {
    rawPrecision,
    precision,
    recall,
    contourF1,
    colorF1,
  };
}

/**
 * Pure canonical evaluator shared by runtime canvas evaluation and regression tests.
 */
export function evaluateCanonicalPair(
  candBase: CanonicalRaster,
  ref: CanonicalRaster,
): SimilarityBreakdown {
  if (candBase.inkCount === 0 || ref.inkCount === 0) {
    return { total: 0, outline: 0, placement: 0, color: 0 };
  }

  // Tiny isolated tap / minimal stroke gate (canonical foreground coverage & extent, DPI-independent)
  const refSpanW = Math.max(1, ref.maxX - ref.minX + 1);
  const refSpanH = Math.max(1, ref.maxY - ref.minY + 1);
  const candSpanW = Math.max(0, candBase.maxX - candBase.minX + 1);
  const candSpanH = Math.max(0, candBase.maxY - candBase.minY + 1);

  const coverageRatio = candBase.inkCount / ref.inkCount;
  const refDiag = Math.hypot(refSpanW, refSpanH);
  const candDiag = Math.hypot(candSpanW, candSpanH);
  const extentRatio = Math.max(candDiag / refDiag, candSpanW / refSpanW, candSpanH / refSpanH);

  const minInkFloor = Math.max(18, Math.round(ref.inkCount * 0.08));
  if (candBase.inkCount < minInkFloor || (coverageRatio < 0.15 && extentRatio < 0.36)) {
    return { total: 0, outline: 0, placement: 0, color: 0 };
  }

  if (hasExactIdentity(candBase, ref)) {
    return { total: 100, outline: 60, placement: 25, color: 15 };
  }

  const refDt = computeDistanceTransform(ref.mask, ref.width, ref.height);
  const invTwoSigmaSq = 1 / (2 * OUTLINE_SIGMA * OUTLINE_SIGMA);

  // Unshifted canonical placement evaluation over coarse 5 x 4 zones weighted by matched ink
  const zoneCount = ZONE_COLS * ZONE_ROWS;
  const refZoneMass = new Float32Array(zoneCount);
  const candZoneMass = new Float32Array(zoneCount);
  const candMatchedZoneMass = new Float32Array(zoneCount);
  let unshiftedMatchedSum = 0;

  for (let y = 0; y < ref.height; y++) {
    const zy = Math.min(ZONE_ROWS - 1, Math.floor((y * ZONE_ROWS) / ref.height));
    for (let x = 0; x < ref.width; x++) {
      const i = y * ref.width + x;
      const zx = Math.min(ZONE_COLS - 1, Math.floor((x * ZONE_COLS) / ref.width));
      const z = zy * ZONE_COLS + zx;

      if (ref.mask[i]) {
        refZoneMass[z] += 1;
      }
      if (candBase.mask[i]) {
        candZoneMass[z] += 1;
        const d = refDt.dist[i];
        const w = Math.exp(-(d * d) * invTwoSigmaSq);
        candMatchedZoneMass[z] += w;
        unshiftedMatchedSum += w;
      }
    }
  }

  const baseMetrics = measureContourAndColor(candBase, ref, refDt);

  // Bounded micro hand-tremor alignment (+/-4px x +/-3px in 160x120) — never global stretch or distant snap
  const microShifts: Array<{ dx: number; dy: number; penalty: number }> = [
    { dx: 0, dy: 0, penalty: 1 },
    { dx: -4, dy: 0, penalty: 0.985 },
    { dx: 4, dy: 0, penalty: 0.985 },
    { dx: 0, dy: -3, penalty: 0.985 },
    { dx: 0, dy: 3, penalty: 0.985 },
    { dx: -4, dy: -3, penalty: 0.98 },
    { dx: 4, dy: 3, penalty: 0.98 },
    { dx: -4, dy: 3, penalty: 0.98 },
    { dx: 4, dy: -3, penalty: 0.98 },
  ];

  let bestMetrics = baseMetrics;
  let bestPenalty = 1;
  let bestComposite =
    Math.pow(baseMetrics.contourF1, 1.38) * (0.35 + 0.65 * Math.min(1, baseMetrics.precision / 0.55));

  for (let sIdx = 1; sIdx < microShifts.length; sIdx++) {
    const cfg = microShifts[sIdx];
    const shifted = shiftCanonicalRaster(candBase, cfg.dx, cfg.dy);
    if (shifted.inkCount === 0) continue;
    const m = measureContourAndColor(shifted, ref, refDt);
    const comp =
      Math.pow(m.contourF1, 1.38) * (0.35 + 0.65 * Math.min(1, m.precision / 0.55)) * cfg.penalty;
    if (comp > bestComposite) {
      bestComposite = comp;
      bestMetrics = m;
      bestPenalty = cfg.penalty;
    }
  }

  // Soft completeness & overdraw gate shared by placement and color so isolated blobs/fills cannot farm points
  const completenessGate = Math.pow(bestMetrics.contourF1, 0.85);
  const unshiftedPrecision =
    candBase.inkCount > 0 ? unshiftedMatchedSum / candBase.inkCount : 0;

  let zoneF1WeightedSum = 0;
  let extraEmptyInk = 0;
  for (let z = 0; z < zoneCount; z++) {
    const rM = refZoneMass[z];
    const cM = candZoneMass[z];
    const mM = candMatchedZoneMass[z];
    if (rM > 0) {
      const zRecall = Math.min(1, mM / rM);
      const zPrec = cM > 0 ? Math.min(1, mM / cM) : 0;
      const zF1 = zPrec + zRecall > 0 ? (2 * zPrec * zRecall) / (zPrec + zRecall) : 0;
      zoneF1WeightedSum += rM * zF1;
    } else if (cM > 0) {
      extraEmptyInk += cM;
    }
  }

  const maxAllowedInk = ref.inkCount * 1.85;
  const unshiftedOverdraw =
    candBase.inkCount > maxAllowedInk ? maxAllowedInk / candBase.inkCount : 1;

  const zoneScoreRaw = zoneF1WeightedSum / (ref.inkCount + 0.35 * extraEmptyInk);
  const placement01 = Math.max(
    0,
    Math.min(
      1,
      zoneScoreRaw *
        (0.45 + 0.55 * Math.min(1, unshiftedPrecision / 0.55)) *
        (0.45 + 0.55 * completenessGate) *
        unshiftedOverdraw,
    ),
  );

  const color01 = Math.max(
    0,
    Math.min(1, bestMetrics.colorF1 * completenessGate * bestPenalty),
  );

  const outline01 = Math.max(0, Math.min(1, bestComposite));

  let outline = Math.max(0, Math.min(60, Math.round(outline01 * 60)));
  const placement = Math.max(0, Math.min(25, Math.round(placement01 * 25)));
  const color = Math.max(0, Math.min(15, Math.round(color01 * 15)));
  let total = outline + placement + color;

  // Preserve strict 100 exclusively for exact canonical identity
  if (total >= 100) {
    outline = Math.max(0, outline - (total - 99));
    total = outline + placement + color;
  }

  return {
    total,
    outline,
    placement,
    color,
  };
}

/**
 * Compute deterministic rubric breakdown (0..100 total = outline/60 + placement/25 + color/15)
 * between a final candidate drawing canvas and the canonical reference drawing canvas.
 */
export function computeSimilarityBreakdown(
  candidateCanvas: HTMLCanvasElement,
  referenceCanvas: HTMLCanvasElement,
): SimilarityBreakdown {
  const ref = rasterizeCanvasToCanonical(referenceCanvas, 0, 0);
  const cand = rasterizeCanvasToCanonical(candidateCanvas, 0, 0);
  return evaluateCanonicalPair(cand, ref);
}

/**
 * Compute deterministic similarity score (0..100 integer) equal to rubric sum.
 */
export function computeSimilarityScore(
  candidateCanvas: HTMLCanvasElement,
  referenceCanvas: HTMLCanvasElement,
): number {
  return computeSimilarityBreakdown(candidateCanvas, referenceCanvas).total;
}
