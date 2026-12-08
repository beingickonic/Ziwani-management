import type { DailyEggs } from '../../types/today';

const numberFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

function formatIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return dateFormatter.format(new Date(y, m - 1, d));
}

export function EggsChart({
  data,
  title = 'Eggs (last 30 days)',
  note = "Today's eggs are not complete yet.",
  ariaLabel = 'Daily egg collection over the last 30 days ending yesterday',
}: {
  data: DailyEggs[];
  title?: string;
  note?: string;
  ariaLabel?: string;
}) {
  if (data.length === 0) {
    return null;
  }

  const width = 640;
  const height = 180;
  const padLeft = 48;
  const padRight = 12;
  const padTop = 12;
  const padBottom = 26;

  const values = data.map((d) => d.eggs);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const yMin = Math.floor((minVal - 100) / 100) * 100;
  const yMax = Math.ceil((maxVal + 100) / 100) * 100;
  const ySpan = Math.max(yMax - yMin, 100);

  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const points = data
    .map((point, index) => {
      const x =
        data.length === 1
          ? padLeft + plotWidth / 2
          : padLeft + (index / (data.length - 1)) * plotWidth;
      const y = padTop + ((yMax - point.eggs) / ySpan) * plotHeight;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const gridTicks = [yMin, yMin + ySpan / 2, yMax];
  const firstDate = formatIsoDate(data[0].date);
  const lastDate = formatIsoDate(data[data.length - 1].date);

  return (
    <section aria-labelledby="eggs-chart-heading">
      <h2 id="eggs-chart-heading" className="text-section-title text-ink">
        {title}
      </h2>

      <div className="mt-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full max-w-2xl overflow-visible"
          role="img"
          aria-label={ariaLabel}
        >
          {gridTicks.map((tick) => {
            const y = padTop + ((yMax - tick) / ySpan) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--color-rule)"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--color-muted)"
                  fontSize="11"
                  className="tabular-nums"
                >
                  {numberFormatter.format(Math.round(tick))}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="var(--color-pine)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />

          <text
            x={padLeft}
            y={height - 4}
            textAnchor="start"
            fill="var(--color-muted)"
            fontSize="11"
          >
            {firstDate}
          </text>
          <text
            x={width - padRight}
            y={height - 4}
            textAnchor="end"
            fill="var(--color-muted)"
            fontSize="11"
          >
            {lastDate}
          </text>
        </svg>

        <p className="mt-1.5 text-label text-muted">{note}</p>
      </div>
    </section>
  );
}
