-- Full, auditable transaction history and per-region/month collection coverage.
CREATE TABLE IF NOT EXISTS public.transactions (
  id VARCHAR(120) PRIMARY KEY,
  apartment_id VARCHAR(100) REFERENCES public.apartments(id) ON DELETE SET NULL,
  bjd_code VARCHAR(10) NOT NULL,
  trade_type VARCHAR(20) NOT NULL,
  deal_date DATE NOT NULL,
  deal_year INT NOT NULL,
  deal_month INT NOT NULL,
  deal_day INT,
  price INT NOT NULL DEFAULT 0,
  monthly_rent INT NOT NULL DEFAULT 0,
  area_sqm DOUBLE PRECISION NOT NULL,
  pyeong INT,
  floor INT,
  apt_name_raw VARCHAR(255) NOT NULL,
  jibun_raw VARCHAR(100),
  is_canceled BOOLEAN DEFAULT FALSE,
  cancel_date DATE,
  contract_term VARCHAR(50),
  data_source_id VARCHAR(50) DEFAULT 'apt-trade',
  base_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS source_record_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS lawd_code VARCHAR(5),
  ADD COLUMN IF NOT EXISTS umd_code VARCHAR(5),
  ADD COLUMN IF NOT EXISTS umd_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS build_year INT,
  ADD COLUMN IF NOT EXISTS apt_seq VARCHAR(30),
  ADD COLUMN IF NOT EXISTS raw_payload JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_source_record
  ON public.transactions(source_record_id);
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

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read on transactions" ON public.transactions;
CREATE POLICY "Allow public read on transactions"
  ON public.transactions FOR SELECT USING (true);
