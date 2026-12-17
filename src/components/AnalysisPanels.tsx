import React, { useMemo, useState } from 'react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import {
  formatPrice,
  formatTimeOnly,
  formatTimestamp,
  isArmedSignalEnterable,
  MARKETS,
} from '../engines/analysis';
import {
  Candle,
  ChartOverlay,
  CrtAnalysis,
  CrtBreakdown,
  CrtEntryZoneKind,
  CrtPoiCategory,
  CrtSignal,
  CrtSweepStatus,
  CrtTradeResultLabel,
  MarketSymbol,
  TickSnapshot,
  VisibleBarsCount,
} from '../types/market';
import { TerminalChart } from './TerminalChart';

const EMPTY_OVERLAY: ChartOverlay = { boxes: [], lines: [], rangeY: [] };

const SWEEP_LABELS: Record<CrtSweepStatus, { text: string; className: string }> = {
  swept_high_inside: { text: 'Sweeping High · Inside', className: 'text-[#e84e89]' },
  swept_low_inside: { text: 'Sweeping Low · Inside', className: 'text-[#2dd4bf]' },
  swept_high_outside: { text: 'High Swept · Above', className: 'text-[#fbbf24]' },
  swept_low_outside: { text: 'Low Swept · Below', className: 'text-[#fbbf24]' },
  inside: { text: 'Watching Range · Inside', className: 'text-[#94a3b8]' },
};

const TRADE_OUTCOME_STYLES: Record<string, string> = {
  win: 'text-[#2dd4bf]',
  be: 'text-[#fbbf24]',
  sl: 'text-[#e84e89]',
  in_trade: 'text-[#fbbf24]',
  armed: 'text-[#cbd5e1]',
  missed: 'text-[#8b9ab3]',
  waiting: 'text-[#fbbf24]',
  no_fvg: 'text-[#64748b]',
};

function formatSignedR(r: number | null | undefined, digits = 2): string {
  if (r == null || Number.isNaN(r)) return '–';
  const sign = r > 0 ? '+' : '';
  return `${sign}${Number.isInteger(r) && digits === 0 ? r.toFixed(0) : r.toFixed(digits)}R`;
}

function formatCompactR(r: number | null | undefined): string {
  if (r == null || Number.isNaN(r)) return '–';
  const rounded = Math.round(r * 100) / 100;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toString()}R`;
}

function formatBreakdownR(totalR: number, avgR: number | null): string {
  const totalStr = formatCompactR(totalR);
  const avgStr = avgR != null ? `${avgR > 0 ? '+' : ''}${avgR.toFixed(2)}R avg` : '–';
  return `${totalStr} · ${avgStr}`;
}

/* -------------------------------------------------------------------------- */
/* Page 1: Live Market Setup Summary (H4 CRT on M5 Chart)                     */
/* -------------------------------------------------------------------------- */

interface LiveMarketSetupPanelProps {
  analysis: CrtAnalysis;
}

export const LiveMarketSetupPanel: React.FC<LiveMarketSetupPanelProps> = ({ analysis }) => {
  const { watchingRange, formingSetup, formingLiveTrade, signals } = analysis;
  const sweep = watchingRange ? SWEEP_LABELS[watchingRange.sweepStatus] : null;
  const latestClosedSignal = signals[signals.length - 1] ?? null;
  const showFormingOnLive =
    !analysis.liveSignal && analysis.latestTrade?.outcomeType !== 'armed' && !!formingSetup;
  const liveSignal =
    analysis.liveSignal ?? (!showFormingOnLive ? formingLiveTrade : null);
  const latestSignal = !showFormingOnLive && formingLiveTrade ? formingLiveTrade : latestClosedSignal;
  const latestTrade =
    !showFormingOnLive && formingLiveTrade?.trade
      ? formingLiveTrade.trade
      : analysis.latestTrade;
  const zoneKind = latestTrade?.entryKind ?? 'FVG';

  return (
    <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-4 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#1a253a] pb-2.5">
          <h3 className="text-sm font-semibold text-[#e2e8f0]">H4 CRT on M5 Chart</h3>
          {liveSignal ? (
            <span
              className={`text-xs font-mono font-medium ${
                liveSignal.d > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
              }`}
            >
              {liveSignal.d > 0 ? '▲ Bullish CRT Live' : '▼ Bearish CRT Live'}
            </span>
          ) : showFormingOnLive && formingSetup ? (
            <span
              className={`text-xs font-mono font-medium ${
                formingSetup.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
              }`}
            >
              {formingSetup.direction > 0 ? '▲ Bullish C2 Forming' : '▼ Bearish C2 Forming'}
            </span>
          ) : sweep ? (
            <span className={`text-xs font-medium ${sweep.className}`}>{sweep.text}</span>
          ) : (
            <span className="text-xs text-[#8b9ab3]">Watching last closed range</span>
          )}
        </div>

        {liveSignal ? (
          <div className="grid grid-cols-3 gap-3 py-1 font-mono tabular-nums">
            <div>
              <div className="text-[11px] font-sans text-[#8b9ab3]">C1 Opposite</div>
              <div
                className={`text-sm font-semibold mt-0.5 ${
                  liveSignal.d > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                }`}
              >
                {formatPrice(liveSignal.F)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#8b9ab3]">50% Midpoint</div>
              <div className="text-sm font-semibold text-[#e2e8f0] mt-0.5">
                {formatPrice(liveSignal.M)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#8b9ab3]">C2 Sweep</div>
              <div className="text-sm font-semibold text-[#94a3b8] mt-0.5">
                {formatPrice(liveSignal.V)}
              </div>
            </div>
          </div>
        ) : watchingRange ? (
          <div className="grid grid-cols-3 gap-3 py-1 font-mono tabular-nums">
            <div>
              <div className="text-[11px] font-sans text-[#8b9ab3]">H4 Low (C1)</div>
              <div className="text-sm font-semibold text-[#fbbf24] mt-0.5">
                {formatPrice(watchingRange.low)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#8b9ab3]">50% Equilibrium</div>
              <div className="text-sm font-semibold text-[#e2e8f0] mt-0.5">
                {formatPrice(watchingRange.mid)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#8b9ab3]">H4 High (C1)</div>
              <div className="text-sm font-semibold text-[#fbbf24] mt-0.5">
                {formatPrice(watchingRange.high)}
              </div>
            </div>
          </div>
        ) : null}

        {showFormingOnLive && formingSetup ? (
          <div className="border-t border-[#1a253a] pt-3 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <span
                className={`font-semibold ${
                  formingSetup.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                }`}
              >
                {formingSetup.direction > 0 ? 'BUY' : 'SELL'} C2 H4 CRT · {formingSetup.zoneKind}
              </span>
              <span className="font-mono text-[#e2e8f0]">
                {formingSetup.m5State === 'ready'
                  ? `Awaiting ${formingSetup.zoneKind} retest · ${formingSetup.probability}% CRT`
                  : `In Entry (${formatSignedR(formingSetup.currentR, 2)}) · ${formingSetup.probability}% CRT`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums text-xs">
              <div>
                <div className="text-[10px] font-sans text-[#8b9ab3]">
                  Entry ({formingSetup.zoneKind})
                </div>
                <div className="font-semibold text-[#f8fafc]">{formatPrice(formingSetup.entry)}</div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-[#8b9ab3]">SL (2 ATR)</div>
                <div className="font-semibold text-[#e84e89]">{formatPrice(formingSetup.sl)}</div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-[#8b9ab3]">TP1 (1:1)</div>
                <div className="font-semibold text-[#2dd4bf]">{formatPrice(formingSetup.tp1)}</div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-[#8b9ab3]">TP2 (1:2)</div>
                <div className="font-semibold text-[#2dd4bf]">{formatPrice(formingSetup.tp2)}</div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-[#8b9ab3]">TP3 (1:3)</div>
                <div className="font-semibold text-[#2dd4bf]">{formatPrice(formingSetup.tp3)}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
              <span className="text-[#fbbf24]">
                POI: {formingSetup.poi.kind} {formatPrice(formingSetup.poi.lo)}
                {formingSetup.poi.hi > formingSetup.poi.lo
                  ? ` – ${formatPrice(formingSetup.poi.hi)}`
                  : ''}
              </span>
              {formingSetup.cisdLevel != null ? (
                <span className="text-[#38bdf8]">
                  CISD Ref: {formatPrice(formingSetup.cisdLevel)}
                  {formingSetup.cisdTime != null
                    ? ` @ ${formatTimeOnly(formingSetup.cisdTime)} UTC`
                    : ''}
                </span>
              ) : null}
            </div>
          </div>
        ) : latestTrade ? (
          <div className="border-t border-[#1a253a] pt-3 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <span
                className={`font-semibold ${
                  latestTrade.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                }`}
              >
                {latestTrade.direction > 0 ? 'BUY' : 'SELL'} H4 CRT · {zoneKind}
              </span>
              <span className="font-mono text-[#e2e8f0]">{latestTrade.statusText}</span>
            </div>

            {latestTrade.entry != null &&
            latestTrade.sl != null &&
            latestTrade.tp1 != null &&
            latestTrade.tp2 != null &&
            latestTrade.tp3 != null ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums text-xs">
                  <div>
                    <div className="text-[10px] font-sans text-[#8b9ab3]">
                      Entry ({zoneKind})
                    </div>
                    <div className="font-semibold text-[#f8fafc]">{formatPrice(latestTrade.entry)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-[#8b9ab3]">
                      {latestTrade.maxTpHit >= 1 ? 'SL (BE)' : 'SL (2 ATR)'}
                    </div>
                    <div
                      className={`font-semibold ${
                        latestTrade.maxTpHit >= 1 ? 'text-[#fbbf24]' : 'text-[#e84e89]'
                      }`}
                    >
                      {formatPrice(latestTrade.sl)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-[#8b9ab3]">
                      TP1 (1:1){latestTrade.maxTpHit >= 1 ? ' · HIT ✓' : ''}
                    </div>
                    <div className="font-semibold text-[#2dd4bf]">{formatPrice(latestTrade.tp1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-[#8b9ab3]">
                      TP2 (1:2){latestTrade.maxTpHit >= 2 ? ' · HIT ✓' : ''}
                    </div>
                    <div className="font-semibold text-[#2dd4bf]">{formatPrice(latestTrade.tp2)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-[#8b9ab3]">
                      TP3 (1:3){latestTrade.maxTpHit >= 3 ? ' · HIT ✓' : ''}
                    </div>
                    <div className="font-semibold text-[#2dd4bf]">{formatPrice(latestTrade.tp3)}</div>
                  </div>
                </div>
                {latestSignal?.poi ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
                    <span className="text-[#fbbf24]">
                      POI: {latestSignal.poi.kind} {formatPrice(latestSignal.poi.lo)}
                      {latestSignal.poi.hi > latestSignal.poi.lo
                        ? ` – ${formatPrice(latestSignal.poi.hi)}`
                        : ''}
                      {latestTrade.atrUsed != null
                        ? ` · M5 ATR(14) ${formatPrice(latestTrade.atrUsed)}`
                        : ''}
                    </span>
                    {latestTrade.cisdLevel != null ? (
                      <span className="text-[#38bdf8]">
                        CISD Ref: {formatPrice(latestTrade.cisdLevel)}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        ) : (
          <div className="border-t border-[#1a253a] pt-3 text-xs text-[#8b9ab3]">
            No H4 CRT at an H4/Daily POI with a sweep, M5 CISD, an M5 entry zone (FVG, IFVG, or
            OB) in Candle 2, and a valid retest in the loaded history.
          </div>
        )}
      </div>

      <p className="text-[11px] text-[#8b9ab3] leading-relaxed border-t border-[#1a253a] pt-3">
        Rule: H4 Candle 2 sweeps Candle 1 into an H4/Daily POI (swing S/R, FVG, IFVG or OB) and
        forms an M5 FVG, IFVG or OB (≥1.5 ATR) from the sweep bar on (M5 CISD is shown as a
        reference level only). Entry triggers on zone retest in Candle 2 or 3 (body close through the
        zone cancels it). SL is 2 ATR (moves to BE on TP1), with TPs at 2/4/6 ATR (1:1 / 1:2 /
        1:3).
      </p>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Page 1 Sub-Tab: Live H4 CRT Trades & Hit RRR Level Progression             */
/* -------------------------------------------------------------------------- */

interface LiveTradeEntry {
  key: string;
  market: MarketSymbol;
  signal: CrtSignal;
  trade: NonNullable<CrtSignal['trade']>;
  livePrice: number | null;
  liveR: number;
}

interface LiveTradesPanelProps {
  activeSymbol: string;
  crtH4BySymbol: Record<string, CrtAnalysis>;
  candlesBySymbol: Record<string, Candle[]>;
  ticks: Record<string, TickSnapshot>;
  onSelectLiveTrade: (symbol: string) => void;
}

export const LiveTradesPanel: React.FC<LiveTradesPanelProps> = ({
  activeSymbol,
  crtH4BySymbol,
  candlesBySymbol,
  ticks,
  onSelectLiveTrade,
}) => {
  const liveTrades = useMemo(() => {
    const rows: LiveTradeEntry[] = [];

    for (const market of MARKETS) {
      const analysis = crtH4BySymbol[market.symbol];
      if (!analysis) continue;
      const tick = ticks[market.symbol];
      const bars = candlesBySymbol[market.symbol];
      const fallbackClose = bars && bars.length > 0 ? bars[bars.length - 1].c : null;

      const candidates = analysis.formingLiveTrade
        ? [...analysis.signals, analysis.formingLiveTrade]
        : analysis.signals;

      for (const s of candidates) {
        const t = s.trade;
        if (!t || !t.isOpen || t.entry == null) continue;
        const livePrice = tick?.quote ?? fallbackClose;
        const r1 = t.r1 && t.r1 > 0 ? t.r1 : t.atrUsed ? 2 * t.atrUsed : 0;
        const liveR =
          livePrice != null && r1 > 0
            ? (t.direction * (livePrice - t.entry)) / r1
            : t.currentR ?? 0;

        rows.push({
          key: `H4-${market.symbol}-${s.b.t}-${t.entryTime ?? 0}`,
          market,
          signal: s,
          trade: t,
          livePrice,
          liveR,
        });
      }
    }

    rows.sort((a, b) => {
      if (b.trade.maxTpHit !== a.trade.maxTpHit) {
        return b.trade.maxTpHit - a.trade.maxTpHit;
      }
      return (b.trade.entryTime ?? 0) - (a.trade.entryTime ?? 0);
    });

    return rows;
  }, [crtH4BySymbol, candlesBySymbol, ticks]);

  return (
    <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1a253a] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[#f8fafc]">
            Live H4 CRT Trades &amp; Hit RRR Progression
          </h3>
          <p className="text-xs font-mono tabular-nums text-[#8b9ab3] mt-0.5">
            {liveTrades.length} active H4 CRT {liveTrades.length === 1 ? 'trade' : 'trades'} across{' '}
            {MARKETS.length} markets · Click a row to view on M5 chart
          </p>
        </div>
      </div>

      {liveTrades.length > 0 ? (
        <div className="divide-y divide-[#1a253a]">
          {liveTrades.map((item) => {
            const { market, signal, trade, livePrice, liveR } = item;
            const isSelected = market.symbol === activeSymbol;
            const tickDir = ticks[market.symbol]?.direction;
            const priceColor =
              tickDir === 'up'
                ? 'text-[#2dd4bf]'
                : tickDir === 'down'
                  ? 'text-[#e84e89]'
                  : 'text-[#f8fafc]';
            const hitCount = trade.maxTpHit;
            const clampedR = Math.max(-1, Math.min(3, liveR));
            const rPosPct = ((clampedR + 1) / 4) * 100;
            const zeroPct = 25;
            const fillLeft = clampedR >= 0 ? zeroPct : rPosPct;
            const fillWidth = Math.abs(rPosPct - zeroPct);
            const nextTargetLabel =
              hitCount === 0
                ? 'Running to TP1 (1:1)'
                : hitCount === 1
                  ? 'TP1 HIT ✓ · SL at BE · Running to TP2 (1:2)'
                  : 'TP1 & TP2 HIT ✓ · SL at BE · Running to TP3 (1:3)';

            return (
              <div
                key={item.key}
                role="button"
                tabIndex={0}
                onClick={() => onSelectLiveTrade(market.symbol)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectLiveTrade(market.symbol);
                  }
                }}
                className={`py-4 first:pt-1 last:pb-1 space-y-3 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#132038]/40 -mx-2 px-2 rounded'
                    : 'hover:bg-[#131d31]/40 -mx-2 px-2 rounded'
                }`}
              >
                {/* Trade Header */}
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span className="text-sm font-bold text-[#f8fafc]">{market.label}</span>
                    <span className="text-xs font-mono text-[#64748b]">{market.symbol}</span>
                    <span className="text-[#475569]" aria-hidden="true">·</span>
                    <span className="text-xs font-mono text-[#cbd5e1]">H4 CRT</span>
                    <span
                      className={`text-xs font-semibold ${
                        trade.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                      }`}
                    >
                      {trade.direction > 0 ? '▲ BUY' : '▼ SELL'} {trade.entryKind ?? 'FVG'} · c
                      {trade.retestCandle ?? 2}
                    </span>
                    {signal.poi ? (
                      <span className="text-[11px] font-mono text-[#fbbf24]">
                        {signal.poi.kind}
                      </span>
                    ) : null}
                    {trade.entryTime ? (
                      <span className="text-[11px] font-mono text-[#64748b]">
                        Entered {formatTimestamp(trade.entryTime)} UTC
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-baseline gap-3 font-mono tabular-nums">
                    <span className={`text-xs font-semibold ${priceColor}`}>
                      Now {formatPrice(livePrice)}
                    </span>
                    <span
                      className={`text-sm font-bold ${
                        liveR >= 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                      }`}
                    >
                      {formatSignedR(liveR, 2)}
                    </span>
                  </div>
                </div>

                {/* Hit RRR Progress Bar (-1R to +3R) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-[#2dd4bf]">{nextTargetLabel}</span>
                    <span className="text-[#8b9ab3] tabular-nums">
                      {hitCount}/3 RRR Targets Hit
                    </span>
                  </div>

                  <div className="relative h-2 bg-[#090e1a] border border-[#1a253a] rounded-sm overflow-hidden">
                    <div
                      className={`absolute top-0 bottom-0 transition-all duration-300 ${
                        clampedR >= 0 ? 'bg-[#2dd4bf]' : 'bg-[#e84e89]'
                      }`}
                      style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
                    />
                    <span
                      className="absolute top-0 bottom-0 w-px bg-[#475569]"
                      style={{ left: '25%' }}
                      aria-hidden="true"
                    />
                    <span
                      className="absolute top-0 bottom-0 w-px bg-[#475569]"
                      style={{ left: '50%' }}
                      aria-hidden="true"
                    />
                    <span
                      className="absolute top-0 bottom-0 w-px bg-[#475569]"
                      style={{ left: '75%' }}
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {/* 5-Milestone Level Readout */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums text-xs">
                  <div>
                    <div className="text-[10px] font-sans text-[#8b9ab3]">
                      {hitCount >= 1 ? 'SL → BE (Entry)' : 'SL (2 ATR)'}
                    </div>
                    <div
                      className={`font-semibold ${
                        hitCount >= 1 ? 'text-[#fbbf24]' : 'text-[#e84e89]'
                      }`}
                    >
                      {formatPrice(trade.sl)}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-sans text-[#8b9ab3]">
                      Entry{hitCount >= 1 ? ' · Protected' : ''}
                    </div>
                    <div className="font-semibold text-[#f8fafc]">{formatPrice(trade.entry)}</div>
                  </div>

                  <div>
                    <div
                      className={`text-[10px] font-sans ${
                        hitCount >= 1 ? 'text-[#2dd4bf] font-semibold' : 'text-[#8b9ab3]'
                      }`}
                    >
                      TP1 (1:1){hitCount >= 1 ? ' · HIT ✓' : ' · Next'}
                    </div>
                    <div
                      className={`font-semibold ${
                        hitCount >= 1 ? 'text-[#2dd4bf]' : 'text-[#cbd5e1]'
                      }`}
                    >
                      {formatPrice(trade.tp1)}
                    </div>
                  </div>

                  <div>
                    <div
                      className={`text-[10px] font-sans ${
                        hitCount >= 2 ? 'text-[#2dd4bf] font-semibold' : 'text-[#8b9ab3]'
                      }`}
                    >
                      TP2 (1:2){hitCount >= 2 ? ' · HIT ✓' : hitCount === 1 ? ' · Next' : ''}
                    </div>
                    <div
                      className={`font-semibold ${
                        hitCount >= 2 ? 'text-[#2dd4bf]' : 'text-[#cbd5e1]'
                      }`}
                    >
                      {formatPrice(trade.tp2)}
                    </div>
                  </div>

                  <div>
                    <div
                      className={`text-[10px] font-sans ${
                        hitCount >= 3 ? 'text-[#2dd4bf] font-semibold' : 'text-[#8b9ab3]'
                      }`}
                    >
                      TP3 (1:3){hitCount >= 3 ? ' · HIT ✓' : hitCount === 2 ? ' · Next' : ''}
                    </div>
                    <div
                      className={`font-semibold ${
                        hitCount >= 3 ? 'text-[#2dd4bf]' : 'text-[#cbd5e1]'
                      }`}
                    >
                      {formatPrice(trade.tp3)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-6 text-center space-y-1.5">
          <div className="text-sm font-medium text-[#e2e8f0]">
            No live H4 CRT trades currently open
          </div>
          <p className="text-xs text-[#8b9ab3]">
            Triggered H4 CRT setups across all {MARKETS.length} assets appear here automatically with
            live R progression and TP1 / TP2 / TP3 hit tracking.
          </p>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Page 2: Current Setups (Confirmed Enterable H4 CRT Setups Only)            */
/* -------------------------------------------------------------------------- */

type CurrentSetupEntry =
  | {
      kind: 'armed';
      market: MarketSymbol;
      tick?: TickSnapshot;
      candles: Candle[];
      crt: CrtAnalysis;
      signal: CrtSignal;
      trade: NonNullable<CrtSignal['trade']>;
    }
  | {
      kind: 'forming';
      market: MarketSymbol;
      tick?: TickSnapshot;
      candles: Candle[];
      crt: CrtAnalysis;
      forming: NonNullable<CrtAnalysis['formingSetup']>;
    };

type CurrentSetupsFilter = 'all' | 'ready' | 'in_entry';

const FORMING_STAGE_LABELS: Record<
  NonNullable<CrtAnalysis['formingSetup']>['stage'],
  { label: string; className: string }
> = {
  swept_inside: { label: 'Swept Inside · Reclaimed', className: 'text-[#2dd4bf]' },
};

function getProbabilityColor(prob: number): string {
  if (prob >= 75) return 'text-[#2dd4bf]';
  if (prob >= 60) return 'text-[#fbbf24]';
  return 'text-[#94a3b8]';
}

interface CurrentSetupsPageProps {
  activeSymbol: string;
  candlesBySymbol: Record<string, Candle[]>;
  crtH4BySymbol: Record<string, CrtAnalysis>;
  ticks: Record<string, TickSnapshot>;
  visibleBars: VisibleBarsCount;
  onVisibleBarsChange: (bars: VisibleBarsCount) => void;
  isScanning: boolean;
  lastScanAt: number | null;
  liveTradesCount: number;
  onRescan: () => void;
  onSelectSymbol: (symbol: string) => void;
  onOpenInLiveMarket: (symbol: string) => void;
  onOpenLiveTrades: (symbol?: string) => void;
}

export const CurrentSetupsPage: React.FC<CurrentSetupsPageProps> = ({
  activeSymbol,
  candlesBySymbol,
  crtH4BySymbol,
  ticks,
  visibleBars,
  onVisibleBarsChange,
  isScanning,
  lastScanAt,
  liveTradesCount,
  onRescan,
  onSelectSymbol,
  onOpenInLiveMarket,
  onOpenLiveTrades,
}) => {
  const [selectedSetupSymbol, setSelectedSetupSymbol] = useState<string>(activeSymbol);
  const [stageFilter, setStageFilter] = useState<CurrentSetupsFilter>('all');

  const { readyItems, inEntryItems, allItems, scannedCount } = useMemo(() => {
    const confirmedArmed: Array<Extract<CurrentSetupEntry, { kind: 'armed' }>> = [];
    const c2Ready: Array<Extract<CurrentSetupEntry, { kind: 'forming' }>> = [];
    const c2InEntry: Array<Extract<CurrentSetupEntry, { kind: 'forming' }>> = [];
    let scanned = 0;

    for (const market of MARKETS) {
      const bars = candlesBySymbol[market.symbol];
      if (!bars || bars.length < 80) continue;
      scanned++;

      const crtH4 = crtH4BySymbol[market.symbol];
      if (!crtH4) continue;

      const armedH4 = [...crtH4.signals]
        .reverse()
        .find((s) => isArmedSignalEnterable(s, bars));
      if (armedH4?.trade) {
        confirmedArmed.push({
          kind: 'armed',
          market,
          tick: ticks[market.symbol],
          candles: bars,
          crt: crtH4,
          signal: armedH4,
          trade: armedH4.trade,
        });
        continue;
      }

      const f = crtH4.formingSetup;
      if (!f) continue;

      const entry: Extract<CurrentSetupEntry, { kind: 'forming' }> = {
        kind: 'forming',
        market,
        tick: ticks[market.symbol],
        candles: bars,
        crt: crtH4,
        forming: f,
      };

      if (f.m5State === 'ready') {
        c2Ready.push(entry);
      } else {
        c2InEntry.push(entry);
      }
    }

    confirmedArmed.sort((a, b) => b.signal.b.t - a.signal.b.t);
    c2Ready.sort((a, b) => b.forming.probability - a.forming.probability);
    c2InEntry.sort((a, b) => b.forming.probability - a.forming.probability);

    const ready = [...confirmedArmed, ...c2Ready];
    return {
      readyItems: ready,
      inEntryItems: c2InEntry,
      allItems: [...ready, ...c2InEntry] as CurrentSetupEntry[],
      scannedCount: scanned,
    };
  }, [candlesBySymbol, crtH4BySymbol, ticks]);

  const visibleItems = useMemo(() => {
    if (stageFilter === 'ready') return readyItems;
    if (stageFilter === 'in_entry') return inEntryItems;
    return allItems;
  }, [stageFilter, readyItems, inEntryItems, allItems]);

  const inspected = useMemo(() => {
    const pool = visibleItems.length > 0 ? visibleItems : allItems;
    if (pool.length === 0) return null;
    return (
      pool.find((item) => item.market.symbol === selectedSetupSymbol) ??
      pool.find((item) => item.market.symbol === activeSymbol) ??
      pool[0]
    );
  }, [visibleItems, allItems, selectedSetupSymbol, activeSymbol]);

  const handleSelectSetup = (symbol: string) => {
    setSelectedSetupSymbol(symbol);
    onSelectSymbol(symbol);
  };

  return (
    <div className="space-y-4">
      {/* Scanner Header Bar */}
      <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-[#f8fafc]">
            Current Setups · Confirmed &amp; Enterable H4 CRT Trades
          </h1>
          <p className="text-xs font-mono tabular-nums text-[#8b9ab3] mt-0.5">
            {scannedCount} / {MARKETS.length} assets scanned · {readyItems.length} awaiting retest
            · {inEntryItems.length} in entry zone ·{' '}
            <span className="text-[#2dd4bf]">
              {lastScanAt != null
                ? `continuous 30s + tick auto-scan · ${new Date(lastScanAt).toISOString().slice(11, 19)} UTC`
                : 'continuous 30s + tick auto-scan active'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="inline-flex items-center p-0.5 bg-[#090e1a] border border-[#1e2b42] rounded-md"
            role="tablist"
            aria-label="Current Setups Stage Filter"
          >
            {(
              [
                ['all', `All (${allItems.length})`],
                ['ready', `Awaiting Retest (${readyItems.length})`],
                ['in_entry', `In Entry Zone (${inEntryItems.length})`],
              ] as Array<[CurrentSetupsFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={stageFilter === key}
                onClick={() => setStageFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  stageFilter === key
                    ? 'bg-[#17253e] text-[#2dd4bf]'
                    : 'text-[#8b9ab3] hover:text-[#e2e8f0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onOpenLiveTrades()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#cbd5e1] bg-[#090e1a] border border-[#1e2b42] rounded-md hover:border-[#2dd4bf] hover:text-[#2dd4bf] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Live Trades</span>
            <span className="font-mono tabular-nums text-[#2dd4bf]">({liveTradesCount})</span>
          </button>

          <select
            value={visibleBars}
            onChange={(e) => onVisibleBarsChange(Number(e.target.value) as VisibleBarsCount)}
            aria-label="Visible candles count"
            className="bg-[#090e1a] border border-[#1e2b42] rounded-md px-2.5 py-1.5 text-xs font-mono text-[#e2e8f0] focus:outline-none focus:border-[#2dd4bf] cursor-pointer"
          >
            <option value={100}>100 bars</option>
            <option value={160}>160 bars</option>
            <option value={300}>300 bars</option>
          </select>

          <button
            type="button"
            onClick={onRescan}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#e2e8f0] bg-[#101827] border border-[#1e2b42] rounded-md hover:border-[#2dd4bf] hover:text-[#2dd4bf] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Scanning…' : 'Scan Assets'}</span>
          </button>
        </div>
      </div>

      {visibleItems.length > 0 && inspected ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left column: Matching Setups List */}
          <div className="lg:col-span-4 bg-[#0e1627] border border-[#1a253a] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#1a253a] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#e2e8f0]">
                {stageFilter === 'ready'
                  ? 'Awaiting M5 Zone Retest'
                  : stageFilter === 'in_entry'
                    ? 'Active in Entry Zone (Enterable)'
                    : 'Confirmed Enterable Setups'}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#2dd4bf]">
                {visibleItems.length} setups
              </span>
            </div>

            <div className="divide-y divide-[#1a253a]">
              {visibleItems.map((item) => {
                const { market, tick } = item;
                const isSelected = inspected.market.symbol === market.symbol;
                const priceColor =
                  tick?.direction === 'up'
                    ? 'text-[#2dd4bf]'
                    : tick?.direction === 'down'
                      ? 'text-[#e84e89]'
                      : 'text-[#e2e8f0]';

                if (item.kind === 'armed') {
                  const { signal, trade } = item;
                  const zoneKind = trade.entryKind ?? 'FVG';
                  return (
                    <button
                      key={`armed-${market.symbol}`}
                      type="button"
                      onClick={() => handleSelectSetup(market.symbol)}
                      className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#132038]' : 'hover:bg-[#131d31]/60'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="text-sm font-semibold text-[#f8fafc] truncate">
                            {market.label}
                          </span>
                          <span className="text-[11px] font-mono font-bold text-[#2dd4bf] shrink-0">
                            READY · AWAITING RETEST
                          </span>
                        </div>
                        <span
                          className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${priceColor}`}
                        >
                          {tick ? formatPrice(tick.quote) : '–'}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            trade.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                          }`}
                        >
                          {trade.direction > 0 ? '▲ BUY' : '▼ SELL'} H4 CRT · {zoneKind}
                        </span>
                        <span className="text-[11px] font-mono text-[#fbbf24] truncate">
                          {signal.poi ? signal.poi.kind : 'POI'}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                        <span
                          className={
                            trade.cisdLevel != null ? 'text-[#38bdf8]' : 'text-[#64748b]'
                          }
                        >
                          {trade.cisdLevel != null
                            ? `CISD Ref ${formatPrice(trade.cisdLevel)}`
                            : 'CISD Ref –'}
                        </span>
                        <span className="text-[#64748b]">
                          {trade.cisdTime != null
                            ? `@ ${formatTimeOnly(trade.cisdTime)} UTC`
                            : 'Reference only'}
                        </span>
                      </div>

                      <div className="mt-1 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums text-[#94a3b8]">
                        <span>Entry {formatPrice(trade.entry)}</span>
                        <span className="text-[#e84e89]">SL {formatPrice(trade.sl)}</span>
                        <span className="text-right text-[#2dd4bf]">
                          TP1 {formatPrice(trade.tp1)}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#fbbf24]">
                        <span>C1 High {formatPrice(signal.a.h)}</span>
                        <span>C1 Low {formatPrice(signal.a.l)}</span>
                      </div>
                    </button>
                  );
                }

                const { forming } = item;
                const stageMeta = FORMING_STAGE_LABELS[forming.stage];
                const probColor = getProbabilityColor(forming.probability);
                const isReadyInC2 = forming.m5State === 'ready';

                return (
                  <button
                    key={`forming-${market.symbol}`}
                    type="button"
                    onClick={() => handleSelectSetup(market.symbol)}
                    className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#132038]' : 'hover:bg-[#131d31]/60'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-sm font-semibold text-[#f8fafc] truncate">
                          {market.label}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-bold shrink-0 ${
                            isReadyInC2 ? 'text-[#2dd4bf]' : 'text-[#fbbf24]'
                          }`}
                        >
                          {isReadyInC2
                            ? `AWAITING RETEST · ${forming.zoneKind}`
                            : `IN ENTRY · ${formatSignedR(forming.currentR, 2)}`}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${priceColor}`}
                      >
                        {tick ? formatPrice(tick.quote) : '–'}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          forming.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                        }`}
                      >
                        {forming.direction > 0 ? '▲ BUY' : '▼ SELL'} C2 {forming.zoneKind} ·{' '}
                        <span className={probColor}>{forming.probability}% CRT</span>
                      </span>
                      <span className={`text-[11px] font-mono truncate ${stageMeta.className}`}>
                        {stageMeta.label}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                      <span
                        className={
                          forming.cisdLevel != null ? 'text-[#38bdf8]' : 'text-[#64748b]'
                        }
                      >
                        {forming.cisdLevel != null
                          ? `CISD Ref ${formatPrice(forming.cisdLevel)}`
                          : 'CISD Ref Pending'}
                      </span>
                      <span className="text-[#64748b]">
                        {forming.cisdClose != null && forming.cisdTime != null
                          ? `Close ${formatPrice(forming.cisdClose)} · ${formatTimeOnly(forming.cisdTime)}`
                          : 'Reference only'}
                      </span>
                    </div>

                    <div className="mt-1 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums text-[#94a3b8]">
                      <span>Entry {formatPrice(forming.entry)}</span>
                      <span className="text-[#e84e89]">SL {formatPrice(forming.sl)}</span>
                      <span className="text-right text-[#2dd4bf]">
                        TP1 {formatPrice(forming.tp1)}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#64748b]">
                      <span>C1 H {formatPrice(forming.c1High)}</span>
                      <span>C1 L {formatPrice(forming.c1Low)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right column: Selected Asset Levels & M5 Chart */}
          <div className="lg:col-span-8 space-y-4">
            {inspected.kind === 'armed' ? (
              <>
                <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1a253a] pb-3">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2 className="text-base font-bold text-[#f8fafc]">{inspected.market.label}</h2>
                      <span className="text-xs font-mono text-[#64748b]">
                        {inspected.market.symbol}
                      </span>
                      <span className="text-[#475569]" aria-hidden="true">·</span>
                      <span className="text-sm font-mono tabular-nums font-semibold text-[#e2e8f0]">
                        {inspected.tick ? formatPrice(inspected.tick.quote) : '–'}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          inspected.trade.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                        }`}
                      >
                        {inspected.trade.direction > 0
                          ? '▲ READY BUY LIMIT ARMED'
                          : '▼ READY SELL LIMIT ARMED'}{' '}
                        · {inspected.trade.entryKind ?? 'FVG'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenInLiveMarket(inspected.market.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#2dd4bf] bg-[#090e1a] border border-[#1e2b42] rounded-md hover:border-[#2dd4bf] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Open in Live Market</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="text-xs font-mono text-[#fbbf24]">
                    {inspected.trade.statusText} · Automatically moves to Live Trades when filled
                  </div>

                  {/* M5 CISD Level (Reference Only) */}
                  <div className="bg-[#090e1a] border border-[#1e2b42] rounded-md p-3">
                    <div className="text-[11px] font-medium text-[#38bdf8] mb-2">
                      M5 CISD Level (Reference Only)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          CISD Level (Broken Open)
                        </div>
                        <div className="text-sm font-semibold text-[#38bdf8] mt-0.5">
                          {inspected.trade.cisdLevel != null
                            ? formatPrice(inspected.trade.cisdLevel)
                            : '–'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          CISD Candle Close
                        </div>
                        <div className="text-sm font-semibold text-[#f8fafc] mt-0.5">
                          {inspected.trade.cisdClose != null
                            ? formatPrice(inspected.trade.cisdClose)
                            : '–'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          CISD Confirmed (UTC)
                        </div>
                        <div className="text-xs font-semibold text-[#cbd5e1] mt-1">
                          {inspected.trade.cisdTime != null
                            ? formatTimestamp(inspected.trade.cisdTime)
                            : 'Not formed'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          M5 Entry Zone ({inspected.trade.entryKind ?? 'FVG'})
                        </div>
                        <div className="text-xs font-semibold text-[#2dd4bf] mt-1">
                          {inspected.trade.g0 != null && inspected.trade.g1 != null
                            ? `${formatPrice(
                                Math.min(inspected.trade.g0, inspected.trade.g1)
                              )} – ${formatPrice(
                                Math.max(inspected.trade.g0, inspected.trade.g1)
                              )}`
                            : '–'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Execution & Risk Levels */}
                  <div>
                    <div className="text-[11px] font-medium text-[#8b9ab3] mb-2">
                      M5 {inspected.trade.entryKind ?? 'FVG'} Execution &amp; RRR Levels
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 font-mono tabular-nums">
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          Entry ({inspected.trade.entryKind ?? 'FVG'} Edge)
                        </div>
                        <div className="text-sm font-semibold text-[#f8fafc] mt-0.5">
                          {formatPrice(inspected.trade.entry)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          Entry Zone ({inspected.trade.entryKind ?? 'FVG'} M5)
                        </div>
                        <div className="text-xs font-semibold text-[#e2e8f0] mt-1">
                          {inspected.trade.g0 != null && inspected.trade.g1 != null
                            ? `${formatPrice(
                                Math.min(inspected.trade.g0, inspected.trade.g1)
                              )} – ${formatPrice(
                                Math.max(inspected.trade.g0, inspected.trade.g1)
                              )}`
                            : '–'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">SL (2 ATR)</div>
                        <div className="text-sm font-semibold text-[#e84e89] mt-0.5">
                          {formatPrice(inspected.trade.sl)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">TP1 (1:1 · BE)</div>
                        <div className="text-sm font-semibold text-[#2dd4bf] mt-0.5">
                          {formatPrice(inspected.trade.tp1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">TP2 (1:2)</div>
                        <div className="text-sm font-semibold text-[#2dd4bf] mt-0.5">
                          {formatPrice(inspected.trade.tp2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">TP3 (1:3)</div>
                        <div className="text-sm font-semibold text-[#2dd4bf] mt-0.5">
                          {formatPrice(inspected.trade.tp3)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* CRT Structure & POI Levels */}
                  <div className="border-t border-[#1a253a] pt-3">
                    <div className="text-[11px] font-medium text-[#8b9ab3] mb-2">
                      H4 CRT Range (Candle 1 High / Low) &amp; Point of Interest
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C1 High (CRT High)</div>
                        <div className="text-xs font-semibold text-[#fbbf24] mt-0.5">
                          {formatPrice(inspected.signal.a.h)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C1 Low (CRT Low)</div>
                        <div className="text-xs font-semibold text-[#fbbf24] mt-0.5">
                          {formatPrice(inspected.signal.a.l)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">50% Midpoint (M)</div>
                        <div className="text-xs font-semibold text-[#e2e8f0] mt-0.5">
                          {formatPrice(inspected.signal.M)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C1 Opposite (F)</div>
                        <div className="text-xs font-semibold text-[#e2e8f0] mt-0.5">
                          {formatPrice(inspected.signal.F)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C2 Sweep (V)</div>
                        <div className="text-xs font-semibold text-[#94a3b8] mt-0.5">
                          {formatPrice(inspected.signal.V)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">1R Risk (2 ATR)</div>
                        <div className="text-xs font-semibold text-[#cbd5e1] mt-0.5">
                          {formatPrice(inspected.trade.r1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">H4 / Daily POI</div>
                        <div className="text-xs font-semibold text-[#fbbf24] mt-0.5">
                          {inspected.signal.poi
                            ? `${inspected.signal.poi.kind} ${formatPrice(inspected.signal.poi.lo)}${
                                inspected.signal.poi.hi > inspected.signal.poi.lo
                                  ? `–${formatPrice(inspected.signal.poi.hi)}`
                                  : ''
                              }`
                            : '–'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C2 Open (UTC)</div>
                        <div className="text-xs font-semibold text-[#cbd5e1] mt-0.5">
                          {formatTimestamp(inspected.signal.b.t)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <TerminalChart
                  candles={inspected.candles}
                  overlay={inspected.crt.overlay ?? EMPTY_OVERLAY}
                  visibleBars={visibleBars}
                  isLoading={false}
                  symbolLabel={inspected.market.label}
                />
              </>
            ) : (
              <>
                <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1a253a] pb-3">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2 className="text-base font-bold text-[#f8fafc]">{inspected.market.label}</h2>
                      <span className="text-xs font-mono text-[#64748b]">
                        {inspected.market.symbol}
                      </span>
                      <span className="text-[#475569]" aria-hidden="true">·</span>
                      <span className="text-sm font-mono tabular-nums font-semibold text-[#e2e8f0]">
                        {inspected.tick ? formatPrice(inspected.tick.quote) : '–'}
                      </span>
                      <span
                        className={`text-xs font-mono font-bold ${
                          inspected.forming.m5State === 'ready'
                            ? 'text-[#2dd4bf]'
                            : 'text-[#fbbf24]'
                        }`}
                      >
                        {inspected.forming.m5State === 'ready'
                          ? `AWAITING ${inspected.forming.zoneKind} RETEST`
                          : `IN ENTRY ZONE (${formatSignedR(inspected.forming.currentR, 2)})`}
                      </span>
                      <span
                        className={`text-xs font-mono font-bold ${getProbabilityColor(
                          inspected.forming.probability
                        )}`}
                      >
                        {inspected.forming.probability}% CRT
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenInLiveMarket(inspected.market.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#2dd4bf] bg-[#090e1a] border border-[#1e2b42] rounded-md hover:border-[#2dd4bf] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Open in Live Market</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Lifecycle Transition Notice */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className={FORMING_STAGE_LABELS[inspected.forming.stage].className}>
                      {inspected.forming.direction > 0 ? '▲ Bullish CRT' : '▼ Bearish CRT'} ·{' '}
                      {FORMING_STAGE_LABELS[inspected.forming.stage].label}
                    </span>
                    <span className="text-[#8b9ab3]">
                      {inspected.forming.m5State === 'ready'
                        ? 'Confirmed post-sweep zone · Place pending entry before retest'
                        : 'Tapped zone in C2 · Still enterable (< +0.25R) until TP1 or C2 close promotes to Live Trades'}
                    </span>
                  </div>

                  {/* M5 CISD Level (Reference Only) */}
                  <div className="bg-[#090e1a] border border-[#1e2b42] rounded-md p-3">
                    <div className="text-[11px] font-medium text-[#38bdf8] mb-2">
                      M5 CISD Level (Reference Only)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          CISD Level (Broken Open)
                        </div>
                        <div className="text-sm font-semibold text-[#38bdf8] mt-0.5">
                          {inspected.forming.cisdLevel != null
                            ? formatPrice(inspected.forming.cisdLevel)
                            : 'Pending'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          CISD Candle Close
                        </div>
                        <div className="text-sm font-semibold text-[#f8fafc] mt-0.5">
                          {inspected.forming.cisdClose != null
                            ? formatPrice(inspected.forming.cisdClose)
                            : 'Pending'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          CISD Confirmed (UTC)
                        </div>
                        <div className="text-xs font-semibold text-[#cbd5e1] mt-1">
                          {inspected.forming.cisdTime != null
                            ? formatTimestamp(inspected.forming.cisdTime)
                            : 'Pending'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          M5 Entry Zone ({inspected.forming.zoneKind})
                        </div>
                        <div className="text-xs font-semibold text-[#2dd4bf] mt-1">
                          {formatPrice(inspected.forming.zoneBot)} –{' '}
                          {formatPrice(inspected.forming.zoneTop)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* CRT Probability Factors */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#8b9ab3]">CRT Confirmation Probability</span>
                      <span className={getProbabilityColor(inspected.forming.probability)}>
                        {inspected.forming.probability}% · C2{' '}
                        {Math.round(inspected.forming.elapsedPct * 100)}% elapsed
                      </span>
                    </div>
                    <div className="h-2 bg-[#090e1a] border border-[#1a253a] rounded-sm overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          inspected.forming.probability >= 75
                            ? 'bg-[#2dd4bf]'
                            : inspected.forming.probability >= 60
                              ? 'bg-[#fbbf24]'
                              : 'bg-[#64748b]'
                        }`}
                        style={{ width: `${inspected.forming.probability}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#cbd5e1] pt-1">
                      {inspected.forming.reasons.map((reason) => (
                        <span key={reason} className="font-mono">
                          • {reason}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Execution Levels */}
                  <div className="border-t border-[#1a253a] pt-3">
                    <div className="text-[11px] font-medium text-[#8b9ab3] mb-2">
                      M5 {inspected.forming.zoneKind}{' '}
                      {inspected.forming.m5State === 'ready'
                        ? 'Awaiting-Retest'
                        : 'In-Entry-Zone'}{' '}
                      Execution &amp; RRR Levels
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 font-mono tabular-nums">
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          Entry ({inspected.forming.zoneKind} Edge)
                        </div>
                        <div className="text-sm font-semibold text-[#f8fafc] mt-0.5">
                          {formatPrice(inspected.forming.entry)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          Entry Zone ({inspected.forming.zoneKind} M5)
                        </div>
                        <div className="text-xs font-semibold text-[#e2e8f0] mt-1">
                          {formatPrice(inspected.forming.zoneBot)} –{' '}
                          {formatPrice(inspected.forming.zoneTop)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">SL (2 ATR)</div>
                        <div className="text-sm font-semibold text-[#e84e89] mt-0.5">
                          {formatPrice(inspected.forming.sl)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">TP1 (1:1 · BE)</div>
                        <div className="text-sm font-semibold text-[#2dd4bf] mt-0.5">
                          {formatPrice(inspected.forming.tp1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">TP2 (1:2)</div>
                        <div className="text-sm font-semibold text-[#2dd4bf] mt-0.5">
                          {formatPrice(inspected.forming.tp2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">TP3 (1:3)</div>
                        <div className="text-sm font-semibold text-[#2dd4bf] mt-0.5">
                          {formatPrice(inspected.forming.tp3)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* C1 Levels & POI Readout */}
                  <div className="border-t border-[#1a253a] pt-3">
                    <div className="text-[11px] font-medium text-[#8b9ab3] mb-2">
                      H4 CRT Sweep Structure &amp; M5 {inspected.forming.zoneKind}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          Swept ({inspected.forming.direction < 0 ? 'C1 High' : 'C1 Low'})
                        </div>
                        <div className="text-xs font-semibold text-[#fbbf24] mt-0.5">
                          {formatPrice(inspected.forming.targetSweepPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">
                          M5 {inspected.forming.zoneKind} Zone
                        </div>
                        <div className="text-xs font-semibold text-[#2dd4bf] mt-0.5">
                          {formatPrice(inspected.forming.zoneBot)}–
                          {formatPrice(inspected.forming.zoneTop)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">50% Midpoint</div>
                        <div className="text-xs font-semibold text-[#e2e8f0] mt-0.5">
                          {formatPrice(inspected.forming.c1Mid)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C1 Opposite</div>
                        <div className="text-xs font-semibold text-[#e2e8f0] mt-0.5">
                          {formatPrice(inspected.forming.c1Opposite)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">H4 / Daily POI</div>
                        <div className="text-xs font-semibold text-[#fbbf24] mt-0.5">
                          {inspected.forming.poi
                            ? `${inspected.forming.poi.kind} ${formatPrice(
                                inspected.forming.poi.lo
                              )}${
                                inspected.forming.poi.hi > inspected.forming.poi.lo
                                  ? `–${formatPrice(inspected.forming.poi.hi)}`
                                  : ''
                              }`
                            : '–'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C1 High</div>
                        <div className="text-xs font-semibold text-[#cbd5e1] mt-0.5">
                          {formatPrice(inspected.forming.c1High)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C1 Low</div>
                        <div className="text-xs font-semibold text-[#cbd5e1] mt-0.5">
                          {formatPrice(inspected.forming.c1Low)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-sans text-[#8b9ab3]">C2 Open (UTC)</div>
                        <div className="text-xs font-semibold text-[#cbd5e1] mt-0.5">
                          {formatTimestamp(inspected.forming.c2OpenTime)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <TerminalChart
                  candles={inspected.candles}
                  overlay={inspected.forming.overlay ?? EMPTY_OVERLAY}
                  visibleBars={visibleBars}
                  isLoading={false}
                  symbolLabel={inspected.market.label}
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-8 text-center space-y-2">
          <div className="text-sm font-medium text-[#e2e8f0]">
            {scannedCount < MARKETS.length
              ? `Scanning assets (${scannedCount}/${MARKETS.length} loaded)…`
              : 'No confirmed enterable H4 CRT setups right now'}
          </div>
          <p className="text-xs text-[#8b9ab3] max-w-xl mx-auto">
            Only confirmed setups where Candle 2 swept Candle 1 at an exact H4/Daily POI, reclaimed
            inside Candle 1&apos;s range, and formed a closed M5 FVG, IFVG or OB that is either
            awaiting retest or still within the entry window appear here.
          </p>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Page 3: Trade Log (Winrates + Breakdowns + Trade Log for H4 CRT Only)      */
/* -------------------------------------------------------------------------- */

export interface ModelWeeklySummary {
  scannedAssets: number;
  prevWins: number;
  prevBreakevens: number;
  prevLosses: number;
  prevTotal: number;
  prevResolvedAll: number;
  prevPct: number | null;
  currWins: number;
  currBreakevens: number;
  currLosses: number;
  currTotal: number;
  currResolvedAll: number;
  currPct: number | null;
  overallStats: CrtBreakdown;
  prevWeekStats: CrtBreakdown;
  thisWeekStats: CrtBreakdown;
  bullStats: CrtBreakdown;
  bearStats: CrtBreakdown;
  zoneStats: Record<CrtEntryZoneKind, CrtBreakdown>;
  poiStats: Record<CrtPoiCategory, CrtBreakdown>;
  retestStats: Record<'c2' | 'c3', CrtBreakdown>;
  prevRangeLabel: string;
  currSinceLabel: string;
}

interface UnifiedTradeRow {
  key: string;
  market: MarketSymbol;
  entryTime: number;
  direction: 1 | -1;
  zoneType: CrtEntryZoneKind;
  poiKind: string;
  retestCandle: 0 | 2 | 3;
  entry: number;
  initialSl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  atrUsed: number;
  tradeResult: CrtTradeResultLabel;
  rResult: number | null;
  currentR: number | null;
  isOpen: boolean;
  outcomeType: 'in_trade' | 'win' | 'be' | 'sl';
}

interface TradeLogPageProps {
  activeSymbol: string;
  crtH4BySymbol: Record<string, CrtAnalysis>;
  summary: ModelWeeklySummary;
  isScanning: boolean;
  onRescan: () => void;
  onInspectTrade: (symbol: string) => void;
}

type TradeLogFilter = 'current_assets' | 'all' | 'win' | 'be' | 'sl';

const RESULT_STYLE: Record<CrtTradeResultLabel, string> = {
  TP3: 'text-[#2dd4bf]',
  TP2: 'text-[#2dd4bf]',
  TP1: 'text-[#fbbf24]',
  BE: 'text-[#fbbf24]',
  SL: 'text-[#e84e89]',
  open: 'text-[#cbd5e1]',
};

export const TradeLogPage: React.FC<TradeLogPageProps> = ({
  activeSymbol,
  crtH4BySymbol,
  summary,
  isScanning,
  onRescan,
  onInspectTrade,
}) => {
  const [filter, setFilter] = useState<TradeLogFilter>('current_assets');

  const { currentAssetRows, allLoggedRows, scannedCount, openCount } = useMemo(() => {
    const currentItems: UnifiedTradeRow[] = [];
    const allItems: UnifiedTradeRow[] = [];
    let scanned = 0;

    for (const market of MARKETS) {
      const symCrt = crtH4BySymbol[market.symbol];
      if (!symCrt) continue;
      scanned++;

      const marketRows: UnifiedTradeRow[] = [];
      for (const s of symCrt.signals) {
        const t = s.trade;
        if (
          !t ||
          (t.outcomeType !== 'in_trade' &&
            t.outcomeType !== 'win' &&
            t.outcomeType !== 'be' &&
            t.outcomeType !== 'sl')
        ) {
          continue;
        }
        marketRows.push({
          key: `H4-${market.symbol}-${s.b.t}-${s.d}-${t.entryTime ?? 0}`,
          market,
          entryTime: t.entryTime ?? s.b.t,
          direction: s.d,
          zoneType: t.entryKind ?? 'FVG',
          poiKind: s.poi ? s.poi.kind : '–',
          retestCandle: t.retestCandle ?? 2,
          entry: t.entry ?? 0,
          initialSl: t.initialSl ?? t.sl ?? 0,
          tp1: t.tp1 ?? 0,
          tp2: t.tp2 ?? 0,
          tp3: t.tp3 ?? 0,
          atrUsed: t.atrUsed ?? 0,
          tradeResult: t.tradeResult ?? 'open',
          rResult: t.rResult ?? null,
          currentR: t.currentR ?? null,
          isOpen: !!t.isOpen,
          outcomeType: t.outcomeType,
        });
      }

      allItems.push(...marketRows);

      if (marketRows.length > 0) {
        const sortedMarket = [...marketRows].sort((a, b) => {
          if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
          return b.entryTime - a.entryTime;
        });
        currentItems.push(sortedMarket[0]);
      }
    }

    const sortRows = (a: UnifiedTradeRow, b: UnifiedTradeRow) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
      return b.entryTime - a.entryTime;
    };

    currentItems.sort(sortRows);
    allItems.sort(sortRows);

    return {
      currentAssetRows: currentItems,
      allLoggedRows: allItems,
      scannedCount: scanned,
      openCount: currentItems.filter((r) => r.isOpen).length,
    };
  }, [crtH4BySymbol]);

  const visibleRows = useMemo(() => {
    if (filter === 'current_assets') return currentAssetRows;
    if (filter === 'all') return allLoggedRows;
    return allLoggedRows.filter((row) => row.outcomeType === filter);
  }, [filter, currentAssetRows, allLoggedRows]);

  const { overallStats, bullStats, bearStats, zoneStats, poiStats, retestStats } = summary;

  return (
    <div className="space-y-4">
      {/* Combined All-Assets Winrate & R Summary (H4 CRT Only) */}
      <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1a253a] pb-3">
          <div>
            <h1 className="text-sm font-semibold text-[#f8fafc]">
              H4 CRT · Winrate &amp; Performance Log
            </h1>
            <p className="text-xs font-mono tabular-nums text-[#8b9ab3] mt-0.5">
              All {MARKETS.length} assets combined · {summary.scannedAssets}/{MARKETS.length}{' '}
              loaded
            </p>
          </div>

          <button
            type="button"
            onClick={onRescan}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#e2e8f0] bg-[#101827] border border-[#1e2b42] rounded-md hover:border-[#2dd4bf] hover:text-[#2dd4bf] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Scanning…' : 'Refresh Log'}</span>
          </button>
        </div>

        {/* Row 1: Overall Winrate, TP Hit Counts, Total R, Avg R */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 xl:gap-0 xl:divide-x xl:divide-[#1a253a]">
          <div className="xl:pr-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#f8fafc]">Overall Winrate</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">
                {overallStats.wins}W · {overallStats.losses}L · {overallStats.breakevens}BE ·{' '}
                {overallStats.open} open
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-lg font-bold text-[#2dd4bf]">
                {overallStats.winRatePct != null ? `${overallStats.winRatePct}%` : '–'}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">{overallStats.total} W+L</div>
            </div>
          </div>

          <div className="xl:px-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#cbd5e1]">TP1 / TP2 / TP3 Hits</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">
                1:1 / 1:2 / 1:3 reached
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-base font-bold text-[#f8fafc]">
                {overallStats.tp1Hits} / {overallStats.tp2Hits} / {overallStats.tp3Hits}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">TP1 · TP2 · TP3</div>
            </div>
          </div>

          <div className="xl:px-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#cbd5e1]">Total R</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">
                {overallStats.resolvedCount} resolved trades
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div
                className={`text-lg font-bold ${
                  overallStats.totalR >= 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                }`}
              >
                {formatCompactR(overallStats.totalR)}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">Net realized R</div>
            </div>
          </div>

          <div className="xl:pl-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#cbd5e1]">Avg R / Trade</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">Per resolved trade</div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div
                className={`text-lg font-bold ${
                  (overallStats.avgR ?? 0) >= 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                }`}
              >
                {overallStats.avgR != null
                  ? `${overallStats.avgR > 0 ? '+' : ''}${overallStats.avgR.toFixed(2)}R`
                  : '–'}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">Expectancy</div>
            </div>
          </div>
        </div>

        {/* Row 2: Weekly & Directional Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 xl:gap-0 xl:divide-x xl:divide-[#1a253a] border-t border-[#1a253a] pt-3">
          <div className="xl:pr-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#cbd5e1]">Previous Week</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">
                {summary.prevRangeLabel}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-base font-bold text-[#f8fafc]">
                {summary.prevPct != null ? `${summary.prevPct}%` : '–'}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">
                {summary.prevResolvedAll > 0
                  ? `${summary.prevWins}W · ${summary.prevBreakevens}BE · ${summary.prevLosses}L`
                  : '0 resolved'}
              </div>
            </div>
          </div>

          <div className="xl:px-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#2dd4bf]">This Week (Live)</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">
                {summary.currSinceLabel}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-base font-bold text-[#2dd4bf]">
                {summary.currPct != null ? `${summary.currPct}%` : '–'}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">
                {summary.currResolvedAll > 0
                  ? `${summary.currWins}W · ${summary.currBreakevens}BE · ${summary.currLosses}L`
                  : '0 resolved yet'}
              </div>
            </div>
          </div>

          <div className="xl:px-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#2dd4bf]">Bullish</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">
                {formatBreakdownR(bullStats.totalR, bullStats.avgR)}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-base font-bold text-[#f8fafc]">
                {bullStats.winRatePct != null ? `${bullStats.winRatePct}%` : '–'}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">
                {bullStats.wins}W · {bullStats.breakevens}BE · {bullStats.losses}L
              </div>
            </div>
          </div>

          <div className="xl:pl-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#e84e89]">Bearish</div>
              <div className="text-[11px] font-mono text-[#64748b] mt-0.5">
                {formatBreakdownR(bearStats.totalR, bearStats.avgR)}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-base font-bold text-[#f8fafc]">
                {bearStats.winRatePct != null ? `${bearStats.winRatePct}%` : '–'}
              </div>
              <div className="text-[11px] text-[#8b9ab3]">
                {bearStats.wins}W · {bearStats.breakevens}BE · {bearStats.losses}L
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: Breakdowns by Entry Zone Type, POI Type, and Retest Candle */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-0 lg:divide-x lg:divide-[#1a253a] border-t border-[#1a253a] pt-3">
          <div className="lg:pr-5 space-y-2">
            <div className="text-[11px] font-medium text-[#8b9ab3]">By Zone Type</div>
            <div className="space-y-1.5 font-mono tabular-nums text-xs">
              {(['FVG', 'IFVG', 'OB'] as CrtEntryZoneKind[]).map((zk) => {
                const b = zoneStats[zk];
                return (
                  <div key={zk} className="flex items-baseline justify-between gap-2">
                    <span className="text-[#f8fafc] font-semibold">{zk}</span>
                    <span className="text-[#94a3b8] text-[11px]">
                      {b.wins}W · {b.losses}L · {b.breakevens}BE · {b.open}O · TP {b.tp1Hits}/
                      {b.tp2Hits}/{b.tp3Hits}
                    </span>
                    <span className="text-[#2dd4bf] font-semibold shrink-0">
                      {b.winRatePct != null ? `${b.winRatePct}%` : '–'} ({formatCompactR(b.totalR)})
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:px-5 space-y-2">
            <div className="text-[11px] font-medium text-[#8b9ab3]">By POI Type</div>
            <div className="space-y-1.5 font-mono tabular-nums text-xs">
              {(['OB', 'FVG', 'IFVG', 'S/R'] as CrtPoiCategory[]).map((pk) => {
                const b = poiStats[pk];
                return (
                  <div key={pk} className="flex items-baseline justify-between gap-2">
                    <span className="text-[#fbbf24] font-semibold">{pk}</span>
                    <span className="text-[#94a3b8] text-[11px]">
                      {b.wins}W · {b.losses}L · {b.breakevens}BE · {b.open}O · TP {b.tp1Hits}/
                      {b.tp2Hits}/{b.tp3Hits}
                    </span>
                    <span className="text-[#2dd4bf] font-semibold shrink-0">
                      {b.winRatePct != null ? `${b.winRatePct}%` : '–'} ({formatCompactR(b.totalR)})
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:pl-5 space-y-2">
            <div className="text-[11px] font-medium text-[#8b9ab3]">By Retest Candle</div>
            <div className="space-y-1.5 font-mono tabular-nums text-xs">
              {(
                [
                  ['c2', 'Candle 2 (c2)'],
                  ['c3', 'Candle 3 (c3)'],
                ] as Array<['c2' | 'c3', string]>
              ).map(([rk, label]) => {
                const b = retestStats[rk];
                return (
                  <div key={rk} className="flex items-baseline justify-between gap-2">
                    <span className="text-[#e2e8f0] font-semibold">{label}</span>
                    <span className="text-[#94a3b8] text-[11px]">
                      {b.wins}W · {b.losses}L · {b.breakevens}BE · {b.open}O · TP {b.tp1Hits}/
                      {b.tp2Hits}/{b.tp3Hits}
                    </span>
                    <span className="text-[#2dd4bf] font-semibold shrink-0">
                      {b.winRatePct != null ? `${b.winRatePct}%` : '–'} ({formatCompactR(b.totalR)})
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-[#8b9ab3] border-t border-[#1a253a] pt-2.5">
          Winrate model (H4 CRT): SL = 2 ATR (takes 50% partial at TP1 1:1 for +0.5R and moves SL
          to BE on the rest). TP2 (+2R) / TP3 (+3R) count as Wins; SL before TP1 = Loss (-1R);
          stopped at entry after TP1 = BE (+0.5R, counted separately and excluded from Wins / (Wins
          + Losses)).
        </p>
      </div>

      {/* Recent Signals & Trade Log Table */}
      <div className="bg-[#0e1627] border border-[#1a253a] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1a253a] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#e2e8f0]">Recent H4 CRT Signals</h2>
            <p className="text-[11px] text-[#8b9ab3] mt-0.5 font-mono tabular-nums">
              {currentAssetRows.length} current assets at entry ({openCount} live) ·{' '}
              {allLoggedRows.length} total trades · {scannedCount}/{MARKETS.length} scanned
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center p-0.5 bg-[#090e1a] border border-[#1e2b42] rounded-md"
            role="tablist"
            aria-label="Trade Log Filter"
          >
            {(
              [
                ['current_assets', `Current Assets (${currentAssetRows.length})`],
                ['all', `All Trades (${allLoggedRows.length})`],
                ['win', 'Wins'],
                ['be', 'BE'],
                ['sl', 'Losses'],
              ] as Array<[TradeLogFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-[#17253e] text-[#2dd4bf]'
                    : 'text-[#8b9ab3] hover:text-[#e2e8f0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="text-[#8b9ab3] border-b border-[#1a253a] text-left whitespace-nowrap">
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 px-2.5 font-medium">Asset</th>
                <th className="py-2 px-2.5 font-medium">Side</th>
                <th className="py-2 px-2.5 font-medium">Zone Type</th>
                <th className="py-2 px-2.5 font-medium">Retest</th>
                <th className="py-2 px-2.5 font-medium text-right">Entry</th>
                <th className="py-2 px-2.5 font-medium text-right">SL (2 ATR)</th>
                <th className="py-2 px-2.5 font-medium text-right">TP1</th>
                <th className="py-2 px-2.5 font-medium text-right">TP2</th>
                <th className="py-2 px-2.5 font-medium text-right">TP3</th>
                <th className="py-2 px-2.5 font-medium text-right">ATR Used</th>
                <th className="py-2 px-2.5 font-medium text-right">Result</th>
                <th className="py-2 px-2.5 font-medium text-right">R Result</th>
                <th className="py-2 pl-2.5 font-medium text-right">Current R</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {visibleRows.length > 0 ? (
                visibleRows.map((row) => {
                  const isSelected = row.market.symbol === activeSymbol;
                  const resultClass =
                    RESULT_STYLE[row.tradeResult] ??
                    TRADE_OUTCOME_STYLES[row.outcomeType] ??
                    'text-[#8b9ab3]';

                  return (
                    <tr
                      key={row.key}
                      onClick={() => onInspectTrade(row.market.symbol)}
                      className={`border-b border-[#1a253a]/60 last:border-b-0 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#132038]/70' : 'hover:bg-[#131d31]/70'
                      }`}
                    >
                      <td className="py-2.5 pr-3 text-[#cbd5e1] whitespace-nowrap">
                        {formatTimestamp(row.entryTime)}
                      </td>
                      <td className="py-2.5 px-2.5 font-sans whitespace-nowrap">
                        <div className="font-semibold text-[#f8fafc]">{row.market.label}</div>
                        <div className="text-[10px] font-mono text-[#64748b]">
                          {row.market.symbol}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-2.5 font-semibold whitespace-nowrap ${
                          row.direction > 0 ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                        }`}
                      >
                        {row.direction > 0 ? '▲ Buy' : '▼ Sell'}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <div className="font-semibold text-[#fbbf24]">{row.zoneType}</div>
                        <div className="text-[10px] font-sans text-[#64748b]">{row.poiKind}</div>
                      </td>
                      <td className="py-2.5 px-2.5 text-[#cbd5e1] whitespace-nowrap">
                        c{row.retestCandle}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-[#f8fafc] whitespace-nowrap">
                        {formatPrice(row.entry)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-[#e84e89] whitespace-nowrap">
                        {formatPrice(row.initialSl)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-[#2dd4bf] whitespace-nowrap">
                        {formatPrice(row.tp1)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-[#2dd4bf] whitespace-nowrap">
                        {formatPrice(row.tp2)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-[#2dd4bf] whitespace-nowrap">
                        {formatPrice(row.tp3)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-[#94a3b8] whitespace-nowrap">
                        {formatPrice(row.atrUsed)}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-semibold whitespace-nowrap ${resultClass}`}
                      >
                        {row.tradeResult}
                        {row.isOpen && (row.tradeResult === 'TP1' || row.tradeResult === 'TP2')
                          ? ' · open'
                          : ''}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-semibold whitespace-nowrap ${
                          row.rResult == null
                            ? 'text-[#64748b]'
                            : row.rResult > 0
                              ? 'text-[#2dd4bf]'
                              : row.rResult < 0
                                ? 'text-[#e84e89]'
                                : 'text-[#fbbf24]'
                        }`}
                      >
                        {row.rResult != null ? formatCompactR(row.rResult) : '–'}
                      </td>
                      <td
                        className={`py-2.5 pl-2.5 text-right font-semibold whitespace-nowrap ${
                          row.currentR == null
                            ? 'text-[#64748b]'
                            : row.currentR >= 0
                              ? 'text-[#2dd4bf]'
                              : 'text-[#e84e89]'
                        }`}
                      >
                        {row.isOpen && row.currentR != null ? formatSignedR(row.currentR, 2) : '–'}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={14} className="py-6 text-center font-sans text-[#8b9ab3]">
                    {scannedCount < MARKETS.length
                      ? 'Scanning assets for triggered H4 CRT trades…'
                      : 'No H4 CRT trades match this filter yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
