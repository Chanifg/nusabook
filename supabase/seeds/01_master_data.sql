-- =============================================================================
-- Master Seeder (Production Safe - Idempotent)
-- Promotes designated operator/superadmin profiles and seeds default QRIS/Travel FAQs.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Promote existing auth user to superadmin if email matches Nusabook official ops
UPDATE profiles p
SET role = 'superadmin',
    updated_at = NOW()
FROM auth.users u
WHERE u.id = p.id
  AND u.email IN ('idnusabook@gmail.com', 'admin@nusabook.id')
  AND p.role <> 'superadmin';

-- Seed global travel & QRIS FAQs when trip_faqs table exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'trip_faqs') THEN
    INSERT INTO trip_faqs (id, package_id, question, answer, sort_order, is_active) VALUES
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', NULL, 'Bagaimana cara membayar paket wisata menggunakan QRIS di Nusabook?', 'Setelah mengisi data peserta di halaman checkout, sistem akan menerbitkan kode QRIS dinamis dengan nominal persis pesanan Anda. Simpan atau pindai kode QRIS melalui m-Banking maupun e-Wallet sebelum batas waktu 20 menit berakhir.', 1, TRUE),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', NULL, 'Mengapa transaksi di atas Rp10.000.000 otomatis dialihkan ke Virtual Account?', 'Sesuai ketentuan Bank Indonesia, batas maksimal per transaksi QRIS adalah Rp10.000.000. Untuk pemesanan rombongan di atas nominal tersebut, Nusabook menyediakan kanal Virtual Account bank resmi agar transaksi tetap lancar tanpa gagal bayar.', 2, TRUE),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', NULL, 'Apakah kuota kursi langsung terkunci saat saya memilih bayar QRIS?', 'Ya. Nusabook mengunci kursi secara atomik di database saat kode bayar terbit agar tidak terjadi overbooking dengan pemesan lain. Jika pembayaran belum selesai melewati batas waktu, kuota otomatis dilepas kembali.', 3, TRUE),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb4', NULL, 'Bagaimana jika pembayaran sudah terpotong setelah waktu QRIS kedaluwarsa?', 'Pesanan tetap tercatat aman pada log transaksi kami dan ditandai khusus untuk verifikasi tim admin Nusabook. Hubungi WhatsApp CS dengan menyertakan kode pesanan agar segera diproses konfirmasi kursi atau pengembalian dana penuh.', 4, TRUE),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb5', NULL, 'Kapan E-Ticket dan koordinasi WhatsApp Group peserta diberikan?', 'E-Ticket ber-QR Code terbit seketika begitu status pembayaran berubah menjadi Lunas (PAID). Informasi titik kumpul, nama pemandu, serta tautan grup koordinasi akan aktif pada halaman E-Ticket Anda.', 5, TRUE),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb6', NULL, 'Bagaimana kebijakan pembatalan atau ganti tanggal keberangkatan?', 'Ketentuan refund mengikuti kebijakan masing-masing operator (umumnya 100% pada H-7 atau penjadwalan ulang gratis hingga H-3). Dana Anda disimpan aman dalam rekening Escrow Nusabook sampai perjalanan selesai.', 6, TRUE)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
