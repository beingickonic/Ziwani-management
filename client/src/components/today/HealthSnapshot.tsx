import { Link } from 'react-router-dom';
import type { HealthToday } from '../../api/health';

const numberFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short' });

function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return iso;
  return dateFormatter.format(new Date(year, month - 1, day));
}

export function HealthSnapshot({ health }: { health: HealthToday | null }) {
  if (!health) return null;

  const dueCount = health.dueToday.length + health.overdue.length;
  const medicineWarnings =
    health.inventory.lowStockCount +
    health.inventory.outOfStockCount +
    health.inventory.expiringSoonCount +
    health.inventory.expiredCount;
  const sentence =
    dueCount > 0 || medicineWarnings > 0 || health.diseasesToday.recordCount > 0
      ? `${dueCount} vaccination ${dueCount === 1 ? 'task' : 'tasks'} and ${medicineWarnings} medicine ${medicineWarnings === 1 ? 'warning' : 'warnings'} need attention.`
      : 'Vaccinations and medicine stock are up to date.';

  const dueRows = [...health.overdue, ...health.dueToday].slice(0, 3);

  return (
    <section aria-labelledby="health-snapshot-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="health-snapshot-heading" className="text-section-title text-ink">
          Health
        </h2>
        <Link
          to="/health"
          className="text-body font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        >
          Manage health
        </Link>
      </div>

      <p className="mt-1 text-body text-muted tabular-nums">{sentence}</p>

      <div className="mt-3 grid grid-cols-2 gap-4 border-t border-b border-rule py-4 sm:grid-cols-4">
        <div>
          <p className="text-label text-muted">Vaccinations due</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {numberFormatter.format(health.dueToday.length)} today
          </p>
          <p className="text-label text-muted tabular-nums">
            {numberFormatter.format(health.overdue.length)} overdue
          </p>
        </div>
        <div>
          <p className="text-label text-muted">Coming up</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {numberFormatter.format(health.upcoming.length)} scheduled
          </p>
          <p className="text-label text-muted">Next 7 days</p>
        </div>
        <div>
          <p className="text-label text-muted">Medicine stock</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {numberFormatter.format(health.inventory.lowStockCount)} low ·{' '}
            {numberFormatter.format(health.inventory.outOfStockCount)} out
          </p>
          <p className="text-label text-muted tabular-nums">
            {numberFormatter.format(health.inventory.expiringSoonCount)} expiring
          </p>
        </div>
        <div>
          <p className="text-label text-muted">Disease today</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {numberFormatter.format(health.diseasesToday.recordCount)}{' '}
            {health.diseasesToday.recordCount === 1 ? 'case' : 'cases'}
          </p>
          <p className="text-label text-muted tabular-nums">
            {numberFormatter.format(health.diseasesToday.affectedCount)} affected birds
          </p>
        </div>
      </div>

      {dueRows.length > 0 ? (
        <ul className="mt-3 divide-y divide-rule border-b border-rule">
          {dueRows.map((vaccination) => (
            <li
              key={vaccination.id}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <span className="inline-flex items-center gap-2 text-body text-ink">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    vaccination.status === 'OVERDUE' ? 'bg-critical' : 'bg-warning'
                  }`}
                />
                <span>
                  {vaccination.vaccineName} · {vaccination.flock.batchCode}
                </span>
              </span>
              <span className="text-label text-muted tabular-nums">
                {vaccination.status === 'OVERDUE' ? 'Overdue' : 'Today'} ·{' '}
                {formatDate(vaccination.scheduledDate)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {health.medicineWarnings.lowStock.length > 0 ||
      health.medicineWarnings.expiring.length > 0 ? (
        <ul className="mt-3 divide-y divide-rule border-b border-rule">
          {health.medicineWarnings.lowStock.slice(0, 2).map((medicine) => (
            <li key={`stock-${medicine.id}`} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-body text-ink">{medicine.name}</span>
              <span className="text-label text-muted tabular-nums">
                {numberFormatter.format(medicine.quantity)} {medicine.unit} · reorder at{' '}
                {numberFormatter.format(medicine.reorderLevel)}
              </span>
            </li>
          ))}
          {health.medicineWarnings.expiring.slice(0, 2).map((medicine) => (
            <li
              key={`expiry-${medicine.id}`}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <span className="text-body text-ink">{medicine.name}</span>
              <span className="text-label text-muted tabular-nums">
                {medicine.expiryStatus === 'EXPIRED' ? 'Expired' : 'Expires'}{' '}
                {medicine.expiryDate ? formatDate(medicine.expiryDate) : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
