import { useId, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { applyTheme, getInitialTheme, saveTheme, type Theme } from '../lib/theme';

type StepKey = 'ASSIGNED' | 'LOADED' | 'ON_THE_WAY' | 'DELIVERED';

interface StepRecord {
  key: StepKey;
  label: string;
  completedAt: string | null;
}

interface DeliveryDetailData {
  id: string;
  orderNumber: string;
  customer: string;
  address: string;
  phone: string;
  items: { name: string; quantity: string }[];
  initialStepIndex: number;
}

const FAIL_REASONS = [
  'Customer not home',
  'Wrong address',
  'Customer refused',
  'Vehicle problem',
  'Other',
] as const;

const DETAIL_BY_ID: Record<string, DeliveryDetailData> = {
  'drv-del-1': {
    id: 'drv-del-1',
    orderNumber: 'ORD-1048',
    customer: 'Mumbi Agrovet',
    address: 'Kenyatta Road, Ruiru',
    phone: '+254712345678',
    items: [
      { name: 'Kuroiler chicks', quantity: '500 chicks' },
      { name: 'Starter mash', quantity: '2 bags' },
    ],
    initialStepIndex: 0,
  },
  'drv-del-2': {
    id: 'drv-del-2',
    orderNumber: 'ORD-1049',
    customer: 'Juja Fresh Mart',
    address: 'Juja Town Centre, Juja',
    phone: '+254722445566',
    items: [{ name: 'Layer eggs', quantity: '40 trays' }],
    initialStepIndex: 0,
  },
  'drv-del-3': {
    id: 'drv-del-3',
    orderNumber: 'ORD-1050',
    customer: "Murang'a Poultry Hub",
    address: "Kenyatta Highway, Murang'a",
    phone: '+254733889900',
    items: [{ name: 'Day-old chicks', quantity: '300 chicks' }],
    initialStepIndex: 0,
  },
  'drv-del-4': {
    id: 'drv-del-4',
    orderNumber: 'ORD-1044',
    customer: 'Kiambu Bakers',
    address: 'Biashara Street, Kiambu',
    phone: '+254711223344',
    items: [{ name: 'Layer eggs', quantity: '60 trays' }],
    initialStepIndex: 3,
  },
  'drv-del-5': {
    id: 'drv-del-5',
    orderNumber: 'ORD-1041',
    customer: 'Ndichu Retailers',
    address: 'Ndumberi Road, Kiambu',
    phone: '+254700112233',
    items: [{ name: 'Layer eggs', quantity: '20 trays' }],
    initialStepIndex: 2,
  },
};

function formatTimeNow(): string {
  return new Date()
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
}

function buildInitialSteps(initialIndex: number): StepRecord[] {
  const labels: { key: StepKey; label: string }[] = [
    { key: 'ASSIGNED', label: 'Assigned' },
    { key: 'LOADED', label: 'Loaded' },
    { key: 'ON_THE_WAY', label: 'On the way' },
    { key: 'DELIVERED', label: 'Delivered' },
  ];
  const sampleTimes = ['06:45 am', '07:15 am', '07:40 am', '08:25 am'];

  return labels.map((item, idx) => ({
    key: item.key,
    label: item.label,
    completedAt: idx < initialIndex ? sampleTimes[idx] : null,
  }));
}

export function DeliveryDetailPage() {
  const { deliveryId } = useParams<{ deliveryId: string }>();
  const detail = (deliveryId && DETAIL_BY_ID[deliveryId]) || DETAIL_BY_ID['drv-del-1'];

  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [steps, setSteps] = useState<StepRecord[]>(() =>
    buildInitialSteps(detail.initialStepIndex),
  );
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(detail.initialStepIndex);
  const [activeForm, setActiveForm] = useState<'none' | 'delivered' | 'failed'>('none');
  const [savedLine, setSavedLine] = useState<string | null>(null);

  const [recipientName, setRecipientName] = useState('');
  const [recipientError, setRecipientError] = useState<string | undefined>(undefined);
  const [cashCollected, setCashCollected] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');

  const [failReason, setFailReason] = useState('');
  const [failReasonError, setFailReasonError] = useState<string | undefined>(undefined);
  const [failNotes, setFailNotes] = useState('');

  const deliveryNotesId = useId();
  const failReasonId = useId();
  const failNotesId = useId();

  const handleToggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    saveTheme(next);
  };

  const isCompleted = currentStepIndex >= 3 && steps[3].completedAt !== null;
  const isFailed = savedLine?.startsWith('Saved: delivery failed') ?? false;

  const nextButtonLabel =
    currentStepIndex === 0
      ? 'Mark as loaded'
      : currentStepIndex === 1
        ? 'Start delivery'
        : 'Mark as delivered';

  const handleAdvanceStep = () => {
    if (currentStepIndex < 2) {
      const timeNow = formatTimeNow();
      setSteps((prev) =>
        prev.map((step, idx) =>
          idx === currentStepIndex ? { ...step, completedAt: timeNow } : step,
        ),
      );
      setCurrentStepIndex((prev) => prev + 1);
      return;
    }

    if (currentStepIndex === 2) {
      setActiveForm('delivered');
    }
  };

  const handleDeliverSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = recipientName.trim();
    if (!trimmedName) {
      setRecipientError('Enter the recipient name.');
      return;
    }
    setRecipientError(undefined);

    const timeNow = formatTimeNow();
    setSteps((prev) =>
      prev.map((step, idx) =>
        idx === 2 || idx === 3
          ? { ...step, completedAt: step.completedAt ?? timeNow }
          : step,
      ),
    );
    setCurrentStepIndex(3);
    setActiveForm('none');
    setSavedLine(`Saved: delivered to ${trimmedName}, ${timeNow}`);
  };

  const handleFailSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!failReason) {
      setFailReasonError('Select a reason.');
      return;
    }
    setFailReasonError(undefined);
    setActiveForm('none');
    setSavedLine(`Saved: delivery failed — ${failReason}`);
  };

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
          <Button variant="text" onClick={handleToggleTheme} className="min-h-[48px] pr-0">
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </Button>
        </header>

        <main className="mt-2">
          <div>
            <p className="text-label text-muted tabular-nums">{detail.orderNumber}</p>
            <h1 className="mt-0.5 text-page-title text-ink">{detail.customer}</h1>
            <p className="mt-1 text-body text-muted">{detail.address}</p>
            <a
              href={`tel:${detail.phone}`}
              className="mt-1 inline-flex min-h-[48px] items-center text-body font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              Call {detail.customer}
            </a>
          </div>

          <section aria-labelledby="items-heading" className="mt-4">
            <h2 id="items-heading" className="text-label text-muted">
              Items
            </h2>
            <ul className="mt-1.5 divide-y divide-rule border-t border-b border-rule">
              {detail.items.map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between py-2.5 text-body text-ink"
                >
                  <span>{item.name}</span>
                  <span className="tabular-nums text-muted">{item.quantity}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="steps-heading" className="mt-6">
            <h2 id="steps-heading" className="text-label text-muted">
              Progress
            </h2>
            <ol className="mt-2 flex flex-col gap-2.5 border-t border-rule pt-3">
              {steps.map((step, index) => {
                const isDone = Boolean(step.completedAt);
                const isCurrent = !isDone && index === currentStepIndex && !isFailed;
                return (
                  <li key={step.key} className="flex items-center justify-between text-body">
                    <span
                      className={
                        isCurrent
                          ? 'font-semibold text-ink'
                          : isDone
                            ? 'text-ink'
                            : 'text-muted'
                      }
                    >
                      {step.label}
                    </span>
                    {step.completedAt ? (
                      <span className="text-label text-muted tabular-nums">
                        {step.completedAt}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>

          {savedLine ? (
            <p className="mt-6 border-t border-rule pt-4 text-body text-ink tabular-nums">
              {savedLine}
            </p>
          ) : null}

          {!isCompleted && !isFailed && activeForm === 'none' ? (
            <div className="mt-6 flex flex-col gap-2">
              <Button fullWidth onClick={handleAdvanceStep} className="min-h-[48px]">
                {nextButtonLabel}
              </Button>
              <Button
                variant="text"
                onClick={() => setActiveForm('failed')}
                className="min-h-[48px] self-start text-critical hover:text-critical"
              >
                Delivery failed
              </Button>
            </div>
          ) : null}

          {activeForm === 'delivered' ? (
            <form
              onSubmit={handleDeliverSubmit}
              noValidate
              className="mt-6 flex flex-col gap-4 border-t border-rule pt-4"
            >
              <h2 className="text-section-title text-ink">Mark as delivered</h2>

              <TextField
                label="Recipient name"
                value={recipientName}
                onChange={(e) => {
                  setRecipientName(e.target.value);
                  if (recipientError) setRecipientError(undefined);
                }}
                error={recipientError}
              />

              <TextField
                label="Cash collected (KES, optional)"
                inputMode="numeric"
                value={cashCollected}
                onChange={(e) => setCashCollected(e.target.value)}
                className="tabular-nums"
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor={deliveryNotesId} className="text-label text-muted">
                  Notes
                </label>
                <textarea
                  id={deliveryNotesId}
                  rows={3}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  className="w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <Button type="submit" fullWidth className="min-h-[48px]">
                  Save delivery
                </Button>
                <Button
                  variant="text"
                  onClick={() => setActiveForm('none')}
                  className="min-h-[48px] self-start"
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}

          {activeForm === 'failed' ? (
            <form
              onSubmit={handleFailSubmit}
              noValidate
              className="mt-6 flex flex-col gap-4 border-t border-rule pt-4"
            >
              <h2 className="text-section-title text-ink">Delivery failed</h2>

              <div className="flex flex-col gap-1.5">
                <label htmlFor={failReasonId} className="text-label text-muted">
                  Reason
                </label>
                <select
                  id={failReasonId}
                  value={failReason}
                  onChange={(e) => {
                    setFailReason(e.target.value);
                    if (failReasonError) setFailReasonError(undefined);
                  }}
                  aria-invalid={failReasonError ? 'true' : 'false'}
                  className={`min-h-[44px] w-full rounded-control border bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper ${
                    failReasonError ? 'border-critical' : 'border-rule'
                  }`}
                >
                  <option value="">Select a reason</option>
                  {FAIL_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>
                {failReasonError ? (
                  <p className="text-label text-critical">{failReasonError}</p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor={failNotesId} className="text-label text-muted">
                  Notes
                </label>
                <textarea
                  id={failNotesId}
                  rows={3}
                  value={failNotes}
                  onChange={(e) => setFailNotes(e.target.value)}
                  className="w-full rounded-control border border-rule bg-surface px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-paper"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <Button type="submit" fullWidth className="min-h-[48px]">
                  Save failed delivery
                </Button>
                <Button
                  variant="text"
                  onClick={() => setActiveForm('none')}
                  className="min-h-[48px] self-start"
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </main>
      </div>
    </div>
  );
}
