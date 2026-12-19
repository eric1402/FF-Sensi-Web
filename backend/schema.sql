CREATE TABLE IF NOT EXISTS sensi_orders (
  id text PRIMARY KEY,
  product text NOT NULL,
  product_title text,
  customer_name text,
  pdf_key text,
  redirect_url text,
  idempotency_key_hash text,
  amount_inr integer NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
  device_profile jsonb,
  access_token_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  reviewed_at timestamptz,
  generated_profile jsonb,
  admin_archived_at timestamptz,
  payment_proof_key text,
  payment_proof_mime text,
  payment_proof_status text,
  payment_proof_reason text,
  payment_proof_uploaded_at timestamptz,
  payment_proof_attempts integer NOT NULL DEFAULT 0,
  payment_reference_hash text,
  payment_reference text
);

ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS product_title text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS customer_name text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS pdf_key text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS redirect_url text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS idempotency_key_hash text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS admin_archived_at timestamptz;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_proof_key text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_proof_mime text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_proof_status text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_proof_reason text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_proof_uploaded_at timestamptz;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_proof_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_reference_hash text;
ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS payment_reference text;

CREATE INDEX IF NOT EXISTS sensi_orders_created_at_idx ON sensi_orders (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS sensi_orders_idempotency_key_hash_idx ON sensi_orders (idempotency_key_hash);
CREATE UNIQUE INDEX IF NOT EXISTS sensi_orders_payment_reference_hash_idx ON sensi_orders (payment_reference_hash) WHERE payment_reference_hash IS NOT NULL;
DROP INDEX IF EXISTS sensi_orders_ready_expiry_idx;
CREATE INDEX IF NOT EXISTS sensi_orders_manual_review_expiry_idx ON sensi_orders (payment_proof_uploaded_at) WHERE status = 'pending' AND payment_proof_status = 'manual_review';

CREATE TABLE IF NOT EXISTS sensi_payment_references (
  reference_hash text PRIMARY KEY,
  order_id text NOT NULL UNIQUE REFERENCES sensi_orders(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS store_special_offers (
  id text PRIMARY KEY,
  title text NOT NULL,
  product_url text NOT NULL,
  image_url text NOT NULL DEFAULT '',
  image_key text,
  image_content_type text,
  platform_fee_inr integer NOT NULL,
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE store_special_offers ADD COLUMN IF NOT EXISTS image_key text;
ALTER TABLE store_special_offers ADD COLUMN IF NOT EXISTS image_content_type text;
ALTER TABLE store_special_offers DROP CONSTRAINT IF EXISTS store_special_offers_platform_fee_inr_check;

CREATE TABLE IF NOT EXISTS store_hours_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  opens_at_minute integer NOT NULL DEFAULT 660 CHECK (opens_at_minute BETWEEN 0 AND 1439),
  closes_at_minute integer NOT NULL DEFAULT 1200 CHECK (closes_at_minute BETWEEN 1 AND 1439),
  manual_mode text NOT NULL DEFAULT 'scheduled' CHECK (manual_mode IN ('scheduled', 'open', 'closed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (opens_at_minute < closes_at_minute)
);

ALTER TABLE store_hours_settings ADD COLUMN IF NOT EXISTS manual_mode text NOT NULL DEFAULT 'scheduled';

INSERT INTO store_hours_settings (id, opens_at_minute, closes_at_minute)
VALUES (1, 660, 1200)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS sensi_products (
  id text PRIMARY KEY,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('pdf', 'generator')),
  price_inr integer NOT NULL,
  minimum_price_inr integer NOT NULL,
  is_available boolean NOT NULL DEFAULT false,
  pdf_key text,
  description text NOT NULL DEFAULT '',
  image_key text,
  image_content_type text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO sensi_products (id, title, kind, price_inr, minimum_price_inr, is_available, pdf_key)
VALUES ('special-sensi', 'Special Device Sensi', 'pdf', 30, 30, false, NULL)
ON CONFLICT (id) DO NOTHING;
