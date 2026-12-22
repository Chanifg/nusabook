-- =============================================================================
-- Demo & Testing Seeder (Non-Production / Staging Only)
-- Untuk dataset lengkap 10 paket wisata Indonesia, akun testing, ulasan, FAQ,
-- dan contoh transaksi PAID/UNPAID/EXPIRED, jalankan supabase/seed.sql.
-- =============================================================================
DO $$
DECLARE
    v_profile_id UUID := '00000000-0000-0000-0000-000000000001';
    v_agent_id UUID := '11111111-1111-1111-1111-111111111111';
    v_package_id UUID := '22222222-2222-2222-2222-222222222222';
    v_schedule_id UUID := '33333333-3333-3333-3333-333333333333';
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
        INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        VALUES (
            v_profile_id,
            '00000000-0000-0000-0000-000000000000',
            'authenticated',
            'authenticated',
            'budi.santoso@pesonamerapi.id',
            crypt('Nusabook2026!', gen_salt('bf')),
            NOW(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{"full_name":"Budi Santoso"}'::jsonb,
            NOW(),
            NOW()
        ) ON CONFLICT (id) DO NOTHING;
    END IF;

    INSERT INTO profiles (id, full_name, phone_number, role)
    VALUES (
        v_profile_id,
        'Budi Santoso (Pesona Merapi)',
        '085643198201',
        'agent_owner'
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO travel_agents (
        id, owner_id, business_name, slug, banner_url, description, office_address, city,
        whatsapp_number, instagram_handle, bank_name, bank_account_number, bank_account_name, is_verified, is_active
    ) VALUES (
        v_agent_id,
        v_profile_id,
        'Pesona Merapi Tour & Travel',
        'pesona-merapi',
        '/images/trips/merapi-jeep-lava.jpg',
        'Spesialis paket wisata alam Merapi, sunrise trip, dan sewa jeep lava tour terpercaya di Yogyakarta.',
        'Jl. Kaliurang KM 21, Sleman, D.I. Yogyakarta',
        'Sleman, Yogyakarta',
        '085643198201',
        '@pesonamerapi.trip',
        'BCA',
        '8820192831',
        'Budi Santoso',
        TRUE,
        TRUE
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO tour_packages (
        id, agent_id, title, slug, category, duration_days, duration_nights,
        destination_city, meeting_point, description, itinerary,
        facilities_included, facilities_excluded, cancellation_policy,
        thumbnail_url, gallery_urls, is_published
    ) VALUES (
        v_package_id,
        v_agent_id,
        'Sunrise Lava Tour Merapi & Bunker Kaliadem',
        'sunrise-lava-tour-merapi',
        'open_trip',
        1,
        0,
        'Yogyakarta',
        'Basecamp Jeep Kaliurang KM 21, Sleman',
        'Saksikan keindahan matahari terbit berlatar megahnya Gunung Merapi dilanjutkan petualangan seru menyusuri jejak erupsi dengan Jeep 4x4.',
        '[{"time": "04:15", "activity": "Kumpul di Basecamp dan briefing"}, {"time": "04:50", "activity": "Menuju Spot Sunrise Bunker Kaliadem"}, {"time": "06:30", "activity": "Kunjungan Museum Sisa Hartaku & Batu Alien"}, {"time": "08:00", "activity": "Manuver Air Kali Kuning & Selesai"}]'::JSONB,
        ARRAY['Jeep 4x4 + Driver Berpengalaman', 'BBM & Tiket Masuk Wisata', 'Pemandu Lokal', 'Air Mineral & Snack Ringan'],
        ARRAY['Pengeluaran Pribadi', 'Transportasi ke Meeting Point', 'Tips Driver'],
        'Pembatalan hingga H-3 mendapatkan pengembalian 50%. Pembatalan kurang dari 48 jam tidak dapat di-refund.',
        '/images/trips/merapi-jeep-lava.jpg',
        ARRAY['/images/trips/merapi-jeep-lava.jpg', '/images/trips/borobudur-merapi.jpg', '/images/trips/dieng-sikunir.jpg'],
        TRUE
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO trip_schedules (
        id, package_id, departure_date, return_date, total_quota, reserved_quota, booked_quota, price_per_pax, status
    ) VALUES (
        v_schedule_id,
        v_package_id,
        (NOW() AT TIME ZONE 'Asia/Jakarta')::date + 4,
        (NOW() AT TIME ZONE 'Asia/Jakarta')::date + 4,
        12,
        0,
        0,
        350000.00,
        'OPEN'
    ) ON CONFLICT (id) DO NOTHING;
END $$;
