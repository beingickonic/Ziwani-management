import { Link } from 'react-router-dom';

export function RoleRestrictedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 text-ink">
      <section className="w-full max-w-[400px] rounded-control border border-rule bg-surface p-8">
        <p className="text-section-title text-ink">Ziwani Farm</p>
        <h1 className="mt-1 text-page-title text-ink">Not available for your role</h1>
        <p className="mt-2 text-body text-muted">
          This page is only available to managers and administrators.
        </p>
        <div className="mt-6 border-t border-rule pt-4">
          <Link
            to="/login"
            className="text-body font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Back to sign in
          </Link>
        </div>
      </section>
    </div>
  );
}
