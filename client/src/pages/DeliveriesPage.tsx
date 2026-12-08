import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { applyTheme, getInitialTheme, saveTheme, type Theme } from '../lib/theme';

type DeliveryStatus = 'TO_ASSIGN' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';

interface DriverOption {
  id: string;
  name: string;
  usualVehicleId: string;
}

interface VehicleOption {
  id: string;
  label: string;
}

interface DeliveryRow {
  id: string;
  orderNumber: string;
  customer: string;
  town: string;
  items: string;
  driverId: string | null;
  vehicleId: string | null;
  scheduledDate: string;
  status: DeliveryStatus;
  note?: string;
}

const DRIVERS: DriverOption[] = [
  { id: 'drv-1', name: 'Peter Kamau', usualVehicleId: 'veh-1' },
  { id: 'drv-2', name: 'Grace Wanjiku', usualVehicleId: 'veh-2' },
  { id: 'drv-3', name: 'Samuel Mwangi', usualVehicleId: 'veh-3' },
  { id: 'drv-4', name: 'David Njoroge', usualVehicleId: 'veh-4' },
];

const VEHICLES: VehicleOption[] = [
  { id: 'veh-1', label: 'KDM 412B · Probox' },
  { id: 'veh-2', label: 'KDK 809Q · Pickup' },
  { id: 'veh-3', label: 'KDN 235C · Canter' },
  { id: 'veh-4', label: 'KDL 671M · Van' },
];

const INITIAL_DELIVERIES: DeliveryRow[] = [
  {
    id: 'del-1',
    orderNumber: 'ORD-1048',
    customer: 'Wanjiru Agrovet',
    town: 'Ruiru',
    items: '40 trays · Layer eggs',
    driverId: null,
    vehicleId: null,
    scheduledDate: '2026-12-06',
    status: 'TO_ASSIGN',
  },
  {
    id: 'del-2',
    orderNumber: 'ORD-1049',
    customer: 'Juja Fresh Mart',
    town: 'Juja',
    items: '25 trays · Layer eggs',
    driverId: null,
    vehicleId: null,
    scheduledDate: '2026-12-06',
    status: 'TO_ASSIGN',
  },
  {
    id: 'del-3',
    orderNumber: 'ORD-1044',
    customer: 'Kiambu Bakers',
    town: 'Kiambu',
    items: '60 trays · Layer eggs',
    driverId: 'drv-1',
    vehicleId: 'veh-1',
    scheduledDate: '2026-12-05',
    status: 'IN_PROGRESS',
    note: 'KES 18,000 collected, waiting for confirmation',
  },
  {
    id: 'del-4',
    orderNumber: 'ORD-1045',
    customer: "Murang'a Poultry Hub",
    town: "Murang'a",
    items: '300 chicks · Day-old',
    driverId: 'drv-2',
    vehicleId: 'veh-2',
    scheduledDate: '2026-12-05',
    status: 'IN_PROGRESS',
  },
  {
    id: 'del-5',
    orderNumber: 'ORD-1039',
    customer: 'Thika Town Grocers',
    town: 'Ruiru',
    items: '35 trays · Layer eggs',
    driverId: 'drv-3',
    vehicleId: 'veh-3',
    scheduledDate: '2026-12-05',
    status: 'COMPLETED',
  },
  {
    id: 'del-6',
    orderNumber: 'ORD-1041',
    customer: 'Ndichu Retailers',
    town: 'Kiambu',
    items: '20 trays · Layer eggs',
    driverId: 'drv-4',
    vehicleId: 'veh-4',
    scheduledDate: '2026-12-05',
    status: 'FAILED',
    note: 'Customer not home. Retry tomorrow.',
  },
];

const TABS: { key: DeliveryStatus; label: string }[] = [
  { key: 'TO_ASSIGN', label: 'To assign' },
  { key: 'IN_PROGRESS', label: 'In progress' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'FAILED', label: 'Failed' },
];

const STATUS_META: Record<DeliveryStatus, { label: string; dotClass: string }> = {
  TO_ASSIGN: { label: 'To assign', dotClass: 'bg-muted' },
  IN_PROGRESS: { label: 'In progress', dotClass: 'bg-warning' },
  COMPLETED: { label: 'Completed', dotClass: 'bg-pine' },
  FAILED: { label: 'Failed', dotClass: 'bg-critical' },
};

function getDriverName(driverId: string | null): string {
  if (!driverId) return '—';
  return DRIVERS.find((d) => d.id === driverId)?.name ?? '—';
}

function getVehicleLabel(vehicleId: string | null): string {
  if (!vehicleId) return '—';
  return VEHICLES.find((v) => v.id === vehicleId)?.label ?? '—';
}

function formatScheduledDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return date.toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function StatusCell({ status }: { status: DeliveryStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className="inline-flex items-center gap-2 text-body text-ink">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
    </span>
  );
}

interface AssignDialogProps {
  delivery: DeliveryRow;
  onClose: () => void;
  onSave: (deliveryId: string, driverId: string, vehicleId: string, scheduledDate: string) => void;
}

function AssignDialog({ delivery, onClose, onSave }: AssignDialogProps) {
  const defaultDriver = DRIVERS[0];
  const [driverId, setDriverId] = useState(defaultDriver.id);
  const [vehicleId, setVehicleId] = useState(defaultDriver.usualVehicleId);
  const [scheduledDate, setScheduledDate] = useState(delivery.scheduledDate);

  const titleId = useId();
  const driverFieldId = useId();
  const vehicleFieldId = useId();
  const dateFieldId = useId();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleDriverChange = (nextDriverId: string) => {
    setDriverId(nextDriverId);
    const driver = DRIVERS.find((d) => d.id === nextDriverId);
    if (driver) {
      setVehicleId(driver.usualVehicleId);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSave(delivery.id, driverId, vehicleId, scheduledDate);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-[400px] rounded-dialog border border-rule bg-surface p-6 text-ink">
        <h2 id={titleId} className="text-section-title text-ink">
          Assign delivery
        </h2>
        <p className="mt-1 text-body text-muted tabular-nums">
          {delivery.orderNumber} · {delivery.customer}, {delivery.town}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={driverFieldId} className="text-label text-muted">
              Driver
            </label>
            <select
              id={driverFieldId}
              value={driverId}
              onChange={(e) => handleDriverChange(e.target.value)}
              className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
            >
              {DRIVERS.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={vehicleFieldId} className="text-label text-muted">
              Vehicle
            </label>
            <select
              id={vehicleFieldId}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
            >
              {VEHICLES.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={dateFieldId} className="text-label text-muted">
              Date
            </label>
            <input
              id={dateFieldId}
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              required
              className="min-h-[44px] w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-surface"
            />
          </div>

          <div className="mt-2 flex items-center justify-end gap-3 border-t border-rule pt-4">
            <Button variant="text" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Assign delivery</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeliveriesPage() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<DeliveryStatus>('TO_ASSIGN');
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>(INITIAL_DELIVERIES);
  const [assigningRow, setAssigningRow] = useState<DeliveryRow | null>(null);

  const handleToggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    saveTheme(next);
  };

  const handleAssignSave = (
    deliveryId: string,
    driverId: string,
    vehicleId: string,
    scheduledDate: string,
  ) => {
    setDeliveries((prev) =>
      prev.map((row) =>
        row.id === deliveryId
          ? {
              ...row,
              driverId,
              vehicleId,
              scheduledDate,
              status: 'IN_PROGRESS',
            }
          : row,
      ),
    );
    setAssigningRow(null);
  };

  const filteredDeliveries = deliveries.filter((row) => row.status === activeTab);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 pt-4 sm:px-6 sm:pt-6">
        <div className="flex items-center gap-4">
          <Link
            to="/today"
            className="text-body text-muted hover:text-ink focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
          >
            Ziwani Farm
          </Link>
        </div>
        <Button variant="text" onClick={handleToggleTheme}>
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </Button>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <h1 className="text-page-title text-ink">Deliveries</h1>

        <nav aria-label="Delivery status" className="mt-5 flex gap-6 border-b border-rule">
          {TABS.map((tab) => {
            const isActive = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                aria-current={isActive ? 'page' : undefined}
                className={`-mb-px border-b-2 pb-2.5 text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${
                  isActive
                    ? 'border-pine font-medium text-ink'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {filteredDeliveries.length === 0 ? (
          <p className="border-b border-rule py-8 text-body text-muted">
            No deliveries in this state.
          </p>
        ) : (
          <>
            {/* Desktop ruled table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse rounded-none text-left">
                <thead>
                  <tr className="border-b border-rule">
                    <th className="py-3 pr-4 text-label text-muted font-medium">Order</th>
                    <th className="py-3 pr-4 text-label text-muted font-medium">
                      Customer and town
                    </th>
                    <th className="py-3 pr-4 text-label text-muted font-medium">Items</th>
                    <th className="py-3 pr-4 text-label text-muted font-medium">Driver</th>
                    <th className="py-3 pr-4 text-label text-muted font-medium">Vehicle</th>
                    <th className="py-3 pr-4 text-label text-muted font-medium">Scheduled</th>
                    <th className="py-3 text-label text-muted font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDeliveries.map((row) => (
                    <tr key={row.id} className="border-b border-rule align-top">
                      <td className="py-3.5 pr-4 text-body font-medium text-ink tabular-nums">
                        {row.orderNumber}
                      </td>
                      <td className="py-3.5 pr-4">
                        <div className="text-body text-ink">{row.customer}</div>
                        <div className="text-label text-muted">{row.town}</div>
                        {row.note ? (
                          <div className="mt-1 text-label text-muted tabular-nums">{row.note}</div>
                        ) : null}
                      </td>
                      <td className="py-3.5 pr-4 text-body text-ink tabular-nums">{row.items}</td>
                      <td className="py-3.5 pr-4 text-body text-ink">
                        {row.status === 'TO_ASSIGN' ? (
                          <Button
                            variant="text"
                            onClick={() => setAssigningRow(row)}
                            className="py-0 text-pine hover:text-pine"
                          >
                            Assign
                          </Button>
                        ) : (
                          getDriverName(row.driverId)
                        )}
                      </td>
                      <td className="py-3.5 pr-4 text-body text-ink tabular-nums">
                        {getVehicleLabel(row.vehicleId)}
                      </td>
                      <td className="py-3.5 pr-4 text-body text-ink tabular-nums">
                        {formatScheduledDate(row.scheduledDate)}
                      </td>
                      <td className="py-3.5">
                        <StatusCell status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile ruled list */}
            <ul className="divide-y divide-rule border-b border-rule md:hidden">
              {filteredDeliveries.map((row) => (
                <li key={row.id} className="py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-body font-medium text-ink tabular-nums">
                        {row.orderNumber} · {row.customer}
                      </p>
                      <p className="mt-0.5 text-label text-muted">
                        {row.town} · <span className="tabular-nums">{row.items}</span>
                      </p>
                    </div>
                    <StatusCell status={row.status} />
                  </div>

                  {row.note ? (
                    <p className="mt-2 text-label text-muted tabular-nums">{row.note}</p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-label text-muted">
                    <div className="tabular-nums">
                      <span>{formatScheduledDate(row.scheduledDate)}</span>
                      {row.driverId ? (
                        <span>
                          {' '}
                          · {getDriverName(row.driverId)} · {getVehicleLabel(row.vehicleId)}
                        </span>
                      ) : null}
                    </div>
                    {row.status === 'TO_ASSIGN' ? (
                      <Button
                        variant="text"
                        onClick={() => setAssigningRow(row)}
                        className="py-1 text-pine hover:text-pine"
                      >
                        Assign
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>

      {assigningRow ? (
        <AssignDialog
          delivery={assigningRow}
          onClose={() => setAssigningRow(null)}
          onSave={handleAssignSave}
        />
      ) : null}
    </div>
  );
}
