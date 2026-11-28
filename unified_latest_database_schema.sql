-- ==============================================================================
-- TABACO CITY TRD PORTAL - COMPLETE OFFICIAL MASTER DATABASE SCHEMA (2026)
-- Transportation Regulation Division (TRD) - City Government of Tabaco, Albay
-- Fully Integrated & Synchronized for:
--   1. Admin Management Portal (fms-admin / franchise_management_system_admin)
--   2. Mobile Web Verifier (mobile-verifier / franchise_management_system_1)
--
-- Supabase Project URL: https://ynyjkwcjjfswcfzwgumv.supabase.co
--
-- How to apply:
-- 1. Open your Supabase Dashboard: https://supabase.com/dashboard/project/ynyjkwcjjfswcfzwgumv/sql
-- 2. Paste this entire script into a New Query and click "Run".
-- ==============================================================================

-- Enable UUID & Crypto Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 1. AUTHENTICATION & ACCESS CONTROL
-- ==============================================================================

-- 1.1 Administrator Accounts (Admin Portal Sign-In & Multi-admin System)
CREATE TABLE IF NOT EXISTS public.admin_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    role VARCHAR(50) DEFAULT 'Staff',
    department VARCHAR(100) DEFAULT 'Transportation Regulation Division',
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Seed initial TRD Administrators (Super Admin & Staff)
INSERT INTO public.admin_accounts (admin_id, name, email, role, department, password)
VALUES 
    ('ADM-2026-001', 'Loren Bacelonia', 'lorenbacelonia@gmail.com', 'Super Admin', 'Transportation Regulation Division', '2005'),
    ('ADM-2026-002', 'Maria Santos', 'licensing@tabaco.gov.ph', 'Staff', 'Franchise & Permits Section', 'admin'),
    ('admin', 'TRD Chief Administrator', 'admin@franchise.gov.ph', 'Super Admin', 'Transportation Regulation Division', 'admin')
ON CONFLICT (admin_id) DO UPDATE 
SET password = EXCLUDED.password,
    name = EXCLUDED.name,
    email = EXCLUDED.email,
    role = EXCLUDED.role;

-- 1.2 Mobile Web Traffic Enforcers Account Table (Exclusively Issued by Admin)
CREATE TABLE IF NOT EXISTS public.account_enforcer_mobile (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) NOT NULL UNIQUE, -- Badge Number (e.g., ENF-2026-001)
    fullname TEXT NOT NULL,                -- Contains: Name [Email] (Patrol Area) {Contact}
    password VARCHAR(255) NOT NULL,        -- Mobile Web login password
    email VARCHAR(150),
    email_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE IF EXISTS public.account_enforcer_mobile 
    ADD COLUMN IF NOT EXISTS email VARCHAR(150),
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE;

-- Seed and upsert official Traffic Enforcer Accounts
INSERT INTO public.account_enforcer_mobile (username, fullname, email, email_verified, password)
VALUES
    ('ENF-2026-001', 'Officer Jaime Ramos [jaime.ramos@gmail.com] (Poblacion District) {0917-111-2233}', 'jaime.ramos@gmail.com', true, 'enforcer123'),
    ('ENF-2026-002', 'Officer Ronald Santos [ronald.santos@gmail.com] (San Carlos & Terminal) {0918-222-3344}', 'ronald.santos@gmail.com', true, 'enforcer123'),
    ('ENF-2026-003', 'Officer Mark Anthony Lopez [mark.lopez@gmail.com] (Public Market & Port Area) {0920-333-4455}', 'mark.lopez@gmail.com', true, 'enforcer123'),
    ('ENF-2026-101', 'Officer Roberto Gomez [roberto.gomez@tabaco.gov.ph] (Poblacion / Centro District) {09171234567}', 'roberto.gomez@tabaco.gov.ph', true, 'enforcer123'),
    ('ENF-2026-102', 'Officer Manuel Reyes [manuel.reyes@tabaco.gov.ph] (Tabaco Port & Ferry Terminal) {09289876543}', 'manuel.reyes@tabaco.gov.ph', true, 'enforcer123'),
    ('enforcer', 'Officer Juan Dela Cruz [enforcer@trd.tabacocity.gov.ph] (HQ Special Operations)', 'enforcer@trd.tabacocity.gov.ph', true, 'enforcer123'),
    ('andrie', 'Andrie Barasona [andrie@trd.tabacocity.gov.ph] (Mobile Patrol Division)', 'andrie@trd.tabacocity.gov.ph', true, 'andrie123')
ON CONFLICT (username) DO UPDATE 
SET fullname = EXCLUDED.fullname,
    email = EXCLUDED.email,
    email_verified = EXCLUDED.email_verified,
    password = EXCLUDED.password;

-- 1.3 Mobile Web Passenger Accounts Table (Citizen Portal)
CREATE TABLE IF NOT EXISTS public.account_passenger_mobile (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) NOT NULL UNIQUE,
    fullname VARCHAR(150),
    contact_number VARCHAR(30),
    email VARCHAR(150),
    email_verified BOOLEAN DEFAULT FALSE,
    password VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE IF EXISTS public.account_passenger_mobile 
    ADD COLUMN IF NOT EXISTS email VARCHAR(150),
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE;

-- Fast index lookups for mobile authentication
CREATE INDEX IF NOT EXISTS idx_account_enforcer_email ON public.account_enforcer_mobile (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_account_passenger_email ON public.account_passenger_mobile (LOWER(email));

-- ==============================================================================
-- 2. MASTER FRANCHISE RECORDS (TRICYCLE & PEDICAB)
-- ==============================================================================

-- 2.1 Tricycle Master Records Table
CREATE TABLE IF NOT EXISTS public.franchise_records_tricycle_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_no VARCHAR(50) NOT NULL DEFAULT 'APP-2026-001',
    city_plate_number VARCHAR(50) NOT NULL UNIQUE,
    mtop_number VARCHAR(50) NOT NULL,
    vehicle_category VARCHAR(20) DEFAULT 'Tricycle',
    plate_number VARCHAR(30),
    
    -- Owner / Operator Details
    owner_last_name VARCHAR(100),
    owner_first_name VARCHAR(100),
    owner_middle_name VARCHAR(100),
    owner_name VARCHAR(150),
    owner_contact VARCHAR(30),
    owner_address TEXT,
    age VARCHAR(10),
    beneficiary_name VARCHAR(150),
    beneficiary_address TEXT,
    color VARCHAR(50),
    make_model VARCHAR(100),
    engine_number VARCHAR(100),
    chassis_number VARCHAR(100),
    receipt_number VARCHAR(50),
    or_number VARCHAR(50),
    payment_date DATE,
    amount_paid DECIMAL(10,2),
    email VARCHAR(150),
    
    operator_last_name VARCHAR(100),
    operator_first_name VARCHAR(100),
    operator_middle_name VARCHAR(100),
    operator_name VARCHAR(150) NOT NULL,
    operator_contact VARCHAR(30),
    operator_address TEXT NOT NULL,
    residential_address TEXT NOT NULL,

    -- Driver Details & Dedicated Photo
    driver_last_name VARCHAR(100),
    driver_first_name VARCHAR(100),
    driver_middle_name VARCHAR(100),
    driver_name VARCHAR(150) NOT NULL,
    driver_contact VARCHAR(30),
    driver_address TEXT,
    driver_license_no VARCHAR(50),
    license_expiry DATE,
    driver_photo TEXT, -- Dedicated Base64 or Storage URL for instant photo sync

    -- Franchise, Route & Status
    registration_date DATE DEFAULT CURRENT_DATE,
    expiration_date DATE NOT NULL,
    route_parada VARCHAR(100) DEFAULT 'Sua-Igot 24 Tabaco',
    tourist_guide VARCHAR(10) DEFAULT 'Yes',
    availability VARCHAR(50) DEFAULT 'Available / On-Duty',
    status VARCHAR(30) DEFAULT 'Active' CHECK (status IN ('Active', 'Pending Renewal', 'Deactivated', 'Under Review')),
    
    -- Fare Adjustment Matrix & Standard Fare
    fare_matrix JSONB DEFAULT '[]'::jsonb,
    standard_fare VARCHAR(50) DEFAULT '₱20.00 Minimum',

    -- System Tracking & Badges
    violations_count INT DEFAULT 0,
    documents_verified BOOLEAN DEFAULT TRUE,
    has_permanent_qr BOOLEAN DEFAULT FALSE,
    qr_generated_date DATE NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Ensure all columns exist on existing table
ALTER TABLE public.franchise_records_tricycle_admin 
    ADD COLUMN IF NOT EXISTS driver_photo TEXT,
    ADD COLUMN IF NOT EXISTS owner_last_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS owner_first_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS owner_middle_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS owner_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS owner_contact VARCHAR(30),
    ADD COLUMN IF NOT EXISTS owner_address TEXT,
    ADD COLUMN IF NOT EXISTS age VARCHAR(10),
    ADD COLUMN IF NOT EXISTS beneficiary_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS beneficiary_address TEXT,
    ADD COLUMN IF NOT EXISTS color VARCHAR(50),
    ADD COLUMN IF NOT EXISTS make_model VARCHAR(100),
    ADD COLUMN IF NOT EXISTS engine_number VARCHAR(100),
    ADD COLUMN IF NOT EXISTS chassis_number VARCHAR(100),
    ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS or_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS payment_date DATE,
    ADD COLUMN IF NOT EXISTS amount_paid DECIMAL(10,2),
    ADD COLUMN IF NOT EXISTS email VARCHAR(150),
    ADD COLUMN IF NOT EXISTS driver_contact VARCHAR(30);

-- 2.2 Pedicab Master Records Table
CREATE TABLE IF NOT EXISTS public.franchise_records_pedicab_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_no VARCHAR(50) NOT NULL DEFAULT 'APP-2026-P01',
    city_plate_number VARCHAR(50) NOT NULL UNIQUE,
    mtop_number VARCHAR(50) NOT NULL,
    vehicle_category VARCHAR(20) DEFAULT 'Pedicab',
    plate_number VARCHAR(30),
    
    -- Owner / Operator Details
    owner_last_name VARCHAR(100),
    owner_first_name VARCHAR(100),
    owner_middle_name VARCHAR(100),
    owner_name VARCHAR(150),
    owner_contact VARCHAR(30),
    owner_address TEXT,
    age VARCHAR(10),
    beneficiary_name VARCHAR(150),
    beneficiary_address TEXT,
    color VARCHAR(50),
    make_model VARCHAR(100),
    engine_number VARCHAR(100),
    chassis_number VARCHAR(100),
    receipt_number VARCHAR(50),
    or_number VARCHAR(50),
    payment_date DATE,
    amount_paid DECIMAL(10,2),
    email VARCHAR(150),
    
    operator_last_name VARCHAR(100),
    operator_first_name VARCHAR(100),
    operator_middle_name VARCHAR(100),
    operator_name VARCHAR(150) NOT NULL,
    operator_contact VARCHAR(30),
    operator_address TEXT NOT NULL,
    residential_address TEXT NOT NULL,

    -- Driver Details & Dedicated Photo
    driver_last_name VARCHAR(100),
    driver_first_name VARCHAR(100),
    driver_middle_name VARCHAR(100),
    driver_name VARCHAR(150) NOT NULL,
    driver_contact VARCHAR(30),
    driver_address TEXT,
    driver_license_no VARCHAR(50),
    license_expiry DATE,
    driver_photo TEXT, -- Dedicated Base64 or Storage URL for instant photo sync

    -- Franchise, Route & Status
    registration_date DATE DEFAULT CURRENT_DATE,
    expiration_date DATE NOT NULL,
    route_parada VARCHAR(100) DEFAULT 'Centro - Public Market',
    tourist_guide VARCHAR(10) DEFAULT 'Yes',
    availability VARCHAR(50) DEFAULT 'Available / On-Duty',
    status VARCHAR(30) DEFAULT 'Active' CHECK (status IN ('Active', 'Pending Renewal', 'Deactivated', 'Under Review')),
    
    -- Fare Adjustment Matrix & Standard Fare
    fare_matrix JSONB DEFAULT '[]'::jsonb,
    standard_fare VARCHAR(50) DEFAULT '₱15.00 Minimum',

    -- System Tracking & Badges
    violations_count INT DEFAULT 0,
    documents_verified BOOLEAN DEFAULT TRUE,
    has_permanent_qr BOOLEAN DEFAULT FALSE,
    qr_generated_date DATE NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Ensure all columns exist on existing pedicab table
ALTER TABLE public.franchise_records_pedicab_admin 
    ADD COLUMN IF NOT EXISTS driver_photo TEXT,
    ADD COLUMN IF NOT EXISTS owner_last_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS owner_first_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS owner_middle_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS owner_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS owner_contact VARCHAR(30),
    ADD COLUMN IF NOT EXISTS owner_address TEXT,
    ADD COLUMN IF NOT EXISTS age VARCHAR(10),
    ADD COLUMN IF NOT EXISTS beneficiary_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS beneficiary_address TEXT,
    ADD COLUMN IF NOT EXISTS color VARCHAR(50),
    ADD COLUMN IF NOT EXISTS make_model VARCHAR(100),
    ADD COLUMN IF NOT EXISTS engine_number VARCHAR(100),
    ADD COLUMN IF NOT EXISTS chassis_number VARCHAR(100),
    ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS or_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS payment_date DATE,
    ADD COLUMN IF NOT EXISTS amount_paid DECIMAL(10,2),
    ADD COLUMN IF NOT EXISTS email VARCHAR(150),
    ADD COLUMN IF NOT EXISTS driver_contact VARCHAR(30);

-- Indexes for ultra-fast lookup by mobile scanner
CREATE INDEX IF NOT EXISTS idx_records_tricycle_plate ON public.franchise_records_tricycle_admin (city_plate_number);
CREATE INDEX IF NOT EXISTS idx_records_tricycle_mtop ON public.franchise_records_tricycle_admin (mtop_number);
CREATE INDEX IF NOT EXISTS idx_records_pedicab_plate ON public.franchise_records_pedicab_admin (city_plate_number);
CREATE INDEX IF NOT EXISTS idx_records_pedicab_mtop ON public.franchise_records_pedicab_admin (mtop_number);

-- ==============================================================================
-- 3. DEDICATED DRIVER PHOTOS TABLE (HIGH-SPEED SCANNER LOOKUP)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.driver_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_plate_number TEXT NOT NULL,
    mtop_number TEXT,
    driver_name TEXT,
    vehicle_category TEXT DEFAULT 'Tricycle',
    driver_photo TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_driver_photos_plate ON public.driver_photos(city_plate_number);
CREATE INDEX IF NOT EXISTS idx_driver_photos_mtop ON public.driver_photos(mtop_number);

-- ==============================================================================
-- 4. PERMANENT SYSTEM QR CODES (MOBILE SCAN VERIFICATION)
-- ==============================================================================

-- 4.1 Tricycle System QR Codes
CREATE TABLE IF NOT EXISTS public.system_qr_codes_tricycle_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    franchise_id VARCHAR(100),
    city_plate_number VARCHAR(50) NOT NULL UNIQUE,
    mtop_number VARCHAR(50) NOT NULL,
    driver_name VARCHAR(150) NOT NULL,
    driver_license_no VARCHAR(50),
    driver_photo TEXT,
    qr_payload TEXT NOT NULL,
    qr_code_image_url TEXT,
    is_locked BOOLEAN DEFAULT TRUE,
    generated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE IF EXISTS public.system_qr_codes_tricycle_admin
    ADD COLUMN IF NOT EXISTS driver_photo TEXT;

-- 4.2 Pedicab System QR Codes
CREATE TABLE IF NOT EXISTS public.system_qr_codes_pedicab_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    franchise_id VARCHAR(100),
    city_plate_number VARCHAR(50) NOT NULL UNIQUE,
    mtop_number VARCHAR(50) NOT NULL,
    driver_name VARCHAR(150) NOT NULL,
    driver_license_no VARCHAR(50),
    driver_photo TEXT,
    qr_payload TEXT NOT NULL,
    qr_code_image_url TEXT,
    is_locked BOOLEAN DEFAULT TRUE,
    generated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE IF EXISTS public.system_qr_codes_pedicab_admin
    ADD COLUMN IF NOT EXISTS driver_photo TEXT;

-- ==============================================================================
-- 5. FRANCHISE RENEWALS HISTORY & OR PAYMENTS
-- ==============================================================================

-- 5.1 Tricycle Renewals
CREATE TABLE IF NOT EXISTS public.franchise_renewals_tricycle_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mtop_number VARCHAR(50) NOT NULL,
    city_plate_number VARCHAR(50) NOT NULL,
    operator_name VARCHAR(150) NOT NULL,
    driver_name VARCHAR(150) NOT NULL,
    previous_expiry DATE,
    new_expiry DATE NOT NULL,
    amount_paid DECIMAL(10,2) DEFAULT 450.00,
    or_number VARCHAR(50),
    renewal_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 5.2 Pedicab Renewals
CREATE TABLE IF NOT EXISTS public.franchise_renewals_pedicab_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mtop_number VARCHAR(50) NOT NULL,
    city_plate_number VARCHAR(50) NOT NULL,
    operator_name VARCHAR(150) NOT NULL,
    driver_name VARCHAR(150) NOT NULL,
    previous_expiry DATE,
    new_expiry DATE NOT NULL,
    amount_paid DECIMAL(10,2) DEFAULT 250.00,
    or_number VARCHAR(50),
    renewal_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 6. TRAFFIC VIOLATIONS & CITATIONS (ENFORCER & CITIZEN REPORTS)
-- ==============================================================================

-- 6.1 Tricycle Violations Table
CREATE TABLE IF NOT EXISTS public.violations_tricycle_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_plate_number VARCHAR(50) NOT NULL,
    mtop_number VARCHAR(50) NOT NULL,
    plate_number VARCHAR(50),
    vehicle_category VARCHAR(20) DEFAULT 'Tricycle',
    operator_name VARCHAR(150),
    driver_name VARCHAR(150),
    officer_name VARCHAR(150),
    violation_type VARCHAR(150) NOT NULL,
    location VARCHAR(200) NOT NULL,
    fine_amount DECIMAL(10,2) NOT NULL DEFAULT 500.00,
    enforcer_name VARCHAR(150) NOT NULL,
    reported_by VARCHAR(150),
    remarks TEXT,
    status VARCHAR(30) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Settled', 'Under Investigation', 'Dismissed')),
    date_submitted DATE DEFAULT CURRENT_DATE,
    settled_date DATE,
    evidence_image TEXT,
    evidence_filename VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 6.2 Pedicab Violations Table
CREATE TABLE IF NOT EXISTS public.violations_pedicab_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_plate_number VARCHAR(50) NOT NULL,
    mtop_number VARCHAR(50) NOT NULL,
    plate_number VARCHAR(50),
    vehicle_category VARCHAR(20) DEFAULT 'Pedicab',
    operator_name VARCHAR(150),
    driver_name VARCHAR(150),
    officer_name VARCHAR(150),
    violation_type VARCHAR(150) NOT NULL,
    location VARCHAR(200) NOT NULL,
    fine_amount DECIMAL(10,2) NOT NULL DEFAULT 300.00,
    enforcer_name VARCHAR(150) NOT NULL,
    reported_by VARCHAR(150),
    remarks TEXT,
    status VARCHAR(30) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Settled', 'Under Investigation', 'Dismissed')),
    date_submitted DATE DEFAULT CURRENT_DATE,
    settled_date DATE,
    evidence_image TEXT,
    evidence_filename VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 6.3 General Violations Fallback View / Table (Used by Mobile Portal)
CREATE TABLE IF NOT EXISTS public.violations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_plate_number VARCHAR(50) NOT NULL,
    mtop_number VARCHAR(50) NOT NULL,
    plate_number VARCHAR(50),
    vehicle_category VARCHAR(20) DEFAULT 'Tricycle',
    operator_name VARCHAR(150),
    driver_name VARCHAR(150),
    violation_type VARCHAR(150) NOT NULL,
    location VARCHAR(200) NOT NULL,
    fine_amount DECIMAL(10,2) NOT NULL DEFAULT 500.00,
    enforcer_name VARCHAR(150) NOT NULL,
    reported_by VARCHAR(150),
    remarks TEXT,
    status VARCHAR(30) DEFAULT 'Pending',
    date_submitted DATE DEFAULT CURRENT_DATE,
    settled_date DATE,
    evidence_image TEXT,
    evidence_filename VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 6.4 Dedicated Enforcer Citations Table (Mobile Web Enforcer Citations)
CREATE TABLE IF NOT EXISTS public.enforcer_violations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    citation_no VARCHAR(100),
    enforcer_name VARCHAR(150),
    enforcer_badge VARCHAR(100),
    city_plate_number VARCHAR(50),
    mtop_number VARCHAR(50),
    vehicle_category VARCHAR(50) DEFAULT 'Tricycle',
    driver_name VARCHAR(150),
    violation_type VARCHAR(200),
    remarks TEXT,
    description TEXT,
    incident_date DATE DEFAULT CURRENT_DATE,
    status VARCHAR(50) DEFAULT 'Pending TRD Review',
    evidence_image TEXT,
    evidence_filename VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Ensure Evidence Image Columns Exist on All Violations Tables
ALTER TABLE IF EXISTS public.violations_tricycle_admin ADD COLUMN IF NOT EXISTS evidence_image TEXT;
ALTER TABLE IF EXISTS public.violations_tricycle_admin ADD COLUMN IF NOT EXISTS evidence_filename VARCHAR(255);
ALTER TABLE IF EXISTS public.violations_pedicab_admin ADD COLUMN IF NOT EXISTS evidence_image TEXT;
ALTER TABLE IF EXISTS public.violations_pedicab_admin ADD COLUMN IF NOT EXISTS evidence_filename VARCHAR(255);
ALTER TABLE IF EXISTS public.violations ADD COLUMN IF NOT EXISTS evidence_image TEXT;
ALTER TABLE IF EXISTS public.violations ADD COLUMN IF NOT EXISTS evidence_filename VARCHAR(255);
ALTER TABLE IF EXISTS public.enforcer_violations ADD COLUMN IF NOT EXISTS evidence_image TEXT;
ALTER TABLE IF EXISTS public.enforcer_violations ADD COLUMN IF NOT EXISTS evidence_filename VARCHAR(255);

-- ==============================================================================
-- 7. PASSENGER COMPLAINTS & REAL-TIME DISCUSSION
-- ==============================================================================

-- 7.1 Passenger Complaints Master Table
CREATE TABLE IF NOT EXISTS public.passenger_complaints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tracking_number VARCHAR(50) UNIQUE,
    complainant_name VARCHAR(150) NOT NULL,
    contact_number VARCHAR(30),
    email VARCHAR(150),
    city_plate_number VARCHAR(50) NOT NULL,
    mtop_number VARCHAR(50),
    vehicle_category VARCHAR(20) DEFAULT 'Tricycle',
    driver_name VARCHAR(150),
    operator_name VARCHAR(150),
    incident_date DATE NOT NULL,
    incident_time VARCHAR(20),
    incident_location TEXT,
    complaint_type VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    evidence_url TEXT,
    status VARCHAR(50) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Under Investigation', 'Resolved', 'Dismissed')),
    admin_response TEXT,
    admin_decision TEXT,
    admin_remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 7.2 Complaint Messages (Admin & Citizen Real-Time Conversation Log)
CREATE TABLE IF NOT EXISTS public.complaint_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id VARCHAR(100) NOT NULL,
    sender VARCHAR(20) NOT NULL DEFAULT 'admin', -- 'admin', 'complainant', 'citizen'
    sender_name VARCHAR(150) NOT NULL,
    sender_role VARCHAR(50) DEFAULT 'admin',
    message TEXT NOT NULL,
    attachment_url TEXT,
    is_internal BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_complaint_messages_complaint 
    ON public.complaint_messages (complaint_id, created_at ASC);

-- ==============================================================================
-- 8. MOBILE PUSH NOTIFICATIONS (CROSS-PORTAL SYNC)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.mobile_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_type VARCHAR(20) NOT NULL DEFAULT 'all', -- 'passenger', 'enforcer', or 'all'
    recipient_username VARCHAR(150),
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    record_type VARCHAR(50), -- 'violation', 'complaint', 'review', 'general'
    record_id VARCHAR(100),
    plate_number VARCHAR(50),
    status VARCHAR(50),
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_mobile_notifications_recipient 
    ON public.mobile_notifications (recipient_username, recipient_type, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mobile_notifications_record 
    ON public.mobile_notifications (record_id, record_type);

-- ==============================================================================
-- 9. PENDING REVIEWS, AUDIT LOGS & HISTORY
-- ==============================================================================

-- 9.1 Pending Reviews Queue (For Flagged Units)
CREATE TABLE IF NOT EXISTS public.pending_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_plate_number VARCHAR(50) NOT NULL,
    mtop_number VARCHAR(50) NOT NULL,
    driver_name VARCHAR(150) NOT NULL,
    operator_name VARCHAR(150) NOT NULL,
    vehicle_category VARCHAR(20) DEFAULT 'Tricycle',
    submitted_date DATE DEFAULT CURRENT_DATE,
    reason TEXT NOT NULL,
    status VARCHAR(30) DEFAULT 'Pending Review',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 9.2 Permanent Deletion Security Audit Logs Table
CREATE TABLE IF NOT EXISTS public.deletion_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_id VARCHAR(100) NOT NULL,
    record_type VARCHAR(50) NOT NULL,
    item_name VARCHAR(150),
    mtop_number VARCHAR(50),
    reason TEXT,
    deleted_by VARCHAR(150) NOT NULL DEFAULT 'Admin',
    deleted_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 9.3 Driver / Operator Name Change Audit Trail Table
CREATE TABLE IF NOT EXISTS public.name_change_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    franchise_id VARCHAR(100) NOT NULL,
    mtop_number VARCHAR(50) NOT NULL,
    previous_operator_name VARCHAR(150),
    new_operator_name VARCHAR(150),
    previous_driver_name VARCHAR(150),
    new_driver_name VARCHAR(150),
    changed_by VARCHAR(100) DEFAULT 'TRD Admin',
    changed_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 9.4 Administrator Activity & Audit Logs Table
CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    admin_id VARCHAR(50) NOT NULL,
    admin_name VARCHAR(150) NOT NULL,
    action VARCHAR(200) NOT NULL,
    details TEXT,
    module VARCHAR(50),
    category VARCHAR(50) DEFAULT 'System',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_created_at
    ON public.admin_activity_logs (created_at DESC);

-- ==============================================================================
-- 10. ROW LEVEL SECURITY (RLS) & PUBLIC ACCESS PERMISSIONS
-- ==============================================================================
-- Disable RLS on all operational tables to allow instant synchronization between
-- the Admin Panel and the Vercel Mobile Web without blocking anonymous requests.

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

-- Grant schema permissions to standard Supabase roles
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

-- ==============================================================================
-- 11. REAL-TIME REPLICATION SUBSCRIPTIONS
-- ==============================================================================
-- Enables instant live WebSocket updates across Admin and Mobile Web

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE 
        public.franchise_records_tricycle_admin,
        public.franchise_records_pedicab_admin,
        public.driver_photos,
        public.system_qr_codes_tricycle_admin,
        public.system_qr_codes_pedicab_admin,
        public.franchise_renewals_tricycle_admin,
        public.franchise_renewals_pedicab_admin,
        public.violations_tricycle_admin,
        public.violations_pedicab_admin,
        public.passenger_complaints,
        public.complaint_messages,
        public.mobile_notifications,
        public.account_enforcer_mobile,
        public.enforcer_violations,
        public.pending_reviews;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- ==============================================================================
-- 12. INITIAL SEED DATA FOR TESTING & IMMEDIATE OPERATION
-- ==============================================================================

-- 12.1 Seed Tricycle Master Record
INSERT INTO public.franchise_records_tricycle_admin (
    id,
    application_no,
    city_plate_number,
    mtop_number,
    vehicle_category,
    plate_number,
    owner_name,
    operator_name,
    operator_contact,
    operator_address,
    residential_address,
    driver_name,
    driver_license_no,
    license_expiry,
    registration_date,
    expiration_date,
    route_parada,
    tourist_guide,
    availability,
    status,
    standard_fare,
    violations_count,
    has_permanent_qr
) VALUES (
    'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'::uuid,
    'APP-2026-102',
    'T-102',
    'T-102',
    'Tricycle',
    '1234-TR',
    'Andrie B. Barosana',
    'Andrie B. Barosana',
    '0917-882-1920',
    'Zone 4, Poblacion, Tabaco City',
    'Zone 4, Poblacion, Tabaco City',
    'Salvador B. Bacelonia',
    'N02-18-994820',
    '2027-11-20'::date,
    '2023-01-15'::date,
    '2026-12-31'::date,
    'Sua-Igot 24 Tabaco',
    'Yes',
    'Available / On-Duty',
    'Active',
    '₱20.00 Minimum',
    0,
    true
) ON CONFLICT (city_plate_number) DO NOTHING;

-- 12.2 Seed Pedicab Master Record
INSERT INTO public.franchise_records_pedicab_admin (
    id,
    application_no,
    city_plate_number,
    mtop_number,
    vehicle_category,
    plate_number,
    owner_name,
    operator_name,
    operator_contact,
    operator_address,
    residential_address,
    driver_name,
    driver_license_no,
    license_expiry,
    registration_date,
    expiration_date,
    route_parada,
    tourist_guide,
    availability,
    status,
    standard_fare,
    violations_count,
    has_permanent_qr
) VALUES (
    'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'::uuid,
    'APP-2026-201',
    'P-101',
    'P-101',
    'Pedicab',
    'PED-001',
    'Eric C. Bobis',
    'Eric C. Bobis',
    '0929-334-1122',
    'Market Site, Barangay 2, Tabaco City',
    'Market Site, Barangay 2, Tabaco City',
    'Eric C. Bobis',
    'PED-BRGY-0012',
    '2028-04-15'::date,
    '2024-01-10'::date,
    '2026-12-31'::date,
    'Centro - Public Market',
    'Yes',
    'Available / On-Duty',
    'Active',
    '₱15.00 Minimum',
    0,
    true
) ON CONFLICT (city_plate_number) DO NOTHING;

-- ==============================================================================
-- 13. SUPABASE STORAGE BUCKETS (EVIDENCE & DRIVER PHOTOS)
-- ==============================================================================
DO $$
BEGIN
    INSERT INTO storage.buckets (id, name, public) 
    VALUES 
        ('complaint_evidence', 'complaint_evidence', true),
        ('violations', 'violations', true),
        ('driver_photos', 'driver_photos', true)
    ON CONFLICT (id) DO UPDATE SET public = true;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
