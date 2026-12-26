import { useCallback, useEffect, useRef, useState } from 'react'
import exteriorPhoto from '../assets/onboarding/modern-apartment-exterior.webp'
import livingRoomPhoto from '../assets/onboarding/bright-living-room.webp'
import kitchenPhoto from '../assets/onboarding/open-plan-kitchen.webp'
import rentcheckLockup from '../assets/onboarding/rentcheck-lockup.svg'
import {
  CreateAccountScreen,
  LoginScreen,
  SuccessScreen,
  VerificationScreen,
} from './AuthenticationScreens.jsx'
import AuthenticatedAppShell from './AuthenticatedAppShell.jsx'
import HomeScreen from './HomeScreen.jsx'
import LiveVirtualInspectionScreen from './LiveVirtualInspectionScreen.jsx'
import MyInspectionsScreen from './MyInspectionsScreen.jsx'
import { ForgotPasswordScreen, ResetPasswordScreen } from './PasswordResetScreens.jsx'
import ProfileScreen from './ProfileScreen.jsx'
import PropertyDetailsScreen from './PropertyDetailsScreen.jsx'
import { getCurrentSession, logoutAccount, oauthErrorMessage } from '../api/auth.js'
import { getProperty } from '../api/properties.js'
import { listSavedProperties, saveProperty, unsaveProperty } from '../api/saved.js'
import { listNotifications, markNotificationRead } from '../api/notifications.js'
import {
  cancelInspection as cancelInspectionRequest,
  createInspection,
  listInspections,
} from '../api/inspections.js'
import { updatePreferences as updatePreferencesRequest } from '../api/profile.js'

const legacyLocalStorageKeys = [
  'rentcheck-saved-property-ids',
  'rentcheck-inspection-records',
  'rentcheck-inspection-preference',
  'rentcheck-notifications-enabled',
]

function clearLegacyLocalUserData() {
  try {
    legacyLocalStorageKeys.forEach((key) => window.localStorage.removeItem(key))
  } catch (error) {
    console.warn('Unable to clear local user data.', error)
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

const homeSectionTargets = {
  home: 'home-top',
  search: 'property-search',
  saved: 'property-listings',
}

function readOAuthReturn() {
  try {
    const params = new URLSearchParams(window.location.search)
    const errorCode = params.get('oauth_error')
    const result = {
      error: errorCode ? oauthErrorMessage(errorCode) : '',
      errorCode: errorCode || '',
      returnAccount: params.get('oauth_return') === 'account',
      connected: params.get('connected') || '',
      reauthenticated: params.get('reauthenticated') || '',
    }
    if (
      params.has('oauth_error') ||
      params.has('oauth') ||
      params.has('oauth_return') ||
      params.has('connected') ||
      params.has('reauthenticated')
    ) {
      params.delete('oauth_error')
      params.delete('oauth')
      params.delete('oauth_return')
      params.delete('connected')
      params.delete('reauthenticated')
      const search = params.toString()
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`,
      )
    }
    return result
  } catch {
    return { error: '', errorCode: '', returnAccount: false, connected: '', reauthenticated: '' }
  }
}

function postSplashScreen({ error, errorCode, returnAccount, status }) {
  if (returnAccount && status === 'authed') {
    if (errorCode === 'link_session_expired' || errorCode === 'reauth_required') return 'login'
    return 'profile'
  }
  if (error) return 'login'
  if (status === 'authed') return 'home'
  return 'onboarding'
}

function oauthProviderLabel(provider) {
  if (provider === 'google') return 'Google'
  if (provider === 'apple') return 'Apple'
  return ''
}

function OnboardingExperience() {
  const [oauthReturn] = useState(readOAuthReturn)
  const oauthReturnError = oauthReturn.error
  const [activeScreen, setActiveScreen] = useState(
    oauthReturnError && !oauthReturn.returnAccount ? 'login' : 'splash',
  )
  const [activeIndex, setActiveIndex] = useState(0)
  const [activeInspectionTab, setActiveInspectionTab] = useState('upcoming')
  const [inspections, setInspections] = useState([])
  const [activeInspection, setActiveInspection] = useState(null)
  const [openInspectionBooking, setOpenInspectionBooking] = useState(false)
  const [homeActiveNavItem, setHomeActiveNavItem] = useState('home')
  const [savedPropertiesOnly, setSavedPropertiesOnly] = useState(false)
  const [homeNavigationRequest, setHomeNavigationRequest] = useState(null)
  const navigationRequestIdRef = useRef(0)
  const [savedPropertyIds, setSavedPropertyIds] = useState([])
  const [notifications, setNotifications] = useState([])
  const [activeProperty, setActiveProperty] = useState(null)
  const propertyOpenRequestIdRef = useRef(0)
  const [activeListingMode, setActiveListingMode] = useState('Rent')
  const [sessionData, setSessionData] = useState(null)
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState('')
  const [pendingResetEmail, setPendingResetEmail] = useState('')
  const [loginNotice, setLoginNotice] = useState('')
  const [loginError, setLoginError] = useState(() => oauthReturn.error)
  const [accountNotice, setAccountNotice] = useState(() => {
    if (oauthReturn.returnAccount && oauthReturn.error) return oauthReturn.error
    if (oauthReturn.connected) return `${oauthProviderLabel(oauthReturn.connected)} connected.`
    if (oauthReturn.reauthenticated) {
      return 'Identity confirmed. For 10 minutes, you can set a password or disconnect a sign-in method.'
    }
    return ''
  })
  const splashDoneRef = useRef(false)
  const sessionStatusRef = useRef('checking')
  const isFixedScreen = [
    'splash',
    'onboarding',
    'login',
    'create-account',
    'forgot-password',
    'reset-password',
    'verification',
    'success',
    'inspections',
    'live-inspection',
  ].includes(activeScreen)
  const hasAuthenticatedShell = [
    'home',
    'property-details',
    'inspections',
    'profile',
  ].includes(activeScreen)

  const clearHomeNavigationRequest = useCallback(() => {
    setHomeNavigationRequest(null)
  }, [])

  const handleInspectionBooked = async ({ propertyId, date, time, areaIds }) => {
    const inspection = await createInspection({ propertyId, date, time, areaIds })
    setInspections((currentInspections) => [inspection, ...currentInspections])
    setSavedPropertiesOnly(false)
    try {
      const result = await listNotifications()
      setNotifications(result.items ?? [])
    } catch (error) {
      console.warn('Unable to load notifications.', error)
    }
    return inspection
  }

  const handleCancelInspection = async (inspectionId) => {
    const updatedInspection = await cancelInspectionRequest(inspectionId)
    setInspections((currentInspections) =>
      currentInspections.map((inspection) =>
        inspection.id === inspectionId ? updatedInspection : inspection,
      ),
    )
    try {
      const result = await listNotifications()
      setNotifications(result.items ?? [])
    } catch (error) {
      console.warn('Unable to load notifications.', error)
    }
    return updatedInspection
  }

  const handleToggleSaved = async (propertyId) => {
    const currentlySaved = savedPropertyIds.includes(propertyId)
    try {
      if (currentlySaved) {
        await unsaveProperty(propertyId)
        setSavedPropertyIds((currentIds) =>
          currentIds.filter((id) => id !== propertyId),
        )
      } else {
        await saveProperty(propertyId)
        setSavedPropertyIds((currentIds) =>
          currentIds.includes(propertyId)
            ? currentIds
            : [...currentIds, propertyId],
        )
      }
      return true
    } catch (error) {
      console.warn('Unable to update saved properties.', error)
      return false
    }
  }

  const handlePreferenceChange = async (key, value) => {
    const previousValue = Boolean(sessionData?.preferences?.[key])
    setSessionData((current) =>
      current
        ? { ...current, preferences: { ...current.preferences, [key]: value } }
        : current,
    )
    try {
      const preferences = await updatePreferencesRequest({ [key]: value })
      setSessionData((current) =>
        current ? { ...current, preferences } : current,
      )
    } catch (error) {
      console.warn('Unable to update preferences.', error)
      setSessionData((current) =>
        current
          ? {
              ...current,
              preferences: { ...current.preferences, [key]: previousValue },
            }
          : current,
      )
    }
  }

  const handleAuthenticated = (session) => {
    setSessionData(session)
    sessionStatusRef.current = 'authed'
    setPendingVerificationEmail('')
    setLoginNotice('')
    setLoginError('')
    setActiveInspectionTab('upcoming')
    setActiveScreen('home')
  }

  const handleVerified = (session) => {
    setSessionData(session)
    sessionStatusRef.current = 'authed'
    setPendingVerificationEmail('')
    setActiveScreen('success')
  }

  const handleProfileUpdated = (updatedProfile) => {
    setSessionData((current) =>
      current
        ? {
            ...current,
            profile: { ...current.profile, ...updatedProfile },
            user: {
              ...current.user,
              first_name: updatedProfile.first_name ?? current.user.first_name,
              last_name: updatedProfile.last_name ?? current.user.last_name,
            },
          }
        : current,
    )
  }

  const handleLogout = async () => {
    try {
      await logoutAccount()
    } catch (error) {
      console.warn('Logout request failed.', error)
      throw new Error('Could not log out. Check your connection and try again.', {
        cause: error,
      })
    }
    clearLegacyLocalUserData()
    setSessionData(null)
    setLoginError('')
    sessionStatusRef.current = 'guest'
    setHomeNavigationRequest(null)
    setHomeActiveNavItem('home')
    setSavedPropertiesOnly(false)
    setSavedPropertyIds([])
    setInspections([])
    setActiveProperty(null)
    setActiveInspection(null)
    setOpenInspectionBooking(false)
    setActiveScreen('login')
  }

  const handleMakeBookings = async () => {
    const propertyId = activeInspection?.propertyId
    if (!propertyId) return

    try {
      const property = await getProperty(propertyId)
      setActiveProperty(property)
      setActiveListingMode('Rent')
      setOpenInspectionBooking(true)
      setActiveScreen('property-details')
    } catch (error) {
      console.warn('Unable to open property details.', error)
    }
  }

  const handleAppNavigation = (item) => {
    setSavedPropertiesOnly(item === 'saved')

    if (item === 'inspection') {
      setHomeNavigationRequest(null)
      setHomeActiveNavItem('inspection')
      setActiveScreen('inspections')
      return
    }

    if (item === 'profile') {
      setHomeNavigationRequest(null)
      setHomeActiveNavItem('profile')
      setActiveScreen('profile')
      return
    }

    navigationRequestIdRef.current += 1
    setHomeNavigationRequest({
      item,
      target: homeSectionTargets[item] ?? 'home-top',
      id: navigationRequestIdRef.current,
    })
    setHomeActiveNavItem(item)
    setActiveScreen('home')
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
    let active = true
    const applySessionStatus = (status) => {
      sessionStatusRef.current = status
      if (splashDoneRef.current) {
        setActiveScreen((currentScreen) =>
          currentScreen === 'splash'
            ? postSplashScreen({
                error: oauthReturnError,
                errorCode: oauthReturn.errorCode,
                returnAccount: oauthReturn.returnAccount,
                status,
              })
            : currentScreen,
        )
      }
    }
    getCurrentSession()
      .then((session) => {
        if (!active) return
        setSessionData(session)
        applySessionStatus('authed')
      })
      .catch(() => {
        if (!active) return
        setSessionData(null)
        applySessionStatus('guest')
      })
    return () => {
      active = false
    }
  }, [oauthReturn, oauthReturnError])

  const sessionUserId = sessionData?.user?.id
  useEffect(() => {
    if (!sessionUserId) {
      return undefined
    }

    let active = true
    Promise.all([listSavedProperties(), listInspections(), listNotifications()])
      .then(([savedResult, inspectionResult, notificationResult]) => {
        if (!active) return
        setSavedPropertyIds(savedResult.items.map(({ id }) => id))
        setInspections(inspectionResult.items)
        setNotifications(notificationResult.items ?? [])
      })
      .catch((error) => {
        console.warn('Unable to load account data.', error)
      })
    return () => {
      active = false
    }
  }, [sessionUserId])

  const inspectionsOpen = activeScreen === 'inspections'
  useEffect(() => {
    if (!inspectionsOpen || !sessionUserId) {
      return undefined
    }

    let active = true
    listInspections()
      .then((result) => {
        if (active) setInspections(result.items)
      })
      .catch((error) => {
        console.warn('Unable to load inspections.', error)
      })
    return () => {
      active = false
    }
  }, [inspectionsOpen, sessionUserId])

  useEffect(() => {
    const splashTimeout = window.setTimeout(() => {
      splashDoneRef.current = true
      if (sessionStatusRef.current === 'checking') return
      setActiveScreen((currentScreen) =>
        currentScreen === 'splash'
          ? postSplashScreen({
              error: oauthReturnError,
              errorCode: oauthReturn.errorCode,
              returnAccount: oauthReturn.returnAccount,
              status: sessionStatusRef.current,
            })
          : currentScreen,
      )
    }, 2000)

    return () => window.clearTimeout(splashTimeout)
  }, [oauthReturn, oauthReturnError])

  const activeView =
    activeScreen === 'splash' ? (
      <SplashScreen />
    ) : activeScreen === 'onboarding' ? (
      <OnboardingScreen
        activeIndex={activeIndex}
        onSelectSlide={setActiveIndex}
        onNavigate={setActiveScreen}
      />
    ) : activeScreen === 'login' ? (
      <LoginScreen
        notice={loginNotice}
        errorNotice={loginError}
        onNavigate={(screen) => {
          setLoginNotice('')
          setLoginError('')
          setActiveScreen(screen)
        }}
        onAuthenticated={handleAuthenticated}
      />
    ) : activeScreen === 'forgot-password' ? (
      <ForgotPasswordScreen
        onNavigate={setActiveScreen}
        onCodeSent={(email) => {
          setPendingResetEmail(email)
          setActiveScreen('reset-password')
        }}
      />
    ) : activeScreen === 'reset-password' ? (
      <ResetPasswordScreen
        email={pendingResetEmail}
        onNavigate={setActiveScreen}
        onReset={() => {
          setPendingResetEmail('')
          setLoginNotice('Your password was reset. Log in with your new password.')
          setActiveScreen('login')
        }}
      />
    ) : activeScreen === 'verification' ? (
      <VerificationScreen
        email={pendingVerificationEmail}
        onNavigate={setActiveScreen}
        onVerified={handleVerified}
      />
    ) : activeScreen === 'success' ? (
      <SuccessScreen onNavigate={setActiveScreen} />
    ) : activeScreen === 'property-details' ? (
      <PropertyDetailsScreen
        onNavigate={handleAppNavigation}
        onBackToListings={() => setActiveScreen('home')}
        openInspectionOnMount={openInspectionBooking}
        onInspectionClosed={() => setOpenInspectionBooking(false)}
        onInspectionBooked={handleInspectionBooked}
        property={activeProperty}
        listingMode={activeListingMode}
        savedIds={savedPropertyIds}
        onToggleSaved={handleToggleSaved}
      />
    ) : activeScreen === 'home' ? (
      <HomeScreen
        activeNavItem={homeActiveNavItem}
        onActiveNavChange={setHomeActiveNavItem}
        savedOnly={savedPropertiesOnly}
        onSavedOnlyChange={setSavedPropertiesOnly}
        navigationRequest={homeNavigationRequest}
        onNavigationRequestHandled={clearHomeNavigationRequest}
        savedIds={savedPropertyIds}
        onToggleSaved={handleToggleSaved}
        user={sessionData?.user}
        profile={sessionData?.profile}
        inspectionRequested={Boolean(sessionData?.preferences?.inspection_interest)}
        onInspectionPreferenceChange={(value) =>
          handlePreferenceChange('inspection_interest', value)
        }
        notificationsEnabled={Boolean(sessionData?.preferences?.notifications_enabled)}
        onNotificationsPreferenceChange={(value) =>
          handlePreferenceChange('notifications_enabled', value)
        }
        notifications={notifications}
        onMarkNotificationRead={async (notificationId) => {
          await markNotificationRead(notificationId)
          setNotifications((current) =>
            current.map((notification) =>
              notification.id === notificationId
                ? { ...notification, readAt: new Date().toISOString() }
                : notification,
            ),
          )
        }}
        onOpenProperty={async (property, listingMode) => {
          const requestId = (propertyOpenRequestIdRef.current += 1)
          try {
            const fullProperty = await getProperty(property.id)
            if (requestId !== propertyOpenRequestIdRef.current) return
            setActiveProperty(fullProperty)
          } catch (error) {
            if (requestId !== propertyOpenRequestIdRef.current) return
            console.warn('Unable to load property details.', error)
            setActiveProperty(property)
          }
          if (requestId !== propertyOpenRequestIdRef.current) return
          setActiveListingMode(listingMode)
          setActiveScreen('property-details')
        }}
        onOpenInspections={() => {
          setHomeNavigationRequest(null)
          setHomeActiveNavItem('inspection')
          setSavedPropertiesOnly(false)
          setActiveScreen('inspections')
        }}
        onOpenProfile={() => {
          setHomeNavigationRequest(null)
          setHomeActiveNavItem('profile')
          setSavedPropertiesOnly(false)
          setActiveScreen('profile')
        }}
        inspections={inspections}
        onCancelInspection={handleCancelInspection}
      />
    ) : activeScreen === 'profile' ? (
      <ProfileScreen
        user={sessionData?.user}
        profile={sessionData?.profile}
        initialNotice={accountNotice}
        onInitialNoticeShown={() => setAccountNotice('')}
        onProfileChange={handleProfileUpdated}
        onNavigate={handleAppNavigation}
        onLogout={handleLogout}
      />
    ) : activeScreen === 'inspections' ? (
      <MyInspectionsScreen
        activeTab={activeInspectionTab}
        onTabChange={setActiveInspectionTab}
        inspections={inspections}
        onCancelInspection={handleCancelInspection}
        onJoinVirtualCall={(inspection) => {
          setActiveInspection(inspection)
          setHomeActiveNavItem('inspection')
          setSavedPropertiesOnly(false)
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
      <CreateAccountScreen
        onNavigate={setActiveScreen}
        onRegistered={(email) => {
          setPendingVerificationEmail(email)
          setActiveScreen('verification')
        }}
      />
    )

  return (
    <div
      className={`rc-experience${isFixedScreen ? ' rc-experience--fixed-screen' : ''}`}
    >
      {hasAuthenticatedShell ? (
        <AuthenticatedAppShell
          activeItem={
            activeScreen === 'inspections'
              ? 'inspection'
              : activeScreen === 'profile'
                ? 'profile'
                : homeActiveNavItem
          }
          onNavigate={handleAppNavigation}
        >
          {activeView}
        </AuthenticatedAppShell>
      ) : (
        activeView
      )}
    </div>
  )
}

export default OnboardingExperience
