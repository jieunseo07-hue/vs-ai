import {
  createSeededRng,
  sampleBentLine,
  sampleCubic,
  sampleEllipseArc,
  sampleHandLoop,
  sampleLine,
  type Point,
  type StrokePath,
} from '../utils/strokeMath';

export type TopicId =
  | 'cat'
  | 'umbrella'
  | 'octopus'
  | 'rocket'
  | 'cactus'
  | 'bicycle'
  | 'strawberry'
  | 'donut'
  | 'icecream'
  | 'watermelon'
  | 'penguin'
  | 'rabbit'
  | 'whale'
  | 'snail'
  | 'camera'
  | 'headphone'
  | 'sneaker'
  | 'balloon';

export interface DoodleTopic {
  id: TopicId;
  number: string;
  title: string;
  referenceStrokes: StrokePath[];
  buildOpponentStrokes: (seed: number) => StrokePath[];
}

export const INK_COLORS = [
  { id: 'black', label: '먹물 검정', hex: '#141413' },
  { id: 'tomato', label: '토마토 빨강', hex: '#D91E19' },
  { id: 'cobalt', label: '코발트 파랑', hex: '#0751C5' },
  { id: 'ochre', label: '황토 노랑', hex: '#D39000' },
] as const;

export const ROUND_DURATION_SECONDS = 20;
export const ROUND_DURATION_MS = ROUND_DURATION_SECONDS * 1000;
export const COUNTDOWN_SECONDS = 3;
export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 720;

const INK = '#161513';
const TOMATO = '#D63A2C';
const COBALT = '#1B49C8';
const OCHRE = '#D8961C';

// Opponent permanent hand-drawn marker palette
const OPP_BLACK = '#141413';
const OPP_RED = '#D91E19';
const OPP_BLUE = '#0751C5';
const OPP_MUSTARD = '#D39000';

/**
 * Semantic feature-color map aligning every AI opponent feature with its shown reference:
 *  - cat:      face/ears/eyes/mouth/whiskers/body/tail = BLACK; nose/collar = RED; bell = MUSTARD
 *  - umbrella: canopy arch = RED; scalloped bottom/ribs/tip/handle = BLACK; raindashes = BLUE
 *  - octopus:  head arch = RED; eyes/smile/legs = BLACK; bubble rings = BLUE
 *  - rocket:   shell/base/stars = BLACK; nose band/fins = RED; window = BLUE; flame = MUSTARD
 *  - cactus:   trunk/arms/spines = BLACK; pot rim/base/flower bar = RED; flower loop = MUSTARD
 *  - bicycle:  wheels/handlebars/ground = BLACK; triangular frame/post/fork = BLUE; saddle/crank = RED
 */

/**
 * Apply coherent low-frequency freehand deviation (2-5% across long strokes, zero pixel jitter)
 * and bounded per-round composition offset/scale.
 */
function applyCoherentHandMotion(
  strokes: StrokePath[],
  rng: () => number,
): StrokePath[] {
  const dx = (rng() - 0.5) * 46;
  const dy = (rng() - 0.5) * 38;
  const sx = 0.91 + rng() * 0.16;
  const sy = 0.9 + rng() * 0.16;
  const rot = (rng() - 0.5) * 0.085;
  const cx = CANVAS_WIDTH / 2;
  const cy = CANVAS_HEIGHT / 2;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);

  return strokes.map((stroke) => {
    const pts = stroke.points;
    if (pts.length === 0) return stroke;

    // Estimate span of this stroke so deviation is proportional (2-5% of span)
    let minX = pts[0].x;
    let maxX = pts[0].x;
    let minY = pts[0].y;
    let maxY = pts[0].y;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const span = Math.max(45, Math.hypot(maxX - minX, maxY - minY));
    const bowAmpX = (rng() - 0.5) * span * 0.065;
    const bowAmpY = (rng() - 0.5) * span * 0.065;
    const waveFreq = 1 + rng() * 1.15;
    const wavePhase = rng() * Math.PI * 2;
    const localShiftX = (rng() - 0.5) * 14;
    const localShiftY = (rng() - 0.5) * 14;

    return {
      ...stroke,
      points: pts.map((p, idx) => {
        const u = pts.length > 1 ? idx / (pts.length - 1) : 0;
        const lowFreq = Math.sin(u * Math.PI * waveFreq + wavePhase);
        const envelope = Math.sin(u * Math.PI);
        const px = (p.x - cx) * sx + bowAmpX * lowFreq * (0.4 + 0.6 * envelope);
        const py = (p.y - cy) * sy + bowAmpY * lowFreq * (0.4 + 0.6 * envelope);
        const rx = px * cos - py * sin + cx + dx + localShiftX;
        const ry = px * sin + py * cos + cy + dy + localShiftY;
        return { x: rx, y: ry };
      }),
    };
  });
}

function buildCatReference(): StrokePath[] {
  return [
    // Head contour with ears
    {
      color: INK,
      width: 9,
      points: [
        ...sampleCubic({ x: 372, y: 230 }, { x: 356, y: 292 }, { x: 382, y: 342 }, { x: 480, y: 342 }),
        ...sampleCubic({ x: 480, y: 342 }, { x: 578, y: 342 }, { x: 604, y: 292 }, { x: 588, y: 230 }),
        ...sampleLine({ x: 588, y: 230 }, { x: 598, y: 132 }, 10),
        ...sampleLine({ x: 598, y: 132 }, { x: 526, y: 176 }, 10),
        ...sampleCubic({ x: 526, y: 176 }, { x: 496, y: 168 }, { x: 464, y: 168 }, { x: 434, y: 176 }, 10),
        ...sampleLine({ x: 434, y: 176 }, { x: 362, y: 132 }, 10),
        ...sampleLine({ x: 362, y: 132 }, { x: 372, y: 230 }, 10),
      ],
    },
    // Seated body
    {
      color: INK,
      width: 9,
      points: [
        ...sampleCubic({ x: 416, y: 334 }, { x: 364, y: 418 }, { x: 372, y: 528 }, { x: 406, y: 576 }),
        ...sampleLine({ x: 406, y: 576 }, { x: 554, y: 576 }, 14),
        ...sampleCubic({ x: 554, y: 576 }, { x: 588, y: 528 }, { x: 596, y: 418 }, { x: 544, y: 334 }),
      ],
    },
    // Curled tail on right
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 568, y: 548 }, { x: 696, y: 546 }, { x: 710, y: 418 }, { x: 650, y: 402 }, 22),
    },
    // Collar + bell
    {
      color: TOMATO,
      width: 9,
      points: sampleCubic({ x: 418, y: 344 }, { x: 454, y: 364 }, { x: 506, y: 364 }, { x: 542, y: 344 }, 14),
    },
    {
      color: OCHRE,
      width: 9,
      points: sampleEllipseArc(480, 374, 15, 15, 0, Math.PI * 2, 18),
    },
    // Eyes
    { color: INK, width: 9, points: sampleEllipseArc(436, 246, 10, 12, 0, Math.PI * 2, 16) },
    { color: INK, width: 9, points: sampleEllipseArc(524, 246, 10, 12, 0, Math.PI * 2, 16) },
    // Nose + mouth
    { color: TOMATO, width: 8, points: [...sampleLine({ x: 470, y: 272 }, { x: 490, y: 272 }, 6), ...sampleLine({ x: 490, y: 272 }, { x: 480, y: 286 }, 6), ...sampleLine({ x: 480, y: 286 }, { x: 470, y: 272 }, 6)] },
    { color: INK, width: 7, points: sampleCubic({ x: 454, y: 296 }, { x: 468, y: 310 }, { x: 478, y: 304 }, { x: 480, y: 290 }, 10) },
    { color: INK, width: 7, points: sampleCubic({ x: 480, y: 290 }, { x: 482, y: 304 }, { x: 492, y: 310 }, { x: 506, y: 296 }, 10) },
    // Whiskers
    { color: INK, width: 6, points: sampleLine({ x: 332, y: 256 }, { x: 392, y: 266 }, 8) },
    { color: INK, width: 6, points: sampleLine({ x: 326, y: 284 }, { x: 390, y: 284 }, 8) },
    { color: INK, width: 6, points: sampleLine({ x: 568, y: 266 }, { x: 628, y: 256 }, 8) },
    { color: INK, width: 6, points: sampleLine({ x: 570, y: 284 }, { x: 634, y: 284 }, 8) },
    // Front paws divide
    { color: INK, width: 7, points: sampleLine({ x: 454, y: 502 }, { x: 454, y: 574 }, 10) },
    { color: INK, width: 7, points: sampleLine({ x: 506, y: 502 }, { x: 506, y: 574 }, 10) },
  ];
}

function buildCatOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Owner marker style: oversized broad off-center face, uneven ears, compact body
  const faceCx = 472 + (rng() - 0.5) * 38;
  const faceCy = 248 + (rng() - 0.5) * 28;
  const faceRx = 166 + (rng() - 0.5) * 28;
  const faceRy = 94 + (rng() - 0.5) * 16;
  const leftEarTip = { x: faceCx - 144 + (rng() - 0.5) * 22, y: faceCy - 154 + (rng() - 0.5) * 24 };
  const rightEarTip = { x: faceCx + 132 + (rng() - 0.5) * 22, y: faceCy - 138 + (rng() - 0.5) * 24 };
  const eyeYOff = (rng() - 0.5) * 16;
  const bodyW = 68 + (rng() - 0.5) * 16;
  const bodyBotY = 532 + (rng() - 0.5) * 26;

  const raw: StrokePath[] = [
    // Oversized broad rounded face loop (flattened, off-center, partial overrun)
    {
      color: OPP_BLACK,
      width: 11,
      isOutline: true,
      points: sampleHandLoop(faceCx, faceCy, faceRx, faceRy, rng, {
        steps: 32,
        wobble: 0.08,
        overrunRad: 0.18,
        startRad: -Math.PI * 0.72,
      }),
    },
    // Two uneven triangular ears with open/overshoot joins
    {
      color: OPP_BLACK,
      width: 10,
      points: [
        ...sampleBentLine({ x: faceCx - 134, y: faceCy - 44 }, leftEarTip, -7, 10),
        ...sampleBentLine(leftEarTip, { x: faceCx - 48, y: faceCy - 86 }, 6, 10),
      ],
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: [
        ...sampleBentLine({ x: faceCx + 46, y: faceCy - 84 }, rightEarTip, -6, 10),
        ...sampleBentLine(rightEarTip, { x: faceCx + 134, y: faceCy - 40 }, 7, 10),
      ],
    },
    // Small outlined uneven eyes (distinct sizes & heights)
    {
      color: OPP_BLACK,
      width: 9,
      points: sampleHandLoop(faceCx - 54, faceCy - 10 + eyeYOff, 14, 16, rng, {
        steps: 16,
        wobble: 0.15,
        overrunRad: 0.22,
      }),
    },
    {
      color: OPP_BLACK,
      width: 9,
      points: sampleHandLoop(faceCx + 52, faceCy - 16 - eyeYOff * 0.65, 11, 11, rng, {
        steps: 16,
        wobble: 0.16,
        overrunRad: -0.15,
      }),
    },
    // Tiny red nose
    {
      color: OPP_RED,
      width: 9,
      points: sampleHandLoop(faceCx + 2, faceCy + 18, 9, 7, rng, {
        steps: 12,
        wobble: 0.16,
        overrunRad: 0.14,
      }),
    },
    // Asymmetric mouth ticks
    {
      color: OPP_BLACK,
      width: 7.5,
      points: sampleCubic(
        { x: faceCx - 26, y: faceCy + 36 },
        { x: faceCx - 12, y: faceCy + 54 },
        { x: faceCx - 1, y: faceCy + 44 },
        { x: faceCx + 2, y: faceCy + 30 },
        10,
      ),
    },
    {
      color: OPP_BLACK,
      width: 7.5,
      points: sampleCubic(
        { x: faceCx + 2, y: faceCy + 32 },
        { x: faceCx + 10, y: faceCy + 50 },
        { x: faceCx + 22, y: faceCy + 50 },
        { x: faceCx + 32, y: faceCy + 34 },
        10,
      ),
    },
    // Short black whiskers (differently spaced & wider)
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: faceCx - 196, y: faceCy - 12 }, { x: faceCx - 134, y: faceCy + 4 }, -4, 7) },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: faceCx - 200, y: faceCy + 24 }, { x: faceCx - 136, y: faceCy + 26 }, 3, 7) },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: faceCx + 134, y: faceCy + 2 }, { x: faceCx + 196, y: faceCy - 16 }, 4, 7) },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: faceCx + 136, y: faceCy + 26 }, { x: faceCx + 202, y: faceCy + 34 }, -3, 7) },
    // Compact seated outlined body (shorter & slightly narrower under oversized head)
    {
      color: OPP_BLACK,
      width: 10,
      isOutline: true,
      points: sampleCubic(
        { x: faceCx - bodyW + 14, y: faceCy + faceRy - 8 },
        { x: faceCx - bodyW - 18, y: faceCy + 158 },
        { x: faceCx - bodyW - 10, y: bodyBotY - 38 },
        { x: faceCx - bodyW + 10, y: bodyBotY },
        16,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: faceCx + bodyW - 14, y: faceCy + faceRy - 10 },
        { x: faceCx + bodyW + 20, y: faceCy + 162 },
        { x: faceCx + bodyW + 10, y: bodyBotY - 40 },
        { x: faceCx + bodyW - 10, y: bodyBotY - 5 },
        16,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleBentLine(
        { x: faceCx - bodyW + 6, y: bodyBotY },
        { x: faceCx + bodyW - 4, y: bodyBotY - 5 },
        4,
        12,
      ),
    },
    // Compact front paw dividers
    { color: OPP_BLACK, width: 7.5, points: sampleBentLine({ x: faceCx - 22, y: bodyBotY - 54 }, { x: faceCx - 25, y: bodyBotY + 3 }, 3, 8) },
    { color: OPP_BLACK, width: 7.5, points: sampleBentLine({ x: faceCx + 22, y: bodyBotY - 48 }, { x: faceCx + 25, y: bodyBotY - 3 }, -3, 8) },
    // Curved tail sweeping out wider/higher
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: faceCx + bodyW - 4, y: bodyBotY - 22 },
        { x: faceCx + bodyW + 148, y: bodyBotY + 6 },
        { x: faceCx + bodyW + 174, y: bodyBotY - 148 },
        { x: faceCx + bodyW + 112, y: bodyBotY - 182 - (rng() - 0.5) * 32 },
        20,
      ),
    },
    // Red collar + mustard loop bell
    {
      color: OPP_RED,
      width: 9.5,
      points: sampleCubic(
        { x: faceCx - 60, y: faceCy + faceRy - 8 },
        { x: faceCx - 22, y: faceCy + faceRy + 18 },
        { x: faceCx + 26, y: faceCy + faceRy + 14 },
        { x: faceCx + 62, y: faceCy + faceRy - 10 },
        14,
      ),
    },
    {
      color: OPP_MUSTARD,
      width: 9,
      points: sampleHandLoop(faceCx + 4, faceCy + faceRy + 26, 15, 14, rng, {
        steps: 16,
        wobble: 0.14,
        overrunRad: 0.2,
      }),
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildUmbrellaReference(): StrokePath[] {
  return [
    // Canopy top arch
    {
      color: TOMATO,
      width: 10,
      points: sampleCubic({ x: 252, y: 332 }, { x: 294, y: 148 }, { x: 666, y: 148 }, { x: 708, y: 332 }, 28),
    },
    // Scalloped bottom rim (4 arches)
    {
      color: INK,
      width: 9,
      points: [
        ...sampleCubic({ x: 252, y: 332 }, { x: 288, y: 304 }, { x: 334, y: 304 }, { x: 366, y: 332 }, 10),
        ...sampleCubic({ x: 366, y: 332 }, { x: 404, y: 304 }, { x: 444, y: 304 }, { x: 480, y: 332 }, 10),
        ...sampleCubic({ x: 480, y: 332 }, { x: 516, y: 304 }, { x: 556, y: 304 }, { x: 594, y: 332 }, 10),
        ...sampleCubic({ x: 594, y: 332 }, { x: 626, y: 304 }, { x: 672, y: 304 }, { x: 708, y: 332 }, 10),
      ],
    },
    // Canopy ribs
    { color: INK, width: 7, points: sampleCubic({ x: 480, y: 192 }, { x: 422, y: 226 }, { x: 386, y: 278 }, { x: 366, y: 332 }, 12) },
    { color: INK, width: 7, points: sampleLine({ x: 480, y: 192 }, { x: 480, y: 332 }, 10) },
    { color: INK, width: 7, points: sampleCubic({ x: 480, y: 192 }, { x: 538, y: 226 }, { x: 574, y: 278 }, { x: 594, y: 332 }, 12) },
    // Top tip + long handle + J hook
    { color: INK, width: 9, points: sampleLine({ x: 480, y: 150 }, { x: 480, y: 192 }, 6) },
    {
      color: INK,
      width: 10,
      points: [
        ...sampleLine({ x: 480, y: 332 }, { x: 480, y: 544 }, 14),
        ...sampleCubic({ x: 480, y: 544 }, { x: 480, y: 594 }, { x: 542, y: 594 }, { x: 542, y: 542 }, 14),
      ],
    },
    // Raindrops
    { color: COBALT, width: 7, points: sampleLine({ x: 220, y: 146 }, { x: 196, y: 212 }, 8) },
    { color: COBALT, width: 7, points: sampleLine({ x: 758, y: 164 }, { x: 734, y: 230 }, 8) },
    { color: COBALT, width: 7, points: sampleLine({ x: 256, y: 424 }, { x: 232, y: 490 }, 8) },
    { color: COBALT, width: 7, points: sampleLine({ x: 718, y: 410 }, { x: 694, y: 476 }, 8) },
  ];
}

function buildUmbrellaOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Natural tilted broad canopy with varied dome height & shifted/tilted handle
  const archSpan = 538 + (rng() - 0.5) * 48;
  const leftX = 472 - archSpan * (0.48 + (rng() - 0.5) * 0.06);
  const rightX = leftX + archSpan;
  const tiltY = (rng() - 0.5) * 38;
  const leftY = 368 + tiltY;
  const rightY = 342 - tiltY * 0.85;
  const crownX = (leftX + rightX) / 2 + (rng() - 0.5) * 48;
  const crownY = 228 + (rng() - 0.5) * 28; // Lower, wider canopy arch

  // Unevenly spaced scallop knots
  const s1 = leftX + archSpan * (0.22 + (rng() - 0.5) * 0.06);
  const s2 = leftX + archSpan * (0.53 + (rng() - 0.5) * 0.06);
  const s3 = leftX + archSpan * (0.79 + (rng() - 0.5) * 0.06);
  const stemBaseY = (leftY + rightY) / 2;
  const handleTilt = 18 + (rng() - 0.5) * 40;
  const hookBotY = 528 + (rng() - 0.5) * 28;

  const raw: StrokePath[] = [
    // Long red canopy arch (wider, slightly tilted hand curve)
    {
      color: OPP_RED,
      width: 11.5,
      isOutline: true,
      points: sampleCubic(
        { x: leftX - 10, y: leftY + 4 },
        { x: leftX + archSpan * 0.14, y: crownY - 42 },
        { x: rightX - archSpan * 0.18, y: crownY - 30 },
        { x: rightX + 10, y: rightY },
        30,
      ),
    },
    // Black irregular scalloped bottom
    {
      color: OPP_BLACK,
      width: 10,
      isOutline: true,
      points: [
        ...sampleCubic({ x: leftX - 4, y: leftY + 2 }, { x: (leftX + s1) / 2 - 14, y: leftY - 48 }, { x: (leftX + s1) / 2 + 16, y: leftY - 32 }, { x: s1, y: leftY * 0.72 + rightY * 0.28 + 6 }, 10),
        ...sampleCubic({ x: s1, y: leftY * 0.72 + rightY * 0.28 + 6 }, { x: (s1 + s2) / 2 - 14, y: stemBaseY - 52 }, { x: (s1 + s2) / 2 + 18, y: stemBaseY - 36 }, { x: s2, y: stemBaseY + 2 }, 10),
        ...sampleCubic({ x: s2, y: stemBaseY + 2 }, { x: (s2 + s3) / 2 - 14, y: rightY - 36 }, { x: (s2 + s3) / 2 + 14, y: rightY - 48 }, { x: s3, y: leftY * 0.25 + rightY * 0.75 + 6 }, 10),
        ...sampleCubic({ x: s3, y: leftY * 0.25 + rightY * 0.75 + 6 }, { x: (s3 + rightX) / 2 - 10, y: rightY - 40 }, { x: (s3 + rightX) / 2 + 14, y: rightY - 26 }, { x: rightX + 2, y: rightY + 2 }, 10),
      ],
    },
    // Two black rib strokes (meeting imperfectly near crown)
    {
      color: OPP_BLACK,
      width: 8.5,
      points: sampleCubic({ x: crownX - 5, y: crownY + 4 }, { x: crownX - 88, y: crownY + 52 }, { x: s1 + 18, y: leftY - 46 }, { x: s1 - 2, y: leftY * 0.72 + rightY * 0.28 + 8 }, 14),
    },
    {
      color: OPP_BLACK,
      width: 8.5,
      points: sampleCubic({ x: crownX + 6, y: crownY + 6 }, { x: crownX + 86, y: crownY + 46 }, { x: s3 - 14, y: rightY - 44 }, { x: s3 + 4, y: leftY * 0.25 + rightY * 0.75 + 6 }, 14),
    },
    // Short top tip
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleBentLine({ x: crownX - 6, y: crownY - 46 }, { x: crownX + 2, y: crownY + 4 }, 3, 6),
    },
    // Black J handle (shorter tilted stem + wide open hook)
    {
      color: OPP_BLACK,
      width: 10.5,
      points: [
        ...sampleBentLine({ x: s2 - 2, y: stemBaseY - 4 }, { x: s2 + handleTilt, y: hookBotY }, -8, 16),
        ...sampleCubic({ x: s2 + handleTilt, y: hookBotY }, { x: s2 + handleTilt - 2, y: hookBotY + 64 }, { x: s2 + handleTilt + 82, y: hookBotY + 58 }, { x: s2 + handleTilt + 78, y: hookBotY - 6 }, 14),
      ],
    },
    // Four small spaced blue raindashes in distinct outer positions
    { color: OPP_BLUE, width: 8, points: sampleBentLine({ x: leftX - 52, y: 122 + (rng() - 0.5) * 34 }, { x: leftX - 88, y: 184 }, 2, 7) },
    { color: OPP_BLUE, width: 8, points: sampleBentLine({ x: rightX + 62, y: 136 + (rng() - 0.5) * 34 }, { x: rightX + 26, y: 198 }, -2, 7) },
    { color: OPP_BLUE, width: 8, points: sampleBentLine({ x: leftX - 18, y: 468 + (rng() - 0.5) * 34 }, { x: leftX - 56, y: 534 }, 3, 7) },
    { color: OPP_BLUE, width: 8, points: sampleBentLine({ x: rightX + 34, y: 444 + (rng() - 0.5) * 34 }, { x: rightX - 2, y: 508 }, -2, 7) },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildOctopusReference(): StrokePath[] {
  return [
    // Bulbous head
    {
      color: TOMATO,
      width: 10,
      points: sampleCubic({ x: 374, y: 342 }, { x: 344, y: 164 }, { x: 616, y: 164 }, { x: 586, y: 342 }, 28),
    },
    // Eyes & smile
    { color: INK, width: 9, points: sampleEllipseArc(436, 266, 16, 18, 0, Math.PI * 2, 18) },
    { color: INK, width: 9, points: sampleEllipseArc(524, 266, 16, 18, 0, Math.PI * 2, 18) },
    { color: INK, width: 8, points: sampleCubic({ x: 452, y: 308 }, { x: 470, y: 326 }, { x: 490, y: 326 }, { x: 508, y: 308 }, 12) },
    // 6 wavy tentacles fanning symmetrically
    { color: INK, width: 9, points: sampleCubic({ x: 380, y: 344 }, { x: 298, y: 384 }, { x: 248, y: 448 }, { x: 278, y: 496 }, 18) },
    { color: INK, width: 9, points: sampleCubic({ x: 418, y: 356 }, { x: 368, y: 446 }, { x: 318, y: 532 }, { x: 358, y: 568 }, 18) },
    { color: INK, width: 9, points: sampleCubic({ x: 458, y: 360 }, { x: 442, y: 462 }, { x: 418, y: 544 }, { x: 446, y: 576 }, 18) },
    { color: INK, width: 9, points: sampleCubic({ x: 502, y: 360 }, { x: 518, y: 462 }, { x: 542, y: 544 }, { x: 514, y: 576 }, 18) },
    { color: INK, width: 9, points: sampleCubic({ x: 542, y: 356 }, { x: 592, y: 446 }, { x: 642, y: 532 }, { x: 602, y: 568 }, 18) },
    { color: INK, width: 9, points: sampleCubic({ x: 580, y: 344 }, { x: 662, y: 384 }, { x: 712, y: 448 }, { x: 682, y: 496 }, 18) },
    // Bubbles
    { color: COBALT, width: 6, points: sampleEllipseArc(252, 224, 16, 16, 0, Math.PI * 2, 16) },
    { color: COBALT, width: 6, points: sampleEllipseArc(284, 174, 10, 10, 0, Math.PI * 2, 14) },
    { color: COBALT, width: 6, points: sampleEllipseArc(710, 210, 14, 14, 0, Math.PI * 2, 16) },
  ];
}

function buildOctopusOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Broad squat dome head + lively varied curly tentacles
  const headW = 148 + (rng() - 0.5) * 24;
  const headCx = 480 + (rng() - 0.5) * 34;
  const headPeakY = 122 + (rng() - 0.5) * 26;
  const baseY = 304 + (rng() - 0.5) * 22;
  const eyeShiftY = (rng() - 0.5) * 18;

  const raw: StrokePath[] = [
    // RED broader dome head arch matching reference feature color
    {
      color: OPP_RED,
      width: 11.5,
      isOutline: true,
      points: sampleCubic(
        { x: headCx - headW, y: baseY + (rng() - 0.5) * 16 },
        { x: headCx - headW * 1.24, y: headPeakY - 10 },
        { x: headCx + headW * 1.18, y: headPeakY + (rng() - 0.5) * 24 },
        { x: headCx + headW + 8, y: baseY - 8 + (rng() - 0.5) * 16 },
        28,
      ),
    },
    // BLACK uneven hand-drawn eyes (matching reference black eyes)
    {
      color: OPP_BLACK,
      width: 9.5,
      points: sampleHandLoop(headCx - 54, baseY - 64 + eyeShiftY, 20, 22, rng, {
        steps: 18,
        wobble: 0.16,
        overrunRad: 0.22,
      }),
    },
    {
      color: OPP_BLACK,
      width: 9.5,
      points: sampleHandLoop(headCx + 52, baseY - 72 - eyeShiftY * 0.7, 15, 17, rng, {
        steps: 18,
        wobble: 0.16,
        overrunRad: -0.15,
      }),
    },
    // BLACK asymmetric smile
    {
      color: OPP_BLACK,
      width: 8.5,
      points: sampleCubic(
        { x: headCx - 38, y: baseY - 24 },
        { x: headCx - 12, y: baseY + 2 },
        { x: headCx + 20, y: baseY - 4 },
        { x: headCx + 42, y: baseY - 28 },
        12,
      ),
    },
    // BLACK 6 differently curled legs fanning wider with staggered curls & lengths
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: headCx - headW + 6, y: baseY + 2 },
        { x: 204, y: 318 },
        { x: 146, y: 408 },
        { x: 196 + (rng() - 0.5) * 34, y: 472 + (rng() - 0.5) * 34 },
        18,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: headCx - 90, y: baseY + 12 },
        { x: 288, y: 406 },
        { x: 236, y: 518 },
        { x: 288 + (rng() - 0.5) * 32, y: 568 + (rng() - 0.5) * 32 },
        18,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: headCx - 32, y: baseY + 16 },
        { x: 402, y: 416 },
        { x: 356, y: 526 },
        { x: 398 + (rng() - 0.5) * 32, y: 598 + (rng() - 0.5) * 30 },
        18,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: headCx + 28, y: baseY + 16 },
        { x: 566, y: 422 },
        { x: 618, y: 516 },
        { x: 572 + (rng() - 0.5) * 32, y: 586 + (rng() - 0.5) * 32 },
        18,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: headCx + 88, y: baseY + 8 },
        { x: 658, y: 392 },
        { x: 726, y: 492 },
        { x: 678 + (rng() - 0.5) * 34, y: 544 + (rng() - 0.5) * 34 },
        18,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: headCx + headW - 2, y: baseY - 4 },
        { x: 734, y: 314 },
        { x: 798, y: 392 },
        { x: 758 + (rng() - 0.5) * 34, y: 462 + (rng() - 0.5) * 34 },
        18,
      ),
    },
    // BLUE imperfect bubble rings (shifted outward)
    {
      color: OPP_BLUE,
      width: 7.5,
      points: sampleHandLoop(184 + (rng() - 0.5) * 28, 212 + (rng() - 0.5) * 28, 19, 17, rng, {
        steps: 16,
        wobble: 0.15,
        overrunRad: 0.2,
      }),
    },
    {
      color: OPP_BLUE,
      width: 7.5,
      points: sampleHandLoop(244 + (rng() - 0.5) * 24, 134 + (rng() - 0.5) * 24, 13, 12, rng, {
        steps: 14,
        wobble: 0.15,
        overrunRad: -0.15,
      }),
    },
    {
      color: OPP_BLUE,
      width: 7.5,
      points: sampleHandLoop(772 + (rng() - 0.5) * 28, 188 + (rng() - 0.5) * 28, 17, 15, rng, {
        steps: 16,
        wobble: 0.14,
        overrunRad: 0.18,
      }),
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildRocketReference(): StrokePath[] {
  return [
    // Rocket fuselage hull
    {
      color: INK,
      width: 9,
      points: [
        ...sampleCubic({ x: 480, y: 112 }, { x: 404, y: 214 }, { x: 396, y: 368 }, { x: 416, y: 476 }, 22),
        ...sampleLine({ x: 416, y: 476 }, { x: 544, y: 476 }, 12),
        ...sampleCubic({ x: 544, y: 476 }, { x: 564, y: 368 }, { x: 556, y: 214 }, { x: 480, y: 112 }, 22),
      ],
    },
    // Nosecone stripe
    { color: TOMATO, width: 9, points: sampleCubic({ x: 428, y: 214 }, { x: 462, y: 226 }, { x: 498, y: 226 }, { x: 532, y: 214 }, 12) },
    // Left & Right fins
    {
      color: TOMATO,
      width: 9,
      points: [
        ...sampleLine({ x: 408, y: 386 }, { x: 344, y: 476 }, 10),
        ...sampleLine({ x: 344, y: 476 }, { x: 416, y: 476 }, 8),
      ],
    },
    {
      color: TOMATO,
      width: 9,
      points: [
        ...sampleLine({ x: 552, y: 386 }, { x: 616, y: 476 }, 10),
        ...sampleLine({ x: 616, y: 476 }, { x: 544, y: 476 }, 8),
      ],
    },
    // Porthole window
    { color: COBALT, width: 9, points: sampleEllipseArc(480, 310, 40, 40, 0, Math.PI * 2, 24) },
    // Exhaust flames
    {
      color: OCHRE,
      width: 9,
      points: [
        ...sampleCubic({ x: 436, y: 492 }, { x: 422, y: 556 }, { x: 462, y: 592 }, { x: 480, y: 616 }, 14),
        ...sampleCubic({ x: 480, y: 616 }, { x: 498, y: 592 }, { x: 538, y: 556 }, { x: 524, y: 492 }, 14),
      ],
    },
    // Stars
    { color: INK, width: 6, points: sampleLine({ x: 256, y: 186 }, { x: 256, y: 226 }, 6) },
    { color: INK, width: 6, points: sampleLine({ x: 236, y: 206 }, { x: 276, y: 206 }, 6) },
    { color: INK, width: 6, points: sampleLine({ x: 706, y: 244 }, { x: 706, y: 284 }, 6) },
    { color: INK, width: 6, points: sampleLine({ x: 686, y: 264 }, { x: 726, y: 264 }, 6) },
  ];
}

function buildRocketOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Shorter chubbier upright shell + wider sweeping red fins + deeper flame
  const tipX = 488 + (rng() - 0.5) * 30;
  const baseCx = 468 + (rng() - 0.5) * 30;
  const tipY = 148 + (rng() - 0.5) * 22;
  const baseY = 446 + (rng() - 0.5) * 22;
  const halfBase = 98 + (rng() - 0.5) * 18;
  const leftFinOut = 98 + (rng() - 0.5) * 24;
  const rightFinOut = 96 + (rng() - 0.5) * 24;
  const bandY = 258 + (rng() - 0.5) * 20;

  const raw: StrokePath[] = [
    // Asymmetric upright black shell (shorter, stockier, tip overshoot, slanted base)
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: sampleCubic(
        { x: tipX + 6, y: tipY + 6 },
        { x: baseCx - halfBase - 14, y: 224 },
        { x: baseCx - halfBase - 24, y: 354 },
        { x: baseCx - halfBase + 6, y: baseY + 4 },
        22,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: sampleCubic(
        { x: tipX - 5, y: tipY },
        { x: baseCx + halfBase + 20, y: 232 },
        { x: baseCx + halfBase + 26, y: 350 },
        { x: baseCx + halfBase - 2, y: baseY - 2 },
        22,
      ),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleBentLine({ x: baseCx - halfBase + 4, y: baseY + 2 }, { x: baseCx + halfBase + 4, y: baseY - 2 }, 6, 12),
    },
    // Red horizontal band (shifted lower & subtly curved)
    {
      color: OPP_RED,
      width: 10,
      points: sampleCubic(
        { x: baseCx - halfBase + 12, y: bandY },
        { x: baseCx - 24, y: bandY + 14 },
        { x: baseCx + 26, y: bandY + 10 },
        { x: baseCx + halfBase - 10, y: bandY - 4 },
        12,
      ),
    },
    // Wider uneven red fins sweeping past base
    {
      color: OPP_RED,
      width: 10,
      points: [
        ...sampleBentLine({ x: baseCx - halfBase - 6, y: baseY - 94 }, { x: baseCx - halfBase - leftFinOut, y: baseY + 22 }, -6, 10),
        ...sampleBentLine({ x: baseCx - halfBase - leftFinOut, y: baseY + 22 }, { x: baseCx - halfBase + 8, y: baseY + 16 }, 4, 8),
      ],
    },
    {
      color: OPP_RED,
      width: 10,
      points: [
        ...sampleBentLine({ x: baseCx + halfBase + 6, y: baseY - 80 }, { x: baseCx + halfBase + rightFinOut, y: baseY + 14 }, 6, 10),
        ...sampleBentLine({ x: baseCx + halfBase + rightFinOut, y: baseY + 14 }, { x: baseCx + halfBase - 6, y: baseY + 10 }, -4, 8),
      ],
    },
    // Blue uneven loop window
    {
      color: OPP_BLUE,
      width: 9.5,
      points: sampleHandLoop(baseCx + (rng() - 0.5) * 20, 344 + (rng() - 0.5) * 20, 34, 31, rng, {
        steps: 24,
        wobble: 0.14,
        overrunRad: 0.2,
      }),
    },
    // Mustard elongated narrow U-flame
    {
      color: OPP_MUSTARD,
      width: 10,
      points: [
        ...sampleCubic(
          { x: baseCx - 38, y: baseY + 14 },
          { x: baseCx - 52, y: baseY + 128 },
          { x: baseCx - 10, y: baseY + 194 },
          { x: baseCx + 8 + (rng() - 0.5) * 28, y: baseY + 188 },
          14,
        ),
        ...sampleCubic(
          { x: baseCx + 8, y: baseY + 188 },
          { x: baseCx + 38, y: baseY + 178 },
          { x: baseCx + 50, y: baseY + 116 },
          { x: baseCx + 38, y: baseY + 12 },
          14,
        ),
      ],
    },
    // Sparse hand-drawn black plus/star marks spaced further outward
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: 192, y: 146 }, { x: 188, y: 188 }, 2, 5) },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: 170, y: 168 }, { x: 214, y: 164 }, -2, 5) },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: 762, y: 204 }, { x: 759, y: 244 }, -2, 5) },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: 740, y: 224 }, { x: 782, y: 220 }, 2, 5) },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildCactusReference(): StrokePath[] {
  return [
    // Pot rim & trapezoid base
    {
      color: TOMATO,
      width: 9,
      points: [
        ...sampleLine({ x: 356, y: 444 }, { x: 604, y: 444 }, 14),
        ...sampleLine({ x: 604, y: 444 }, { x: 594, y: 478 }, 6),
        ...sampleLine({ x: 594, y: 478 }, { x: 366, y: 478 }, 14),
        ...sampleLine({ x: 366, y: 478 }, { x: 356, y: 444 }, 6),
      ],
    },
    {
      color: TOMATO,
      width: 9,
      points: [
        ...sampleLine({ x: 378, y: 478 }, { x: 404, y: 604 }, 10),
        ...sampleLine({ x: 404, y: 604 }, { x: 556, y: 604 }, 10),
        ...sampleLine({ x: 556, y: 604 }, { x: 582, y: 478 }, 10),
      ],
    },
    // Main trunk
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 434, y: 444 }, { x: 426, y: 204 }, { x: 534, y: 204 }, { x: 526, y: 444 }, 28),
    },
    // Left arm
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 432, y: 344 }, { x: 328, y: 346 }, { x: 326, y: 236 }, { x: 366, y: 236 }, 18),
    },
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 366, y: 236 }, { x: 392, y: 236 }, { x: 386, y: 304 }, { x: 432, y: 306 }, 14),
    },
    // Right arm
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 528, y: 366 }, { x: 632, y: 366 }, { x: 632, y: 266 }, { x: 594, y: 266 }, 18),
    },
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 594, y: 266 }, { x: 568, y: 266 }, { x: 574, y: 326 }, { x: 528, y: 326 }, 14),
    },
    // Flower on top
    { color: OCHRE, width: 9, points: sampleEllipseArc(480, 176, 18, 18, 0, Math.PI * 2, 18) },
    { color: TOMATO, width: 7, points: sampleLine({ x: 454, y: 170 }, { x: 506, y: 170 }, 8) },
    // Spines
    { color: INK, width: 5, points: sampleLine({ x: 480, y: 248 }, { x: 480, y: 278 }, 5) },
    { color: INK, width: 5, points: sampleLine({ x: 480, y: 318 }, { x: 480, y: 348 }, 5) },
    { color: INK, width: 5, points: sampleLine({ x: 480, y: 386 }, { x: 480, y: 416 }, 5) },
  ];
}

function buildCactusOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Chubbier saguaro trunk, staggered high/low arms, shallow wide red pot
  const trunkLean = (rng() - 0.5) * 34;
  const trunkHalfW = 72 + (rng() - 0.5) * 14;
  const rimY = 486 + (rng() - 0.5) * 18;
  const potBotY = 606 + (rng() - 0.5) * 20;
  const potHalfW = 166 + (rng() - 0.5) * 24;
  const leftArmTop = 294 + (rng() - 0.5) * 28;
  const rightArmTop = 212 + (rng() - 0.5) * 28;
  const leftArmOut = 264 + (rng() - 0.5) * 22;
  const rightArmOut = 696 + (rng() - 0.5) * 22;

  const raw: StrokePath[] = [
    // Chubbier leaning black trunk outline
    {
      color: OPP_BLACK,
      width: 11,
      isOutline: true,
      points: sampleCubic(
        { x: 480 - trunkHalfW, y: rimY },
        { x: 480 - trunkHalfW - 14 + trunkLean, y: 146 },
        { x: 480 + trunkHalfW + 14 + trunkLean, y: 152 },
        { x: 480 + trunkHalfW, y: rimY - 4 },
        28,
      ),
    },
    // Left arm (lower & wider reach)
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: 480 - trunkHalfW - 2, y: 394 }, { x: leftArmOut - 8, y: 400 }, { x: leftArmOut - 8, y: leftArmTop }, { x: leftArmOut + 50, y: leftArmTop }, 18),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: leftArmOut + 50, y: leftArmTop }, { x: leftArmOut + 82, y: leftArmTop + 6 }, { x: leftArmOut + 74, y: 352 }, { x: 480 - trunkHalfW + 2, y: 354 }, 14),
    },
    // Right arm (higher & wider reach)
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: 480 + trunkHalfW + 2, y: 326 }, { x: rightArmOut + 8, y: 326 }, { x: rightArmOut + 8, y: rightArmTop }, { x: rightArmOut - 48, y: rightArmTop }, 18),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: rightArmOut - 48, y: rightArmTop }, { x: rightArmOut - 78, y: rightArmTop + 6 }, { x: rightArmOut - 70, y: 282 }, { x: 480 + trunkHalfW - 2, y: 280 }, 14),
    },
    // RED wider shorter pot rim & trapezoid base (matching corners)
    {
      color: OPP_RED,
      width: 10,
      isOutline: true,
      points: [
        ...sampleBentLine({ x: 480 - potHalfW, y: rimY + 2 }, { x: 480 + potHalfW, y: rimY - 4 }, -4, 14),
        ...sampleBentLine({ x: 480 + potHalfW, y: rimY - 4 }, { x: 480 + potHalfW - 14, y: rimY + 34 }, 2, 6),
        ...sampleBentLine({ x: 480 + potHalfW - 14, y: rimY + 34 }, { x: 480 - potHalfW + 14, y: rimY + 38 }, 4, 14),
        ...sampleBentLine({ x: 480 - potHalfW + 14, y: rimY + 38 }, { x: 480 - potHalfW + 4, y: rimY + 4 }, -2, 6),
      ],
    },
    {
      color: OPP_RED,
      width: 10,
      points: [
        ...sampleBentLine({ x: 480 - potHalfW + 28, y: rimY + 40 }, { x: 480 - potHalfW + 72, y: potBotY }, 4, 10),
        ...sampleBentLine({ x: 480 - potHalfW + 72, y: potBotY }, { x: 480 + potHalfW - 70, y: potBotY + 4 }, -5, 10),
        ...sampleBentLine({ x: 480 + potHalfW - 70, y: potBotY + 4 }, { x: 480 + potHalfW - 26, y: rimY + 36 }, 4, 10),
      ],
    },
    // MUSTARD flower loop + RED petal line (larger & higher on top)
    {
      color: OPP_MUSTARD,
      width: 9.5,
      points: sampleHandLoop(480 + trunkLean * 0.78, 124, 25, 21, rng, {
        steps: 16,
        wobble: 0.14,
        overrunRad: 0.18,
      }),
    },
    {
      color: OPP_RED,
      width: 8,
      points: sampleBentLine({ x: 442 + trunkLean * 0.78, y: 118 }, { x: 518 + trunkLean * 0.78, y: 124 }, -3, 7),
    },
    // Short black spine ticks (uneven spacing)
    { color: OPP_BLACK, width: 6.5, points: sampleBentLine({ x: 476 + trunkLean * 0.45, y: 204 }, { x: 479 + trunkLean * 0.45, y: 238 }, 2, 5) },
    { color: OPP_BLACK, width: 6.5, points: sampleBentLine({ x: 484 + trunkLean * 0.25, y: 296 }, { x: 480 + trunkLean * 0.25, y: 332 }, -2, 5) },
    { color: OPP_BLACK, width: 6.5, points: sampleBentLine({ x: 477, y: 398 }, { x: 481, y: 434 }, 2, 5) },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildBicycleReference(): StrokePath[] {
  return [
    // Rear & front wheels
    { color: INK, width: 9, points: sampleEllipseArc(282, 466, 98, 98, 0, Math.PI * 2, 32) },
    { color: INK, width: 9, points: sampleEllipseArc(678, 466, 98, 98, 0, Math.PI * 2, 32) },
    // Diamond frame
    {
      color: COBALT,
      width: 9,
      points: [
        ...sampleLine({ x: 282, y: 466 }, { x: 438, y: 466 }, 12),
        ...sampleLine({ x: 438, y: 466 }, { x: 598, y: 314 }, 14),
        ...sampleLine({ x: 598, y: 314 }, { x: 386, y: 314 }, 14),
        ...sampleLine({ x: 386, y: 314 }, { x: 282, y: 466 }, 14),
      ],
    },
    // Seat post & fork
    { color: COBALT, width: 9, points: sampleLine({ x: 438, y: 466 }, { x: 368, y: 266 }, 14) },
    { color: COBALT, width: 9, points: sampleLine({ x: 586, y: 256 }, { x: 678, y: 466 }, 16) },
    // Saddle
    { color: TOMATO, width: 10, points: sampleLine({ x: 330, y: 264 }, { x: 406, y: 264 }, 10) },
    // Handlebars
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 560, y: 254 }, { x: 616, y: 244 }, { x: 644, y: 262 }, { x: 618, y: 292 }, 14),
    },
    // Pedal crank
    { color: OCHRE, width: 8, points: sampleEllipseArc(438, 466, 22, 22, 0, Math.PI * 2, 16) },
    // Ground line
    { color: INK, width: 6, points: sampleLine({ x: 140, y: 578 }, { x: 820, y: 578 }, 18) },
  ];
}

function buildBicycleOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Distinct compact/tall proportions: smaller uneven wheels, higher crank, sloped frame
  const rearHub = { x: 224 + (rng() - 0.5) * 26, y: 498 + (rng() - 0.5) * 18 };
  const frontHub = { x: 734 + (rng() - 0.5) * 26, y: 490 + (rng() - 0.5) * 18 };
  const rearR = 68 + (rng() - 0.5) * 10;
  const frontR = 74 + (rng() - 0.5) * 10;
  const crank = { x: 462 + (rng() - 0.5) * 26, y: 446 + (rng() - 0.5) * 16 };
  const topLeft = { x: 342 + (rng() - 0.5) * 22, y: 266 + (rng() - 0.5) * 18 };
  const topRight = { x: 646 + (rng() - 0.5) * 22, y: 246 + (rng() - 0.5) * 18 };
  const saddleY = 216 + (rng() - 0.5) * 18;
  const barTopY = 196 + (rng() - 0.5) * 18;

  const raw: StrokePath[] = [
    // Two intentionally hand-drawn uneven black wheel loops
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: sampleHandLoop(rearHub.x, rearHub.y, rearR + 5, rearR - 4, rng, {
        steps: 32,
        wobble: 0.12,
        overrunRad: 0.22,
      }),
    },
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: sampleHandLoop(frontHub.x, frontHub.y, frontR - 4, frontR + 5, rng, {
        steps: 32,
        wobble: 0.12,
        overrunRad: -0.16,
      }),
    },
    // Connected blue triangular frame (wider wheelbase & higher crank/top tube)
    {
      color: OPP_BLUE,
      width: 10,
      isOutline: true,
      points: [
        ...sampleBentLine(rearHub, crank, 5, 12),
        ...sampleBentLine(crank, topRight, -6, 14),
        ...sampleBentLine(topRight, topLeft, 5, 14),
        ...sampleBentLine(topLeft, rearHub, -5, 14),
      ],
    },
    // Seat post & front fork
    {
      color: OPP_BLUE,
      width: 10,
      points: sampleBentLine(crank, { x: topLeft.x - 16, y: saddleY }, 5, 14),
    },
    {
      color: OPP_BLUE,
      width: 10,
      points: sampleBentLine({ x: topRight.x - 14, y: barTopY }, frontHub, -5, 16),
    },
    // Red saddle & red crank circle
    {
      color: OPP_RED,
      width: 11,
      points: sampleBentLine({ x: topLeft.x - 62, y: saddleY + 2 }, { x: topLeft.x + 32, y: saddleY - 4 }, -3, 10),
    },
    {
      color: OPP_RED,
      width: 9,
      points: sampleHandLoop(crank.x, crank.y, 26, 22, rng, {
        steps: 18,
        wobble: 0.14,
        overrunRad: 0.2,
      }),
    },
    // Black curved handlebars
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic(
        { x: topRight.x - 40, y: barTopY },
        { x: topRight.x + 28, y: barTopY - 22 },
        { x: topRight.x + 64, y: barTopY + 10 },
        { x: topRight.x + 28, y: barTopY + 46 },
        14,
      ),
    },
    // Ground line (matching lower smaller wheels)
    {
      color: OPP_BLACK,
      width: 7,
      points: sampleBentLine({ x: 154, y: 586 }, { x: 804, y: 580 }, 5, 18),
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

/* ============================================================================
 * 12 NEW TOPICS (07..18): Simple 20-second silhouettes + cohesive marker style
 * ========================================================================== */

function buildStrawberryReference(): StrokePath[] {
  return [
    // Plump heart-triangle berry body
    {
      color: TOMATO,
      width: 10,
      points: [
        ...sampleCubic({ x: 480, y: 214 }, { x: 326, y: 210 }, { x: 318, y: 392 }, { x: 480, y: 584 }, 26),
        ...sampleCubic({ x: 480, y: 584 }, { x: 642, y: 392 }, { x: 634, y: 210 }, { x: 480, y: 214 }, 26),
      ],
    },
    // Leafy calyx crown on top
    {
      color: INK,
      width: 9,
      points: [
        ...sampleLine({ x: 368, y: 218 }, { x: 416, y: 174 }, 10),
        ...sampleLine({ x: 416, y: 174 }, { x: 448, y: 216 }, 8),
        ...sampleLine({ x: 448, y: 216 }, { x: 480, y: 162 }, 8),
        ...sampleLine({ x: 480, y: 162 }, { x: 512, y: 216 }, 8),
        ...sampleLine({ x: 512, y: 216 }, { x: 544, y: 174 }, 8),
        ...sampleLine({ x: 544, y: 174 }, { x: 592, y: 218 }, 10),
      ],
    },
    // Top stem
    {
      color: INK,
      width: 9,
      points: sampleCubic({ x: 480, y: 162 }, { x: 478, y: 130 }, { x: 494, y: 112 }, { x: 512, y: 108 }, 10),
    },
    // Seeds inside berry
    { color: OCHRE, width: 7, points: sampleLine({ x: 418, y: 292 }, { x: 422, y: 318 }, 6) },
    { color: OCHRE, width: 7, points: sampleLine({ x: 542, y: 292 }, { x: 538, y: 318 }, 6) },
    { color: OCHRE, width: 7, points: sampleLine({ x: 480, y: 332 }, { x: 480, y: 360 }, 6) },
    { color: OCHRE, width: 7, points: sampleLine({ x: 432, y: 404 }, { x: 438, y: 432 }, 6) },
    { color: OCHRE, width: 7, points: sampleLine({ x: 528, y: 404 }, { x: 522, y: 432 }, 6) },
    { color: OCHRE, width: 7, points: sampleLine({ x: 480, y: 474 }, { x: 480, y: 502 }, 6) },
  ];
}

function buildStrawberryOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Tilted plumper or taller off-center berry with simpler 3-leaf crown & 4 seeds
  const cx = 480 + (rng() - 0.5) * 92;
  const topY = 248 + (rng() - 0.5) * 44;
  const tipY = 548 + (rng() - 0.5) * 40;
  const squat = rng() > 0.45;
  const halfW = (squat ? 218 : 136) + (rng() - 0.5) * 24;
  const tipShift = (rng() > 0.5 ? 1 : -1) * (24 + rng() * 26);
  const stemDir = rng() > 0.5 ? 1 : -1;

  const raw: StrokePath[] = [
    {
      color: OPP_RED,
      width: 11,
      isOutline: true,
      points: sampleCubic(
        { x: cx - 18, y: topY + 18 },
        { x: cx - halfW - 26, y: topY - 12 },
        { x: cx - halfW * 0.88, y: (topY + tipY) * 0.6 },
        { x: cx + tipShift - 8, y: tipY },
        24,
      ),
    },
    {
      color: OPP_RED,
      width: 11,
      isOutline: true,
      points: sampleCubic(
        { x: cx + tipShift + 6, y: tipY - 6 },
        { x: cx + halfW * 0.92, y: (topY + tipY) * 0.52 },
        { x: cx + halfW + 20, y: topY - 6 },
        { x: cx + 22, y: topY + 18 },
        24,
      ),
    },
    // Simpler 3-spike hand-drawn leafy crown
    {
      color: OPP_BLACK,
      width: 9.5,
      isOutline: true,
      points: [
        ...sampleBentLine({ x: cx - halfW * 0.66, y: topY + 20 }, { x: cx - 54, y: topY - 46 }, -6, 8),
        ...sampleBentLine({ x: cx - 54, y: topY - 46 }, { x: cx - 8, y: topY + 8 }, 5, 7),
        ...sampleBentLine({ x: cx - 8, y: topY + 8 }, { x: cx + 26, y: topY - 58 }, -5, 8),
        ...sampleBentLine({ x: cx + 26, y: topY - 58 }, { x: cx + halfW * 0.64, y: topY + 18 }, 6, 8),
      ],
    },
    {
      color: OPP_BLACK,
      width: 9,
      points: sampleCubic(
        { x: cx + 22, y: topY - 54 },
        { x: cx + 12 * stemDir, y: topY - 94 },
        { x: cx + 38 * stemDir, y: topY - 114 },
        { x: cx + 60 * stemDir, y: topY - 102 },
        10,
      ),
    },
    { color: OPP_MUSTARD, width: 8, points: sampleBentLine({ x: cx - 68, y: topY + 94 }, { x: cx - 54, y: topY + 124 }, 3, 6) },
    { color: OPP_MUSTARD, width: 8, points: sampleBentLine({ x: cx + 62, y: topY + 84 }, { x: cx + 52, y: topY + 114 }, -3, 6) },
    { color: OPP_MUSTARD, width: 8, points: sampleBentLine({ x: cx - 6, y: topY + 148 }, { x: cx + 10, y: topY + 178 }, 2, 6) },
    { color: OPP_MUSTARD, width: 8, points: sampleBentLine({ x: cx + tipShift * 0.4 - 18, y: tipY - 96 }, { x: cx + tipShift * 0.4 - 8, y: tipY - 64 }, -3, 6) },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildDonutReference(): StrokePath[] {
  return [
    // Outer ring
    { color: INK, width: 10, points: sampleEllipseArc(480, 360, 212, 198, 0, Math.PI * 2, 36) },
    // Center hole
    { color: INK, width: 9, points: sampleEllipseArc(480, 360, 72, 66, 0, Math.PI * 2, 24) },
    // Wavy icing glaze line across middle
    {
      color: TOMATO,
      width: 9,
      points: [
        ...sampleCubic({ x: 274, y: 342 }, { x: 306, y: 404 }, { x: 356, y: 404 }, { x: 382, y: 356 }, 14),
        ...sampleCubic({ x: 382, y: 356 }, { x: 396, y: 398 }, { x: 422, y: 432 }, { x: 468, y: 426 }, 12),
        ...sampleCubic({ x: 468, y: 426 }, { x: 526, y: 432 }, { x: 562, y: 392 }, { x: 582, y: 354 }, 12),
        ...sampleCubic({ x: 582, y: 354 }, { x: 616, y: 406 }, { x: 658, y: 396 }, { x: 686, y: 336 }, 14),
      ],
    },
    // Playful sprinkles on upper half
    { color: COBALT, width: 7, points: sampleLine({ x: 374, y: 244 }, { x: 404, y: 226 }, 6) },
    { color: OCHRE, width: 7, points: sampleLine({ x: 468, y: 204 }, { x: 502, y: 210 }, 6) },
    { color: COBALT, width: 7, points: sampleLine({ x: 558, y: 230 }, { x: 586, y: 254 }, 6) },
    { color: OCHRE, width: 7, points: sampleLine({ x: 326, y: 314 }, { x: 354, y: 296 }, 6) },
    { color: COBALT, width: 7, points: sampleLine({ x: 608, y: 296 }, { x: 636, y: 316 }, 6) },
  ];
}

function buildDonutOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  const cx = 480 + (rng() - 0.5) * 74;
  const cy = 368 + (rng() - 0.5) * 56;
  const outerRx = 188 + (rng() - 0.5) * 44;
  const outerRy = 154 + (rng() - 0.5) * 32;
  const holeRx = 56 + (rng() - 0.5) * 20;
  const holeRy = 46 + (rng() - 0.5) * 16;

  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 11,
      isOutline: true,
      points: sampleHandLoop(cx, cy, outerRx, outerRy, rng, {
        steps: 34,
        wobble: 0.12,
        overrunRad: 0.22,
      }),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleHandLoop(cx + (rng() - 0.5) * 28, cy - 6 + (rng() - 0.5) * 24, holeRx, holeRy, rng, {
        steps: 22,
        wobble: 0.15,
        overrunRad: -0.22,
      }),
    },
    // Imperfect 2-to-3 dip icing line stopping slightly short of outer wall
    {
      color: OPP_RED,
      width: 10.5,
      isOutline: true,
      points: [
        ...sampleCubic({ x: cx - outerRx + 24, y: cy - 18 }, { x: cx - outerRx * 0.65, y: cy + 52 }, { x: cx - outerRx * 0.42, y: cy + 48 }, { x: cx - outerRx * 0.28, y: cy - 8 }, 12),
        ...sampleCubic({ x: cx - outerRx * 0.28, y: cy - 8 }, { x: cx - 34, y: cy + 68 }, { x: cx + 48, y: cy + 64 }, { x: cx + outerRx * 0.34, y: cy - 14 }, 16),
        ...sampleCubic({ x: cx + outerRx * 0.34, y: cy - 14 }, { x: cx + outerRx * 0.56, y: cy + 44 }, { x: cx + outerRx * 0.78, y: cy + 36 }, { x: cx + outerRx - 20, y: cy - 22 }, 12),
      ],
    },
    { color: OPP_BLUE, width: 8, points: sampleBentLine({ x: cx - 108, y: cy - 78 }, { x: cx - 74, y: cy - 98 }, 3, 6) },
    { color: OPP_MUSTARD, width: 8, points: sampleBentLine({ x: cx - 14, y: cy - 114 }, { x: cx + 22, y: cy - 104 }, -3, 6) },
    { color: OPP_BLUE, width: 8, points: sampleBentLine({ x: cx + 76, y: cy - 92 }, { x: cx + 108, y: cy - 68 }, 2, 6) },
    { color: OPP_MUSTARD, width: 8, points: sampleBentLine({ x: cx - 142, y: cy - 32 }, { x: cx - 112, y: cy - 52 }, -2, 6) },
    ...(rng() > 0.4
      ? [{ color: OPP_BLUE, width: 8, points: sampleBentLine({ x: cx + 114, y: cy - 48 }, { x: cx + 144, y: cy - 28 }, 3, 6) }]
      : []),
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildIceCreamReference(): StrokePath[] {
  return [
    // Upper fluffy scoop
    {
      color: TOMATO,
      width: 10,
      points: [
        ...sampleCubic({ x: 356, y: 344 }, { x: 344, y: 174 }, { x: 616, y: 174 }, { x: 604, y: 344 }, 28),
      ],
    },
    // Ruffled cream rim
    {
      color: TOMATO,
      width: 9,
      points: [
        ...sampleCubic({ x: 356, y: 344 }, { x: 382, y: 374 }, { x: 416, y: 374 }, { x: 438, y: 348 }, 10),
        ...sampleCubic({ x: 438, y: 348 }, { x: 462, y: 376 }, { x: 498, y: 376 }, { x: 522, y: 348 }, 10),
        ...sampleCubic({ x: 522, y: 348 }, { x: 544, y: 374 }, { x: 578, y: 374 }, { x: 604, y: 344 }, 10),
      ],
    },
    // Cherry & stem on top
    { color: TOMATO, width: 9, points: sampleEllipseArc(480, 174, 24, 24, 0, Math.PI * 2, 18) },
    { color: INK, width: 7, points: sampleCubic({ x: 484, y: 150 }, { x: 492, y: 120 }, { x: 512, y: 106 }, { x: 530, y: 104 }, 10) },
    // Waffle cone triangle
    {
      color: OCHRE,
      width: 10,
      points: [
        ...sampleLine({ x: 374, y: 368 }, { x: 480, y: 606 }, 18),
        ...sampleLine({ x: 480, y: 606 }, { x: 586, y: 368 }, 18),
      ],
    },
    // Waffle grid lines
    { color: INK, width: 6, points: sampleLine({ x: 404, y: 422 }, { x: 546, y: 454 }, 10) },
    { color: INK, width: 6, points: sampleLine({ x: 434, y: 492 }, { x: 516, y: 514 }, 10) },
    { color: INK, width: 6, points: sampleLine({ x: 556, y: 422 }, { x: 414, y: 454 }, 10) },
  ];
}

function buildIceCreamOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Moderately off-center leaning ice cream cone (tall slender or chubby short) with offset cherry
  const dir = rng() > 0.5 ? 1 : -1;
  const cx = 480 + dir * (22 + rng() * 20);
  const lean = -dir * (18 + rng() * 18);
  const tall = rng() > 0.5;
  const rimY = (tall ? 366 : 388) + (rng() - 0.5) * 20;
  const coneTipY = (tall ? 622 : 574) + (rng() - 0.5) * 18;
  const halfConeW = (tall ? 96 : 122) + (rng() - 0.5) * 16;
  const scoopW = (tall ? 138 : 168) + (rng() - 0.5) * 18;
  const scoopTopY = (tall ? 156 : 198) + (rng() - 0.5) * 18;
  const cherryShift = dir * (26 + rng() * 20);

  const raw: StrokePath[] = [
    {
      color: OPP_RED,
      width: 11,
      isOutline: true,
      points: sampleCubic(
        { x: cx - scoopW, y: rimY + 6 },
        { x: cx - scoopW - 14 + lean * 0.4, y: scoopTopY },
        { x: cx + scoopW + 10 + lean * 0.4, y: scoopTopY - 10 },
        { x: cx + scoopW - 8, y: rimY - 10 },
        28,
      ),
    },
    // 2 chunky hand-drawn scallop waves across cream rim
    {
      color: OPP_RED,
      width: 10,
      points: [
        ...sampleCubic({ x: cx - scoopW, y: rimY + 6 }, { x: cx - scoopW * 0.48, y: rimY + 48 }, { x: cx - 16, y: rimY + 42 }, { x: cx + 8, y: rimY + 2 }, 14),
        ...sampleCubic({ x: cx + 8, y: rimY + 2 }, { x: cx + 44, y: rimY + 44 }, { x: cx + scoopW * 0.65, y: rimY + 34 }, { x: cx + scoopW - 8, y: rimY - 10 }, 14),
      ],
    },
    {
      color: OPP_RED,
      width: 10,
      points: sampleHandLoop(cx + cherryShift, scoopTopY + 14, 24, 22, rng, { steps: 18, wobble: 0.15, overrunRad: 0.24 }),
    },
    {
      color: OPP_BLACK,
      width: 7.5,
      points: sampleCubic({ x: cx + cherryShift + 6, y: scoopTopY - 8 }, { x: cx + cherryShift + 20, y: scoopTopY - 36 }, { x: cx + cherryShift + 44, y: scoopTopY - 44 }, { x: cx + cherryShift + 62, y: scoopTopY - 36 }, 10),
    },
    {
      color: OPP_MUSTARD,
      width: 10.5,
      isOutline: true,
      points: [
        ...sampleBentLine({ x: cx - halfConeW, y: rimY + 24 }, { x: cx - lean * 0.8, y: coneTipY }, -7, 18),
        ...sampleBentLine({ x: cx - lean * 0.8 + 10, y: coneTipY - 4 }, { x: cx + halfConeW - 4, y: rimY + 20 }, 8, 18),
      ],
    },
    { color: OPP_BLACK, width: 7.5, points: sampleBentLine({ x: cx - halfConeW * 0.6, y: rimY + 72 }, { x: cx + halfConeW * 0.5, y: rimY + 102 }, 4, 10) },
    { color: OPP_BLACK, width: 7.5, points: sampleBentLine({ x: cx + halfConeW * 0.56, y: rimY + 68 }, { x: cx - halfConeW * 0.44, y: rimY + 110 }, -4, 10) },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildWatermelonReference(): StrokePath[] {
  return [
    // Juicy red flesh edge (top chord + deep crescent belly)
    {
      color: TOMATO,
      width: 10,
      points: [
        ...sampleLine({ x: 214, y: 274 }, { x: 746, y: 274 }, 24),
        ...sampleCubic({ x: 746, y: 274 }, { x: 710, y: 544 }, { x: 250, y: 544 }, { x: 214, y: 274 }, 30),
      ],
    },
    // Outer double rind curve
    {
      color: INK,
      width: 10,
      points: sampleCubic({ x: 184, y: 282 }, { x: 222, y: 608 }, { x: 738, y: 608 }, { x: 776, y: 282 }, 32),
    },
    {
      color: INK,
      width: 8,
      points: sampleLine({ x: 184, y: 282 }, { x: 214, y: 274 }, 5),
    },
    {
      color: INK,
      width: 8,
      points: sampleLine({ x: 746, y: 274 }, { x: 776, y: 282 }, 5),
    },
    // Seeds
    { color: INK, width: 8, points: sampleLine({ x: 350, y: 342 }, { x: 360, y: 372 }, 6) },
    { color: INK, width: 8, points: sampleLine({ x: 432, y: 372 }, { x: 436, y: 404 }, 6) },
    { color: INK, width: 8, points: sampleLine({ x: 526, y: 372 }, { x: 522, y: 404 }, 6) },
    { color: INK, width: 8, points: sampleLine({ x: 608, y: 342 }, { x: 598, y: 372 }, 6) },
    { color: INK, width: 8, points: sampleLine({ x: 480, y: 430 }, { x: 480, y: 462 }, 6) },
  ];
}

function buildWatermelonOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Distinctly tilted and slightly narrower off-center watermelon wedge
  const dir = rng() > 0.5 ? 1 : -1;
  const tilt = dir * (62 + rng() * 28);
  const cx = 480 + dir * (34 + rng() * 26);
  const span = 216 + (rng() - 0.5) * 32;
  const leftX = cx - span;
  const rightX = cx + span;
  const baseY = 252 + (rng() - 0.5) * 32;
  const leftY = baseY - tilt * 0.65;
  const rightY = baseY + tilt * 0.65;
  const bellyY = 582 + (rng() - 0.5) * 32;

  const raw: StrokePath[] = [
    {
      color: OPP_RED,
      width: 11,
      isOutline: true,
      points: [
        ...sampleBentLine({ x: leftX + 26, y: leftY }, { x: rightX - 28, y: rightY }, -14, 24),
        ...sampleCubic({ x: rightX - 28, y: rightY }, { x: rightX - 58, y: bellyY - 38 }, { x: leftX + 66, y: bellyY - 46 }, { x: leftX + 26, y: leftY + 8 }, 28),
      ],
    },
    {
      color: OPP_BLACK,
      width: 11,
      isOutline: true,
      points: sampleCubic({ x: leftX - 10, y: leftY + 12 }, { x: leftX + 38, y: bellyY + 42 }, { x: rightX - 34, y: bellyY + 52 }, { x: rightX + 10, y: rightY + 16 }, 32),
    },
    { color: OPP_BLACK, width: 8.5, points: sampleBentLine({ x: leftX - 10, y: leftY + 12 }, { x: leftX + 22, y: leftY }, 3, 5) },
    { color: OPP_BLACK, width: 8.5, points: sampleBentLine({ x: rightX - 24, y: rightY + 2 }, { x: rightX + 8, y: rightY + 14 }, -3, 5) },
    // 3-4 hand-drawn seed dashes
    { color: OPP_BLACK, width: 8.5, points: sampleBentLine({ x: cx - 104, y: baseY + 76 }, { x: cx - 92, y: baseY + 110 }, 2, 6) },
    { color: OPP_BLACK, width: 8.5, points: sampleBentLine({ x: cx - 22, y: baseY + 114 }, { x: cx - 16, y: baseY + 148 }, -2, 6) },
    { color: OPP_BLACK, width: 8.5, points: sampleBentLine({ x: cx + 68, y: baseY + 102 }, { x: cx + 58, y: baseY + 136 }, 2, 6) },
    ...(rng() > 0.35
      ? [{ color: OPP_BLACK, width: 8.5, points: sampleBentLine({ x: cx + 8, y: baseY + 186 }, { x: cx + 10, y: baseY + 220 }, 2, 6) }]
      : []),
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildPenguinReference(): StrokePath[] {
  return [
    // Oval body
    { color: INK, width: 10, points: sampleEllipseArc(480, 356, 146, 198, 0, Math.PI * 2, 34) },
    // Inner belly curve
    { color: INK, width: 7, points: sampleCubic({ x: 392, y: 326 }, { x: 372, y: 508 }, { x: 588, y: 508 }, { x: 568, y: 326 }, 22) },
    // Left & right flippers
    { color: INK, width: 9, points: sampleCubic({ x: 338, y: 332 }, { x: 266, y: 382 }, { x: 274, y: 458 }, { x: 346, y: 452 }, 16) },
    { color: INK, width: 9, points: sampleCubic({ x: 622, y: 332 }, { x: 694, y: 382 }, { x: 686, y: 458 }, { x: 614, y: 452 }, 16) },
    // Eyes
    { color: INK, width: 9, points: sampleEllipseArc(430, 232, 13, 15, 0, Math.PI * 2, 16) },
    { color: INK, width: 9, points: sampleEllipseArc(530, 232, 13, 15, 0, Math.PI * 2, 16) },
    // Beak
    {
      color: OCHRE,
      width: 9,
      points: [
        ...sampleLine({ x: 452, y: 262 }, { x: 508, y: 262 }, 8),
        ...sampleLine({ x: 508, y: 262 }, { x: 480, y: 298 }, 8),
        ...sampleLine({ x: 480, y: 298 }, { x: 452, y: 262 }, 8),
      ],
    },
    // Cozy scarf + tail
    {
      color: TOMATO,
      width: 11,
      points: sampleCubic({ x: 374, y: 318 }, { x: 438, y: 344 }, { x: 522, y: 344 }, { x: 586, y: 318 }, 16),
    },
    {
      color: TOMATO,
      width: 10,
      points: sampleCubic({ x: 544, y: 332 }, { x: 556, y: 388 }, { x: 562, y: 424 }, { x: 548, y: 446 }, 12),
    },
    // Feet
    { color: OCHRE, width: 9, points: sampleCubic({ x: 392, y: 552 }, { x: 368, y: 590 }, { x: 424, y: 596 }, { x: 446, y: 554 }, 14) },
    { color: OCHRE, width: 9, points: sampleCubic({ x: 514, y: 554 }, { x: 536, y: 596 }, { x: 592, y: 590 }, { x: 568, y: 552 }, 14) },
  ];
}

function buildPenguinOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Chubby squat OR tall slender waddling penguin shifted off-center with asymmetric waving wings
  const dir = rng() > 0.5 ? 1 : -1;
  const cx = 480 + dir * (44 + rng() * 32);
  const squat = rng() > 0.45;
  const topY = (squat ? 228 : 138) + (rng() - 0.5) * 24;
  const botY = (squat ? 526 : 582) + (rng() - 0.5) * 24;
  const headW = (squat ? 116 : 94) + (rng() - 0.5) * 16;
  const bellyW = (squat ? 196 : 154) + (rng() - 0.5) * 18;
  const midY = (topY + botY) * 0.5;
  const waddleTilt = -dir * (16 + rng() * 14);
  const scarfDir = rng() > 0.5 ? 1 : -1;

  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 11,
      isOutline: true,
      points: [
        ...sampleCubic({ x: cx + waddleTilt, y: topY }, { x: cx - headW + waddleTilt, y: topY + 8 }, { x: cx - bellyW, y: midY + 12 }, { x: cx - bellyW * 0.62, y: botY }, 20),
        ...sampleBentLine({ x: cx - bellyW * 0.62, y: botY }, { x: cx + bellyW * 0.62, y: botY - 4 }, 8, 14),
        ...sampleCubic({ x: cx + bellyW * 0.62, y: botY - 4 }, { x: cx + bellyW, y: midY + 8 }, { x: cx + headW + waddleTilt, y: topY + 10 }, { x: cx + waddleTilt + 8, y: topY + 2 }, 20),
      ],
    },
    {
      color: OPP_BLACK,
      width: 8,
      points: sampleCubic({ x: cx - bellyW * 0.54, y: midY + 8 }, { x: cx - bellyW * 0.64, y: botY - 18 }, { x: cx + bellyW * 0.64, y: botY - 22 }, { x: cx + bellyW * 0.54, y: midY + 4 }, 22),
    },
    // Asymmetric waving flippers (one up, one tucked)
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: cx - bellyW * 0.7, y: midY - 14 }, { x: cx - bellyW - 88, y: midY - 82 }, { x: cx - bellyW - 70, y: midY + 8 }, { x: cx - bellyW * 0.82, y: midY + 34 }, 16),
    },
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: cx + bellyW * 0.72, y: midY - 8 }, { x: cx + bellyW + 78, y: midY + 18 }, { x: cx + bellyW + 58, y: midY + 76 }, { x: cx + bellyW * 0.76, y: midY + 66 }, 16),
    },
    {
      color: OPP_BLACK,
      width: 9.5,
      points: sampleHandLoop(cx + waddleTilt - 38, topY + 68, 14, 15, rng, { steps: 14, wobble: 0.15, overrunRad: 0.22 }),
    },
    {
      color: OPP_BLACK,
      width: 9.5,
      points: sampleHandLoop(cx + waddleTilt + 40, topY + 64, 12, 13, rng, { steps: 14, wobble: 0.15, overrunRad: -0.16 }),
    },
    {
      color: OPP_MUSTARD,
      width: 9.5,
      points: [
        ...sampleBentLine({ x: cx + waddleTilt - 26, y: topY + 94 }, { x: cx + waddleTilt + 28, y: topY + 96 }, -3, 8),
        ...sampleBentLine({ x: cx + waddleTilt + 28, y: topY + 96 }, { x: cx + waddleTilt + 2, y: topY + 130 }, 2, 8),
        ...sampleBentLine({ x: cx + waddleTilt + 2, y: topY + 130 }, { x: cx + waddleTilt - 26, y: topY + 94 }, 2, 8),
      ],
    },
    {
      color: OPP_RED,
      width: 11.5,
      points: sampleCubic({ x: cx - headW * 0.96, y: midY - 26 }, { x: cx - 32, y: midY + 10 }, { x: cx + 36, y: midY + 8 }, { x: cx + headW * 0.96, y: midY - 30 }, 16),
    },
    {
      color: OPP_RED,
      width: 10.5,
      points: sampleCubic({ x: cx + scarfDir * 52, y: midY - 10 }, { x: cx + scarfDir * 86, y: midY + 34 }, { x: cx + scarfDir * 94, y: midY + 68 }, { x: cx + scarfDir * 72, y: midY + 88 }, 12),
    },
    {
      color: OPP_MUSTARD,
      width: 10,
      points: sampleCubic({ x: cx - 88, y: botY - 2 }, { x: cx - 118, y: botY + 42 }, { x: cx - 48, y: botY + 44 }, { x: cx - 28, y: botY }, 14),
    },
    {
      color: OPP_MUSTARD,
      width: 10,
      points: sampleCubic({ x: cx + 30, y: botY }, { x: cx + 52, y: botY + 44 }, { x: cx + 118, y: botY + 40 }, { x: cx + 90, y: botY - 2 }, 14),
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildRabbitReference(): StrokePath[] {
  return [
    // Left & right long ears
    { color: INK, width: 9, points: sampleCubic({ x: 422, y: 246 }, { x: 378, y: 110 }, { x: 444, y: 104 }, { x: 458, y: 234 }, 20) },
    { color: INK, width: 9, points: sampleCubic({ x: 502, y: 234 }, { x: 516, y: 104 }, { x: 582, y: 110 }, { x: 538, y: 246 }, 20) },
    // Red inner ear strokes
    { color: TOMATO, width: 7, points: sampleCubic({ x: 426, y: 222 }, { x: 404, y: 146 }, { x: 432, y: 142 }, { x: 442, y: 218 }, 14) },
    { color: TOMATO, width: 7, points: sampleCubic({ x: 518, y: 218 }, { x: 528, y: 142 }, { x: 556, y: 146 }, { x: 534, y: 222 }, 14) },
    // Round head
    { color: INK, width: 9, points: sampleEllipseArc(480, 316, 102, 86, 0, Math.PI * 2, 28) },
    // Eyes, red nose, mouth
    { color: INK, width: 9, points: sampleEllipseArc(442, 304, 10, 12, 0, Math.PI * 2, 16) },
    { color: INK, width: 9, points: sampleEllipseArc(518, 304, 10, 12, 0, Math.PI * 2, 16) },
    { color: TOMATO, width: 9, points: sampleEllipseArc(480, 330, 12, 9, 0, Math.PI * 2, 16) },
    { color: INK, width: 7, points: sampleCubic({ x: 458, y: 350 }, { x: 472, y: 364 }, { x: 480, y: 352 }, { x: 480, y: 340 }, 10) },
    { color: INK, width: 7, points: sampleCubic({ x: 480, y: 340 }, { x: 480, y: 352 }, { x: 488, y: 364 }, { x: 502, y: 350 }, 10) },
    // Compact body
    {
      color: INK,
      width: 9,
      points: [
        ...sampleCubic({ x: 416, y: 394 }, { x: 372, y: 470 }, { x: 382, y: 558 }, { x: 416, y: 586 }, 16),
        ...sampleLine({ x: 416, y: 586 }, { x: 544, y: 586 }, 12),
        ...sampleCubic({ x: 544, y: 586 }, { x: 578, y: 558 }, { x: 588, y: 470 }, { x: 544, y: 394 }, 16),
      ],
    },
    // Fluffy tail on right
    { color: INK, width: 8, points: sampleEllipseArc(588, 536, 26, 24, -Math.PI * 0.45, Math.PI * 0.55, 16) },
  ];
}

function buildRabbitOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Off-center chubby bunny with one upright tilted ear & one distinctly folded lop ear (alternating sides)
  const dir = rng() > 0.5 ? 1 : -1;
  const cx = 480 + dir * (40 + rng() * 30);
  const headY = 342 + (rng() - 0.5) * 38;
  const headRx = 140 + (rng() - 0.5) * 22;
  const headRy = 84 + (rng() - 0.5) * 14;
  const flopDir = rng() > 0.5 ? 1 : -1;

  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: sampleHandLoop(cx, headY, headRx, headRy, rng, { steps: 26, wobble: 0.12, overrunRad: 0.24 }),
    },
    // Upright tilted ear
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: cx - flopDir * 88, y: headY - 58 }, { x: cx - flopDir * 214, y: headY - 188 }, { x: cx - flopDir * 98, y: headY - 228 }, { x: cx - flopDir * 38, y: headY - 76 }, 20),
    },
    // Folded drooping lop ear
    {
      color: OPP_BLACK,
      width: 10,
      points: sampleCubic({ x: cx + flopDir * 44, y: headY - 74 }, { x: cx + flopDir * 138, y: headY - 178 }, { x: cx + flopDir * 238, y: headY - 62 }, { x: cx + flopDir * 106, y: headY - 40 }, 20),
    },
    // Simpler shorter inner ear accents
    {
      color: OPP_RED,
      width: 7.5,
      points: sampleCubic({ x: cx - flopDir * 92, y: headY - 88 }, { x: cx - flopDir * 148, y: headY - 152 }, { x: cx - flopDir * 96, y: headY - 172 }, { x: cx - flopDir * 60, y: headY - 96 }, 12),
    },
    {
      color: OPP_RED,
      width: 7.5,
      points: sampleCubic({ x: cx + flopDir * 70, y: headY - 82 }, { x: cx + flopDir * 124, y: headY - 128 }, { x: cx + flopDir * 172, y: headY - 72 }, { x: cx + flopDir * 104, y: headY - 64 }, 12),
    },
    {
      color: OPP_BLACK,
      width: 9,
      points: sampleHandLoop(cx - 48, headY - 10, 12, 14, rng, { steps: 14, wobble: 0.15, overrunRad: 0.2 }),
    },
    {
      color: OPP_BLACK,
      width: 9,
      points: sampleHandLoop(cx + 46, headY - 14, 11, 13, rng, { steps: 14, wobble: 0.15, overrunRad: -0.14 }),
    },
    {
      color: OPP_RED,
      width: 9,
      points: sampleHandLoop(cx + 2, headY + 18, 15, 11, rng, { steps: 14, wobble: 0.14, overrunRad: 0.16 }),
    },
    {
      color: OPP_BLACK,
      width: 8,
      points: sampleCubic({ x: cx - 26, y: headY + 38 }, { x: cx - 10, y: headY + 54 }, { x: cx, y: headY + 40 }, { x: cx + 2, y: headY + 28 }, 10),
    },
    {
      color: OPP_BLACK,
      width: 8,
      points: sampleCubic({ x: cx + 2, y: headY + 28 }, { x: cx + 4, y: headY + 40 }, { x: cx + 16, y: headY + 54 }, { x: cx + 30, y: headY + 36 }, 10),
    },
    {
      color: OPP_BLACK,
      width: 10,
      isOutline: true,
      points: [
        ...sampleCubic({ x: cx - 84, y: headY + 76 }, { x: cx - 138, y: headY + 136 }, { x: cx - 122, y: headY + 216 }, { x: cx - 78, y: headY + 240 }, 16),
        ...sampleBentLine({ x: cx - 78, y: headY + 240 }, { x: cx + 78, y: headY + 234 }, 6, 12),
        ...sampleCubic({ x: cx + 78, y: headY + 234 }, { x: cx + 120, y: headY + 210 }, { x: cx + 130, y: headY + 134 }, { x: cx + 80, y: headY + 74 }, 16),
      ],
    },
    {
      color: OPP_BLACK,
      width: 9,
      points: sampleHandLoop(cx + 132, headY + 190, 26, 24, rng, { steps: 16, wobble: 0.14, overrunRad: 0.18 }),
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildWhaleReference(): StrokePath[] {
  return [
    // Sweeping whale body & raised tail fluke
    {
      color: INK,
      width: 10,
      points: [
        ...sampleCubic({ x: 204, y: 406 }, { x: 184, y: 244 }, { x: 468, y: 222 }, { x: 562, y: 344 }, 26),
        ...sampleCubic({ x: 562, y: 344 }, { x: 620, y: 406 }, { x: 678, y: 374 }, { x: 706, y: 320 }, 14),
        ...sampleCubic({ x: 706, y: 320 }, { x: 756, y: 274 }, { x: 774, y: 314 }, { x: 734, y: 344 }, 12),
        ...sampleCubic({ x: 734, y: 344 }, { x: 794, y: 356 }, { x: 790, y: 398 }, { x: 726, y: 374 }, 12),
        ...sampleCubic({ x: 726, y: 374 }, { x: 668, y: 486 }, { x: 416, y: 516 }, { x: 204, y: 406 }, 26),
      ],
    },
    // Eye & smile + belly crease
    { color: INK, width: 9, points: sampleEllipseArc(284, 360, 12, 12, 0, Math.PI * 2, 16) },
    { color: INK, width: 8, points: sampleCubic({ x: 214, y: 406 }, { x: 266, y: 424 }, { x: 328, y: 420 }, { x: 372, y: 398 }, 12) },
    { color: INK, width: 6, points: sampleLine({ x: 388, y: 448 }, { x: 388, y: 482 }, 6) },
    { color: INK, width: 6, points: sampleLine({ x: 432, y: 452 }, { x: 432, y: 486 }, 6) },
    // Water spout arcs on top
    { color: COBALT, width: 8, points: sampleCubic({ x: 368, y: 256 }, { x: 364, y: 176 }, { x: 314, y: 148 }, { x: 278, y: 170 }, 14) },
    { color: COBALT, width: 8, points: sampleCubic({ x: 374, y: 256 }, { x: 380, y: 176 }, { x: 430, y: 148 }, { x: 466, y: 170 }, 14) },
    // Ocean waves beneath
    {
      color: COBALT,
      width: 7,
      points: [
        ...sampleCubic({ x: 186, y: 552 }, { x: 238, y: 530 }, { x: 288, y: 530 }, { x: 340, y: 552 }, 10),
        ...sampleCubic({ x: 340, y: 552 }, { x: 392, y: 574 }, { x: 442, y: 574 }, { x: 494, y: 552 }, 10),
        ...sampleCubic({ x: 494, y: 552 }, { x: 546, y: 530 }, { x: 596, y: 530 }, { x: 648, y: 552 }, 10),
        ...sampleCubic({ x: 648, y: 552 }, { x: 700, y: 574 }, { x: 742, y: 566 }, { x: 778, y: 548 }, 10),
      ],
    },
  ];
}

function buildWhaleOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Moderate organic pose offset & head/tail ratio differences (keeps all seeds safely above 40 and around 50-64)
  const shiftX = (rng() > 0.5 ? 1 : -1) * (12 + rng() * 14);
  const shiftY = (rng() > 0.5 ? 1 : -1) * (10 + rng() * 14);
  const headLift = 30 + (rng() - 0.5) * 18;
  const tailLift = 42 + (rng() - 0.5) * 20;
  const wave1X = 210 + shiftX + (rng() - 0.5) * 34;
  const wave2X = 528 + shiftX + (rng() - 0.5) * 38;
  const wave1Y = 556 + shiftY + (rng() - 0.5) * 20;
  const wave2Y = 572 + shiftY + (rng() - 0.5) * 20;

  // Bulbous steeper whale brow, pinched tail stalk, tilted tail fluke, asymmetrical spout & two separate short wave marks
  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 11,
      isOutline: true,
      points: [
        ...sampleCubic({ x: 174 + shiftX, y: 404 + shiftY }, { x: 158 + shiftX, y: 204 - headLift + shiftY }, { x: 404 + shiftX, y: 184 - headLift * 0.5 + shiftY }, { x: 518 + shiftX, y: 342 + shiftY }, 26),
        ...sampleCubic({ x: 518 + shiftX, y: 342 + shiftY }, { x: 600 + shiftX, y: 396 + shiftY }, { x: 694 + shiftX, y: 308 - tailLift + shiftY }, { x: 742 + shiftX, y: 226 - tailLift + shiftY }, 14),
        ...sampleCubic({ x: 742 + shiftX, y: 226 - tailLift + shiftY }, { x: 802 + shiftX, y: 180 - tailLift + shiftY }, { x: 810 + shiftX, y: 242 - tailLift * 0.7 + shiftY }, { x: 754 + shiftX, y: 276 - tailLift * 0.6 + shiftY }, 12),
        ...sampleCubic({ x: 754 + shiftX, y: 276 - tailLift * 0.6 + shiftY }, { x: 822 + shiftX, y: 302 - tailLift * 0.4 + shiftY }, { x: 800 + shiftX, y: 364 - tailLift * 0.3 + shiftY }, { x: 736 + shiftX, y: 328 - tailLift * 0.4 + shiftY }, 12),
        ...sampleCubic({ x: 736 + shiftX, y: 328 - tailLift * 0.4 + shiftY }, { x: 618 + shiftX, y: 500 + shiftY }, { x: 342 + shiftX, y: 530 + shiftY }, { x: 174 + shiftX, y: 404 + shiftY }, 26),
      ],
    },
    {
      color: OPP_BLACK,
      width: 9.5,
      points: sampleHandLoop(252 + shiftX + (rng() - 0.5) * 14, 336 + shiftY, 15, 14, rng, { steps: 14, wobble: 0.15, overrunRad: 0.22 }),
    },
    {
      color: OPP_BLACK,
      width: 8.5,
      points: sampleCubic({ x: 184 + shiftX, y: 396 + shiftY }, { x: 256 + shiftX, y: 440 + shiftY }, { x: 328 + shiftX, y: 426 + shiftY }, { x: 372 + shiftX, y: 382 + shiftY }, 12),
    },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: 348 + shiftX, y: 452 + shiftY }, { x: 354 + shiftX, y: 492 + shiftY }, 3, 6) },
    ...(rng() > 0.4
      ? [{ color: OPP_BLACK, width: 7, points: sampleBentLine({ x: 400 + shiftX, y: 458 + shiftY }, { x: 398 + shiftX, y: 494 + shiftY }, -3, 6) }]
      : []),
    // Asymmetric double fountain spout starting slightly above whale crown
    {
      color: OPP_BLUE,
      width: 9,
      points: sampleCubic({ x: 322 + shiftX, y: 204 - headLift * 0.5 + shiftY }, { x: 292 + shiftX, y: 112 - headLift * 0.4 + shiftY }, { x: 218 + shiftX, y: 98 + shiftY }, { x: 184 + shiftX, y: 136 + shiftY }, 14),
    },
    {
      color: OPP_BLUE,
      width: 9,
      points: sampleCubic({ x: 338 + shiftX, y: 206 - headLift * 0.5 + shiftY }, { x: 372 + shiftX, y: 128 - headLift * 0.3 + shiftY }, { x: 440 + shiftX, y: 114 + shiftY }, { x: 476 + shiftX, y: 154 + shiftY }, 14),
    },
    // Two separate imperfect blue water wave dashes placed asymmetrically
    {
      color: OPP_BLUE,
      width: 8.5,
      points: sampleCubic({ x: wave1X, y: wave1Y }, { x: wave1X + 64, y: wave1Y - 26 }, { x: wave1X + 124, y: wave1Y + 20 }, { x: wave1X + 188, y: wave1Y - 8 }, 12),
    },
    {
      color: OPP_BLUE,
      width: 8.5,
      points: sampleCubic({ x: wave2X, y: wave2Y }, { x: wave2X + 54, y: wave2Y + 24 }, { x: wave2X + 114, y: wave2Y - 20 }, { x: wave2X + 168, y: wave2Y + 4 }, 12),
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildSnailReference(): StrokePath[] {
  const spiralPts: Point[] = [];
  const scx = 420;
  const scy = 358;
  for (let i = 0; i <= 54; i++) {
    const t = i / 54;
    const angle = -Math.PI * 0.4 + t * Math.PI * 4.35;
    const r = 14 + t * 144;
    spiralPts.push({ x: scx + Math.cos(angle) * r, y: scy + Math.sin(angle) * r });
  }

  return [
    { color: OCHRE, width: 11, points: spiralPts },
    {
      color: INK,
      width: 10,
      points: [
        ...sampleCubic({ x: 244, y: 502 }, { x: 344, y: 522 }, { x: 558, y: 522 }, { x: 696, y: 494 }, 24),
        ...sampleCubic({ x: 696, y: 494 }, { x: 748, y: 468 }, { x: 752, y: 364 }, { x: 688, y: 356 }, 18),
        ...sampleCubic({ x: 688, y: 356 }, { x: 640, y: 358 }, { x: 626, y: 448 }, { x: 556, y: 464 }, 14),
        ...sampleCubic({ x: 556, y: 464 }, { x: 422, y: 486 }, { x: 318, y: 472 }, { x: 244, y: 502 }, 18),
      ],
    },
    { color: INK, width: 7, points: sampleCubic({ x: 668, y: 358 }, { x: 648, y: 298 }, { x: 642, y: 274 }, { x: 636, y: 262 }, 10) },
    { color: INK, width: 7, points: sampleCubic({ x: 706, y: 358 }, { x: 724, y: 296 }, { x: 734, y: 272 }, { x: 742, y: 260 }, 10) },
    { color: INK, width: 8, points: sampleEllipseArc(632, 248, 12, 12, 0, Math.PI * 2, 14) },
    { color: INK, width: 8, points: sampleEllipseArc(746, 246, 12, 12, 0, Math.PI * 2, 14) },
    { color: TOMATO, width: 8, points: sampleEllipseArc(668, 412, 11, 8, 0, Math.PI * 2, 14) },
    { color: INK, width: 7, points: sampleCubic({ x: 696, y: 416 }, { x: 710, y: 428 }, { x: 724, y: 424 }, { x: 734, y: 412 }, 10) },
  ];
}

function buildSnailOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Looser 2.6-turn compact or big shell shifted off-center + curved stretching snail body
  const shiftX = (rng() - 0.5) * 76;
  const shiftY = (rng() - 0.5) * 52;
  const scx = 368 + shiftX;
  const scy = 316 + shiftY;
  const spiralPts: Point[] = [];
  const spin = Math.PI * (2.55 + rng() * 0.4);
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const angle = Math.PI * 0.1 + t * spin;
    const r = 16 + t * (152 + (rng() - 0.5) * 20);
    spiralPts.push({ x: scx + Math.cos(angle) * r * 1.1, y: scy + Math.sin(angle) * r * 0.9 });
  }

  const raw: StrokePath[] = [
    { color: OPP_MUSTARD, width: 11.5, isOutline: true, points: spiralPts },
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: [
        ...sampleCubic({ x: 186 + shiftX, y: 542 + shiftY }, { x: 344 + shiftX, y: 576 + shiftY }, { x: 604 + shiftX, y: 560 + shiftY }, { x: 744 + shiftX, y: 500 + shiftY }, 24),
        ...sampleCubic({ x: 744 + shiftX, y: 500 + shiftY }, { x: 798 + shiftX, y: 458 + shiftY }, { x: 786 + shiftX, y: 332 + shiftY }, { x: 702 + shiftX, y: 336 + shiftY }, 18),
        ...sampleCubic({ x: 702 + shiftX, y: 336 + shiftY }, { x: 640 + shiftX, y: 352 + shiftY }, { x: 632 + shiftX, y: 472 + shiftY }, { x: 544 + shiftX, y: 494 + shiftY }, 14),
        ...sampleCubic({ x: 544 + shiftX, y: 494 + shiftY }, { x: 392 + shiftX, y: 518 + shiftY }, { x: 266 + shiftX, y: 498 + shiftY }, { x: 186 + shiftX, y: 542 + shiftY }, 18),
      ],
    },
    { color: OPP_BLACK, width: 8, points: sampleCubic({ x: 682 + shiftX, y: 338 + shiftY }, { x: 640 + shiftX, y: 260 + shiftY }, { x: 626 + shiftX, y: 232 + shiftY }, { x: 616 + shiftX, y: 218 + shiftY }, 10) },
    { color: OPP_BLACK, width: 8, points: sampleCubic({ x: 726 + shiftX, y: 338 + shiftY }, { x: 762 + shiftX, y: 260 + shiftY }, { x: 778 + shiftX, y: 234 + shiftY }, { x: 790 + shiftX, y: 218 + shiftY }, 10) },
    { color: OPP_BLACK, width: 8.5, points: sampleHandLoop(610 + shiftX, 202 + shiftY, 15, 14, rng, { steps: 14, wobble: 0.15, overrunRad: 0.22 }) },
    { color: OPP_BLACK, width: 8.5, points: sampleHandLoop(794 + shiftX, 204 + shiftY, 13, 15, rng, { steps: 14, wobble: 0.15, overrunRad: -0.16 }) },
    { color: OPP_RED, width: 8.5, points: sampleHandLoop(682 + shiftX, 404 + shiftY, 13, 10, rng, { steps: 12, wobble: 0.14, overrunRad: 0.18 }) },
    { color: OPP_BLACK, width: 7.5, points: sampleCubic({ x: 716 + shiftX, y: 408 + shiftY }, { x: 734 + shiftX, y: 424 + shiftY }, { x: 752 + shiftX, y: 416 + shiftY }, { x: 762 + shiftX, y: 400 + shiftY }, 10) },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildCameraReference(): StrokePath[] {
  return [
    {
      color: INK,
      width: 10,
      points: [
        ...sampleLine({ x: 244, y: 244 }, { x: 716, y: 244 }, 22),
        ...sampleLine({ x: 716, y: 244 }, { x: 716, y: 544 }, 16),
        ...sampleLine({ x: 716, y: 544 }, { x: 244, y: 544 }, 22),
        ...sampleLine({ x: 244, y: 544 }, { x: 244, y: 244 }, 16),
      ],
    },
    {
      color: INK,
      width: 9,
      points: [
        ...sampleLine({ x: 374, y: 244 }, { x: 404, y: 176 }, 8),
        ...sampleLine({ x: 404, y: 176 }, { x: 556, y: 176 }, 12),
        ...sampleLine({ x: 556, y: 176 }, { x: 586, y: 244 }, 8),
      ],
    },
    {
      color: TOMATO,
      width: 11,
      points: sampleLine({ x: 286, y: 214 }, { x: 342, y: 214 }, 8),
    },
    { color: COBALT, width: 10, points: sampleEllipseArc(480, 398, 96, 96, 0, Math.PI * 2, 30) },
    { color: INK, width: 8, points: sampleEllipseArc(480, 398, 48, 48, 0, Math.PI * 2, 22) },
    {
      color: OCHRE,
      width: 9,
      points: [
        ...sampleLine({ x: 616, y: 282 }, { x: 682, y: 282 }, 8),
        ...sampleLine({ x: 682, y: 282 }, { x: 682, y: 318 }, 6),
        ...sampleLine({ x: 682, y: 318 }, { x: 616, y: 318 }, 8),
        ...sampleLine({ x: 616, y: 318 }, { x: 616, y: 282 }, 6),
      ],
    },
  ];
}

function buildCameraOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Boxier taller polaroid-like camera body, off-center smaller/larger lens, imperfect corner joins
  const cx = 480 + (rng() - 0.5) * 68;
  const topY = 266 + (rng() - 0.5) * 34;
  const botY = 578 + (rng() - 0.5) * 30;
  const halfW = 186 + (rng() - 0.5) * 30;
  const lensR = 80 + (rng() - 0.5) * 18;
  const lensCx = cx - 12 + (rng() - 0.5) * 24;
  const lensCy = (topY + botY) * 0.5 + 14;

  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: [
        ...sampleBentLine({ x: cx - halfW, y: topY + 6 }, { x: cx + halfW, y: topY - 8 }, -6, 20),
        ...sampleBentLine({ x: cx + halfW, y: topY - 8 }, { x: cx + halfW - 8, y: botY }, 5, 16),
        ...sampleBentLine({ x: cx + halfW - 8, y: botY }, { x: cx - halfW + 8, y: botY + 8 }, 6, 20),
        ...sampleBentLine({ x: cx - halfW + 8, y: botY + 8 }, { x: cx - halfW - 2, y: topY + 14 }, -5, 16),
      ],
    },
    {
      color: OPP_BLACK,
      width: 9.5,
      points: [
        ...sampleBentLine({ x: cx - 84, y: topY }, { x: cx - 54, y: topY - 82 }, -4, 8),
        ...sampleBentLine({ x: cx - 54, y: topY - 82 }, { x: cx + 66, y: topY - 84 }, 4, 12),
        ...sampleBentLine({ x: cx + 66, y: topY - 84 }, { x: cx + 88, y: topY - 6 }, -4, 8),
      ],
    },
    { color: OPP_RED, width: 12, points: sampleBentLine({ x: cx - halfW + 18, y: topY - 34 }, { x: cx - halfW + 78, y: topY - 38 }, -3, 8) },
    {
      color: OPP_BLUE,
      width: 10.5,
      points: sampleHandLoop(lensCx, lensCy, lensR + 4, lensR - 4, rng, {
        steps: 28,
        wobble: 0.13,
        overrunRad: 0.24,
      }),
    },
    {
      color: OPP_BLACK,
      width: 9,
      points: sampleHandLoop(lensCx + 2, lensCy - 2, lensR * 0.48, lensR * 0.46, rng, {
        steps: 20,
        wobble: 0.15,
        overrunRad: -0.18,
      }),
    },
    {
      color: OPP_MUSTARD,
      width: 9.5,
      points: [
        ...sampleBentLine({ x: cx + halfW - 84, y: topY + 24 }, { x: cx + halfW - 20, y: topY + 28 }, -2, 8),
        ...sampleBentLine({ x: cx + halfW - 20, y: topY + 28 }, { x: cx + halfW - 24, y: topY + 72 }, 2, 6),
        ...sampleBentLine({ x: cx + halfW - 24, y: topY + 72 }, { x: cx + halfW - 86, y: topY + 68 }, 2, 8),
        ...sampleBentLine({ x: cx + halfW - 86, y: topY + 68 }, { x: cx + halfW - 84, y: topY + 24 }, -2, 6),
      ],
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildHeadphoneReference(): StrokePath[] {
  return [
    {
      color: INK,
      width: 11,
      points: sampleCubic({ x: 268, y: 392 }, { x: 248, y: 126 }, { x: 712, y: 126 }, { x: 692, y: 392 }, 32),
    },
    {
      color: INK,
      width: 7,
      points: sampleCubic({ x: 302, y: 374 }, { x: 294, y: 172 }, { x: 666, y: 172 }, { x: 658, y: 374 }, 26),
    },
    { color: INK, width: 10, points: sampleEllipseArc(282, 434, 62, 102, 0, Math.PI * 2, 26) },
    { color: INK, width: 10, points: sampleEllipseArc(678, 434, 62, 102, 0, Math.PI * 2, 26) },
    { color: COBALT, width: 9, points: sampleEllipseArc(316, 434, 24, 72, 0, Math.PI * 2, 22) },
    { color: COBALT, width: 9, points: sampleEllipseArc(644, 434, 24, 72, 0, Math.PI * 2, 22) },
    { color: OCHRE, width: 8, points: sampleEllipseArc(458, 444, 18, 15, 0, Math.PI * 2, 16) },
    {
      color: OCHRE,
      width: 8,
      points: [
        ...sampleLine({ x: 474, y: 442 }, { x: 474, y: 342 }, 10),
        ...sampleCubic({ x: 474, y: 342 }, { x: 516, y: 356 }, { x: 526, y: 386 }, { x: 504, y: 404 }, 10),
      ],
    },
  ];
}

function buildHeadphoneOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Distinctly narrower/tall OR wider/squat off-center headband, boxy-oval cups, shifted small eighth note
  const dir = rng() > 0.5 ? 1 : -1;
  const cx = 480 + dir * (38 + rng() * 28);
  const wide = rng() > 0.5;
  const spanHalf = (wide ? 256 : 152) + (rng() - 0.5) * 18;
  const cupY = (wide ? 488 : 472) + (rng() - 0.5) * 22;
  const archTopY = (wide ? 182 : 84) + (rng() - 0.5) * 18;
  const noteDx = -dir * (28 + rng() * 24);

  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 11.5,
      isOutline: true,
      points: sampleCubic({ x: cx - spanHalf, y: cupY - 46 }, { x: cx - spanHalf - 34, y: archTopY }, { x: cx + spanHalf + 34, y: archTopY + 6 }, { x: cx + spanHalf, y: cupY - 50 }, 32),
    },
    ...(rng() > 0.45
      ? [{
          color: OPP_BLACK,
          width: 8,
          points: sampleCubic({ x: cx - spanHalf * 0.78, y: cupY - 94 }, { x: cx - spanHalf * 0.68, y: archTopY + 54 }, { x: cx + spanHalf * 0.68, y: archTopY + 56 }, { x: cx + spanHalf * 0.78, y: cupY - 96 }, 24),
        }]
      : []),
    {
      color: OPP_BLACK,
      width: 10.5,
      points: sampleHandLoop(cx - spanHalf + 18, cupY, 64, 96, rng, { steps: 24, wobble: 0.14, overrunRad: 0.24 }),
    },
    {
      color: OPP_BLACK,
      width: 10.5,
      points: sampleHandLoop(cx + spanHalf - 18, cupY + 6, 62, 98, rng, { steps: 24, wobble: 0.14, overrunRad: -0.2 }),
    },
    {
      color: OPP_BLUE,
      width: 9,
      points: sampleHandLoop(cx - spanHalf + 54, cupY, 24, 66, rng, { steps: 18, wobble: 0.15, overrunRad: 0.2 }),
    },
    {
      color: OPP_BLUE,
      width: 9,
      points: sampleHandLoop(cx + spanHalf - 54, cupY + 6, 24, 66, rng, { steps: 18, wobble: 0.15, overrunRad: -0.16 }),
    },
    {
      color: OPP_MUSTARD,
      width: 8.5,
      points: sampleHandLoop(cx - 24 + noteDx, cupY + 18, 22, 17, rng, { steps: 16, wobble: 0.15, overrunRad: 0.18 }),
    },
    {
      color: OPP_MUSTARD,
      width: 8.5,
      points: [
        ...sampleBentLine({ x: cx - 6 + noteDx, y: cupY + 16 }, { x: cx + 2 + noteDx, y: cupY - 88 }, 4, 10),
        ...sampleCubic({ x: cx + 2 + noteDx, y: cupY - 88 }, { x: cx + 48 + noteDx, y: cupY - 68 }, { x: cx + 58 + noteDx, y: cupY - 32 }, { x: cx + 30 + noteDx, y: cupY - 12 }, 10),
      ],
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildSneakerReference(): StrokePath[] {
  return [
    {
      color: INK,
      width: 10,
      points: [
        ...sampleLine({ x: 214, y: 472 }, { x: 224, y: 274 }, 16),
        ...sampleCubic({ x: 224, y: 274 }, { x: 280, y: 294 }, { x: 344, y: 284 }, { x: 384, y: 242 }, 14),
        ...sampleCubic({ x: 384, y: 242 }, { x: 474, y: 332 }, { x: 562, y: 374 }, { x: 696, y: 394 }, 20),
        ...sampleCubic({ x: 696, y: 394 }, { x: 766, y: 412 }, { x: 774, y: 452 }, { x: 746, y: 472 }, 14),
      ],
    },
    {
      color: INK,
      width: 10,
      points: [
        ...sampleLine({ x: 210, y: 472 }, { x: 752, y: 472 }, 22),
        ...sampleLine({ x: 752, y: 472 }, { x: 752, y: 526 }, 8),
        ...sampleLine({ x: 752, y: 526 }, { x: 210, y: 526 }, 22),
        ...sampleLine({ x: 210, y: 526 }, { x: 210, y: 472 }, 8),
      ],
    },
    {
      color: TOMATO,
      width: 10,
      points: sampleCubic({ x: 292, y: 424 }, { x: 374, y: 446 }, { x: 474, y: 414 }, { x: 536, y: 368 }, 16),
    },
    { color: COBALT, width: 8, points: sampleLine({ x: 416, y: 296 }, { x: 456, y: 274 }, 8) },
    { color: COBALT, width: 8, points: sampleLine({ x: 462, y: 334 }, { x: 502, y: 310 }, 8) },
    { color: COBALT, width: 8, points: sampleLine({ x: 514, y: 366 }, { x: 554, y: 342 }, 8) },
  ];
}

function buildSneakerOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Distinctly off-center chunky high-top OR compact short retro sneaker (both differ cleanly in proportion from ref)
  const dir = rng() > 0.5 ? 1 : -1;
  const dx = dir * (34 + rng() * 22);
  const dy = (rng() - 0.5) * 38;
  const highTop = rng() > 0.45;
  const collarTopY = (highTop ? 178 : 332) + dy + (rng() - 0.5) * 16;
  const soleY = (highTop ? 512 : 454) + dy;
  const heelX = 248 + dx;
  const toeX = (highTop ? 682 : 668) + dx;

  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: [
        ...sampleBentLine({ x: heelX, y: soleY - 6 }, { x: heelX + 10, y: collarTopY }, -7, 16),
        ...sampleCubic({ x: heelX + 10, y: collarTopY }, { x: heelX + 70, y: collarTopY + 34 }, { x: heelX + 124, y: collarTopY + 18 }, { x: heelX + 164, y: collarTopY - 18 }, 14),
        ...sampleCubic({ x: heelX + 164, y: collarTopY - 18 }, { x: heelX + 236, y: collarTopY + (soleY - collarTopY) * 0.42 }, { x: heelX + 304, y: soleY - 92 }, { x: toeX - 42, y: soleY - 78 }, 20),
        ...sampleCubic({ x: toeX - 42, y: soleY - 78 }, { x: toeX + 26, y: soleY - 66 }, { x: toeX + 30, y: soleY - 26 }, { x: toeX - 6, y: soleY - 6 }, 14),
      ],
    },
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: [
        ...sampleBentLine({ x: heelX - 6, y: soleY }, { x: toeX, y: soleY - 8 }, 8, 22),
        ...sampleBentLine({ x: toeX, y: soleY - 8 }, { x: toeX - 6, y: soleY + 68 }, 3, 8),
        ...sampleBentLine({ x: toeX - 6, y: soleY + 68 }, { x: heelX - 2, y: soleY + 74 }, -7, 22),
        ...sampleBentLine({ x: heelX - 2, y: soleY + 74 }, { x: heelX - 4, y: soleY + 10 }, 3, 8),
      ],
    },
    {
      color: OPP_RED,
      width: 10.5,
      points: sampleCubic({ x: heelX + 58, y: soleY - 52 }, { x: heelX + 144, y: soleY - 12 }, { x: heelX + 234, y: soleY - 58 }, { x: heelX + 290, y: soleY - 102 }, 16),
    },
    { color: OPP_BLUE, width: 8.5, points: sampleBentLine({ x: heelX + 186, y: collarTopY + (soleY - collarTopY) * 0.24 }, { x: heelX + 230, y: collarTopY + (soleY - collarTopY) * 0.14 }, -3, 8) },
    { color: OPP_BLUE, width: 8.5, points: sampleBentLine({ x: heelX + 224, y: collarTopY + (soleY - collarTopY) * 0.44 }, { x: heelX + 268, y: collarTopY + (soleY - collarTopY) * 0.34 }, 3, 8) },
    ...(rng() > 0.35
      ? [{ color: OPP_BLUE, width: 8.5, points: sampleBentLine({ x: heelX + 268, y: collarTopY + (soleY - collarTopY) * 0.62 }, { x: heelX + 312, y: collarTopY + (soleY - collarTopY) * 0.52 }, -3, 8) }]
      : []),
  ];

  return applyCoherentHandMotion(raw, rng);
}

function buildBalloonReference(): StrokePath[] {
  return [
    {
      color: INK,
      width: 10,
      points: [
        ...sampleCubic({ x: 432, y: 432 }, { x: 264, y: 314 }, { x: 282, y: 112 }, { x: 480, y: 112 }, 26),
        ...sampleCubic({ x: 480, y: 112 }, { x: 678, y: 112 }, { x: 696, y: 314 }, { x: 528, y: 432 }, 26),
        ...sampleLine({ x: 528, y: 432 }, { x: 432, y: 432 }, 10),
      ],
    },
    { color: COBALT, width: 8, points: sampleCubic({ x: 480, y: 114 }, { x: 374, y: 174 }, { x: 364, y: 320 }, { x: 452, y: 430 }, 20) },
    { color: COBALT, width: 8, points: sampleCubic({ x: 480, y: 114 }, { x: 586, y: 174 }, { x: 596, y: 320 }, { x: 508, y: 430 }, 20) },
    { color: TOMATO, width: 10, points: sampleCubic({ x: 312, y: 262 }, { x: 410, y: 288 }, { x: 550, y: 288 }, { x: 648, y: 262 }, 20) },
    { color: INK, width: 6, points: sampleLine({ x: 438, y: 432 }, { x: 448, y: 506 }, 8) },
    { color: INK, width: 6, points: sampleLine({ x: 522, y: 432 }, { x: 512, y: 506 }, 8) },
    {
      color: OCHRE,
      width: 9,
      points: [
        ...sampleLine({ x: 432, y: 506 }, { x: 528, y: 506 }, 10),
        ...sampleLine({ x: 528, y: 506 }, { x: 516, y: 596 }, 10),
        ...sampleLine({ x: 516, y: 596 }, { x: 444, y: 596 }, 10),
        ...sampleLine({ x: 444, y: 596 }, { x: 432, y: 506 }, 10),
      ],
    },
  ];
}

function buildBalloonOpponent(seed: number): StrokePath[] {
  const rng = createSeededRng(seed);
  // Off-center compact high-floating OR wide plump teardrop balloon with tilted basket
  const dir = rng() > 0.5 ? 1 : -1;
  const cx = 480 + dir * (44 + rng() * 28);
  const compact = rng() > 0.45;
  const crownY = (compact ? 142 : 96) + (rng() - 0.5) * 18;
  const neckY = (compact ? 404 : 472) + (rng() - 0.5) * 20;
  const shoulderW = (compact ? 164 : 264) + (rng() - 0.5) * 20;
  const basketShift = -dir * (10 + rng() * 14);

  const raw: StrokePath[] = [
    {
      color: OPP_BLACK,
      width: 10.5,
      isOutline: true,
      points: [
        ...sampleCubic({ x: cx - 50, y: neckY }, { x: cx - shoulderW, y: (crownY + neckY) * 0.52 }, { x: cx - shoulderW * 0.88, y: crownY }, { x: cx, y: crownY }, 26),
        ...sampleCubic({ x: cx, y: crownY }, { x: cx + shoulderW * 0.9, y: crownY }, { x: cx + shoulderW, y: (crownY + neckY) * 0.54 }, { x: cx + 52, y: neckY - 4 }, 26),
        ...sampleBentLine({ x: cx + 52, y: neckY - 4 }, { x: cx - 48, y: neckY + 2 }, 5, 10),
      ],
    },
    {
      color: OPP_BLUE,
      width: 8.5,
      points: sampleCubic({ x: cx - 4, y: crownY + 10 }, { x: cx - shoulderW * 0.56, y: crownY + 74 }, { x: cx - shoulderW * 0.56, y: neckY - 102 }, { x: cx - 24, y: neckY - 14 }, 20),
    },
    {
      color: OPP_BLUE,
      width: 8.5,
      points: sampleCubic({ x: cx + 4, y: crownY + 10 }, { x: cx + shoulderW * 0.56, y: crownY + 76 }, { x: cx + shoulderW * 0.56, y: neckY - 102 }, { x: cx + 24, y: neckY - 14 }, 20),
    },
    {
      color: OPP_RED,
      width: 10.5,
      points: sampleCubic({ x: cx - shoulderW * 0.72, y: (crownY + neckY) * 0.48 - 22 }, { x: cx - 64, y: (crownY + neckY) * 0.48 + 46 }, { x: cx + 68, y: (crownY + neckY) * 0.48 + 42 }, { x: cx + shoulderW * 0.74, y: (crownY + neckY) * 0.48 - 26 }, 20),
    },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: cx - 44, y: neckY }, { x: cx - 36 + basketShift, y: neckY + 54 }, 3, 8) },
    { color: OPP_BLACK, width: 7, points: sampleBentLine({ x: cx + 46, y: neckY }, { x: cx + 36 + basketShift, y: neckY + 54 }, -3, 8) },
    {
      color: OPP_MUSTARD,
      width: 9.5,
      points: [
        ...sampleBentLine({ x: cx - 58 + basketShift, y: neckY + 58 }, { x: cx + 60 + basketShift, y: neckY + 54 }, -3, 10),
        ...sampleBentLine({ x: cx + 60 + basketShift, y: neckY + 54 }, { x: cx + 46 + basketShift, y: neckY + 132 }, 3, 10),
        ...sampleBentLine({ x: cx + 46 + basketShift, y: neckY + 132 }, { x: cx - 46 + basketShift, y: neckY + 130 }, 4, 10),
        ...sampleBentLine({ x: cx - 46 + basketShift, y: neckY + 130 }, { x: cx - 56 + basketShift, y: neckY + 64 }, -3, 10),
      ],
    },
  ];

  return applyCoherentHandMotion(raw, rng);
}

export const TOPICS: DoodleTopic[] = [
  {
    id: 'cat',
    number: '01',
    title: '고양이',
    referenceStrokes: buildCatReference(),
    buildOpponentStrokes: buildCatOpponent,
  },
  {
    id: 'umbrella',
    number: '02',
    title: '우산',
    referenceStrokes: buildUmbrellaReference(),
    buildOpponentStrokes: buildUmbrellaOpponent,
  },
  {
    id: 'octopus',
    number: '03',
    title: '문어',
    referenceStrokes: buildOctopusReference(),
    buildOpponentStrokes: buildOctopusOpponent,
  },
  {
    id: 'rocket',
    number: '04',
    title: '로켓',
    referenceStrokes: buildRocketReference(),
    buildOpponentStrokes: buildRocketOpponent,
  },
  {
    id: 'cactus',
    number: '05',
    title: '선인장',
    referenceStrokes: buildCactusReference(),
    buildOpponentStrokes: buildCactusOpponent,
  },
  {
    id: 'bicycle',
    number: '06',
    title: '자전거',
    referenceStrokes: buildBicycleReference(),
    buildOpponentStrokes: buildBicycleOpponent,
  },
  {
    id: 'strawberry',
    number: '07',
    title: '딸기',
    referenceStrokes: buildStrawberryReference(),
    buildOpponentStrokes: buildStrawberryOpponent,
  },
  {
    id: 'donut',
    number: '08',
    title: '도넛',
    referenceStrokes: buildDonutReference(),
    buildOpponentStrokes: buildDonutOpponent,
  },
  {
    id: 'icecream',
    number: '09',
    title: '아이스크림',
    referenceStrokes: buildIceCreamReference(),
    buildOpponentStrokes: buildIceCreamOpponent,
  },
  {
    id: 'watermelon',
    number: '10',
    title: '수박',
    referenceStrokes: buildWatermelonReference(),
    buildOpponentStrokes: buildWatermelonOpponent,
  },
  {
    id: 'penguin',
    number: '11',
    title: '펭귄',
    referenceStrokes: buildPenguinReference(),
    buildOpponentStrokes: buildPenguinOpponent,
  },
  {
    id: 'rabbit',
    number: '12',
    title: '토끼',
    referenceStrokes: buildRabbitReference(),
    buildOpponentStrokes: buildRabbitOpponent,
  },
  {
    id: 'whale',
    number: '13',
    title: '고래',
    referenceStrokes: buildWhaleReference(),
    buildOpponentStrokes: buildWhaleOpponent,
  },
  {
    id: 'snail',
    number: '14',
    title: '달팽이',
    referenceStrokes: buildSnailReference(),
    buildOpponentStrokes: buildSnailOpponent,
  },
  {
    id: 'camera',
    number: '15',
    title: '카메라',
    referenceStrokes: buildCameraReference(),
    buildOpponentStrokes: buildCameraOpponent,
  },
  {
    id: 'headphone',
    number: '16',
    title: '헤드폰',
    referenceStrokes: buildHeadphoneReference(),
    buildOpponentStrokes: buildHeadphoneOpponent,
  },
  {
    id: 'sneaker',
    number: '17',
    title: '운동화',
    referenceStrokes: buildSneakerReference(),
    buildOpponentStrokes: buildSneakerOpponent,
  },
  {
    id: 'balloon',
    number: '18',
    title: '열기구',
    referenceStrokes: buildBalloonReference(),
    buildOpponentStrokes: buildBalloonOpponent,
  },
];

/**
 * Pure Fisher-Yates shuffle over the full topic pool that guarantees the first
 * item of a new cycle never matches `avoidFirstId` (preventing boundary repeats).
 */
export function shuffleTopicPool(
  pool: readonly DoodleTopic[] = TOPICS,
  avoidFirstId: TopicId | null = null,
  rng: () => number = Math.random,
): TopicId[] {
  const ids = pool.map((t) => t.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  if (avoidFirstId && ids.length > 1 && ids[0] === avoidFirstId) {
    const swapIdx = 1 + Math.floor(rng() * (ids.length - 1));
    const tmp = ids[0];
    ids[0] = ids[swapIdx];
    ids[swapIdx] = tmp;
  }
  return ids;
}

/**
 * Pure cycle-bag drawer: consumes all topics in a shuffled permutation before
 * reshuffling the full pool without repeating across the cycle boundary.
 */
export function drawFromTopicCycle(
  remainingIds: readonly TopicId[],
  previousTopicId: TopicId | null,
  rng: () => number = Math.random,
): { topic: DoodleTopic; remainingIds: TopicId[] } {
  const queue =
    remainingIds.length > 0
      ? [...remainingIds]
      : shuffleTopicPool(TOPICS, previousTopicId, rng);

  const [nextId, ...rest] = queue;
  const topic = TOPICS.find((t) => t.id === nextId) ?? TOPICS[0];
  return {
    topic,
    remainingIds: rest,
  };
}

export function pickNextRandomTopic(previousTopicId: TopicId | null): DoodleTopic {
  const candidates = previousTopicId
    ? TOPICS.filter((t) => t.id !== previousTopicId)
    : TOPICS;
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx] ?? TOPICS[0];
}
