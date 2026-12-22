# Manual Transfer (QRIS & Bank) + Super Admin Payment Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengaktifkan alur pembayaran production awal menggunakan transfer ke QRIS statis atau rekening bank platform Nusabook dengan kode unik 3 digit, unggah bukti transfer oleh wisatawan, status `WAITING_VERIFICATION` yang kebal timeout cron, dan validasi (Approve/Reject) oleh Super Admin yang otomatis mengonfirmasi kuota serta menerbitkan E-Ticket.

**Architecture:** Menambahkan nilai enum `WAITING_VERIFICATION` pada `booking_status` dan kolom bukti/verifikasi pembayaran pada tabel `bookings` beserta bucket Supabase Storage `payment-proofs`. Saat booking dibuat, sistem menghasilkan kode unik 3 digit (`payable_amount = total_amount + unique_code`) sementara perhitungan komisi 2% dan hak mitra 98% tetap berbasis `total_amount`. Wisatawan mengunggah bukti transfer melalui `POST /api/bookings/[bookingCode]/proof` sehingga status berpindah ke `WAITING_VERIFICATION` (aman dari `expire-bookings`). Super Admin memverifikasi mutasi pada `/admin?tab=transactions` lewat `POST /api/admin/bookings/[id]/verify-payment` yang mengeksekusi RPC `confirm_trip_quota` (jika disetujui) atau `release_trip_quota` / minta unggah ulang (jika ditolak).

**Tech Stack:** Next.js 15 App Router, TypeScript Strict Mode, Supabase (PostgreSQL, Storage, RPC `confirm_trip_quota` & `release_trip_quota`), Tailwind CSS, Node.js Test Runner (`tsx --test`).

## Global Constraints

- **Anti-Slop Hard Gates:** Zero karakter em-dash (`—`), zero dead link `href="#"`, zero klaim/angka fiktif, dan pesan SLA verifikasi harus jujur sesuai jam operasional.
- **Escrow & Accounting Integrity:** `platform_fee` (2%) dan `agent_payout_amount` (98%) dihitung dari `total_amount` (harga tiket murni), bukan dari `unique_code`.
- **Concurrency & Idempotency:** Approve pembayaran hanya boleh mengeksekusi `confirm_trip_quota` sekali (menolak jika status sudah `PAID`, `EXPIRED`, atau `CANCELLED`). Cron `expire-bookings` hanya meng-expire status `UNPAID`, tidak pernah meng-expire `WAITING_VERIFICATION`.
- **Security:** Upload bukti transfer memvalidasi tipe file (`image/jpeg`, `image/png`, `image/webp`, max 5 MB). Endpoint verifikasi admin wajib diproteksi `requireSuperAdmin()` di server.
- **Existing Tests:** Seluruh 114 test yang ada (`npm test`) harus tetap lolos tanpa regresi.

---

## File Structure

- **Create:**
  - `supabase/migrations/20261222000001_manual_payment_verification.sql` — Tambah enum `WAITING_VERIFICATION`, kolom bukti/kode unik/verifikasi pada `bookings`, index status, dan bucket Storage `payment-proofs`.
  - `lib/payment/platform-accounts.ts` — Konfigurasi rekening bank & QRIS statis platform (dari env vars) serta helper `generateUniqueCode()` (101–999) dan kalkulasi `payableAmount`.
  - `app/api/bookings/[bookingCode]/proof/route.ts` — Endpoint `POST` multipart/JSON untuk unggah bukti transfer ke Supabase Storage, ubah status ke `WAITING_VERIFICATION`, dan kirim notifikasi alert ke Super Admin.
  - `app/api/admin/bookings/[id]/verify-payment/route.ts` — Endpoint `POST` terproteksi `requireSuperAdmin()` dengan aksi `approve` (`PAID` + `confirm_trip_quota` + notifikasi E-Ticket), `request_reupload` (kembali `UNPAID` + perpanjang TTL 20 menit + catatan alasan), atau `reject_cancel` (`CANCELLED` + `release_trip_quota`).
  - `tests/manual-payment-verification.test.mjs` — Unit & integration tests untuk kode unik, migrasi SQL, upload proof guard, dan admin verification flow.
- **Modify:**
  - `types/database.types.ts` — Tambah `'WAITING_VERIFICATION'` pada `BookingStatus` dan kolom baru pada `bookings`.
  - `lib/payment/manual-transfer.ts` — Gunakan konfigurasi `platform-accounts.ts` (QRIS + Rekening Bank) dan tampilkan nominal persis termasuk kode unik.
  - `app/api/bookings/route.ts` — Generate `unique_code` (101–999) dan simpan `payable_amount` saat booking dibuat.
  - `app/bookings/[bookingCode]/payment/page.tsx` — Tampilkan QRIS statis + nomor rekening platform + nominal persis (dengan highlight 3 digit terakhir), form unggah bukti transfer, serta tampilan status `WAITING_VERIFICATION` & alasan penolakan jika diminta unggah ulang.
  - `lib/admin/auth.ts` & `components/admin/admin-console-client.tsx` — Muat `uniqueCode`, `payableAmount`, `paymentProofUrl`, `paymentRejectionReason` pada tab `transactions`, tambahkan filter `WAITING_VERIFICATION`, modal pratinjau bukti transfer, serta tombol **Setujui (PAID)**, **Minta Upload Ulang**, dan **Tolak & Batalkan**.
  - `.env.example` — Dokumentasikan env vars rekening bank & QRIS platform serta kontak alert admin.

---

### Task 1: Migrasi Database, Storage Bucket, & TypeScript Types

**Files:**
- Create: `supabase/migrations/20261222000001_manual_payment_verification.sql`
- Modify: `types/database.types.ts`
- Test: `tests/manual-payment-verification.test.mjs`

**Interfaces:**
- Produces: Enum `booking_status` mencakup `'WAITING_VERIFICATION'`; tabel `bookings` memiliki `unique_code`, `payable_amount`, `payment_proof_url`, `payment_proof_uploaded_at`, `payment_verified_by`, `payment_verified_at`, `payment_rejection_reason`; bucket Storage `payment-proofs`.

- [ ] **Step 1: Tulis test gagal di `tests/manual-payment-verification.test.mjs`**
  Verifikasi keberadaan migrasi `20261222000001_manual_payment_verification.sql` (berisi `WAITING_VERIFICATION`, `unique_code`, `payable_amount`, `payment_proof_url`, `payment-proofs`) dan `types/database.types.ts` memuat `WAITING_VERIFICATION`.
- [ ] **Step 2: Jalankan `npx tsx --test tests/manual-payment-verification.test.mjs`**
  Expected: FAIL.
- [ ] **Step 3: Buat file migrasi SQL & perbarui `types/database.types.ts`**
  - Pastikan semua perintah SQL idempotent (`ADD VALUE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `ON CONFLICT DO NOTHING` untuk bucket).
  - Terapkan migrasi ke database Supabase lokal (`docker exec supabase_db_Nusabook psql ...`).
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git commit -m "feat(db): add WAITING_VERIFICATION status, unique code, and payment proof schema"`

---

### Task 2: Konfigurasi Rekening/QRIS Platform & Kode Unik 3 Digit di Booking API

**Files:**
- Create: `lib/payment/platform-accounts.ts`
- Modify: `lib/payment/manual-transfer.ts`
- Modify: `app/api/bookings/route.ts`
- Modify: `.env.example`
- Test: `tests/manual-payment-verification.test.mjs`

**Interfaces:**
- Produces:
  - `getPlatformPaymentAccounts(): { qris: { merchantName, nmid, imageUrl }, banks: Array<{ bankName, accountNumber, accountName }> }`
  - `generateUniqueCode(): number` (integer 101–999)
  - `calculatePayableAmount(totalAmount: number, uniqueCode: number): number`

- [ ] **Step 1: Tambah unit test di `tests/manual-payment-verification.test.mjs`**
  Uji `generateUniqueCode()` selalu berada di rentang `101..999`, `calculatePayableAmount(250000, 147) === 250147`, dan `getPlatformPaymentAccounts()` mengembalikan QRIS & minimal 1 rekening bank.
- [ ] **Step 2: Jalankan test dan pastikan FAIL.**
- [ ] **Step 3: Implementasi `platform-accounts.ts`, perbarui `manual-transfer.ts` dan `POST /api/bookings`**
  - Di `POST /api/bookings`: generate `uniqueCode`, simpan `unique_code` dan `payable_amount = totalAmount + uniqueCode`, kembalikan `uniqueCode` dan `payableAmount` pada JSON response.
  - Pertahankan `platform_fee = Math.round(totalAmount * 0.02)` dan `agent_payout_amount = totalAmount - platform_fee`.
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS (termasuk `tests/payment-adapters.test.mjs` dan `tests/booking-flow.test.mjs`).
- [ ] **Step 5: Commit**
  `git commit -m "feat(payment): add platform QRIS/bank config and 3-digit unique code on booking"`

---

### Task 3: Endpoint Upload Bukti Transfer & UI Halaman Pembayaran Wisatawan

**Files:**
- Create: `app/api/bookings/[bookingCode]/proof/route.ts`
- Modify: `app/bookings/[bookingCode]/payment/page.tsx`
- Test: `tests/manual-payment-verification.test.mjs`

**Interfaces:**
- Produces: `POST /api/bookings/[bookingCode]/proof` menerima `FormData` (`file`: gambar bukti transfer max 5 MB, `paymentMethod`: `'QRIS_MANUAL' | 'BANK_TRANSFER'`, `senderName` opsional), mengunggah file ke Storage bucket `payment-proofs`, memperbarui `bookings` (`payment_status = 'WAITING_VERIFICATION'`, `payment_proof_url`, `payment_proof_uploaded_at`, `payment_rejection_reason = null`), dan mengirim notifikasi alert ke Super Admin via `getNotificationProvider()`.

- [ ] **Step 1: Tambah test di `tests/manual-payment-verification.test.mjs`**
  Verifikasi keberadaan `app/api/bookings/[bookingCode]/proof/route.ts`, validasi ukuran/MIME gambar, pembaruan status ke `WAITING_VERIFICATION`, dan UI upload bukti di `app/bookings/[bookingCode]/payment/page.tsx`.
- [ ] **Step 2: Jalankan test dan pastikan FAIL.**
- [ ] **Step 3: Implementasi API upload bukti & perbarui halaman pembayaran**
  - Di halaman `/bookings/[bookingCode]/payment`:
    - Tampilkan 2 pilihan metode utama yang jelas: **QRIS Nusabook** (gambar QRIS statis + tombol unduh/perbesar) dan **Transfer Rekening Bank** (nomor rekening + tombol salin).
    - Tampilkan nominal persis dengan sorotan 3 digit kode unik + tombol salin nominal.
    - Tampilkan form unggah bukti transfer (preview gambar sebelum kirim).
    - Jika status `WAITING_VERIFICATION`: hentikan countdown 20 menit, tampilkan banner *"Bukti transfer diterima. Sedang diverifikasi admin (estimasi 5-15 menit pada jam operasional 08.00-21.00 WIB)"* + auto-polling tiap 10 detik untuk redirect otomatis ke E-Ticket begitu status menjadi `PAID`.
    - Jika ada `payment_rejection_reason` dan status kembali `UNPAID`: tampilkan alasan penolakan dengan jelas agar wisatawan bisa mengunggah ulang bukti yang benar.
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS (termasuk `tests/dev1-paket3-payment.test.mjs`).
- [ ] **Step 5: Commit**
  `git commit -m "feat(payment): add payment proof upload API and WAITING_VERIFICATION UI flow"`

---

### Task 4: Endpoint Validasi Pembayaran Super Admin & Konfirmasi Kuota

**Files:**
- Create: `app/api/admin/bookings/[id]/verify-payment/route.ts`
- Test: `tests/manual-payment-verification.test.mjs`

**Interfaces:**
- Consumes: `requireSuperAdmin()`, `createAdminServiceClient()` dari `lib/admin/auth.ts`, `getNotificationProvider()` dari `lib/notifications/index.ts`, RPC `confirm_trip_quota` & `release_trip_quota`.
- Produces: `POST /api/admin/bookings/[id]/verify-payment` menerima `{ action: "approve" | "request_reupload" | "reject_cancel", reason?: string }`.

- [ ] **Step 1: Tambah test di `tests/manual-payment-verification.test.mjs`**
  Verifikasi endpoint menggunakan `requireSuperAdmin()`, memanggil `confirm_trip_quota` saat `approve`, memanggil `release_trip_quota` saat `reject_cancel`, dan menolak mutasi ulang pada booking yang sudah `PAID`/`CANCELLED`/`EXPIRED`.
- [ ] **Step 2: Jalankan test dan pastikan FAIL.**
- [ ] **Step 3: Implementasi `app/api/admin/bookings/[id]/verify-payment/route.ts`**
  - `approve`: update `payment_status = 'PAID'`, `paid_at = NOW()`, `payment_verified_by = auth.userId`, `payment_verified_at = NOW()`, panggil `confirm_trip_quota(schedule_id, total_pax)`, lalu kirim notifikasi E-Ticket ke `customer_whatsapp`/`customer_email`.
  - `request_reupload`: update `payment_status = 'UNPAID'`, perpanjang `payment_expired_at` (+20 menit dari sekarang), simpan `payment_rejection_reason`, tanpa melepas kuota dulu.
  - `reject_cancel`: update `payment_status = 'CANCELLED'`, simpan `payment_rejection_reason`, panggil `release_trip_quota(schedule_id, total_pax)`.
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git commit -m "feat(admin): add Super Admin payment verification API with atomic quota confirmation"`

---

### Task 5: Antarmuka Validasi Bukti Transfer di Super Admin Console (`/admin?tab=transactions`)

**Files:**
- Modify: `lib/admin/auth.ts`
- Modify: `components/admin/admin-shell.tsx`
- Modify: `components/admin/admin-console-client.tsx`
- Modify: `app/(admin)/layout.tsx`
- Test: `tests/manual-payment-verification.test.mjs`

**Interfaces:**
- Consumes: `POST /api/admin/bookings/[id]/verify-payment`, `loadAdminDashboardData()`.

- [ ] **Step 1: Tambah test di `tests/manual-payment-verification.test.mjs`**
  Verifikasi `AdminConsoleClient` mendukung filter `WAITING_VERIFICATION`, menampilkan modal pratinjau bukti transfer, dan memanggil `/api/admin/bookings/.../verify-payment`.
- [ ] **Step 2: Jalankan test dan pastikan FAIL.**
- [ ] **Step 3: Implementasi UI validasi pembayaran di Super Admin**
  - Perluas `AdminBookingRecord` di `lib/admin/auth.ts` dengan `uniqueCode`, `payableAmount`, `paymentProofUrl`, `paymentProofUploadedAt`, `paymentRejectionReason`, serta `pendingPaymentCount` di `metrics`.
  - Tampilkan badge jumlah antrean `WAITING_VERIFICATION` pada menu **Manajemen Transaksi** di `AdminShell` dan di popover notifikasi header.
  - Di tab **Manajemen Transaksi** (`AdminConsoleClient`):
    - Tambahkan filter tab `WAITING_VERIFICATION` (prioritas pertama setelah `Semua`).
    - Tampilkan nominal persis (`payableAmount` + sorotan 3 digit kode unik) dan tombol **Periksa Bukti**.
    - Modal inspeksi menampilkan foto bukti transfer berukuran jelas, detail booking, input catatan/alasan, serta 3 aksi tegas: **Setujui (PAID)**, **Minta Upload Ulang**, dan **Tolak & Batalkan**.
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS (seluruh test hijau, zero Anti-Slop violations).
- [ ] **Step 5: Commit**
  `git commit -m "feat(admin): add payment proof inspection modal and approval queue in Super Admin console"`
