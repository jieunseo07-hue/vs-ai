import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../data/topics';

export interface Point {
  x: number;
  y: number;
}

export interface StrokePath {
  points: Point[];
  color: string;
  width: number;
  /** Optional hint for longer pause after completing a major outline */
  isOutline?: boolean;
}

export interface PreparedStroke {
  stroke: StrokePath;
  cumLengths: number[];
  totalLength: number;
  startMs: number;
  drawEndMs: number;
  pauseEndMs: number;
}

export interface PreparedTimeline {
  items: PreparedStroke[];
  totalLength: number;
  durationMs: number;
}

export interface TimelineRenderState {
  tipPoint: Point | null;
  tipColor: string;
  isPaused: boolean;
  progress: number;
  isComplete: boolean;
}

/**
 * Draw a single smooth StrokePath onto a Canvas 2D context.
 */
export function drawStrokePath(
  ctx: CanvasRenderingContext2D,
  stroke: StrokePath,
  maxPoints?: number,
  partialEndPoint?: Point | null,
) {
  const count =
    maxPoints !== undefined
      ? Math.min(maxPoints, stroke.points.length)
      : stroke.points.length;
  if (count === 0 && !partialEndPoint) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.width;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;

  const pts = stroke.points.slice(0, count);
  if (partialEndPoint) {
    pts.push(partialEndPoint);
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export function renderStrokesToCanvas(
  canvas: HTMLCanvasElement,
  strokes: StrokePath[],
) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const s of strokes) {
    drawStrokePath(ctx, s);
  }
}

export function createOffscreenReferenceCanvas(strokes: StrokePath[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  renderStrokesToCanvas(canvas, strokes);
  return canvas;
}

/**
 * Prepare elapsed-time timeline normalized per stroke length with alternating
 * draw and nonuniform pen-up pause phases (~0.25s - 0.90s between strokes).
 * The last stroke finishes cleanly at `durationMs` (~29.8s).
 */
export function prepareStrokeTimeline(
  strokes: StrokePath[],
  durationMs: number,
  seed = 1,
): PreparedTimeline {
  const rng = createSeededRng(seed ^ 0x9e3779b9);

  const rawMeta = strokes.map((stroke) => {
    const cumLengths: number[] = [0];
    let strokeLen = 0;
    for (let i = 1; i < stroke.points.length; i++) {
      const dx = stroke.points[i].x - stroke.points[i - 1].x;
      const dy = stroke.points[i].y - stroke.points[i - 1].y;
      strokeLen += Math.hypot(dx, dy);
      cumLengths.push(strokeLen);
    }
    const effectiveLen = Math.max(strokeLen, 16);
    return { stroke, cumLengths, totalLength: effectiveLen };
  });

  const totalLength = Math.max(
    1,
    rawMeta.reduce((acc, m) => acc + m.totalLength, 0),
  );

  // Rescale pauses proportionally to durationMs (20s vs 30s baseline) while keeping natural rhythm
  const timeScale = Math.max(0.45, Math.min(1.5, durationMs / 29800));
  const rawPauses: number[] = [];
  for (let i = 0; i < rawMeta.length; i++) {
    if (i === rawMeta.length - 1) {
      rawPauses.push(0); // Last stroke finishes cleanly at durationMs
      continue;
    }
    const curPts = rawMeta[i].stroke.points;
    const nextPts = rawMeta[i + 1].stroke.points;
    const endPt = curPts[curPts.length - 1] ?? { x: 0, y: 0 };
    const nextStart = nextPts[0] ?? endPt;
    const jumpDist = Math.hypot(nextStart.x - endPt.x, nextStart.y - endPt.y);

    let basePause: number;
    if (rawMeta[i].stroke.isOutline || rawMeta[i].totalLength > 420) {
      // Longer pause to glance after finishing an outline
      basePause = (640 + rng() * 260) * timeScale;
    } else if (jumpDist < 95) {
      // Shorter pause at nearby features
      basePause = (250 + rng() * 170) * timeScale;
    } else if (jumpDist < 220) {
      basePause = (380 + rng() * 230) * timeScale;
    } else {
      basePause = (520 + rng() * 290) * timeScale;
    }
    rawPauses.push(basePause);
  }

  // Ensure pauses leave generous active drawing time (at least 66% of durationMs)
  const rawPauseSum = rawPauses.reduce((a, b) => a + b, 0);
  const maxPauseBudget = durationMs * 0.34;
  const pauseScale = rawPauseSum > maxPauseBudget ? maxPauseBudget / rawPauseSum : 1;
  const minPauseMs = Math.round(250 * timeScale);
  const pauses = rawPauses.map((p) => (p > 0 ? Math.max(minPauseMs, p * pauseScale) : 0));

  const totalPauseMs = pauses.reduce((a, b) => a + b, 0);
  const totalDrawMs = Math.max(1000, durationMs - totalPauseMs);

  let cursorMs = 0;
  const items: PreparedStroke[] = rawMeta.map((m, i) => {
    const drawDuration = (m.totalLength / totalLength) * totalDrawMs;
    const startMs = cursorMs;
    const drawEndMs = startMs + drawDuration;
    const pauseEndMs = drawEndMs + pauses[i];
    cursorMs = pauseEndMs;
    return {
      ...m,
      startMs,
      drawEndMs,
      pauseEndMs,
    };
  });

  return {
    items,
    totalLength,
    durationMs,
  };
}

/**
 * Smooth non-zero-start variable speed easing within each active stroke.
 */
function easeStrokeProgress(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  const smooth = c * c * (3 - 2 * c);
  return 0.55 * c + 0.45 * smooth;
}

/**
 * Render the rival's strokes up to `elapsedMs` with alternating draw/pause phases.
 * During a pause, the pencil stays lifted & stationary at the previous stroke's end.
 */
export function renderPartialTimeline(
  ctx: CanvasRenderingContext2D,
  timeline: PreparedTimeline,
  elapsedMs: number,
): TimelineRenderState {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const clampedMs = Math.max(0, elapsedMs);
  const progress = Math.min(1, clampedMs / timeline.durationMs);

  if (clampedMs <= 0 || timeline.items.length === 0) {
    return {
      tipPoint: null,
      tipColor: '#141413',
      isPaused: false,
      progress: 0,
      isComplete: false,
    };
  }

  if (clampedMs >= timeline.durationMs) {
    for (const item of timeline.items) {
      drawStrokePath(ctx, item.stroke);
    }
    return {
      tipPoint: null,
      tipColor: '#141413',
      isPaused: false,
      progress: 1,
      isComplete: true,
    };
  }

  let tipPoint: Point | null = null;
  let tipColor = '#141413';
  let isPaused = false;
  let completedLength = 0;

  for (const item of timeline.items) {
    if (clampedMs >= item.pauseEndMs) {
      // Completed stroke and its following pause
      drawStrokePath(ctx, item.stroke);
      completedLength += item.totalLength;
      tipPoint = item.stroke.points[item.stroke.points.length - 1] ?? null;
      tipColor = item.stroke.color;
    } else if (clampedMs >= item.drawEndMs) {
      // Pen-up pause phase right after completing this stroke: stationary at end point
      drawStrokePath(ctx, item.stroke);
      completedLength += item.totalLength;
      tipPoint = item.stroke.points[item.stroke.points.length - 1] ?? null;
      tipColor = item.stroke.color;
      isPaused = true;
      break;
    } else {
      // Active drawing phase inside this stroke
      const span = Math.max(1, item.drawEndMs - item.startMs);
      const rawU = (clampedMs - item.startMs) / span;
      const easedU = easeStrokeProgress(rawU);
      const localTarget = easedU * item.totalLength;
      completedLength += localTarget;

      const pts = item.stroke.points;
      const cum = item.cumLengths;

      if (pts.length <= 1) {
        drawStrokePath(ctx, item.stroke);
        tipPoint = pts[0] ?? null;
        tipColor = item.stroke.color;
        break;
      }

      let segIndex = 0;
      while (segIndex < cum.length - 1 && cum[segIndex + 1] < localTarget) {
        segIndex++;
      }

      const startLen = cum[segIndex];
      const endLen = cum[segIndex + 1] ?? startLen;
      const segSpan = Math.max(endLen - startLen, 0.0001);
      const t = Math.max(0, Math.min(1, (localTarget - startLen) / segSpan));

      const p0 = pts[segIndex];
      const p1 = pts[Math.min(segIndex + 1, pts.length - 1)];
      const interp: Point = {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
      };

      drawStrokePath(ctx, item.stroke, segIndex + 1, interp);
      tipPoint = interp;
      tipColor = item.stroke.color;
      isPaused = false;
      break;
    }
  }

  return {
    tipPoint,
    tipColor,
    isPaused,
    progress: Math.min(1, completedLength / timeline.totalLength),
    isComplete: false,
  };
}

/**
 * Deterministic PRNG (Mulberry32) for repeatable seeded AI rival variations.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sample points along a cubic Bezier curve so partial traveled length is smooth.
 */
export function sampleCubic(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  steps = 18,
): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x =
      u * u * u * p0.x +
      3 * u * u * t * p1.x +
      3 * u * t * t * p2.x +
      t * t * t * p3.x;
    const y =
      u * u * u * p0.y +
      3 * u * u * t * p1.y +
      3 * u * t * t * p2.y +
      t * t * t * p3.y;
    out.push({ x, y });
  }
  return out;
}

/**
 * Sample an ellipse / circle arc into smooth polyline points.
 */
export function sampleEllipseArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startRad: number,
  endRad: number,
  steps = 28,
): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = startRad + ((endRad - startRad) * i) / steps;
    out.push({
      x: cx + Math.cos(a) * rx,
      y: cy + Math.sin(a) * ry,
    });
  }
  return out;
}

/**
 * Sample a straight line segment into dense points for uniform drawing speed.
 */
export function sampleLine(p0: Point, p1: Point, steps = 12): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push({
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
    });
  }
  return out;
}

/**
 * Sample a hand-drawn slightly bowed line (coherent low-frequency bend, no pixel jitter).
 */
export function sampleBentLine(
  p0: Point,
  p1: Point,
  bendPx: number,
  steps = 14,
): Point[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arch = Math.sin(t * Math.PI) * bendPx;
    out.push({
      x: p0.x + dx * t + nx * arch,
      y: p0.y + dy * t + ny * arch,
    });
  }
  return out;
}

/**
 * Sample an intentionally hand-drawn uneven closed/semi-open loop with slight
 * radius irregularity, off-center harmonic distortion, and subtle overrun or gap.
 */
export function sampleHandLoop(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rng: () => number,
  opts?: {
    steps?: number;
    wobble?: number;
    overrunRad?: number;
    startRad?: number;
  },
): Point[] {
  const steps = opts?.steps ?? 26;
  const wobble = opts?.wobble ?? 0.1;
  const startRad = opts?.startRad ?? -Math.PI * 0.65 + (rng() - 0.5) * 0.5;
  const overrun = opts?.overrunRad ?? (rng() > 0.38 ? 0.15 : -0.14);
  const phase1 = rng() * Math.PI * 2;
  const phase2 = rng() * Math.PI * 2;
  const skewX = 1 + (rng() - 0.5) * 0.14;
  const skewY = 1 + (rng() - 0.5) * 0.14;

  const out: Point[] = [];
  const totalRad = Math.PI * 2 + overrun;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = startRad + totalRad * t;
    const rMod =
      1 +
      Math.sin(a * 2 + phase1) * wobble * 0.65 +
      Math.cos(a * 3 + phase2) * wobble * 0.45;
    out.push({
      x: cx + Math.cos(a) * rx * skewX * rMod,
      y: cy + Math.sin(a) * ry * skewY * rMod,
    });
  }
  return out;
}
