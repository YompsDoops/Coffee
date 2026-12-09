import { Link, useLocation } from 'react-router-dom';

/** Line icons from the approved mockup (24×24, 1.5 stroke). */
const ICONS = {
  journal: (
    <>
      <path d="M6 3h11a2 2 0 0 1 2 2v16H8a2 2 0 0 1-2-2z" />
      <path d="M6 17a2 2 0 0 1 2-2h11" />
      <path d="M10 7h5" />
    </>
  ),
  cupboard: (
    <>
      <path d="M4 3h16v18H4z" />
      <path d="M4 12h16" />
      <path d="M8 7.5h1.5M8 16.5h1.5" />
      <path d="M13 6h3l-.4 4h-2.2z" />
    </>
  ),
  fame: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4M9 21h6M10 17h4l1 4H9z" />
    </>
  ),
  profile: (
    <>
      <path d="M12 3l9 9-9 9-9-9z" />
      <path d="M12 8l4 4-4 4-4-4z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
    </>
  ),
};

const DESTINATIONS = [
  { to: '/', label: 'Journal', icon: ICONS.journal },
  { to: '/cupboard', label: 'Cupboard', icon: ICONS.cupboard },
  { to: '/fame', label: 'Hall of Fame', icon: ICONS.fame },
  { to: '/profile', label: 'Profile', icon: ICONS.profile },
  { to: '/settings', label: 'Settings', icon: ICONS.settings },
] as const;

/** Pages under a tab that keep that tab lit (they are passed `state.tab` by the link that opened them). */
const UNDER_A_TAB = /^\/beans\/[^/]+$/;

/** The app's only navigation: a fixed bottom bar (no top tabs, owner's decision). */
export function BottomNav() {
  const { pathname, state } = useLocation();
  const from = UNDER_A_TAB.test(pathname) ? (state as { tab?: unknown } | null)?.tab : undefined;
  const current = typeof from === 'string' ? from : pathname.startsWith('/settings') ? '/settings' : pathname;
  return (
    <nav className="nav" aria-label="App">
      {DESTINATIONS.map((d) => (
        <Link key={d.to} to={d.to} aria-current={current === d.to ? 'page' : undefined}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {d.icon}
          </svg>
          {d.label}
        </Link>
      ))}
    </nav>
  );
}
