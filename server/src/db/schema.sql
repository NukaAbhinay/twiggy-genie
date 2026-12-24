-- Twiggy Genie schema (Phase 1). Idempotent: safe to run repeatedly.

CREATE TABLE IF NOT EXISTS restaurants (
  id          TEXT PRIMARY KEY CHECK (id ~ '^R[0-9]{3}$'),
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  cuisine     TEXT NOT NULL,
  description TEXT NOT NULL,
  lat         DOUBLE PRECISION NOT NULL,
  lng         DOUBLE PRECISION NOT NULL,
  rating      NUMERIC(2,1) NOT NULL,
  open_hours  TEXT NOT NULL,
  is_open     BOOLEAN NOT NULL,
  price_band  SMALLINT NOT NULL CHECK (price_band BETWEEN 1 AND 4)
);
CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants (city);

CREATE TABLE IF NOT EXISTS dishes (
  id            TEXT PRIMARY KEY CHECK (id ~ '^D[0-9]{4}$'),
  restaurant_id TEXT NOT NULL REFERENCES restaurants (id),
  name          TEXT NOT NULL,
  veg_type      TEXT NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly BOOLEAN NOT NULL,
  spice_level   SMALLINT NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
  allergens     TEXT[] NOT NULL DEFAULT '{}'
                CHECK (allergens <@ ARRAY['gluten','tree_nut','peanut','soy','dairy','egg','shellfish']::text[]),
  price         INTEGER NOT NULL CHECK (price > 0),
  prep_minutes  INTEGER NOT NULL CHECK (prep_minutes >= 0),
  rating        NUMERIC(2,1) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes (restaurant_id);

-- Real users and isolated eval users share this table (is_eval distinguishes them).
CREATE TABLE IF NOT EXISTS users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          TEXT UNIQUE,
  password_hash  TEXT,
  name           TEXT,
  address        TEXT,
  city           TEXT,
  lat            DOUBLE PRECISION,
  lng            DOUBLE PRECISION,
  diet           TEXT NOT NULL DEFAULT 'nonveg' CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens      TEXT[] NOT NULL DEFAULT '{}'
                 CHECK (allergens <@ ARRAY['gluten','tree_nut','peanut','soy','dairy','egg','shellfish']::text[]),
  default_budget INTEGER CHECK (default_budget IS NULL OR default_budget > 0),
  is_eval        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
