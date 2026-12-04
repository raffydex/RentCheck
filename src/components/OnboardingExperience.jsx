import { useEffect, useRef, useState } from 'react'
import exteriorPhoto from '../assets/onboarding/modern-apartment-exterior-unsplash.jpg'
import livingRoomPhoto from '../assets/onboarding/bright-living-room-unsplash.jpg'
import kitchenPhoto from '../assets/onboarding/open-plan-kitchen-unsplash.jpg'
import rentcheckLockup from '../assets/onboarding/rentcheck-lockup.svg'
import {
  CreateAccountScreen,
  LoginScreen,
  SuccessScreen,
  VerificationScreen,
} from './AuthenticationScreens.jsx'
import HomeScreen from './HomeScreen.jsx'
import LiveVirtualInspectionScreen from './LiveVirtualInspectionScreen.jsx'
import MyInspectionsScreen from './MyInspectionsScreen.jsx'
import ProfileScreen from './ProfileScreen.jsx'
import PropertyDetailsScreen from './PropertyDetailsScreen.jsx'
import { homePropertyListings } from '../data/homePropertyListings.js'
import { initialInspectionRecords } from '../data/inspectionRecords.js'

const savedPropertyStorageKey = 'rentcheck-saved-property-ids'
const availablePropertyIds = new Set(
  homePropertyListings.map(({ id }) => id),
)

function readSavedPropertyIds() {
  try {
    const storedIds = window.localStorage.getItem(savedPropertyStorageKey)
    if (storedIds === null) return []

    const parsedIds = JSON.parse(storedIds)
    if (!Array.isArray(parsedIds)) {
      console.warn('Saved property data is invalid and has been ignored.')
      return []
    }

    return [...new Set(
      parsedIds.filter(
        (id) => typeof id === 'string' && availablePropertyIds.has(id),
      ),
    )]
  } catch (error) {
    console.warn('Unable to read saved properties from local storage.', error)
    return []
  }
}

const slides = [
  {
    image: exteriorPhoto,
    objectPosition: 'center center',
    title: 'Your next home, without the guesswork.',
    description:
      'Find, assess and virtually inspect rental properties before you pay.',
  },
  {
    image: livingRoomPhoto,
    objectPosition: 'center center',
    title: 'Find a home you can trust.',
    description:
      'Discover properties, review their details and make informed rental decisions.',
  },
  {
    image: kitchenPhoto,
    objectPosition: 'center center',
    title: 'House hunting, made smarter.',
    description:
      'Explore rental listings and inspect properties from wherever you are.',
  },
]

function SplashScreen() {
  return (
    <main className="rc-mobile-canvas rc-splash" aria-label="RentCheck">
      <img
        className="rc-splash__lockup"
        src={rentcheckLockup}
        alt="RentCheck. Find your next home. Verify before you pay."
      />
    </main>
  )
}

function OnboardingScreen({ activeIndex, onSelectSlide, onNavigate }) {
  const [timerResetKey, setTimerResetKey] = useState(0)
  const pointerStart = useRef(null)

  useEffect(() => {
    const slideTimeout = window.setTimeout(() => {
      onSelectSlide((currentIndex) => (currentIndex + 1) % slides.length)
    }, 7000)

    return () => window.clearTimeout(slideTimeout)
  }, [activeIndex, onSelectSlide, timerResetKey])

  const selectSlide = (index) => {
    onSelectSlide(index)
    setTimerResetKey((currentKey) => currentKey + 1)
  }

  const handlePointerDown = (event) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) {
      return
    }

    pointerStart.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerUp = (event) => {
    const start = pointerStart.current
    pointerStart.current = null

    if (!start || start.id !== event.pointerId) {
      return
    }

    const deltaX = event.clientX - start.x
    const deltaY = event.clientY - start.y
    if (Math.abs(deltaX) < 45 || Math.abs(deltaX) <= Math.abs(deltaY)) {
      return
    }

    const nextIndex =
      (activeIndex + (deltaX < 0 ? 1 : slides.length - 1)) % slides.length
    selectSlide(nextIndex)
  }

  const handlePointerCancel = () => {
    pointerStart.current = null
  }

  return (
    <main className="rc-mobile-canvas rc-onboarding">
      <section
        className="rc-onboarding__hero"
        aria-labelledby="onboarding-title"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        {slides.map((slide, index) => (
          <img
            key={slide.title}
            className={`rc-onboarding__photo${index === activeIndex ? ' is-active' : ''}`}
            src={slide.image}
            style={{ objectPosition: slide.objectPosition }}
            alt=""
            aria-hidden="true"
            draggable="false"
          />
        ))}
        <div className="rc-onboarding__copy" aria-live="polite">
          <h1 id="onboarding-title">{slides[activeIndex].title}</h1>
          <p>{slides[activeIndex].description}</p>
        </div>
      </section>

      <div className="rc-onboarding__controls">
        <nav className="rc-page-indicator" aria-label="Onboarding pages">
          {slides.map((item, index) => (
            <button
              key={item.title}
              className={`rc-page-indicator__item${index === activeIndex ? ' is-active' : ''}`}
              type="button"
              aria-label={`Go to onboarding screen ${index + 1}`}
              aria-current={index === activeIndex ? 'step' : undefined}
              onClick={() => selectSlide(index)}
            />
          ))}
        </nav>

        <button
          className="rc-button rc-button--primary"
          type="button"
          onClick={() => onNavigate('login')}
        >
          Log In
        </button>
        <button
          className="rc-button rc-button--secondary"
          type="button"
          onClick={() => onNavigate('create-account')}
        >
          Create an Account
        </button>
      </div>
    </main>
  )
}

function OnboardingExperience() {
  const [activeScreen, setActiveScreen] = useState('splash')
  const [activeIndex, setActiveIndex] = useState(0)
  const [activeInspectionTab, setActiveInspectionTab] = useState('upcoming')
  const [inspections, setInspections] = useState(initialInspectionRecords)
  const [activeInspection, setActiveInspection] = useState(null)
  const [openInspectionBooking, setOpenInspectionBooking] = useState(false)
  const [homeActiveNavItem, setHomeActiveNavItem] = useState('home')
  const [savedPropertyIds, setSavedPropertyIds] = useState(readSavedPropertyIds)
  const [activeProperty, setActiveProperty] = useState(null)
  const [activeListingMode, setActiveListingMode] = useState('Rent')
  const isFixedScreen = [
    'splash',
    'onboarding',
    'login',
    'create-account',
    'inspections',
    'live-inspection',
  ].includes(activeScreen)

  const handleMakeBookings = () => {
    setOpenInspectionBooking(true)
    setActiveScreen('property-details')
  }

  const handleAppNavigation = (item) => {
    if (item === 'inspection') {
      setActiveScreen('inspections')
      return
    }

    if (item === 'profile') {
      setHomeActiveNavItem('profile')
      setActiveScreen('profile')
      return
    }

    setHomeActiveNavItem(item)
    setActiveScreen('home')
  }

  const handleFrontendLogout = () => {
    setHomeActiveNavItem('home')
    setActiveScreen('login')
  }

  useEffect(() => {
    if (!isFixedScreen) {
      return undefined
    }

    document.documentElement.classList.add('rc-screen-locked')
    document.body.classList.add('rc-screen-locked')

    return () => {
      document.documentElement.classList.remove('rc-screen-locked')
      document.body.classList.remove('rc-screen-locked')
    }
  }, [isFixedScreen])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        savedPropertyStorageKey,
        JSON.stringify(savedPropertyIds),
      )
    } catch (error) {
      console.error('Unable to persist saved properties to local storage.', error)
    }
  }, [savedPropertyIds])

  useEffect(() => {
    const splashTimeout = window.setTimeout(() => {
      setActiveScreen('onboarding')
    }, 2000)

    return () => window.clearTimeout(splashTimeout)
  }, [])

  return (
    <div
      className={`rc-experience${isFixedScreen ? ' rc-experience--fixed-screen' : ''}`}
    >
      {activeScreen === 'splash' ? (
        <SplashScreen />
      ) : activeScreen === 'onboarding' ? (
        <OnboardingScreen
          activeIndex={activeIndex}
          onSelectSlide={setActiveIndex}
          onNavigate={setActiveScreen}
        />
      ) : activeScreen === 'login' ? (
        <LoginScreen onNavigate={setActiveScreen} />
      ) : activeScreen === 'verification' ? (
        <VerificationScreen onNavigate={setActiveScreen} />
      ) : activeScreen === 'success' ? (
        <SuccessScreen onNavigate={setActiveScreen} />
      ) : activeScreen === 'property-details' ? (
        <PropertyDetailsScreen
          onNavigate={handleAppNavigation}
          onBackToListings={() => setActiveScreen('home')}
          openInspectionOnMount={openInspectionBooking}
          onInspectionClosed={() => setOpenInspectionBooking(false)}
          property={activeProperty}
          listingMode={activeListingMode}
          savedIds={savedPropertyIds}
          onSavedIdsChange={setSavedPropertyIds}
        />
      ) : activeScreen === 'home' ? (
        <HomeScreen
          activeNavItem={homeActiveNavItem}
          onActiveNavChange={setHomeActiveNavItem}
          savedIds={savedPropertyIds}
          onSavedIdsChange={setSavedPropertyIds}
          onOpenProperty={(property, listingMode) => {
            setActiveProperty(property)
            setActiveListingMode(listingMode)
            setActiveScreen('property-details')
          }}
          onOpenInspections={() => setActiveScreen('inspections')}
          onOpenProfile={() => {
            setHomeActiveNavItem('profile')
            setActiveScreen('profile')
          }}
        />
      ) : activeScreen === 'profile' ? (
        <ProfileScreen
          onNavigate={handleAppNavigation}
          onLogout={handleFrontendLogout}
        />
      ) : activeScreen === 'inspections' ? (
        <MyInspectionsScreen
          activeTab={activeInspectionTab}
          onTabChange={setActiveInspectionTab}
          inspections={inspections}
          onCancelInspection={(inspectionId) => {
            setInspections((currentInspections) =>
              currentInspections.map((inspection) =>
                inspection.id === inspectionId
                  ? { ...inspection, status: 'cancelled' }
                  : inspection,
              ),
            )
          }}
          onJoinVirtualCall={(inspection) => {
            setActiveInspection(inspection)
            setActiveScreen('live-inspection')
          }}
          onNavigate={handleAppNavigation}
        />
      ) : activeScreen === 'live-inspection' ? (
        <LiveVirtualInspectionScreen
          inspection={activeInspection}
          onEndCall={() => setActiveScreen('inspections')}
          onMakeBookings={handleMakeBookings}
        />
      ) : (
        <CreateAccountScreen onNavigate={setActiveScreen} />
      )}
    </div>
  )
}

export default OnboardingExperience
