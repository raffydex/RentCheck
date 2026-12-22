import { useCallback, useEffect, useRef, useState } from 'react'
import '../Home.css'
import '../MyInspections.css'

const inspectionTabs = [
  { id: 'ongoing', label: 'Ongoing' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'last-meeting', label: 'Last Meeting' },
]

const navItems = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'search', label: 'Search', icon: 'search' },
  { id: 'saved', label: 'Saved', icon: 'heart' },
  { id: 'inspection', label: 'Inspections', icon: 'calendar' },
  { id: 'profile', label: 'Profile', icon: 'profile' },
]

const iconShapes = {
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 2.5 2.5L16 9" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  chevron: <path d="m9 18 6-6-6-6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  camera: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="3" />
      <path d="m16 10 5-3v10l-5-3" />
    </>
  ),
  videoOff: (
    <>
      <path d="M3 3 21 21" />
      <path d="M10 6H6a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-1" />
      <path d="m16 10 5-3v10l-5-3" />
    </>
  ),
  heart: (
    <path d="M20.8 8.7c0 5.2-8.8 10.2-8.8 10.2S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.8 2.3Z" />
  ),
  home: <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  location: (
    <>
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m10 8 6 4-6 4z" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 5 5" />
    </>
  ),
}

function InspectionIcon({ name, size = 18 }) {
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

function InspectionsBottomNavigation({ onNavigate }) {
  return (
    <nav
      className="rc-home-bottom-navigation rc-inspections-bottom-navigation"
      aria-label="Main app navigation"
    >
      {navItems.map((item) => (
        <button
          key={item.id}
          className={`rc-home-nav-item${item.id === 'inspection' ? ' is-active' : ''}`}
          type="button"
          aria-label={item.label}
          aria-current={item.id === 'inspection' ? 'page' : undefined}
          onClick={() => onNavigate(item.id)}
        >
          <InspectionIcon name={item.icon} size={18} />
          {item.id === 'inspection' && <span>{item.label}</span>}
        </button>
      ))}
    </nav>
  )
}

function formatInspectionDate(date, options) {
  if (!date) return ''

  const [year, month, day] = date.split('-').map(Number)
  const parsedDate = new Date(year, month - 1, day)
  return parsedDate.toLocaleDateString('en-US', options)
}

function InspectionCardButton({ icon, children, onClick, variant = 'primary' }) {
  return (
    <button
      className={`rc-inspection-card-button is-${variant}`}
      type="button"
      onClick={onClick}
    >
      <span className="rc-inspection-card-button-label">
        <InspectionIcon name={icon} size={18} />
        {children}
      </span>
      <InspectionIcon name="chevron" size={18} />
    </button>
  )
}

function RecordingAction({ inspection, onOpenRecording }) {
  const actionContent = (
    <>
      <span className="rc-inspection-card-button-label">
        <InspectionIcon name="play" size={18} />
        View Recording
      </span>
      <InspectionIcon name="chevron" size={18} />
    </>
  )

  return (
    <button
      className={`rc-inspection-card-button is-recording${inspection.recordingUrl ? '' : ' is-unavailable'}`}
      type="button"
      aria-label={
        inspection.recordingUrl
          ? 'View Recording'
          : 'View Recording details; no recording is attached'
      }
      aria-haspopup="dialog"
      onClick={(event) => onOpenRecording(inspection, event.currentTarget)}
    >
      {actionContent}
    </button>
  )
}

function InspectionEmptyState({ icon, title, description, onViewUpcoming }) {
  return (
    <div className="rc-inspection-empty">
      <span className="rc-inspection-empty-icon">
        <InspectionIcon name={icon} size={24} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {onViewUpcoming && (
        <button type="button" onClick={onViewUpcoming}>
          View Upcoming Inspections
        </button>
      )}
    </div>
  )
}

function OngoingInspection({ inspections, onJoinVirtualCall, onViewUpcoming }) {
  if (inspections.length === 0) {
    return (
      <section
        id="inspection-card-panel"
        className="rc-inspection-tab-panel"
        role="tabpanel"
        aria-labelledby="inspection-tab-ongoing"
      >
        <InspectionEmptyState
          icon="clock"
          title="No Ongoing Inspections"
          description="You don't have any active property inspections at the moment."
          onViewUpcoming={onViewUpcoming}
        />
      </section>
    )
  }

  return (
    <section
      id="inspection-card-panel"
      className="rc-inspection-tab-panel"
      role="tabpanel"
      aria-labelledby="inspection-tab-ongoing"
    >
      <header className="rc-inspection-content-heading">
        <div className="rc-inspection-heading-copy">
          <span className="rc-inspection-live-indicator">
            <span aria-hidden="true" />
            LIVE
          </span>
          <h2>Inspection in Progress</h2>
          <p>Join now to view your property inspection virtually.</p>
        </div>
      </header>

      <div className="rc-inspection-card-list">
        {inspections.map((inspection) => (
          <article className="rc-inspection-card" key={inspection.id}>
            <div className="rc-inspection-image-wrap">
              <img
                className="rc-inspection-property-image"
                src={inspection.property.image}
                alt={inspection.property.imageAlt}
              />
              <span className="rc-inspection-image-live">
                <span aria-hidden="true" />
                LIVE
              </span>
            </div>
            <div className="rc-inspection-card-details">
              <h3>{inspection.property.name}</h3>
              <p className="rc-inspection-property-type">
                {inspection.property.description}
              </p>
              <p className="rc-inspection-agent">
                Agent: {inspection.property.agent}
              </p>
              {inspection.startTime && (
                <span className="rc-inspection-started">
                  Started: {inspection.startTime}
                </span>
              )}
              <button
                className="rc-inspection-live-button"
                type="button"
                onClick={() => onJoinVirtualCall(inspection)}
              >
                <InspectionIcon name="camera" size={18} />
                Join Virtual Inspection
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function UpcomingInspections({ inspections, onViewDetails }) {
  if (inspections.length === 0) {
    return (
      <section
        id="inspection-card-panel"
        className="rc-inspection-tab-panel"
        role="tabpanel"
        aria-labelledby="inspection-tab-upcoming"
      >
        <InspectionEmptyState
          icon="calendar"
          title="No Upcoming Inspections"
          description="Your scheduled property inspections will appear here."
        />
      </section>
    )
  }

  return (
    <section
      id="inspection-card-panel"
      className="rc-inspection-tab-panel"
      role="tabpanel"
      aria-labelledby="inspection-tab-upcoming"
    >
      <header className="rc-inspection-content-heading">
        <InspectionIcon name="calendar" size={21} />
        <div>
          <h2>Upcoming Inspections</h2>
          <p>Your scheduled property inspections.</p>
        </div>
      </header>
      <div className="rc-inspection-card-list">
        {inspections.map((inspection) => (
          <article className="rc-inspection-card" key={inspection.id}>
            <div className="rc-inspection-image-wrap">
              <img
                className="rc-inspection-property-image"
                src={inspection.property.image}
                alt={inspection.property.imageAlt}
              />
              <time
                className="rc-inspection-date-badge"
                dateTime={inspection.date}
              >
                <span>
                  {formatInspectionDate(inspection.date, { weekday: 'short' })}
                </span>
                <span>
                  {formatInspectionDate(inspection.date, { month: 'short' })}
                </span>
                <span>{formatInspectionDate(inspection.date, { day: 'numeric' })}</span>
              </time>
            </div>
            <div className="rc-inspection-card-details">
              <div className="rc-inspection-date-row">
                <time dateTime={inspection.date}>
                  {formatInspectionDate(inspection.date, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </time>
                <span className="rc-inspection-time">{inspection.time}</span>
              </div>
              <h3>{inspection.property.name}</h3>
              <p className="rc-inspection-property-type">
                {inspection.property.description}
              </p>
              <p className="rc-inspection-agent">
                Agent: {inspection.property.agent}
              </p>
              <InspectionCardButton
                icon="calendar"
                onClick={() => onViewDetails(inspection)}
              >
                View Details
              </InspectionCardButton>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function CancelledInspections({ inspections, onViewDetails }) {
  return (
    <section
      id="inspection-cancelled-panel"
      className="rc-inspection-tab-panel rc-inspection-cancelled-panel"
      aria-label="Cancelled inspections"
    >
      <header className="rc-inspection-content-heading">
        <InspectionIcon name="info" size={21} />
        <div>
          <h2>Cancelled Inspections</h2>
          <p>Inspections you cancelled stay listed here.</p>
        </div>
      </header>
      <div className="rc-inspection-card-list">
        {inspections.map((inspection) => (
          <article className="rc-inspection-card" key={inspection.id}>
            <img
              className="rc-inspection-property-image"
              src={inspection.property.image}
              alt={inspection.property.imageAlt}
            />
            <div className="rc-inspection-card-details">
              <div className="rc-inspection-date-row">
                <time dateTime={inspection.date}>
                  {formatInspectionDate(inspection.date, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </time>
                <span className="rc-inspection-time">{inspection.time}</span>
              </div>
              <h3>{inspection.property.name}</h3>
              <p className="rc-inspection-property-type">
                {inspection.property.description}
              </p>
              <p className="rc-inspection-agent">
                Agent: {inspection.property.agent}
              </p>
              <span className="rc-inspection-cancelled-indicator">
                <InspectionIcon name="close" size={14} />
                Cancelled
              </span>
              <InspectionCardButton
                icon="calendar"
                onClick={() => onViewDetails(inspection)}
              >
                View Details
              </InspectionCardButton>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function CompletedInspections({ inspections, onViewRecording }) {
  if (inspections.length === 0) {
    return (
      <section
        id="inspection-card-panel"
        className="rc-inspection-tab-panel"
        role="tabpanel"
        aria-labelledby="inspection-tab-last-meeting"
      >
        <InspectionEmptyState
          icon="checkCircle"
          title="No Previous Inspections"
          description="Your completed property inspections will appear here."
        />
      </section>
    )
  }

  return (
    <section
      id="inspection-card-panel"
      className="rc-inspection-tab-panel"
      role="tabpanel"
      aria-labelledby="inspection-tab-last-meeting"
    >
      <header className="rc-inspection-content-heading">
        <InspectionIcon name="checkCircle" size={21} />
        <div>
          <h2>Inspection Completed</h2>
          <p>View details of your previous property inspections.</p>
        </div>
      </header>
      <div className="rc-inspection-card-list">
        {inspections.map((inspection) => (
          <article className="rc-inspection-card" key={inspection.id}>
            <img
              className="rc-inspection-property-image"
              src={inspection.property.image}
              alt={inspection.property.imageAlt}
            />
            <div className="rc-inspection-card-details">
              <div className="rc-inspection-date-row">
                <time dateTime={inspection.date}>
                  {formatInspectionDate(inspection.date, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </time>
                <span className="rc-inspection-time">{inspection.time}</span>
              </div>
              <h3>{inspection.property.name}</h3>
              <p className="rc-inspection-property-type">
                {inspection.property.description}
              </p>
              <p className="rc-inspection-agent">
                Agent: {inspection.property.agent}
              </p>
              <span className="rc-inspection-completed-indicator">
                <InspectionIcon name="checkCircle" size={15} />
                Completed
              </span>
              <RecordingAction
                inspection={inspection}
                onOpenRecording={onViewRecording}
              />
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function RecordingDetailsDialog({ inspection, onClose, triggerRef }) {
  const [videoFailed, setVideoFailed] = useState(false)
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const property = inspection.property ?? {}
  const propertyTitle = property.name || property.title || ''
  const propertyAddress = property.address || ''
  const details = [
    { label: 'Property', value: propertyTitle },
    { label: 'Address', value: propertyAddress },
    {
      label: 'Inspection date',
      value: formatInspectionDate(inspection.date, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    },
    {
      label: 'Status',
      value: inspection.status
        ? inspection.status
            .split('-')
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ')
        : '',
    },
  ].filter(({ value }) => value)

  useEffect(() => {
    const recordingTrigger = triggerRef.current
    closeButtonRef.current?.focus()

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }

      if (event.key !== 'Tab') return

      const focusableElements = dialogRef.current?.querySelectorAll(
        'button:not(:disabled), video[controls], a[href]',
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
      if (recordingTrigger?.isConnected) recordingTrigger.focus()
    }
  }, [onClose, triggerRef])

  const hasRecording = Boolean(inspection.recordingUrl) && !videoFailed

  return (
    <div
      className="rc-inspection-dialog-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="rc-inspection-details-dialog rc-inspection-recording-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rc-inspection-recording-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="rc-inspection-recording-header">
          <h2 id="rc-inspection-recording-title">Inspection Recording</h2>
          <button
            ref={closeButtonRef}
            className="rc-inspection-dialog-close"
            type="button"
            aria-label="Close inspection recording"
            onClick={onClose}
          >
            <InspectionIcon name="close" size={18} />
          </button>
        </header>

        <div className="rc-inspection-recording-player">
          {hasRecording ? (
            <video
              src={inspection.recordingUrl}
              controls
              playsInline
              preload="metadata"
              aria-label={`Inspection recording for ${propertyTitle || 'property'}`}
              onError={() => setVideoFailed(true)}
            />
          ) : (
            <div className="rc-inspection-recording-unavailable" role="status">
              <InspectionIcon name="videoOff" size={30} />
              <strong>Recording unavailable</strong>
            </div>
          )}
        </div>

        <dl className="rc-inspection-booking-details rc-inspection-recording-details">
          {details.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {!inspection.recordingUrl ? (
          <aside className="rc-inspection-recording-note">
            <InspectionIcon name="info" size={18} />
            <div>
              <strong>No recording attached to this inspection.</strong>
            </div>
          </aside>
        ) : videoFailed ? (
          <aside className="rc-inspection-recording-note">
            <InspectionIcon name="info" size={18} />
            <div>
              <strong>Recording unavailable</strong>
              <p>This recording could not be loaded.</p>
            </div>
          </aside>
        ) : null}

        <footer className="rc-inspection-recording-footer">
          <button
            className="rc-inspection-dialog-button is-secondary"
            type="button"
            onClick={onClose}
          >
            Close
          </button>
        </footer>
      </section>
    </div>
  )
}

function BookingDetailsDialog({ inspection, onClose, onCancel }) {
  const [showCancellationConfirmation, setShowCancellationConfirmation] =
    useState(false)
  const canCancelInspection = inspection.status === 'upcoming'
  const statusLabel = inspection.status
    ? inspection.status.charAt(0).toUpperCase() + inspection.status.slice(1)
    : 'Upcoming'

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (showCancellationConfirmation) {
          setShowCancellationConfirmation(false)
        } else {
          onClose()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, showCancellationConfirmation])

  const closeDialog = () => {
    if (!showCancellationConfirmation) onClose()
  }

  return (
    <div
      className="rc-inspection-dialog-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeDialog()
      }}
    >
      <section
        className="rc-inspection-details-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rc-booking-details-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          className="rc-inspection-dialog-close"
          type="button"
          aria-label="Close booking details"
          onClick={closeDialog}
          disabled={showCancellationConfirmation}
        >
          ×
        </button>
        <h2 id="rc-booking-details-title">
          {showCancellationConfirmation ? 'Cancel inspection?' : 'Booking Details'}
        </h2>
        {showCancellationConfirmation ? (
          <>
            <p className="rc-inspection-dialog-copy">
              You are about to cancel the scheduled inspection for{' '}
              <strong>{inspection.property.name}</strong> on{' '}
              {formatInspectionDate(inspection.date, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
              .
            </p>
            <div className="rc-inspection-dialog-actions">
              <button
                className="rc-inspection-dialog-button is-secondary"
                type="button"
                onClick={() => setShowCancellationConfirmation(false)}
              >
                Keep Booking
              </button>
              <button
                className="rc-inspection-dialog-button is-danger"
                type="button"
                onClick={() => onCancel(inspection.id)}
              >
                Confirm Cancellation
              </button>
            </div>
          </>
        ) : (
          <>
            <dl className="rc-inspection-booking-details">
              <div>
                <dt>Property</dt>
                <dd>{inspection.property.name}</dd>
              </div>
              <div>
                <dt>Property type</dt>
                <dd>{inspection.property.description}</dd>
              </div>
              <div>
                <dt>Inspection date</dt>
                <dd>
                  {formatInspectionDate(inspection.date, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </dd>
              </div>
              <div>
                <dt>Inspection time</dt>
                <dd>{inspection.time}</dd>
              </div>
              <div>
                <dt>Agent</dt>
                <dd>{inspection.property.agent}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{statusLabel}</dd>
              </div>
            </dl>
            <div className="rc-inspection-dialog-actions">
              <button
                className="rc-inspection-dialog-button is-secondary"
                type="button"
                onClick={onClose}
              >
                Close
              </button>
              {canCancelInspection && (
                <button
                  className="rc-inspection-dialog-button is-danger"
                  type="button"
                  onClick={() => setShowCancellationConfirmation(true)}
                >
                  Cancel Inspection
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )
}

function MyInspectionsScreen({
  activeTab,
  onTabChange,
  onJoinVirtualCall,
  onNavigate,
  inspections,
  onCancelInspection,
}) {
  const [selectedInspection, setSelectedInspection] = useState(null)
  const [selectedRecording, setSelectedRecording] = useState(null)
  const recordingTriggerRef = useRef(null)
  const ongoingInspections = inspections.filter(({ status }) => status === 'ongoing')
  const upcomingInspections = inspections.filter(({ status }) => status === 'upcoming')
  const completedInspections = inspections.filter(({ status }) => status === 'completed')
  const cancelledInspections = inspections.filter(
    ({ status }) => status === 'cancelled',
  )
  const closeRecordingDetails = useCallback(
    () => setSelectedRecording(null),
    [],
  )
  const openRecordingDetails = useCallback((inspection, trigger) => {
    recordingTriggerRef.current = trigger
    setSelectedRecording(inspection)
  }, [])

  return (
    <main
      className={`rc-mobile-canvas rc-inspections-screen${activeTab === 'last-meeting' ? ' is-last-meeting' : ''}`}
    >
      <div className="rc-inspections-scroll">
        <header className="rc-inspections-header">
          <h1>My Inspections</h1>
          <p>
            Keep track of your property inspections, join scheduled video
            calls and revisit previous inspection details.
          </p>
        </header>

        <div className="rc-inspections-tabs" role="tablist" aria-label="Inspection status">
          {inspectionTabs.map((tab) => (
            <button
              key={tab.id}
              id={`inspection-tab-${tab.id}`}
              className={activeTab === tab.id ? 'is-active' : ''}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls="inspection-card-panel"
              onClick={() => onTabChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'ongoing' ? (
          <OngoingInspection
            onJoinVirtualCall={onJoinVirtualCall}
            inspections={ongoingInspections}
            onViewUpcoming={() => onTabChange('upcoming')}
          />
        ) : activeTab === 'last-meeting' ? (
          <CompletedInspections
            inspections={completedInspections}
            onViewRecording={openRecordingDetails}
          />
        ) : (
          <>
            <UpcomingInspections
              inspections={upcomingInspections}
              onViewDetails={setSelectedInspection}
            />
            {cancelledInspections.length > 0 && (
              <CancelledInspections
                inspections={cancelledInspections}
                onViewDetails={setSelectedInspection}
              />
            )}
          </>
        )}
      </div>
      <InspectionsBottomNavigation onNavigate={onNavigate} />
      {selectedRecording && (
        <RecordingDetailsDialog
          inspection={selectedRecording}
          onClose={closeRecordingDetails}
          triggerRef={recordingTriggerRef}
        />
      )}
      {selectedInspection && (
        <BookingDetailsDialog
          inspection={selectedInspection}
          onClose={() => setSelectedInspection(null)}
          onCancel={(inspectionId) => {
            onCancelInspection(inspectionId)
            setSelectedInspection(null)
          }}
        />
      )}
    </main>
  )
}

export default MyInspectionsScreen
