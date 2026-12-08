export type AlertStatus = 'critical' | 'yolk' | 'info';

export interface AlertProps {
  status?: AlertStatus;
  children: string;
}

const statusBorderClass: Record<AlertStatus, string> = {
  critical: 'border-l-critical',
  yolk: 'border-l-warning',
  info: 'border-l-pine',
};

const statusDotClass: Record<AlertStatus, string> = {
  critical: 'bg-critical',
  yolk: 'bg-warning',
  info: 'bg-pine',
};

export function Alert({ status = 'critical', children }: AlertProps) {
  return (
    <div
      role="alert"
      className={`flex items-start gap-2.5 border border-rule border-l-[3px] bg-surface px-3 py-2.5 text-body text-ink ${statusBorderClass[status]}`}
    >
      <span
        aria-hidden="true"
        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${statusDotClass[status]}`}
      />
      <p className="m-0 tabular-nums">{children}</p>
    </div>
  );
}
