# RentCheck Production Architecture and Database Design

Version: 1.2 (draft)
Date: 2026-12-22
Status: Draft for review. The four product decisions in Section 11.1 are settled. Phase 1 is built (Section 12). Phase 2 and later work are not built.

This document is based on the current RentCheck frontend source code and the
audit report dated 2026-12-21. It keeps the product to features that exist in
the frontend today. Every item that does not exist today is marked as
**Proposed**.

Legend:

- **Existing**: built in the current frontend.
- **Local only**: works in the browser with `localStorage`; no server.
- **UI prototype only**: shows a screen or control; no real function.
- **Proposed**: not built yet. Needs approval before work starts.
- **Not in current scope**: not part of this design. Do not build unless the
  product adds the matching feature and updates this document.

---

## 1. Product Scope Today

RentCheck is a rental and property discovery app for Nigeria. Today it is a
single-user React prototype. It has these working parts:

1. Browse and filter a small set of listings by mode (Rent, Buy, Shortlet),
   category, state, LGA, price range, furnished, and virtual tour.
2. Open a property detail page and save a property.
3. Book a virtual inspection by date, time, and inspection areas.
4. See inspections in Ongoing, Upcoming (with a Cancelled section), and Last
   Meeting tabs.
5. Cancel an upcoming inspection from My Inspections or from Home.
6. Open a Live Inspection screen from an ongoing inspection and jump to the
   linked property with the booking sheet open.
7. Toggle notification and inspection preferences.
8. Log in, sign up, verify, log out, and view a static profile.

These parts are UI only and do nothing yet:

- Login and signup checks, verification code, social login, forgot password.
- Profile details, profile editing, settings, security, help, terms.
- Notifications list.
- Live video call, microphone, camera, location check, property documents
  check, and map.
- Property video (no listing has a video URL).
- "Contact an Inspector". The approved product term is "Agent" (Section 11.1).
- "Make a Request".

These features do not exist:

- Physical inspections.
- Reviews and ratings.
- Payments.
- Landlord, agent, or admin portals.
- Messaging.

---

## 2. Architecture Overview

### 2.1 Current frontend architecture (Existing)

```
index.html
  src/main.jsx
    src/App.jsx
      OnboardingExperience.jsx        <- owns screen state and shared data
        AuthenticationScreens.jsx     <- Splash flow, Login, Signup, Verify, Success
        AuthenticatedAppShell.jsx     <- sidebar at wide screens
        HomeScreen.jsx                <- search, listings, next inspection, video
        PropertyDetailsScreen.jsx     <- gallery, summary, tabs, booking entry
          VirtualInspectionModal.jsx  <- 4-step booking sheet
        MyInspectionsScreen.jsx       <- Ongoing, Upcoming, Cancelled, Last Meeting
        LiveVirtualInspectionScreen.jsx
        ProfileScreen.jsx
  src/data/*.js                       <- static listings, samples, LGA reference
  src/assets/**                       <- bundled images
  src/*.css                           <- plain CSS with variables
```

Key facts:

- No router. `OnboardingExperience` holds `activeScreen` and swaps screens.
- No state library. Data passes down by props.
- No API client, no backend, no environment variables.
- Data persistence uses `localStorage` only, under four keys:
  `rentcheck-saved-property-ids`, `rentcheck-inspection-records`,
  `rentcheck-inspection-preference`, `rentcheck-notifications-enabled`.
- Stack stays as it is: React 19, Vite 7, plain CSS, ESLint. No new frontend
  framework is proposed.

### 2.2 Target architecture (Proposed)

```
Browser (React app, same design and stack)
  |  HTTPS / JSON
  v
API server (REST, proposed)
  - Auth module
  - Users and profile module
  - Properties and media module
  - Saved properties module
  - Inspections and scheduling module
  - Notification preference module
  |            |                 |
  v            v                 v
Primary DB   Object storage    Email sender (verification and reset codes)
             (images, media)
```

Rules for the target design:

1. Keep the React screens, design, colours, and layout. Replace `localStorage`
   reads and writes with API calls through a small `src/api/` layer.
2. Keep the screen state machine for now. Add browser history and URLs as a
   separate, approved task.
3. The API is the only source of truth for users, listings, saved items, and
   inspections.
4. Object storage holds all images, videos, avatars, and recordings. The
   database stores URLs or storage keys only.
5. Do not put passwords, tokens, or full inspection data in `localStorage`.
   Preferences such as the inspection flag and notification toggle move to the
   user account. Short-lived UI hints may stay in browser storage.

---

## 3. Feature Scope Matrix

| Feature | Today | Target for this design | Status |
|---|---|---|---|
| Email + password signup, login, verify code, logout | Uses `src/api/auth.js`; accounts in SQLite with scrypt hashes, cookie sessions, and 6-digit email codes | Real accounts, hashed passwords, session, email verification code | Built (2026-12-22) |
| Password reset | Uses `src/api/auth.js`; forgot and reset screens call the API | Real reset by email code, with reset screens | Built (2026-12-22) |
| Google and Apple login | Buttons disabled with "Not available yet" | Not in this release. Keep buttons disabled or hidden until approved. | Not in current scope |
| Profile view | Uses `src/api/profile.js`; real name, email, phone, avatar from SQLite; edit and avatar upload work | Read real user name, email, avatar; edit name and phone; avatar upload | Built (2026-12-22) |
| Profile settings, security, help, terms | Placeholder notices | Keep as placeholders | Not in current scope |
| Listing browse and filters | Uses `src/api/properties.js`; server search and paging over 7 seeded SQLite listings | Server search with the same filters and paging | Built (2026-12-22) |
| Property details + gallery | Detail data comes from the API. Shows one main image per listing; multi-photo gallery falls back to sample photos. Cost breakdown and About show "Not provided" | Listing summary and media from storage; Cost Breakdown and About tabs show "Not provided" until real per-listing data is supplied | Partially built (API details done; per-listing gallery, cost, and About pending) |
| Property video | Dialog exists; all seeded listings have no video URL, so the tour button is disabled | Keep dialog support. Add `videoUrl` only when real videos exist. | Optional / not in current scope |
| Saved properties | Uses `src/api/saved.js`; per-user list in SQLite | Per-user saved list on server | Built (2026-12-22) |
| Virtual inspection booking | Uses `src/api/inspections.js`; server booking saves areas, time slots, and dates; overlapping bookings allowed; no capacity rule | Server booking; save areas; list active time slots; accept overlapping bookings | Built (2026-12-22) |
| Cancel inspection | Server cancel sets status `cancelled`; only `upcoming` inspections can be cancelled | Server cancel with status change | Built (2026-12-22) |
| Reschedule inspection | None | Not included | Not in current scope |
| My Inspections tabs | Real records for the signed-in user, grouped by status. The list reloads when the screen opens. | Real records for the signed-in user, grouped by status | Built (2026-12-22) |
| Inspection lifecycle | Server moves `upcoming` to `ongoing` at start time and to `completed` one hour later; sets `started_at` and `completed_at` | Status changes by time; cancelling only before start | Built (2026-12-22) |
| Home next inspection + cancel | Reads server inspections; cancel calls the API | Same UI, reads from server | Built (2026-12-22) |
| Live virtual inspection (video, mic, camera) | UI toggles only; sample location state; no real video, GPS, or recording | Real-time video room, checks, GPS, recording | Proposed, later phase |
| Recording playback | Dialog supports `recordingUrl`; no recordings exist yet | Serve recording URL from server | Proposed, depends on live phase |
| Notifications | Empty panel + on/off switch; the preference is saved on the server | Preference on server; notification records and triggers | Partially built (preference done; records and delivery pending) |
| Contact an Agent | Button disabled with "Not available yet" | Not included | Not in current scope |
| Make a Request | Button disabled with "Not available yet" | Not included | Not in current scope |
| Physical inspections | None | Not included | Not in current scope |
| Reviews and ratings | None | Not included | Not in current scope |
| Payments | None | Not included | Not in current scope |
| Landlord / agent / admin portals | None. `roles` and `user_roles` tables exist; no role checks | Data model supports roles; portals are new work | Proposed, later phase |

---

## 4. Data Model

### 4.1 Conventions

- Primary keys are UUIDs unless stated otherwise.
- All timestamps are UTC. API sends ISO 8601 strings.
- Money is stored as integer kobo (1 naira = 100 kobo) or integer naira without
  decimals. Choose one and keep it everywhere. This design uses integer kobo
  with a `currency` field fixed to `NGN`.
- Dates use `date` (YYYY-MM-DD) and times use `time` (HH:MM, 24-hour) or a
  timezone-aware timestamp. Inspection dates and times are local Nigeria time
  (WAT, UTC+1) in the UI.
- Status values are lowercase text with a check constraint.

### 4.2 Entity list

#### Existing-scope entities (needed now)

1. `users`
2. `user_profiles`
3. `sessions`
4. `properties`
5. `property_media`
6. `saved_properties`
7. `inspections`
8. `inspection_areas`
9. `inspection_selected_areas`
10. `inspection_time_slots`
11. `user_preferences`

#### Proposed later entities

12. `roles` and `user_roles`
13. `notifications`
14. `live_inspection_sessions` (only if live video is approved)
15. `administrative_areas` (optional; can stay in frontend)

#### Entities for features not in scope

Reviews, payments, physical inspections, messages, and requests have no tables
in this design.

### 4.3 Table definitions

#### `users` (Proposed)

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `email` | text unique, not null | Lowercase on save |
| `password_hash` | text not null | Strong hash, never plain text |
| `email_verified_at` | timestamptz null | Set when verification passes |
| `status` | text not null default `'active'` | `active`, `suspended` |
| `created_at` | timestamptz not null | |
| `updated_at` | timestamptz not null | |

#### `user_profiles` (Proposed)

| Column | Type | Notes |
|---|---|---|
| `user_id` | UUID PK, FK `users.id` | One-to-one |
| `first_name` | text not null | From signup form |
| `last_name` | text not null | From signup form |
| `phone` | text null | Optional profile field; not used for verification in this release |
| `avatar_url` | text null | Object storage URL for the profile photo |
| `created_at`, `updated_at` | timestamptz | |

Note: the current signup form collects first name, last name, email, password,
and confirm password. No phone field is needed. The first release verifies new
accounts by email code (Section 11.1). Change the verification screen copy from
"code sent to your phone number" to the email address used at signup. Phone
verification is not in this release; add it later as an optional profile field
and a separate verification step.

#### `sessions` (Proposed)

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `user_id` | UUID FK `users.id` | |
| `token_hash` | text not null | Store hash, not raw token |
| `expires_at` | timestamptz not null | |
| `revoked_at` | timestamptz null | Set on logout |
| `created_at` | timestamptz not null | |

#### `roles` and `user_roles` (Proposed, later phase)

| Table | Columns |
|---|---|
| `roles` | `id`, `name` unique (`seeker`, `landlord`, `agent`, `admin`) |
| `user_roles` | `user_id`, `role_id`, `created_at`, PK (`user_id`, `role_id`) |

Today every user acts as a seeker. No role is stored in the frontend. Add the
tables in Phase 1 so roles can be enforced later, but do not build role portals
until approved. There is no separate `inspector` role in this design. Add one
only after a separate product decision (Section 11.1).

#### `properties` (Existing fields, Proposed storage)

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `category` | text not null | `Self Contain`, `Mini Flat`, `Apartment`, `Duplex` |
| `location_text` | text not null | Example: `Lekki Phase 1, Lagos` |
| `state` | text not null | Example: `Lagos` |
| `lga` | text not null | Example: `Eti-Osa` |
| `rent_kobo` | bigint null | Per year |
| `buy_kobo` | bigint null | |
| `shortlet_kobo` | bigint null | Per night |
| `bedrooms` | smallint not null | |
| `bathrooms` | smallint not null | |
| `area_text` | text not null | Example: `754 ft²` |
| `furnished` | boolean not null default false | |
| `has_virtual_tour` | boolean not null default false | |
| `agent_id` | UUID null, FK `users.id` | Null until agent accounts exist |
| `agent_display_name` | text null | Current data uses `Babalola Samuel` as text |
| `status` | text not null default `'active'` | `active`, `hidden`, `archived` |
| `created_at`, `updated_at` | timestamptz | |

Indexes: (`status`, `category`), (`state`, `lga`), (`rent_kobo`), (`buy_kobo`),
(`shortlet_kobo`). Future free-text search index on `location_text`.

Fields the current UI needs that are not yet in the listing data (Proposed
content, not schema blockers):

- Cost breakdown per property: annual rent, agency fee, legal fee, caution
  deposit, service charge, total. Today it is hardcoded to ₦3,500,000 /
  ₦3,640,000 for every property.
- About sections per property: specifications, power and utilities, building
  and security, location and accessibility, interior features, neighborhood.
  Today these are fixed sample texts.

Content rule (settled, Section 11.1): the API returns `null` for a listing's
cost breakdown and About sections until real data exists for that listing. The
frontend shows "Not provided" in the Cost Breakdown and About tabs. Do not show
the sample amounts or sample text as listing data.

#### `property_media` (Proposed)

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `property_id` | UUID FK `properties.id` | |
| `kind` | text not null | `image`, `video` |
| `storage_key` / `url` | text not null | Object storage path |
| `alt_text` | text not null | |
| `sort_order` | smallint not null default 0 | Gallery order |
| `is_primary` | boolean not null default false | Card image |
| `created_at` | timestamptz not null | |

A listing needs one primary image today. Gallery photos are shared samples
today and can move to per-property media later.

#### `saved_properties` (Existing feature)

| Column | Type | Notes |
|---|---|---|
| `user_id` | UUID FK `users.id` | |
| `property_id` | UUID FK `properties.id` | |
| `created_at` | timestamptz not null | |
| PK | (`user_id`, `property_id`) | |

Index: `user_id`, `created_at desc`.

#### `inspections` (Existing feature)

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `user_id` | UUID FK `users.id` | Owner of the booking |
| `property_id` | UUID FK `properties.id` | |
| `type` | text not null default `'virtual'` | Only `virtual` today |
| `status` | text not null | `upcoming`, `ongoing`, `completed`, `cancelled` |
| `date` | date not null | Local date |
| `time` | text not null | Example: `11:00 AM`; store also `starts_at` |
| `starts_at` | timestamptz not null | For ordering and reminders |
| `agent_id` | UUID null, FK `users.id` | Null until agent accounts exist |
| `agent_display_name` | text not null default `'Babalola Samuel'` | Snapshot at booking |
| `property_name_snapshot` | text not null | Example: `Victoria Island, Lagos` |
| `property_category_snapshot` | text not null | Example: `Duplex` |
| `property_image_snapshot` | text null | Fallback if listing changes |
| `recording_url` | text null | Set when a recording exists |
| `started_at` | timestamptz null | Set when call starts |
| `cancelled_at` | timestamptz null | Set on cancel |
| `completed_at` | timestamptz null | |
| `created_at`, `updated_at` | timestamptz | |

Why snapshots: the current UI shows property name, category, agent, and image on
inspection cards. Snapshots keep cards readable if a listing changes later. The
listing remains the source of truth for the property page; resolve listing
fields by `property_id` when the listing still exists, as the frontend does
today.

Indexes: (`user_id`, `status`), (`user_id`, `starts_at`), (`property_id`,
`starts_at`).

#### `inspection_areas` (Existing UI list, Proposed storage)

| Column | Type |
|---|---|
| `id` | UUID PK or smallint |
| `label` | text unique |
| `sort_order` | smallint |
| `is_active` | boolean default true |

Current labels: `Living room and bedrooms`, `Kitchen and bathrooms`,
`Water and electricity`, `Parking and compound`, `Security and surroundings`,
`Network signal`.

#### `inspection_selected_areas` (Missing persistence today)

| Column | Type |
|---|---|
| `inspection_id` | UUID FK `inspections.id` |
| `area_id` | FK `inspection_areas.id` |
| PK | (`inspection_id`, `area_id`) |

The booking sheet lets the user pick areas, but the current callback passes
only date and time. Save the areas when booking.

#### `inspection_time_slots` (Existing fixed list, Proposed storage)

| Column | Type |
|---|---|
| `id` | smallint PK |
| `label` | text unique (`9:00 AM`, `11:00 AM`, `01:00 PM`, `02:00 PM`, `03:00 PM`, `04:00 PM`) |
| `start_time` | time |
| `is_active` | boolean |

For the first backend release, accept only these slots. Per-property or
per-agent availability rules are **Proposed later**.

Booking rules for the first release (settled, Section 11.1):

- Date must be today or later in WAT. The frontend now disables past dates.
- Slot must be active, and the date and time must not be in the past.
- No server-side capacity or overlap limit. The server accepts overlapping
  bookings for the same property, date, and time from one or more users. A
  booked slot stays open.
- New bookings start as `upcoming`.

#### `user_preferences` (Existing toggles)

| Column | Type | Notes |
|---|---|---|
| `user_id` | UUID PK, FK `users.id` | |
| `inspection_interest` | boolean not null default false | Maps to `rentcheck-inspection-preference` |
| `notifications_enabled` | boolean not null default false | Maps to `rentcheck-notifications-enabled` |
| `updated_at` | timestamptz not null | |

#### `notifications` (UI prototype, Proposed later)

| Column | Type |
|---|---|
| `id` | UUID PK |
| `user_id` | UUID FK `users.id` |
| `title` | text not null |
| `body` | text not null |
| `kind` | text not null |
| `read_at` | timestamptz null |
| `created_at` | timestamptz not null |

Triggers to approve first: booking confirmed, booking cancelled, inspection
starting soon, completed recording ready. Do not add other triggers yet.

#### `live_inspection_sessions` (Proposed, later phase)

| Column | Type | Notes |
|---|---|---|
| `inspection_id` | UUID PK, FK `inspections.id` | |
| `room_id` | text not null | From the real-time provider |
| `status` | text not null | `scheduled`, `live`, `ended` |
| `location_verified` | boolean null | From GPS check |
| `recording_url` | text null | Or on `inspections` |
| `started_at`, `ended_at` | timestamptz null | |

The three static checks (agent identity, property documents, live walkthrough)
would each need a stored state only when live inspections become real.

### 4.4 Relationships

```
users 1---1 user_profiles
users 1---* sessions
users *---* roles            (user_roles)
users 1---* saved_properties *---1 properties
users 1---* inspections *---1 properties
inspections 1---* inspection_selected_areas *---1 inspection_areas
inspections *---1 inspection_time_slots   (by selected time, or store slot_id)
properties 1---* property_media
users 1---1 user_preferences
users 1---* notifications
inspections 1---1 live_inspection_sessions
users 1---* properties       (agent_id, nullable)
```

Add `time_slot_id` to `inspections` if the API should validate against the
lookup table by key instead of by label.

---

## 5. Roles and Permissions

### 5.1 Roles

| Role | In frontend today | Phase |
|---|---|---|
| Seeker / tenant | Yes, as the only generic user | Phase 1 |
| Agent | Text only (`Babalola Samuel`) | Data model now; login and portal later |
| Landlord / owner | No | Later |
| Admin | No | Later |

Settled decision (Section 11.1): use "Agent" for the person who shows a
property. Do not create a separate `inspector` role now. Change the current
"Contact an Inspector" copy to "agent" wording or hide the button until the
feature is approved.

### 5.2 Permission rules for Phase 1 (Proposed)

| Action | Seeker | Agent | Admin |
|---|---|---|---|
| Browse active properties | Yes | Yes | Yes |
| Save or unsave a property | Own list | Own list | Own list |
| Book an inspection | Yes, for self | No (Phase 1) | No |
| List own inspections | Yes | — | — |
| Cancel an inspection | Own `upcoming` only | — | — |
| View inspection details | Own only | Assigned only (later) | All (later) |
| Update profile | Own only | Own only | Own only |
| Read notifications / preferences | Own only | Own only | Own only |

Server checks every rule. The frontend never decides access on its own.

---

## 6. API Requirements (Proposed)

Base path: `/api`. JSON request and response bodies. Auth by secure HTTP-only
session cookie (recommended) or bearer token. Every user-scoped endpoint
returns only the signed-in user's records.

### 6.1 Auth

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/auth/register` | first_name, last_name, email, password | 201 user summary; sends verification code by email |
| POST | `/auth/verify` | email, code (6 digits) | 200 verified; starts session |
| POST | `/auth/resend-code` | email | 204 |
| POST | `/auth/forgot-password` | email | 204 by default; 200 with `dev_code` in dev mode when `EXPOSE_DEV_CODE` is true and no Resend key is set; sends a 6-digit reset code if the account exists |
| POST | `/auth/reset-password` | email, code (6 digits), password | 200; sets the new password and revokes all sessions |
| POST | `/auth/login` | email, password | 200 session + user + profile |
| POST | `/auth/logout` | — | 204; revoke session |
| GET | `/auth/me` | — | 200 user + profile + preferences, or 401 |

Verification and password reset use a 6-digit code sent by email to the address
used at signup (Section 11.1). Codes are kept apart by purpose: a signup code
cannot reset a password, and a reset code cannot verify an email. Phone
verification is not in this release.

Social login endpoints are **not in this release** because the matching UI is
not built.

### 6.2 Profile and preferences

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/profile` | — | first_name, last_name, email, phone, avatar_url |
| PATCH | `/profile` | first_name, last_name, phone | updated profile |
| POST | `/profile/avatar` | image file | updated avatar_url |
| PATCH | `/preferences` | inspection_interest, notifications_enabled | updated preferences |

### 6.3 Areas and properties

| Method | Path | Query / request | Response |
|---|---|---|---|
| GET | `/areas/states` | — | state names (or keep static in frontend) |
| GET | `/areas/states/:state/lgas` | — | LGA names |
| GET | `/properties` | `mode` (rent/buy/shortlet), `category`, `state`, `lga`, `priceMin`, `priceMax`, `furnished`, `virtualTour`, `page`, `pageSize` | paged list of listing cards |
| GET | `/properties/:id` | — | listing detail: fields, media[], cost_breakdown, about_sections |

Response shape for a card must include the existing fields: `id`, `category`,
`location`, `state`, `lga`, `rent`, `buy`, `shortlet`, `bedrooms`,
`bathrooms`, `area`, `furnished`, `virtualTour`, `image`, `videoUrl`.
Prices are returned in naira as integers so the current formatting works.
`cost_breakdown` and `about_sections` return `null` until real content exists
for that listing; the frontend shows "Not provided" in both tabs. The frontend
must not show fake amounts or sample About text as real data.

### 6.4 Saved properties

| Method | Path | Response |
|---|---|---|
| GET | `/saved-properties` | list of property cards |
| POST | `/saved-properties/:propertyId` | 201 or 204 |
| DELETE | `/saved-properties/:propertyId` | 204 |

### 6.5 Inspections

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/inspections` | optional `status` | all user inspections, newest first, grouped on client |
| GET | `/inspections/availability` | `propertyId`, `month` | active slots per date; a booking by another user does not make a slot unavailable |
| POST | `/inspections` | propertyId, date, time, areaIds[] | 201 inspection; 400 if date, time, or area is invalid; overlapping bookings are allowed |
| POST | `/inspections/:id/cancel` | — | 200 updated inspection; 409 if not `upcoming` |
| GET | `/inspections/:id` | — | inspection detail + recording_url |
| GET | `/inspection-areas` | — | active area labels for the booking sheet |

Not in this release: reschedule, physical inspection, ratings, payment.

### 6.6 Notifications (later)

| Method | Path | Response |
|---|---|---|
| GET | `/notifications` | user notification list |
| PATCH | `/notifications/:id/read` | 204 |

### 6.7 Error format

```json
{
  "error": {
    "code": "INVALID_BOOKING_DATE",
    "message": "Choose today or a later date.",
    "fields": { "date": "This date is in the past." }
  }
}
```

Use 400 for invalid input, 401 for no session, 403 for wrong owner or role, 404
for missing or hidden records, 409 for state conflicts (for example, cancelling
an inspection that is not upcoming), and 429 for rate limits.

---

## 7. Backend Module Design (Proposed)

| Module | Responsibility | Phase |
|---|---|---|
| Auth | Register, verify code, login, logout, sessions, password hashing, rate limits | 1 |
| Users and profile | Profile read/update, avatar upload, preferences | 1 |
| Catalog | Properties, media, filters, paging, cost/about content when available | 1 |
| Saved properties | Add, remove, list saved for one user | 1 |
| Inspections | Active slots, booking, list, cancel, areas, status rules | 1 |
| Media storage | Upload, resize, serve private and public files | 1 |
| Notifications | Records and preference delivery; email for verification first | 1 (code), later (panel) |
| Live inspection | Signaling, video rooms, GPS check, recording | Later |
| Admin | Listing, user, and inspection management | Later |
| Payments | Not planned | Not in scope |

### File and image storage (Proposed)

- Public: listing images, listing videos, gallery photos, default avatars.
- Private: profile avatars if the user wants privacy, inspection recordings,
  and any future verification documents.
- Serve media with size limits and server-side resizing. Do not store files in
  the database. Do not store files in `localStorage`.
- The three large onboarding JPGs (about 14 MB together) should be compressed
  and served as responsive assets when the backend/media phase starts. This is
  a frontend asset fix, not a database item.

---

## 8. Integration Dependencies

| Frontend area | API | Auth | DB | Media | Email | Real-time | Payments |
|---|---|---|---|---|---|---|---|
| Splash / onboarding | No | No | No | No | No | No | No |
| Login / signup / verify | Yes | Yes | Yes | No | Yes (code) | No | No |
| Home search and listings | Yes | Public read | Yes | Images | No | No | No |
| Property details | Yes | Public read | Yes | Images/video | No | No | No |
| Save / unsave | Yes | Yes | Yes | No | No | No | No |
| Booking sheet | Yes | Yes | Yes | No | Optional | Optional slot check | No |
| My Inspections + cancel | Yes | Yes | Yes | Recording | Optional | No | No |
| Home next inspection | Yes | Yes | Yes | No | Optional | No | No |
| Notifications panel | Yes | Yes | Yes | No | Later | Optional push | No |
| Profile | Yes | Yes | Yes | Avatar | No | No | No |
| Live inspection | Yes | Yes | Yes | Recording | No | Yes | No |

---

## 9. Frontend Changes Required (Proposed)

Keep the design and plain CSS. These are the smallest changes needed to use the
backend:

1. Add `src/api/` with one request helper and one file per domain (auth,
   properties, saved, inspections, profile, preferences). Read the API base URL
   from an environment variable.
2. Add a session check on app start (`GET /auth/me`). Show a loading state,
   then Home or Login. Keep the splash and onboarding flow.
3. Replace `readSavedPropertyIds`, `readInspections`, and the two preference
   hooks with server calls. Keep short in-memory states and simple loading and
   error messages.
4. Pass `propertyId` and selected areas into the booking call. Remove the
   dependency on the global `activeProperty` inside the booking handler.
5. Replace static "Peter Pen", avatar, and "Email address unavailable" with the
   signed-in profile.
6. Replace the hardcoded cost breakdown and sample About text with server data.
   While a listing has no real data, show "Not provided" in the Cost Breakdown
   and About tabs. Do not show the sample values as listing data.
7. Generate inspection ids on the server. Remove `booking-${Date.now()}`.
8. Disable or hide the social login buttons, "Contact an Agent" (currently
   labelled "Contact an Inspector"), and "Make a Request" until their features
   are approved. Do not leave dead buttons that look real. The "Forgot
   Password?" button now opens the password reset flow.
9. Add basic form validation on signup and login (required fields, email
   format, password rule, confirm password match).
10. Unify the three bottom navigation components and repeated icon maps during
    integration, without changing the look.
11. Change the verification screen copy to say the code was sent by email.
    Keep phone as an optional profile field.

---

## 10. Security Requirements (Proposed)

- Hash passwords with a modern slow hash. Never log, store, or send them back.
- Use server sessions or signed tokens in HTTP-only, Secure, SameSite cookies.
- Rate-limit login, signup, verification, and resend-code endpoints.
- Verification codes expire quickly and allow a limited number of tries.
- Validate every request body on the server. Do not trust ids or roles from the
  client.
- Check ownership on every inspection, saved item, notification, and profile
  request. Return 404 or 403, never another user's data.
- Do not return stack traces or internal ids in error bodies.
- Set CORS to the known frontend origin only. Use HTTPS only.
- Remove `localStorage` user data on logout so a shared device does not show
  the next person saved items or inspections.
- Upload limits: check file type and size. Strip metadata. Serve user uploads
  from a separate origin or bucket.
- Keep secrets in server environment variables. Never put secrets in the
  frontend build.

---

## 11. Risks and Settled Decisions

### 11.1 Settled decisions (2026-12-22)

| Decision | Choice | Effect on this design |
|---|---|---|
| Account verification | Email code now; phone verification later | Signup keeps its current fields. `/auth/register` sends the code by email. Change the verification screen copy from phone number to email address. Phone stays an optional profile field. No SMS sender in Phase 1. |
| Inspection slot capacity | No server limit; allow overlapping bookings | The server does not block a slot because of another booking. One or more users can book the same property, date, and time, and a user can hold more than one booking at the same date and time. `GET /inspections/availability` lists active slots, not remaining capacity. No capacity setting is added. Accepted risk: two users can book the same property at the same time. Review this if missed inspections become a problem. |
| Fake cost breakdown and About content | Show "Not provided" until real listing data exists | `cost_breakdown` and `about_sections` return `null` until real data exists for that listing. Keep both tabs and show "Not provided" in each tab. Do not show the hardcoded ₦3,500,000 / ₦3,640,000 values or the sample About text as listing data. |
| Agent or inspector wording | Use "Agent" only; no separate inspector role now | Use "agent" for the person who shows a property. The `inspector` role is removed from the Phase 1 role list. Rename or hide the current "Contact an Inspector" button under agent wording. Add a separate inspector role only after a new product decision. |

### 11.2 Remaining risks

| Risk | Impact | Mitigation |
|---|---|---|
| Selected inspection areas are not saved today | Booking data is incomplete | Save them in `inspection_selected_areas` from day one |
| Local data is not per user | Privacy bug once accounts exist | Move all user data to the server; clear local keys on logout |
| Overlapping bookings are allowed by design | Two users can book the same property at the same time | Show clear booking details. Review missed inspections and add a capacity rule later if needed |
| Sample inspections show for every new browser | False records | Seed demo data only in development, never for real accounts |
| Live inspection is UI only | Largest effort and depends on real video provider | Keep it out of Phase 1; plan it after bookings and roles are stable |
| Large images in the bundle | Slow first load | Compress and serve from storage in the media phase |
| No routing | No shareable listing links; refresh resets screen | Add URLs in a separate approved task |

---

## 12. Delivery Phases (Proposed)

### Phase 1 — Core backend for today's features
1. Build from the settled decisions in Section 11.1. In Phase 1, only a seeker can book an inspection.
2. Create the database for entities 1–11 and seed listing and area data.
3. Build auth, profile, preferences, catalog, saved properties, and inspections
   modules with the API above.
4. Add the frontend API layer and session check. Replace all `localStorage`
   user data and the static profile.
5. Remove dead buttons or mark them clearly as not available.
6. Acceptance: a new user can sign up, verify, log in, browse listings, save a
   property, book an inspection with areas, view it under Upcoming, cancel it,
   see it under Cancelled after reload, and log out on another device without
   seeing the first user's data.

Phase 1 build notes (2026-12-22):

- The API runs on Node.js and stores Phase 1 data in SQLite. Switch to the
  production database provider before release if needed.
- Verification and password reset codes go by email through Resend when
  `RESEND_API_KEY` is set. In development, the API prints the code in its log.
- A password reset revokes all open sessions for the account.
- Avatar files are saved on the server under `server/uploads`. Phase 2 moves
  listing media and avatars to object storage.
- Demo inspections are not seeded, so every real account starts with no
  inspection records.

### Phase 2 — Media and content
1. Move listing images and avatars to object storage.
2. Add real per-listing gallery, cost breakdown, and About data when supplied.
3. Enable the video dialog only for listings with a real video URL.
4. Compress large frontend assets.

### Phase 3 — Notifications
1. Store notification records and preference on the server.
2. Add triggers for booking confirmed, cancelled, and recording ready.
3. Add email delivery if approved.

### Phase 4 — Live virtual inspection
1. Choose a real-time video approach.
2. Add live session records, GPS check, check states, and recording upload.
3. Replace the sample toggles in the Live Inspection screen.

### Phase 5 — New roles and portals (new product scope)
1. Agent, landlord, and admin accounts and permissions. A separate inspector
   role needs a new product decision first.
2. Assignment of agents to properties and inspections.
3. Admin tools.

### Outside this roadmap
Reviews, ratings, payments, physical inspections, messaging, requests, and
social login. Add them only after a product decision and a new revision of this
document. Password reset was approved on 2026-12-22 and is built.

---

## 13. Existing-to-Backend Mapping

| Current source | Moves to backend |
|---|---|
| `homePropertyListings.js` | `properties` + `property_media` |
| `profile` values in `ProfileScreen` / `HomeScreen` header | `users` + `user_profiles` |
| `rentcheck-saved-property-ids` | `saved_properties` |
| `rentcheck-inspection-records` | `inspections` + `inspection_selected_areas` |
| `inspectionRecords.js` samples | Development seed only |
| `rentcheck-inspection-preference`, `rentcheck-notifications-enabled` | `user_preferences` |
| `propertyGalleryPhotos.js`, `location-map.webp` | Static assets until real per-listing media exists |
| `nigerianAdministrativeAreas.js` + CSV | Can stay frontend or move to an API table |
| Hardcoded time slots and inspection areas | `inspection_time_slots`, `inspection_areas` |
| Fake login and verification handlers | Auth API |
| Static checks in `LiveVirtualInspectionScreen` | `live_inspection_sessions` (Phase 4) |
