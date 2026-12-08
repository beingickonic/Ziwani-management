import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { formatRoleLabel } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { applyTheme, getInitialTheme, saveTheme, type Theme } from '../lib/theme';

interface NavGroup {
  heading?: string;
  items: { label: string; to: string }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    items: [{ label: 'Today', to: '/today' }],
  },
  {
    heading: 'Daily records',
    items: [
      { label: 'Eggs', to: '/eggs' },
      { label: 'Feed', to: '/feed' },
      { label: 'Mortality', to: '/mortality' },
    ],
  },
  {
    heading: 'Flocks and health',
    items: [
      { label: 'Houses', to: '/houses' },
      { label: 'Flocks', to: '/flocks' },
      { label: 'Health', to: '/health' },
      { label: 'Hatchery', to: '/hatchery' },
    ],
  },
  {
    heading: 'Money',
    items: [
      { label: 'Finance', to: '/finance' },
      { label: 'Suppliers', to: '/suppliers' },
    ],
  },
  {
    heading: 'Sales',
    items: [{ label: 'Customers and orders', to: '/customers-orders' }],
  },
  {
    items: [{ label: 'Reports', to: '/reports' }],
  },
  {
    heading: 'Admin',
    items: [{ label: 'Users', to: '/users' }],
  },
];

interface AppShellProps {
  title: string;
  children: ReactNode;
}

export function AppShell({ title, children }: AppShellProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  const handleToggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    saveTheme(next);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-surface px-4 py-5">
      <div>
        <p className="px-2 text-section-title text-ink">Ziwani Farm</p>

        <nav aria-label="Main navigation" className="mt-6 flex flex-col gap-5">
          {NAV_GROUPS.map((group, groupIndex) => (
            <div key={group.heading ?? `group-${groupIndex}`}>
              {group.heading ? (
                <p className="mb-1.5 px-2 text-label text-muted">{group.heading}</p>
              ) : null}
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const isActive = location.pathname === item.to;
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        onClick={() => setDrawerOpen(false)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`block rounded-control px-2.5 py-2 text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                          isActive
                            ? 'bg-pine font-medium text-pine-foreground'
                            : 'text-ink hover:bg-paper'
                        }`}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="mt-6 border-t border-rule px-2 pt-4">
        <p className="text-body font-medium text-ink">{user?.fullName}</p>
        <p className="text-label text-muted">{user ? formatRoleLabel(user.role) : ''}</p>
        <Button variant="text" onClick={handleSignOut} className="mt-2">
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-paper text-ink">
      {/* Desktop sidebar */}
      <aside className="hidden w-[220px] shrink-0 border-r border-rule bg-surface md:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[220px] border-r border-rule bg-surface">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-rule bg-paper px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <Button
              variant="text"
              onClick={() => setDrawerOpen(true)}
              className="md:hidden"
              aria-expanded={drawerOpen}
            >
              Menu
            </Button>
            <h1 className="text-page-title text-ink">{title}</h1>
          </div>
          <Button variant="text" onClick={handleToggleTheme} className="pr-0">
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </Button>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
