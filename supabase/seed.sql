-- ==============================================================================
-- Nusabook Rich Indonesian Travel Database Seeder (Idempotent)
-- - 1 Superadmin + 2 Customer Accounts + 9 Verified Local Travel Operators
-- - 10 Real Indonesian Tour Packages with Local Verified Photos (/images/trips/*)
-- - 33 Future Departure Schedules (Sold Out, Urgent, & Open Batches)
-- - Sample Bookings (PAID, UNPAID, EXPIRED) + Payments + E-Tickets + Logs
-- - Verified Indonesian Reviews (trip_reviews) & Travel/QRIS FAQs (trip_faqs)
-- Password akun demo local auth: Nusabook2026!
-- ==============================================================================

DO $$
DECLARE
    -- Superadmin & Customers
    v_admin_id UUID := '00000000-0000-0000-0000-000000000099';
    v_cust1_id UUID := '00000000-0000-0000-0000-000000000101';
    v_cust2_id UUID := '00000000-0000-0000-0000-000000000102';

    -- Agent Owners
    v_u1 UUID := '00000000-0000-0000-0000-000000000001';
    v_u2 UUID := '00000000-0000-0000-0000-000000000002';
    v_u3 UUID := '00000000-0000-0000-0000-000000000003';
    v_u4 UUID := '00000000-0000-0000-0000-000000000004';
    v_u5 UUID := '00000000-0000-0000-0000-000000000005';
    v_u6 UUID := '00000000-0000-0000-0000-000000000006';
    v_u7 UUID := '00000000-0000-0000-0000-000000000007';
    v_u8 UUID := '00000000-0000-0000-0000-000000000008';
    v_u9 UUID := '00000000-0000-0000-0000-000000000009';

    -- Travel Agents
    v_a1 UUID := '11111111-1111-1111-1111-111111111111'; -- Pesona Merapi (Yogyakarta)
    v_a2 UUID := '11111111-1111-1111-1111-111111111112'; -- Bromo Overland (Malang)
    v_a3 UUID := '11111111-1111-1111-1111-111111111113'; -- Flores Bahari (Labuan Bajo)
    v_a4 UUID := '11111111-1111-1111-1111-111111111114'; -- Osing Heritage (Banyuwangi)
    v_a5 UUID := '11111111-1111-1111-1111-111111111115'; -- Laras Dieng (Wonosobo)
    v_a6 UUID := '11111111-1111-1111-1111-111111111116'; -- Borobudur Heritage (Magelang)
    v_a7 UUID := '11111111-1111-1111-1111-111111111117'; -- Karimun Wave (Jepara)
    v_a8 UUID := '11111111-1111-1111-1111-111111111118'; -- Borneo Sea (Berau)
    v_a9 UUID := '11111111-1111-1111-1111-111111111119'; -- Dewata Nusa Explorer (Bali)

    -- 10 Curated Packages
    v_p1 UUID := '22222222-2222-2222-2222-222222222222'; -- Merapi Jeep
    v_p2 UUID := '22222222-2222-2222-2222-222222222231'; -- Bromo Open Trip
    v_p3 UUID := '22222222-2222-2222-2222-222222222241'; -- Labuan Bajo Sailing 3H2M
    v_p4 UUID := '22222222-2222-2222-2222-222222222251'; -- Kawah Ijen Blue Fire & Baluran
    v_p5 UUID := '22222222-2222-2222-2222-222222222261'; -- Dieng Sikunir 2H1M
    v_p6 UUID := '22222222-2222-2222-2222-222222222271'; -- Borobudur & Lava Tour Private
    v_p7 UUID := '22222222-2222-2222-2222-222222222281'; -- Karimunjawa 3H2M
    v_p8 UUID := '22222222-2222-2222-2222-222222222291'; -- Derawan Maratua 4H3M
    v_p9 UUID := '22222222-2222-2222-2222-2222222222a1'; -- Nusa Penida Barat & Timur 1D
    v_p10 UUID := '22222222-2222-2222-2222-2222222222a2'; -- Ubud Tegalalang & Kintamani

    -- Featured Schedules (used by sample bookings)
    v_s1_1 UUID := '33333333-3333-3333-3333-333333333333';
    v_s2_1 UUID := '33333333-3333-3333-3333-333333333341';
    v_s3_1 UUID := '33333333-3333-3333-3333-333333333351';
    v_s9_1 UUID := '33333333-3333-3333-3333-33333333339a';

    -- Sample Bookings
    v_b1 UUID := '44444444-4444-4444-4444-444444444441';
    v_b2 UUID := '44444444-4444-4444-4444-444444444442';
    v_b3 UUID := '44444444-4444-4444-4444-444444444443';
    v_b4 UUID := '44444444-4444-4444-4444-444444444444';

    v_pw_hash TEXT;
BEGIN
    v_pw_hash := crypt('Nusabook2026!', gen_salt('bf'));

    -- ==========================================================================
    -- 0. Auth Users (Superadmin, 2 Customers, 9 Agent Owners)
    -- ==========================================================================
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password,
            email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
        ) VALUES
            (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@nusabook.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Rendra Mahendra"}'::jsonb, NOW(), NOW()),
            (v_cust1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nadia.kusuma@nusabook-demo.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Nadia Kusuma Wardani"}'::jsonb, NOW(), NOW()),
            (v_cust2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bagus.setiawan@nusabook-demo.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Bagus Setiawan"}'::jsonb, NOW(), NOW()),
            (v_u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'budi.santoso@pesonamerapi.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Budi Santoso"}'::jsonb, NOW(), NOW()),
            (v_u2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'arya.pratama@bromooverland.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Raden Arya Pratama"}'::jsonb, NOW(), NOW()),
            (v_u3, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'maria.fransiska@floresbahari.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Maria Fransiska"}'::jsonb, NOW(), NOW()),
            (v_u4, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'slamet.hariyanto@osingheritage.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Slamet Hariyanto"}'::jsonb, NOW(), NOW()),
            (v_u5, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teguh.prasetyo@larasdieng.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Teguh Prasetyo"}'::jsonb, NOW(), NOW()),
            (v_u6, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'siti.aminah@borobudurtour.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Siti Aminah"}'::jsonb, NOW(), NOW()),
            (v_u7, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ahmad.dani@karimunwave.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Ahmad Dani"}'::jsonb, NOW(), NOW()),
            (v_u8, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'haryanto@borneosea.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Haryanto Wijaya"}'::jsonb, NOW(), NOW()),
            (v_u9, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'made.wirawan@dewatanusa.id', v_pw_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"I Made Wirawan"}'::jsonb, NOW(), NOW())
        ON CONFLICT (id) DO NOTHING;
    END IF;

    -- ==========================================================================
    -- 1. Profiles
    -- ==========================================================================
    INSERT INTO profiles (id, full_name, phone_number, role) VALUES
        (v_admin_id, 'Rendra Mahendra (Admin Nusabook)', '085184709553', 'superadmin'),
        (v_cust1_id, 'Nadia Kusuma Wardani', '085291043312', 'customer'),
        (v_cust2_id, 'Bagus Setiawan', '081328447719', 'customer'),
        (v_u1, 'Budi Santoso (Pesona Merapi)', '085643198201', 'agent_owner'),
        (v_u2, 'Raden Arya Pratama (Bromo Overland)', '081358420911', 'agent_owner'),
        (v_u3, 'Maria Fransiska (Flores Bahari)', '082145678921', 'agent_owner'),
        (v_u4, 'Slamet Hariyanto (Osing Heritage)', '085234567812', 'agent_owner'),
        (v_u5, 'Teguh Prasetyo (Laras Dieng)', '087839014422', 'agent_owner'),
        (v_u6, 'Siti Aminah (Borobudur Heritage)', '081578902344', 'agent_owner'),
        (v_u7, 'Ahmad Dani (Karimun Wave)', '082241098877', 'agent_owner'),
        (v_u8, 'Haryanto Wijaya (Borneo Sea)', '085311229944', 'agent_owner'),
        (v_u9, 'I Made Wirawan (Dewata Nusa)', '081805442211', 'agent_owner')
    ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        phone_number = EXCLUDED.phone_number,
        role = EXCLUDED.role;

    -- ==========================================================================
    -- 2. Saved Passengers for Customer 1
    -- ==========================================================================
    INSERT INTO saved_passengers (id, customer_id, full_name, id_card_number, gender, phone_number, emergency_contact, special_notes) VALUES
        ('55555555-5555-5555-5555-555555555501', v_cust1_id, 'Nadia Kusuma Wardani', '3471024805970002', 'FEMALE', '085291043312', '081568901122 (Ibu Retno)', 'Preferensi kursi tengah / tidak merokok'),
        ('55555555-5555-5555-5555-555555555502', v_cust1_id, 'Raka Aditya Putra', '3471021908950004', 'MALE', '081392004411', '085291043312 (Nadia)', 'Jaket gunung ukuran L')
    ON CONFLICT (id) DO NOTHING;

    -- ==========================================================================
    -- 3. Travel Agents (9 Verified Local Agencies across Indonesia)
    -- ==========================================================================
    INSERT INTO travel_agents (
        id, owner_id, business_name, slug, banner_url, description, office_address, city,
        whatsapp_number, instagram_handle, bank_name, bank_account_number, bank_account_name, is_verified, is_active
    ) VALUES
        (
            v_a1, v_u1, 'Pesona Merapi Tour & Travel', 'pesona-merapi', '/images/trips/merapi-jeep-lava.jpg',
            'Operator lokal resmi spesialis Jeep Lava Tour Merapi, wisata sejarah erupsi, dan city tour lereng Merapi sejak 2016.',
            'Jl. Kaliurang KM 21, Pakem, Sleman, D.I. Yogyakarta', 'Sleman, Yogyakarta',
            '085643198201', '@pesonamerapi.trip', 'BCA', '8820192831', 'Budi Santoso', TRUE, TRUE
        ),
        (
            v_a2, v_u2, 'Bromo Overland Adventure', 'bromo-overland', '/images/trips/bromo-sunrise.jpg',
            'Spesialis ekspedisi Gunung Bromo via Malang dan Probolinggo dengan armada Hardtop 4x4 terawat serta driver berpengalaman.',
            'Jl. Ijen No. 45, Klojen, Kota Malang, Jawa Timur', 'Malang, Jawa Timur',
            '081358420911', '@bromo.overland', 'Mandiri', '1440019283741', 'Raden Arya Pratama', TRUE, TRUE
        ),
        (
            v_a3, v_u3, 'Flores Bahari Mandiri', 'flores-bahari', '/images/trips/labuan-bajo-padar.jpg',
            'Operator kapal Phinisi berizin resmi KSOP Labuan Bajo untuk sailing Taman Nasional Komodo, Pulau Padar, dan Pink Beach.',
            'Jl. Soekarno Hatta No. 12, Pelabuhan Labuan Bajo, Manggarai Barat, NTT', 'Labuan Bajo, NTT',
            '082145678921', '@floresbahari.id', 'BNI', '0889123451', 'PT Flores Bahari Mandiri', TRUE, TRUE
        ),
        (
            v_a4, v_u4, 'Osing Heritage Travel', 'osing-heritage', '/images/trips/kawah-ijen-bluefire.jpg',
            'Pemandu lokal berlisensi HPI untuk pendakian Blue Fire Kawah Ijen, Taman Nasional Baluran, dan De Djawatan Banyuwangi.',
            'Jl. Ahmad Yani No. 88, Taman Baru, Banyuwangi, Jawa Timur', 'Banyuwangi, Jawa Timur',
            '085234567812', '@osingheritage', 'BRI', '002301002938501', 'Slamet Hariyanto', TRUE, TRUE
        ),
        (
            v_a5, v_u5, 'Laras Dieng Adventure', 'wonoland-dieng', '/images/trips/dieng-sikunir.jpg',
            'Penyelenggara open trip dan homestay dataran tinggi Dieng dengan pemandu asli Wonosobo yang ramah keluarga.',
            'Jl. Raya Dieng KM 14, Kejajar, Wonosobo, Jawa Tengah', 'Wonosobo, Jawa Tengah',
            '087839014422', '@larasdieng.id', 'BCA', '4450192833', 'Teguh Prasetyo', TRUE, TRUE
        ),
        (
            v_a6, v_u6, 'Borobudur Heritage Tour', 'borobudur-sunrise', '/images/trips/borobudur-merapi.jpg',
            'Biro perjalanan wisata budaya Jawa Tengah & DIY dengan pamong budaya berlisensi untuk eksplorasi Candi Borobudur dan desa wisata.',
            'Jl. Balaputradewa No. 9, Borobudur, Magelang, Jawa Tengah', 'Magelang, Jawa Tengah',
            '081578902344', '@borobudurheritage.id', 'Mandiri', '1360019283442', 'CV Borobudur Heritage', TRUE, TRUE
        ),
        (
            v_a7, v_u7, 'Karimun Wave Explorer', 'karimun-wave', '/images/trips/karimunjawa-snorkeling.jpg',
            'Mitra wisata bahari Kepulauan Karimunjawa dengan paket kapal cepat Express Bahari, snorkeling terumbu karang, dan BBQ pulau.',
            'Jl. Pemuda No. 22, Dekat Pelabuhan Kartini, Jepara, Jawa Tengah', 'Jepara, Jawa Tengah',
            '082241098877', '@karimunwave', 'BRI', '011201009988304', 'Ahmad Dani', TRUE, TRUE
        ),
        (
            v_a8, v_u8, 'Borneo Sea Expeditions', 'borneo-sea', '/images/trips/derawan-maratua.jpg',
            'Operator resmi jelajah Kepulauan Derawan, Danau Ubur-Ubur Kakaban, Maratua, dan Sangalaki dengan armada speedboat berizin.',
            'Jl. Mangga Dua No. 5, Tanjung Redeb, Berau, Kalimantan Timur', 'Berau, Kalimantan Timur',
            '085311229944', '@borneosea.id', 'Mandiri', '1490012349876', 'Haryanto Wijaya', TRUE, TRUE
        ),
        (
            v_a9, v_u9, 'Dewata Nusa Explorer', 'bali-nusa-explore', '/images/trips/nusa-penida-kelingking.jpg',
            'Operator lokal Bali & Nusa Penida untuk tur harian Kelingking Beach, Diamond Beach, terasering Ubud, dan panorama Kintamani.',
            'Jl. Hang Tuah No. 41, Sanur Kaja, Denpasar Selatan, Bali', 'Denpasar & Nusa Penida, Bali',
            '081805442211', '@dewatanusa.explorer', 'BCA', '6110294810', 'PT Dewata Nusa Wisata', TRUE, TRUE
        )
    ON CONFLICT (id) DO UPDATE SET
        business_name = EXCLUDED.business_name,
        banner_url = EXCLUDED.banner_url,
        description = EXCLUDED.description,
        whatsapp_number = EXCLUDED.whatsapp_number,
        is_verified = TRUE,
        is_active = TRUE;

    -- ==========================================================================
    -- 4. 10 Real Indonesian Tour Packages with Local Verified Photos
    -- ==========================================================================
    INSERT INTO tour_packages (
        id, agent_id, title, slug, category, duration_days, duration_nights,
        destination_city, meeting_point, description, itinerary,
        facilities_included, facilities_excluded, cancellation_policy,
        thumbnail_url, gallery_urls, is_published, deleted_at
    ) VALUES
        (
            v_p3, v_a3,
            'Open Trip Sailing Labuan Bajo & Pulau Padar 3H2M',
            'labuan-bajo-komodo-phinisi',
            'open_trip', 3, 2, 'Labuan Bajo', 'Pelabuhan Marina Labuan Bajo, NTT',
            'Berlayar 3 hari 2 malam menggunakan kapal Phinisi kabin AC menyusuri gugusan pulau Taman Nasional Komodo: trekking puncak Pulau Padar saat golden hour, bersantai di Pink Beach, melihat komodo liar di Pulau Komodo, hingga snorkeling bersama pari manta di Manta Point.',
            '[
              {"day": 1, "title": "Pulau Kelor, Manjarite & Sunset Kalong", "activities": [
                {"time": "09:30", "title": "Penjemputan Bandara Komodo / Hotel", "description": "Peserta disambut kru di Pelabuhan Labuan Bajo untuk boarding kapal Phinisi."},
                {"time": "11:30", "title": "Trekking Bukit Pulau Kelor", "description": "Pendakian ringan 15 menit menikmati panorama teluk biru dari puncak bukit."},
                {"time": "14:00", "title": "Snorkeling Dermaga Manjarite", "description": "Bermain bersama ikan karang warna-warni di perairan tenang dan jernih."},
                {"time": "17:30", "title": "Sunset Pulau Kalong", "description": "Menyaksikan ribuan kelelawar terbang berlatar langit senja Flores."}
              ]},
              {"day": 2, "title": "Pulau Padar, Pink Beach, Komodo & Manta Point", "activities": [
                {"time": "05:15", "title": "Sunrise Trekking Pulau Padar", "description": "Menikmati pemandangan ikonik tiga teluk berpasir putih, merah muda, dan hitam."},
                {"time": "09:00", "title": "Long Pink Beach", "description": "Berenang dan berfoto di pantai berpasir merah muda alami."},
                {"time": "11:30", "title": "Loh Liang Pulau Komodo", "description": "Didampingi ranger resmi melihat satwa purba Komodo di habitat alaminya."},
                {"time": "14:30", "title": "Manta Point & Taka Makassar", "description": "Snorkeling di arus jernih mencari pari manta serta pasir timbul di tengah laut."}
              ]},
              {"day": 3, "title": "Pulau Kanawa & Kembali ke Labuan Bajo", "activities": [
                {"time": "07:30", "title": "Snorkeling Pulau Kanawa", "description": "Waktu bebas menikmati terumbu karang dangkal sebelum berlayar pulang."},
                {"time": "11:30", "title": "Tiba di Pelabuhan Labuan Bajo", "description": "Pengantaran kembali menuju Bandara Komodo atau penginapan."}
              ]}
            ]'::JSONB,
            ARRAY['Kabin Kapal Phinisi AC (Sharing/Private)', 'Makan 7x Menu Segar di Kapal', 'Kopi, Teh, Air Mineral & Buah Sore', 'Peralatan Snorkeling & Pelampung', 'Sekoci Antar-Jemput Pulau', 'Dokumentasi Kamera DSLR & Drone', 'Tour Leader Lokal Labuan Bajo'],
            ARRAY['Tiket Pesawat PP ke Labuan Bajo', 'Tiket Masuk Taman Nasional Komodo (WNI ~Rp250.000)', 'Tips Kru Kapal Sukarela', 'Keperluan Pribadi'],
            'Pembatalan hingga H-14 mendapat pengembalian 75%, H-7 hingga H-13 sebesar 50%. Pembatalan kurang dari 7 hari hanya dapat dialihkan ke peserta pengganti.',
            '/images/trips/labuan-bajo-padar.jpg',
            ARRAY['/images/trips/labuan-bajo-padar.jpg', '/images/trips/karimunjawa-snorkeling.jpg', '/images/trips/derawan-maratua.jpg', '/images/trips/nusa-penida-kelingking.jpg'],
            TRUE, NULL
        ),
        (
            v_p2, v_a2,
            'Open Trip Bromo Sunrise & Savana Teletubbies 1D',
            'bromo-sunrise-savana',
            'open_trip', 1, 0, 'Malang', 'Stasiun Malang Kota Baru Pintu Timur',
            'Perjalanan tengah malam menuju kawasan Taman Nasional Bromo Tengger Semeru untuk berburu matahari terbit dari Puncak Penanjakan / Bukit Kingkong, dilanjutkan jelajah Kawah Bromo, Pasir Berbisik, Pura Luhur Poten, dan hamparan hijau Bukit Teletubbies menggunakan Jeep Hardtop 4x4.',
            '[
              {"day": 1, "title": "Ekspedisi Sunrise & Kaldera Tengger", "activities": [
                {"time": "00:15", "title": "Penjemputan Peserta di Malang", "description": "Briefing singkat di Stasiun Malang Kota Baru dan keberangkatan menuju Wonokitri / Tosari."},
                {"time": "03:45", "title": "Golden Sunrise Bukit Kingkong", "description": "Menikmati hangatnya kopi sembari menanti cahaya pagi menyinari Gunung Bromo, Batok, dan Semeru."},
                {"time": "06:15", "title": "Widodaren Valley & Kawah Bromo", "description": "Berfoto di lembah Widodaren lalu berjalan kaki mendaki tangga menuju bibir kawah."},
                {"time": "08:30", "title": "Savana Bukit Teletubbies & Pasir Berbisik", "description": "Eksplorasi padang rumput hijau dan lautan pasir vulkanik sebelum kembali ke Malang."},
                {"time": "12:30", "title": "Tiba Kembali di Kota Malang", "description": "Pengantaran peserta di Stasiun Malang / area pusat kota."}
              ]}
            ]'::JSONB,
            ARRAY['Jeep Hardtop 4x4 & Driver Berpengalaman', 'BBM & Biaya Parkir Kawasan', 'Tiket Masuk TNBTS (Wisatawan Domestik)', 'Air Mineral & Kopi/Teh Hangat di Penanjakan', 'Pemandu Lapangan & Dokumentasi Foto'],
            ARRAY['Sarapan & Makan Pribadi', 'Sewa Kuda di Lautan Pasir (±Rp200.000)', 'Sewa Jaket Tebal (±Rp30.000)', 'Asuransi Tambahan'],
            'Pembatalan lebih dari H-3 dikembalikan 100%, H-2 hingga H-1 dikembalikan 50%. Jika kawasan Bromo ditutup resmi oleh TNBTS, jadwal dapat di-reschedule gratis atau refund penuh.',
            '/images/trips/bromo-sunrise.jpg',
            ARRAY['/images/trips/bromo-sunrise.jpg', '/images/trips/merapi-jeep-lava.jpg', '/images/trips/dieng-sikunir.jpg', '/images/trips/kawah-ijen-bluefire.jpg'],
            TRUE, NULL
        ),
        (
            v_p9, v_a9,
            'Eksplorasi Nusa Penida Barat & Timur 1 Hari',
            'nusa-penida-barat-timur-1d',
            'open_trip', 1, 0, 'Bali', 'Pelabuhan Sanur (Loket Fast Boat), Denpasar',
            'Paket tur harian lengkap menyusuri tebing ikonik Nusa Penida bagian barat dan timur sekaligus: Kelingking Beach, Broken Beach, Angel Billabong, lalu menyeberang ke Diamond Beach dan Atuh Beach dengan mobil ber-AC privat selama di pulau.',
            '[
              {"day": 1, "title": "One Day West & East Nusa Penida", "activities": [
                {"time": "07:15", "title": "Check-in Pelabuhan Sanur", "description": "Penukaran tiket fast boat penyeberangan Sanur menuju Pelabuhan Banjar Nyuh Nusa Penida."},
                {"time": "09:15", "title": "Diamond Beach & Atuh Cliff", "description": "Menikmati tebing kapur putih dengan tangga batu tepi pantai dan air laut biru jernih."},
                {"time": "12:15", "title": "Makan Siang Menu Lokal Bali", "description": "Istirahat santap siang di restoran lokal area Nusa Penida."},
                {"time": "13:30", "title": "Kelingking Beach (T-Rex Cliff)", "description": "Spot foto tebing palung T-Rex yang menjadi ikon wisata Bali."},
                {"time": "15:00", "title": "Angel Billabong & Broken Beach", "description": "Menikmati kolam karang alami dan tebing melingkar berhadapan dengan Samudra Hindia."},
                {"time": "16:45", "title": "Kembali ke Pelabuhan Sanur", "description": "Penyeberangan sore fast boat kembali ke daratan Bali."}
              ]}
            ]'::JSONB,
            ARRAY['Tiket Fast Boat Sanur - Nusa Penida PP', 'Mobil Privat Ber-AC + BBM di Nusa Penida', 'Driver Sekaligus Fotografer Lokal', 'Makan Siang Set Menu + Air Mineral', 'Retribusi Wisata Daerah Klungkung', 'Tiket Masuk Objek Wisata'],
            ARRAY['Antar-Jemput Hotel di Daratan Bali (opsional)', 'Ayunan / Spot Foto Berbayar Pribadi', 'Pengeluaran Pribadi'],
            'Pembatalan H-3 dikembalikan 100%. Apabila cuaca buruk dan otoritas syahbandar menunda penyeberangan fast boat, dana dikembalikan penuh.',
            '/images/trips/nusa-penida-kelingking.jpg',
            ARRAY['/images/trips/nusa-penida-kelingking.jpg', '/images/trips/ubud-tegalalang.jpg', '/images/trips/labuan-bajo-padar.jpg', '/images/trips/karimunjawa-snorkeling.jpg'],
            TRUE, NULL
        ),
        (
            v_p6, v_a6,
            'Private Premium Trip Candi Borobudur & Punthuk Setumbu',
            'borobudur-punthuk-setumbu',
            'private_trip', 1, 0, 'Magelang', 'Stasiun Tugu Yogyakarta / Hotel Area Magelang',
            'Perjalanan privat tanpa digabung rombongan lain untuk menyaksikan siluet fajar Candi Borobudur dari Bukit Punthuk Setumbu, dilanjutkan tur edukatif naik ke struktur Candi Borobudur bersama pamong budaya berlisensi resmi serta kunjungan desa wisata gerabah Karangrejo.',
            '[
              {"day": 1, "title": "Fajar Punthuk Setumbu & Tur Struktur Candi", "activities": [
                {"time": "04:15", "title": "Penjemputan di Hotel / Stasiun Tugu", "description": "Berangkat menuju Bukit Punthuk Setumbu di perbukitan Menoreh."},
                {"time": "05:15", "title": "Sunrise Punthuk Setumbu", "description": "Menikmati kabut pagi yang menyelimuti stupa Borobudur dari ketinggian."},
                {"time": "07:15", "title": "Sarapan di Balkondes Karangrejo", "description": "Menikmati kuliner tradisional Jawa sembari melihat aktivitas gerabah warga."},
                {"time": "08:30", "title": "Tur Struktur Candi Borobudur", "description": "Naik langsung ke lantai candi menggunakan sandal upanat didampingi pamong budaya."},
                {"time": "11:30", "title": "Pengantaran Kembali", "description": "Peserta diantar kembali ke hotel atau Stasiun Tugu Yogyakarta."}
              ]}
            ]'::JSONB,
            ARRAY['Mobil Privat AC (Avanza/Innova) + Driver & BBM', 'Tiket Masuk Sunrise Punthuk Setumbu', 'Tiket Resmi Naik Struktur Candi Borobudur (WNI)', 'Sandal Khusus Upanat & Pamong Budaya Berlisensi', 'Sarapan Pagi Menu Tradisional + Air Mineral'],
            ARRAY['Makan Siang & Pengeluaran Pribadi', 'Tiket Candi Tambahan untuk WNA (selisih tarif)'],
            'Reschedule gratis hingga H-3 menyesuaikan ketersediaan kuota tiket naik struktur Candi Borobudur.',
            '/images/trips/borobudur-merapi.jpg',
            ARRAY['/images/trips/borobudur-merapi.jpg', '/images/trips/merapi-jeep-lava.jpg', '/images/trips/dieng-sikunir.jpg', '/images/trips/ubud-tegalalang.jpg'],
            TRUE, NULL
        ),
        (
            v_p5, v_a5,
            'Dieng Golden Sunrise Sikunir & Telaga Warna 2D1N',
            'dieng-golden-sunrise-highlands',
            'open_trip', 2, 1, 'Dieng', 'Stasiun Tugu Yogyakarta / Alun-alun Wonosobo',
            'Akhir pekan santai menjelajahi negeri di atas awan Dataran Tinggi Dieng: mengunjungi kompleks candi Hindu tertua Candi Arjuna, menyaksikan kawah vulkanik aktif Sikidang, memandang Telaga Warna dari Batu Ratapan Angin, dan berburu Golden Sunrise di Bukit Sikunir.',
            '[
              {"day": 1, "title": "Eksplorasi Kawah, Candi & Telaga Dieng", "activities": [
                {"time": "07:30", "title": "Penjemputan Stasiun Tugu / Purwokerto / Wonosobo", "description": "Perjalanan menuju kawasan pegunungan Dieng melintasi kebun teh Tambi."},
                {"time": "12:30", "title": "Makan Siang & Kompleks Candi Arjuna", "description": "Wisata sejarah peninggalan Mataram Kuno dan museum Kailasa."},
                {"time": "15:00", "title": "Kawah Sikidang & Batu Ratapan Angin", "description": "Berjalan di jembatan kayu atas kawah belerang aktif serta memandang Telaga Warna."},
                {"time": "18:00", "title": "Check-in Homestay Hangat Dieng", "description": "Makan malam bersama dan istirahat persiapan sunrise."}
              ]},
              {"day": 2, "title": "Golden Sunrise Bukit Sikunir & Kuliner Mie Ongklok", "activities": [
                {"time": "04:00", "title": "Trekking Bukit Sikunir (2.263 mdpl)", "description": "Menikmati lautan awan pagi dengan siluet Gunung Sindoro dan Sumbing."},
                {"time": "07:30", "title": "Telaga Cebong & Sarapan", "description": "Menikmati tempe kemul hangat khas Dieng di tepi telaga."},
                {"time": "10:30", "title": "Santap Mie Ongklok Khas Wonosobo", "description": "Kuliner ikonik sebelum pengantaran pulang ke titik awal."}
              ]}
            ]'::JSONB,
            ARRAY['Transportasi Shuttle AC PP + BBM & Tol', 'Penginapan Homestay Nyaman 1 Malam (Air Hangat)', 'Makan 4x Termasuk Kuliner Mie Ongklok', 'Tiket Masuk Seluruh Kawasan Wisata Dieng', 'Guide Lokal Asli Dieng & P3K Standar'],
            ARRAY['Jaket & Sarung Tangan Pribadi', 'Oleh-oleh Carica & Purwaceng', 'Pengeluaran Pribadi'],
            'Pembatalan H-5 dikembalikan 75%, H-3 dikembalikan 50%. Reschedule dapat diajukan maksimal H-4.',
            '/images/trips/dieng-sikunir.jpg',
            ARRAY['/images/trips/dieng-sikunir.jpg', '/images/trips/borobudur-merapi.jpg', '/images/trips/bromo-sunrise.jpg', '/images/trips/merapi-jeep-lava.jpg'],
            TRUE, NULL
        ),
        (
            v_p7, v_a7,
            'Eksotisme Karimunjawa Bahari 3D2N Full Snorkeling',
            'karimunjawa-bahari-snorkeling',
            'open_trip', 3, 2, 'Jepara', 'Pelabuhan Kartini, Kab. Jepara',
            'Liburan bahari lengkap di Taman Nasional Karimunjawa selama 3 hari 2 malam: menyeberang cepat dengan kapal Express Bahari, snorkeling di spot terumbu karang Menjangan Kecil dan Gosong Cemara, BBQ ikan bakar segar di pulau tak berpenghuni, serta menikmati senja di Pantai Tanjung Gelam.',
            '[
              {"day": 1, "title": "Penyeberangan Jepara & Sunset Bukit Love", "activities": [
                {"time": "07:00", "title": "Berkumpul di Pelabuhan Kartini Jepara", "description": "Pembagian boarding pass Express Bahari oleh tim lapangan Karimun Wave."},
                {"time": "11:30", "title": "Tiba di Karimunjawa & Check-in Penginapan AC", "description": "Makan siang di hotel lalu istirahat sejenak."},
                {"time": "16:00", "title": "Pantai Tanjung Gelam & Bukit Love", "description": "Menikmati senja ikonik di bawah pohon kelapa miring Tanjung Gelam."}
              ]},
              {"day": 2, "title": "Full Day Hopping Island & BBQ Ikan Laut", "activities": [
                {"time": "08:30", "title": "Spot Snorkeling Maer & Menjangan Kecil", "description": "Menyelam dangkal melihat terumbu karang sehat dan ikan badut (nemo)."},
                {"time": "12:00", "title": "BBQ Ikan Bakar di Pantai Pulau Cemara Kecil", "description": "Santap siang ikan bakar segar langsung di tepi pantai berpasir putih."},
                {"time": "15:00", "title": "Penangkaran Hiu & Pantai Ujung Gelam", "description": "Foto bawah air dan menikmati sore santai sebelum kembali ke penginapan."}
              ]},
              {"day": 3, "title": "Pasar Oleh-Oleh & Kembali ke Jepara", "activities": [
                {"time": "08:00", "title": "Belanja Kerupuk Ikan & Kaos Khas Karimunjawa", "description": "Persiapan menuju Pelabuhan Karimunjawa."},
                {"time": "11:00", "title": "Berlayar Kembali ke Pelabuhan Kartini", "description": "Perkiraan tiba di Jepara pukul 13:30 WIB."}
              ]}
            ]'::JSONB,
            ARRAY['Tiket Kapal Cepat Express Bahari PP (Kelas Eksekutif)', 'Penginapan Hotel/Homestay AC 2 Malam', 'Kapal Wisata Snorkeling Full Day', 'Alat Snorkeling, Fin & Life Jacket', 'Makan 6x Termasuk BBQ Ikan Segar di Pulau', 'Dokumentasi Kamera Underwater & Guide Lokal HPI'],
            ARRAY['Transportasi Menuju Pelabuhan Kartini Jepara', 'Tiket Masuk Penangkaran Hiu Pribadi', 'Pengeluaran Pribadi'],
            'Apabila penyeberangan dibatalkan oleh otoritas pelabuhan (Syahbandar) akibat gelombang tinggi, biaya trip dikembalikan 100%.',
            '/images/trips/karimunjawa-snorkeling.jpg',
            ARRAY['/images/trips/karimunjawa-snorkeling.jpg', '/images/trips/derawan-maratua.jpg', '/images/trips/labuan-bajo-padar.jpg', '/images/trips/nusa-penida-kelingking.jpg'],
            TRUE, NULL
        ),
        (
            v_p4, v_a4,
            'Kawah Ijen Blue Fire & Savana Baluran Midnight',
            'kawah-ijen-blue-fire',
            'open_trip', 1, 0, 'Banyuwangi', 'Stasiun Banyuwangi Kota / Stasiun Ketapang',
            'Ekspedisi tengah malam menyaksikan fenomena langka api biru (Blue Fire) di kawah belerang Gunung Ijen serta panorama danau asam berwarna hijau toska di pagi hari, dilanjutkan singgah di padang savana Bekol Taman Nasional Baluran yang dijuluki Africa van Java.',
            '[
              {"day": 1, "title": "Blue Fire Kawah Ijen & Savana Baluran", "activities": [
                {"time": "23:45", "title": "Penjemputan Peserta di Banyuwangi", "description": "Pembagian masker respirator dan headlamp standar di titik kumpul."},
                {"time": "01:30", "title": "Tiba di Paltuding & Briefing Pendakian", "description": "Pemanasan sebelum mendaki jalur berpasir sejauh 3 km menuju bibir kawah."},
                {"time": "03:45", "title": "Fenomena Api Biru & Sunrise Kawah Ijen", "description": "Menyaksikan nyala api belerang biru lalu menikmati danau kawah terbesar di Jawa saat fajar."},
                {"time": "08:30", "title": "Sarapan Hangat & Perjalanan ke TN Baluran", "description": "Menuju kawasan Situbondo melewati hutan jati menuju Savana Bekol dan Pantai Bama."},
                {"time": "13:00", "title": "Kembali ke Stasiun Banyuwangi", "description": "Tour selesai dengan pengantaran tepat waktu sesuai jadwal kereta."}
              ]}
            ]'::JSONB,
            ARRAY['Transportasi AC PP Banyuwangi - Paltuding - Baluran', 'Tiket Masuk TWA Kawah Ijen & TN Baluran (WNI)', 'Masker Gas Respirator Dual Filter & Headlamp', 'Surat Keterangan Sehat Lokal (sesuai aturan terbaru)', 'Sarapan Pagi & Air Mineral', 'Pemandu Lokal Berpengalaman'],
            ARRAY['Jasa Ojek Troli Naik/Turun Kawah', 'Makan Siang di Luar Jadwal', 'Pengeluaran Pribadi'],
            'Pendakian Kawah Ijen wajib kondisi fisik fit tanpa riwayat asma berat. Pembatalan H-2 dapat dialihkan ke jadwal lain.',
            '/images/trips/kawah-ijen-bluefire.jpg',
            ARRAY['/images/trips/kawah-ijen-bluefire.jpg', '/images/trips/bromo-sunrise.jpg', '/images/trips/dieng-sikunir.jpg', '/images/trips/merapi-jeep-lava.jpg'],
            TRUE, NULL
        ),
        (
            v_p10, v_a9,
            'Ubud Heritage, Terasering Tegalalang & Kintamani Day Tour',
            'ubud-tegalalang-kintamani',
            'private_trip', 1, 0, 'Bali', 'Area Hotel Kuta, Seminyak, Canggu, atau Ubud',
            'Tur budaya dan alam Bali seharian secara privat: berjalan menyusuri hijaunya sawah bertingkat Tegalalang di pagi hari, mengunjungi Pura Tirta Empul yang sakral, menyantap makan siang dengan latar Gunung dan Danau Batur di Kintamani, serta menutup sore di Air Terjun Tegenungan.',
            '[
              {"day": 1, "title": "Jantung Budaya Ubud & Panorama Kintamani", "activities": [
                {"time": "08:00", "title": "Penjemputan Privat di Lobi Hotel", "description": "Berangkat pagi untuk menghindari kepadatan lalu lintas menuju kawasan Ubud utara."},
                {"time": "09:30", "title": "Terasering Sawah Tegalalang", "description": "Menikmati sinar matahari pagi di antara pematang subak warisan budaya dunia."},
                {"time": "11:00", "title": "Pura Tirta Empul Tampaksiring", "description": "Mengenal sejarah mata air suci Bali bersama driver guide yang informatif."},
                {"time": "12:45", "title": "Makan Siang Panorama Gunung Batur Kintamani", "description": "Bersantai di kafe/resto menghadap langsung kaldera Gunung Batur."},
                {"time": "15:30", "title": "Air Terjun Tegenungan & Pasar Seni Ubud", "description": "Menikmati segarnya air terjun lalu singgah berbelanja kerajinan lokal sebelum kembali."}
              ]}
            ]'::JSONB,
            ARRAY['Mobil Privat Ber-AC (Kapasitas sesuai jumlah peserta)', 'Driver Pariwisata Bali Berpengalaman & BBM', 'Tiket Masuk Tegalalang, Tirta Empul & Tegenungan', 'Air Mineral Dingin di Mobil', 'Biaya Parkir Seluruh Lokasi'],
            ARRAY['Makan Siang Buffet Kintamani (dibantu reservasi terbaik)', 'Sewa Kain Sarung Khusus Melukat', 'Pengeluaran Pribadi'],
            'Pembatalan atau ubah jam jemput gratis hingga 24 jam sebelum keberangkatan.',
            '/images/trips/ubud-tegalalang.jpg',
            ARRAY['/images/trips/ubud-tegalalang.jpg', '/images/trips/nusa-penida-kelingking.jpg', '/images/trips/borobudur-merapi.jpg', '/images/trips/dieng-sikunir.jpg'],
            TRUE, NULL
        ),
        (
            v_p1, v_a1,
            'Sunrise Lava Tour Merapi & Bunker Kaliadem',
            'sunrise-lava-tour-merapi',
            'open_trip', 1, 0, 'Yogyakarta', 'Basecamp Jeep Kaliurang KM 21, Sleman',
            'Petualangan Jeep 4x4 terbuka menyusuri jalur vulkanik lereng selatan Gunung Merapi: berburu sunrise berlatar puncak Merapi di Bunker Kaliadem, mengunjungi Museum Sisa Hartaku dan Batu Alien, hingga manuver air seru (water splash) di aliran Sungai Kali Kuning.',
            '[
              {"day": 1, "title": "Jeep Offroad Lereng Merapi", "activities": [
                {"time": "04:15", "title": "Kumpul di Basecamp Kaliurang & Briefing", "description": "Penempatan peserta ke armada Jeep 4x4 (maksimal 4 orang per Jeep)."},
                {"time": "04:50", "title": "Spot Sunrise Bunker Kaliadem", "description": "Menikmati matahari terbit dengan latar gagahnya kubah puncak Merapi."},
                {"time": "06:30", "title": "Museum Sisa Hartaku & Batu Alien", "description": "Napak tilas sejarah erupsi Merapi 2010 bersama pemandu lokal."},
                {"time": "08:00", "title": "Trek Air Kali Kuning & Selesai", "description": "Aksi offroad basah di lintasan sungai sebelum kembali ke basecamp."}
              ]}
            ]'::JSONB,
            ARRAY['Unit Jeep 4x4 + Driver Sekaligus Pemandu', 'BBM & Tiket Retribusi Kawasan Merapi', 'Jas Hujan Sekali Pakai Saat Trek Air', 'Air Mineral & Dokumentasi Foto Grup', 'Asuransi Wisata Resmi'],
            ARRAY['Transportasi Menuju Basecamp Kaliurang', 'Sarapan Pribadi', 'Tips Sukarela Driver'],
            'Pembatalan hingga H-3 dikembalikan 50%. Reschedule tanggal gratis maksimal H-1.',
            '/images/trips/merapi-jeep-lava.jpg',
            ARRAY['/images/trips/merapi-jeep-lava.jpg', '/images/trips/borobudur-merapi.jpg', '/images/trips/bromo-sunrise.jpg', '/images/trips/dieng-sikunir.jpg'],
            TRUE, NULL
        ),
        (
            v_p8, v_a8,
            'Derawan & Maratua Island Hopping Paradise 4D3N',
            'derawan-maratua-island-hopping',
            'open_trip', 4, 3, 'Berau', 'Bandara Kalimarau Berau (BEJ), Kalimantan Timur',
            'Eksplorasi surga bahari Kalimantan Timur selama 4 hari 3 malam: berenang bersama ubur-ubur tanpa sengat di Danau Kakaban, menjelajah gua laguna biru Haji Mangku di Maratua, melihat tukik penyu hijau di Pulau Sangalaki, dan melihat hiu paus Talisayan di pagi hari.',
            '[
              {"day": 1, "title": "Penjemputan Berau & Sunset Dermaga Derawan", "activities": [
                {"time": "12:00", "title": "Penjemputan Bandara Kalimarau", "description": "Perjalanan darat ke Pelabuhan Tanjung Batu dilanjutkan speedboat ke Pulau Derawan."},
                {"time": "17:00", "title": "Check-in Water Cottage & Sunset", "description": "Melihat penyu hijau yang sering melintas tepat di bawah penginapan tepi laut."}
              ]},
              {"day": 2, "title": "Maratua Paradise, Gua Haji Mangku & Kakaban", "activities": [
                {"time": "08:00", "title": "Snorkeling Laguna Pulau Maratua & Goa Air Biru", "description": "Berenang di air bening berwarna biru safir di tebing karang Maratua."},
                {"time": "13:00", "title": "Danau Ubur-Ubur Pulau Kakaban", "description": "Berenang ramah lingkungan tanpa fin bersama ubur-ubur jinak non-sengat."}
              ]},
              {"day": 3, "title": "Hiu Paus Talisayan / Manta Point Sangalaki", "activities": [
                {"time": "06:00", "title": "Berenang Dekat Hiu Paus (Whale Shark)", "description": "Berangkat pagi menuju bagan nelayan melihat hiu paus jinak dari jarak aman."},
                {"time": "11:00", "title": "Pulau Sangalaki & Gosong Pasir Gusung", "description": "Snorkeling manta dan berfoto di hamparan pasir timbul tengah laut."}
              ]},
              {"day": 4, "title": "Kembali ke Tanjung Batu & Bandara Berau", "activities": [
                {"time": "08:00", "title": "Sarapan & Check-out Penginapan", "description": "Speedboat kembali menuju Tanjung Batu lalu pengantaran ke Bandara BEJ."}
              ]}
            ]'::JSONB,
            ARRAY['Transportasi Darat Berau - Tanjung Batu PP', 'Speedboat Carter Kepulauan Derawan 4 Hari', 'Penginapan Water Cottage AC 3 Malam', 'Makan 9x Menu Laut & Tropis', 'Tiket Masuk Pulau Kakaban, Maratua, Sangalaki', 'Alat Snorkeling Lengkap & Dokumentasi Drone'],
            ARRAY['Tiket Pesawat Menuju Berau (BEJ)', 'Sewa Alat Selam Tabung (Scuba opsional)', 'Pengeluaran Pribadi'],
            'Pembatalan hingga H-7 dikembalikan 50%. Reschedule maksimal H-5.',
            '/images/trips/derawan-maratua.jpg',
            ARRAY['/images/trips/derawan-maratua.jpg', '/images/trips/karimunjawa-snorkeling.jpg', '/images/trips/labuan-bajo-padar.jpg', '/images/trips/nusa-penida-kelingking.jpg'],
            TRUE, NULL
        )
    ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        itinerary = EXCLUDED.itinerary,
        facilities_included = EXCLUDED.facilities_included,
        facilities_excluded = EXCLUDED.facilities_excluded,
        cancellation_policy = EXCLUDED.cancellation_policy,
        thumbnail_url = EXCLUDED.thumbnail_url,
        gallery_urls = EXCLUDED.gallery_urls,
        is_published = TRUE,
        deleted_at = NULL;

    -- ==========================================================================
    -- 5. Active Future Trip Schedules (3-4 Upcoming Dates per Package)
    --    Includes SOLD_OUT, Urgent (<= 3 left), and Open Batches
    -- ==========================================================================
    INSERT INTO trip_schedules (
        id, package_id, departure_date, return_date, total_quota, reserved_quota, booked_quota, price_per_pax, status
    ) VALUES
        -- 1. Merapi (3 schedules; v_b1 PAID 2 pax included in booked_quota=9)
        (v_s1_1, v_p1, CURRENT_DATE + INTERVAL '4 day', CURRENT_DATE + INTERVAL '4 day', 12, 0, 9, 350000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333102', v_p1, CURRENT_DATE + INTERVAL '11 day', CURRENT_DATE + INTERVAL '11 day', 12, 0, 12, 350000.00, 'SOLD_OUT'),
        ('33333333-3333-3333-3333-333333333103', v_p1, CURRENT_DATE + INTERVAL '18 day', CURRENT_DATE + INTERVAL '18 day', 12, 0, 3, 350000.00, 'OPEN'),

        -- 2. Bromo (3 schedules; v_b2 UNPAID 1 pax -> reserved_quota=1)
        (v_s2_1, v_p2, CURRENT_DATE + INTERVAL '3 day', CURRENT_DATE + INTERVAL '3 day', 12, 1, 9, 450000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333202', v_p2, CURRENT_DATE + INTERVAL '10 day', CURRENT_DATE + INTERVAL '10 day', 12, 0, 4, 450000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333203', v_p2, CURRENT_DATE + INTERVAL '17 day', CURRENT_DATE + INTERVAL '17 day', 12, 0, 12, 475000.00, 'SOLD_OUT'),

        -- 3. Labuan Bajo (3 schedules; v_b3 PAID 2 pax included in booked_quota=13)
        (v_s3_1, v_p3, CURRENT_DATE + INTERVAL '6 day', CURRENT_DATE + INTERVAL '8 day', 16, 0, 13, 2850000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333302', v_p3, CURRENT_DATE + INTERVAL '13 day', CURRENT_DATE + INTERVAL '15 day', 16, 0, 6, 2850000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333303', v_p3, CURRENT_DATE + INTERVAL '20 day', CURRENT_DATE + INTERVAL '22 day', 16, 0, 2, 2950000.00, 'OPEN'),

        -- 4. Kawah Ijen (3 schedules)
        ('33333333-3333-3333-3333-333333333361', v_p4, CURRENT_DATE + INTERVAL '5 day', CURRENT_DATE + INTERVAL '5 day', 18, 0, 15, 385000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333402', v_p4, CURRENT_DATE + INTERVAL '12 day', CURRENT_DATE + INTERVAL '12 day', 18, 0, 6, 385000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333403', v_p4, CURRENT_DATE + INTERVAL '19 day', CURRENT_DATE + INTERVAL '19 day', 18, 0, 0, 385000.00, 'OPEN'),

        -- 5. Dieng (3 schedules)
        ('33333333-3333-3333-3333-333333333371', v_p5, CURRENT_DATE + INTERVAL '7 day', CURRENT_DATE + INTERVAL '8 day', 15, 0, 12, 695000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333502', v_p5, CURRENT_DATE + INTERVAL '14 day', CURRENT_DATE + INTERVAL '15 day', 15, 0, 5, 695000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333503', v_p5, CURRENT_DATE + INTERVAL '21 day', CURRENT_DATE + INTERVAL '22 day', 15, 0, 15, 725000.00, 'SOLD_OUT'),

        -- 6. Borobudur (3 schedules)
        ('33333333-3333-3333-3333-333333333381', v_p6, CURRENT_DATE + INTERVAL '5 day', CURRENT_DATE + INTERVAL '5 day', 10, 0, 4, 675000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333602', v_p6, CURRENT_DATE + INTERVAL '9 day', CURRENT_DATE + INTERVAL '9 day', 10, 0, 2, 675000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333603', v_p6, CURRENT_DATE + INTERVAL '16 day', CURRENT_DATE + INTERVAL '16 day', 10, 0, 0, 675000.00, 'OPEN'),

        -- 7. Karimunjawa (3 schedules)
        ('33333333-3333-3333-3333-333333333391', v_p7, CURRENT_DATE + INTERVAL '8 day', CURRENT_DATE + INTERVAL '10 day', 20, 0, 17, 1290000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333702', v_p7, CURRENT_DATE + INTERVAL '15 day', CURRENT_DATE + INTERVAL '17 day', 20, 0, 8, 1290000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333703', v_p7, CURRENT_DATE + INTERVAL '22 day', CURRENT_DATE + INTERVAL '24 day', 20, 0, 4, 1290000.00, 'OPEN'),

        -- 8. Derawan (3 schedules)
        ('33333333-3333-3333-3333-333333333399', v_p8, CURRENT_DATE + INTERVAL '9 day', CURRENT_DATE + INTERVAL '12 day', 16, 0, 10, 2450000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333802', v_p8, CURRENT_DATE + INTERVAL '16 day', CURRENT_DATE + INTERVAL '19 day', 16, 0, 4, 2450000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333803', v_p8, CURRENT_DATE + INTERVAL '23 day', CURRENT_DATE + INTERVAL '26 day', 16, 0, 2, 2450000.00, 'OPEN'),

        -- 9. Nusa Penida (3 schedules)
        (v_s9_1, v_p9, CURRENT_DATE + INTERVAL '4 day', CURRENT_DATE + INTERVAL '4 day', 14, 0, 12, 425000.00, 'OPEN'),
        ('33333333-3333-3333-3333-3333333339b2', v_p9, CURRENT_DATE + INTERVAL '11 day', CURRENT_DATE + INTERVAL '11 day', 14, 0, 5, 425000.00, 'OPEN'),
        ('33333333-3333-3333-3333-3333333339b3', v_p9, CURRENT_DATE + INTERVAL '18 day', CURRENT_DATE + INTERVAL '18 day', 14, 0, 2, 425000.00, 'OPEN'),

        -- 10. Ubud Heritage (3 schedules)
        ('33333333-3333-3333-3333-333333333a01', v_p10, CURRENT_DATE + INTERVAL '6 day', CURRENT_DATE + INTERVAL '6 day', 10, 0, 3, 520000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333a02', v_p10, CURRENT_DATE + INTERVAL '13 day', CURRENT_DATE + INTERVAL '13 day', 10, 0, 0, 520000.00, 'OPEN'),
        ('33333333-3333-3333-3333-333333333a03', v_p10, CURRENT_DATE + INTERVAL '20 day', CURRENT_DATE + INTERVAL '20 day', 10, 0, 8, 520000.00, 'OPEN')
    ON CONFLICT (id) DO NOTHING;

    -- ==========================================================================
    -- 6. Sample Bookings (PAID, UNPAID/PENDING, EXPIRED) + Payments + E-Tickets
    -- ==========================================================================
    INSERT INTO bookings (
        id, booking_code, order_code, agent_id, schedule_id, customer_id,
        customer_name, customer_email, customer_whatsapp, total_pax,
        price_per_pax, total_amount, platform_fee, agent_payout_amount,
        payment_status, payment_method, payment_reference, payment_expired_at, paid_at, is_manual_entry
    ) VALUES
        -- Booking 1: PAID via QRIS (Customer 1 - Nadia)
        (
            v_b1, 'NSB-20261222-MRPI7A', 'NSB-20261222-MRPI7A', v_a1, v_s1_1, v_cust1_id,
            'Nadia Kusuma Wardani', 'nadia.kusuma@nusabook-demo.id', '085291043312', 2,
            350000.00, 700000.00, 14000.00, 686000.00,
            'PAID', 'QRIS', 'T-QRIS-2026122201', NOW() - INTERVAL '30 minute', NOW() - INTERVAL '45 minute', FALSE
        ),
        -- Booking 2: UNPAID / Pending QRIS (Customer 1 - Nadia)
        (
            v_b2, 'NSB-20261222-BRMO4K', 'NSB-20261222-BRMO4K', v_a2, v_s2_1, v_cust1_id,
            'Nadia Kusuma Wardani', 'nadia.kusuma@nusabook-demo.id', '085291043312', 1,
            450000.00, 450000.00, 9000.00, 441000.00,
            'UNPAID', 'QRIS', 'T-QRIS-2026122202', NOW() + INTERVAL '20 minute', NULL, FALSE
        ),
        -- Booking 3: PAID (Customer 2 - Bagus, Labuan Bajo)
        (
            v_b3, 'NSB-20261222-LBJO9P', 'NSB-20261222-LBJO9P', v_a3, v_s3_1, v_cust2_id,
            'Bagus Setiawan', 'bagus.setiawan@nusabook-demo.id', '081328447719', 2,
            2850000.00, 5700000.00, 114000.00, 5586000.00,
            'PAID', 'QRIS', 'T-QRIS-2026122203', NOW() - INTERVAL '2 hour', NOW() - INTERVAL '3 hour', FALSE
        ),
        -- Booking 4: EXPIRED (Customer 1 - Nadia, Nusa Penida)
        (
            v_b4, 'NSB-20261221-PNDA3X', 'NSB-20261221-PNDA3X', v_a9, v_s9_1, v_cust1_id,
            'Nadia Kusuma Wardani', 'nadia.kusuma@nusabook-demo.id', '085291043312', 2,
            425000.00, 850000.00, 17000.00, 833000.00,
            'EXPIRED', 'QRIS', 'T-QRIS-2026122104', NOW() - INTERVAL '1 day', NULL, FALSE
        )
    ON CONFLICT (id) DO NOTHING;

    -- Payments rows
    INSERT INTO payments (
        id, booking_id, order_code, provider, payment_method, external_id, payment_reference,
        amount, status, expires_at, paid_at
    ) VALUES
        ('66666666-6666-6666-6666-666666666601', v_b1, 'NSB-20261222-MRPI7A', 'tripay', 'QRIS', 'NSB-20261222-MRPI7A', 'T-QRIS-2026122201', 700000, 'PAID', NOW() - INTERVAL '30 minute', NOW() - INTERVAL '45 minute'),
        ('66666666-6666-6666-6666-666666666602', v_b2, 'NSB-20261222-BRMO4K', 'tripay', 'QRIS', 'NSB-20261222-BRMO4K', 'T-QRIS-2026122202', 450000, 'UNPAID', NOW() + INTERVAL '20 minute', NULL),
        ('66666666-6666-6666-6666-666666666603', v_b3, 'NSB-20261222-LBJO9P', 'tripay', 'QRIS', 'NSB-20261222-LBJO9P', 'T-QRIS-2026122203', 5700000, 'PAID', NOW() - INTERVAL '2 hour', NOW() - INTERVAL '3 hour'),
        ('66666666-6666-6666-6666-666666666604', v_b4, 'NSB-20261221-PNDA3X', 'tripay', 'QRIS', 'NSB-20261221-PNDA3X', 'T-QRIS-2026122104', 850000, 'EXPIRED', NOW() - INTERVAL '1 day', NULL)
    ON CONFLICT (id) DO NOTHING;

    -- E-Tickets for PAID Bookings
    INSERT INTO e_tickets (id, booking_id, ticket_code, qr_payload, status, issued_at) VALUES
        ('77777777-7777-7777-7777-777777777701', v_b1, 'ETK-MRPI7A-20261222', 'NUSABOOK|NSB-20261222-MRPI7A|ETK-MRPI7A-20261222', 'ACTIVE', NOW() - INTERVAL '45 minute'),
        ('77777777-7777-7777-7777-777777777702', v_b3, 'ETK-LBJO9P-20261222', 'NUSABOOK|NSB-20261222-LBJO9P|ETK-LBJO9P-20261222', 'ACTIVE', NOW() - INTERVAL '3 hour')
    ON CONFLICT (id) DO NOTHING;

    -- Passenger Manifests
    INSERT INTO booking_passengers (
        id, booking_id, full_name, id_card_number, gender, phone_number, emergency_contact, special_notes, is_checked_in, checked_in_at
    ) VALUES
        ('88888888-8888-8888-8888-888888888801', v_b1, 'Nadia Kusuma Wardani', '3471024805970002', 'FEMALE', '085291043312', 'Ibu Retno (081568901122)', 'Tidak ada pantangan makan', TRUE, NOW() - INTERVAL '20 minute'),
        ('88888888-8888-8888-8888-888888888802', v_b1, 'Raka Aditya Putra', '3471021908950004', 'MALE', '081392004411', 'Nadia (085291043312)', 'Kursi depan Jeep', FALSE, NULL),
        ('88888888-8888-8888-8888-888888888803', v_b2, 'Nadia Kusuma Wardani', '3471024805970002', 'FEMALE', '085291043312', 'Ibu Retno (081568901122)', 'Butuh jaket ukuran M', FALSE, NULL),
        ('88888888-8888-8888-8888-888888888804', v_b3, 'Bagus Setiawan', '3578041103940001', 'MALE', '081328447719', 'Bapak Sutrisno (081234008811)', 'Sepatu ukuran 42 untuk fin', TRUE, NOW() - INTERVAL '15 minute'),
        ('88888888-8888-8888-8888-888888888805', v_b3, 'Sinta Permatasari', '3578045507960003', 'FEMALE', '085732110944', 'Bagus (081328447719)', 'Vegetarian', FALSE, NULL)
    ON CONFLICT (id) DO NOTHING;

    -- Payment Audit Logs
    INSERT INTO payment_logs (id, booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes) VALUES
        ('99999999-9999-9999-9999-999999999901', v_b1, 'NSB-20261222-MRPI7A', 'T-QRIS-2026122201', 'WEBHOOK_PAID', 'tripay', 200, '{"status":"PAID","method":"QRIS","amount":700000}'::jsonb, TRUE, 'Pembayaran QRIS terkonfirmasi otomatis'),
        ('99999999-9999-9999-9999-999999999902', v_b3, 'NSB-20261222-LBJO9P', 'T-QRIS-2026122203', 'WEBHOOK_PAID', 'tripay', 200, '{"status":"PAID","method":"QRIS","amount":5700000}'::jsonb, TRUE, 'Pembayaran QRIS terkonfirmasi otomatis'),
        ('99999999-9999-9999-9999-999999999903', v_b4, 'NSB-20261221-PNDA3X', 'T-QRIS-2026122104', 'CRON_EXPIRED', 'cron_scheduler', 200, '{"expired":true,"released_pax":2}'::jsonb, TRUE, 'Batas bayar QRIS lewat, kuota otomatis dilepas kembali')
    ON CONFLICT (id) DO NOTHING;

    -- Agent Payouts
    INSERT INTO agent_payouts (
        id, agent_id, amount, platform_deduction, net_transferred, status,
        bank_destination_name, bank_destination_account, bank_destination_holder,
        transfer_proof_url, requested_at, processed_at
    ) VALUES
        (
            'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', v_a1, 700000.00, 14000.00, 686000.00,
            'TRANSFERRED', 'BCA', '8820192831', 'Budi Santoso', NULL,
            NOW() - INTERVAL '1 day', NOW() - INTERVAL '12 hour'
        ),
        (
            'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', v_a3, 5700000.00, 114000.00, 5586000.00,
            'REQUESTED', 'BNI', '0889123451', 'PT Flores Bahari Mandiri', NULL,
            NOW() - INTERVAL '2 hour', NULL
        )
    ON CONFLICT (id) DO NOTHING;

    -- ==========================================================================
    -- 7. Travel & QRIS FAQs (trip_faqs)
    -- ==========================================================================
    INSERT INTO trip_faqs (id, package_id, question, answer, sort_order, is_active) VALUES
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', NULL, 'Bagaimana cara membayar paket wisata menggunakan QRIS di Nusabook?', 'Setelah mengisi data peserta di halaman checkout, sistem akan menerbitkan kode QRIS dinamis dengan nominal persis pesanan Anda. Simpan atau pindai kode QRIS melalui m-Banking maupun e-Wallet (GoPay, OVO, DANA, ShopeePay, BCA Mobile, Livin, BRImo) sebelum batas waktu 20 menit berakhir.', 1, TRUE),
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', NULL, 'Mengapa transaksi di atas Rp10.000.000 otomatis dialihkan ke Virtual Account?', 'Sesuai ketentuan Bank Indonesia, batas maksimal per transaksi QRIS adalah Rp10.000.000. Untuk pemesanan rombongan di atas nominal tersebut, Nusabook menyediakan kanal Virtual Account bank resmi agar transaksi tetap lancar tanpa gagal bayar.', 2, TRUE),
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', NULL, 'Apakah kuota kursi langsung terkunci saat saya memilih bayar QRIS?', 'Ya. Nusabook mengunci kursi secara atomik di database saat kode bayar terbit agar tidak terjadi overbooking dengan pemesan lain. Jika pembayaran belum selesai melewati batas waktu, kuota otomatis dilepas kembali.', 3, TRUE),
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb4', NULL, 'Bagaimana jika pembayaran sudah terpotong setelah waktu QRIS kedaluwarsa?', 'Pesanan tetap tercatat aman pada log transaksi kami dan ditandai khusus untuk verifikasi tim admin Nusabook. Hubungi WhatsApp CS dengan menyertakan kode pesanan agar segera diproses konfirmasi kursi atau pengembalian dana penuh.', 4, TRUE),
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb5', NULL, 'Kapan E-Ticket dan koordinasi WhatsApp Group peserta diberikan?', 'E-Ticket ber-QR Code terbit seketika begitu status pembayaran berubah menjadi Lunas (PAID). Informasi titik kumpul, nama pemandu, serta tautan grup koordinasi akan aktif pada halaman E-Ticket Anda.', 5, TRUE),
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb6', NULL, 'Bagaimana kebijakan pembatalan atau ganti tanggal keberangkatan?', 'Ketentuan refund mengikuti kebijakan masing-masing operator (umumnya 100% pada H-7 atau penjadwalan ulang gratis hingga H-3, dan potongan administrasi pada H-2 s/d H-1). Dana Anda disimpan aman dalam rekening Escrow Nusabook sampai perjalanan selesai.', 6, TRUE)
    ON CONFLICT (id) DO UPDATE SET
        question = EXCLUDED.question,
        answer = EXCLUDED.answer,
        sort_order = EXCLUDED.sort_order,
        is_active = TRUE;

    -- ==========================================================================
    -- 8. Authentic Indonesian Traveler Reviews (trip_reviews)
    -- ==========================================================================
    INSERT INTO trip_reviews (id, package_id, customer_id, reviewer_name, reviewer_city, rating, comment, travel_date, is_verified) VALUES
        ('cccccccc-cccc-cccc-cccc-ccccccccccc1', v_p3, v_cust2_id, 'Bagus Setiawan', 'Surabaya', 5, 'Kapal Phinisi bersih, kabin AC dingin, kru kapal sigap banget bantu ambil foto di puncak Padar. E-ticket QRIS juga langsung aktif tanpa ribet.', CURRENT_DATE - INTERVAL '14 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc2', v_p3, NULL, 'Clarissa Wijaya', 'Jakarta Selatan', 5, 'Alhamdulillah dapat jadwal sailing yang terumbu karangnya masih sangat bagus di Manjarite. Makanan di kapal enak dan porsinya melimpah.', CURRENT_DATE - INTERVAL '21 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc3', v_p2, NULL, 'Rizal Fadillah', 'Bandung', 5, 'Driver Jeep sangat hafal spot tenang di Bukit Kingkong jadi tidak berdesakan pas sunrise. Sistem sisa kuota real-time di Nusabook benar-benar akurat.', CURRENT_DATE - INTERVAL '10 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc4', v_p2, NULL, 'Sekar Ayu Larasati', 'Semarang', 5, 'Berangkat pas tengah malam tepat waktu, kopi hangat di Penanjakan menyelamatkan dari dinginnya suhu Bromo. Recommended buat solo traveler.', CURRENT_DATE - INTERVAL '19 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc5', v_p9, NULL, 'Putri Maharani', 'Tangerang', 5, 'Tur Nusa Penida barat dan timur dalam satu hari terasa sangat efisien karena rute diatur rapi. Driver sabar membantu foto di Diamond Beach.', CURRENT_DATE - INTERVAL '12 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc6', v_p6, NULL, 'Hendrik Gunawan', 'Medan', 5, 'Membawa orang tua naik ke struktur Candi Borobudur terasa nyaman sekali dengan mobil privat dan penjelasan pamong budaya yang detail.', CURRENT_DATE - INTERVAL '16 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc7', v_p5, NULL, 'Aditya Nugroho', 'Bekasi', 5, 'Golden sunrise Sikunir cerah banget, homestay bersih ada water heater. Makan Mie Ongklok hangatnya juara setelah turun bukit.', CURRENT_DATE - INTERVAL '25 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc8', v_p7, NULL, 'Melati Kusuma', 'Solo', 5, 'Snorkeling di Menjangan Kecil airnya jernih sekali, BBQ ikan segar di Pulau Cemara jadi momen paling berkesan bareng teman kantor.', CURRENT_DATE - INTERVAL '18 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-ccccccccccc9', v_p4, NULL, 'Fajar Hidayatullah', 'Sidoarjo', 5, 'Masker respirator disediakan dengan baik jadi aman saat turun mendekati Blue Fire Ijen. Lanjut ke Savana Baluran pemandangannya luar biasa.', CURRENT_DATE - INTERVAL '15 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-cccccccccc10', v_p1, v_cust1_id, 'Nadia Kusuma Wardani', 'Yogyakarta', 5, 'Water splash di Kali Kuning seru banget! Proses bayar QRIS cepat dan kode e-ticket langsung dipindai waktu check-in di Kaliurang.', CURRENT_DATE - INTERVAL '9 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-cccccccccc11', v_p10, NULL, 'Anindita Pratiwi', 'Depok', 4, 'Sawah Tegalalang di jam 9 pagi masih sepi dan sejuk. Makan siang di Kintamani pemandangannya langsung menghadap Gunung Batur.', CURRENT_DATE - INTERVAL '11 day', TRUE),
        ('cccccccc-cccc-cccc-cccc-cccccccccc12', v_p8, NULL, 'Kevin Kurniawan', 'Balikpapan', 5, 'Bisa berenang dekat hiu paus di Talisayan dan ubur-ubur Kakaban dalam satu trip terorganisir rapi adalah pengalaman tak terlupakan.', CURRENT_DATE - INTERVAL '28 day', TRUE)
    ON CONFLICT (id) DO NOTHING;

END $$;
