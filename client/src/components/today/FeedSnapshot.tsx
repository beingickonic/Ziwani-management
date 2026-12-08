import { Link } from 'react-router-dom';
import type { FeedMovementType, FeedStockStatus, FeedToday } from '../../api/feed';

const numberFormatter = new Intl.NumberFormat('en-KE');
const kgFormatter = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 3 });
const kesFormatter = new Intl.NumberFormat('en-KE');
const dateFormatter = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short' });

const STATUS_LABELS: Record<FeedStockStatus, string> = {
  OK: 'In stock',
  LOW: 'Low',
  OUT: 'Out',
};

const STATUS_DOT_CLASSES: Record<FeedStockStatus, string> = {
  OK: 'bg-pine',
  LOW: 'bg-warning',
  OUT: 'bg-critical',
};

const MOVEMENT_LABELS: Record<FeedMovementType, string> = {
  INITIAL: 'Opening',
  RESTOCK: 'Restock',
  USAGE: 'Usage',
};

function formatKg(value: number): string {
  return `${kgFormatter.format(value)} kg`;
}

function formatKes(value: number): string {
  return `KSh ${kesFormatter.format(value)}`;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return dateFormatter.format(date);
}

export function FeedSnapshot({ feed }: { feed: FeedToday | null }) {
  if (!feed) return null;

  const warningCount = feed.lowStock.length;
  const sentence =
    warningCount > 0
      ? `${warningCount} ${warningCount === 1 ? 'feed item needs' : 'feed items need'} attention.`
      : 'All feed items are above their reorder levels.';

  return (
    <section aria-labelledby="feed-snapshot-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="feed-snapshot-heading" className="text-section-title text-ink">
          Feed
        </h2>
        <Link
          to="/feed"
          className="text-body font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        >
          Manage feed
        </Link>
      </div>

      <p className="mt-1 text-body text-muted tabular-nums">{sentence}</p>

      <div className="mt-3 grid grid-cols-2 gap-4 border-t border-b border-rule py-4 sm:grid-cols-4">
        <div>
          <p className="text-label text-muted">Available</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {formatKg(feed.inventory.totalQuantityKg)}
          </p>
          <p className="text-label text-muted tabular-nums">
            {numberFormatter.format(feed.inventory.itemCount)}{' '}
            {feed.inventory.itemCount === 1 ? 'item' : 'items'}
          </p>
        </div>
        <div>
          <p className="text-label text-muted">Used today</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {formatKg(feed.today.usedKg)}
          </p>
          <p className="text-label text-muted tabular-nums">
            {numberFormatter.format(feed.today.usageCount)}{' '}
            {feed.today.usageCount === 1 ? 'record' : 'records'}
          </p>
        </div>
        <div>
          <p className="text-label text-muted">Restocked today</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {formatKg(feed.today.restockedKg)}
          </p>
          <p className="text-label text-muted tabular-nums">
            {formatKes(feed.today.restockCostKes)}
          </p>
        </div>
        <div>
          <p className="text-label text-muted">Stock warnings</p>
          <p className="mt-1 text-body font-medium text-ink tabular-nums">
            {numberFormatter.format(feed.inventory.lowStockCount)} low ·{' '}
            {numberFormatter.format(feed.inventory.outOfStockCount)} out
          </p>
          <p className="text-label text-muted tabular-nums">
            {formatKes(feed.inventory.totalValueKes)} on hand
          </p>
        </div>
      </div>

      {feed.lowStock.length > 0 ? (
        <ul className="mt-3 divide-y divide-rule border-b border-rule">
          {feed.lowStock.slice(0, 3).map((stock) => (
            <li key={stock.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="inline-flex items-center gap-2 text-body text-ink">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_CLASSES[stock.status]}`}
                />
                <span>{stock.name}</span>
              </span>
              <span className="text-label text-muted tabular-nums">
                {STATUS_LABELS[stock.status]} · {formatKg(stock.quantityKg)} of{' '}
                {formatKg(stock.reorderLevelKg)} reorder
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {feed.recentMovements.length > 0 ? (
        <ul className="mt-3 divide-y divide-rule border-b border-rule">
          {feed.recentMovements.slice(0, 3).map((movement) => (
            <li
              key={`${movement.type}-${movement.id}`}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <span className="text-body text-ink">
                {MOVEMENT_LABELS[movement.type]} · {movement.feedStockName}
              </span>
              <span className="text-label text-muted tabular-nums">
                {movement.direction === 'IN' ? '+' : '−'}
                {formatKg(movement.quantityKg)} · {formatShortDate(movement.occurredAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
