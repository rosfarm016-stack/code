import React, { useEffect, useRef, useState } from 'react';
import { COLORS, formatPrice, formatTimeOnly, formatTimestamp } from '../engines/analysis';
import { Candle, ChartOverlay, VisibleBarsCount } from '../types/market';

interface TerminalChartProps {
  candles: Candle[];
  overlay: ChartOverlay;
  visibleBars: VisibleBarsCount;
  isLoading: boolean;
  symbolLabel: string;
}

export const TerminalChart: React.FC<TerminalChartProps> = ({
  candles,
  overlay,
  visibleBars,
  isLoading,
  symbolLabel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 900, height: 460 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length < 2) return;

    const dpr = window.devicePixelRatio || 1;
    const W = size.width;
    const H = size.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const axisRight = 76;
    const axisBottom = 24;
    const plotW = Math.max(120, W - axisRight);
    const plotH = Math.max(140, H - axisBottom);
    const plotTop = 50;
    const plotBottomPad = 20;
    const innerH = Math.max(60, plotH - plotTop - plotBottomPad);

    const N = Math.min(visibleBars, candles.length);
    const startIdx = candles.length - N;
    const padX = plotW >= 640 ? Math.round(plotW * 0.11) : Math.round(plotW * 0.06);
    const innerW = Math.max(60, plotW - padX * 2);
    const cw = innerW / N;
    const slice = candles.slice(startIdx);
    const rangeY = overlay.rangeY || [];

    let maxP = Math.max(...slice.map((k) => k.h), ...rangeY);
    let minP = Math.min(...slice.map((k) => k.l), ...rangeY);
    const rawSpan = maxP - minP;
    const pad = rawSpan > 0 ? rawSpan * 0.14 : Math.max(Math.abs(maxP) * 0.001, 1e-4);
    maxP += pad;
    minP -= pad;

    const toX = (i: number) => padX + (i - startIdx + 0.5) * cw;
    const toY = (p: number) => plotTop + innerH - ((p - minP) / (maxP - minP)) * innerH;

    // Subtle horizontal & vertical grid
    ctx.strokeStyle = '#162238';
    ctx.lineWidth = 1;
    for (let q = 0; q <= 5; q++) {
      const p = minP + ((maxP - minP) * q) / 5;
      const y = Math.round(toY(p)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
    }

    const timeStep = Math.max(12, Math.floor(N / 6));
    for (let j = 0; j < slice.length; j += timeStep) {
      const x = Math.round(toX(startIdx + j)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, plotH);
      ctx.stroke();
    }

    // Clip to plot area
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, plotH);
    ctx.clip();

    // Boxes
    for (const box of overlay.boxes) {
      const bx = toX(box.x0) - cw * 0.5;
      const by = toY(box.y1);
      const bw = Math.max(cw, (box.x1 - box.x0 + 1) * cw);
      const bh = toY(box.y0) - by;
      ctx.fillStyle = box.fill;
      ctx.fillRect(bx, by, bw, bh);
      if (box.stroke) {
        ctx.strokeStyle = box.stroke;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, bw, bh);
      }
    }

    // Candlesticks centered inside the plot area
    const bodyW = Math.max(2.5, Math.min(14, cw * 0.72));
    for (let j = 0; j < slice.length; j++) {
      const k = slice[j];
      const cx = Math.round(toX(startIdx + j)) + 0.5;
      const color = k.c >= k.o ? COLORS.teal : COLORS.rose;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(cx, toY(k.h));
      ctx.lineTo(cx, toY(k.l));
      ctx.stroke();

      const bodyTop = toY(Math.max(k.o, k.c));
      const bodyHeight = Math.max(1.5, Math.abs(toY(k.o) - toY(k.c)));
      ctx.fillRect(cx - bodyW / 2, bodyTop, bodyW, bodyHeight);
    }

    // Overlay horizontal/segment lines (keep labels in the right padding clear of candles)
    for (const ln of overlay.lines) {
      const yPos = toY(ln.y);
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      const textW = ln.label ? ctx.measureText(ln.label).width : 0;
      const startX = toX(ln.x0);
      const rawEndX = toX(ln.x1);
      const endX = ln.label ? Math.min(rawEndX, plotW - textW - 14) : rawEndX;

      ctx.strokeStyle = ln.color;
      ctx.lineWidth = ln.width || 1;
      ctx.setLineDash(ln.dash === 1 ? [5, 4] : ln.dash === 2 ? [1.5, 3] : []);
      ctx.beginPath();
      ctx.moveTo(startX, yPos);
      ctx.lineTo(Math.max(startX, endX), yPos);
      ctx.stroke();

      if (ln.label) {
        ctx.setLineDash([]);
        const labelX = plotW - 6;
        const labelY = Math.max(14, Math.min(plotH - 6, yPos + 3));
        ctx.fillStyle = 'rgba(9, 14, 26, 0.85)';
        ctx.fillRect(labelX - textW - 6, labelY - 10, textW + 8, 13);
        ctx.fillStyle = ln.color;
        ctx.textAlign = 'right';
        ctx.fillText(ln.label, labelX - 2, labelY);
      }
    }

    ctx.restore();

    // Axis borders
    ctx.setLineDash([]);
    ctx.strokeStyle = '#1e2b42';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotW + 0.5, 0);
    ctx.lineTo(plotW + 0.5, plotH);
    ctx.lineTo(0, plotH + 0.5);
    ctx.stroke();

    // Price axis labels
    ctx.fillStyle = COLORS.slate;
    ctx.font = '400 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    for (let q = 0; q <= 5; q++) {
      const p = minP + ((maxP - minP) * q) / 5;
      const y = toY(p);
      if (y > 10 && y < plotH - 8) {
        ctx.fillText(formatPrice(p), plotW + 6, y + 3);
      }
    }

    // Bottom time axis labels
    ctx.textAlign = 'center';
    for (let j = 0; j < slice.length; j += timeStep) {
      const x = toX(startIdx + j);
      if (x >= padX && x <= plotW - padX) {
        ctx.fillText(formatTimeOnly(slice[j].t), x, plotH + 15);
      }
    }

    // Current live price tag on right price axis
    const lastCandle = candles[candles.length - 1];
    const lastY = Math.max(9, Math.min(plotH - 9, toY(lastCandle.c)));
    const isBullBar = lastCandle.c >= lastCandle.o;
    ctx.fillStyle = isBullBar ? COLORS.teal : COLORS.rose;
    ctx.fillRect(plotW + 1, lastY - 8, axisRight - 2, 16);
    ctx.fillStyle = '#090e1a';
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatPrice(lastCandle.c), plotW + 6, lastY + 3);
  }, [candles, overlay, visibleBars, size]);

  const activeCandle = candles[candles.length - 1];

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[380px] sm:h-[440px] lg:h-[500px] bg-[#0c1322] border border-[#1a253a] rounded-lg overflow-hidden select-none"
    >
      {/* Top-left OHLC strip */}
      <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums bg-[#090e1a]/80 backdrop-blur-xs px-2.5 py-1 rounded border border-[#1a253a]/80">
        <span className="font-sans font-semibold text-[#e2e8f0]">{symbolLabel}</span>
        <span className="text-[#8b9ab3]">M5</span>
        {activeCandle ? (
          <>
            <span className="text-[#8b9ab3]">{formatTimestamp(activeCandle.t)}</span>
            <span>
              <span className="text-[#64748b]">O </span>
              <span className="text-[#e2e8f0]">{formatPrice(activeCandle.o)}</span>
            </span>
            <span>
              <span className="text-[#64748b]">H </span>
              <span className="text-[#e2e8f0]">{formatPrice(activeCandle.h)}</span>
            </span>
            <span>
              <span className="text-[#64748b]">L </span>
              <span className="text-[#e2e8f0]">{formatPrice(activeCandle.l)}</span>
            </span>
            <span>
              <span className="text-[#64748b]">C </span>
              <span
                className={
                  activeCandle.c >= activeCandle.o ? 'text-[#2dd4bf]' : 'text-[#e84e89]'
                }
              >
                {formatPrice(activeCandle.c)}
              </span>
            </span>
          </>
        ) : (
          <span className="text-[#8b9ab3]">Awaiting candles…</span>
        )}
      </div>

      {isLoading || candles.length < 80 ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0c1322]">
          <div className="w-48 h-1 bg-[#1a253a] rounded overflow-hidden">
            <div className="h-full w-1/2 bg-[#2dd4bf] animate-pulse" />
          </div>
          <p className="text-xs font-mono text-[#8b9ab3]">
            {isLoading ? 'Loading M5 history…' : `Insufficient M5 history (${candles.length} bars)`}
          </p>
        </div>
      ) : null}

      <canvas
        ref={canvasRef}
        className="block w-full h-full cursor-default touch-none"
      />
    </div>
  );
};
