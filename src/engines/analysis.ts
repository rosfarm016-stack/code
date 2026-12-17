import {
  AggregatedCandle,
  Candle,
  ChartOverlay,
  CrtAnalysis,
  CrtBreakdown,
  CrtCisdTrigger,
  CrtEntryZoneKind,
  CrtFormingSetup,
  CrtFormingSweepStage,
  CrtOutcomeCode,
  CrtPoi,
  CrtPoiCategory,
  CrtSignal,
  CrtSweepStatus,
  CrtTimeframe,
  CrtTradePlan,
  CrtTradeResultLabel,
  CrtWatchingRange,
  MarketSymbol,
  UtcWeekBounds,
} from '../types/market';

export const COLORS = {
  teal: '#2dd4bf',
  rose: '#e84e89',
  amber: '#fbbf24',
  sky: '#38bdf8',
  slate: '#94a3b8',
  white: '#f8fafc',
} as const;

export const MARKETS: MarketSymbol[] = [
  { label: 'XAU/USD', symbol: 'frxXAUUSD', category: 'Metals & Crypto' },
  { label: 'XAG/USD', symbol: 'frxXAGUSD', category: 'Metals & Crypto' },
  { label: 'GBP/JPY', symbol: 'frxGBPJPY', category: 'Forex' },
  { label: 'BTC/USD', symbol: 'cryBTCUSD', category: 'Metals & Crypto' },
  { label: 'US100', symbol: 'OTC_NDX', category: 'Indices & Synthetics' },
  { label: 'V75', symbol: 'R_75', category: 'Indices & Synthetics' },
  { label: 'STEP', symbol: 'stpRNG', category: 'Indices & Synthetics' },
  { label: 'V10 (1s)', symbol: '1HZ10V', category: 'Indices & Synthetics' },
  { label: 'V100 (1s)', symbol: '1HZ100V', category: 'Indices & Synthetics' },
  { label: 'Jump 50', symbol: 'JD50', category: 'Indices & Synthetics' },
  { label: 'EUR/USD', symbol: 'frxEURUSD', category: 'Forex' },
  { label: 'GBP/USD', symbol: 'frxGBPUSD', category: 'Forex' },
  { label: 'USD/JPY', symbol: 'frxUSDJPY', category: 'Forex' },
  { label: 'AUD/USD', symbol: 'frxAUDUSD', category: 'Forex' },
  { label: 'USD/CAD', symbol: 'frxUSDCAD', category: 'Forex' },
  { label: 'EUR/GBP', symbol: 'frxEURGBP', category: 'Forex' },
  { label: 'NZD/USD', symbol: 'frxNZDUSD', category: 'Forex' },
  { label: 'USD/CHF', symbol: 'frxUSDCHF', category: 'Forex' },
];

export function getDecimals(price: number): number {
  if (price > 1000) return 2;
  if (price > 100) return 3;
  if (price > 10) return 4;
  return 5;
}

export function formatPrice(price: number | null | undefined): string {
  if (price == null || Number.isNaN(price)) return '–';
  return Number(price).toFixed(getDecimals(Number(price)));
}

export function formatTimestamp(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().slice(5, 16).replace('T', ' ');
}

export function formatTimeOnly(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().slice(11, 16);
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function formatUtcShortDate(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000);
  const mon = SHORT_MONTHS[d.getUTCMonth()];
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${mon} ${day}`;
}

export function getUtcWeekBounds(nowSec: number): UtcWeekBounds {
  const d = new Date(nowSec * 1000);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  const currentWeekStart = Math.floor(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysSinceMonday, 0, 0, 0, 0) /
      1000
  );
  return {
    prevWeekStart: currentWeekStart - 7 * 86400,
    currentWeekStart,
    nextWeekStart: currentWeekStart + 7 * 86400,
  };
}

export function aggregateCandles(candles: Candle[], seconds: number): AggregatedCandle[] {
  const out: AggregatedCandle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const k = candles[i];
    const t = Math.floor(k.t / seconds) * seconds;
    const last = out[out.length - 1];
    if (last && last.t === t) {
      last.h = Math.max(last.h, k.h);
      last.l = Math.min(last.l, k.l);
      last.c = k.c;
      last.i1 = i;
    } else {
      out.push({ t, o: k.o, h: k.h, l: k.l, c: k.c, i0: i, i1: i });
    }
  }
  return out;
}

export function getPoiCategory(kind: string): CrtPoiCategory {
  if (kind.includes('IFVG')) return 'IFVG';
  if (kind.includes('FVG')) return 'FVG';
  if (kind.includes('OB')) return 'OB';
  return 'S/R';
}

export function summarizeSignals(signals: CrtSignal[]): CrtBreakdown {
  let wins = 0;
  let breakevens = 0;
  let losses = 0;
  let open = 0;
  let tp1Hits = 0;
  let tp2Hits = 0;
  let tp3Hits = 0;
  let totalR = 0;

  for (const z of signals) {
    const t = z.trade;
    if (!t) continue;
    const outcome = t.outcomeType;
    if (
      outcome !== 'win' &&
      outcome !== 'be' &&
      outcome !== 'sl' &&
      outcome !== 'in_trade'
    ) {
      continue;
    }

    if (t.maxTpHit >= 1) tp1Hits++;
    if (t.maxTpHit >= 2) tp2Hits++;
    if (t.maxTpHit >= 3) tp3Hits++;

    if (outcome === 'win') {
      wins++;
      totalR += t.rResult ?? (t.maxTpHit === 3 ? 3 : 2);
    } else if (outcome === 'be') {
      breakevens++;
      totalR += t.rResult ?? 0.5;
    } else if (outcome === 'sl') {
      losses++;
      totalR -= 1;
    } else {
      open++;
    }
  }

  const total = wins + losses;
  const resolvedCount = wins + breakevens + losses;
  return {
    wins,
    breakevens,
    losses,
    open,
    tp1Hits,
    tp2Hits,
    tp3Hits,
    total,
    resolvedCount,
    totalR,
    avgR: resolvedCount > 0 ? totalR / resolvedCount : null,
    winRatePct: total > 0 ? Math.round((100 * wins) / total) : null,
  };
}

function summarizeCrtDirection(signals: CrtSignal[], dir: 1 | -1): CrtBreakdown {
  return summarizeSignals(signals.filter((z) => z.d === dir));
}

export function summarizeCrtRange(
  signals: CrtSignal[],
  startSec?: number,
  endSec?: number
): CrtBreakdown {
  return summarizeSignals(
    signals.filter((z) => {
      if (startSec != null && z.w.t < startSec) return false;
      if (endSec != null && z.w.t >= endSec) return false;
      return true;
    })
  );
}

const CRT_ENTRY_MID_RATIO = 0; // EM = 0: entry at the near zone edge on retest

// POI filter: the CRT sweep must happen at an H4 / Daily point of interest on the matching side
// (resistance for a high sweep, support for a low sweep): swing S/R, FVG, IFVG or OB.
// The zone must exist before candle 2 opens.
function computeCrtPois(candles: Candle[]): { pois: CrtPoi[]; tol: number } {
  const pois: CrtPoi[] = [];
  const add = (side: 1 | -1, lo: number, hi: number, te: number, kind: string) =>
    pois.push({ side, lo, hi, te, kind });
  let tol = 0;

  for (const s of [14400, 86400] as const) {
    const K = aggregateCandles(candles, s).slice(1, -1);
    const nm = s === 14400 ? 'H4' : 'D';
    const n = s === 14400 ? 3 : 2;
    if (K.length < 8) continue;

    const at =
      K.slice(-14).reduce((acc, k) => acc + (k.h - k.l), 0) / Math.min(14, K.length);
    const te = (i: number) => K[i].t + s;
    if (s === 14400) tol = 0.25 * at;

    for (let i = n; i < K.length - n; i++) {
      let u = true;
      let w = true;
      for (let q = 1; q <= n; q++) {
        if (K[i - q].h >= K[i].h || K[i + q].h > K[i].h) u = false;
        if (K[i - q].l <= K[i].l || K[i + q].l < K[i].l) w = false;
      }
      if (u) add(-1, K[i].h, K[i].h, te(i + n), `${nm} resistance`);
      if (w) add(1, K[i].l, K[i].l, te(i + n), `${nm} support`);
    }

    for (let i = 2; i < K.length; i++) {
      const x = K[i - 2];
      const z = K[i];
      if (z.l > x.h) {
        add(1, x.h, z.l, te(i), `${nm} bullish FVG`);
        for (let j = i + 1; j < K.length; j++) {
          if (K[j].c < x.h) {
            add(-1, x.h, z.l, te(j), `${nm} bearish IFVG`);
            break;
          }
        }
      }
      if (z.h < x.l) {
        add(-1, z.h, x.l, te(i), `${nm} bearish FVG`);
        for (let j = i + 1; j < K.length; j++) {
          if (K[j].c > x.l) {
            add(1, z.h, x.l, te(j), `${nm} bullish IFVG`);
            break;
          }
        }
      }
    }

    for (let i = 1; i < K.length - 1; i++) {
      const x = K[i];
      const up = x.c > x.o;
      let ex = up ? 1e18 : -1e18;
      for (let j = i + 1; j <= Math.min(i + 3, K.length - 1); j++) {
        ex = up ? Math.min(ex, K[j].l) : Math.max(ex, K[j].h);
        if (
          up
            ? K[j].c < x.l && x.h - ex >= 1.5 * at
            : K[j].c > x.h && ex - x.l >= 1.5 * at
        ) {
          add(up ? -1 : 1, x.l, x.h, te(j), `${nm}${up ? ' bearish OB' : ' bullish OB'}`);
          break;
        }
      }
    }
  }

  return { pois, tol };
}

function findMatchingPoi(z: CrtSignal, pois: CrtPoi[], tol: number): CrtPoi | null {
  const band = z.d < 0 ? [z.a.h - tol, z.V + tol] : [z.V - tol, z.a.l + tol];
  const side: 1 | -1 = z.d < 0 ? -1 : 1;
  let matched: CrtPoi | null = null;
  for (const p of pois) {
    if (p.side === side && p.te <= z.b.t && p.hi >= band[0] && p.lo <= band[1]) {
      matched = p;
    }
  }
  return matched;
}

export function computeCRT(
  candles: Candle[],
  tfSeconds: CrtTimeframe = 14400,
  nowSec?: number
): CrtAnalysis {
  const aggregated = aggregateCandles(candles, tfSeconds).slice(1);
  const rawSignals: CrtSignal[] = [];

  for (let k = 1; k < aggregated.length - 1; k++) {
    const a = aggregated[k - 1];
    const b = aggregated[k];
    const bearish = b.h > a.h && b.l >= a.l && b.c < a.h && b.c > a.l;
    const bullish = b.l < a.l && b.h <= a.h && b.c > a.l && b.c < a.h;
    if (!bearish && !bullish) continue;

    const d: 1 | -1 = bearish ? -1 : 1;
    const F = bearish ? a.l : a.h;
    const V = bearish ? b.h : b.l;
    const w = aggregated[k + 1];

    let r: CrtOutcomeCode = 0;
    for (let i = w.i0; i <= w.i1 && r === 0; i++) {
      const x = candles[i];
      const hitVoid = d < 0 ? x.h >= V : x.l <= V;
      const hitFar = d < 0 ? x.l <= F : x.h >= F;
      if (hitVoid) r = 2;
      else if (hitFar) r = 1;
    }

    if (r === 0) {
      r = k + 1 === aggregated.length - 1 ? 0 : 3;
    }

    rawSignals.push({
      d,
      a,
      b,
      w,
      F,
      V,
      M: (a.h + a.l) / 2,
      r,
    });
  }

  const { pois, tol } = computeCrtPois(candles);
  const atrArr = computeATR(candles, 14);
  const validSignals: CrtSignal[] = [];

  for (const z of rawSignals) {
    const poi = findMatchingPoi(z, pois, tol);
    if (!poi) continue;
    const trade = computeCrtTrade(candles, z, atrArr);
    if (trade) {
      z.poi = poi;
      z.trade = trade;
      validSignals.push(z);
    }
  }

  const lastIdx = candles.length - 1;
  const labelTf = 'H4';
  let overlay: ChartOverlay = { boxes: [], lines: [], rangeY: [] };

  const latestSignal = validSignals[validSignals.length - 1] ?? null;
  const latestTrade = latestSignal?.trade ?? null;
  const live = !!latestSignal && !!latestTrade && latestTrade.out === 0;
  const hasActiveClosedSignal = live || latestTrade?.outcomeType === 'armed';
  const liveSignal = live ? latestSignal : null;

  const { formingSetup, formingLiveTrade } = computeFormingCrtState(
    candles,
    aggregated,
    pois,
    tol,
    atrArr,
    latestSignal,
    tfSeconds
  );

  if (
    (hasActiveClosedSignal || (!formingSetup && !formingLiveTrade)) &&
    latestSignal &&
    latestTrade &&
    latestTrade.entry != null &&
    latestTrade.fvgIndex != null &&
    latestTrade.zoneStartBar != null &&
    latestTrade.swIndex != null &&
    latestTrade.g0 != null &&
    latestTrade.g1 != null &&
    latestTrade.sl != null &&
    latestTrade.tp1 != null &&
    latestTrade.tp2 != null &&
    latestTrade.tp3 != null
  ) {
    const xe = live ? lastIdx + 6 : lastIdx;
    overlay = buildSignalOverlay(latestSignal, latestTrade, xe);
  }

  let watchingRange: CrtWatchingRange | null = null;

  if (aggregated.length >= 2) {
    const prevClosed = aggregated[aggregated.length - 2];
    const forming = aggregated[aggregated.length - 1];
    let sweepStatus: CrtSweepStatus = 'inside';

    if (
      forming.h > prevClosed.h &&
      forming.l >= prevClosed.l &&
      forming.c < prevClosed.h &&
      forming.c > prevClosed.l
    ) {
      sweepStatus = 'swept_high_inside';
    } else if (
      forming.l < prevClosed.l &&
      forming.h <= prevClosed.h &&
      forming.c > prevClosed.l &&
      forming.c < prevClosed.h
    ) {
      sweepStatus = 'swept_low_inside';
    } else if (forming.h > prevClosed.h && forming.c >= prevClosed.h) {
      sweepStatus = 'swept_high_outside';
    } else if (forming.l < prevClosed.l && forming.c <= prevClosed.l) {
      sweepStatus = 'swept_low_outside';
    }

    watchingRange = {
      high: prevClosed.h,
      low: prevClosed.l,
      mid: (prevClosed.h + prevClosed.l) / 2,
      candle1Time: prevClosed.t,
      formingTime: forming.t,
      formingClose: forming.c,
      sweepStatus,
    };
  }

  if (!hasActiveClosedSignal && formingSetup) {
    overlay = formingSetup.overlay;
  } else if (!hasActiveClosedSignal && formingLiveTrade?.trade) {
    overlay = buildSignalOverlay(formingLiveTrade, formingLiveTrade.trade, lastIdx + 6);
  } else if (!live && aggregated.length >= 3) {
    const prevClosed = aggregated[aggregated.length - 2];
    overlay.lines.push(
      {
        x0: prevClosed.i0,
        x1: lastIdx + 6,
        y: prevClosed.h,
        color: COLORS.amber,
        dash: 1,
        label: `${labelTf} high ${formatPrice(prevClosed.h)}`,
      },
      {
        x0: prevClosed.i0,
        x1: lastIdx + 6,
        y: prevClosed.l,
        color: COLORS.amber,
        dash: 1,
        label: `${labelTf} low ${formatPrice(prevClosed.l)}`,
      }
    );
  }

  const refNowSec = Math.max(
    nowSec ?? Math.floor(Date.now() / 1000),
    candles[candles.length - 1]?.t ?? 0
  );
  const weekBounds = getUtcWeekBounds(refNowSec);

  return {
    tfSeconds,
    signals: validSignals,
    aggregated,
    liveSignal,
    watchingRange,
    formingSetup,
    formingLiveTrade,
    latestTrade,
    overallStats: summarizeSignals(validSignals),
    bullStats: summarizeCrtDirection(validSignals, 1),
    bearStats: summarizeCrtDirection(validSignals, -1),
    prevWeekStats: summarizeCrtRange(
      validSignals,
      weekBounds.prevWeekStart,
      weekBounds.currentWeekStart
    ),
    thisWeekStats: summarizeCrtRange(
      validSignals,
      weekBounds.currentWeekStart,
      weekBounds.nextWeekStart
    ),
    zoneStats: {
      FVG: summarizeSignals(validSignals.filter((z) => z.trade?.entryKind === 'FVG')),
      IFVG: summarizeSignals(validSignals.filter((z) => z.trade?.entryKind === 'IFVG')),
      OB: summarizeSignals(validSignals.filter((z) => z.trade?.entryKind === 'OB')),
    },
    poiStats: {
      OB: summarizeSignals(
        validSignals.filter((z) => z.poi && getPoiCategory(z.poi.kind) === 'OB')
      ),
      FVG: summarizeSignals(
        validSignals.filter((z) => z.poi && getPoiCategory(z.poi.kind) === 'FVG')
      ),
      IFVG: summarizeSignals(
        validSignals.filter((z) => z.poi && getPoiCategory(z.poi.kind) === 'IFVG')
      ),
      'S/R': summarizeSignals(
        validSignals.filter((z) => z.poi && getPoiCategory(z.poi.kind) === 'S/R')
      ),
    },
    retestStats: {
      c2: summarizeSignals(validSignals.filter((z) => z.trade?.retestCandle === 2)),
      c3: summarizeSignals(validSignals.filter((z) => z.trade?.retestCandle === 3)),
    },
    weekBounds,
    recentSignals: validSignals.slice(-6).reverse(),
    overlay,
  };
}

function buildSignalOverlay(
  signal: CrtSignal,
  trade: CrtTradePlan,
  xe: number
): ChartOverlay {
  const overlay: ChartOverlay = { boxes: [], lines: [], rangeY: [] };
  if (
    trade.entry == null ||
    trade.fvgIndex == null ||
    trade.zoneStartBar == null ||
    trade.g0 == null ||
    trade.g1 == null ||
    trade.sl == null ||
    trade.tp1 == null ||
    trade.tp2 == null ||
    trade.tp3 == null
  ) {
    return overlay;
  }

  const col = signal.d > 0 ? COLORS.teal : COLORS.rose;
  const poi = signal.poi;

  if (poi) {
    if (poi.hi > poi.lo) {
      overlay.boxes.push({
        x0: signal.a.i0,
        x1: xe,
        y0: poi.lo,
        y1: poi.hi,
        fill: `${COLORS.amber}22`,
        stroke: COLORS.amber,
      });
    } else {
      overlay.lines.push({
        x0: signal.a.i0,
        x1: xe,
        y: poi.lo,
        color: COLORS.amber,
        width: 2,
        label: `${poi.kind} ${formatPrice(poi.lo)}`,
      });
    }
  }

  overlay.boxes.push(
    {
      x0: signal.a.i0,
      x1: signal.a.i1,
      y0: signal.a.l,
      y1: signal.a.h,
      fill: `${col}22`,
      stroke: col,
    },
    {
      x0: trade.zoneStartBar,
      x1: xe,
      y0: Math.min(trade.g0, trade.g1),
      y1: Math.max(trade.g0, trade.g1),
      fill: `${col}44`,
    }
  );

  overlay.lines.push(
    {
      x0: signal.b.i0,
      x1: xe,
      y: signal.F,
      color: col,
      dash: 1,
      label: `far side ${formatPrice(signal.F)}`,
    },
    {
      x0: signal.a.i0,
      x1: xe,
      y: signal.M,
      color: col,
      dash: 2,
    },
    ...(trade.cisdLevel != null && trade.cisdRunStartBar != null
      ? [
          {
            x0: trade.cisdRunStartBar,
            x1: xe,
            y: trade.cisdLevel,
            color: COLORS.sky,
            width: 1,
            dash: 2 as const,
            label: `CISD Ref ${formatPrice(trade.cisdLevel)}`,
          },
        ]
      : []),
    ...(trade.maxTpHit >= 1
      ? [
          {
            x0: trade.fvgIndex,
            x1: xe,
            y: trade.entry,
            color: COLORS.white,
            width: 2,
            label: `entry · SL BE ${formatPrice(trade.entry)}`,
          },
        ]
      : [
          {
            x0: trade.fvgIndex,
            x1: xe,
            y: trade.sl,
            color: COLORS.rose,
            width: 2,
            label: `SL 2 ATR ${formatPrice(trade.sl)}`,
          },
          {
            x0: trade.fvgIndex,
            x1: xe,
            y: trade.entry,
            color: COLORS.white,
            width: 2,
            label: `entry ${formatPrice(trade.entry)}`,
          },
        ]),
    {
      x0: trade.fvgIndex,
      x1: xe,
      y: trade.tp1,
      color: COLORS.teal,
      dash: 1,
      label: `TP1 ${formatPrice(trade.tp1)}`,
    },
    {
      x0: trade.fvgIndex,
      x1: xe,
      y: trade.tp2,
      color: COLORS.teal,
      dash: 1,
      label: `TP2 ${formatPrice(trade.tp2)}`,
    },
    {
      x0: trade.fvgIndex,
      x1: xe,
      y: trade.tp3,
      color: COLORS.teal,
      dash: 1,
      label: `TP3 ${formatPrice(trade.tp3)}`,
    }
  );

  return overlay;
}

function detectCisdInC2(
  candles: Candle[],
  startIdx: number,
  endIdx: number,
  d: 1 | -1,
  sweepLevel: number
): CrtCisdTrigger | null {
  if (endIdx < startIdx) return null;

  let sweptYet = false;
  let swIdx = startIdx;
  let runOpen: number | null = null;
  let runStartIdx = -1;
  let inDeliveryRun = false;
  let latestCisd: CrtCisdTrigger | null = null;

  for (let i = startIdx; i <= endIdx; i++) {
    const c = candles[i];
    if (d < 0 ? c.h > candles[swIdx].h : c.l < candles[swIdx].l) {
      swIdx = i;
      if (latestCisd && swIdx > latestCisd.swIdx) {
        latestCisd = null;
      }
    }
    if (d < 0 ? c.h > sweepLevel : c.l < sweepLevel) {
      sweptYet = true;
    }

    const withDelivery = d < 0 ? c.c > c.o : c.c < c.o;
    if (withDelivery) {
      if (!inDeliveryRun) {
        runOpen = c.o;
        runStartIdx = i;
        inDeliveryRun = true;
      }
    } else {
      inDeliveryRun = false;
      if (
        sweptYet &&
        runOpen !== null &&
        runStartIdx >= 0 &&
        (d < 0 ? c.c < runOpen && c.c < c.o : c.c > runOpen && c.c > c.o)
      ) {
        latestCisd = {
          cisdLevel: runOpen,
          cisdClose: c.c,
          cisdTime: c.t,
          cisdIdx: i,
          runStartIdx,
          swIdx,
        };
        runOpen = null;
        runStartIdx = -1;
      }
    }
  }

  return latestCisd;
}

interface EnterableM5Result {
  m5State: 'ready' | 'in_entry';
  zone: CandidateEntryZone;
  entry: number;
  atrUsed: number;
  r1: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  currentR: number | null;
}

interface FormingC2ActiveTrade {
  zone: CandidateEntryZone;
  fill: number;
  entry: number;
  atrUsed: number;
  r1: number;
  initialSl: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  maxTpHit: 0 | 1 | 2 | 3;
  currentR: number;
  sw: number;
}

interface C2ZonesCheckResult {
  enterable: EnterableM5Result | null;
  activeTrade: FormingC2ActiveTrade | null;
}

export function isArmedSignalEnterable(signal: CrtSignal, candles: Candle[]): boolean {
  const t = signal.trade;
  if (!t || t.outcomeType !== 'armed' || t.fvgIndex == null || t.tp1 == null) {
    return false;
  }
  const d = signal.d;
  const last = candles.length - 1;
  for (let j = t.fvgIndex + 1; j <= last; j++) {
    const q = candles[j];
    if (d < 0 ? q.l <= t.tp1 : q.h >= t.tp1) {
      return false;
    }
  }
  return true;
}

function findEnterableZoneInC2(
  candles: Candle[],
  c2: AggregatedCandle,
  d: 1 | -1,
  c1Low: number,
  c1High: number,
  c1Opposite: number,
  atrArr: number[]
): C2ZonesCheckResult {
  const last = candles.length - 1;
  const closedLim = last - 1;
  if (closedLim <= c2.i0 + 1) return { enterable: null, activeTrade: null };

  let sw = c2.i0;
  for (let i = c2.i0; i <= c2.i1 && i <= closedLim; i++) {
    if (d < 0 ? candles[i].h > candles[sw].h : candles[i].l < candles[sw].l) {
      sw = i;
    }
  }
  // If live forming M5 bar made a brand-new sweep extreme beyond closed M5 bars, wait for it to close
  if (d < 0 ? candles[last].h > candles[sw].h : candles[last].l < candles[sw].l) {
    return { enterable: null, activeTrade: null };
  }

  // Only inspect closed M5 bars (<= closedLim) inside C2 for formed M5 FVG / IFVG / OB zones from the sweep bar on
  const formedZones: CandidateEntryZone[] = [];

  for (let i = sw + 2; i <= closedLim; i++) {
    const x = candles[i];
    const y = candles[i - 2];
    if (d < 0 ? x.h < y.l : x.l > y.h) {
      formedZones.push({
        kind: 'FVG',
        top: d < 0 ? y.l : x.l,
        bot: d < 0 ? x.h : y.h,
        i,
        x0: i - 2,
      });
    }
  }

  for (let i = c2.i0 + 2; i <= closedLim; i++) {
    const x = candles[i];
    const y = candles[i - 2];
    if (!(d < 0 ? x.l > y.h : x.h < y.l)) continue;
    const top = d < 0 ? x.l : y.l;
    const bot = d < 0 ? y.h : x.h;
    for (let j = Math.max(i + 1, sw); j <= closedLim; j++) {
      if (d < 0 ? candles[j].c < bot : candles[j].c > top) {
        formedZones.push({ kind: 'IFVG', top, bot, i: j, x0: i - 2 });
        break;
      }
    }
  }

  for (let m = Math.max(c2.i0, sw - 2); m < closedLim; m++) {
    const x = candles[m];
    if (d > 0 ? x.c >= x.o : x.c <= x.o) continue;
    let ex = d > 0 ? -1e18 : 1e18;
    for (let j = m + 1; j <= Math.min(m + 3, closedLim); j++) {
      const q = candles[j];
      if (d > 0 ? q.c < q.o : q.c > q.o) break;
      ex = d > 0 ? Math.max(ex, q.h) : Math.min(ex, q.l);
      if (
        d > 0
          ? q.c > x.h && ex - x.l >= 1.5 * atrArr[j]
          : q.c < x.l && x.h - ex >= 1.5 * atrArr[j]
      ) {
        formedZones.push({ kind: 'OB', top: x.h, bot: x.l, i: j, x0: m });
        break;
      }
    }
  }

  formedZones.sort((a, b) => a.i - b.i);

  let readyResult: EnterableM5Result | null = null;
  let fallbackInEntry: EnterableM5Result | null = null;
  let activeTrade: FormingC2ActiveTrade | null = null;

  for (const zn of formedZones) {
    const near = d < 0 ? zn.bot : zn.top;
    const far = d < 0 ? zn.top : zn.bot;
    const entry = near + (far - near) * CRT_ENTRY_MID_RATIO;
    if (!(entry > c1Low && entry < c1High)) continue;

    const zoneAtr = atrArr[Math.max(0, zn.i)];
    const refTp1 =
      Number.isFinite(zoneAtr) && zoneAtr > 0 ? entry + d * 2 * zoneAtr : null;

    let fill = -1;
    let bad = false;
    let miss = false;

    for (let j = zn.i + 1; j <= last; j++) {
      const q = candles[j];
      if (d < 0 ? q.h >= near : q.l <= near) {
        // Only treat a body close through the zone as invalidation on closed M5 candles
        if (j < last && (d < 0 ? q.c >= zn.top : q.c <= zn.bot)) {
          bad = true;
        } else {
          fill = j;
        }
        break;
      }
      if (
        (d < 0 ? q.l <= c1Opposite : q.h >= c1Opposite) ||
        (refTp1 != null && (d < 0 ? q.l <= refTp1 : q.h >= refTp1))
      ) {
        miss = true;
        break;
      }
    }

    if (bad || miss) continue;

    const atrIdx = fill >= 0 ? Math.max(0, fill - 1) : last;
    const atrUsed = atrArr[atrIdx];
    if (!Number.isFinite(atrUsed) || atrUsed <= 0) continue;

    const r1 = 2 * atrUsed;
    const initialSl = entry - d * r1;
    const targets: [number, number, number] = [
      entry + d * r1,
      entry + d * 2 * r1,
      entry + d * 3 * r1,
    ];

    if (fill < 0) {
      if (!readyResult) {
        readyResult = {
          m5State: 'ready',
          zone: zn,
          entry,
          atrUsed,
          r1,
          sl: initialSl,
          tp1: targets[0],
          tp2: targets[1],
          tp3: targets[2],
          currentR: null,
        };
      }
      continue;
    }

    let hit = 0;
    let out: -1 | 0 | 1 = 0;
    for (let q = fill; q <= last && out === 0; q++) {
      const c = candles[q];
      const activeSl = hit >= 1 ? entry : initialSl;
      if (d < 0 ? c.h >= activeSl : c.l <= activeSl) {
        out = -1;
        break;
      }
      if (q > fill) {
        for (let t = 0; t < targets.length; t++) {
          if (d < 0 ? c.l <= targets[t] : c.h >= targets[t]) {
            hit = Math.max(hit, t + 1);
          }
        }
        if (hit === 3) out = 1;
      }
    }

    const curR = (d * (candles[last].c - entry)) / r1;
    if (out === 0) {
      if (!activeTrade || fill < activeTrade.fill) {
        activeTrade = {
          zone: zn,
          fill,
          entry,
          atrUsed,
          r1,
          initialSl,
          sl: hit >= 1 ? entry : initialSl,
          tp1: targets[0],
          tp2: targets[1],
          tp3: targets[2],
          maxTpHit: hit as 0 | 1 | 2 | 3,
          currentR: curR,
          sw,
        };
      }
      if (hit === 0 && curR >= -0.65 && curR <= 0.35 && !fallbackInEntry) {
        fallbackInEntry = {
          m5State: 'in_entry',
          zone: zn,
          entry,
          atrUsed,
          r1,
          sl: initialSl,
          tp1: targets[0],
          tp2: targets[1],
          tp3: targets[2],
          currentR: curR,
        };
      }
    }
  }

  return {
    enterable: readyResult ?? fallbackInEntry,
    activeTrade,
  };
}

function computeFormingCrtState(
  candles: Candle[],
  aggregated: AggregatedCandle[],
  pois: CrtPoi[],
  tol: number,
  atrArr: number[],
  latestSignal: CrtSignal | null,
  tfSeconds: CrtTimeframe
): { formingSetup: CrtFormingSetup | null; formingLiveTrade: CrtSignal | null } {
  if (aggregated.length < 2 || candles.length < 20) {
    return { formingSetup: null, formingLiveTrade: null };
  }

  const c1 = aggregated[aggregated.length - 2];
  const c2 = aggregated[aggregated.length - 1];

  // If Candle 1 already closed as a confirmed CRT (armed or live trade in Candle 3), skip C2 watch
  if (
    latestSignal &&
    latestSignal.b.t === c1.t &&
    (latestSignal.trade?.outcomeType === 'armed' || latestSignal.trade?.isOpen)
  ) {
    return { formingSetup: null, formingLiveTrade: null };
  }

  // Must have swept exactly ONE side of C1 (not an outside bar)
  const sweptHigh = c2.h > c1.h && c2.l >= c1.l;
  const sweptLow = c2.l < c1.l && c2.h <= c1.h;
  if (!sweptHigh && !sweptLow) return { formingSetup: null, formingLiveTrade: null };
  if (c2.h > c1.h && c2.l < c1.l) return { formingSetup: null, formingLiveTrade: null };

  const dir: 1 | -1 = sweptHigh ? -1 : 1;
  const c1Range = c1.h - c1.l;
  const lastIdx = candles.length - 1;
  if (c1Range <= 0 || lastIdx < c2.i0 + 2) {
    return { formingSetup: null, formingLiveTrade: null };
  }

  // Require the last closed M5 bar inside C2 to be inside C1 range (no harsh 8% buffer that drops zones near C1 boundary)
  const lastClosed = candles[lastIdx - 1];
  if (!lastClosed || lastClosed.t < c2.t) {
    return { formingSetup: null, formingLiveTrade: null };
  }
  const closedInside = lastClosed.c < c1.h && lastClosed.c > c1.l;
  if (!closedInside) return { formingSetup: null, formingLiveTrade: null };

  const stage: CrtFormingSweepStage = 'swept_inside';
  const targetSweepPrice = dir < 0 ? c1.h : c1.l;
  const c1Opposite = dir < 0 ? c1.l : c1.h;
  const c1Mid = (c1.h + c1.l) / 2;
  const elapsedSec = Math.max(0, candles[lastIdx].t + 300 - c2.t);
  const elapsedPct = Math.min(1, elapsedSec / tfSeconds);

  // Require exact H4/Daily POI alignment matching computeCRT's findMatchingPoi band
  const side: 1 | -1 = dir < 0 ? -1 : 1;
  const exactBand =
    dir < 0
      ? [c1.h - tol, Math.max(c1.h, c2.h) + tol]
      : [Math.min(c1.l, c2.l) - tol, c1.l + tol];

  let exactPoi: CrtPoi | null = null;
  for (const p of pois) {
    if (p.side !== side || p.te > c2.t) continue;
    if (p.hi >= exactBand[0] && p.lo <= exactBand[1]) {
      exactPoi = p;
    }
  }

  if (!exactPoi) return { formingSetup: null, formingLiveTrade: null };
  const poi = exactPoi;
  const poiProximity: CrtFormingSetup['poiProximity'] = 'exact';

  // Detect M5 CISD as an optional reference level (not required for entry)
  const cisdRef = detectCisdInC2(candles, c2.i0, lastIdx - 1, dir, targetSweepPrice);

  const { enterable: m5Check, activeTrade } = findEnterableZoneInC2(
    candles,
    c2,
    dir,
    c1.l,
    c1.h,
    c1Opposite,
    atrArr
  );

  let formingLiveTrade: CrtSignal | null = null;
  if (activeTrade) {
    const tStatus = `LIVE · ${activeTrade.zone.kind} retest in candle 2 · ${
      activeTrade.maxTpHit >= 1 ? `TP${activeTrade.maxTpHit} hit (SL at BE) · ` : ''
    }${activeTrade.currentR >= 0 ? '+' : ''}${activeTrade.currentR.toFixed(2)}R now`;
    formingLiveTrade = {
      d: dir,
      a: c1,
      b: c2,
      w: c2,
      F: c1Opposite,
      V: dir < 0 ? c2.h : c2.l,
      M: c1Mid,
      r: 0,
      poi,
      trade: {
        ok: true,
        direction: dir,
        entryKind: activeTrade.zone.kind,
        entry: activeTrade.entry,
        entryTime: candles[activeTrade.fill].t,
        isOpen: true,
        fvgIndex: activeTrade.zone.i,
        zoneStartBar: activeTrade.zone.x0,
        swIndex: activeTrade.sw,
        cisdLevel: cisdRef?.cisdLevel,
        cisdClose: cisdRef?.cisdClose,
        cisdTime: cisdRef?.cisdTime,
        cisdIdx: cisdRef?.cisdIdx,
        cisdRunStartBar: cisdRef?.runStartIdx,
        g1: activeTrade.zone.top,
        g0: activeTrade.zone.bot,
        atrUsed: activeTrade.atrUsed,
        r1: activeTrade.r1,
        initialSl: activeTrade.initialSl,
        sl: activeTrade.sl,
        tp1: activeTrade.tp1,
        tp2: activeTrade.tp2,
        tp3: activeTrade.tp3,
        maxTpHit: activeTrade.maxTpHit,
        retestCandle: 2,
        out: 0,
        tradeResult:
          activeTrade.maxTpHit === 2
            ? 'TP2'
            : activeTrade.maxTpHit === 1
              ? 'TP1'
              : 'open',
        rResult: null,
        currentR: activeTrade.currentR,
        statusText: tStatus,
        outcomeType: 'in_trade',
      },
    };
  }

  if (!m5Check) return { formingSetup: null, formingLiveTrade };

  const {
    m5State,
    zone,
    entry: entryPrice,
    atrUsed: validAtr,
    r1,
    sl,
    tp1,
    tp2,
    tp3,
    currentR,
  } = m5Check;

  // Deterministic CRT probability %
  let score = 50;
  const reasons: string[] = [
    `${poi.kind} aligned at C1 ${dir < 0 ? 'High' : 'Low'}`,
    `C2 swept C1 ${dir < 0 ? 'High' : 'Low'} & reclaimed inside`,
    ...(cisdRef
      ? [`M5 CISD Ref @ ${formatPrice(cisdRef.cisdLevel)}`]
      : []),
  ];

  if (m5State === 'ready') {
    score += 36;
    reasons.push(`M5 ${zone.kind} confirmed · Awaiting retest`);
  } else {
    score += 40;
    reasons.push(`M5 ${zone.kind} tapped · In entry window (${currentR != null && currentR >= 0 ? '+' : ''}${currentR != null ? currentR.toFixed(2) : '0.00'}R)`);
  }

  score += Math.round(elapsedPct * 8);
  const probability = Math.max(60, Math.min(96, Math.round(score)));

  const col = dir > 0 ? COLORS.teal : COLORS.rose;
  const xe = lastIdx + 6;
  const overlay: ChartOverlay = { boxes: [], lines: [], rangeY: [] };

  if (poi.hi > poi.lo) {
    overlay.boxes.push({
      x0: c1.i0,
      x1: xe,
      y0: poi.lo,
      y1: poi.hi,
      fill: `${COLORS.amber}22`,
      stroke: COLORS.amber,
    });
  } else {
    overlay.lines.push({
      x0: c1.i0,
      x1: xe,
      y: poi.lo,
      color: COLORS.amber,
      width: 2,
      label: `${poi.kind} ${formatPrice(poi.lo)}`,
    });
  }

  overlay.boxes.push(
    {
      x0: c1.i0,
      x1: c1.i1,
      y0: c1.l,
      y1: c1.h,
      fill: `${col}1e`,
      stroke: col,
    },
    {
      x0: zone.x0,
      x1: xe,
      y0: zone.bot,
      y1: zone.top,
      fill: `${col}44`,
    }
  );

  overlay.lines.push(
    {
      x0: c1.i0,
      x1: xe,
      y: targetSweepPrice,
      color: COLORS.amber,
      width: 1,
      dash: 1,
      label: `C1 ${dir < 0 ? 'High' : 'Low'} Swept ${formatPrice(targetSweepPrice)}`,
    },
    ...(cisdRef
      ? [
          {
            x0: cisdRef.runStartIdx,
            x1: xe,
            y: cisdRef.cisdLevel,
            color: COLORS.sky,
            width: 1,
            dash: 2 as const,
            label: `CISD Ref ${formatPrice(cisdRef.cisdLevel)}`,
          },
        ]
      : []),
    {
      x0: c1.i0,
      x1: xe,
      y: c1Mid,
      color: col,
      dash: 2,
    },
    {
      x0: c1.i0,
      x1: xe,
      y: c1Opposite,
      color: col,
      dash: 1,
      label: `C1 Opposite ${formatPrice(c1Opposite)}`,
    },
    {
      x0: zone.i,
      x1: xe,
      y: sl,
      color: COLORS.rose,
      width: 2,
      label: `SL 2 ATR ${formatPrice(sl)}`,
    },
    {
      x0: zone.i,
      x1: xe,
      y: entryPrice,
      color: COLORS.white,
      width: 2,
      label: `Entry ${formatPrice(entryPrice)}`,
    },
    {
      x0: zone.i,
      x1: xe,
      y: tp1,
      color: COLORS.teal,
      dash: 1,
      label: `TP1 ${formatPrice(tp1)}`,
    },
    {
      x0: zone.i,
      x1: xe,
      y: tp2,
      color: COLORS.teal,
      dash: 1,
      label: `TP2 ${formatPrice(tp2)}`,
    },
    {
      x0: zone.i,
      x1: xe,
      y: tp3,
      color: COLORS.teal,
      dash: 1,
      label: `TP3 ${formatPrice(tp3)}`,
    }
  );

  const formingSetup: CrtFormingSetup = {
    direction: dir,
    probability,
    stage,
    m5State,
    c1High: c1.h,
    c1Low: c1.l,
    c1Mid,
    c1Opposite,
    targetSweepPrice,
    c2OpenTime: c2.t,
    c2High: c2.h,
    c2Low: c2.l,
    c2Close: c2.c,
    elapsedPct,
    cisdLevel: cisdRef ? cisdRef.cisdLevel : null,
    cisdClose: cisdRef ? cisdRef.cisdClose : null,
    cisdTime: cisdRef ? cisdRef.cisdTime : null,
    cisdIdx: cisdRef ? cisdRef.cisdIdx : null,
    cisdRunStartIdx: cisdRef ? cisdRef.runStartIdx : null,
    poi,
    poiProximity,
    zoneKind: zone.kind,
    zoneTop: zone.top,
    zoneBot: zone.bot,
    entry: entryPrice,
    sl,
    tp1,
    tp2,
    tp3,
    r1,
    atrUsed: validAtr,
    currentR,
    reasons,
    overlay,
  };

  return { formingSetup, formingLiveTrade };
}

interface CandidateEntryZone {
  kind: CrtEntryZoneKind;
  top: number;
  bot: number;
  i: number;
  x0: number;
}

// CRT entry model:
// Candle 2 sweeps candle 1 at an H4/Daily POI, then an FVG, IFVG or OB forms in candle 2 from the sweep bar on.
// Entry = retest of that zone inside candle 2 or candle 3 (body close through zone cancels it).
// SL = entry -/+ 2 ATR (moves to BE once TP1 hits), TP1/TP2/TP3 = 2/4/6 ATR (1R/2R/3R).
export function computeCrtTrade(
  candles: Candle[],
  z: CrtSignal,
  precomputedAtr?: number[]
): CrtTradePlan | null {
  const atrArr = precomputedAtr ?? computeATR(candles, 14);
  const d = z.d;
  const F0 = z.F;
  const b = z.b;
  const w = z.w;
  const last = candles.length - 1;
  if (last < 1) return null;

  const lim = Math.min(b.i1, last - 1);
  let sw = b.i0;
  for (let i = b.i0; i <= b.i1 && i <= last; i++) {
    if (d < 0 ? candles[i].h > candles[sw].h : candles[i].l < candles[sw].l) {
      sw = i;
    }
  }

  const cisdRef = detectCisdInC2(candles, b.i0, lim, d, d < 0 ? z.a.h : z.a.l);

  const zones: CandidateEntryZone[] = [];

  // 1) FVG in CRT direction, formed from the sweep bar on inside candle 2
  for (let i = sw + 2; i <= lim; i++) {
    const x = candles[i];
    const y = candles[i - 2];
    if (d < 0 ? x.h < y.l : x.l > y.h) {
      zones.push({
        kind: 'FVG',
        top: d < 0 ? y.l : x.l,
        bot: d < 0 ? x.h : y.h,
        i,
        x0: i - 2,
      });
    }
  }

  // 2) IFVG: opposite-direction FVG formed in candle 2 inverted by a body close on/after sweep
  for (let i = b.i0 + 2; i <= lim; i++) {
    const x = candles[i];
    const y = candles[i - 2];
    if (!(d < 0 ? x.l > y.h : x.h < y.l)) continue;
    const top = d < 0 ? x.l : y.l;
    const bot = d < 0 ? y.h : x.h;
    for (let j = Math.max(i + 1, sw); j <= lim; j++) {
      if (d < 0 ? candles[j].c < bot : candles[j].c > top) {
        zones.push({ kind: 'IFVG', top, bot, i: j, x0: i - 2 });
        break;
      }
    }
  }

  // 3) OB: last opposite M5 candle before displacement closing through it inside candle 2
  for (let m = Math.max(b.i0, sw - 2); m < lim; m++) {
    const x = candles[m];
    if (d > 0 ? x.c >= x.o : x.c <= x.o) continue;
    let ex = d > 0 ? -1e18 : 1e18;
    for (let j = m + 1; j <= Math.min(m + 3, lim); j++) {
      const q = candles[j];
      if (d > 0 ? q.c < q.o : q.c > q.o) break;
      ex = d > 0 ? Math.max(ex, q.h) : Math.min(ex, q.l);
      if (
        d > 0
          ? q.c > x.h && ex - x.l >= 1.5 * atrArr[j]
          : q.c < x.l && x.h - ex >= 1.5 * atrArr[j]
      ) {
        zones.push({ kind: 'OB', top: x.h, bot: x.l, i: j, x0: m });
        break;
      }
    }
  }

  zones.sort((p, q) => p.i - q.i);

  let best: { plan: CrtTradePlan; fill: number } | null = null;

  for (const zn of zones) {
    const { top, bot, i, x0, kind } = zn;
    const near = d < 0 ? bot : top;
    const far = d < 0 ? top : bot;
    const e = near + (far - near) * CRT_ENTRY_MID_RATIO;

    let fill = -1;
    let bad = false;
    let miss = false;
    for (let j = i + 1; j <= last && j <= w.i1; j++) {
      const q = candles[j];
      if (d < 0 ? q.h >= near : q.l <= near) {
        if ((j < last || w.i1 < last) && (d < 0 ? q.c >= top : q.c <= bot)) {
          bad = true;
        } else {
          fill = j;
        }
        break;
      }
      if (d < 0 ? q.l <= F0 : q.h >= F0) {
        miss = true;
        break;
      }
    }

    if (bad || miss || (fill < 0 && w.i1 < last)) continue;

    // 14-period M5 ATR on the bar before entry fill (or latest bar for unfilled armed limit)
    const atrIdx = fill >= 0 ? Math.max(0, fill - 1) : last;
    const atrUsed = atrArr[atrIdx];
    if (!Number.isFinite(atrUsed) || atrUsed <= 0) continue;

    const k = 2 * atrUsed; // 1R = 2 ATR
    const initialSl = e - d * k;
    const targets: [number, number, number] = [
      e + d * k, // TP1 = 2 ATR (1R)
      e + d * 2 * k, // TP2 = 4 ATR (2R)
      e + d * 3 * k, // TP3 = 6 ATR (3R)
    ];

    let hit = 0;
    let out: -1 | 0 | 1 = 0;

    if (fill >= 0) {
      for (let q = fill; q <= last && out === 0; q++) {
        const c = candles[q];
        const activeSl = hit >= 1 ? e : initialSl;
        if (d < 0 ? c.h >= activeSl : c.l <= activeSl) {
          out = -1;
          break;
        }
        if (q > fill) {
          for (let t = 0; t < targets.length; t++) {
            const v = targets[t];
            if (d < 0 ? c.l <= v : c.h >= v) {
              hit = Math.max(hit, t + 1);
            }
          }
          if (hit === 3) out = 1;
        }
      }
    }

    const rt: 0 | 2 | 3 = fill < 0 ? 0 : fill <= b.i1 ? 2 : 3;
    const curR = fill >= 0 && k > 0 ? (d * (candles[last].c - e)) / k : null;
    const isOpen = fill >= 0 && out === 0;

    let outcomeType: CrtTradePlan['outcomeType'];
    let tradeResult: CrtTradeResultLabel | undefined;
    let rResult: number | null = null;
    let statusText: string;

    if (out === 1 || hit >= 2) {
      outcomeType = 'win';
      if (hit === 3) {
        tradeResult = 'TP3';
        rResult = 3;
        statusText = 'TP3 reached ✓ +3R';
      } else {
        tradeResult = 'TP2';
        rResult = 2;
        statusText =
          out === -1
            ? 'TP2 → BE Win ✓ +2R'
            : `TP2 hit · SL at BE · running TP3 (${curR != null && curR >= 0 ? '+' : ''}${
                curR != null ? curR.toFixed(2) : '0.00'
              }R)`;
      }
    } else if (out === -1 && hit === 1) {
      outcomeType = 'be';
      tradeResult = 'BE';
      rResult = 0.5;
      statusText = 'TP1 → BE (+0.5R)';
    } else if (out === -1) {
      outcomeType = 'sl';
      tradeResult = 'SL';
      rResult = -1;
      statusText = 'SL hit ✕ −1R';
    } else if (fill >= 0) {
      outcomeType = 'in_trade';
      tradeResult = hit === 1 ? 'TP1' : 'open';
      statusText = `LIVE · ${kind} retest in candle ${rt} · ${
        hit === 1 ? 'TP1 hit (SL at BE) · ' : ''
      }${curR != null && curR >= 0 ? '+' : ''}${curR != null ? curR.toFixed(2) : '0.00'}R now`;
    } else {
      outcomeType = 'armed';
      statusText = `LIMIT ARMED (${kind}) at ${formatPrice(e)} · waiting for the candle 3 retest`;
    }

    const plan: CrtTradePlan = {
      ok: true,
      direction: d,
      entryKind: kind,
      entry: e,
      entryTime: fill >= 0 ? candles[fill].t : undefined,
      isOpen,
      fvgIndex: i,
      zoneStartBar: x0,
      swIndex: sw,
      cisdLevel: cisdRef?.cisdLevel,
      cisdClose: cisdRef?.cisdClose,
      cisdTime: cisdRef?.cisdTime,
      cisdIdx: cisdRef?.cisdIdx,
      cisdRunStartBar: cisdRef?.runStartIdx,
      g1: top,
      g0: bot,
      atrUsed,
      r1: k,
      initialSl,
      sl: hit >= 1 ? e : initialSl,
      tp1: targets[0],
      tp2: targets[1],
      tp3: targets[2],
      maxTpHit: hit as 0 | 1 | 2 | 3,
      retestCandle: rt,
      out,
      tradeResult,
      rResult,
      currentR: isOpen ? curR : null,
      statusText,
      outcomeType,
    };

    if (fill >= 0) {
      if (!best || best.fill < 0 || fill < best.fill) {
        best = { plan, fill };
      }
    } else if (!best) {
      best = { plan, fill };
    }
  }

  return best ? best.plan : null;
}

export function computeATR(candles: Candle[], n = 14): number[] {
  const out: number[] = [];
  let s = 0;
  for (let i = 0; i < candles.length; i++) {
    const k = candles[i];
    const tr =
      i > 0
        ? Math.max(k.h - k.l, Math.abs(k.h - candles[i - 1].c), Math.abs(k.l - candles[i - 1].c))
        : k.h - k.l;
    s = i < n ? (s * i + tr) / (i + 1) : (s * (n - 1) + tr) / n;
    out.push(s);
  }
  return out;
}
