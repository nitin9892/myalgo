'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Activity,
  BarChart2,
  Eye,
  Layers,
  Maximize2,
  RefreshCw,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';

interface Candle {
  timestamp: number;
  time?: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface OrderBlock {
  candleIndex: number;
  type: 'BULLISH' | 'BEARISH';
  high: number;
  low: number;
  open: number;
  close: number;
  mitigated: boolean;
  formedAt: number;
}

interface FairValueGap {
  startIndex: number;
  type: 'BULLISH' | 'BEARISH';
  top: number;
  bottom: number;
  midpoint: number;
  mitigated: boolean;
  formedAt: number;
}

interface LiquiditySweep {
  candleIndex: number;
  type: 'SSL' | 'BSL';
  sweptPrice: number;
  extremePrice: number;
  timestamp: number;
}

interface KeyLevels {
  pdh: number;
  pdl: number;
  pdc: number;
}

interface ActiveTrade {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  setupName?: string;
  source?: string;
}

interface ChartInstrument {
  id: string;
  label: string;
  broker: 'DELTA' | 'DHAN' | 'MT5';
}

const ALL_INSTRUMENTS: ChartInstrument[] = [
  { id: 'BTCUSD', label: 'BTC/USD', broker: 'DELTA' },
  { id: 'ETHUSD', label: 'ETH/USD', broker: 'DELTA' },
  { id: 'SOLUSD', label: 'SOL/USD', broker: 'DELTA' },
  { id: 'XRPUSD', label: 'XRP/USD', broker: 'DELTA' },
  { id: 'NIFTY', label: 'NIFTY 50', broker: 'DHAN' },
  { id: 'BANKNIFTY', label: 'BANKNIFTY', broker: 'DHAN' },
  { id: 'EURUSD', label: 'EUR/USD', broker: 'MT5' },
  { id: 'XAUUSD', label: 'XAU/USD', broker: 'MT5' },
  { id: 'GBPUSD', label: 'GBP/USD', broker: 'MT5' },
];

const ALL_TIMEFRAMES = ['1m', '3m', '5m', '10m', '15m', '1h'] as const;
type ChartTimeframe = (typeof ALL_TIMEFRAMES)[number];

function formatChartPrice(sym: string, price: number): string {
  if (!Number.isFinite(price)) return '0';
  const upper = sym.toUpperCase();
  const isInr = upper.includes('NIFTY') || upper.includes('FINNIFTY');
  const prefix = isInr ? '₹' : '$';
  if (price > 0 && price < 5) {
    return `${prefix}${price.toFixed(4)}`;
  }
  if (price > 0 && price < 100) {
    return `${prefix}${price.toFixed(2)}`;
  }
  return `${prefix}${price.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

interface LiveChartViewerProps {
  initialSymbol?: string;
  strategyName?: string;
  className?: string;
}

export function LiveChartViewer({
  initialSymbol = 'BTCUSD',
  strategyName = 'Strategy B',
  className = '',
}: LiveChartViewerProps) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [allowedBrokers, setAllowedBrokers] = useState<string[]>(['DELTA', 'DHAN', 'MT5']);
  const [allowedTimeframes, setAllowedTimeframes] = useState<ChartTimeframe[]>([...ALL_TIMEFRAMES]);
  const [mode, setMode] = useState<'BOT_VISION' | 'TRADINGVIEW'>('BOT_VISION');
  const [symbol, setSymbol] = useState<string>(initialSymbol.toUpperCase().replace('/', ''));
  const [timeframe, setTimeframe] = useState<ChartTimeframe>('5m');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [canvasSizeKey, setCanvasSizeKey] = useState(0);

  // Toggles for Automated Bot Annotations
  const [showOrderBlocks, setShowOrderBlocks] = useState(true);
  const [showFvgs, setShowFvgs] = useState(true);
  const [showSweeps, setShowSweeps] = useState(true);
  const [showEmas, setShowEmas] = useState(true);
  const [showKeyLevels, setShowKeyLevels] = useState(true);
  const [showBotTrades, setShowBotTrades] = useState(true);

  // Market & Bot Data
  const [candles, setCandles] = useState<Candle[]>([]);
  const [currentPrice, setCurrentPrice] = useState<number>(0);
  const [orderBlocks, setOrderBlocks] = useState<OrderBlock[]>([]);
  const [fvgs, setFvgs] = useState<FairValueGap[]>([]);
  const [sweeps, setSweeps] = useState<LiquiditySweep[]>([]);
  const [ema20, setEma20] = useState<(number | null)[]>([]);
  const [ema50, setEma50] = useState<(number | null)[]>([]);
  const [killzoneActive, setKillzoneActive] = useState(false);
  const [targetRR, setTargetRR] = useState('1:3.5 RR');
  const [keyLevels, setKeyLevels] = useState<KeyLevels | null>(null);
  const [activeTrade, setActiveTrade] = useState<ActiveTrade | null>(null);
  const [aiContext, setAiContext] = useState<string>('');
  const [dataSource, setDataSource] = useState<string>('Live Market Feed');
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);

  // Load and reactively sync Access Permissions (Allowed Brokers & Timeframes)
  useEffect(() => {
    const syncPermissions = () => {
      try {
        const raw = localStorage.getItem('myalgo_access_permissions');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.allowed_brokers) && parsed.allowed_brokers.length > 0) {
          setAllowedBrokers(parsed.allowed_brokers);
        }
        if (Array.isArray(parsed.allowed_timeframes) && parsed.allowed_timeframes.length > 0) {
          const filteredTfs = ALL_TIMEFRAMES.filter((tf) => parsed.allowed_timeframes.includes(tf));
          if (filteredTfs.length > 0) {
            setAllowedTimeframes(filteredTfs);
            setTimeframe((curr) => (filteredTfs.includes(curr) ? curr : filteredTfs[0]));
          }
        }
      } catch {
        // Ignore malformed permission payload
      }
    };
    syncPermissions();
    window.addEventListener('myalgo-permissions-updated', syncPermissions);
    return () => window.removeEventListener('myalgo-permissions-updated', syncPermissions);
  }, []);

  const visibleInstruments = useMemo(() => {
    const filtered = ALL_INSTRUMENTS.filter((inst) => allowedBrokers.includes(inst.broker));
    return filtered.length > 0 ? filtered : ALL_INSTRUMENTS;
  }, [allowedBrokers]);

  // Keep symbol synced with permitted instruments & parent initialSymbol updates
  useEffect(() => {
    const cleanInit = initialSymbol.toUpperCase().replace('/', '');
    if (visibleInstruments.some((i) => i.id === cleanInit)) {
      setSymbol(cleanInit);
    }
  }, [initialSymbol, visibleInstruments]);

  useEffect(() => {
    if (!visibleInstruments.some((i) => i.id === symbol)) {
      setSymbol(visibleInstruments[0].id);
    }
  }, [visibleInstruments, symbol]);

  // Observe container resize so canvas stays sharp without clipping
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      setCanvasSizeKey((k) => k + 1);
    });
    obs.observe(container);
    return () => obs.disconnect();
  }, [mode]);

  const fetchChartData = async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('myalgo_access_token') || '' : '';
      const res = await fetch(
        `/api/chart?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&strategy=${encodeURIComponent(strategyName)}`,
        {
          headers: token ? { 'x-access-token': token } : undefined,
        }
      );
      const data = await res.json();
      if (data.success) {
        setChartError(null);
        setCandles(data.candles || []);
        setCurrentPrice(data.currentPrice || 0);
        setOrderBlocks(data.orderBlocks || []);
        setFvgs(data.fvgs || []);
        setSweeps(data.sweeps || []);
        setEma20(Array.isArray(data.ema20) ? data.ema20 : []);
        setEma50(Array.isArray(data.ema50) ? data.ema50 : []);
        setKillzoneActive(Boolean(data.killzoneActive));
        if (data.targetRR) setTargetRR(data.targetRR);
        setKeyLevels(data.keyLevels || null);
        setActiveTrade(data.activeTrade || null);
        setAiContext(data.aiContext || '');
        if (data.dataSource) setDataSource(data.dataSource);
      } else {
        setChartError(data.error || 'Unable to load chart feed');
      }
    } catch (err: any) {
      setChartError(err?.message || 'Chart network error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchChartData();
    const interval = setInterval(() => {
      fetchChartData(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [symbol, timeframe, strategyName]);

  // Draw Interactive Smart Canvas Chart
  useEffect(() => {
    if (mode !== 'BOT_VISION') return;
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const width = rect.width;
    const height = rect.height;
    const isLight = theme === 'light';

    // Padding
    const padTop = 32;
    const padBottom = 28;
    const padRight = 84;
    const padLeft = 14;

    const plotWidth = width - padLeft - padRight;
    const plotHeight = height - padTop - padBottom;

    // 1. Compute Min & Max Price across visible candles, EMAs & Key Levels
    let minPrice = Math.min(...candles.map((c) => c.low));
    let maxPrice = Math.max(...candles.map((c) => c.high));

    if (showEmas) {
      for (const val of ema20) {
        if (typeof val === 'number' && Number.isFinite(val)) {
          minPrice = Math.min(minPrice, val);
          maxPrice = Math.max(maxPrice, val);
        }
      }
      for (const val of ema50) {
        if (typeof val === 'number' && Number.isFinite(val)) {
          minPrice = Math.min(minPrice, val);
          maxPrice = Math.max(maxPrice, val);
        }
      }
    }

    if (showKeyLevels && keyLevels) {
      if (keyLevels.pdh > 0) maxPrice = Math.max(maxPrice, keyLevels.pdh);
      if (keyLevels.pdl > 0) minPrice = Math.min(minPrice, keyLevels.pdl);
    }

    if (showBotTrades && activeTrade) {
      if (activeTrade.takeProfit > 0) {
        minPrice = Math.min(minPrice, activeTrade.takeProfit);
        maxPrice = Math.max(maxPrice, activeTrade.takeProfit);
      }
      if (activeTrade.stopLoss > 0) {
        minPrice = Math.min(minPrice, activeTrade.stopLoss);
        maxPrice = Math.max(maxPrice, activeTrade.stopLoss);
      }
    }

    const priceRange = maxPrice - minPrice || Math.max(0.0001, maxPrice * 0.01);
    const headroom = priceRange * 0.07;
    const chartMin = minPrice - headroom;
    const chartMax = maxPrice + headroom;
    const totalRange = chartMax - chartMin || 1;

    const priceToY = (price: number) => {
      return padTop + plotHeight * (1 - (price - chartMin) / totalRange);
    };

    ctx.clearRect(0, 0, width, height);

    // 2. Grid Lines & Price Axis
    ctx.lineWidth = 1;
    ctx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.25)' : 'rgba(51, 65, 85, 0.28)';
    ctx.fillStyle = isLight ? '#475569' : '#64748b';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';

    const gridSteps = 6;
    for (let i = 0; i <= gridSteps; i++) {
      const p = chartMin + (totalRange / gridSteps) * i;
      const y = priceToY(p);

      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();

      ctx.fillText(formatChartPrice(symbol, p), width - padRight + 6, y + 3);
    }

    const n = candles.length;
    const candleSpacing = plotWidth / n;
    const candleWidth = Math.max(2, candleSpacing * 0.7);

    // 3. Draw Fair Value Gaps (FVG)
    if (showFvgs && fvgs.length > 0) {
      for (const fvg of fvgs) {
        const topY = priceToY(fvg.top);
        const bottomY = priceToY(fvg.bottom);
        const boxHeight = Math.max(2, Math.abs(bottomY - topY));
        const startX = padLeft + (fvg.startIndex / n) * plotWidth;

        ctx.fillStyle = fvg.type === 'BULLISH' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(244, 63, 94, 0.14)';
        ctx.fillRect(startX, Math.min(topY, bottomY), width - padRight - startX, boxHeight);

        ctx.strokeStyle = fvg.type === 'BULLISH' ? 'rgba(245, 158, 11, 0.4)' : 'rgba(244, 63, 94, 0.4)';
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(startX, Math.min(topY, bottomY), width - padRight - startX, boxHeight);
        ctx.setLineDash([]);

        ctx.fillStyle = fvg.type === 'BULLISH' ? (isLight ? '#b45309' : '#fbbf24') : (isLight ? '#be123c' : '#fb7185');
        ctx.font = '9px monospace';
        ctx.fillText(`FVG ${fvg.type}`, startX + 4, Math.min(topY, bottomY) + 11);
      }
    }

    // 4. Draw Order Blocks (OB)
    if (showOrderBlocks && orderBlocks.length > 0) {
      for (const ob of orderBlocks) {
        const topY = priceToY(ob.high);
        const bottomY = priceToY(ob.low);
        const boxHeight = Math.max(3, Math.abs(bottomY - topY));
        const startX = padLeft + (ob.candleIndex / n) * plotWidth;

        if (ob.type === 'BULLISH') {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
          ctx.fillRect(startX, Math.min(topY, bottomY), width - padRight - startX, boxHeight);
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(startX, Math.min(topY, bottomY), width - padRight - startX, boxHeight);

          ctx.fillStyle = isLight ? '#047857' : '#34d399';
          ctx.font = 'bold 9px monospace';
          ctx.fillText('+OB (Demand)', startX + 5, Math.min(topY, bottomY) + 11);
        } else {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
          ctx.fillRect(startX, Math.min(topY, bottomY), width - padRight - startX, boxHeight);
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(startX, Math.min(topY, bottomY), width - padRight - startX, boxHeight);

          ctx.fillStyle = isLight ? '#be123c' : '#f43f5e';
          ctx.font = 'bold 9px monospace';
          ctx.fillText('-OB (Supply)', startX + 5, Math.min(topY, bottomY) + 11);
        }
      }
    }

    // 5. Key Levels (PDH / PDL / PDC)
    if (showKeyLevels && keyLevels) {
      ctx.setLineDash([4, 4]);
      if (keyLevels.pdh > 0) {
        const pdhY = priceToY(keyLevels.pdh);
        ctx.strokeStyle = '#06b6d4';
        ctx.beginPath();
        ctx.moveTo(padLeft, pdhY);
        ctx.lineTo(width - padRight, pdhY);
        ctx.stroke();
        ctx.fillStyle = isLight ? '#0e7490' : '#06b6d4';
        ctx.font = 'bold 9px monospace';
        ctx.fillText(`PDH ${formatChartPrice(symbol, keyLevels.pdh)}`, width - padRight - 115, pdhY - 4);
      }
      if (keyLevels.pdl > 0) {
        const pdlY = priceToY(keyLevels.pdl);
        ctx.strokeStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(padLeft, pdlY);
        ctx.lineTo(width - padRight, pdlY);
        ctx.stroke();
        ctx.fillStyle = isLight ? '#b45309' : '#f59e0b';
        ctx.font = 'bold 9px monospace';
        ctx.fillText(`PDL ${formatChartPrice(symbol, keyLevels.pdl)}`, width - padRight - 115, pdlY - 4);
      }
      if (keyLevels.pdc > 0) {
        const pdcY = priceToY(keyLevels.pdc);
        ctx.strokeStyle = '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(padLeft, pdcY);
        ctx.lineTo(width - padRight, pdcY);
        ctx.stroke();
        ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
        ctx.font = '9px monospace';
        ctx.fillText(`PDC ${formatChartPrice(symbol, keyLevels.pdc)}`, width - padRight - 115, pdcY - 4);
      }
      ctx.setLineDash([]);
    }

    // 6. Draw EMA 20 (Cyan) & EMA 50 (Violet)
    if (showEmas) {
      const drawEmaLine = (series: (number | null)[], color: string) => {
        if (!series || series.length === 0) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let started = false;
        series.forEach((val, idx) => {
          if (typeof val !== 'number' || !Number.isFinite(val)) return;
          const x = padLeft + idx * candleSpacing + candleSpacing / 2;
          const y = priceToY(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        });
        if (started) ctx.stroke();
      };
      drawEmaLine(ema20, '#38bdf8');
      drawEmaLine(ema50, '#a855f7');
    }

    // 7. Candlesticks
    candles.forEach((c, idx) => {
      const isBullish = c.close >= c.open;
      const x = padLeft + idx * candleSpacing + candleSpacing / 2;
      const openY = priceToY(c.open);
      const closeY = priceToY(c.close);
      const highY = priceToY(c.high);
      const lowY = priceToY(c.low);

      const color = isBullish ? '#10b981' : '#f43f5e';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;

      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, highY);
      ctx.lineTo(x, lowY);
      ctx.stroke();

      const bodyTop = Math.min(openY, closeY);
      const bodyHeight = Math.max(2, Math.abs(closeY - openY));
      ctx.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyHeight);
    });

    // 8. Liquidity Sweep Markers (SSL / BSL)
    if (showSweeps && sweeps.length > 0) {
      for (const sw of sweeps) {
        if (sw.candleIndex < 0 || sw.candleIndex >= n) continue;
        const x = padLeft + sw.candleIndex * candleSpacing + candleSpacing / 2;
        const y = priceToY(sw.extremePrice);
        const isSsl = sw.type === 'SSL';

        ctx.fillStyle = isSsl ? '#10b981' : '#f43f5e';
        ctx.beginPath();
        ctx.arc(x, y + (isSsl ? 6 : -6), 3.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = 'bold 8px monospace';
        ctx.fillText(isSsl ? 'SSL' : 'BSL', x - 8, y + (isSsl ? 17 : -10));
      }
    }

    // 9. Active Trade Overlay (Entry, SL, TP)
    if (showBotTrades && activeTrade) {
      const entryY = priceToY(activeTrade.entryPrice);
      const slY = priceToY(activeTrade.stopLoss);
      const tpY = priceToY(activeTrade.takeProfit);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padLeft, entryY);
      ctx.lineTo(width - padRight, entryY);
      ctx.stroke();

      ctx.fillStyle = '#0284c7';
      ctx.fillRect(width - padRight - 160, entryY - 9, 150, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(`▶ ${activeTrade.side} @ ${formatChartPrice(symbol, activeTrade.entryPrice)}`, width - padRight - 155, entryY + 4);

      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padLeft, slY);
      ctx.lineTo(width - padRight, slY);
      ctx.stroke();

      ctx.fillStyle = '#e11d48';
      ctx.fillRect(width - padRight - 130, slY - 8, 120, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`SL: ${formatChartPrice(symbol, activeTrade.stopLoss)}`, width - padRight - 125, slY + 4);

      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padLeft, tpY);
      ctx.lineTo(width - padRight, tpY);
      ctx.stroke();

      ctx.fillStyle = '#059669';
      ctx.fillRect(width - padRight - 165, tpY - 8, 155, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`TP: ${formatChartPrice(symbol, activeTrade.takeProfit)} (${targetRR})`, width - padRight - 160, tpY + 4);
      ctx.setLineDash([]);
    }

    // 10. Live Real-Time Price Line
    if (currentPrice > 0) {
      const liveY = priceToY(currentPrice);
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(padLeft, liveY);
      ctx.lineTo(width - padRight, liveY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#06b6d4';
      ctx.beginPath();
      ctx.arc(width - padRight - 4, liveY, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0891b2';
      ctx.fillRect(width - padRight, liveY - 10, padRight - 2, 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(formatChartPrice(symbol, currentPrice), width - padRight + 5, liveY + 4);
    }

    // 11. Crosshair
    if (hoverPos && hoveredCandle) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(hoverPos.x, padTop);
      ctx.lineTo(hoverPos.x, height - padBottom);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(padLeft, hoverPos.y);
      ctx.lineTo(width - padRight, hoverPos.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [
    candles,
    currentPrice,
    orderBlocks,
    fvgs,
    sweeps,
    ema20,
    ema50,
    keyLevels,
    activeTrade,
    showOrderBlocks,
    showFvgs,
    showSweeps,
    showEmas,
    showKeyLevels,
    showBotTrades,
    hoverPos,
    hoveredCandle,
    mode,
    symbol,
    targetRR,
    theme,
    canvasSizeKey,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const padLeft = 14;
    const padRight = 84;
    const plotWidth = rect.width - padLeft - padRight;

    if (x >= padLeft && x <= rect.width - padRight) {
      const relX = x - padLeft;
      const index = Math.floor((relX / plotWidth) * candles.length);
      const clamped = Math.max(0, Math.min(candles.length - 1, index));
      setHoveredCandle(candles[clamped]);
      setHoverPos({ x, y });
    } else {
      setHoveredCandle(null);
      setHoverPos(null);
    }
  };

  const getTradingViewSymbol = () => {
    const upper = symbol.toUpperCase();
    if (upper === 'NIFTY') return 'NSE:NIFTY';
    if (upper === 'BANKNIFTY') return 'NSE:BANKNIFTY';
    if (upper === 'EURUSD') return 'FX:EURUSD';
    if (upper === 'GBPUSD') return 'FX:GBPUSD';
    if (upper === 'XAUUSD') return 'OANDA:XAUUSD';
    const base = upper.replace('USDT', '').replace('USD', '');
    return `BINANCE:${base}USDT`;
  };

  const getTradingViewInterval = () => {
    const map: Record<ChartTimeframe, string> = {
      '1m': '1',
      '3m': '3',
      '5m': '5',
      '10m': '10',
      '15m': '15',
      '1h': '60',
    };
    return map[timeframe] || '5';
  };

  return (
    <div className={`rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden flex flex-col ${className}`}>
      {/* Header Bar */}
      <div className="px-4 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <h2 className="text-sm font-black text-white tracking-tight flex items-center gap-1.5">
              <BarChart2 className="w-4 h-4 text-cyan-400" />
              Live Bot Vision
            </h2>
          </div>

          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-cyan-300">
            {strategyName} • {targetRR}
          </span>

          {strategyName.includes('Strategy C') && (
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                killzoneActive
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              {killzoneActive ? 'NY Killzone ACTIVE' : 'NY Killzone IDLE'}
            </span>
          )}

          {activeTrade && (
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
              🎯 {activeTrade.side} ACTIVE ({activeTrade.unrealizedPnlPct >= 0 ? '+' : ''}
              {activeTrade.unrealizedPnlPct}%)
            </span>
          )}
        </div>

        {/* Mode Switch */}
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-900 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setMode('BOT_VISION')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                mode === 'BOT_VISION'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Bot Vision
            </button>
            <button
              type="button"
              onClick={() => setMode('TRADINGVIEW')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                mode === 'TRADINGVIEW'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              TradingView Pro
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchChartData(true)}
            disabled={refreshing}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
            title="Refresh live candles"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-cyan-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        {/* Instruments */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {visibleInstruments.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSymbol(c.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-all ${
                symbol === c.id
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/60'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Timeframes */}
        <div className="flex items-center gap-1 bg-slate-950 px-1.5 py-1 rounded-lg border border-slate-800">
          {allowedTimeframes.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold transition-all ${
                timeframe === tf
                  ? 'bg-slate-800 text-white shadow'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        {/* Overlay Toggles */}
        {mode === 'BOT_VISION' && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowOrderBlocks(!showOrderBlocks)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all ${
                showOrderBlocks
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-950 text-slate-500 border-slate-800'
              }`}
            >
              <Layers className="w-3 h-3" />
              OB
            </button>
            <button
              type="button"
              onClick={() => setShowFvgs(!showFvgs)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all ${
                showFvgs
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-slate-950 text-slate-500 border-slate-800'
              }`}
            >
              <Zap className="w-3 h-3" />
              FVG
            </button>
            <button
              type="button"
              onClick={() => setShowEmas(!showEmas)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all ${
                showEmas
                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                  : 'bg-slate-950 text-slate-500 border-slate-800'
              }`}
            >
              <TrendingUp className="w-3 h-3" />
              EMA 20/50
            </button>
            <button
              type="button"
              onClick={() => setShowSweeps(!showSweeps)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all ${
                showSweeps
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                  : 'bg-slate-950 text-slate-500 border-slate-800'
              }`}
            >
              <Activity className="w-3 h-3" />
              Sweeps
            </button>
            <button
              type="button"
              onClick={() => setShowKeyLevels(!showKeyLevels)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                showKeyLevels
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-950 text-slate-500 border-slate-800'
              }`}
            >
              PDH/PDL
            </button>
            <button
              type="button"
              onClick={() => setShowBotTrades(!showBotTrades)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all ${
                showBotTrades
                  ? 'bg-purple-500/15 text-purple-300 border-purple-500/40'
                  : 'bg-slate-950 text-slate-500 border-slate-800'
              }`}
            >
              <Target className="w-3 h-3" />
              Trades
            </button>
          </div>
        )}
      </div>

      {/* Main Chart Surface */}
      <div
        ref={containerRef}
        className={`relative w-full h-[460px] ${theme === 'light' ? 'bg-white' : 'bg-slate-950'}`}
      >
        {mode === 'BOT_VISION' ? (
          <>
            {loading && candles.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-400">
                <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
                <span className="text-xs font-mono">Streaming Real-Time Market Candles...</span>
              </div>
            ) : chartError && candles.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-rose-400 px-6 text-center">
                <span className="text-xs font-bold">Chart Feed Unavailable</span>
                <span className="text-[11px] font-mono text-slate-400">{chartError}</span>
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => {
                  setHoveredCandle(null);
                  setHoverPos(null);
                }}
                className="w-full h-full cursor-crosshair block"
              />
            )}

            {/* Hover OHLC HUD */}
            {hoveredCandle && (
              <div className="absolute top-2 left-3 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/80 text-[10px] font-mono text-slate-200 flex items-center gap-3 pointer-events-none shadow-lg">
                <span className="text-slate-400">
                  {new Date(hoveredCandle.timestamp || hoveredCandle.time || Date.now()).toLocaleTimeString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  IST
                </span>
                <span>O: {formatChartPrice(symbol, hoveredCandle.open)}</span>
                <span className="text-emerald-400">H: {formatChartPrice(symbol, hoveredCandle.high)}</span>
                <span className="text-rose-400">L: {formatChartPrice(symbol, hoveredCandle.low)}</span>
                <span className="font-bold text-white">C: {formatChartPrice(symbol, hoveredCandle.close)}</span>
              </div>
            )}
          </>
        ) : (
          <iframe
            key={`${symbol}-${timeframe}-${theme}`}
            src={`https://s.tradingview.com/widgetembed/?frameElementId=tradingview_widget&symbol=${encodeURIComponent(
              getTradingViewSymbol()
            )}&interval=${getTradingViewInterval()}&hidesidetoolbar=0&symboledit=1&saveimage=1&toolbarbg=${
              theme === 'light' ? 'ffffff' : '0f172a'
            }&theme=${theme}&style=1&timezone=Asia%2FKolkata&withdateranges=1&studies=[]&show_popup_button=1`}
            className="w-full h-full border-0"
            title="TradingView Real-Time Chart"
            allowFullScreen
          />
        )}
      </div>

      {/* Footer AI Telemetry */}
      <div className="px-4 py-2.5 bg-slate-950/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-slate-300">
          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-400 font-bold text-[10px] border border-cyan-500/30">
            AI Telemetry
          </span>
          <span className="font-mono text-xs">
            {aiContext || 'Scanning candles for institutional confluences and trailing triggers...'}
          </span>
        </div>
        <span className="text-[10px] font-mono text-slate-500">
          Feed: {dataSource} • {symbol} ({timeframe})
        </span>
      </div>
    </div>
  );
}
