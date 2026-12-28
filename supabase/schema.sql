-- ==============================================================================
-- NursePay Check v2.0: Supabase PostgreSQL Schema
-- ==============================================================================
-- Designed for private personal / small-group use (1-5+ users) on Supabase Free Tier.
-- All tables are strictly isolated by line_user_id and accessed ONLY via Next.js
-- server-side API routes using SUPABASE_SERVICE_ROLE_KEY after verifying the LINE
-- ID Token and issuing an HMAC-signed HttpOnly session cookie.
-- Safe to run on both fresh databases and upgrades from v1.0 (idempotent).
-- ==============================================================================

-- 1. Table: user_settings
CREATE TABLE IF NOT EXISTS public.user_settings (
    line_user_id VARCHAR PRIMARY KEY,
    display_name VARCHAR NOT NULL DEFAULT 'พยาบาล',
    picture_url TEXT,
    cutoff_start_day INT NOT NULL DEFAULT 21 CHECK (cutoff_start_day BETWEEN 1 AND 31),
    payout_month_offset INT NOT NULL DEFAULT 1 CHECK (payout_month_offset IN (0, 1)),
    include_base_salary BOOLEAN NOT NULL DEFAULT false,
    base_salary NUMERIC(10, 2) NOT NULL DEFAULT 24500.00,
    enable_direct_wallet BOOLEAN NOT NULL DEFAULT true,
    default_rates JSONB NOT NULL DEFAULT '{
        "m": 0,
        "a": 300,
        "n": 360,
        "ot_m": 750,
        "ot_a": 750,
        "ot_n": 800,
        "holiday": 300,
        "ot_hr": 120
    }'::jsonb,
    shift_times JSONB,
    selected_font VARCHAR DEFAULT 'noto',
    scan_label_mappings JSONB,
    calendar_ics_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Safe migrations for existing v1.0 databases
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS picture_url TEXT;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS enable_direct_wallet BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS shift_times JSONB;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS selected_font VARCHAR DEFAULT 'noto';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS scan_label_mappings JSONB;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS calendar_ics_url TEXT;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- 2. Table: extra_presets
CREATE TABLE IF NOT EXISTS public.extra_presets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    line_user_id VARCHAR NOT NULL REFERENCES public.user_settings(line_user_id) ON DELETE CASCADE,
    title VARCHAR NOT NULL,
    default_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    payout_channel VARCHAR NOT NULL DEFAULT 'DIRECT' CHECK (payout_channel IN ('HOSPITAL', 'DIRECT')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3. Table: pay_periods (Supports unlimited years per user)
CREATE TABLE IF NOT EXISTS public.pay_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    line_user_id VARCHAR NOT NULL REFERENCES public.user_settings(line_user_id) ON DELETE CASCADE,
    period_key VARCHAR NOT NULL, -- e.g. '2026-12'
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    rates_snapshot JSONB NOT NULL,
    shift_counts JSONB NOT NULL DEFAULT '{
        "m": 0,
        "a": 0,
        "n": 0,
        "ot_m": 0,
        "ot_a": 0,
        "ot_n": 0,
        "holiday": 0
    }'::jsonb,
    actual_slip_amount NUMERIC(10, 2),
    reconcile_status VARCHAR NOT NULL DEFAULT 'PENDING' CHECK (reconcile_status IN ('PENDING', 'MATCHED', 'DISCREPANCY', 'OVERPAID', 'RESOLVED')),
    reconcile_note TEXT DEFAULT '',
    quick_turnaround_count INT NOT NULL DEFAULT 0,
    double_shift_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_user_period UNIQUE(line_user_id, period_key)
);

ALTER TABLE public.pay_periods ADD COLUMN IF NOT EXISTS quick_turnaround_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.pay_periods ADD COLUMN IF NOT EXISTS double_shift_count INT NOT NULL DEFAULT 0;

-- 4. Table: extra_logs
CREATE TABLE IF NOT EXISTS public.extra_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_id UUID NOT NULL REFERENCES public.pay_periods(id) ON DELETE CASCADE,
    line_user_id VARCHAR NOT NULL REFERENCES public.user_settings(line_user_id) ON DELETE CASCADE,
    work_date DATE NOT NULL,
    log_type VARCHAR NOT NULL CHECK (log_type IN ('OT_HOURLY', 'COVER_PEER', 'EXTERNAL_CLINIC', 'SELL_SHIFT')),
    title_note VARCHAR NOT NULL,
    amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    payout_channel VARCHAR NOT NULL DEFAULT 'DIRECT' CHECK (payout_channel IN ('HOSPITAL', 'DIRECT')),
    is_paid BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 5. Table: saving_plans (Payday auto-split rule & fixed monthly expenses)
CREATE TABLE IF NOT EXISTS public.saving_plans (
    line_user_id VARCHAR PRIMARY KEY REFERENCES public.user_settings(line_user_id) ON DELETE CASCADE,
    strategy VARCHAR NOT NULL DEFAULT 'ot_boost' CHECK (strategy IN ('ot_boost', 'percent_total', 'fixed_amount')),
    income_percent NUMERIC(5, 2) NOT NULL DEFAULT 10.00 CHECK (income_percent BETWEEN 0 AND 100),
    ot_percent NUMERIC(5, 2) NOT NULL DEFAULT 50.00 CHECK (ot_percent BETWEEN 0 AND 100),
    fixed_monthly_saving NUMERIC(10, 2) NOT NULL DEFAULT 5000.00 CHECK (fixed_monthly_saving >= 0),
    include_base_salary BOOLEAN NOT NULL DEFAULT true,
    fixed_expenses JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 6. Table: nurse_goals (Multi-goal saving buckets)
CREATE TABLE IF NOT EXISTS public.nurse_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    line_user_id VARCHAR NOT NULL REFERENCES public.user_settings(line_user_id) ON DELETE CASCADE,
    title VARCHAR NOT NULL,
    target_amount NUMERIC(12, 2) NOT NULL CHECK (target_amount >= 0),
    current_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (current_amount >= 0),
    category VARCHAR NOT NULL DEFAULT 'savings' CHECK (category IN ('emergency', 'travel', 'debt', 'family', 'savings', 'gadget', 'other')),
    emoji VARCHAR NOT NULL DEFAULT '🎯',
    target_date DATE,
    allocation_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00 CHECK (allocation_percent BETWEEN 0 AND 100),
    priority INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT false,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 7. Table: saving_transactions (Audit ledger of deposits & withdrawals)
CREATE TABLE IF NOT EXISTS public.saving_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    line_user_id VARCHAR NOT NULL REFERENCES public.user_settings(line_user_id) ON DELETE CASCADE,
    goal_id UUID NOT NULL REFERENCES public.nurse_goals(id) ON DELETE CASCADE,
    period_key VARCHAR NOT NULL,
    tx_type VARCHAR NOT NULL DEFAULT 'DEPOSIT' CHECK (tx_type IN ('DEPOSIT', 'WITHDRAW')),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    note TEXT DEFAULT '',
    tx_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 8. Table: daily_schedules (Off-day calendar per period)
CREATE TABLE IF NOT EXISTS public.daily_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    line_user_id VARCHAR NOT NULL REFERENCES public.user_settings(line_user_id) ON DELETE CASCADE,
    period_key VARCHAR NOT NULL,
    days_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_user_schedule_period UNIQUE(line_user_id, period_key)
);

-- Indexes for fast multi-year queries
CREATE INDEX IF NOT EXISTS idx_pay_periods_user_key ON public.pay_periods(line_user_id, period_key DESC);
CREATE INDEX IF NOT EXISTS idx_extra_logs_period ON public.extra_logs(period_id);
CREATE INDEX IF NOT EXISTS idx_extra_logs_user_date ON public.extra_logs(line_user_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_extra_presets_user ON public.extra_presets(line_user_id);
CREATE INDEX IF NOT EXISTS idx_nurse_goals_user ON public.nurse_goals(line_user_id, priority ASC);
CREATE INDEX IF NOT EXISTS idx_saving_tx_user_period ON public.saving_transactions(line_user_id, period_key DESC);
CREATE INDEX IF NOT EXISTS idx_saving_tx_goal ON public.saving_transactions(goal_id);
CREATE INDEX IF NOT EXISTS idx_daily_schedules_user_key ON public.daily_schedules(line_user_id, period_key);

-- ==============================================================================
-- Strict Row Level Security (RLS)
-- Enable RLS on ALL tables with NO public/anon policies.
-- Only the Next.js server using SUPABASE_SERVICE_ROLE_KEY (which bypasses RLS
-- after verifying the LINE session cookie) can read or mutate user records.
-- ==============================================================================
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extra_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extra_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saving_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nurse_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saving_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_schedules ENABLE ROW LEVEL SECURITY;

-- Drop legacy permissive v1.0 policies if upgrading
DROP POLICY IF EXISTS "Users can manage their own settings" ON public.user_settings;
DROP POLICY IF EXISTS "Users can manage their own presets" ON public.extra_presets;
DROP POLICY IF EXISTS "Users can manage their own pay periods" ON public.pay_periods;
DROP POLICY IF EXISTS "Users can manage their own extra logs" ON public.extra_logs;
