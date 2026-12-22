import { useState } from 'react'
import locationMap from '../assets/property-details/location-map.webp'
import '../MyInspections.css'

function LiveIcon({ name, size = 20 }) {
  const paths = {
    camera: (
      <>
        <rect x="3" y="6" width="13" height="12" rx="3" />
        <path d="m16 10 5-3v10l-5-3" />
      </>
    ),
    cameraOff: (
      <>
        <path d="M3 7v8a3 3 0 0 0 3 3h7M16 10l5-3v10l-4-2.4" />
        <path d="m3 3 18 18" />
      </>
    ),
    location: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    mic: (
      <>
        <rect x="9" y="2" width="6" height="12" rx="3" />
        <path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8" />
      </>
    ),
    micOff: (
      <>
        <path d="M9 9V5a3 3 0 0 1 6 0v7m-1 3a3 3 0 0 1-5-2v-1M5 10v2a7 7 0 0 0 12 4.9M19 12v-2m-7 9v3m-4 0h8M3 3l18 18" />
      </>
    ),
    phone: (
      <path d="M7.5 3.5h-3A1.5 1.5 0 0 0 3 5c0 8.8 7.2 16 16 16a1.5 1.5 0 0 0 1.5-1.5v-3l-5-2-2 2a13 13 0 0 1-6-6l2-2-2-5Z" />
    ),
    success: <path d="m5 12 4 4L19 6" />,
    warning: (
      <>
        <path d="M12 3 2.8 19a1.3 1.3 0 0 0 1.1 2h16.2a1.3 1.3 0 0 0 1.1-2L12 3Z" />
        <path d="M12 9v4m0 3h.01" />
      </>
    ),
  }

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
      {paths[name]}
    </svg>
  )
}

function LiveVirtualInspectionScreen({ inspection, onEndCall, onMakeBookings }) {
  const [isMicrophoneMuted, setIsMicrophoneMuted] = useState(true)
  const [isCameraOff, setIsCameraOff] = useState(true)
  const [locationVerified, setLocationVerified] = useState(false)
  const [isMapExpanded, setIsMapExpanded] = useState(false)

  return (
    <main className="rc-mobile-canvas rc-live-inspection-screen">
      <div className="rc-live-inspection-scroll">
        <section className="rc-live-video-panel" aria-label="Virtual call video">
          <div className="rc-live-call-controls">
            <button
              className={`rc-live-call-control${isMicrophoneMuted ? ' is-muted' : ''}`}
              type="button"
              aria-label={isMicrophoneMuted ? 'Turn microphone on' : 'Mute microphone'}
              aria-pressed={!isMicrophoneMuted}
              onClick={() => setIsMicrophoneMuted((muted) => !muted)}
            >
              <LiveIcon name={isMicrophoneMuted ? 'micOff' : 'mic'} />
            </button>
            <button
              className={`rc-live-call-control${isCameraOff ? ' is-muted' : ''}`}
              type="button"
              aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
              aria-pressed={!isCameraOff}
              onClick={() => setIsCameraOff((off) => !off)}
            >
              <LiveIcon name={isCameraOff ? 'cameraOff' : 'camera'} />
            </button>
            <button
              className="rc-live-call-control is-end-call"
              type="button"
              aria-label="End virtual call"
              onClick={onEndCall}
            >
              <LiveIcon name="phone" size={18} />
            </button>
          </div>
        </section>

        <div className="rc-live-inspection-content">
          <header className="rc-live-verification-heading">
            <h1>RentCheck Verification</h1>
            <span className="rc-live-checks-badge">
              <span aria-hidden="true" />
              Live Checks
            </span>
          </header>

          <button
            className={`rc-live-location-status${locationVerified ? ' is-verified' : ' is-mismatch'}`}
            type="button"
            aria-label="Switch sample location verification state"
            onClick={() => setLocationVerified((verified) => !verified)}
          >
            <span className="rc-live-status-icon">
              <LiveIcon
                name={locationVerified ? 'success' : 'warning'}
                size={18}
              />
            </span>
            <span className="rc-live-status-copy">
              <strong>
                {locationVerified ? 'Location matches' : 'Location Mismatches'}
              </strong>
              <span>
                {locationVerified
                  ? 'Agent location is within the registered property boundary.'
                  : "The agent's current location does not match the registered property location. Proceed with caution while we check the discrepancy."}
              </span>
            </span>
            <span className="rc-live-status-update">Update just now</span>
          </button>

          <span className="rc-live-prototype-note">
            Sample verification only; no GPS data is used.
          </span>

          <ul className="rc-live-check-list" aria-label="Inspection checks">
            <li>
              <span>Agent identity</span>
              <strong className="is-check">Checks</strong>
            </li>
            <li>
              <span>Property documents</span>
              <strong className="is-reviewed">Reviewed</strong>
            </li>
            <li>
              <span>Live walkthrough</span>
              <strong className="is-progress">In progress</strong>
            </li>
          </ul>

          <section className="rc-live-property-location">
            <h2>Property location</h2>
            <div className="rc-live-map-card">
              <div className="rc-live-map-heading">
                <LiveIcon name="location" size={17} />
                <div>
                  <strong>
                    {inspection?.property.name ?? 'Property location unavailable'}
                  </strong>
                  <span>Registered property address</span>
                </div>
                <button
                  type="button"
                  aria-expanded={isMapExpanded}
                  onClick={() => setIsMapExpanded((expanded) => !expanded)}
                >
                  {isMapExpanded ? 'Show map preview' : 'View full location map'}
                </button>
              </div>
              <img
                className={isMapExpanded ? 'is-expanded' : ''}
                src={locationMap}
                alt="Map preview of the registered property location in Lagos"
              />
            </div>
          </section>

          <button
            className="rc-live-bookings-button"
            type="button"
            onClick={onMakeBookings}
          >
            Make Bookings
          </button>
        </div>
      </div>
    </main>
  )
}

export default LiveVirtualInspectionScreen
