import { useEffect, useId, useRef } from 'react';
import type { EggCollectionRecord } from '../../api/eggs';
import { Button } from '../ui/Button';

const numberFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDateOnly(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return dateFormatter.format(new Date(y, m - 1, d));
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTimeFormatter.format(date);
}

function formatPercent(value: number | null): string {
  return value === null ? '—' : `${value}%`;
}

export function EggCollectionDetailDialog({
  record,
  openerRef,
  onClose,
}: {
  record: EggCollectionRecord | null;
  openerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (record) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
    }
  }, [record, openerRef]);

  const handleClose = () => {
    onClose();
    openerRef.current?.focus();
  };

  const brokenPercentage =
    record && record.totalEggs > 0
      ? Math.round((record.brokenEggs / record.totalEggs) * 1000) / 10
      : null;
  const fertilePercentage =
    record && record.totalEggs > 0
      ? Math.round((record.fertileEggs / record.totalEggs) * 1000) / 10
      : null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="w-full max-w-[440px] rounded-dialog border border-rule bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-section-title text-ink">
        Egg collection
      </h2>
      {record ? (
        <p className="mt-1 text-label text-muted tabular-nums">
          {record.house.code} · {record.house.name} · {formatDateOnly(record.collectedDate)}
        </p>
      ) : null}

      {record ? (
        <div className="mt-5 flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-4 border-b border-rule pb-4">
            <div>
              <dt className="text-label text-muted">Total eggs</dt>
              <dd className="mt-1 text-section-title text-ink tabular-nums">
                {numberFormatter.format(record.totalEggs)}
              </dd>
            </div>
            <div>
              <dt className="text-label text-muted">Flock</dt>
              <dd className="mt-1 text-body text-ink">
                {record.flock ? `${record.flock.batchCode} · ${record.flock.breed}` : 'Unassigned'}
              </dd>
            </div>
            <div>
              <dt className="text-label text-muted">Fertile</dt>
              <dd className="mt-1 text-body text-ink tabular-nums">
                {numberFormatter.format(record.fertileEggs)} ({formatPercent(fertilePercentage)})
              </dd>
            </div>
            <div>
              <dt className="text-label text-muted">Broken</dt>
              <dd className="mt-1 text-body text-ink tabular-nums">
                {numberFormatter.format(record.brokenEggs)} ({formatPercent(brokenPercentage)})
              </dd>
            </div>
          </dl>

          <div>
            <p className="text-label text-muted">Notes</p>
            <p className="mt-1 text-body text-ink">{record.notes || '—'}</p>
          </div>

          <div className="border-t border-rule pt-4">
            <p className="text-label text-muted">
              Recorded by {record.recordedBy.fullName} on {formatTimestamp(record.createdAt)}
            </p>
            {record.updatedAt !== record.createdAt ? (
              <p className="mt-1 text-label text-muted">
                Last updated {formatTimestamp(record.updatedAt)}
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-end border-t border-rule pt-4">
            <Button variant="text" onClick={handleClose}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
