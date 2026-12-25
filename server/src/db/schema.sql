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

-- One active cart per user; a cart belongs to exactly one restaurant.
CREATE TABLE IF NOT EXISTS carts (
  user_id       UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants (id),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cart_items (
  user_id UUID NOT NULL REFERENCES carts (user_id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES dishes (id),
  qty     INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 20),
  PRIMARY KEY (user_id, dish_id)
);

-- Single-use, expiring token binding a previewed cart (by hash) to a user.
CREATE TABLE IF NOT EXISTS order_confirmations (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cart_hash                   TEXT NOT NULL,
  total_inr                   INTEGER NOT NULL,
  requires_high_value_confirm BOOLEAN NOT NULL,
  expires_at                  TIMESTAMPTZ NOT NULL,
  used_at                     TIMESTAMPTZ,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_confirmations_user ON order_confirmations (user_id);

CREATE TABLE IF NOT EXISTS orders (
  id                TEXT PRIMARY KEY DEFAULT 'ORD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  user_id           UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id     TEXT NOT NULL REFERENCES restaurants (id),
  delivery_address  TEXT NOT NULL,
  total_inr         INTEGER NOT NULL,
  eta_minutes       INTEGER NOT NULL,
  status            TEXT NOT NULL DEFAULT 'PLACED'
                    CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
  confirmation_id   UUID REFERENCES order_confirmations (id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  order_id   TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  dish_id    TEXT NOT NULL REFERENCES dishes (id),
  name       TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  qty        INTEGER NOT NULL CHECK (qty > 0),
  PRIMARY KEY (order_id, dish_id)
);
-- Group orders (shared link). Friends add dishes without an account; the host merges them into their own cart.
CREATE TABLE IF NOT EXISTS group_orders (
  code         TEXT PRIMARY KEY,
  host_user_id TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'OPEN',
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_order_items (
  id         SERIAL PRIMARY KEY,
  group_code TEXT NOT NULL REFERENCES group_orders (code) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  dish_id    TEXT NOT NULL,
  qty        INT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_group_items_code ON group_order_items (group_code);
