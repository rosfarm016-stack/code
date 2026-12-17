import { useCallback, useEffect, useRef, useState } from 'react';
import { getUtcWeekBounds, MARKETS } from '../engines/analysis';
import { Candle, ConnectionStatus, TickSnapshot } from '../types/market';

const DERIV_WS_ENDPOINTS = [
  'wss://api.derivws.com/trading/v1/options/ws/public',
  'wss://ws.derivws.com/websockets/v3?app_id=1089',
  'wss://green.derivws.com/websockets/v3?app_id=1089',
  'wss://blue.derivws.com/websockets/v3?app_id=1089',
  'wss://frontend.derivws.com/websockets/v3?app_id=1089',
  'wss://ws.binaryws.com/websockets/v3?app_id=1089',
] as const;

const BACKGROUND_SCAN_INTERVAL_MS = 30_000;
const TICK_BAR_FLUSH_INTERVAL_MS = 1_000;
const CONNECT_TIMEOUT_MS = 8_000;
const DATA_WATCHDOG_MS = 12_000;

function mergeCandles(older: Candle[], newer: Candle[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const c of older) byTime.set(c.t, c);
  for (const c of newer) byTime.set(c.t, c);
  return Array.from(byTime.values()).sort((a, b) => a.t - b.t);
}

interface DerivTickResponse {
  msg_type: 'tick';
  tick: {
    symbol: string;
    quote: number;
    epoch: number;
  };
}

interface DerivCandlesResponse {
  msg_type: 'candles';
  req_id?: number;
  subscription?: { id: string };
  echo_req: {
    ticks_history: string;
  };
  candles: Array<{
    epoch: number;
    open: string | number;
    high: string | number;
    low: string | number;
    close: string | number;
  }>;
}

interface DerivOhlcResponse {
  msg_type: 'ohlc';
  subscription?: { id: string };
  ohlc: {
    symbol: string;
    open_time: string | number;
    open: string | number;
    high: string | number;
    low: string | number;
    close: string | number;
  };
}

interface DerivForgetResponse {
  msg_type: 'forget' | 'forget_all';
}

interface DerivPingResponse {
  msg_type: 'ping' | 'time';
}

interface DerivErrorResponse {
  req_id?: number;
  echo_req?: {
    ticks_history?: string;
    ticks?: string;
    count?: number;
  };
  error?: {
    code?: string;
    message: string;
  };
}

export function useDerivFeed(activeSymbol: string) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [statusMessage, setStatusMessage] = useState<string>('Connecting to Deriv');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [candlesBySymbol, setCandlesBySymbol] = useState<Record<string, Candle[]>>({});
  const [ticks, setTicks] = useState<Record<string, TickSnapshot>>({});
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(true);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [lastScanAt, setLastScanAt] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeSymbolRef = useRef<string>(activeSymbol);
  const candlesBySymbolRef = useRef<Record<string, Candle[]>>({});
  const pendingTickBarsRef = useRef<Record<string, { barTime: number; quote: number }>>({});
  const candleSubIdRef = useRef<string | null>(null);
  const endpointIndexRef = useRef<number>(0);
  const reqSeqRef = useRef<number>(1);
  const activeCandleReqIdRef = useRef<number>(0);
  const backfillReqMetaRef = useRef<Map<number, { symbol: string; depth: number }>>(new Map());
  const backfilledSymRef = useRef<Record<string, number>>({});
  const reconnectTimerRef = useRef<number | null>(null);
  const switchTimerRef = useRef<number | null>(null);
  const scanTimersRef = useRef<number[]>([]);
  const backfillTimersRef = useRef<number[]>([]);
  const bgScanIntervalRef = useRef<number | null>(null);
  const m5CloseTimerRef = useRef<number | null>(null);
  const tickFlushIntervalRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const dataWatchdogRef = useRef<number | null>(null);
  const historyRetryTimerRef = useRef<number | null>(null);
  const lastScanAtRef = useRef<number>(0);
  const isScanInFlightRef = useRef<boolean>(false);
  const subscribedTicksRef = useRef<Set<string>>(new Set());

  activeSymbolRef.current = activeSymbol;
  candlesBySymbolRef.current = candlesBySymbol;

  const clearScanTimers = useCallback(() => {
    for (const id of scanTimersRef.current) {
      window.clearTimeout(id);
    }
    scanTimersRef.current = [];
  }, []);

  const clearBackfillTimers = useCallback(() => {
    for (const id of backfillTimersRef.current) {
      window.clearTimeout(id);
    }
    backfillTimersRef.current = [];
  }, []);

  const requestHistoryBackfill = useCallback(
    (symbol: string, earliestEpoch: number, depth: number) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (depth > 3) return;

      const tid = window.setTimeout(() => {
        const socket = wsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) return;
        const reqId = reqSeqRef.current++;
        backfillReqMetaRef.current.set(reqId, { symbol, depth });
        socket.send(
          JSON.stringify({
            ticks_history: symbol,
            adjust_start_time: 1,
            count: 2000,
            end: earliestEpoch - 1,
            style: 'candles',
            granularity: 300,
            req_id: reqId,
          })
        );
      }, 60);
      backfillTimersRef.current.push(tid);
    },
    []
  );

  const sendCandleHistoryRequest = useCallback((symbol: string, count = 1000) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const reqId = reqSeqRef.current++;
    activeCandleReqIdRef.current = reqId;

    ws.send(
      JSON.stringify({
        ticks_history: symbol,
        adjust_start_time: 1,
        count,
        end: 'latest',
        style: 'candles',
        granularity: 300,
        req_id: reqId,
      })
    );
  }, []);

  const scanAllAssets = useCallback(
    (silent = false) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (isScanInFlightRef.current && silent) return;

      clearScanTimers();
      isScanInFlightRef.current = true;
      if (!silent) {
        setIsScanning(true);
      }

      const targetStart =
        getUtcWeekBounds(Math.floor(Date.now() / 1000)).prevWeekStart - 4 * 86400;

      MARKETS.forEach((market, idx) => {
        const delay = idx * 220;
        const tid = window.setTimeout(() => {
          const socket = wsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) return;

          const existing = candlesBySymbolRef.current[market.symbol];
          const hasFullBackfill =
            !!existing && existing.length >= 200 && existing[0].t <= targetStart;
          const count = hasFullBackfill ? 300 : 1000;

          socket.send(
            JSON.stringify({
              ticks_history: market.symbol,
              adjust_start_time: 1,
              count,
              end: 'latest',
              style: 'candles',
              granularity: 300,
              req_id: reqSeqRef.current++,
            })
          );

          if (idx === MARKETS.length - 1) {
            const doneTid = window.setTimeout(() => {
              isScanInFlightRef.current = false;
              const nowMs = Date.now();
              lastScanAtRef.current = nowMs;
              setLastScanAt(nowMs);
              setIsScanning(false);
            }, 1800);
            scanTimersRef.current.push(doneTid);
          }
        }, delay);
        scanTimersRef.current.push(tid);
      });
    },
    [clearScanTimers]
  );

  const requestCandles = useCallback(
    (symbol: string, _forgetExisting: boolean) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      if (switchTimerRef.current) {
        window.clearTimeout(switchTimerRef.current);
        switchTimerRef.current = null;
      }

      setCandles((prev) => {
        const cached = candlesBySymbolRef.current[symbol];
        return cached && cached.length > 0 ? cached : prev.length ? [] : prev;
      });
      setIsLoadingHistory(true);

      if (!subscribedTicksRef.current.has(symbol)) {
        subscribedTicksRef.current.add(symbol);
        ws.send(JSON.stringify({ ticks: symbol, subscribe: 1 }));
      }
      sendCandleHistoryRequest(symbol, 1000);
    },
    [sendCandleHistoryRequest]
  );

  const connect = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (switchTimerRef.current) {
      window.clearTimeout(switchTimerRef.current);
      switchTimerRef.current = null;
    }
    if (connectTimeoutRef.current) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
    if (dataWatchdogRef.current) {
      window.clearTimeout(dataWatchdogRef.current);
      dataWatchdogRef.current = null;
    }
    if (historyRetryTimerRef.current) {
      window.clearTimeout(historyRetryTimerRef.current);
      historyRetryTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (bgScanIntervalRef.current) {
      window.clearInterval(bgScanIntervalRef.current);
      bgScanIntervalRef.current = null;
    }
    if (m5CloseTimerRef.current) {
      window.clearTimeout(m5CloseTimerRef.current);
      m5CloseTimerRef.current = null;
    }
    if (tickFlushIntervalRef.current) {
      window.clearInterval(tickFlushIntervalRef.current);
      tickFlushIntervalRef.current = null;
    }
    clearScanTimers();
    clearBackfillTimers();

    if (wsRef.current) {
      const prevWs = wsRef.current;
      wsRef.current = null;
      prevWs.onopen = null;
      prevWs.onmessage = null;
      prevWs.onerror = null;
      prevWs.onclose = null;
      if (prevWs.readyState === WebSocket.OPEN) {
        prevWs.close();
      }
    }

    candleSubIdRef.current = null;
    backfillReqMetaRef.current.clear();
    backfilledSymRef.current = {};
    pendingTickBarsRef.current = {};
    subscribedTicksRef.current.clear();
    isScanInFlightRef.current = false;
    setIsScanning(false);

    const attemptIdx = endpointIndexRef.current;
    const endpoint = DERIV_WS_ENDPOINTS[attemptIdx % DERIV_WS_ENDPOINTS.length];
    setStatus('connecting');
    setStatusMessage(attemptIdx === 0 ? 'Connecting to Deriv' : 'Trying backup Deriv feed…');

    let didOpen = false;
    let didPong = false;
    let didReceiveData = false;
    let didAdvanceEndpoint = false;
    let timeoutRetries = 0;

    const advanceEndpointOnce = () => {
      if (didAdvanceEndpoint) return;
      didAdvanceEndpoint = true;
      endpointIndexRef.current += 1;
    };

    const ws = new WebSocket(endpoint);
    wsRef.current = ws;

    const failOverEndpoint = (reason: string) => {
      if (wsRef.current !== ws) return;
      advanceEndpointOnce();
      setStatus('reconnecting');
      setStatusMessage(reason);
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    };

    const armDataWatchdog = () => {
      if (dataWatchdogRef.current) {
        window.clearTimeout(dataWatchdogRef.current);
      }
      dataWatchdogRef.current = window.setTimeout(() => {
        if (wsRef.current !== ws || didReceiveData) return;
        if (didPong && timeoutRetries < 2) {
          timeoutRetries += 1;
          setStatus('connecting');
          setStatusMessage('Connected · Waiting for market data…');
          sendCandleHistoryRequest(activeSymbolRef.current, 500);
          armDataWatchdog();
        } else {
          failOverEndpoint(
            didPong
              ? 'Market data unavailable — checking backup server…'
              : 'Feed unresponsive — switching server…'
          );
        }
      }, DATA_WATCHDOG_MS);
    };

    connectTimeoutRef.current = window.setTimeout(() => {
      if (!didOpen) {
        failOverEndpoint('Connection timed out — switching server…');
      }
    }, CONNECT_TIMEOUT_MS);

    const scheduleM5CloseRescan = () => {
      if (m5CloseTimerRef.current) {
        window.clearTimeout(m5CloseTimerRef.current);
      }
      const nowMs = Date.now();
      const nextCloseMs = Math.ceil((nowMs + 1000) / 300_000) * 300_000 + 2500;
      m5CloseTimerRef.current = window.setTimeout(() => {
        scanAllAssets(true);
        scheduleM5CloseRescan();
      }, Math.max(5_000, nextCloseMs - nowMs));
    };

    ws.onopen = () => {
      if (wsRef.current !== ws) {
        ws.close();
        return;
      }
      didOpen = true;
      if (connectTimeoutRef.current) {
        window.clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = null;
      }
      setStatus('connecting');
      setStatusMessage('Syncing Deriv feed…');

      armDataWatchdog();

      ws.send(JSON.stringify({ ping: 1 }));
      subscribedTicksRef.current.add(activeSymbolRef.current);
      ws.send(JSON.stringify({ ticks: activeSymbolRef.current, subscribe: 1 }));
      sendCandleHistoryRequest(activeSymbolRef.current, 1000);

      // Batch live tick candle updates across all 18 symbols once per second
      tickFlushIntervalRef.current = window.setInterval(() => {
        const pending = pendingTickBarsRef.current;
        const keys = Object.keys(pending);
        if (keys.length === 0) return;
        pendingTickBarsRef.current = {};

        setCandlesBySymbol((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const sym of keys) {
            const arr = prev[sym];
            if (!arr || arr.length === 0) continue;
            const { barTime, quote } = pending[sym];
            const last = arr[arr.length - 1];
            if (barTime > last.t) {
              next[sym] = [...arr, { t: barTime, o: quote, h: quote, l: quote, c: quote }];
              changed = true;
            } else if (
              last.c !== quote ||
              quote > last.h ||
              quote < last.l
            ) {
              next[sym] = [
                ...arr.slice(0, -1),
                {
                  ...last,
                  c: quote,
                  h: Math.max(last.h, quote),
                  l: Math.min(last.l, quote),
                },
              ];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }, TICK_BAR_FLUSH_INTERVAL_MS);

      pingTimerRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ ping: 1 }));
        }
      }, 30000);
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;

      let data:
        | DerivTickResponse
        | DerivCandlesResponse
        | DerivOhlcResponse
        | DerivForgetResponse
        | DerivPingResponse
        | DerivErrorResponse;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      if ('error' in data && data.error) {
        if (data.req_id != null) {
          backfillReqMetaRef.current.delete(data.req_id);
        }
        if (data.echo_req?.ticks_history && (data.echo_req.count ?? 0) > 1000) {
          const retrySym = data.echo_req.ticks_history;
          if (
            retrySym === activeSymbolRef.current &&
            data.req_id === activeCandleReqIdRef.current
          ) {
            sendCandleHistoryRequest(retrySym, 1000);
          } else if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                ticks_history: retrySym,
                adjust_start_time: 1,
                count: 1000,
                end: 'latest',
                style: 'candles',
                granularity: 300,
                req_id: reqSeqRef.current++,
              })
            );
          }
          return;
        }

        const isTimeoutOrLimit =
          data.error.code === 'RequestTimeout' || data.error.code === 'RateLimit';

        if (!didReceiveData) {
          if (isTimeoutOrLimit && didPong && timeoutRetries < 2) {
            timeoutRetries += 1;
            setStatus('connecting');
            setStatusMessage('Connected · Market data timed out, retrying…');
            if (historyRetryTimerRef.current) {
              window.clearTimeout(historyRetryTimerRef.current);
            }
            historyRetryTimerRef.current = window.setTimeout(() => {
              if (wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
              sendCandleHistoryRequest(activeSymbolRef.current, 500);
              ws.send(JSON.stringify({ ticks: activeSymbolRef.current, subscribe: 1 }));
            }, 2500);
            armDataWatchdog();
            return;
          }
          failOverEndpoint(
            isTimeoutOrLimit
              ? 'Deriv market data timed out — trying backup…'
              : `${data.error.message} — switching server…`
          );
          return;
        }

        if (
          data.echo_req?.ticks_history === activeSymbolRef.current &&
          data.req_id === activeCandleReqIdRef.current
        ) {
          if (isTimeoutOrLimit) {
            setStatusMessage('Live · Market data delayed, retrying…');
            if (historyRetryTimerRef.current) {
              window.clearTimeout(historyRetryTimerRef.current);
            }
            historyRetryTimerRef.current = window.setTimeout(() => {
              if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
                sendCandleHistoryRequest(activeSymbolRef.current, 500);
              }
            }, 3000);
          } else {
            setStatus('error');
            setStatusMessage(data.error.message);
            setIsLoadingHistory(false);
          }
        }
        return;
      }

      if (!('msg_type' in data)) return;

      if (data.msg_type === 'ping' || data.msg_type === 'time') {
        didPong = true;
        if (!didReceiveData) {
          setStatusMessage('Connected · Fetching Deriv candles…');
        }
        return;
      }

      const markFeedHealthy = () => {
        if (!didReceiveData) {
          didReceiveData = true;
          if (dataWatchdogRef.current) {
            window.clearTimeout(dataWatchdogRef.current);
            dataWatchdogRef.current = null;
          }
          if (historyRetryTimerRef.current) {
            window.clearTimeout(historyRetryTimerRef.current);
            historyRetryTimerRef.current = null;
          }
          setStatus('live');
          setStatusMessage('Live');

          for (const market of MARKETS) {
            if (
              market.symbol !== activeSymbolRef.current &&
              !subscribedTicksRef.current.has(market.symbol) &&
              ws.readyState === WebSocket.OPEN
            ) {
              subscribedTicksRef.current.add(market.symbol);
              ws.send(JSON.stringify({ ticks: market.symbol, subscribe: 1 }));
            }
          }

          const initialScanTid = window.setTimeout(() => {
            scanAllAssets(false);
          }, 200);
          scanTimersRef.current.push(initialScanTid);

          if (!bgScanIntervalRef.current) {
            bgScanIntervalRef.current = window.setInterval(() => {
              scanAllAssets(true);
            }, BACKGROUND_SCAN_INTERVAL_MS);
          }
          scheduleM5CloseRescan();
        }
      };

      if (data.msg_type === 'tick') {
        markFeedHealthy();
        const { symbol, epoch } = data.tick;
        const quote = Number(data.tick.quote);
        const barTime = Math.floor(Number(epoch) / 300) * 300;

        setTicks((prev) => {
          const existing = prev[symbol];
          const prevQuote = existing ? existing.quote : null;
          const direction =
            prevQuote == null
              ? 'flat'
              : quote > prevQuote
                ? 'up'
                : quote < prevQuote
                  ? 'down'
                  : existing.direction;
          return {
            ...prev,
            [symbol]: { quote, prevQuote, direction, epoch },
          };
        });

        pendingTickBarsRef.current[symbol] = { barTime, quote };

        if (symbol === activeSymbolRef.current) {
          setCandles((prev) => {
            if (prev.length === 0) return prev;
            const last = prev[prev.length - 1];
            if (barTime > last.t) {
              return [...prev, { t: barTime, o: quote, h: quote, l: quote, c: quote }];
            }
            const next = prev.slice();
            next[next.length - 1] = {
              ...last,
              c: quote,
              h: Math.max(last.h, quote),
              l: Math.min(last.l, quote),
            };
            return next;
          });
        }
      } else if (data.msg_type === 'candles' && data.echo_req?.ticks_history) {
        markFeedHealthy();
        const sym = data.echo_req.ticks_history;
        const parsed: Candle[] = data.candles.map((k) => ({
          t: Number(k.epoch),
          o: Number(k.open),
          h: Number(k.high),
          l: Number(k.low),
          c: Number(k.close),
        }));

        const backfillMeta =
          data.req_id != null ? backfillReqMetaRef.current.get(data.req_id) : undefined;
        if (data.req_id != null) {
          backfillReqMetaRef.current.delete(data.req_id);
        }

        const targetStart =
          getUtcWeekBounds(Math.floor(Date.now() / 1000)).prevWeekStart - 4 * 86400;

        if (backfillMeta) {
          setCandlesBySymbol((prev) => {
            const existing = prev[sym] ?? [];
            const merged = mergeCandles(parsed, existing);
            return { ...prev, [sym]: merged };
          });
          if (sym === activeSymbolRef.current) {
            setCandles((prev) => mergeCandles(parsed, prev));
          }
          if (
            parsed.length >= 200 &&
            parsed[0].t > targetStart &&
            backfillMeta.depth < 3
          ) {
            const nextDepth = backfillMeta.depth + 1;
            backfilledSymRef.current[sym] = nextDepth;
            requestHistoryBackfill(sym, parsed[0].t, nextDepth);
          }
          return;
        }

        setCandlesBySymbol((prev) => {
          const existing = prev[sym];
          if (parsed.length === 0) {
            return existing ? prev : { ...prev, [sym]: parsed };
          }
          if (existing && existing.length > 0 && existing[0].t <= parsed[0].t) {
            return { ...prev, [sym]: mergeCandles(existing, parsed) };
          }
          return { ...prev, [sym]: parsed };
        });

        if (sym === activeSymbolRef.current && data.req_id === activeCandleReqIdRef.current) {
          if (data.subscription?.id) {
            candleSubIdRef.current = data.subscription.id;
          }
          setStatus('live');
          setStatusMessage('Live');
          setCandles((prev) => {
            if (prev.length > 0 && parsed.length > 0 && prev[0].t < parsed[0].t) {
              return mergeCandles(prev, parsed);
            }
            return parsed;
          });
          setIsLoadingHistory(false);
        }

        const existingEarliest = candlesBySymbolRef.current[sym]?.[0]?.t;
        const earliestKnown =
          existingEarliest != null && parsed.length > 0
            ? Math.min(existingEarliest, parsed[0].t)
            : parsed[0]?.t;
        const attemptedDepth = backfilledSymRef.current[sym] ?? 0;
        if (
          parsed.length >= 200 &&
          earliestKnown != null &&
          earliestKnown > targetStart &&
          attemptedDepth === 0
        ) {
          backfilledSymRef.current[sym] = 1;
          requestHistoryBackfill(sym, earliestKnown, 1);
        }
      } else if (data.msg_type === 'ohlc' && data.ohlc.symbol === activeSymbolRef.current) {
        markFeedHealthy();
        if (data.subscription?.id) {
          candleSubIdRef.current = data.subscription.id;
        }
        const k = data.ohlc;
        const bar: Candle = {
          t: Number(k.open_time),
          o: Number(k.open),
          h: Number(k.high),
          l: Number(k.low),
          c: Number(k.close),
        };
        setCandles((prev) => {
          if (prev.length === 0) return [bar];
          const last = prev[prev.length - 1];
          if (last.t === bar.t) {
            const next = prev.slice();
            next[next.length - 1] = bar;
            return next;
          }
          if (bar.t > last.t) {
            return [...prev, bar];
          }
          return prev;
        });
        setCandlesBySymbol((prev) => {
          const existing = prev[k.symbol];
          if (!existing || existing.length === 0) return prev;
          const last = existing[existing.length - 1];
          if (last.t === bar.t) {
            return { ...prev, [k.symbol]: [...existing.slice(0, -1), bar] };
          }
          if (bar.t > last.t) {
            return { ...prev, [k.symbol]: [...existing, bar] };
          }
          return prev;
        });
      }
    };

    ws.onerror = () => {
      if (wsRef.current !== ws) return;
      if (!didOpen) {
        setStatus('reconnecting');
        setStatusMessage('Switching Deriv server…');
      } else {
        setStatus('error');
        setStatusMessage('Connection error');
      }
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      if (connectTimeoutRef.current) {
        window.clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = null;
      }
      if (dataWatchdogRef.current) {
        window.clearTimeout(dataWatchdogRef.current);
        dataWatchdogRef.current = null;
      }
      if (historyRetryTimerRef.current) {
        window.clearTimeout(historyRetryTimerRef.current);
        historyRetryTimerRef.current = null;
      }
      if (pingTimerRef.current) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (bgScanIntervalRef.current) {
        window.clearInterval(bgScanIntervalRef.current);
        bgScanIntervalRef.current = null;
      }
      if (m5CloseTimerRef.current) {
        window.clearTimeout(m5CloseTimerRef.current);
        m5CloseTimerRef.current = null;
      }
      if (tickFlushIntervalRef.current) {
        window.clearInterval(tickFlushIntervalRef.current);
        tickFlushIntervalRef.current = null;
      }
      clearScanTimers();
      clearBackfillTimers();
      isScanInFlightRef.current = false;
      setIsScanning(false);
      if (!didOpen || !didReceiveData) {
        advanceEndpointOnce();
      }
      const completedCycle =
        !didReceiveData && (attemptIdx + 1) % DERIV_WS_ENDPOINTS.length === 0;
      setStatus('reconnecting');
      setStatusMessage(
        didReceiveData
          ? 'Reconnecting…'
          : completedCycle
            ? 'Deriv servers unavailable — retrying…'
            : 'Trying next Deriv server…'
      );
      reconnectTimerRef.current = window.setTimeout(
        () => {
          connect();
        },
        didReceiveData ? 2000 : completedCycle ? 8000 : 800
      );
    };
  }, [clearBackfillTimers, clearScanTimers, requestHistoryBackfill, scanAllAssets, sendCandleHistoryRequest]);

  useEffect(() => {
    connect();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastScanAtRef.current > 15_000) {
        scanAllAssets(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (switchTimerRef.current) window.clearTimeout(switchTimerRef.current);
      if (connectTimeoutRef.current) window.clearTimeout(connectTimeoutRef.current);
      if (dataWatchdogRef.current) window.clearTimeout(dataWatchdogRef.current);
      if (historyRetryTimerRef.current) window.clearTimeout(historyRetryTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (bgScanIntervalRef.current) window.clearInterval(bgScanIntervalRef.current);
      if (m5CloseTimerRef.current) window.clearTimeout(m5CloseTimerRef.current);
      if (tickFlushIntervalRef.current) window.clearInterval(tickFlushIntervalRef.current);
      clearScanTimers();
      clearBackfillTimers();
      if (wsRef.current) {
        const currentWs = wsRef.current;
        wsRef.current = null;
        currentWs.onopen = null;
        currentWs.onmessage = null;
        currentWs.onerror = null;
        currentWs.onclose = null;
        if (currentWs.readyState === WebSocket.OPEN) {
          currentWs.close();
        }
      }
    };
  }, [clearBackfillTimers, clearScanTimers, connect, scanAllAssets]);

  const mountedSymbolRef = useRef<string>(activeSymbol);
  useEffect(() => {
    if (mountedSymbolRef.current === activeSymbol) return;
    mountedSymbolRef.current = activeSymbol;
    requestCandles(activeSymbol, true);
  }, [activeSymbol, requestCandles]);

  const manualReconnect = useCallback(() => {
    endpointIndexRef.current = 0;
    connect();
  }, [connect]);

  return {
    status,
    statusMessage,
    candles,
    candlesBySymbol,
    ticks,
    isLoadingHistory,
    isScanning,
    lastScanAt,
    scanAllAssets,
    reconnect: manualReconnect,
  };
}
