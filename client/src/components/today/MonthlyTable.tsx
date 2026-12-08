import type { MonthRow } from '../../types/today';

const numberFormatter = new Intl.NumberFormat('en-KE');

function formatNumber(value: number | null): string {
  return value === null ? '—' : numberFormatter.format(value);
}

export function MonthlyTable({ rows }: { rows: MonthRow[] }) {
  return (
    <section aria-labelledby="monthly-heading">
      <h2 id="monthly-heading" className="text-section-title text-ink">
        Monthly summary
      </h2>
      {rows.length === 0 ? (
        <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
          No monthly production yet.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse rounded-none text-left">
            <thead>
              <tr className="border-b border-rule">
                <th className="py-2.5 pr-4 text-label font-medium text-muted">Month</th>
                <th className="py-2.5 pr-4 text-label font-medium text-muted">Eggs</th>
                <th className="py-2.5 pr-4 text-label font-medium text-muted">Income (KES)</th>
                <th className="py-2.5 pr-4 text-label font-medium text-muted">Expenses (KES)</th>
                <th className="py-2.5 text-label font-medium text-muted">Net (KES)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.month} className="border-b border-rule">
                  <td className="py-3 pr-4 text-body font-medium text-ink">{row.month}</td>
                  <td className="py-3 pr-4 text-body text-ink tabular-nums">
                    {numberFormatter.format(row.eggs)}
                  </td>
                  <td className="py-3 pr-4 text-body text-ink tabular-nums">
                    {formatNumber(row.income)}
                  </td>
                  <td className="py-3 pr-4 text-body text-ink tabular-nums">
                    {formatNumber(row.expenses)}
                  </td>
                  <td className="py-3 text-body font-medium text-ink tabular-nums">
                    {formatNumber(row.net)}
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
