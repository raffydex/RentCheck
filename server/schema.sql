CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  email_verified_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE IF NOT EXISTS user_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  provider_user_id TEXT NOT NULL,
  provider_email TEXT,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (provider, provider_user_id),
  UNIQUE (user_id, provider)
);
CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities(user_id);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  reauthenticated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS reauthenticated_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS properties (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  location_text TEXT NOT NULL,
  state TEXT NOT NULL,
  lga TEXT NOT NULL,
  rent_kobo BIGINT,
  buy_kobo BIGINT,
  shortlet_kobo BIGINT,
  bedrooms INTEGER NOT NULL,
  bathrooms INTEGER NOT NULL,
  area_text TEXT NOT NULL,
  furnished BOOLEAN NOT NULL DEFAULT FALSE,
  has_virtual_tour BOOLEAN NOT NULL DEFAULT FALSE,
  agent_id TEXT REFERENCES users(id),
  agent_display_name TEXT,
  cost_breakdown_json TEXT,
  about_sections_json TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'archived')),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_properties_status_category ON properties(status, category);
CREATE INDEX IF NOT EXISTS idx_properties_state_lga ON properties(state, lga);
CREATE INDEX IF NOT EXISTS idx_properties_rent ON properties(rent_kobo);
CREATE INDEX IF NOT EXISTS idx_properties_buy ON properties(buy_kobo);
CREATE INDEX IF NOT EXISTS idx_properties_shortlet ON properties(shortlet_kobo);

CREATE TABLE IF NOT EXISTS property_media (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  url TEXT NOT NULL,
  alt_text TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_property_media_property ON property_media(property_id, sort_order);

CREATE TABLE IF NOT EXISTS saved_properties (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, property_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_properties_user ON saved_properties(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS inspection_areas (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inspection_time_slots (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL UNIQUE,
  start_time TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inspections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id),
  type TEXT NOT NULL DEFAULT 'virtual' CHECK (type IN ('virtual')),
  status TEXT NOT NULL CHECK (status IN ('upcoming', 'ongoing', 'completed', 'cancelled')),
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  time_slot_id INTEGER NOT NULL REFERENCES inspection_time_slots(id),
  agent_id TEXT REFERENCES users(id),
  agent_display_name TEXT NOT NULL DEFAULT 'Babalola Samuel',
  property_name_snapshot TEXT NOT NULL,
  property_category_snapshot TEXT NOT NULL,
  property_image_snapshot TEXT,
  recording_url TEXT,
  started_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inspections_user_status ON inspections(user_id, status);
CREATE INDEX IF NOT EXISTS idx_inspections_user_starts ON inspections(user_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_inspections_property_starts ON inspections(property_id, starts_at);

CREATE TABLE IF NOT EXISTS inspection_selected_areas (
  inspection_id TEXT NOT NULL REFERENCES inspections(id) ON DELETE CASCADE,
  area_id INTEGER NOT NULL REFERENCES inspection_areas(id),
  PRIMARY KEY (inspection_id, area_id)
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  inspection_interest BOOLEAN NOT NULL DEFAULT FALSE,
  notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS email_verification_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL DEFAULT 'verify' CHECK (purpose IN ('verify', 'reset')),
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verification_codes_user ON email_verification_codes(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inspection_id TEXT REFERENCES inspections(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
