import { AppShell } from '../layouts/AppShell';

export function PlaceholderPage({ title }: { title: string }) {
  return (
    <AppShell title={title}>
      <p className="text-body text-muted">{title} is not built yet.</p>
    </AppShell>
  );
}
