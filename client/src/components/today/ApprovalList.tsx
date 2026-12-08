import { Button } from '../ui/Button';
import type { Approval } from '../../types/today';

interface ApprovalListProps {
  approvals: Approval[];
  onResolve: (approvalId: string) => void;
}

export function ApprovalList({ approvals, onResolve }: ApprovalListProps) {
  return (
    <section aria-labelledby="approvals-heading">
      <h2 id="approvals-heading" className="text-section-title text-ink">
        Waiting for approval
      </h2>
      {approvals.length === 0 ? (
        <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
          No items waiting for approval.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-rule border-t border-b border-rule">
          {approvals.map((item) => (
            <li
              key={item.id}
              className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-body text-ink">
                  {item.kind}: {item.description}
                </p>
                <p className="text-label text-muted tabular-nums">
                  {item.submittedBy}
                  {item.amount ? ` · ${item.amount}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <Button
                  variant="text"
                  onClick={() => onResolve(item.id)}
                  className="text-pine hover:text-pine"
                >
                  Approve
                </Button>
                <Button
                  variant="text"
                  onClick={() => onResolve(item.id)}
                  className="text-critical hover:text-critical"
                >
                  Decline
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
