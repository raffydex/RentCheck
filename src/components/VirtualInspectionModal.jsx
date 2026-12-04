import { useEffect, useState } from 'react'
import '../VirtualInspectionModal.css'

const timeSlots = [
  '9:00 AM',
  '11:00 AM',
  '01:00 PM',
  '02:00 PM',
  '03:00 PM',
  '04:00 PM',
]

const inspectionAreas = [
  'Living room and bedrooms',
  'Kitchen and bathrooms',
  'Water and electricity',
  'Parking and compound',
  'Security and surroundings',
  'Network signal',
]

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function InspectionIcon({ name, size = 18 }) {
  const paths = {
    close: <path d="m6 6 12 12M18 6 6 18" />,
    edit: (
      <>
        <path d="m14 5 5 5M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z" />
      </>
    ),
    left: <path d="m15 18-6-6 6-6" />,
    right: <path d="m9 18 6-6-6-6" />,
    success: <path d="m5 12 4 4L19 6" />,
  }

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  )
}

function formatDate(date) {
  if (!date) return ''

  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

function VirtualInspectionModal({ onClose }) {
  const [step, setStep] = useState(1)
  const [displayedMonth, setDisplayedMonth] = useState(() => {
    const today = new Date()
    return new Date(today.getFullYear(), today.getMonth(), 1)
  })
  const [selectedDate, setSelectedDate] = useState(null)
  const [selectedTime, setSelectedTime] = useState('')
  const [selectedAreas, setSelectedAreas] = useState([])
  const [isBooked, setIsBooked] = useState(false)

  useEffect(() => {
    const body = document.body
    const scrollX = window.scrollX
    const scrollY = window.scrollY
    const previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    }
    const wasDocumentLocked =
      document.documentElement.classList.contains('rc-screen-locked')
    const wasBodyLocked = document.body.classList.contains('rc-screen-locked')
    if (!wasDocumentLocked) {
      document.documentElement.classList.add('rc-screen-locked')
    }
    if (!wasBodyLocked) {
      document.body.classList.add('rc-screen-locked')
    }
    body.style.position = 'fixed'
    body.style.top = `${-scrollY}px`
    body.style.left = `${-scrollX}px`
    body.style.right = '0'
    body.style.width = '100%'

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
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
      body.style.position = previousBodyStyles.position
      body.style.top = previousBodyStyles.top
      body.style.left = previousBodyStyles.left
      body.style.right = previousBodyStyles.right
      body.style.width = previousBodyStyles.width
      window.scrollTo(scrollX, scrollY)
    }
  }, [onClose])

  const monthYear = displayedMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })
  const daysInMonth = new Date(
    displayedMonth.getFullYear(),
    displayedMonth.getMonth() + 1,
    0,
  ).getDate()
  const firstWeekday = displayedMonth.getDay()
  const calendarDays = Array.from(
    { length: firstWeekday + daysInMonth },
    (_, index) => index - firstWeekday + 1,
  )
  const canContinue =
    (step === 1 && selectedDate) ||
    (step === 2 && selectedTime) ||
    (step === 3 && selectedAreas.length > 0)
  const activeSegments = step === 1 ? 1 : step === 2 ? 2 : 3

  const changeMonth = (offset) => {
    setDisplayedMonth(
      (month) => new Date(month.getFullYear(), month.getMonth() + offset, 1),
    )
  }

  const toggleArea = (area) => {
    setSelectedAreas((areas) =>
      areas.includes(area)
        ? areas.filter((selectedArea) => selectedArea !== area)
        : [...areas, area],
    )
  }

  const continueFlow = () => {
    if (!canContinue) return
    setStep((currentStep) => Math.min(currentStep + 1, 4))
  }

  const goBack = () => setStep((currentStep) => Math.max(currentStep - 1, 1))

  const renderDateStep = () => (
    <>
      <h3 className="rc-inspection-step-title">Set a date</h3>
      <div className="rc-inspection-calendar-nav">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => changeMonth(-1)}
        >
          <InspectionIcon name="left" />
        </button>
        <span aria-live="polite">{monthYear}</span>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => changeMonth(1)}
        >
          <InspectionIcon name="right" />
        </button>
      </div>
      <div className="rc-inspection-calendar" aria-label={`${monthYear} calendar`}>
        <div className="rc-inspection-weekdays" aria-hidden="true">
          {weekdays.map((day) => <span key={day}>{day}</span>)}
        </div>
        <div className="rc-inspection-days">
          {calendarDays.map((day, index) => {
            const isValidDay = day > 0
            const date = isValidDay
              ? new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), day)
              : null
            const isSelected =
              date &&
              selectedDate &&
              date.getFullYear() === selectedDate.getFullYear() &&
              date.getMonth() === selectedDate.getMonth() &&
              date.getDate() === selectedDate.getDate()

            return isValidDay ? (
              <button
                key={day}
                className={`rc-inspection-day${isSelected ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={Boolean(isSelected)}
                aria-label={formatDate(date)}
                onClick={() => setSelectedDate(date)}
              >
                {day}
              </button>
            ) : (
              <span className="rc-inspection-day-placeholder" key={`empty-${index}`} />
            )
          })}
        </div>
      </div>
      <div className="rc-inspection-selection">
        <span>Chosen Date</span>
        <div className="rc-inspection-selection-value">
          {selectedDate ? formatDate(selectedDate) : 'Select a date'}
        </div>
      </div>
    </>
  )

  const renderTimeStep = () => (
    <>
      <h3 className="rc-inspection-step-title">Select time</h3>
      <label className="rc-inspection-field-label">Available Time Slot</label>
      <div className="rc-inspection-time-slots">
        {timeSlots.map((time) => (
          <button
            key={time}
            className={`rc-inspection-time-slot${selectedTime === time ? ' is-selected' : ''}`}
            type="button"
            aria-pressed={selectedTime === time}
            onClick={() => setSelectedTime(time)}
          >
            {time}
          </button>
        ))}
      </div>
      <div className="rc-inspection-selection">
        <span>Chosen Time</span>
        <div className="rc-inspection-selection-value">
          {selectedTime || 'Select a time'}
        </div>
      </div>
    </>
  )

  const renderAreasStep = () => (
    <>
      <h3 className="rc-inspection-step-title">
        What would you like to inspect?
      </h3>
      <span className="rc-inspection-field-label">Select Inspection areas</span>
      <div className="rc-inspection-area-list">
        {inspectionAreas.map((area) => (
          <label className="rc-inspection-area-option" key={area}>
            <input
              type="checkbox"
              checked={selectedAreas.includes(area)}
              onChange={() => toggleArea(area)}
            />
            <span>{area}</span>
          </label>
        ))}
      </div>
    </>
  )

  const renderConfirmationStep = () => (
    <>
      <h3 className="rc-inspection-step-title">Confirm Schedule</h3>
      <div className="rc-inspection-summary">
        <div className="rc-inspection-summary-row">
          <span>Date</span>
          <strong>{formatDate(selectedDate)}</strong>
          <button
            type="button"
            aria-label="Edit date"
            onClick={() => setStep(1)}
          >
            <InspectionIcon name="edit" />
          </button>
        </div>
        <div className="rc-inspection-summary-row">
          <span>Time</span>
          <strong>{selectedTime}</strong>
          <button
            type="button"
            aria-label="Edit time"
            onClick={() => setStep(2)}
          >
            <InspectionIcon name="edit" />
          </button>
        </div>
        <div className="rc-inspection-summary-areas">
          <div className="rc-inspection-summary-row">
            <span>Areas to inspect</span>
            <button
              type="button"
              aria-label="Edit inspection areas"
              onClick={() => setStep(3)}
            >
              <InspectionIcon name="edit" />
            </button>
          </div>
          <div className="rc-inspection-area-tags">
            {selectedAreas.map((area) => <span key={area}>{area}</span>)}
          </div>
        </div>
      </div>
    </>
  )

  return (
    <div
      className="rc-inspection-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="rc-inspection-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rc-inspection-title"
      >
        <header className="rc-inspection-header">
          <div className="rc-inspection-sheet-controls">
            <span className="rc-inspection-handle" />
            <button
              className="rc-inspection-close"
              type="button"
              aria-label="Close schedule virtual inspection"
              onClick={onClose}
            >
              <InspectionIcon name="close" size={20} />
            </button>
          </div>
          <h2 id="rc-inspection-title">Schedule Virtual Inspection</h2>
          <p>
            Explore the property remotely. Choose a convenient date and time
            for your live video tour.
          </p>
          <div className="rc-inspection-progress" aria-label={`Step ${step} of 4`}>
            {[0, 1, 2].map((segment) => (
              <span
                className={segment < activeSegments ? 'is-active' : ''}
                key={segment}
              />
            ))}
          </div>
        </header>

        {isBooked ? (
          <div className="rc-inspection-success" role="status">
            <span className="rc-inspection-success-icon">
              <InspectionIcon name="success" size={28} />
            </span>
            <h3>Inspection scheduled</h3>
            <p>
              Your virtual inspection is set for {formatDate(selectedDate)} at{' '}
              {selectedTime}.
            </p>
          </div>
        ) : (
          <>
            <div className="rc-inspection-content">
              {step === 1
                ? renderDateStep()
                : step === 2
                  ? renderTimeStep()
                  : step === 3
                    ? renderAreasStep()
                    : renderConfirmationStep()}
            </div>
            <footer className="rc-inspection-footer">
              {step > 1 && (
                <button
                  className="rc-inspection-button is-secondary"
                  type="button"
                  onClick={goBack}
                >
                  Go Back
                </button>
              )}
              {step < 4 ? (
                <button
                  className="rc-inspection-button is-primary"
                  type="button"
                  disabled={!canContinue}
                  onClick={continueFlow}
                >
                  Next
                </button>
              ) : (
                <button
                  className="rc-inspection-button is-primary"
                  type="button"
                  onClick={() => setIsBooked(true)}
                >
                  Book Inspection
                </button>
              )}
            </footer>
          </>
        )}

        {isBooked && (
          <footer className="rc-inspection-footer">
            <button
              className="rc-inspection-button is-primary"
              type="button"
              onClick={onClose}
            >
              Done
            </button>
          </footer>
        )}
      </section>
    </div>
  )
}

export default VirtualInspectionModal
