import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import profilePhoto from '../assets/home/profile.webp'
import inspectionPhoto from '../assets/home/virtual-inspection.webp'
import {
  NIGERIAN_LGAS_BY_STATE,
  NIGERIAN_STATES_AND_FCT,
} from '../data/nigerianAdministrativeAreas.js'
import { listProperties } from '../api/properties.js'
import { listSavedProperties } from '../api/saved.js'
import '../Home.css'

const iconShapes = {
  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </>
  ),
  bed: (
    <>
      <path d="M3 19V6m0 9h18v4M3 11h18a2 2 0 0 1 2 2v2H3z" />
      <path d="M7 11V8h5a2 2 0 0 1 2 2v1" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  filter: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2m4 0h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  heart: (
    <path d="M20.8 8.7c0 5.2-8.8 10.2-8.8 10.2S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.8 2.3Z" />
  ),
  home: (
    <>
      <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="5" />
      <path d="m11.5 11.5 9-9m-4 4 3 3m-6-1 3 3" />
    </>
  ),
  location: (
    <>
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  play: <path d="m9 6 10 6-10 6z" />,
  pause: <path d="M8 5h3v14H8zm5 0h3v14h-3z" />,
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 5 5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  bath: (
    <>
      <path d="M4 12V6a3 3 0 0 1 5.8-1M3 12h18v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z" />
      <path d="M7 20v2m10-2v2" />
    </>
  ),
  area: (
    <>
      <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
      <path d="M8 12h8" />
    </>
  ),
  tag: (
    <>
      <path d="M20 13 13 20 4 11V4h7z" />
      <circle cx="8" cy="8" r="1" />
    </>
  ),
}

function HomeIcon({ name, size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconShapes[name]}
    </svg>
  )
}

const categories = ['Self Contain', 'Mini Flat', 'Apartment', 'Duplex']
const listingModes = ['Rent', 'Buy', 'Shortlet']
const listingsPageSize = 3

const stateOptions = NIGERIAN_STATES_AND_FCT.map((state) => ({
  value: state,
  label:
    state === 'Federal Capital Territory'
      ? 'Federal Capital Territory (FCT)'
      : state,
}))

const priceRanges = {
  Rent: [
    { value: 'under-500000', label: 'Under ₦500k/yr', min: 0, max: 500000 },
    { value: '500000-1000000', label: '₦500k–₦1M/yr', min: 500000, max: 1000000 },
    { value: '1000000-5000000', label: '₦1M–₦5M/yr', min: 1000000, max: 5000000 },
    { value: '5000000-10000000', label: '₦5M–₦10M/yr', min: 5000000, max: 10000000 },
    { value: '10000000-plus', label: 'Over ₦10M/yr', min: 10000000 },
  ],
  Buy: [
    { value: 'under-1000000', label: 'Under ₦1M (buy)', min: 0, max: 1000000 },
    { value: '1000000-5000000', label: '₦1M–₦5M (buy)', min: 1000000, max: 5000000 },
    { value: '5000000-10000000', label: '₦5M–₦10M (buy)', min: 5000000, max: 10000000 },
    { value: '10000000-50000000', label: '₦10M–₦50M (buy)', min: 10000000, max: 50000000 },
    { value: '50000000-100000000', label: '₦50M–₦100M (buy)', min: 50000000, max: 100000000 },
    { value: '100000000-plus', label: 'Over ₦100M (buy)', min: 100000000 },
  ],
  Shortlet: [
    { value: 'under-25000', label: 'Under ₦25k/night', min: 0, max: 25000 },
    { value: '25000-50000', label: '₦25k–₦50k/night', min: 25000, max: 50000 },
    { value: '50000-100000', label: '₦50k–₦100k/night', min: 50000, max: 100000 },
    { value: '100000-200000', label: '₦100k–₦200k/night', min: 100000, max: 200000 },
    { value: '200000-plus', label: 'Over ₦200k/night', min: 200000 },
  ],
}

function ProfileHeader({
  onOpenProfile,
  notificationsOpen,
  notificationsEnabled,
  onToggleNotifications,
  onCloseNotifications,
  onNotificationPreferenceChange,
  profile,
  notifications = [],
  onMarkNotificationRead,
}) {
  const notificationButtonRef = useRef(null)
  const notificationPanelRef = useRef(null)
  const displayName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
    'Your account'
  const avatarSource = profile?.avatar_url || profilePhoto

  useEffect(() => {
    if (!notificationsOpen) {
      return undefined
    }

    const handlePointerDown = (event) => {
      const target = event.target
      if (
        !notificationButtonRef.current?.contains(target) &&
        !notificationPanelRef.current?.contains(target)
      ) {
        onCloseNotifications()
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseNotifications()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [notificationsOpen, onCloseNotifications])

  return (
    <header id="home-header" className="rc-home-header">
      <button
        className="rc-home-avatar-button"
        type="button"
        aria-label="Open my profile"
        onClick={onOpenProfile}
      >
        <img className="rc-home-avatar" src={avatarSource} alt="" />
      </button>
      <div className="rc-home-greeting">
        <p>Good morning,</p>
        <h1>{displayName}</h1>
      </div>
      <button
        ref={notificationButtonRef}
        className={`rc-home-notifications${notificationsOpen ? ' is-open' : ''}${notificationsEnabled ? ' is-enabled' : ''}`}
        type="button"
        aria-label={
          notificationsEnabled ? 'Notifications enabled' : 'Notifications paused'
        }
        aria-expanded={notificationsOpen}
        aria-controls="home-notifications-panel"
        onClick={onToggleNotifications}
      >
        <HomeIcon name="bell" size={17} />
        {notificationsEnabled && (
          <span className="rc-home-notification-indicator" aria-hidden="true">
            ON
          </span>
        )}
      </button>
      {notificationsOpen && (
        <section
          className="rc-home-notification-panel"
          id="home-notifications-panel"
          aria-label="Notifications"
          ref={notificationPanelRef}
        >
          <h2>In-app notifications</h2>
          {notifications.length === 0 ? (
            <div className="rc-home-notification-empty" role="status">
              <strong>No new notifications</strong>
              <p>RentCheck updates about your inspections will appear here.</p>
            </div>
          ) : (
            <ul className="rc-home-notification-list">
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <button
                    type="button"
                    className={`rc-home-notification-item${notification.readAt ? ' is-read' : ''}`}
                    onClick={() => onMarkNotificationRead?.(notification.id)}
                  >
                    <strong>{notification.title}</strong>
                    <span>{notification.body}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="rc-home-notification-preference">
            <span>
              <strong>
                {notificationsEnabled
                  ? 'Notifications enabled'
                  : 'Notifications paused'}
              </strong>
              <small>
                Stay updated on your property inspections, booking activities
                and important RentCheck updates.
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label={
                notificationsEnabled
                  ? 'Notifications enabled'
                  : 'Notifications paused'
              }
              checked={notificationsEnabled}
              onChange={(event) =>
                onNotificationPreferenceChange(event.target.checked)
              }
            />
          </label>
        </section>
      )}
    </header>
  )
}

function SearchSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
  placeholder = 'Select',
}) {
  return (
    <label className="rc-home-filter">
      <span>{label}</span>
      <span className="rc-home-select">
        <select
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{placeholder}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <HomeIcon name="chevron" size={14} />
      </span>
    </label>
  )
}

function SearchPanel({
  listingMode,
  onListingModeChange,
  filters,
  onFilterChange,
  filtersExpanded,
  onToggleFilters,
  onSearch,
  onClearFilters,
  canClearFilters,
}) {
  const lgaOptions = (NIGERIAN_LGAS_BY_STATE[filters.state] ?? []).map(
    (lga) => ({ value: lga, label: lga }),
  )

  return (
    <section id="property-search" className="rc-home-search-panel" aria-label="Property search">
      <div className="rc-home-listing-modes" role="group" aria-label="Listing type">
        {listingModes.map((mode) => (
          <button
            key={mode}
            className={`rc-home-listing-mode${listingMode === mode ? ' is-active' : ''}`}
            type="button"
            aria-pressed={listingMode === mode}
            onClick={() => onListingModeChange(mode)}
          >
            <HomeIcon
              name={mode === 'Rent' ? 'key' : mode === 'Buy' ? 'tag' : 'calendar'}
              size={13}
            />
            {mode}
          </button>
        ))}
      </div>

      <div className="rc-home-filter-grid">
        <SearchSelect
          label="State"
          value={filters.state}
          onChange={(value) => onFilterChange('state', value)}
          options={stateOptions}
        />
        <SearchSelect
          label="City / LGA"
          value={filters.lga}
          disabled={!filters.state}
          placeholder={filters.state ? 'Select LGA' : 'Select state first'}
          onChange={(value) => onFilterChange('lga', value)}
          options={lgaOptions}
        />
        <SearchSelect
          label="Property Type"
          value={filters.propertyType}
          onChange={(value) => onFilterChange('propertyType', value)}
          options={categories.map((category) => ({
            value: category,
            label: category,
          }))}
        />
        <SearchSelect
          label="Price Range"
          value={filters.priceRange}
          onChange={(value) => onFilterChange('priceRange', value)}
          options={priceRanges[listingMode]}
        />
      </div>

      {filtersExpanded && (
        <div className="rc-home-extra-filters">
          <label>
            <input
              checked={filters.furnished}
              onChange={(event) => onFilterChange('furnished', event.target.checked)}
              type="checkbox"
            />
            Furnished
          </label>
          <label>
            <input
              checked={filters.virtualTour}
              onChange={(event) => onFilterChange('virtualTour', event.target.checked)}
              type="checkbox"
            />
            Virtual tour
          </label>
        </div>
      )}

      <button
        className="rc-home-search-button"
        type="button"
        onClick={onSearch}
      >
        <HomeIcon name="search" size={18} />
        Search
      </button>
      <div className="rc-home-search-actions">
        <button
          className="rc-home-filter-toggle"
          type="button"
          aria-expanded={filtersExpanded}
          onClick={onToggleFilters}
        >
          <HomeIcon name="filter" size={15} />
          Filter search option
          <HomeIcon name="chevron" size={13} />
        </button>
        <button
          className="rc-home-clear-filters"
          type="button"
          disabled={!canClearFilters}
          onClick={onClearFilters}
        >
          Clear filters
        </button>
      </div>
    </section>
  )
}

function InspectionCard({
  requested,
  onBook,
  upcomingInspection,
  upcomingCount,
  onCancelInspection,
  onViewAllInspections,
}) {
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false)

  return (
    <section id="virtual-inspection" className="rc-home-inspection">
      <div className="rc-home-inspection-card">
        <img
          src={inspectionPhoto}
          alt="Hands using a phone to view a home during a virtual inspection"
        />
        <h2>See your next home without being there.</h2>
        <p>
          Book a virtual inspection and let an agent walk you through the space.
          Explore the rooms, ask questions and get a closer look from wherever
          you are.
        </p>
        <button
          className="rc-home-inspection-button"
          type="button"
          onClick={onBook}
        >
          {requested ? 'Virtual Inspection Selected' : 'Book a Virtual Inspection'}
        </button>
        {requested && (
          <p className="rc-home-inspection-status" role="status">
            Your inspection preference is saved to your account.
          </p>
        )}
        {upcomingInspection && (
          <div className="rc-home-inspection-booking">
            <span className="rc-home-inspection-booking-label">
              Next inspection
            </span>
            <h3>{upcomingInspection.property.name}</h3>
            <p>{upcomingInspection.property.description}</p>
            <p>
              {formatInspectionDate(upcomingInspection.date)} at{' '}
              {upcomingInspection.time}
            </p>
            <p>Agent: {upcomingInspection.property.agent}</p>
            {isConfirmingCancel ? (
              <div
                className="rc-home-inspection-confirm"
                role="group"
                aria-label="Confirm inspection cancellation"
              >
                <p>Cancel this inspection?</p>
                <div className="rc-home-inspection-confirm-actions">
                  <button
                    type="button"
                    className="rc-home-inspection-keep"
                    onClick={() => setIsConfirmingCancel(false)}
                  >
                    Keep Booking
                  </button>
                  <button
                    type="button"
                    className="rc-home-inspection-confirm-cancel"
                    onClick={() => {
                      onCancelInspection(upcomingInspection.id)
                      setIsConfirmingCancel(false)
                    }}
                  >
                    Confirm Cancellation
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="rc-home-inspection-cancel"
                onClick={() => setIsConfirmingCancel(true)}
              >
                Cancel Inspection
              </button>
            )}
            {upcomingCount > 1 && onViewAllInspections && (
              <button
                type="button"
                className="rc-home-inspection-view-all"
                onClick={onViewAllInspections}
              >
                View all {upcomingCount} upcoming inspections
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function PropertyCard({
  property,
  listingMode,
  saved,
  tourPlaying,
  onOpen,
  onOpenVideo,
  onToggleSaved,
}) {
  const price = property[listingMode.toLowerCase()]
  const period = listingMode === 'Rent' ? '/yr' : listingMode === 'Shortlet' ? '/night' : ''
  const hasVideo = Boolean(property.videoUrl)

  return (
    <article className="rc-home-property-card" data-property-id={property.id}>
      <button
        className="rc-home-property-open"
        type="button"
        aria-label={`View details for ${property.category} at ${property.location}`}
        onClick={() => onOpen(property, listingMode)}
      />
      <div className="rc-home-property-image">
        <img src={property.image} alt={`${property.category} interior`} />
        <button
          className={`rc-home-tour${hasVideo ? '' : ' is-unavailable'}${tourPlaying ? ' is-playing' : ''}`}
          type="button"
          aria-label={
            hasVideo
              ? `${tourPlaying ? 'Pause' : 'Play'} video for ${property.category}`
              : `Video unavailable for ${property.category}`
          }
          aria-pressed={hasVideo ? tourPlaying : undefined}
          disabled={!hasVideo}
          onClick={(event) => {
            event.stopPropagation()
            onOpenVideo(property, event.currentTarget)
          }}
        >
          <HomeIcon name={tourPlaying ? 'pause' : 'play'} size={14} />
          <span>
            {hasVideo
              ? tourPlaying
                ? 'Pause video'
                : 'Play video'
              : 'Video unavailable'}
          </span>
        </button>
        <button
          className={`rc-home-save${saved ? ' is-saved' : ''}`}
          type="button"
          aria-label={
            saved
              ? `Remove ${property.category} from saved properties`
              : `Save ${property.category} to saved properties`
          }
          aria-pressed={saved}
          onClick={(event) => {
            event.stopPropagation()
            onToggleSaved()
          }}
        >
          <HomeIcon name="heart" size={16} />
        </button>
      </div>
      <div className="rc-home-property-details">
        <div className="rc-home-property-title">
          <h3>{property.category}</h3>
          <p>
            ₦{price.toLocaleString('en-NG')}
            <span>{period}</span>
          </p>
        </div>
        <p className="rc-home-property-description">
          Building type, property condition, bedrooms, bathrooms and furnishing.
        </p>
        <div className="rc-home-property-meta">
          <p className="rc-home-property-location">
            <HomeIcon name="location" size={12} />
            {property.location}
          </p>
          <div className="rc-home-property-specs" aria-label="Property features">
            <span>
              <HomeIcon name="bed" size={11} />
              {property.bedrooms}
            </span>
            <span>
              <HomeIcon name="bath" size={11} />
              {property.bathrooms}
            </span>
            <span>
              <HomeIcon name="area" size={11} />
              {property.area}
            </span>
          </div>
        </div>
      </div>
    </article>
  )
}

function PropertyVideoDialog({ property, onClose, onPlaybackChange, triggerRef }) {
  const [videoFailed, setVideoFailed] = useState(false)
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)

  useEffect(() => {
    const videoTrigger = triggerRef.current
    const wasDocumentLocked =
      document.documentElement.classList.contains('rc-screen-locked')
    const wasBodyLocked = document.body.classList.contains('rc-screen-locked')
    if (!wasDocumentLocked) {
      document.documentElement.classList.add('rc-screen-locked')
    }
    if (!wasBodyLocked) {
      document.body.classList.add('rc-screen-locked')
    }
    closeButtonRef.current?.focus()

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }

      if (event.key !== 'Tab') return
      const focusableElements = dialogRef.current?.querySelectorAll(
        'button:not(:disabled), video[controls]',
      )
      if (!focusableElements?.length) {
        event.preventDefault()
        dialogRef.current?.focus()
        return
      }

      const firstElement = focusableElements[0]
      const lastElement = focusableElements[focusableElements.length - 1]
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault()
        lastElement.focus()
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault()
        firstElement.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      if (!wasDocumentLocked) {
        document.documentElement.classList.remove('rc-screen-locked')
      }
      if (!wasBodyLocked) {
        document.body.classList.remove('rc-screen-locked')
      }
      if (videoTrigger?.isConnected) videoTrigger.focus()
    }
  }, [onClose, triggerRef])

  return (
    <div
      className="rc-home-video-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="rc-home-video-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rc-home-video-title"
        tabIndex={-1}
      >
        <header className="rc-home-video-header">
          <h2 id="rc-home-video-title">Property video</h2>
          <button
            ref={closeButtonRef}
            className="rc-home-video-close"
            type="button"
            aria-label="Close property video"
            onClick={onClose}
          >
            <HomeIcon name="close" size={18} />
          </button>
        </header>
        {videoFailed ? (
          <p className="rc-home-video-unavailable" role="status">
            Video unavailable for this property.
          </p>
        ) : (
          <video
            className="rc-home-video-player"
            src={property.videoUrl}
            controls
            playsInline
            preload="metadata"
            aria-label={`Video for ${property.category} at ${property.location}`}
            onPlay={() => onPlaybackChange(property.id, true)}
            onPause={() => onPlaybackChange(property.id, false)}
            onEnded={() => onPlaybackChange(property.id, false)}
            onError={() => {
              setVideoFailed(true)
              onPlaybackChange(property.id, false)
            }}
          />
        )}
      </section>
    </div>
  )
}

export function BottomNavigation({ activeItem, onSelect }) {
  const items = [
    { id: 'home', label: 'Home', icon: 'home', target: 'home-top' },
    { id: 'search', label: 'Search', icon: 'search', target: 'property-search' },
    { id: 'saved', label: 'Saved', icon: 'heart', target: 'property-listings' },
    {
      id: 'inspection',
      label: 'Inspection',
      icon: 'calendar',
      target: 'virtual-inspection',
    },
    { id: 'profile', label: 'Profile', icon: 'user', target: 'home-header' },
  ]

  return (
    <nav className="rc-home-bottom-navigation" aria-label="Main app navigation">
      {items.map((item) => (
        <button
          key={item.id}
          className={`rc-home-nav-item${activeItem === item.id ? ' is-active' : ''}`}
          type="button"
          aria-label={item.label}
          aria-current={activeItem === item.id ? 'page' : undefined}
          onClick={() => onSelect(item.id, item.target)}
        >
          <HomeIcon name={item.icon} size={18} />
          {activeItem === item.id && <span>{item.label}</span>}
        </button>
      ))}
    </nav>
  )
}

const noop = () => {}

function formatInspectionDate(date) {
  if (!date) return ''

  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function getInspectionTimestamp(inspection) {
  const timestamp = Date.parse(`${inspection.date} ${inspection.time}`)
  return Number.isNaN(timestamp) ? Number.MAX_SAFE_INTEGER : timestamp
}

function HomeScreen({
  onOpenProperty,
  onOpenInspections,
  onOpenProfile,
  savedIds = [],
  onToggleSaved = noop,
  profile,
  inspectionRequested = false,
  onInspectionPreferenceChange = noop,
  notificationsEnabled = false,
  onNotificationsPreferenceChange = noop,
  notifications = [],
  onMarkNotificationRead = noop,
  activeNavItem = 'home',
  onActiveNavChange = noop,
  savedOnly = false,
  onSavedOnlyChange: setSavedOnly = noop,
  navigationRequest = null,
  onNavigationRequestHandled = noop,
  inspections = [],
  onCancelInspection = noop,
}) {
  const [listingMode, setListingMode] = useState('Rent')
  const [activeCategory, setActiveCategory] = useState('Self Contain')
  const [filters, setFilters] = useState({
    state: '',
    lga: '',
    propertyType: '',
    priceRange: '',
    furnished: false,
    virtualTour: false,
  })
  const [appliedFilters, setAppliedFilters] = useState(null)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [searchSubmitted, setSearchSubmitted] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const [listingResult, setListingResult] = useState({
    key: '',
    items: [],
    total: 0,
    status: 'loading',
    error: '',
  })
  const [loadMoreState, setLoadMoreState] = useState({
    key: '',
    loading: false,
    error: '',
  })
  const [lastNavRequestId, setLastNavRequestId] = useState(
    () => navigationRequest?.id ?? 0,
  )
  if (navigationRequest && navigationRequest.id !== lastNavRequestId) {
    setLastNavRequestId(navigationRequest.id)
    if (navigationRequest.item === 'saved') {
      setAppliedFilters(null)
      setSearchSubmitted(false)
      setShowMore(false)
    }
  }
  const [activeVideoProperty, setActiveVideoProperty] = useState(null)
  const [playingVideoId, setPlayingVideoId] = useState(null)
  const videoTriggerRef = useRef(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)

  const openPropertyVideo = (property, trigger) => {
    videoTriggerRef.current = trigger
    setActiveVideoProperty(property)
  }

  const closePropertyVideo = useCallback(() => {
    setPlayingVideoId((currentId) =>
      currentId === activeVideoProperty?.id ? null : currentId,
    )
    setActiveVideoProperty(null)
  }, [activeVideoProperty])

  const handleVideoPlaybackChange = useCallback((propertyId, isPlaying) => {
    setPlayingVideoId((currentId) =>
      isPlaying ? propertyId : currentId === propertyId ? null : currentId,
    )
  }, [])

  const updateFilter = (key, value) => {
    setFilters((currentFilters) => ({
      ...currentFilters,
      [key]: value,
      ...(key === 'state' ? { lga: '' } : {}),
    }))
  }

  const handleListingModeChange = (mode) => {
    setListingMode(mode)
    setFilters((currentFilters) => ({ ...currentFilters, priceRange: '' }))
    setAppliedFilters(null)
    setSearchSubmitted(false)
    setShowMore(false)
    setSavedOnly(false)
    onActiveNavChange('home')
  }

  const scrollToSection = (sectionId) => {
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  useEffect(() => {
    if (!navigationRequest) {
      return
    }

    document.getElementById(navigationRequest.target)?.scrollIntoView({
      behavior: 'auto',
      block: 'start',
    })
    onNavigationRequestHandled()
  }, [navigationRequest, onNavigationRequestHandled])

  const handleSearch = () => {
    const category = filters.propertyType || activeCategory
    setAppliedFilters({
      ...filters,
      listingMode,
      propertyType: category,
    })
    setActiveCategory(category)
    setSearchSubmitted(true)
    setSavedOnly(false)
    setShowMore(false)
    onActiveNavChange('home')
    scrollToSection('property-listings')
  }

  const handleClearFilters = () => {
    setFilters({
      state: '',
      lga: '',
      propertyType: '',
      priceRange: '',
      furnished: false,
      virtualTour: false,
    })
    setAppliedFilters(null)
    setSearchSubmitted(false)
    setActiveCategory(categories[0])
    setShowMore(false)
    setSavedOnly(false)
    onActiveNavChange('home')
  }

  const handleCategoryChange = (category) => {
    setActiveCategory(category)
    setFilters((currentFilters) => ({
      ...currentFilters,
      propertyType: category,
    }))
    setAppliedFilters(null)
    setSearchSubmitted(false)
    setShowMore(false)
    setSavedOnly(false)
    onActiveNavChange('home')
  }

  const canClearFilters =
    Boolean(
      filters.state ||
        filters.lga ||
        filters.propertyType ||
        filters.priceRange ||
        filters.furnished ||
        filters.virtualTour,
    ) ||
    searchSubmitted ||
    savedOnly ||
    activeCategory !== categories[0]

  const propertyQuery = useMemo(() => {
    if (savedOnly) return null

    const selectedPriceRange = appliedFilters?.priceRange
      ? priceRanges[listingMode].find(
          ({ value }) => value === appliedFilters.priceRange,
        )
      : null

    return {
      mode: listingMode.toLowerCase(),
      category: appliedFilters?.propertyType || activeCategory,
      state: appliedFilters?.state || '',
      lga: appliedFilters?.lga || '',
      priceMin: selectedPriceRange?.min ?? '',
      priceMax: selectedPriceRange?.max ?? '',
      furnished: appliedFilters?.furnished ? 'true' : '',
      virtualTour: appliedFilters?.virtualTour ? 'true' : '',
    }
  }, [activeCategory, appliedFilters, listingMode, savedOnly])
  const listingQueryKey = savedOnly ? 'saved' : JSON.stringify(propertyQuery)
  const listingQueryKeyRef = useRef(listingQueryKey)
  const listings = listingResult.key === listingQueryKey ? listingResult.items : []
  const listingsTotal =
    listingResult.key === listingQueryKey ? listingResult.total : 0
  const listingsStatus =
    listingResult.key === listingQueryKey ? listingResult.status : 'loading'
  const listingsError =
    listingResult.key === listingQueryKey ? listingResult.error : ''
  const loadingMore =
    loadMoreState.key === listingQueryKey ? loadMoreState.loading : false
  const loadMoreError =
    loadMoreState.key === listingQueryKey ? loadMoreState.error : ''
  const hasMorePages =
    !savedOnly && listings.length < listingsTotal

  useEffect(() => {
    let active = true
    const requestKey = savedOnly ? 'saved' : JSON.stringify(propertyQuery)
    listingQueryKeyRef.current = requestKey

    const request = savedOnly
      ? listSavedProperties().then((result) => ({
          items: result.items,
          total: result.items.length,
        }))
      : listProperties({
          ...propertyQuery,
          page: 1,
          pageSize: listingsPageSize,
        })

    request
      .then((result) => {
        if (!active) return
        setListingResult({
          key: requestKey,
          items: result.items,
          total: result.total,
          status: 'ready',
          error: '',
        })
      })
      .catch((error) => {
        if (!active) return
        setListingResult({
          key: requestKey,
          items: [],
          total: 0,
          status: 'error',
          error: error.message || 'Could not load homes.',
        })
      })

    return () => {
      active = false
    }
  }, [propertyQuery, savedOnly])

  const handleSeeMore = async () => {
    if (savedOnly) {
      setShowMore((showingMore) => !showingMore)
      return
    }

    if (loadingMore) return

    const requestKey = listingQueryKey
    if (!hasMorePages) {
      setListingResult((currentResult) =>
        currentResult.key === requestKey
          ? {
              ...currentResult,
              items: currentResult.items.slice(0, listingsPageSize),
            }
          : currentResult,
      )
      return
    }

    const nextPage = Math.ceil(listings.length / listingsPageSize) + 1
    setLoadMoreState({ key: requestKey, loading: true, error: '' })

    try {
      const result = await listProperties({
        ...propertyQuery,
        page: nextPage,
        pageSize: listingsPageSize,
      })
      if (listingQueryKeyRef.current !== requestKey) return
      setListingResult((currentResult) => {
        if (currentResult.key !== requestKey) return currentResult
        const currentIds = new Set(
          currentResult.items.map((property) => property.id),
        )
        return {
          ...currentResult,
          items: [
            ...currentResult.items,
            ...result.items.filter((property) => !currentIds.has(property.id)),
          ],
          total: result.total,
        }
      })
      setLoadMoreState({ key: requestKey, loading: false, error: '' })
    } catch (error) {
      if (listingQueryKeyRef.current === requestKey) {
        setLoadMoreState({
          key: requestKey,
          loading: false,
          error: error.message || 'Could not load more homes.',
        })
      }
    }
  }

  const handleToggleSaved = async (propertyId) => {
    const wasSaved = savedIds.includes(propertyId)
    const succeeded = await onToggleSaved(propertyId)
    if (succeeded === false || !savedOnly || !wasSaved) return

    const requestKey = listingQueryKey
    setListingResult((currentResult) => {
      if (currentResult.key !== requestKey) return currentResult
      const items = currentResult.items.filter(
        (property) => property.id !== propertyId,
      )
      return { ...currentResult, items, total: items.length }
    })
  }

  const visibleListings =
    savedOnly && !showMore
      ? listings.slice(0, listingsPageSize)
      : listings
  const canSeeMore = savedOnly
    ? listings.length > listingsPageSize
    : listingsTotal > listingsPageSize
  const seeMoreLabel = savedOnly
    ? showMore
      ? 'See less'
      : 'See more'
    : loadingMore
      ? 'Loading…'
      : hasMorePages
        ? 'See more'
        : 'See less'

  const handleBottomNavigation = (item, target) => {
    if (item === 'inspection' && onOpenInspections) {
      onOpenInspections()
      return
    }

    if (item === 'profile' && onOpenProfile) {
      onOpenProfile()
      return
    }

    onActiveNavChange(item)
    setSavedOnly(item === 'saved')
    if (item === 'saved') {
      setAppliedFilters(null)
      setSearchSubmitted(false)
    }
    setShowMore(false)
    scrollToSection(target)
  }

  const upcomingInspections = inspections
    .filter(({ status }) => status === 'upcoming')
    .sort(
      (first, second) =>
        getInspectionTimestamp(first) - getInspectionTimestamp(second),
    )
  const nextUpcomingInspection = upcomingInspections[0]

  return (
    <main className="rc-mobile-canvas rc-home-screen">
      <div className="rc-home-scroll">
        <div id="home-top">
          <ProfileHeader
            profile={profile}
            onOpenProfile={onOpenProfile}
            notificationsOpen={notificationsOpen}
            notificationsEnabled={notificationsEnabled}
            onToggleNotifications={() =>
              setNotificationsOpen((isOpen) => !isOpen)
            }
            onCloseNotifications={() => setNotificationsOpen(false)}
            onNotificationPreferenceChange={onNotificationsPreferenceChange}
            notifications={notifications}
            onMarkNotificationRead={onMarkNotificationRead}
          />
          <SearchPanel
            listingMode={listingMode}
            onListingModeChange={handleListingModeChange}
            filters={filters}
            onFilterChange={updateFilter}
            filtersExpanded={filtersExpanded}
            onToggleFilters={() => setFiltersExpanded((isExpanded) => !isExpanded)}
            onSearch={handleSearch}
            onClearFilters={handleClearFilters}
            canClearFilters={canClearFilters}
          />
        </div>

        <InspectionCard
          key={nextUpcomingInspection?.id ?? 'no-inspection'}
          requested={inspectionRequested}
          onBook={() => onInspectionPreferenceChange(!inspectionRequested)}
          upcomingInspection={nextUpcomingInspection}
          upcomingCount={upcomingInspections.length}
          onCancelInspection={onCancelInspection}
          onViewAllInspections={onOpenInspections}
        />

        <nav className="rc-home-categories" aria-label="Property categories">
          {categories.map((category) => (
            <button
              key={category}
              className={`rc-home-category${activeCategory === category ? ' is-active' : ''}`}
              type="button"
              aria-pressed={activeCategory === category}
              onClick={() => handleCategoryChange(category)}
            >
              {category}
            </button>
          ))}
        </nav>

        <section id="property-listings" className="rc-home-listings">
          <div className="rc-home-listings-heading">
            <h2>{savedOnly ? 'Saved homes' : activeCategory}</h2>
            {canSeeMore && (
              <button
                className="rc-home-see-more"
                type="button"
                disabled={loadingMore}
                onClick={handleSeeMore}
              >
                {seeMoreLabel}
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
          {searchSubmitted && listingsStatus === 'ready' && (
            <p className="rc-home-search-summary" role="status">
              {listingsTotal
                ? `Showing ${listingsTotal} ${listingMode.toLowerCase()} homes`
                : 'No homes match these filters yet.'}
            </p>
          )}
          {listingsStatus === 'loading' ? (
            <div className="rc-home-empty" role="status">
              <strong>Loading homes…</strong>
            </div>
          ) : listingsStatus === 'error' ? (
            <div className="rc-home-empty" role="alert">
              <strong>Could not load homes</strong>
              <p>{listingsError}</p>
            </div>
          ) : visibleListings.length ? (
            <div className="rc-home-property-list">
              {visibleListings.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  listingMode={listingMode}
                  saved={savedIds.includes(property.id)}
                  tourPlaying={playingVideoId === property.id}
                  onOpen={onOpenProperty}
                  onOpenVideo={openPropertyVideo}
                  onToggleSaved={() => handleToggleSaved(property.id)}
                />
              ))}
            </div>
          ) : (
            <div className="rc-home-empty" role="status">
              <strong>
                {savedOnly ? 'No saved homes yet' : 'No matching homes'}
              </strong>
              <p>
                {savedOnly
                  ? 'Tap the heart on a property to save it here.'
                  : 'Try adjusting your filters to find available homes.'}
              </p>
              {!savedOnly && (
                <button type="button" onClick={handleClearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          )}
          {loadMoreError && (
            <p className="rc-home-search-summary" role="alert">
              {loadMoreError}
            </p>
          )}
        </section>

        <section id="home-request" className="rc-home-request">
          <h2>Tell us what you&apos;re looking for</h2>
          <p>
            Have a specific property in mind? Share your requirements, and
            we&apos;ll connect you with agents and real estate companies who can
            help you find it.
          </p>
          <button type="button" title="Not available yet" disabled>
            Make a Request
          </button>
        </section>
      </div>
      <BottomNavigation
        activeItem={activeNavItem}
        onSelect={handleBottomNavigation}
      />
      {activeVideoProperty && (
        <PropertyVideoDialog
          property={activeVideoProperty}
          onClose={closePropertyVideo}
          onPlaybackChange={handleVideoPlaybackChange}
          triggerRef={videoTriggerRef}
        />
      )}
    </main>
  )
}

export default HomeScreen
