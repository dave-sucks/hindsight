'use client';

import { useEffect, useState, useMemo, useId, useRef } from 'react';
import {
  ComposedChart,
  Area,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
  ReferenceDot,
  ResponsiveContainer,
} from 'recharts';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PriceChange } from '@/components/ui/price-change';
import {
  formatDateLabel,
  formatDateTimeLabel,
  rangeChange,
  splitOffset,
  formatTimeLabel,
} from '@/components/stocks/chart-format';
import {
  AXIS_TICK,
  ChartFrame,
  FloatingLabels,
  LINE_GREEN,
  LINE_RED,
  OFF_HOURS_PATTERN,
  OffHoursPattern,
  PLOT_TOP,
  REF_LINE,
  TICK,
  TimeCursor,
  TipBox,
  X_AXIS_HEIGHT,
  floatingLabels,
  intradaySessionGeometry,
  paddedDomain,
} from '@/components/stocks/chart-parts';
import type { StockCandle } from '@/lib/actions/finnhub.actions';
import { placeMarks, type ChartPoint } from '@/lib/stocks/chart-marks';

// ─── Types ──────────────────────────────────────────────────────────────────

type PriceReferenceLine = {
  price: number;
  color: string;
  label: string;
  dashed?: boolean;
};

// Vertical marker on the time axis — "started watching" / "entered" / "sold".
// `date` is snapped to the nearest visible candle; markers before the visible
// window are dropped. Not shown on the 1D intraday view (a single session never
// contains the watch/entry date).
type TimeMarker = {
  date: string;
  color: string;
  label: string;
};

// A trade on the line, at its price and time (lib/stocks/chart-marks.ts):
// filled where it traded, outlined where it was only proposed; its words
// show in the hover line on its candle. One color, the foreground: the line
// already tells the story in green and orange (the owner, Dec 7).
type PointMark = {
  at: string;
  price: number | null;
  filled: boolean;
  label: string;
};

const MARK = 'var(--foreground)';

type Props = {
  candles: StockCandle[];
  referenceLines?: PriceReferenceLine[];
  verticalMarkers?: TimeMarker[];
  pointMarks?: PointMark[];
  /** Hide the range pills (used by the compact card chart, fixed window). */
  showControls?: boolean;
  /** Initial range. Defaults to 3M. */
  defaultRange?: Range;
  /** Chart body height in px. Defaults to 300. */
  height?: number;
  /** Drop the outer border (when embedded inside another card). */
  frameless?: boolean;
  /**
   * Expose the "1D" intraday pill. When true, `intradayCandles` supplies the
   * bars for that tab (fetched lazily by the parent — undefined until loaded).
   * Off by default so cards and the stock page keep their daily-only pills.
   */
  showIntraday?: boolean;
  /** 1-min bars for the current session — rendered when the 1D tab is active. */
  intradayCandles?: StockCandle[];
  /** True while the parent is (re)fetching the intraday series. */
  intradayLoading?: boolean;
  /**
   * The prior session's close — the 1D line is colored green above it and
   * red below it, so the chart agrees with the header's day change. Without
   * it the 1D line falls back to its first visible point, like every other
   * range.
   */
  priorClose?: number | null;
  /**
   * Hourly bars over the last ~month — when present, the 1W and 1M tabs render
   * these (dense, Perplexity-like) instead of slicing ~3–22 daily closes. Each
   * bar's `date` is a full ISO timestamp; the categorical axis collapses the
   * overnight/weekend gaps. Undefined until the parent lazily fetches it, so
   * 1W/1M fall back to the daily slice in the meantime.
   */
  hourlyCandles?: StockCandle[];
  /**
   * 15-minute bars over the last week, for 1W — five times the hourly
   * series' detail, the way Perplexity's 5D reads. Undefined until the parent
   * fetches it; 1W shows the hourly slice (or the daily one) meanwhile.
   */
  weekCandles?: StockCandle[];
  /** Fired on every pill click so the parent can start/stop intraday polling. */
  onRangeChange?: (range: Range) => void;
  /**
   * The selected range's move — the last price against yesterday's close on
   * 1D and the first visible point on every other range — whenever it
   * changes. A parent that shows the move in its own price row passes this
   * and `showChange={false}`, so the number lives in one place.
   */
  onChange?: (change: RangeMove | null) => void;
  /** Draw the move top-right, opposite the pills. Defaults to on. */
  showChange?: boolean;
  /**
   * Position lifespan for the "Trade" pill: start = watch/thesis date, end =
   * sold date (null while still held → windows to the latest candle). When set,
   * the "Trade" range becomes available (full variant only).
   */
  tradeSpan?: { start: string; end: string | null };
  children?: React.ReactNode;
};

// ─── Range config ───────────────────────────────────────────────────────────

const DAILY_RANGES = ['1W', '1M', '3M', '1Y'] as const;
type DailyRange = (typeof DAILY_RANGES)[number];
// "Trade" windows the daily candles to a position's own lifespan (watch → sold,
// or watch → now while held) rather than a fixed trailing day-count.
export type Range = '1D' | 'Trade' | DailyRange;

/** A range's move: what the chart shows, for a parent that prints it. */
export type RangeMove = { range: Range; dollars: number; pct: number };

const RANGE_DAYS: Record<DailyRange, number> = {
  '1W': 5,
  '1M': 22,
  '3M': 66,
  '1Y': 252,
};

// The tooltip's volume: "1.3M", "24K".
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** The tooltip: one line, the price and the volume, nothing else. */
function OneLineTip({
  active,
  payload,
  marks,
}: {
  active?: boolean;
  payload?: Array<{ payload?: { close?: number; volume?: number; date?: string; x?: number } }>;
  /** The trades on each candle, by its axis value. */
  marks?: Map<string | number, string[]>;
}) {
  const d = payload?.[0]?.payload;
  if (!active || !d || d.close == null) return null;
  const trades = marks?.get(d.x ?? d.date ?? '') ?? [];
  return (
    <TipBox>
      {trades.map((t) => (
        <div key={t}>{t}</div>
      ))}
      <span className="text-muted-foreground">Price </span>
      {`$${d.close.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
      {d.volume != null && d.volume > 0 ? (
        <>
          <span className="text-muted-foreground"> · Volume </span>
          {compact.format(d.volume)}
        </>
      ) : null}
    </TipBox>
  );
}
// ─── Helpers ────────────────────────────────────────────────────────────────

// Label formatters live in ./chart-format (pure module, unit-tested there).
// They are total over `unknown` — recharts can hand a formatter the numeric
// index instead of the category value in transient tooltip frames, which
// took down the whole trade page on 2026-08-19 ("e.includes is not a
// function", first 1W click). Never re-inline them with string-only inputs.

// Shift a YYYY-MM-DD by N calendar days (used to pad the Trade window).
function shiftDay(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ─── Component ──────────────────────────────────────────────────────────────

export function StockPriceChart({
  candles,
  referenceLines,
  verticalMarkers,
  pointMarks,
  showControls = true,
  defaultRange = '3M',
  height = 300,
  frameless = false,
  showIntraday = false,
  intradayCandles,
  intradayLoading = false,
  priorClose,
  hourlyCandles,
  weekCandles,
  onRangeChange,
  onChange,
  showChange = true,
  tradeSpan,
  children,
}: Props) {
  const [range, setRange] = useState<Range>(defaultRange);
  // SVG gradient ids are document-wide: two charts on one page that both
  // called theirs "fillSplit" shared the FIRST one's split point, so the
  // sheet's 1M chart was colored by a row card's start price (2026-09-30).
  const uid = useId().replace(/:/g, '');
  const lineGradient = `line-${uid}`;
  const fillGradient = `fill-${uid}`;
  const isIntraday = range === '1D';
  // 1W / 1M render the hourly series when the parent has fetched it; until then
  // they fall back to the daily slice (so there's no empty beat on selection).
  const isWeek = range === '1W' && !!weekCandles && weekCandles.length >= 2;
  const isHourly =
    !isWeek && (range === '1W' || range === '1M') && !!hourlyCandles && hourlyCandles.length >= 2;

  const ranges = useMemo<Range[]>(
    () => [
      ...(showIntraday ? (['1D'] as Range[]) : []),
      ...DAILY_RANGES,
      ...(tradeSpan ? (['Trade'] as Range[]) : []),
    ],
    [showIntraday, tradeSpan],
  );

  const data = useMemo(() => {
    if (isIntraday) {
      // Attach an epoch-ms `x` so the 1D chart uses a real time axis.
      return (intradayCandles ?? []).map((c) => ({
        ...c,
        x: new Date(c.date).getTime(),
      }));
    }
    if (isWeek && weekCandles) return weekCandles;
    if (isHourly && hourlyCandles) {
      // 1M = the full ~month of hourly bars; 1W = its last 7 calendar days.
      // Bars keep their ISO-timestamp `date` and flow through the categorical
      // axis, which collapses the overnight/weekend gaps (matching Perplexity).
      if (range === '1M') return hourlyCandles;
      const lastTs = new Date(hourlyCandles[hourlyCandles.length - 1].date).getTime();
      const cutoff = lastTs - 7 * 24 * 60 * 60 * 1000;
      return hourlyCandles.filter((c) => new Date(c.date).getTime() >= cutoff);
    }
    if (range === 'Trade') {
      // The position's own lifespan: watch → sold (or the latest candle while
      // held), padded a week each side. Candle `date` + span bounds are both
      // YYYY-MM-DD, so string comparison is correct.
      if (!tradeSpan) return candles;
      const start = shiftDay(tradeSpan.start, -7);
      const end = tradeSpan.end ? shiftDay(tradeSpan.end, 7) : '9999-12-31';
      return candles.filter((c) => c.date >= start && c.date <= end);
    }
    return candles.slice(-RANGE_DAYS[range as DailyRange]);
  }, [candles, intradayCandles, hourlyCandles, weekCandles, range, isIntraday, isHourly, isWeek, tradeSpan]);

  // 1D full-day geometry (domain + ticks + regular-session bounds). Null else.
  const intradayGeo = useMemo(() => {
    if (!isIntraday || data.length < 1) return null;
    return intradaySessionGeometry(data[0].date);
  }, [isIntraday, data]);

  // Buffered price (y) domain — same treatment on every range. On 1D the
  // prior close is part of it, so its line is always in view.
  const yDomain = useMemo<[number, number] | undefined>(() => {
    if (data.length < 1) return undefined;
    const closes = data.map((d) => d.close);
    if (isIntraday && priorClose != null && priorClose > 0) closes.push(priorClose);
    return paddedDomain(closes);
  }, [data, isIntraday, priorClose]);

  // Volume bars sit along the bottom eighth: their own hidden axis runs to
  // eight times the cap. The cap is the 95th-percentile bar, and taller bars are
  // drawn at it, so one opening or closing print (on NVDA 2026-11-05 a
  // hundred times the median minute) can't flatten the rest of the day to
  // half a pixel. The tooltip still says the true volume. Each bar takes the
  // color of its minute or day.
  const volumeCap = useMemo(() => {
    const sorted = data.map((d) => d.volume ?? 0).filter((v) => v > 0).sort((a, b) => a - b);
    return sorted.length ? Math.max(1, sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]) : 1;
  }, [data]);
  const volumeTop = volumeCap * 8;

  // Snap each marker to the nearest visible candle, then stagger labels that
  // land on (or near) the same candle so they don't overprint — Watching and
  // Entry often share a date or sit a day apart.
  // The trades on the candles they fall in; their words by candle, for the hover line.
  const placedMarks = useMemo(() => placeMarks(pointMarks ?? [], data as ChartPoint[]), [pointMarks, data]);
  // The trades show once the line has drawn under them, not floating ahead of it: hidden
  // from the moment the range's data changes until the line's animation ends on it. Only an
  // end that follows a start counts: Recharts also "ends" the old animation as it unmounts
  // it on a new range, with the new range's data already in.
  const [drawnFor, setDrawnFor] = useState<unknown>(null);
  const lineDrawing = useRef(false);
  const markWords = useMemo(() => {
    const words = new Map<string | number, string[]>();
    for (const m of placedMarks) words.set(m.key, [...(words.get(m.key) ?? []), m.label]);
    return words;
  }, [placedMarks]);

  const snappedMarkers = useMemo(() => {
    if (isIntraday || !verticalMarkers?.length || data.length < 2) return [];
    const dates = data.map((d) => d.date);
    const firstDate = dates[0];
    const snapped = verticalMarkers
      .map((m) => {
        if (m.date < firstDate) return null; // off the left edge
        const hit = dates.find((d) => d >= m.date) ?? dates[dates.length - 1];
        return { ...m, snapped: hit, idx: dates.indexOf(hit) };
      })
      .filter((m): m is TimeMarker & { snapped: string; idx: number } => m !== null)
      .sort((a, b) => a.idx - b.idx);

    // Two labels collide when their candles are within ~12% of the window.
    const near = Math.max(2, Math.floor(data.length * 0.12));
    let lastIdx = -Infinity;
    let lastStagger = -1;
    return snapped.map((m) => {
      const stagger = m.idx - lastIdx <= near ? lastStagger + 1 : 0;
      lastIdx = m.idx;
      lastStagger = stagger;
      return { ...m, stagger };
    });
  }, [verticalMarkers, data, isIntraday]);

  const hasBody = data.length >= 2;
  // What the range shows, in dollars and percent: the last price against the
  // baseline the line is colored from, so the readout and the colors agree.
  const change = hasBody ? rangeChange(data.map((d) => d.close), isIntraday ? priorClose : null) : null;
  const changeDollars = change?.dollars ?? null;
  const changePct = change?.pct ?? null;
  useEffect(() => {
    onChange?.(changeDollars != null && changePct != null ? { range, dollars: changeDollars, pct: changePct } : null);
    // The callback identity is the parent's business; report on the numbers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, changeDollars, changePct]);

  // Legacy empty state — only when the 1D pill isn't in play (cards / stock
  // page). When intraday is enabled we always render the frame + pills so the
  // user can switch out of an empty/loading 1D tab.
  if (!hasBody && !showIntraday) {
    return (
      <div
        className={frameless ? 'relative rounded-lg overflow-hidden h-[300px] flex items-center justify-center' : 'relative rounded-lg overflow-hidden h-[300px] flex items-center justify-center border'}
      >
        <p className="text-xs text-muted-foreground">No price data available</p>
      </div>
    );
  }

  // Color split: the line is green above / red below its baseline, switching
  // mid-line. On 1D the baseline is the prior session's close (what the
  // header's day change is measured from); on every other range it is the
  // graph's starting price, the first visible point. baselineOffset is where
  // the baseline sits in the vertical (0 = top/high, 1 = bottom/low); a
  // baseline outside the visible range pins to an edge, so a gap day reads
  // all green or all red, as it should.
  const baseline = !hasBody ? 0 : isIntraday && priorClose != null && priorClose > 0 ? priorClose : data[0].close;
  const lastClose = hasBody ? data[data.length - 1].close : 0;
  const [yLo, yHi] = yDomain ?? [baseline - 1, baseline + 1];
  const baselineOffset = splitOffset(yLo, yHi, baseline);
  const endColor = lastClose >= baseline ? LINE_GREEN : LINE_RED;

  // Left edge x-value for the reference-line dots (numeric epoch for 1D, the
  // first candle date for daily/Trade). Undefined when there's no data yet —
  // e.g. the 1D tab before intraday bars load — so we never deref data[0].
  const leftX = !hasBody
    ? undefined
    : isIntraday
      ? intradayGeo?.domain[0]
      : data[0].date;

  // Floating price labels (overlaid, so the plot still full-bleeds). Positioned
  // from the buffered domain over the plot band (top margin 40, x-axis ~28).
  // Uniform decimal precision across the axis (so it's 129/107/85, not
  // 129/107/85.01), keyed to the top value's magnitude.
  const priceDigits = yHi >= 100 ? 0 : yHi >= 1 ? 2 : 4;
  const priceLabels = yDomain
    ? floatingLabels(yDomain, height, (v) => v.toLocaleString(undefined, { minimumFractionDigits: priceDigits, maximumFractionDigits: priceDigits }))
    : [];

  const handleRange = (r: Range) => {
    setRange(r);
    onRangeChange?.(r);
  };

  return (
    <ChartFrame
      frameless={frameless}
      before={children}
      controls={
        showControls ? (
          <Tabs value={range} onValueChange={(v) => handleRange(v as Range)}>
            <TabsList size="sm">
              {ranges.map((r) => (
                <TabsTrigger key={r} value={r}>{r}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        ) : null
      }
      aside={
        // The range's change, opposite the pills: the last price against
        // yesterday's close on 1D and the first visible point on every other
        // range, so switching Day / Week / Month says how the stock did over
        // that stretch, not only today.
        showControls && showChange && change ? (
          <div className="pointer-events-none rounded-md bg-background/80 px-2 py-1 backdrop-blur-sm">
            <PriceChange dollarChange={change.dollars} percentChange={change.pct} size="sm" />
          </div>
        ) : null
      }
    >
      {hasBody ? <FloatingLabels labels={priceLabels} /> : null}

      {hasBody ? (
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: PLOT_TOP, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <OffHoursPattern />
            {/* Line color split at the baseline. Drawn in the plot's own
                pixels (top margin to the x-axis), not the shape's bounding
                box: a gradient measured over the shape moved its split with
                every range, since the line never spans the whole scale. */}
            <linearGradient id={lineGradient} gradientUnits="userSpaceOnUse" x1={0} y1={PLOT_TOP} x2={0} y2={height - X_AXIS_HEIGHT}>
              <stop offset={0} stopColor={LINE_GREEN} />
              <stop offset={baselineOffset} stopColor={LINE_GREEN} />
              <stop offset={baselineOffset} stopColor={LINE_RED} />
              <stop offset={1} stopColor={LINE_RED} />
            </linearGradient>
            {/* Area fill split — filled between the line and the baseline,
                green above / red below, fading toward the baseline. */}
            <linearGradient id={fillGradient} gradientUnits="userSpaceOnUse" x1={0} y1={PLOT_TOP} x2={0} y2={height - X_AXIS_HEIGHT}>
              <stop offset={0} stopColor={LINE_GREEN} stopOpacity={0.18} />
              <stop offset={baselineOffset} stopColor={LINE_GREEN} stopOpacity={0.02} />
              <stop offset={baselineOffset} stopColor={LINE_RED} stopOpacity={0.02} />
              <stop offset={1} stopColor={LINE_RED} stopOpacity={0.18} />
            </linearGradient>
          </defs>

          {isIntraday ? (
            <XAxis
              dataKey="x"
              type="number"
              domain={intradayGeo?.domain ?? ['dataMin', 'dataMax']}
              ticks={intradayGeo?.ticks}
              tick={TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => formatTimeLabel(v)}
              padding={{ left: 0, right: 0 }}
            />
          ) : (
            <XAxis
              dataKey="date"
              tick={TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => formatDateLabel(v).toUpperCase()}
              interval={Math.max(1, Math.floor(data.length / 6))}
              // Trade mode ends at the Sold marker (or "now"); pad the right so
              // that edge marker's label isn't clipped against the frame.
              padding={{ left: 0, right: range === 'Trade' ? 44 : 0 }}
            />
          )}

          {/* Hidden price axis — provides the buffered domain (line clears the
              top/bottom edges) without reserving a left gutter, so the line
              full-bleeds to the container edges on every range. Consistent
              across frames; exact prices are available on hover. */}
          <YAxis hide domain={yDomain ?? ['dataMin', 'dataMax']} />
          <YAxis yAxisId="volume" hide orientation="right" domain={[0, volumeTop]} />

          {/* One line (price, volume) beside the cursor; the time is a badge on the axis under the cursor line. */}
          <Tooltip
            isAnimationActive={false}
            content={<OneLineTip marks={markWords} />}
            wrapperStyle={{ outline: 'none' }}
            cursor={
              <TimeCursor
                labelOf={(d) =>
                  isIntraday
                    ? formatTimeLabel(d.x as number)
                    : isHourly
                      ? formatDateTimeLabel(d.date as string)
                      : formatDateLabel(d.date as string)
                }
              />
            }
          />

          {/* Off-hours bands (1D only): pre-market + after-hours, filled with a
              faint DOT TEXTURE (not a gray slab) so they read as "no session
              here" without glaring. Must be DIRECT children (not a fragment)
              AND after the axes, or recharts can't resolve their coordinates. */}
          {isIntraday && intradayGeo && yDomain ? (
            <ReferenceArea
              x1={intradayGeo.domain[0]}
              x2={intradayGeo.rthStart}
              y1={yDomain[0]}
              y2={yDomain[1]}
              fill={`url(#${OFF_HOURS_PATTERN})`}
              stroke="none"
              ifOverflow="visible"
            />
          ) : null}
          {isIntraday && intradayGeo && yDomain ? (
            <ReferenceArea
              x1={intradayGeo.rthEnd}
              x2={intradayGeo.domain[1]}
              y1={yDomain[0]}
              y2={yDomain[1]}
              fill={`url(#${OFF_HOURS_PATTERN})`}
              stroke="none"
              ifOverflow="visible"
            />
          ) : null}

          {/* Yesterday's close (1D only): a dot pinned to the right edge at
              the price the day is measured from, with "Prev $X" beside it.
              Not a line: the target and floor already draw dashed lines
              across this chart, and a third would read as another level. */}
          {isIntraday && intradayGeo && priorClose != null && priorClose > 0 ? (
            <ReferenceDot
              x={intradayGeo.domain[1]}
              y={priorClose}
              r={0}
              ifOverflow="visible"
              shape={(props: { cx?: number; cy?: number }) => {
                // The window's last minute is the plot's right edge; pull in so
                // the whole dot shows.
                const cx = (props.cx ?? 0) - 4;
                const cy = props.cy ?? 0;
                const text = `Prev $${priorClose.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                return (
                  <g>
                    <circle cx={cx} cy={cy} r={3} fill={REF_LINE} fillOpacity={0.9} stroke="none" />
                    <text x={cx - 7} y={cy + 3.5} fill={AXIS_TICK} fontSize={9} textAnchor="end" fontFamily="var(--font-mono)">
                      {text}
                    </text>
                  </g>
                );
              }}
            />
          ) : null}

          {/* Volume — one bar per point along the bottom at half strength, green
              when the close rose from the point before, red when it fell. */}
          <Bar yAxisId="volume" dataKey={(d: { volume?: number }) => Math.min(d.volume ?? 0, volumeCap)} name="volume" isAnimationActive={false} fillOpacity={0.5} maxBarSize={4}>
            {data.map((d, i) => (
              <Cell key={`v-${d.date}`} fill={i > 0 && d.close < data[i - 1].close ? LINE_RED : LINE_GREEN} />
            ))}
          </Bar>

          {/* Vertical markers — Watching / Entry / Sold. Labels stagger down
              when two land on (or near) the same candle so they don't overprint. */}
          {snappedMarkers.map((m) => (
            <ReferenceLine
              key={`${m.label}-${m.snapped}`}
              x={m.snapped}
              stroke={m.color}
              strokeDasharray="2 3"
              strokeWidth={1}
              label={(props: { viewBox?: { x?: number; y?: number } }) => {
                const vx = props.viewBox?.x ?? 0;
                const vy = props.viewBox?.y ?? 0;
                return (
                  <text
                    x={vx + 4}
                    y={vy + 10 + m.stagger * 12}
                    fill={m.color}
                    fontSize={9}
                    textAnchor="start"
                  >
                    {m.label}
                  </text>
                );
              }}
            />
          ))}

          {/* Entry / target / stop — quiet faint lines; a small colored dot at
              the left edge (green target / red stop / neutral entry) carries the
              meaning without the loud full-width labels. */}
          {referenceLines?.map((line) => (
            <ReferenceLine
              key={line.label}
              y={line.price}
              stroke={REF_LINE}
              strokeOpacity={0.4}
              strokeDasharray="2 4"
              strokeWidth={1}
              ifOverflow="hidden"
            />
          ))}
          {referenceLines?.map((line) => (
            <ReferenceDot
              key={`${line.label}-dot`}
              x={leftX}
              y={line.price}
              r={2.5}
              fill={line.color}
              stroke="none"
              ifOverflow="hidden"
            />
          ))}

          <Area
            // Linear on every range — straight segments between real closes,
            // matching Perplexity/finance-chart convention. (Monotone splined
            // daily closes into smooth "rolling hills" that read nothing like
            // the actual day-to-day movement.) Filled to the starting-price
            // baseline and colored green above / red below it.
            type="linear"
            dataKey="close"
            stroke={`url(#${lineGradient})`}
            strokeWidth={1.5}
            fill={`url(#${fillGradient})`}
            baseValue={baseline}
            dot={false}
            activeDot={{ r: 3, fill: endColor }}
            isAnimationActive={!isIntraday}
            onAnimationStart={() => {
              lineDrawing.current = true;
              setDrawnFor(null);
            }}
            onAnimationEnd={() => {
              if (!lineDrawing.current) return;
              lineDrawing.current = false;
              setDrawnFor(data);
            }}
          />

          {/* The trades, over the line: filled where one traded, outlined where it was only proposed. Both
              3.5px to the edge, a touch under the hover dot's 4 (r 3 and a 2px ring), the outline 1px. */}
          {isIntraday || drawnFor === data
            ? placedMarks.map((m, i) => (
                <ReferenceDot
                  key={`mark-${i}`}
                  x={m.key}
                  y={m.y}
                  r={m.filled ? 3.5 : 3}
                  fill={m.filled ? MARK : 'var(--card)'}
                  stroke={MARK}
                  strokeWidth={m.filled ? 0 : 1}
                  ifOverflow="hidden"
                />
              ))
            : null}
        </ComposedChart>
      </ResponsiveContainer>
      ) : (
        <div className="flex items-center justify-center" style={{ height }}>
          <p className="text-xs text-muted-foreground">
            {isIntraday
              ? intradayLoading
                ? 'Loading intraday…'
                : 'No intraday data'
              : 'No price data available'}
          </p>
        </div>
      )}
    </ChartFrame>
  );
}
