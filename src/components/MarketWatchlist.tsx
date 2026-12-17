import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatPrice, MARKETS } from '../engines/analysis';
import { MarketCategory, TickSnapshot } from '../types/market';

interface MarketWatchlistProps {
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  ticks: Record<string, TickSnapshot>;
}

const CATEGORIES: Array<'All' | MarketCategory> = [
  'All',
  'Metals & Crypto',
  'Indices & Synthetics',
  'Forex',
];

export const MarketWatchlist: React.FC<MarketWatchlistProps> = ({
  activeSymbol,
  onSelectSymbol,
  ticks,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | MarketCategory>('All');

  const filteredMarkets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MARKETS.filter((m) => {
      if (category !== 'All' && m.category !== category) return false;
      if (!q) return true;
      return m.label.toLowerCase().includes(q) || m.symbol.toLowerCase().includes(q);
    });
  }, [query, category]);

  return (
    <aside className="bg-[#0e1627] border border-[#1a253a] rounded-lg flex flex-col lg:h-[calc(100vh-88px)] lg:sticky lg:top-[72px]">
      <div className="p-3 border-b border-[#1a253a] space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#e2e8f0] tracking-wide">
            Markets
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-[#8b9ab3]">
            {filteredMarkets.length} / {MARKETS.length}
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter symbol…"
            aria-label="Filter market symbols"
            className="w-full bg-[#090e1a] border border-[#1e2b42] rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#e2e8f0] placeholder:text-[#64748b] focus:outline-none focus:border-[#2dd4bf]"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {CATEGORIES.map((cat) => {
            const shortLabel =
              cat === 'Metals & Crypto'
                ? 'Metals'
                : cat === 'Indices & Synthetics'
                  ? 'Synthetics'
                  : cat;
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1a2842] text-[#2dd4bf]'
                    : 'text-[#8b9ab3] hover:text-[#e2e8f0] hover:bg-[#141f35]'
                }`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop vertical high-density list / Mobile compact grid */}
      <div className="p-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1 overflow-y-auto flex-1">
        {filteredMarkets.map((m) => {
          const isActive = m.symbol === activeSymbol;
          const tick = ticks[m.symbol];
          const priceStr = tick ? formatPrice(tick.quote) : '–';
          const dirColor =
            tick?.direction === 'up'
              ? 'text-[#2dd4bf]'
              : tick?.direction === 'down'
                ? 'text-[#e84e89]'
                : 'text-[#94a3b8]';

          return (
            <button
              key={m.symbol}
              type="button"
              onClick={() => onSelectSymbol(m.symbol)}
              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left transition-colors cursor-pointer border ${
                isActive
                  ? 'bg-[#132038] border-[#2dd4bf] text-[#f8fafc]'
                  : 'bg-transparent border-transparent hover:bg-[#131d31] hover:border-[#1e2b42] text-[#cbd5e1]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{m.label}</div>
                <div className="text-[10px] font-mono text-[#64748b] truncate">
                  {m.symbol}
                </div>
              </div>
              <div className={`text-xs font-mono tabular-nums font-medium shrink-0 ${dirColor}`}>
                {priceStr}
              </div>
            </button>
          );
        })}

        {filteredMarkets.length === 0 ? (
          <div className="col-span-full py-6 text-center text-xs text-[#8b9ab3]">
            No symbols match “{query}”.
          </div>
        ) : null}
      </div>
    </aside>
  );
};
