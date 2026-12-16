CREATE TABLE IF NOT EXISTS sensi_orders (
  id text PRIMARY KEY,
  product text NOT NULL CHECK (product IN ('brazilian', 'generator')),
  amount_inr integer NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
  device_profile jsonb,
  access_token_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  reviewed_at timestamptz,
  generated_profile jsonb
);

CREATE INDEX IF NOT EXISTS sensi_orders_created_at_idx ON sensi_orders (created_at DESC);
