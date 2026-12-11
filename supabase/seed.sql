-- Seed initial academic years for local development
INSERT INTO public.academic_years (label, start_date, end_date, dues_due_date, is_current)
VALUES
  ('2025-2026', '2025-08-18', '2026-05-15', '2025-10-01', FALSE),
  ('2026-2027', '2026-08-17', '2027-05-14', '2026-10-01', TRUE)
ON CONFLICT (label) DO NOTHING;
