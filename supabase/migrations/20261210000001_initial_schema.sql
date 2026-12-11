-- Purdue Triathlon Member Portal — Initial Schema

-- Enums
CREATE TYPE public.tshirt_size AS ENUM ('XS', 'S', 'M', 'L', 'XL', 'XXL');
CREATE TYPE public.dues_tier AS ENUM ('general', 'competitive', 'elite');
CREATE TYPE public.dues_status AS ENUM ('pending_approval', 'complete', 'denied');
CREATE TYPE public.reimbursement_status AS ENUM (
  'pending_treasury_approval',
  'pending_boso_approval',
  'denied',
  'complete'
);
CREATE TYPE public.volunteer_status AS ENUM ('rsvp', 'attended', 'no_show');
CREATE TYPE public.membership_source AS ENUM ('dues_approved', 'self_reported', 'admin');

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. Member Profiles (1:1 with auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  email TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  tshirt_size public.tshirt_size NOT NULL DEFAULT 'M',
  usat_number TEXT,
  is_alumni BOOLEAN NOT NULL DEFAULT FALSE,
  alumni_email TEXT,
  hide_alumni_email BOOLEAN NOT NULL DEFAULT FALSE,
  graduation_year INTEGER CHECK (graduation_year IS NULL OR (graduation_year >= 1950 AND graduation_year <= 2100)),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_profiles_deleted_at ON public.profiles (deleted_at);
CREATE INDEX idx_profiles_is_alumni ON public.profiles (is_alumni) WHERE deleted_at IS NULL;

-- 2. Academic Years (explicitly managed by President / VP)
CREATE TABLE public.academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL UNIQUE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  dues_due_date DATE NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date > start_date)
);

CREATE UNIQUE INDEX idx_academic_years_single_current
  ON public.academic_years (is_current)
  WHERE is_current = TRUE;

CREATE TRIGGER set_academic_years_updated_at
  BEFORE UPDATE ON public.academic_years
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Officer Roles (canonical 14 positions from outline.md)
CREATE TABLE public.officer_roles (
  id SMALLINT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  sort_order SMALLINT NOT NULL
);

INSERT INTO public.officer_roles (id, slug, name, sort_order) VALUES
  (1,  'president',              'President',                1),
  (2,  'vice_president',         'Vice President',           2),
  (3,  'treasurer',              'Treasurer',                3),
  (4,  'webmaster',              'Webmaster',                4),
  (5,  'volunteer_fundraising',  'Volunteer & Fundraising',  5),
  (6,  'travel_coordinator',     'Travel Coordinator',       6),
  (7,  'race_director',          'Race Director',            7),
  (8,  'assistant_race_director','Assistant Race Director',  8),
  (9,  'social_media',           'Social Media',             9),
  (10, 'social_chair',           'Social Chair',             10),
  (11, 'womens_captain',         'Women''s Captain',         11),
  (12, 'run_captain',            'Run Captain',              12),
  (13, 'bike_captain',           'Bike Captain',             13),
  (14, 'swim_captain',           'Swim Captain',             14)
ON CONFLICT (id) DO NOTHING;

-- 4. Officer Assignments (many-to-many per academic year)
CREATE TABLE public.officer_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  role_id SMALLINT NOT NULL REFERENCES public.officer_roles(id) ON DELETE RESTRICT,
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role_id, academic_year_id)
);

CREATE INDEX idx_officer_assignments_user_year
  ON public.officer_assignments (user_id, academic_year_id);
CREATE INDEX idx_officer_assignments_year
  ON public.officer_assignments (academic_year_id);

-- 5. Membership History (verified from approved dues + self-reported past years)
CREATE TABLE public.membership_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  academic_year_label TEXT NOT NULL,
  academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
  source public.membership_source NOT NULL DEFAULT 'self_reported',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, academic_year_label)
);

CREATE INDEX idx_membership_history_user ON public.membership_history (user_id);

-- 6. Dues Submissions (one active record per member per academic year)
CREATE TABLE public.dues_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  tier public.dues_tier NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents IN (1500, 3000, 15000)),
  proof_file_path TEXT NOT NULL,
  status public.dues_status NOT NULL DEFAULT 'pending_approval',
  treasurer_notes TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, academic_year_id)
);

CREATE TRIGGER set_dues_submissions_updated_at
  BEFORE UPDATE ON public.dues_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_dues_year_status ON public.dues_submissions (academic_year_id, status);

-- 7. Reimbursement Requests
CREATE TABLE public.reimbursement_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  description TEXT NOT NULL,
  cc_statement_path TEXT NOT NULL,
  receipt_path TEXT NOT NULL,
  status public.reimbursement_status NOT NULL DEFAULT 'pending_treasury_approval',
  treasurer_notes TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_reimbursement_requests_updated_at
  BEFORE UPDATE ON public.reimbursement_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_reimbursements_user ON public.reimbursement_requests (user_id);
CREATE INDEX idx_reimbursements_year_status ON public.reimbursement_requests (academic_year_id, status);

-- 8. Volunteer Opportunities
CREATE TABLE public.volunteer_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  event_date DATE NOT NULL,
  description TEXT,
  location TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_volunteer_opportunities_updated_at
  BEFORE UPDATE ON public.volunteer_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_volunteer_opps_year_date ON public.volunteer_opportunities (academic_year_id, event_date);

-- 9. Volunteer Records (RSVPs + confirmed attendance / walk-ins)
CREATE TABLE public.volunteer_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES public.volunteer_opportunities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status public.volunteer_status NOT NULL DEFAULT 'rsvp',
  rsvped_at TIMESTAMPTZ,
  confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (opportunity_id, user_id)
);

CREATE TRIGGER set_volunteer_records_updated_at
  BEFORE UPDATE ON public.volunteer_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_volunteer_records_user ON public.volunteer_records (user_id, status);
CREATE INDEX idx_volunteer_records_opp ON public.volunteer_records (opportunity_id, status);

-- Auto-create profile row on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first TEXT;
  v_last TEXT;
  v_size public.tshirt_size;
  v_usat TEXT;
BEGIN
  v_first := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'first_name'), ''), 'Member');
  v_last := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'last_name'), ''), '');
  v_usat := NULLIF(TRIM(NEW.raw_user_meta_data->>'usat_number'), '');

  BEGIN
    v_size := (UPPER(TRIM(NEW.raw_user_meta_data->>'tshirt_size')))::public.tshirt_size;
  EXCEPTION WHEN OTHERS THEN
    v_size := 'M';
  END;

  INSERT INTO public.profiles (id, email, first_name, last_name, tshirt_size, usat_number)
  VALUES (NEW.id, NEW.email, v_first, v_last, v_size, v_usat)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Enable Row-Level Security (deny-by-default for direct client queries; Flask uses service_role)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.officer_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.officer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dues_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reimbursement_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_records ENABLE ROW LEVEL SECURITY;

-- Private Storage Buckets (10 MB max; PNG, JPG, WebP, PDF)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'dues-proofs',
    'dues-proofs',
    FALSE,
    10485760,
    ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
  ),
  (
    'reimbursements',
    'reimbursements',
    FALSE,
    10485760,
    ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
  )
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
