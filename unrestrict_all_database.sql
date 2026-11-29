-- ==============================================================================
-- TABACO CITY TRD PORTAL - UNRESTRICT ALL DATABASE ACCESS & PERMISSIONS
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/ccbbbskddldpfhelqgqw/sql
--
-- This script completely removes all security blocks (RLS) and grants
-- 100% full read, write, insert, update, and delete access across all
-- tables, sequences, routines, and storage buckets.
-- ==============================================================================

-- 1. DISABLE ROW LEVEL SECURITY (RLS) ON ALL OPERATIONAL TABLES
ALTER TABLE IF EXISTS public.admin_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.account_enforcer_mobile DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.account_passenger_mobile DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.franchise_records_tricycle_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.franchise_records_pedicab_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.driver_photos DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.system_qr_codes_tricycle_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.system_qr_codes_pedicab_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.franchise_renewals_tricycle_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.franchise_renewals_pedicab_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.violations_tricycle_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.violations_pedicab_admin DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.violations DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.enforcer_violations DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.passenger_complaints DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.complaint_messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.mobile_notifications DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.pending_reviews DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.deletion_logs DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.name_change_history DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.admin_activity_logs DISABLE ROW LEVEL SECURITY;

-- 2. GRANT 100% UNRESTRICTED PERMISSIONS TO ALL ROLES
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role, postgres;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role, postgres;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role, postgres;

-- Ensure future tables also inherit full permissions
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role, postgres;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role, postgres;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO anon, authenticated, service_role, postgres;

-- 3. UNRESTRICT ALL STORAGE BUCKETS (PUBLIC ACCESS)
UPDATE storage.buckets SET public = true WHERE id IN ('complaint_evidence', 'violations', 'driver_photos');

-- 4. UNRESTRICT STORAGE OBJECTS (ALLOW ANYONE TO UPLOAD/VIEW EVIDENCE & PHOTOS)
DROP POLICY IF EXISTS "Public Storage Select" ON storage.objects;
DROP POLICY IF EXISTS "Public Storage Insert" ON storage.objects;
DROP POLICY IF EXISTS "Public Storage Update" ON storage.objects;
DROP POLICY IF EXISTS "Public Storage Delete" ON storage.objects;

CREATE POLICY "Public Storage Select" ON storage.objects FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public Storage Insert" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Public Storage Update" ON storage.objects FOR UPDATE TO anon, authenticated USING (true);
CREATE POLICY "Public Storage Delete" ON storage.objects FOR DELETE TO anon, authenticated USING (true);
