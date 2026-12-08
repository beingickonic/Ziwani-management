import type { HouseRow } from '../../types/today';

const numberFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

function formatIsoToLocale(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return dateFormatter.format(new Date(y, m - 1, d));
}

function renderEggsCell(house: HouseRow) {
  if (house.isChicks) {
    return <span className="text-muted">—</span>;
  }
  if (house.eggsToday === null) {
    return (
      <span className="inline-flex items-center gap-2 text-ink">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-warning" />
        <span>Not recorded</span>
      </span>
    );
  }
  return <span className="tabular-nums text-ink">{numberFormatter.format(house.eggsToday)}</span>;
}

function renderFeedCell(daysLeft: number | null) {
  if (daysLeft === null) {
    return <span className="text-muted">—</span>;
  }
  const label = `${numberFormatter.format(daysLeft)} ${daysLeft === 1 ? 'day' : 'days'}`;
  if (daysLeft <= 3) {
    return (
      <span className="inline-flex items-center gap-2 font-semibold text-ink tabular-nums">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-critical" />
        <span>{label}</span>
      </span>
    );
  }
  if (daysLeft <= 7) {
    return (
      <span className="inline-flex items-center gap-2 text-ink tabular-nums">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-warning" />
        <span>{label}</span>
      </span>
    );
  }
  return <span className="tabular-nums text-ink">{label}</span>;
}

function renderVaccinationCell(vac: HouseRow['nextVaccination']) {
  if (!vac) {
    return <span className="text-muted">—</span>;
  }
  if (vac.status === 'due-today') {
    return (
      <span className="inline-flex items-center gap-2 text-ink">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-warning" />
        <span>{vac.label} · Today</span>
      </span>
    );
  }
  if (vac.status === 'overdue') {
    return (
      <span className="inline-flex items-center gap-2 text-ink">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-critical" />
        <span>
          {vac.label} · {formatIsoToLocale(vac.date)}
        </span>
      </span>
    );
  }
  return (
    <span className="text-ink">
      {vac.label} · {formatIsoToLocale(vac.date)}
    </span>
  );
}

export function HouseBoard({ houses }: { houses: HouseRow[] }) {
  return (
    <section aria-labelledby="houses-heading">
      <h2 id="houses-heading" className="text-section-title text-ink">
        Houses
      </h2>

      {/* Desktop ruled table */}
      <div className="mt-3 hidden overflow-x-auto md:block">
        <table className="w-full border-collapse rounded-none text-left">
          <thead>
            <tr className="border-b border-rule">
              <th className="py-2.5 pr-4 text-label font-medium text-muted">House</th>
              <th className="py-2.5 pr-4 text-label font-medium text-muted">Flock</th>
              <th className="py-2.5 pr-4 text-label font-medium text-muted">Birds</th>
              <th className="py-2.5 pr-4 text-label font-medium text-muted">Eggs today</th>
              <th className="py-2.5 pr-4 text-label font-medium text-muted">Feed left</th>
              <th className="py-2.5 text-label font-medium text-muted">Next vaccination</th>
            </tr>
          </thead>
          <tbody>
            {houses.map((house) => (
              <tr key={house.code} className="border-b border-rule">
                <td className="py-3 pr-4 text-body font-medium text-ink tabular-nums">
                  {house.code}
                </td>
                <td className="py-3 pr-4 text-body text-ink">{house.flockLabel}</td>
                <td className="py-3 pr-4 text-body text-ink tabular-nums">
                  {numberFormatter.format(house.birds)}
                </td>
                <td className="py-3 pr-4 text-body">{renderEggsCell(house)}</td>
                <td className="py-3 pr-4 text-body">{renderFeedCell(house.feedDaysLeft)}</td>
                <td className="py-3 text-body">{renderVaccinationCell(house.nextVaccination)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile ruled list */}
      <ul className="mt-3 divide-y divide-rule border-t border-b border-rule md:hidden">
        {houses.map((house) => (
          <li key={house.code} className="py-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-body font-medium text-ink tabular-nums">
                {house.code} · {house.flockLabel}
              </p>
              <p className="text-label text-muted tabular-nums">
                {numberFormatter.format(house.birds)} birds
              </p>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-body">
              <div>
                <p className="text-label text-muted">Eggs today</p>
                <div className="mt-0.5">{renderEggsCell(house)}</div>
              </div>
              <div>
                <p className="text-label text-muted">Feed left</p>
                <div className="mt-0.5">{renderFeedCell(house.feedDaysLeft)}</div>
              </div>
            </div>
            <div className="mt-2 text-body">
              <p className="text-label text-muted">Next vaccination</p>
              <div className="mt-0.5">{renderVaccinationCell(house.nextVaccination)}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
