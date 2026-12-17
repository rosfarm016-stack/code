export type MarketCategory = 'Metals & Crypto' | 'Indices & Synthetics' | 'Forex';

export interface MarketSymbol {
  label: string;
  symbol: string;
  category: MarketCategory;
}

export interface Candle {
  t: number; // epoch seconds
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface AggregatedCandle extends Candle {
  i0: number;
  i1: number;
}

export type AppPage = 'live' | 'setups' | 'log';
export type CrtTimeframe = 14400;
export type VisibleBarsCount = 100 | 160 | 300;

export interface ChartBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  fill: string;
  stroke?: string;
}

export interface ChartLine {
  x0: number;
  x1: number;
  y: number;
  color: string;
  width?: number;
  dash?: 1 | 2;
  label?: string;
}

export interface ChartOverlay {
  boxes: ChartBox[];
  lines: ChartLine[];
  rangeY: number[];
}

export type CrtOutcomeCode = 0 | 1 | 2 | 3; // 0: running, 1: far side, 2: void first, 3: expired

export type CrtPoiCategory = 'OB' | 'FVG' | 'IFVG' | 'S/R';

export interface CrtPoi {
  side: 1 | -1;
  lo: number;
  hi: number;
  te: number;
  kind: string;
}

export interface CrtSignal {
  d: 1 | -1;
  a: AggregatedCandle;
  b: AggregatedCandle;
  w: AggregatedCandle;
  F: number;
  V: number;
  M: number;
  r: CrtOutcomeCode;
  poi?: CrtPoi;
  trade?: CrtTradePlan;
}

export interface CrtBreakdown {
  wins: number;
  breakevens: number;
  losses: number;
  open: number;
  tp1Hits: number;
  tp2Hits: number;
  tp3Hits: number;
  total: number;
  resolvedCount: number;
  totalR: number;
  avgR: number | null;
  winRatePct: number | null;
}

export type CrtSweepStatus =
  | 'swept_high_inside'
  | 'swept_low_inside'
  | 'swept_high_outside'
  | 'swept_low_outside'
  | 'inside';

export interface CrtWatchingRange {
  high: number;
  low: number;
  mid: number;
  candle1Time: number;
  formingTime: number;
  formingClose: number;
  sweepStatus: CrtSweepStatus;
}

export type CrtEntryZoneKind = 'FVG' | 'IFVG' | 'OB';
export type CrtTradeResultLabel = 'SL' | 'BE' | 'TP1' | 'TP2' | 'TP3' | 'open';

export interface CrtCisdTrigger {
  cisdLevel: number;
  cisdClose: number;
  cisdTime: number;
  cisdIdx: number;
  runStartIdx: number;
  swIdx: number;
}

export interface CrtTradePlan {
  ok: boolean;
  direction: 1 | -1;
  entryKind?: CrtEntryZoneKind;
  entry: number | null;
  entryTime?: number;
  isOpen?: boolean;
  fvgIndex?: number;
  zoneStartBar?: number;
  swIndex?: number;
  cisdLevel?: number;
  cisdClose?: number;
  cisdTime?: number;
  cisdIdx?: number;
  cisdRunStartBar?: number;
  g1?: number;
  g0?: number;
  atrUsed?: number;
  r1?: number;
  initialSl?: number;
  sl?: number;
  tp1?: number;
  tp2?: number;
  tp3?: number;
  maxTpHit: 0 | 1 | 2 | 3;
  retestCandle?: 0 | 2 | 3;
  out?: -1 | 0 | 1;
  tradeResult?: CrtTradeResultLabel;
  rResult?: number | null;
  currentR?: number | null;
  statusText: string;
  outcomeType: 'waiting' | 'no_fvg' | 'armed' | 'in_trade' | 'win' | 'be' | 'sl' | 'missed';
}

export interface UtcWeekBounds {
  prevWeekStart: number;
  currentWeekStart: number;
  nextWeekStart: number;
}

export type CrtFormingSweepStage = 'swept_inside';
export type CrtFormingM5State = 'ready' | 'in_entry';

export interface CrtFormingSetup {
  direction: 1 | -1; // 1 = Bullish CRT (sweep C1 Low), -1 = Bearish CRT (sweep C1 High)
  probability: number; // 0-96 probability %
  stage: CrtFormingSweepStage;
  m5State: CrtFormingM5State;
  c1High: number;
  c1Low: number;
  c1Mid: number;
  c1Opposite: number;
  targetSweepPrice: number;
  c2OpenTime: number;
  c2High: number;
  c2Low: number;
  c2Close: number;
  elapsedPct: number;
  cisdLevel: number | null;
  cisdClose: number | null;
  cisdTime: number | null;
  cisdIdx: number | null;
  cisdRunStartIdx: number | null;
  poi: CrtPoi;
  poiProximity: 'exact';
  zoneKind: CrtEntryZoneKind;
  zoneTop: number;
  zoneBot: number;
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  r1: number;
  atrUsed: number;
  currentR: number | null;
  reasons: string[];
  overlay: ChartOverlay;
}

export interface CrtAnalysis {
  tfSeconds: CrtTimeframe;
  signals: CrtSignal[];
  aggregated: AggregatedCandle[];
  liveSignal: CrtSignal | null;
  watchingRange: CrtWatchingRange | null;
  formingSetup: CrtFormingSetup | null;
  formingLiveTrade: CrtSignal | null;
  latestTrade: CrtTradePlan | null;
  overallStats: CrtBreakdown;
  bullStats: CrtBreakdown;
  bearStats: CrtBreakdown;
  prevWeekStats: CrtBreakdown;
  thisWeekStats: CrtBreakdown;
  zoneStats: Record<CrtEntryZoneKind, CrtBreakdown>;
  poiStats: Record<CrtPoiCategory, CrtBreakdown>;
  retestStats: Record<'c2' | 'c3', CrtBreakdown>;
  weekBounds: UtcWeekBounds;
  recentSignals: CrtSignal[];
  overlay: ChartOverlay;
}

export interface TickSnapshot {
  quote: number;
  prevQuote: number | null;
  direction: 'up' | 'down' | 'flat';
  epoch: number;
}

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'error';
