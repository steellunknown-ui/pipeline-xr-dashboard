-- ============================================================================
-- Pipeline XR — Comprehensive Security & Row Level Security (RLS) Hardening
-- Verified against live Supabase schema. Safe & idempotent to re-run.
-- ============================================================================

-- 1. Lock down reset_otps (server-only via service_role; zero client access)
DO $$ BEGIN
  IF to_regclass('public.reset_otps') IS NOT NULL THEN
    ALTER TABLE public.reset_otps ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "No direct access to reset_otps" ON public.reset_otps;
    CREATE POLICY "No direct access to reset_otps"
      ON public.reset_otps FOR ALL
      TO anon, authenticated
      USING (false)
      WITH CHECK (false);
  END IF;
END $$;

-- 2. Repair & lock down password_view_otps (supports both user_id/otp and email/otp_code flows)
DO $$ BEGIN
  IF to_regclass('public.password_view_otps') IS NOT NULL THEN
    ALTER TABLE public.password_view_otps ADD COLUMN IF NOT EXISTS email TEXT;
    ALTER TABLE public.password_view_otps ADD COLUMN IF NOT EXISTS otp_code TEXT;
    ALTER TABLE public.password_view_otps ADD COLUMN IF NOT EXISTS used BOOLEAN DEFAULT FALSE;
    ALTER TABLE public.password_view_otps ALTER COLUMN user_id DROP NOT NULL;
    ALTER TABLE public.password_view_otps ALTER COLUMN variable_id DROP NOT NULL;
    ALTER TABLE public.password_view_otps ALTER COLUMN otp DROP NOT NULL;

    ALTER TABLE public.password_view_otps ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Users can view their own OTPs" ON public.password_view_otps;
    DROP POLICY IF EXISTS "Users can insert their own OTPs" ON public.password_view_otps;
    DROP POLICY IF EXISTS "Users can delete their own OTPs" ON public.password_view_otps;
    DROP POLICY IF EXISTS "Users can view own password_view_otps" ON public.password_view_otps;

    CREATE POLICY "Users can view own password_view_otps"
      ON public.password_view_otps FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id OR email = (auth.jwt() ->> 'email'));

    CREATE POLICY "Users can insert own password_view_otps"
      ON public.password_view_otps FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() = user_id OR email = (auth.jwt() ->> 'email'));

    CREATE POLICY "Users can delete own password_view_otps"
      ON public.password_view_otps FOR DELETE
      TO authenticated
      USING (auth.uid() = user_id OR email = (auth.jwt() ->> 'email'));
  END IF;
END $$;

-- 3. projects
DO $$ BEGIN
  IF to_regclass('public.projects') IS NOT NULL THEN
    ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "projects_owner_select" ON public.projects;
    DROP POLICY IF EXISTS "projects_owner_insert" ON public.projects;
    DROP POLICY IF EXISTS "projects_owner_update" ON public.projects;
    DROP POLICY IF EXISTS "projects_owner_delete" ON public.projects;
    CREATE POLICY "projects_owner_select" ON public.projects FOR SELECT TO authenticated USING (auth.uid() = user_id);
    CREATE POLICY "projects_owner_insert" ON public.projects FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "projects_owner_update" ON public.projects FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "projects_owner_delete" ON public.projects FOR DELETE TO authenticated USING (auth.uid() = user_id);
  END IF;
END $$;

-- 4. deployments
DO $$ BEGIN
  IF to_regclass('public.deployments') IS NOT NULL THEN
    ALTER TABLE public.deployments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "deployments_owner_select" ON public.deployments;
    DROP POLICY IF EXISTS "deployments_owner_insert" ON public.deployments;
    DROP POLICY IF EXISTS "deployments_owner_update" ON public.deployments;
    DROP POLICY IF EXISTS "deployments_owner_delete" ON public.deployments;
    CREATE POLICY "deployments_owner_select" ON public.deployments FOR SELECT TO authenticated USING (auth.uid() = user_id);
    CREATE POLICY "deployments_owner_insert" ON public.deployments FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "deployments_owner_update" ON public.deployments FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "deployments_owner_delete" ON public.deployments FOR DELETE TO authenticated USING (auth.uid() = user_id);
  END IF;
END $$;

-- 5. deployment_logs
DO $$ BEGIN
  IF to_regclass('public.deployment_logs') IS NOT NULL THEN
    ALTER TABLE public.deployment_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "deployment_logs_owner_select" ON public.deployment_logs;
    DROP POLICY IF EXISTS "deployment_logs_owner_insert" ON public.deployment_logs;
    CREATE POLICY "deployment_logs_owner_select" ON public.deployment_logs FOR SELECT TO authenticated
      USING (
        auth.uid() = user_id OR EXISTS (
          SELECT 1 FROM public.deployments d WHERE d.id = deployment_logs.deployment_id AND d.user_id = auth.uid()
        )
      );
    CREATE POLICY "deployment_logs_owner_insert" ON public.deployment_logs FOR INSERT TO authenticated
      WITH CHECK (
        auth.uid() = user_id OR EXISTS (
          SELECT 1 FROM public.deployments d WHERE d.id = deployment_logs.deployment_id AND d.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- 6. environment_variables
DO $$ BEGIN
  IF to_regclass('public.environment_variables') IS NOT NULL THEN
    ALTER TABLE public.environment_variables ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "env_vars_owner_select" ON public.environment_variables;
    DROP POLICY IF EXISTS "env_vars_owner_insert" ON public.environment_variables;
    DROP POLICY IF EXISTS "env_vars_owner_update" ON public.environment_variables;
    DROP POLICY IF EXISTS "env_vars_owner_delete" ON public.environment_variables;
    CREATE POLICY "env_vars_owner_select" ON public.environment_variables FOR SELECT TO authenticated USING (auth.uid() = user_id);
    CREATE POLICY "env_vars_owner_insert" ON public.environment_variables FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "env_vars_owner_update" ON public.environment_variables FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "env_vars_owner_delete" ON public.environment_variables FOR DELETE TO authenticated USING (auth.uid() = user_id);
  END IF;
END $$;

-- 7. activity_logs
DO $$ BEGIN
  IF to_regclass('public.activity_logs') IS NOT NULL THEN
    ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "activity_logs_owner_select" ON public.activity_logs;
    DROP POLICY IF EXISTS "activity_logs_owner_insert" ON public.activity_logs;
    CREATE POLICY "activity_logs_owner_select" ON public.activity_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
    CREATE POLICY "activity_logs_owner_insert" ON public.activity_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- 8. user_profiles
DO $$ BEGIN
  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "user_profiles_owner_select" ON public.user_profiles;
    DROP POLICY IF EXISTS "user_profiles_owner_insert" ON public.user_profiles;
    DROP POLICY IF EXISTS "user_profiles_owner_update" ON public.user_profiles;
    CREATE POLICY "user_profiles_owner_select" ON public.user_profiles FOR SELECT TO authenticated USING (auth.uid() = id);
    CREATE POLICY "user_profiles_owner_insert" ON public.user_profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
    CREATE POLICY "user_profiles_owner_update" ON public.user_profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
  END IF;
END $$;

-- 9. deployment_audit_logs (scoped by project ownership)
DO $$ BEGIN
  IF to_regclass('public.deployment_audit_logs') IS NOT NULL THEN
    ALTER TABLE public.deployment_audit_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "audit_logs_owner_select" ON public.deployment_audit_logs;
    CREATE POLICY "audit_logs_owner_select" ON public.deployment_audit_logs FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.projects p WHERE p.id = deployment_audit_logs.project_id AND p.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- 10. Optional tables (deployment_fix_history & ai_agent_sessions)
DO $$ BEGIN
  IF to_regclass('public.deployment_fix_history') IS NOT NULL THEN
    ALTER TABLE public.deployment_fix_history ENABLE ROW LEVEL SECURITY;
  END IF;
  IF to_regclass('public.ai_agent_sessions') IS NOT NULL THEN
    ALTER TABLE public.ai_agent_sessions ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

-- 11. Remove overly permissive public storage read policy on uploads bucket
DROP POLICY IF EXISTS "Allow public read" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload to own folder" ON storage.objects;
DROP POLICY IF EXISTS "Users can read own uploaded artifacts" ON storage.objects;

CREATE POLICY "Users can upload to own folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('pipeline-xr-uploads', 'deployments')
    AND (storage.foldername(name))[1] = 'uploads'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY "Users can read own uploaded artifacts"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('pipeline-xr-uploads', 'deployments')
    AND (storage.foldername(name))[1] = 'uploads'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );
