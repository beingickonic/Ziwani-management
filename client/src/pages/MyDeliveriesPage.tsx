import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { applyTheme, getInitialTheme, saveTheme, type Theme } from '../lib/theme';

type DriverDeliveryGroup = 'NEXT' | 'LATER_TODAY' | 'DONE';
type DriverDeliveryStatus = 'NEXT' | 'SCHEDULED' | 'COMPLETED' | 'FAILED';

interface DriverDeliveryItem {
  id: string;
  group: DriverDeliveryGroup;
  customer: string;
  town: string;
  items: string;
  timeWindow: string;
  status: DriverDeliveryStatus;
  note?: string;
}

const DRIVER_DELIVERIES: DriverDeliveryItem[] = [
  {
    id: 'drv-del-1',
    group: 'NEXT',
    customer: 'Mumbi Agrovet',
    town: 'Ruiru',
    items: '500 Kuroiler chicks',
    timeWindow: '08:00 – 09:30',
    status: 'NEXT',
  },
  {
    id: 'drv-del-2',
    group: 'LATER_TODAY',
    customer: 'Juja Fresh Mart',
    town: 'Juja',
    items: '40 trays layer eggs',
    timeWindow: '11:00 – 12:30',
    status: 'SCHEDULED',
  },
  {
    id: 'drv-del-3',
    group: 'LATER_TODAY',
    customer: "Murang'a Poultry Hub",
    town: "Murang'a",
    items: '300 day-old chicks',
    timeWindow: '14:00 – 15:30',
    status: 'SCHEDULED',
  },
  {
    id: 'drv-del-4',
    group: 'DONE',
    customer: 'Kiambu Bakers',
    town: 'Kiambu',
    items: '60 trays layer eggs',
    timeWindow: '06:30 – 07:30',
    status: 'COMPLETED',
  },
  {
    id: 'drv-del-5',
    group: 'DONE',
    customer: 'Ndichu Retailers',
    town: 'Kiambu',
    items: '20 trays layer eggs',
    timeWindow: '07:30 – 08:00',
    status: 'FAILED',
    note: 'Customer not home. Retry tomorrow.',
  },
];

const GROUPS: { key: DriverDeliveryGroup; heading: string }[] = [
  { key: 'NEXT', heading: 'Next' },
  { key: 'LATER_TODAY', heading: 'Later today' },
  { key: 'DONE', heading: 'Done' },
];

const STATUS_DISPLAY: Record<DriverDeliveryStatus, { label: string; dotClass: string }> = {
  NEXT: { label: 'In progress', dotClass: 'bg-warning' },
  SCHEDULED: { label: 'Scheduled', dotClass: 'bg-muted' },
  COMPLETED: { label: 'Completed', dotClass: 'bg-pine' },
  FAILED: { label: 'Failed', dotClass: 'bg-critical' },
};

function formatTodayTitle(): string {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function MyDeliveriesPage() {
  const { user } = useAuth();
  const { deliveryId } = useParams<{ deliveryId?: string }>();
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  const driverName = user?.fullName || 'Peter Kamau';
  const todayTitle = formatTodayTitle();
  const selectedDelivery = deliveryId
    ? DRIVER_DELIVERIES.find((item) => item.id === deliveryId)
    : undefined;

  const handleToggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    saveTheme(next);
  };

  if (selectedDelivery) {
    const status = STATUS_DISPLAY[selectedDelivery.status];
    return (
      <div className="min-h-screen bg-paper text-ink">
        <div className="mx-auto w-full max-w-[390px] px-4 py-4">
          <header className="flex items-center justify-between">
            <Link
              to="/my-deliveries"
              className="inline-flex min-h-[48px] items-center text-body font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              My deliveries
            </Link>
            <Button variant="text" onClick={handleToggleTheme} className="min-h-[48px]">
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </Button>
          </header>

          <main className="mt-2 border-t border-rule pt-4">
            <h1 className="text-page-title text-ink">
              {selectedDelivery.customer}, {selectedDelivery.town}
            </h1>
            <p className="mt-1 text-body text-muted tabular-nums">
              {selectedDelivery.items} · {selectedDelivery.timeWindow}
            </p>
            <div className="mt-4 flex items-center gap-2 border-t border-rule pt-4 text-body text-ink">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${status.dotClass}`}
              />
              <span>{status.label}</span>
            </div>
            {selectedDelivery.note ? (
              <p className="mt-2 text-body text-muted">{selectedDelivery.note}</p>
            ) : null}
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="mx-auto w-full max-w-[390px] px-4 py-4">
        <header className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-page-title text-ink">{todayTitle}</h1>
            <p className="mt-1 text-body text-muted">{driverName}</p>
          </div>
          <Button
            variant="text"
            onClick={handleToggleTheme}
            className="min-h-[48px] shrink-0 pr-0"
          >
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </Button>
        </header>

        <main className="mt-6 flex flex-col gap-6">
          {GROUPS.map((group) => {
            const rows = DRIVER_DELIVERIES.filter((item) => item.group === group.key);
            if (rows.length === 0) return null;

            return (
              <section key={group.key} aria-labelledby={`group-${group.key}`}>
                <h2 id={`group-${group.key}`} className="text-section-title text-ink">
                  {group.heading}
                </h2>
                <ul className="mt-2 divide-y divide-rule border-t border-b border-rule">
                  {rows.map((row) => {
                    const status = STATUS_DISPLAY[row.status];
                    return (
                      <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-body font-medium text-ink">
                            {row.customer}, {row.town}
                          </p>
                          <p className="mt-0.5 text-body text-muted tabular-nums">{row.items}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-muted">
                            <span className="tabular-nums">{row.timeWindow}</span>
                            <span className="inline-flex items-center gap-1.5 text-ink">
                              <span
                                aria-hidden="true"
                                className={`h-2 w-2 shrink-0 rounded-full ${status.dotClass}`}
                              />
                              <span>{status.label}</span>
                            </span>
                          </div>
                          {row.note ? (
                            <p className="mt-1 text-label text-muted">{row.note}</p>
                          ) : null}
                        </div>

                        <Link
                          to={`/my-deliveries/${row.id}`}
                          className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-end text-body font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                        >
                          Open
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </main>
      </div>
    </div>
  );
}
