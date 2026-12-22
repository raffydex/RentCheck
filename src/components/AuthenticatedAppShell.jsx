import rentcheckLockup from '../assets/onboarding/rentcheck-lockup.svg'

const navigationItems = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'search', label: 'Search', icon: 'search' },
  { id: 'saved', label: 'Saved Properties', icon: 'saved' },
  { id: 'inspection', label: 'Inspections', icon: 'inspection' },
  { id: 'profile', label: 'Profile', icon: 'profile' },
]

function NavigationIcon({ name }) {
  const paths = {
    home: <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1V10Z" />,
    search: (
      <>
        <circle cx="10.8" cy="10.8" r="6.8" />
        <path d="m16 16 5 5" />
      </>
    ),
    saved: <path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11a4.8 4.8 0 0 1 8.8-2.6 4.8 4.8 0 0 1 8.8 2.6Z" />,
    inspection: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4m10-4v4M3 10h18" />
      </>
    ),
    profile: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
  }

  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  )
}

function AuthenticatedAppShell({ activeItem, onNavigate, children }) {
  return (
    <div className="rc-app-shell">
      <aside className="rc-app-shell__sidebar">
        <img
          className="rc-app-shell__logo"
          src={rentcheckLockup}
          alt="RentCheck"
        />
        <nav className="rc-app-shell__navigation" aria-label="Main navigation">
          {navigationItems.map((item) => (
            <button
              key={item.id}
              className={`rc-app-shell__nav-item${activeItem === item.id ? ' is-active' : ''}`}
              type="button"
              aria-current={activeItem === item.id ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <NavigationIcon name={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>
      <div className="rc-app-shell__main">{children}</div>
    </div>
  )
}

export default AuthenticatedAppShell
