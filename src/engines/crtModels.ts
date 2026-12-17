// src/engines/crtModels.ts
// CRT Unlocked entry models (PDF pp.18-22) + CRT SMT (PDF pp.25-28).
// Pure functions, no imports from analysis.ts (avoids circular deps).
//
// All detectors are written for the BULLISH case on a "view" of the candles.
// For bearish CRT the candles are mirrored (prices negated, h<->l) and the
// results are mirrored back, so bullish and bearish logic can never drift apart.

import { AggregatedCandle, Candle } from '../types/market';

export type CrtModelKind = 'MODEL1' | 'OTE' | 'KOD';

export interface CrtModelHit {
  kind: CrtModelKind;
  direction: 1 | -1;
  idx: number; // M5 index where the entry trigger confirmed
  entry: number;
  stop: number; // structural invalidation (not the ATR stop)
  note: string;
}

// PDF says "50-886%" -> read as 50% to 88.6% of the leg.
export const CRT_OTE_LOW = 0.5;
export const CRT_OTE_HIGH = 0.886;
export const CRT_OTE_ENTRY = 0.705; // assumption: classic OTE sweet spot inside the 50-88.6 band

type RawHit = Omit<CrtModelHit, 'direction'>;

const mirror = (c: Candle): Candle => ({ t: c.t, o: -c.o, h: -c.l, l: -c.h, c: -c.c });

// ---------------------------------------------------------------------------
// Model #1 (PDF p.18, 1A/1B)
// Bullish: thick DOWN-close candle digs below the old low (CRT low). Once price
// closes above that candle (and leaves an FVG), the candle is the entry.
// Bearish (mirror): thick UP-close candle stabs the old high, price closes below
// it; the PDF does not require an FVG on the bearish side, so requireFvg=false.
// ---------------------------------------------------------------------------
function model1(
  v: Candle[],
  start: number,
  end: number,
  sweepLow: number,
  atr: number[],
  requireFvg: boolean
): RawHit | null {
  for (let i = Math.max(start, 0); i <= end; i++) {
    const k = v[i];
    const body = k.o - k.c; // down-close in the bullish view
    const a = atr[i];
    if (!(body > 0) || !Number.isFinite(a)) continue;
    if (body < 0.8 * a || body < 0.5 * (k.h - k.l)) continue; // "thick"
    if (!(k.l < sweepLow)) continue; // must dig into the old low

    for (let j = i + 1; j <= end; j++) {
      if (v[j].c < k.l) break; // traded back through it -> invalid
      if (v[j].c > k.o) {
        let fvg = !requireFvg;
        for (let m = i + 2; m <= j && !fvg; m++) {
          if (v[m].l > v[m - 2].h) fvg = true;
        }
        if (!fvg) continue;
        return {
          kind: 'MODEL1',
          idx: j,
          entry: k.o,
          stop: k.l,
          note: 'Model #1: thick candle at old extreme, closed through it',
        };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// CRT OTE (PDF p.18, 2A/2B)
// Impulsive leg that breaks structure after the sweep, then a deep retracement
// into 50-88.6% of that leg. The PDF wording on shift direction is inconsistent
// between 2A and 2B, so this uses the standard reading: the leg is the
// post-sweep displacement toward the CRT target; you buy/sell the pullback.
// ---------------------------------------------------------------------------
function ote(v: Candle[], start: number, end: number, sweepLow: number): RawHit | null {
  let sw = -1;
  let top = -Infinity;
  let topIdx = -1;
  let broke = false;
  let preHigh = Infinity;

  for (let j = Math.max(start, 0); j <= end; j++) {
    const k = v[j];
    if (k.l < sweepLow && (sw < 0 || k.l < v[sw].l)) {
      // new (lower) sweep low -> restart the leg
      sw = j;
      top = -Infinity;
      topIdx = -1;
      broke = false;
      const prev = v.slice(Math.max(0, j - 6), j);
      preHigh = prev.length ? Math.max(...prev.map((x) => x.h)) : k.h;
      continue;
    }
    if (sw < 0) continue;

    if (k.h > top) {
      top = k.h;
      topIdx = j;
    }
    if (k.c > preHigh) broke = true; // structure break
    if (!broke) continue;

    const leg = top - v[sw].l;
    if (leg <= 0) continue;
    const entryPx = top - CRT_OTE_ENTRY * leg;
    const zoneBot = top - CRT_OTE_HIGH * leg;

    if (j > topIdx && k.l <= entryPx) {
      if (k.c < zoneBot) return null; // retraced too deep, leg failed
      return {
        kind: 'OTE',
        idx: j,
        entry: entryPx,
        stop: v[sw].l,
        note: 'CRT OTE: retrace into 50-88.6% of the post-sweep leg',
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Kiss of Death turtle soup (PDF p.18, 3A/3B)
// After the sweep, price trades to AND closes beyond the 50% of the CRT. Then
// one last accumulation and one last turtle soup (minor swing low is swept and
// reclaimed) before the final target.
// ---------------------------------------------------------------------------
function kod(
  v: Candle[],
  start: number,
  end: number,
  sweepLow: number,
  mid: number,
  target: number
): RawHit | null {
  let seenSweep = false;
  let m = -1;
  for (let i = Math.max(start, 0); i <= end; i++) {
    if (v[i].l < sweepLow) seenSweep = true;
    if (seenSweep && v[i].c > mid) {
      m = i;
      break;
    }
  }
  if (m < 0) return null;

  for (let s = m + 1; s <= end - 3; s++) {
    const isSwingLow =
      v[s].l < v[s - 1].l && v[s].l < v[s - 2].l && v[s].l <= v[s + 1].l && v[s].l <= v[s + 2].l;
    if (!isSwingLow) continue;

    for (let j = s + 3; j <= end; j++) {
      if (v[j].h >= target) break; // target already delivered
      if (v[j].l < v[s].l) {
        if (v[j].c > v[s].l) {
          return {
            kind: 'KOD',
            idx: j,
            entry: v[j].c,
            stop: v[j].l,
            note: 'Kiss of Death: last turtle soup after the 50% close',
          };
        }
        break; // real break of the low, not a soup
      }
    }
  }
  return null;
}

/**
 * Detect Model #1, CRT OTE and Kiss of Death inside [startIdx, endIdx] (M5 indices).
 * d = CRT direction: 1 bullish (C2 swept C1 low), -1 bearish (C2 swept C1 high).
 */
export function detectCrtModels(
  candles: Candle[],
  d: 1 | -1,
  c1: { h: number; l: number },
  startIdx: number,
  endIdx: number,
  atrArr: number[]
): CrtModelHit[] {
  if (endIdx <= startIdx || candles.length === 0) return [];
  const sgn = d > 0 ? 1 : -1;
  const v = d > 0 ? candles : candles.map(mirror);
  const sweepLow = d > 0 ? c1.l : -c1.h;
  const target = d > 0 ? c1.h : -c1.l;
  const mid = ((c1.h + c1.l) / 2) * sgn;
  const end = Math.min(endIdx, candles.length - 1);

  const raw = [
    model1(v, startIdx, end, sweepLow, atrArr, d > 0),
    ote(v, startIdx, end, sweepLow),
    kod(v, startIdx, end, sweepLow, mid, target),
  ];

  const out: CrtModelHit[] = [];
  for (const h of raw) {
    if (!h) continue;
    out.push({ ...h, direction: d, entry: h.entry * sgn, stop: h.stop * sgn });
  }
  return out;
}

// ---------------------------------------------------------------------------
// CRT SMT (PDF pp.25-28)
// One asset's candle turtle-soups the CRT high/low while the correlated asset's
// candle does NOT take the same level.
// Only pairs that exist in MARKETS and correlate positively are listed
// (the PDF's EUR-DXY, ES-NQ and BTC-ETH pairs are not all available on Deriv).
// ---------------------------------------------------------------------------
export const CRT_SMT_PAIRS: Array<[string, string]> = [
  ['frxXAUUSD', 'frxXAGUSD'], // XAU-XAG
  ['frxEURUSD', 'frxGBPUSD'], // EU-GU (positively correlated)
];

export interface CrtSmtHit {
  direction: 1 | -1; // -1: high swept on one asset only (bearish), 1: low swept (bullish)
  level: 'high' | 'low';
  sweptSymbol: string;
  heldSymbol: string;
  c1Time: number;
  c2Time: number;
}

function sweepOf(x2: AggregatedCandle, x1: AggregatedCandle, side: 'high' | 'low') {
  return side === 'high'
    ? { swept: x2.h > x1.h, reclaimed: x2.c < x1.h }
    : { swept: x2.l < x1.l, reclaimed: x2.c > x1.l };
}

export function detectCrtSmt(
  aggA: AggregatedCandle[],
  aggB: AggregatedCandle[],
  symA: string,
  symB: string
): CrtSmtHit | null {
  if (aggA.length < 2 || aggB.length < 2) return null;
  const a2 = aggA[aggA.length - 1];
  const a1 = aggA[aggA.length - 2];
  const b2 = aggB[aggB.length - 1];
  const b1 = aggB[aggB.length - 2];
  if (a2.t !== b2.t || a1.t !== b1.t) return null; // candles must line up in time

  for (const side of ['high', 'low'] as const) {
    const sa = sweepOf(a2, a1, side);
    const sb = sweepOf(b2, b1, side);
    const direction: 1 | -1 = side === 'high' ? -1 : 1;
    if (sa.swept && sa.reclaimed && !sb.swept) {
      return { direction, level: side, sweptSymbol: symA, heldSymbol: symB, c1Time: a1.t, c2Time: a2.t };
    }
    if (sb.swept && sb.reclaimed && !sa.swept) {
      return { direction, level: side, sweptSymbol: symB, heldSymbol: symA, c1Time: a1.t, c2Time: a2.t };
    }
  }
  return null;
}
