import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  CurrentSetupsPage,
  LiveMarketSetupPanel,
  LiveTradesPanel,
  ModelWeeklySummary,
  TradeLogPage,
} from './components/AnalysisPanels';
import { MarketWatchlist } from './components/MarketWatchlist';
import { TerminalChart } from './components/TerminalChart';
import {
  computeCRT,
  formatPrice,
  formatUtcShortDate,
  getUtcWeekBounds,
  isArmedSignalEnterable,
  MARKETS,
} from './engines/analysis';
import { useDerivFeed } from './hooks/useDerivFeed';
import {
  AppPage,
  Candle,
  ChartOverlay,
  CrtAnalysis,
  CrtBreakdown,
  VisibleBarsCount,
} from './types/market';

const EMPTY_OVERLAY: ChartOverlay = { boxes: [], lines: [], rangeY: [] };

function mergeBreakdowns(items: CrtBreakdown[]): CrtBreakdown {
  let wins = 0;
  let breakevens = 0;
  let losses = 0;
  let open = 0;
  let tp1Hits = 0;
  let tp2Hits = 0;
  let tp3Hits = 0;
  let totalR = 0;

  for (const b of items) {
    wins += b.wins;
    breakevens += b.breakevens;
    losses += b.losses;
    open += b.open;
    tp1Hits += b.tp1Hits;
    tp2Hits += b.tp2Hits;
    tp3Hits += b.tp3Hits;
    totalR += b.totalR;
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

function buildWeeklySummary(
  items: CrtAnalysis[],
  prevRangeLabel: string,
  currSinceLabel: string
): ModelWeeklySummary {
  const prevStats = mergeBreakdowns(items.map((x) => x.prevWeekStats));
  const currStats = mergeBreakdowns(items.map((x) => x.thisWeekStats));

  return {
    scannedAssets: items.length,
    prevWins: prevStats.wins,
    prevBreakevens: prevStats.breakevens,
    prevLosses: prevStats.losses,
    prevTotal: prevStats.total,
    prevResolvedAll: prevStats.resolvedCount,
    prevPct: prevStats.winRatePct,
    currWins: currStats.wins,
    currBreakevens: currStats.breakevens,
    currLosses: currStats.losses,
    currTotal: currStats.total,
    currResolvedAll: currStats.resolvedCount,
    currPct: currStats.winRatePct,
    overallStats: mergeBreakdowns(items.map((x) => x.overallStats)),
    prevWeekStats: prevStats,
    thisWeekStats: currStats,
    bullStats: mergeBreakdowns(items.map((x) => x.bullStats)),
    bearStats: mergeBreakdowns(items.map((x) => x.bearStats)),
    zoneStats: {
      FVG: mergeBreakdowns(items.map((x) => x.zoneStats.FVG)),
      IFVG: mergeBreakdowns(items.map((x) => x.zoneStats.IFVG)),
      OB: mergeBreakdowns(items.map((x) => x.zoneStats.OB)),
    },
    poiStats: {
      OB: mergeBreakdowns(items.map((x) => x.poiStats.OB)),
      FVG: mergeBreakdowns(items.map((x) => x.poiStats.FVG)),
      IFVG: mergeBreakdowns(items.map((x) => x.poiStats.IFVG)),
      'S/R': mergeBreakdowns(items.map((x) => x.poiStats['S/R'])),
    },
    retestStats: {
      c2: mergeBreakdowns(items.map((x) => x.retestStats.c2)),
      c3: mergeBreakdowns(items.map((x) => x.retestStats.c3)),
    },
    prevRangeLabel,
    currSinceLabel,
  };
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('live');
  const [liveSubTab, setLiveSubTab] = useState<'setup' | 'live_trades'>('setup');
  const [activeSymbol, setActiveSymbol] = useState<string>(MARKETS[0].symbol);
  const [visibleBars, setVisibleBars] = useState<VisibleBarsCount>(300);
  const [utcNowSec, setUtcNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setUtcNowSec(Math.floor(Date.now() / 1000));
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const {
    status,
    statusMessage,
    candles,
    candlesBySymbol,
    ticks,
    isLoadingHistory,
    isScanning,
    lastScanAt,
    scanAllAssets,
    reconnect,
  } = useDerivFeed(activeSymbol);

  useEffect(() => {
    if (activePage !== 'setups') return;
    if (lastScanAt == null || Date.now() - lastScanAt > 15_000) {
      scanAllAssets(true);
    }
  }, [activePage, lastScanAt, scanAllAssets]);

  const activeMarket = useMemo(
    () => MARKETS.find((m) => m.symbol === activeSymbol) ?? MARKETS[0],
    [activeSymbol]
  );

  const activeTick = ticks[activeSymbol];

  const crtH4CacheRef = useRef<
    Record<string, { bars: Candle[]; weekStart: number; analysis: CrtAnalysis }>
  >({});

  const crtH4BySymbol = useMemo(() => {
    const weekStart = getUtcWeekBounds(utcNowSec).currentWeekStart;
    const map: Record<string, CrtAnalysis> = {};
    for (const market of MARKETS) {
      const bars = candlesBySymbol[market.symbol];
      if (!bars || bars.length < 80) continue;
      const cached = crtH4CacheRef.current[market.symbol];
      if (cached && cached.bars === bars && cached.weekStart === weekStart) {
        map[market.symbol] = cached.analysis;
      } else {
        const analysis = computeCRT(bars, 14400, utcNowSec);
        crtH4CacheRef.current[market.symbol] = { bars, weekStart, analysis };
        map[market.symbol] = analysis;
      }
    }
    return map;
  }, [candlesBySymbol, utcNowSec]);

  const h4Summary: ModelWeeklySummary = useMemo(() => {
    const bounds = getUtcWeekBounds(utcNowSec);
    const prevRangeLabel = `${formatUtcShortDate(bounds.prevWeekStart)}–${formatUtcShortDate(
      bounds.currentWeekStart - 86400
    )} UTC`;
    const currSinceLabel = `Since ${formatUtcShortDate(bounds.currentWeekStart)} 00:00 UTC`;

    const h4List = MARKETS.map((m) => crtH4BySymbol[m.symbol]).filter(
      (x): x is CrtAnalysis => !!x
    );

    return buildWeeklySummary(h4List, prevRangeLabel, currSinceLabel);
  }, [crtH4BySymbol, utcNowSec]);

  const currentSetupsH4Count = useMemo(() => {
    let count = 0;
    for (const market of MARKETS) {
      const h4 = crtH4BySymbol[market.symbol];
      const bars = candlesBySymbol[market.symbol];
      if (!h4 || !bars) continue;
      if (
        h4.signals.some((s) => isArmedSignalEnterable(s, bars)) ||
        h4.formingSetup != null
      ) {
        count++;
      }
    }
    return count;
  }, [crtH4BySymbol, candlesBySymbol]);

  const liveH4TradesCount = useMemo(() => {
    let count = 0;
    for (const market of MARKETS) {
      const h4 = crtH4BySymbol[market.symbol];
      if (!h4) continue;
      count += h4.signals.filter((s) => s.trade?.isOpen).length;
      if (h4.formingLiveTrade?.trade?.isOpen) count += 1;
    }
    return count;
  }, [crtH4BySymbol]);

  const activeCrt = useMemo(() => {
    if (candles.length < 80) return null;
    return computeCRT(candles, 14400, utcNowSec);
  }, [candles, utcNowSec]);

  const activeOverlay = activeCrt?.overlay ?? EMPTY_OVERLAY;

  const statusColor =
    status === 'live'
      ? 'text-[#2dd4bf]'
      : status === 'error' || status === 'reconnecting'
        ? 'text-[#e84e89]'
        : 'text-[#fbbf24]';

  const dotColor =
    status === 'live'
      ? 'bg-[#2dd4bf]'
      : status === 'error' || status === 'reconnecting'
        ? 'bg-[#e84e89]'
        : 'bg-[#fbbf24]';

  const handleOpenInLiveMarket = (symbol: string) => {
    setActiveSymbol(symbol);
    setLiveSubTab('setup');
    setActivePage('live');
  };

  const handleOpenLiveTrades = (symbol?: string) => {
    if (symbol) setActiveSymbol(symbol);
    setLiveSubTab('live_trades');
    setActivePage('live');
  };

  return (
    <div className="min-h-screen bg-[#090e1a] text-[#e2e8f0] flex flex-col">
      {/* Three-zone Top Header */}
      <header className="sticky top-0 z-30 bg-[#090e1a]/95 backdrop-blur-xs border-b border-[#1a253a] px-4 lg:px-6 h-14 flex items-center justify-between gap-8">
        <span className="text-base font-bold tracking-tight text-[#f8fafc] whitespace-nowrap shrink-0">
          H4 CRT Terminal
        </span>

        <div className="flex items-center gap-3 text-xs font-mono text-[#8b9ab3] whitespace-nowrap">
          <span className="hidden md:inline">Deriv Feed</span>
          <span className="hidden md:inline" aria-hidden="true">·</span>
          <span className={`inline-flex items-center gap-1.5 font-medium ${statusColor}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
            {statusMessage}
          </span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="hidden sm:inline tabular-nums">{candles.length} M5 bars</span>
        </div>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={reconnect}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#e2e8f0] bg-[#101827] border border-[#1e2b42] rounded-md hover:border-[#2dd4bf] hover:text-[#2dd4bf] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reconnect</span>
          </button>
        </div>
      </header>

      {/* Main Terminal Container */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 lg:px-6 py-4 flex flex-col gap-4">
        {/* Top-of-Main Independent Page Toggle + Compact H4 CRT Current Week Winrate Tab */}
        <nav
          aria-label="Terminal Pages"
          className="bg-[#0e1627] border border-[#1a253a] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-3"
        >
          <div
            className="inline-flex flex-wrap items-center p-0.5 bg-[#090e1a] border border-[#1e2b42] rounded-md"
            role="tablist"
            aria-label="Workspace Pages"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activePage === 'live'}
              onClick={() => setActivePage('live')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activePage === 'live'
                  ? 'bg-[#17253e] text-[#2dd4bf]'
                  : 'text-[#8b9ab3] hover:text-[#e2e8f0]'
              }`}
            >
              Live Market
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activePage === 'setups'}
              onClick={() => setActivePage('setups')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activePage === 'setups'
                  ? 'bg-[#17253e] text-[#2dd4bf]'
                  : 'text-[#8b9ab3] hover:text-[#e2e8f0]'
              }`}
            >
              Current Setups{' '}
              <span className="font-mono tabular-nums text-[11px] opacity-85">
                ({currentSetupsH4Count})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activePage === 'log'}
              onClick={() => setActivePage('log')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activePage === 'log'
                  ? 'bg-[#17253e] text-[#2dd4bf]'
                  : 'text-[#8b9ab3] hover:text-[#e2e8f0]'
              }`}
            >
              Trade Log
            </button>
          </div>

          {/* Small Current Week Winrate Tab (H4 CRT Only) */}
          <button
            type="button"
            onClick={() => setActivePage('log')}
            title="Open H4 CRT Trade Log & Winrate Details"
            className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-md border text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'log'
                ? 'bg-[#132038] border-[#2dd4bf] text-[#f8fafc]'
                : 'bg-[#090e1a] border-[#1e2b42] text-[#cbd5e1] hover:border-[#2dd4bf]'
            }`}
          >
            <span className="text-[#8b9ab3]">This Week · H4 CRT</span>
            <span className="font-mono tabular-nums font-bold text-[#2dd4bf]">
              {h4Summary.currPct != null ? `${h4Summary.currPct}%` : '–'}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[#8b9ab3]">
              {h4Summary.currResolvedAll > 0
                ? `${h4Summary.currWins}W · ${h4Summary.currBreakevens}BE · ${h4Summary.currLosses}L`
                : '0 resolved'}
            </span>
          </button>
        </nav>

        {/* Active Independent Page */}
        {activePage === 'live' ? (
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="w-full lg:w-[272px] shrink-0">
              <MarketWatchlist
                activeSymbol={activeSymbol}
                onSelectSymbol={setActiveSymbol}
                ticks={ticks}
              />
            </div>

            <section className="flex-1 min-w-0 flex flex-col gap-4">
              {/* Live Market Toolbar */}
              <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-2.5 min-w-0">
                  <h1 className="text-base font-bold text-[#f8fafc] whitespace-nowrap">
                    {activeMarket.label}
                  </h1>
                  <span className="text-xs font-mono text-[#64748b] whitespace-nowrap">
                    {activeMarket.symbol}
                  </span>
                  <span className="text-[#475569]" aria-hidden="true">·</span>
                  <span
                    className={`text-sm font-mono font-semibold tabular-nums whitespace-nowrap ${
                      activeTick?.direction === 'up'
                        ? 'text-[#2dd4bf]'
                        : activeTick?.direction === 'down'
                          ? 'text-[#e84e89]'
                          : 'text-[#e2e8f0]'
                    }`}
                  >
                    {activeTick ? formatPrice(activeTick.quote) : '–'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs font-mono text-[#2dd4bf] px-2.5 py-1.5 bg-[#090e1a] border border-[#1e2b42] rounded-md whitespace-nowrap">
                    H4 CRT → M5
                  </span>

                  <select
                    value={visibleBars}
                    onChange={(e) => setVisibleBars(Number(e.target.value) as VisibleBarsCount)}
                    aria-label="Visible candles count"
                    className="bg-[#090e1a] border border-[#1e2b42] rounded-md px-2.5 py-1.5 text-xs font-mono text-[#e2e8f0] focus:outline-none focus:border-[#2dd4bf] cursor-pointer"
                  >
                    <option value={100}>100 bars</option>
                    <option value={160}>160 bars</option>
                    <option value={300}>300 bars</option>
                  </select>
                </div>
              </div>

              <TerminalChart
                candles={candles}
                overlay={activeOverlay}
                visibleBars={visibleBars}
                isLoading={isLoadingHistory}
                symbolLabel={activeMarket.label}
              />

              {/* Live Market Sub-Tabs: Setup Summary | Live Trades */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className="inline-flex items-center p-0.5 bg-[#0e1627] border border-[#1e2b42] rounded-md"
                  role="tablist"
                  aria-label="Live Market Views"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={liveSubTab === 'setup'}
                    onClick={() => setLiveSubTab('setup')}
                    className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      liveSubTab === 'setup'
                        ? 'bg-[#17253e] text-[#2dd4bf]'
                        : 'text-[#8b9ab3] hover:text-[#e2e8f0]'
                    }`}
                  >
                    Setup Summary
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={liveSubTab === 'live_trades'}
                    onClick={() => setLiveSubTab('live_trades')}
                    className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      liveSubTab === 'live_trades'
                        ? 'bg-[#17253e] text-[#2dd4bf]'
                        : 'text-[#8b9ab3] hover:text-[#e2e8f0]'
                    }`}
                  >
                    Live Trades{' '}
                    <span className="font-mono tabular-nums text-[11px] opacity-85">
                      ({liveH4TradesCount})
                    </span>
                  </button>
                </div>
              </div>

              {liveSubTab === 'live_trades' ? (
                <LiveTradesPanel
                  activeSymbol={activeSymbol}
                  crtH4BySymbol={crtH4BySymbol}
                  candlesBySymbol={candlesBySymbol}
                  ticks={ticks}
                  onSelectLiveTrade={(sym) => setActiveSymbol(sym)}
                />
              ) : candles.length < 80 ? (
                <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-4 text-xs text-[#8b9ab3]">
                  Waiting for at least 80 M5 candles to compute H4 CRT setup…
                </div>
              ) : activeCrt ? (
                <LiveMarketSetupPanel analysis={activeCrt} />
              ) : null}
            </section>
          </div>
        ) : activePage === 'setups' ? (
          <CurrentSetupsPage
            activeSymbol={activeSymbol}
            candlesBySymbol={candlesBySymbol}
            crtH4BySymbol={crtH4BySymbol}
            ticks={ticks}
            visibleBars={visibleBars}
            onVisibleBarsChange={setVisibleBars}
            isScanning={isScanning}
            lastScanAt={lastScanAt}
            liveTradesCount={liveH4TradesCount}
            onRescan={() => scanAllAssets(false)}
            onSelectSymbol={setActiveSymbol}
            onOpenInLiveMarket={handleOpenInLiveMarket}
            onOpenLiveTrades={handleOpenLiveTrades}
          />
        ) : (
          <TradeLogPage
            activeSymbol={activeSymbol}
            crtH4BySymbol={crtH4BySymbol}
            summary={h4Summary}
            isScanning={isScanning}
            onRescan={() => scanAllAssets(false)}
            onInspectTrade={(sym) => handleOpenInLiveMarket(sym)}
          />
        )}
      </main>
    </div>
  );
}
