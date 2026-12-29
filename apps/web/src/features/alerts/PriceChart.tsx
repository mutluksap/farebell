import { formatPrice, type PricePoint, sourceName } from "@flight-radar/shared";
import { useCallback, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Bone } from "../../components/Loading.tsx";
import { formatTime } from "./format.ts";
import styles from "./PriceChart.module.scss";
import { linear, lowestIndex, nearestIndex, placeLabel, priceScale, type Box } from "./priceChartMath.ts";

const HEIGHT = 224;
const TOP = 24;
const BOTTOM = 28;
const RIGHT = 8;
const DOT = 5;
// Estimates for the 14px label text, on the generous side.
const CHAR_WIDTH = 8;
const LABEL_HEIGHT = 18;

const clock = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });
const shortDay = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" });
const DAY_MS = 24 * 60 * 60 * 1000;

interface Props {
  points: PricePoint[]; // oldest first, at least two
  target: number | null;
}

export function PriceChart({ points, target }: Props) {
  const [width, setWidth] = useState(0);
  const measure = useCallback((element: HTMLDivElement) => {
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const lowest = points[lowestIndex(points.map((point) => point.totalPrice))]!;
  return (
    <>
      <div ref={measure} className={styles.chart}>
        {width > 0 && <Plot points={points} target={target} width={width} />}
      </div>
      <p className={styles.lowest}>
        En düşük <strong>{formatPrice(lowest.totalPrice)}</strong> · {formatTime(lowest.observedAt)} · {sourceName(lowest.source)}
      </p>
    </>
  );
}

export const PriceChartSkeleton = () => (
  <>
    <Bone height={`${HEIGHT}px`} />
    <p className={styles.lowest}>
      <Bone width="70%" />
    </p>
  </>
);

function Plot({ points, target, width }: Props & { width: number }) {
  const [selected, setSelected] = useState<number | null>(null);
  const layout = useMemo(() => chartLayout(points, target, width), [points, target, width]);
  const { xs, ys, left } = layout;
  const last = points.length - 1;
  // A refetch can bring fewer points than before.
  const active = selected === null ? null : Math.min(selected, last);
  const current = points[active ?? last]!;

  function select(event: PointerEvent<HTMLDivElement>) {
    // offsetX counts from the picker, which starts at `left`.
    setSelected(nearestIndex(xs, event.nativeEvent.offsetX + left));
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // shortcuts of the browser
    if (event.key === "Escape") return setSelected(null);
    const from = active ?? last;
    const to = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setSelected(Math.max(0, Math.min(last, to)));
  }

  return (
    <>
      <Drawing layout={layout} width={width} />
      {active !== null && (
        <>
          <svg className={styles.cursor} width={width} height={HEIGHT} aria-hidden="true">
            <line className={styles.crosshair} x1={xs[active]} x2={xs[active]} y1={TOP} y2={HEIGHT - BOTTOM} />
            <circle className={styles.dot} cx={xs[active]} cy={ys[active]} r={DOT} />
          </svg>
          <div
            className={styles.tooltip}
            aria-hidden="true"
            style={xs[active]! > width / 2 ? { right: width - xs[active]! + 8 } : { left: xs[active]! + 8 }}
          >
            <strong>
              <span className={styles.key} />
              {formatPrice(current.totalPrice)}
            </strong>
            <span>{formatTime(current.observedAt)}</span>
            <span>{sourceName(current.source)}</span>
          </div>
        </>
      )}
      {/* A slider, so that screen readers pass the arrow keys on and read the chosen point. */}
      <div
        className={styles.picker}
        style={{ left, top: 0, width: width - left, height: HEIGHT }}
        role="slider"
        tabIndex={0}
        aria-label="Grafikte kontrol seç"
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={(active ?? last) + 1}
        aria-valuetext={`${formatPrice(current.totalPrice)}, ${formatTime(current.observedAt)}, ${sourceName(current.source)}`}
        onPointerDown={select}
        onPointerMove={select}
        // A finger leaves when it is lifted, the reading has to stay then.
        onPointerLeave={(event) => event.pointerType === "mouse" && setSelected(null)}
        // The browser took the touch over to scroll the page.
        onPointerCancel={() => setSelected(null)}
        onFocus={() => setSelected((value) => value ?? last)}
        onBlur={() => setSelected(null)}
        onKeyDown={onKeyDown}
      />
    </>
  );
}

function chartLayout(points: PricePoint[], target: number | null, width: number) {
  const prices = points.map((point) => point.totalPrice);
  const times = points.map((point) => Date.parse(point.observedAt));
  const last = points.length - 1;
  const scale = priceScale(prices, target);
  const tickLabels = scale.ticks.map(formatPrice);
  const left = Math.max(...tickLabels.map((label) => label.length)) * CHAR_WIDTH + 8;
  const x = linear(times[0]!, times[last]!, left + 6, width - RIGHT);
  const y = linear(scale.min, scale.max, HEIGHT - BOTTOM, TOP);
  const xs = times.map(x);
  const ys = prices.map(y);

  // A little into the margin above the time labels.
  const area = { left, top: 0, width: width - left, height: HEIGHT - BOTTOM + 4 };
  const placed: Box[] = [];
  const label = (text: string, candidates: { x: number; y: number }[]) => {
    const size = { width: text.length * CHAR_WIDTH, height: LABEL_HEIGHT };
    const boxes = candidates.map((at) => ({ left: at.x, top: at.y, ...size }));
    const box = placeLabel(boxes, placed, area, xs, ys);
    if (!box) return null;
    placed.push(box);
    return { text, x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };
  const lowest = lowestIndex(prices);
  const marks = prices[lowest]! < prices[last]! ? [last, lowest] : [last];
  placed.push(...marks.map((i) => ({ left: xs[i]! - DOT, top: ys[i]! - DOT, width: 2 * DOT, height: 2 * DOT })));

  // A label that finds no room is left to the texts around the chart.
  const lastText = `Son ${formatPrice(prices[last]!)}`;
  const lastLeft = Math.max(left, width - lastText.length * CHAR_WIDTH);
  const labels = [
    label(lastText, [
      { x: lastLeft, y: ys[last]! - LABEL_HEIGHT - DOT - 2 },
      { x: lastLeft, y: ys[last]! + DOT },
    ]),
  ];

  let targetY: number | null = null;
  if (scale.showTarget && target !== null) {
    targetY = y(target);
    const text = `Hedef ${formatPrice(target)}`;
    const size = text.length * CHAR_WIDTH;
    const spots = [left + 4, width - size, (left + width - size) / 2];
    labels.push(
      label(
        text,
        spots.flatMap((at) => [
          { x: at, y: targetY! - LABEL_HEIGHT - 2 },
          { x: at, y: targetY! + 2 },
        ]),
      ),
    );
  }

  const span = times[last]! - times[0]!;
  const sameDay = shortDay.format(times[0]) === shortDay.format(times[last]);
  const timeText = (time: number) =>
    sameDay ? clock.format(time) : span < 3 * DAY_MS ? formatTime(new Date(time).toISOString()) : shortDay.format(time);
  const timeTicks = [
    { time: times[0]!, anchor: "start" as const },
    // Only where three labels have room.
    ...(width >= 300 && (sameDay || span >= 3 * DAY_MS)
      ? [{ time: times[0]! + span / 2, anchor: "middle" as const }]
      : []),
    { time: times[last]!, anchor: "end" as const },
  ].map(({ time, anchor }) => ({ x: x(time), text: timeText(time), anchor }));

  const line = xs.map((value, i) => `${i ? "L" : "M"}${value.toFixed(1)} ${ys[i]!.toFixed(1)}`).join("");

  return {
    left,
    xs,
    ys,
    marks,
    targetY,
    labels: labels.filter((item) => item !== null),
    timeTicks,
    priceTicks: scale.ticks.map((tick, i) => ({ y: y(tick), text: tickLabels[i]! })),
    line,
    fill: `${line}L${xs[last]!.toFixed(1)} ${HEIGHT - BOTTOM}L${xs[0]!.toFixed(1)} ${HEIGHT - BOTTOM}Z`,
    summary:
      `Fiyat geçmişi grafiği, ${points.length} kontrol. İlk fiyat ${formatPrice(prices[0]!)}, ` +
      `son fiyat ${formatPrice(prices[last]!)}, en düşük ${formatPrice(prices[lowest]!)}.`,
  };
}

function Drawing({ layout, width }: { layout: ReturnType<typeof chartLayout>; width: number }) {
  const { left, xs, ys, marks, targetY, labels, timeTicks, priceTicks, line, fill, summary } = layout;

  return (
    <svg className={styles.drawing} width={width} height={HEIGHT} role="img" aria-label={summary}>
      <path className={styles.fill} d={fill} />
      {priceTicks.map((tick) => (
        <g key={tick.text}>
          <line className={styles.grid} x1={left} x2={width} y1={tick.y} y2={tick.y} />
          <text className={styles.axis} x={left - 8} y={tick.y} textAnchor="end">
            {tick.text}
          </text>
        </g>
      ))}
      {timeTicks.map((tick) => (
        <text key={tick.anchor} className={styles.axis} x={tick.x} y={HEIGHT - BOTTOM / 2} textAnchor={tick.anchor}>
          {tick.text}
        </text>
      ))}
      {targetY !== null && <line className={styles.target} x1={left} x2={width} y1={targetY} y2={targetY} />}
      <path className={styles.line} d={line} />
      {marks.map((i) => (
        <circle key={i} className={styles.dot} cx={xs[i]} cy={ys[i]} r={DOT} />
      ))}
      {labels.map((label) => (
        <text key={label.text} className={styles.label} x={label.x} y={label.y} textAnchor="middle">
          {label.text}
        </text>
      ))}
    </svg>
  );
}
