import { Link } from 'react-router-dom';
import type { RecentCollection } from '../../types/today';

const numberFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
});

function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return iso;
  return dateFormatter.format(new Date(year, month - 1, day));
}

export function RecentCollections({ items }: { items: RecentCollection[] }) {
  return (
    <section aria-labelledby="recent-collections-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="recent-collections-heading" className="text-section-title text-ink">
          Recent collections
        </h2>
        <Link
          to="/eggs"
          className="text-label font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        >
          View all
        </Link>
      </div>

      {items.length === 0 ? (
        <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
          No egg collections recorded yet.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse rounded-none text-left">
            <thead>
              <tr className="border-b border-rule">
                <th className="py-2.5 pr-4 text-label font-medium text-muted">Date</th>
                <th className="py-2.5 pr-4 text-label font-medium text-muted">House</th>
                <th className="py-2.5 pr-4 text-label font-medium text-muted">Total</th>
                <th className="py-2.5 pr-4 text-label font-medium text-muted">Fertile</th>
                <th className="py-2.5 text-label font-medium text-muted">Broken</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-rule">
                  <td className="py-2.5 pr-4 text-body text-ink tabular-nums">
                    {formatDate(item.collectedDate)}
                  </td>
                  <td className="py-2.5 pr-4 text-body font-medium text-ink tabular-nums">
                    {item.houseCode}
                  </td>
                  <td className="py-2.5 pr-4 text-body text-ink tabular-nums">
                    {numberFormatter.format(item.totalEggs)}
                  </td>
                  <td className="py-2.5 pr-4 text-body text-ink tabular-nums">
                    {numberFormatter.format(item.fertileEggs)}
                  </td>
                  <td className="py-2.5 text-body text-ink tabular-nums">
                    {numberFormatter.format(item.brokenEggs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
