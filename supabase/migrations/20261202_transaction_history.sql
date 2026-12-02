-- Full, auditable transaction history and per-region/month collection coverage.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS source_record_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS lawd_code VARCHAR(5),
  ADD COLUMN IF NOT EXISTS umd_code VARCHAR(5),
  ADD COLUMN IF NOT EXISTS umd_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS build_year INT,
  ADD COLUMN IF NOT EXISTS apt_seq VARCHAR(30),
  ADD COLUMN IF NOT EXISTS raw_payload JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_source_record
  ON public.transactions(source_record_id)
  WHERE source_record_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_apartment_date
  ON public.transactions(apartment_id, deal_date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_lawd_month
  ON public.transactions(lawd_code, deal_year, deal_month, trade_type);

CREATE TABLE IF NOT EXISTS public.transaction_sync_months (
  lawd_code VARCHAR(5) NOT NULL,
  deal_month CHAR(6) NOT NULL,
  trade_type VARCHAR(20) NOT NULL,
  total_count INT NOT NULL DEFAULT 0,
  stored_count INT NOT NULL DEFAULT 0,
  page_count INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (lawd_code, deal_month, trade_type)
);

ALTER TABLE public.transaction_sync_months ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read on transaction_sync_months" ON public.transaction_sync_months;
CREATE POLICY "Allow public read on transaction_sync_months"
  ON public.transaction_sync_months FOR SELECT USING (true);

CREATE INDEX IF NOT EXISTS idx_transaction_sync_months_completed
  ON public.transaction_sync_months(deal_month, trade_type, completed_at DESC);
