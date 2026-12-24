-- Optional SQL schema extension if you prefer mirroring BYOK metadata in PostgreSQL.
-- Active encrypted BYOK storage uses private encrypted server vault storage without requiring manual DB changes.
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS ai_provider TEXT,
  ADD COLUMN IF NOT EXISTS ai_model TEXT,
  ADD COLUMN IF NOT EXISTS ai_config_enabled BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_verified_at TIMESTAMPTZ;
