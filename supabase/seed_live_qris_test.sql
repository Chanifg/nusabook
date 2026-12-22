-- Helper SQL untuk Menyiapkan 1 Jadwal Uji Coba Live QRIS Nominal Kecil (Rp 5.000)
-- Jalankan di Supabase SQL Editor HANYA saat ingin melakukan uji live QRIS Rp 5.000.

-- 1. Pastikan ada paket uji nominal kecil milik agent demo pertama yang aktif
INSERT INTO tour_packages (
  id,
  agent_id,
  title,
  slug,
  category,
  duration_days,
  duration_nights,
  destination_city,
  meeting_point,
  description,
  is_published
)
SELECT
  '22222222-2222-2222-2222-222222229999'::uuid,
  id,
  'Uji Transaksi QRIS Live Nusabook (Nominal Kecil)',
  'uji-transaksi-qris-live',
  'open_trip',
  1,
  0,
  'Magelang',
  'Basecamp Nusabook Magelang',
  'Paket khusus verifikasi transaksi live QRIS sebelum peluncuran publik.',
  TRUE
FROM travel_agents
WHERE is_active = TRUE
ORDER BY created_at ASC
LIMIT 1
ON CONFLICT (id) DO UPDATE
SET is_published = TRUE;

-- 2. Buka jadwal berstatus OPEN untuk 7 hari ke depan dengan harga Rp 5.000
INSERT INTO trip_schedules (
  id,
  package_id,
  departure_date,
  return_date,
  total_quota,
  reserved_quota,
  booked_quota,
  price_per_pax,
  status
)
VALUES (
  '33333333-3333-3333-3333-333333339999'::uuid,
  '22222222-2222-2222-2222-222222229999'::uuid,
  (NOW() AT TIME ZONE 'Asia/Jakarta')::date + 7,
  (NOW() AT TIME ZONE 'Asia/Jakarta')::date + 7,
  20,
  0,
  0,
  5000,
  'OPEN'
)
ON CONFLICT (id) DO UPDATE
SET departure_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date + 7,
    return_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date + 7,
    total_quota = 20,
    reserved_quota = 0,
    booked_quota = 0,
    price_per_pax = 5000,
    status = 'OPEN',
    updated_at = NOW();

-- SETELAH UJI LIVE SELESAI, jalankan perintah cleanup di bawah agar paket uji tidak tampil ke publik:
-- UPDATE tour_packages SET is_published = FALSE WHERE id = '22222222-2222-2222-2222-222222229999';
-- UPDATE trip_schedules SET status = 'CLOSED' WHERE id = '33333333-3333-3333-3333-333333339999';
