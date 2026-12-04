import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { samplePropertyGallery } from '../data/propertyGalleryPhotos.js'
import VirtualInspectionModal from './VirtualInspectionModal.jsx'
import '../PropertyDetails.css'

const aboutSections = [
  {
    id: 'specifications',
    icon: 'home',
    title: 'Property Specifications',
    description:
      'Building type, property condition, bedrooms, bathrooms and furnishing.',
  },
  {
    id: 'utilities',
    icon: 'power',
    title: 'Power and utilities',
    description:
      'Fencing, gate, security, parking, drainage and access road.',
  },
  {
    id: 'security',
    icon: 'shield',
    title: 'Building and security',
    description:
      'Fencing, gate, security, parking, drainage and access road.',
  },
  {
    id: 'accessibility',
    icon: 'location',
    title: 'Location and accessibility',
    description:
      'Nearby bus stops, markets, hospitals, schools and estimated travel times.',
  },
  {
    id: 'interior',
    icon: 'interior',
    title: 'Interior features',
    description:
      'Kitchen, wardrobes, flooring, ceiling, balcony and other facilities.',
  },
  {
    id: 'neighborhood',
    icon: 'neighborhood',
    title: 'Neighborhood',
    description:
      'Flooding, noise levels, road conditions and general surroundings.',
  },
]

const iconShapes = {
  back: <path d="m15 18-6-6 6-6M9 12h12" />,
  area: (
    <>
      <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
      <path d="M8 12h8" />
    </>
  ),
  chevron: <path d="m7 10 5 5 5-5" />,
  explore: (
    <>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 5 5" />
    </>
  ),
  heart: (
    <path d="M20.8 8.7c0 5.2-8.8 10.2-8.8 10.2S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.8 2.3Z" />
  ),
  home: (
    <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z" />
  ),
  interior: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M7 6V4h10v2m-9 5h8" />
    </>
  ),
  location: (
    <>
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  neighborhood: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5m0 3h.01" />
    </>
  ),
  power: (
    <>
      <path d="M13 2 5 13h6l-1 9 9-12h-6z" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  right: <path d="m9 6 6 6-6 6" />,
  shield: (
    <>
      <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="3" />
      <path d="m16 10 5-3v10l-5-3" />
    </>
  ),
  toilet: (
    <>
      <path d="M6 4h12v6H6zM5 10h14l-2 7H7zM9 17v3m6-3v3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
}

function DetailsIcon({ name, size = 18 }) {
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

function PropertyGallery({
  photos,
  activeIndex,
  onBack,
  onPrevious,
  onNext,
  onSelect,
  onInteractionStart,
  onInteractionEnd,
  onControlsFocus,
  onControlsBlur,
}) {
  const pointerStart = useRef(null)
  const activePhoto = photos[activeIndex] ?? photos[0]

  const handlePointerDown = (event) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) {
      return
    }

    pointerStart.current = {
      id: event.pointerId,
      pointerType: event.pointerType,
      x: event.clientX,
      y: event.clientY,
    }
    onInteractionStart()
  }

  const handlePointerUp = (event) => {
    const start = pointerStart.current
    pointerStart.current = null
    onInteractionEnd()

    if (!start || start.id !== event.pointerId || start.pointerType === 'mouse') {
      return
    }

    const deltaX = event.clientX - start.x
    const deltaY = event.clientY - start.y
    if (Math.abs(deltaX) < 45 || Math.abs(deltaX) <= Math.abs(deltaY)) {
      return
    }

    if (deltaX < 0 && activeIndex < photos.length - 1) {
      onNext()
    } else if (deltaX > 0 && activeIndex > 0) {
      onPrevious()
    }
  }

  const handlePointerCancel = () => {
    pointerStart.current = null
    onInteractionEnd()
  }

  return (
    <div
      className="rc-details-gallery"
      role="region"
      aria-label="Property photo gallery"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onFocusCapture={onControlsFocus}
      onBlurCapture={onControlsBlur}
    >
      <img
        key={activePhoto.src}
        className="rc-details-gallery-image"
        src={activePhoto.src}
        alt={activePhoto.alt}
        draggable="false"
        decoding="async"
      />
      <button
        className="rc-details-gallery-back"
        type="button"
        aria-label="Back to property listings"
        onClick={onBack}
      >
        <DetailsIcon name="back" size={18} />
      </button>
      {activeIndex > 0 && (
        <button
          className="rc-details-gallery-previous"
          type="button"
          aria-label="Previous property photo"
          onClick={onPrevious}
        >
          <DetailsIcon name="right" size={18} />
        </button>
      )}
      {activeIndex < photos.length - 1 && (
        <button
          className="rc-details-gallery-next"
          type="button"
          aria-label="Next property photo"
          onClick={onNext}
        >
          <DetailsIcon name="right" size={18} />
        </button>
      )}
      <div className="rc-details-gallery-dots" role="group" aria-label="Property photos">
        {photos.map((photo, index) => (
          <button
            key={`${photo.src}-${index}`}
            className={index === activeIndex ? 'is-active' : ''}
            type="button"
            aria-label={`Show property photo ${index + 1}: ${photo.alt}`}
            aria-current={index === activeIndex ? 'true' : undefined}
            onClick={() => onSelect(index)}
          />
        ))}
      </div>
    </div>
  )
}

function PropertySummary({
  property,
  listingMode,
  saved,
  onToggleSaved,
}) {
  const price = property?.[listingMode.toLowerCase()]
  const period =
    listingMode === 'Rent' ? '/yr' : listingMode === 'Shortlet' ? '/night' : ''

  return (
    <section className="rc-details-summary" aria-label="Property summary">
      <div className="rc-details-title-row">
        <h1>
          {property?.category || 'Modern 2-Bedroom Apartment'}
          {!property && (
            <span className="rc-details-verified" aria-label="Verified property">
              <DetailsIcon name="shield" size={12} />
            </span>
          )}
        </h1>
        {property?.id && (
          <button
            className={`rc-details-save${saved ? ' is-saved' : ''}`}
            type="button"
            aria-label={
              saved
                ? `Remove ${property.category} from saved properties`
                : `Save ${property.category} to saved properties`
            }
            aria-pressed={saved}
            onClick={onToggleSaved}
          >
            <DetailsIcon name="heart" size={17} />
          </button>
        )}
      </div>
      <p className="rc-details-price">
        {property && price !== undefined
          ? `₦ ${price.toLocaleString('en-NG')}`
          : '₦ 480,000'}
        <span>
          {property ? period : '/yr'}
        </span>
      </p>
      <p className="rc-details-address">
        <DetailsIcon name="location" size={17} />
        {property?.location || 'Lekki Phase 1, Lagos'}
      </p>
      <div className="rc-details-statistics">
        <div className="rc-details-stat">
          <DetailsIcon name="home" size={13} />
          <span>{property ? `${property.bedrooms} Bedrooms` : '2 Bedrooms'}</span>
        </div>
        <div className="rc-details-stat">
          <DetailsIcon name="toilet" size={13} />
          <span>{property ? `${property.bathrooms} Toilets` : '2 Toilets'}</span>
        </div>
        <div className="rc-details-stat">
          <DetailsIcon name="area" size={13} />
          <span>{property?.area || '35 cm by 55 cm room size'}</span>
        </div>
      </div>
    </section>
  )
}

function AboutSections() {
  const [expandedSections, setExpandedSections] = useState({
    specifications: true,
    utilities: true,
    security: true,
    accessibility: true,
    interior: true,
    neighborhood: true,
  })

  const toggleSection = (sectionId) => {
    setExpandedSections((sections) => ({
      ...sections,
      [sectionId]: !sections[sectionId],
    }))
  }

  return (
    <section
      id="property-about-panel"
      className="rc-details-about-card"
      role="tabpanel"
      aria-labelledby="property-about-tab"
    >
      <h2>About this property</h2>
      <div className="rc-details-accordion-list">
        {aboutSections.map((section) => {
          const isExpanded = expandedSections[section.id]
          const contentId = `property-${section.id}-content`

          return (
            <article className="rc-details-accordion" key={section.id}>
              <button
                className="rc-details-accordion-toggle"
                type="button"
                aria-expanded={isExpanded}
                aria-controls={contentId}
                onClick={() => toggleSection(section.id)}
              >
                <DetailsIcon name={section.icon} size={16} />
                <span>{section.title}</span>
                <DetailsIcon
                  name="chevron"
                  size={14}
                />
              </button>
              {isExpanded && (
                <p id={contentId} className="rc-details-accordion-description">
                  {section.description}
                </p>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}

function CostBreakdown() {
  const charges = [
    { label: 'Annual rent', amount: '₦3,500,000' },
    { label: 'Agency fee', amount: '₦35,000' },
    { label: 'Legal fee', amount: '₦50,000' },
    { label: 'Caution deposit', amount: '₦50,000' },
    { label: 'Service charge', amount: '₦5,000' },
  ]

  return (
    <section
      id="property-cost-panel"
      className="rc-details-cost-card"
      role="tabpanel"
      aria-labelledby="property-cost-tab"
    >
      <h2>Rental cost breakdown</h2>
      <div className="rc-details-cost-list">
        {charges.map((charge) => (
          <div className="rc-details-cost-row" key={charge.label}>
            <span>{charge.label}</span>
            <strong>{charge.amount}</strong>
          </div>
        ))}
        <div className="rc-details-cost-total">
          <span>Total</span>
          <strong>₦3,640,000</strong>
        </div>
      </div>
    </section>
  )
}

function PropertyBottomNavigation({ activeItem, onSelect }) {
  const items = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'search', label: 'Explore', icon: 'explore' },
    { id: 'saved', label: 'Saved', icon: 'heart' },
    { id: 'inspection', label: 'Inspection', icon: 'calendar' },
    { id: 'profile', label: 'Profile', icon: 'profile' },
  ]

  return (
    <nav
      className="rc-home-bottom-navigation rc-details-bottom-navigation"
      aria-label="Main app navigation"
    >
      {items.map((item) => (
        <button
          key={item.id}
          className={`rc-home-nav-item${activeItem === item.id ? ' is-active' : ''}`}
          type="button"
          aria-label={item.label}
          aria-current={activeItem === item.id ? 'page' : undefined}
          onClick={() => onSelect(item.id)}
        >
          <DetailsIcon name={item.icon} size={18} />
          {activeItem === item.id && <span>{item.label}</span>}
        </button>
      ))}
    </nav>
  )
}

function PropertyDetailsScreen({
  onNavigate,
  onBackToListings,
  onInspectionClosed,
  openInspectionOnMount = false,
  property,
  listingMode = 'Rent',
  savedIds = [],
  onSavedIdsChange,
}) {
  const scrollContainerRef = useRef(null)
  const propertyKey = property?.id ?? property?.images
  const galleryPhotos =
    Array.isArray(property?.images) && property.images.length > 0
      ? property.images
      : property?.image
        ? [{ src: property.image, alt: `${property.category} property` }]
      : samplePropertyGallery
  const isPropertySaved =
    Boolean(property?.id) && savedIds.includes(property.id)
  const togglePropertySaved = () => {
    if (!property?.id || !onSavedIdsChange) return

    onSavedIdsChange((currentIds) =>
      currentIds.includes(property.id)
        ? currentIds.filter((id) => id !== property.id)
        : [...currentIds, property.id],
    )
  }
  const [gallerySelection, setGallerySelection] = useState({
    propertyKey,
    index: 0,
  })
  const galleryIndex =
    gallerySelection.propertyKey === propertyKey
      ? Math.min(gallerySelection.index, galleryPhotos.length - 1)
      : 0
  const updateGalleryIndex = useCallback(
    (updater) => {
      setGallerySelection((selection) => {
        const currentIndex =
          selection.propertyKey === propertyKey
            ? Math.min(selection.index, galleryPhotos.length - 1)
            : 0
        return {
          propertyKey,
          index:
            typeof updater === 'function' ? updater(currentIndex) : updater,
        }
      })
    },
    [propertyKey, galleryPhotos.length],
  )
  const [isGalleryInteracting, setIsGalleryInteracting] = useState(false)
  const [areGalleryControlsFocused, setAreGalleryControlsFocused] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [activeTab, setActiveTab] = useState('cost')
  const [isInspectionOpen, setIsInspectionOpen] = useState(false)

  useLayoutEffect(() => {
    scrollContainerRef.current.scrollTop = 0
  }, [])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = (event) => setPrefersReducedMotion(event.matches)
    mediaQuery.addEventListener('change', updatePreference)

    return () => mediaQuery.removeEventListener('change', updatePreference)
  }, [])

  useEffect(() => {
    if (
      prefersReducedMotion ||
      isGalleryInteracting ||
      areGalleryControlsFocused ||
      galleryIndex >= galleryPhotos.length - 1
    ) {
      return undefined
    }

    const slideshowTimeout = window.setTimeout(() => {
      updateGalleryIndex((currentIndex) =>
        Math.min(currentIndex + 1, galleryPhotos.length - 1),
      )
    }, 5000)

    return () => window.clearTimeout(slideshowTimeout)
  }, [
    galleryIndex,
    galleryPhotos.length,
    propertyKey,
    updateGalleryIndex,
    isGalleryInteracting,
    areGalleryControlsFocused,
    prefersReducedMotion,
  ])

  const handleGalleryPrevious = () => {
    updateGalleryIndex((currentIndex) => Math.max(currentIndex - 1, 0))
  }

  const handleGalleryNext = (requestedIndex) => {
    updateGalleryIndex((currentIndex) =>
      Number.isInteger(requestedIndex)
        ? Math.min(Math.max(requestedIndex, 0), galleryPhotos.length - 1)
        : Math.min(currentIndex + 1, galleryPhotos.length - 1),
    )
  }

  const handleNavigation = (item) => {
    onNavigate(item)
  }

  const closeInspectionModal = () => {
    setIsInspectionOpen(false)
    onInspectionClosed?.()
  }

  return (
    <main className="rc-mobile-canvas rc-details-screen">
      <div className="rc-details-scroll" ref={scrollContainerRef}>
        <PropertyGallery
          photos={galleryPhotos}
          activeIndex={galleryIndex}
          onBack={onBackToListings}
          onPrevious={handleGalleryPrevious}
          onNext={handleGalleryNext}
          onSelect={handleGalleryNext}
          onInteractionStart={() => setIsGalleryInteracting(true)}
          onInteractionEnd={() => setIsGalleryInteracting(false)}
          onControlsFocus={() => setAreGalleryControlsFocused(true)}
          onControlsBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setAreGalleryControlsFocused(false)
            }
          }}
        />
        <PropertySummary
          property={property}
          listingMode={listingMode}
          saved={isPropertySaved}
          onToggleSaved={togglePropertySaved}
        />

        <div className="rc-details-tabs" role="tablist" aria-label="Property details">
          <button
            id="property-about-tab"
            className={activeTab === 'about' ? 'is-active' : ''}
            type="button"
            role="tab"
            aria-selected={activeTab === 'about'}
            aria-controls="property-about-panel"
            onClick={() => setActiveTab('about')}
          >
            About
          </button>
          <button
            id="property-cost-tab"
            className={activeTab === 'cost' ? 'is-active' : ''}
            type="button"
            role="tab"
            aria-selected={activeTab === 'cost'}
            aria-controls="property-cost-panel"
            onClick={() => setActiveTab('cost')}
          >
            Cost breakdown
          </button>
        </div>

        {activeTab === 'about' ? <AboutSections /> : <CostBreakdown />}

        <section className="rc-details-remote-card">
          <div className="rc-details-video-icon">
            <DetailsIcon name="video" size={32} />
          </div>
          <h2>View this property remotely</h2>
          <p>Schedule a live video tour with the agent.</p>
          <button
            className="rc-details-book-button"
            type="button"
            onClick={() => setIsInspectionOpen(true)}
          >
            Book a virtual Inspection
          </button>
          <button
            className="rc-details-contact-button"
            type="button"
          >
            Contact an Inspector
          </button>
        </section>
      </div>
      <PropertyBottomNavigation
        activeItem="search"
        onSelect={handleNavigation}
      />
      {(isInspectionOpen || openInspectionOnMount) && (
        <VirtualInspectionModal onClose={closeInspectionModal} />
      )}
    </main>
  )
}

export default PropertyDetailsScreen
