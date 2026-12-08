import { useRef, useState } from 'react';
import { ApprovalList } from '../components/today/ApprovalList';
import { EggsChart } from '../components/today/EggsChart';
import { FeedSnapshot } from '../components/today/FeedSnapshot';
import { HealthSnapshot } from '../components/today/HealthSnapshot';
import { HouseBoard } from '../components/today/HouseBoard';
import { MonthlyTable } from '../components/today/MonthlyTable';
import { RecentCollections } from '../components/today/RecentCollections';
import { RecordEggsDialog } from '../components/today/RecordEggsDialog';
import { SummarySentence } from '../components/today/SummarySentence';
import { TodoList } from '../components/today/TodoList';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { useToday, type RecordEggsInput } from '../hooks/useToday';
import { AppShell } from '../layouts/AppShell';

function formatTodayHeading(): string {
  return new Intl.DateTimeFormat('en-KE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
}

function formatDateHeading(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return formatTodayHeading();
  return new Intl.DateTimeFormat('en-KE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(year, month - 1, day));
}

export function TodayPage() {
  const { data, loading, error, recordEggs, resolveApproval } = useToday();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedHouseCode, setSelectedHouseCode] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const pageTitle = data ? formatDateHeading(data.date) : formatTodayHeading();
  const defaultHouseCode = data?.houses.find((house) => !house.isChicks)?.code ?? '';
  const canRecord = data?.houses.some((house) => !house.isChicks) ?? false;

  const handleOpenRecordEggs = (houseCode: string, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setSelectedHouseCode(houseCode || defaultHouseCode);
    setDialogOpen(true);
  };

  const handleSave = async (input: RecordEggsInput) => {
    await recordEggs(input);
    setFeedback('Egg collection saved.');
  };

  return (
    <AppShell title={pageTitle}>
      {loading && !data ? (
        <p className="text-body text-muted">Loading today&apos;s farm summary...</p>
      ) : data ? (
        <div className="flex max-w-4xl flex-col gap-8">
          {error ? <Alert status="critical">{error}</Alert> : null}
          {feedback ? <Alert status="info">{feedback}</Alert> : null}

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <SummarySentence houses={data.houses} />
            {canRecord ? (
              <Button
                onClick={(event) => handleOpenRecordEggs(defaultHouseCode, event.currentTarget)}
                className="self-start sm:self-auto"
              >
                Record eggs
              </Button>
            ) : null}
          </div>

          <HouseBoard houses={data.houses} />

          <FeedSnapshot feed={data.feed} />

          <HealthSnapshot health={data.health} />

          <RecentCollections items={data.recentCollections} />

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <TodoList todos={data.todos} onRecordEggs={handleOpenRecordEggs} />
            <ApprovalList approvals={data.approvals} onResolve={resolveApproval} />
          </div>

          <EggsChart data={data.dailyEggs} />

          <MonthlyTable rows={data.monthly} />

          <RecordEggsDialog
            open={dialogOpen}
            houses={data.houses}
            initialHouseCode={selectedHouseCode || defaultHouseCode}
            openerRef={openerRef}
            onClose={() => setDialogOpen(false)}
            onSave={handleSave}
          />
        </div>
      ) : error ? (
        <Alert status="critical">{error}</Alert>
      ) : null}
    </AppShell>
  );
}
