# Mitra Backoffice Live Data & Navigation Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menghilangkan seluruh data mock pada portal Mitra (`/dashboard/**`), menyambungkan Escrow Payout & Manifes Penumpang ke database Supabase live, memasang tombol Booking Manual, serta mempercepat perpindahan halaman antar-menu Mitra dengan eliminasi query waterfall dan instant loading skeleton.

**Architecture:** Memperkenalkan server context ter-cache per-request (`lib/backoffice/context.ts` menggunakan React `cache()` + `Promise.all`) agar `layout.tsx` dan setiap halaman anak di `app/(backoffice)/dashboard/**` tidak mengulang round-trip `auth.getUser()`, `profiles`, dan `travel_agents` secara sekuensial. Semua halaman Mitra (`dashboard`, `escrow`, `schedules/[id]/manifest`, `profile`) diubah ke kueri Supabase live dengan empty state jujur, serta ditambahkan `app/(backoffice)/dashboard/loading.tsx` agar transisi sidebar langsung merespons instan.

**Tech Stack:** Next.js 15 App Router (React 19, Server Components, `React.cache`), Supabase (`@supabase/ssr`, PostgreSQL RLS), Tailwind CSS, Node.js Test Runner (`tsx --test`).

## Global Constraints

- **Anti-Slop Hard Gates:** Zero karakter em-dash (`—`) di seluruh copy/UI; zero dead link `href="#"` pada navigasi aktif; zero AI marketing buzzwords.
- **Database Integrity:** Seluruh mutasi mematuhi RLS multi-tenant (`owner_id = auth.uid()`), tidak ada fallback data fiktif (seperti `384`, `148500000`, `Pesona Merapi`, `Bambang Pamungkas`, `Anindya Paramitha`, `MOCK_PASSENGERS`, `INITIAL_PAYOUTS`).
- **Existing Test Preservation:** Seluruh 110 test yang ada (`npm test`) harus tetap lolos, termasuk `tests/dev2-backoffice-saas.test.mjs` (boundary `ManualBookingModal.tsx` tidak dimodifikasi, KPI `omzetKotor`, `platformFeeTotal`, `pendapatanBersih` tetap utuh).
- **Dev Server Safety:** Hindari menjalankan `npm run build` saat `next dev` user aktif agar cache `.next` tidak rusak; gunakan `npm test && npx tsc --noEmit` untuk verifikasi per task.

---

## Root Cause Analysis: Kenapa Perpindahan Halaman Mitra Terasa Berat?

1. **Sequential Query Waterfall (7–10 round-trip per klik):**
   - `middleware.ts` memanggil `supabase.auth.getUser()`.
   - `app/(backoffice)/layout.tsx` memanggil `getUser()` → `profiles` → `travel_agents` secara berurutan (3 sequential awaits).
   - Setiap child page (`dashboard/page.tsx`, `packages/page.tsx`, `schedules/page.tsx`, `profile/page.tsx`) kembali memanggil `getUser()` → `profiles` → `travel_agents` → data halaman secara berurutan tanpa React `cache()` dan tanpa `Promise.all()`.
2. **Tidak ada `app/(backoffice)/dashboard/loading.tsx`:**
   - Saat user mengklik menu di sidebar, Next.js menunggu seluruh Server Component selesai fetch data sebelum mengganti layar, tanpa skeleton transisi instan.
3. **Instansiasi Supabase Client berulang di `Sidebar`:**
   - `components/dashboard/sidebar.tsx` memanggil `createClient()` di top-level render body setiap kali re-render, padahal hanya dibutuhkan saat klik logout.

---

## File Structure

- **Create:**
  - `lib/backoffice/context.ts` — Helper `getBackofficeContext()` berbasis React `cache()` (memuat `user`, `profile`, `agent` sekali per request secara paralel).
  - `app/(backoffice)/dashboard/loading.tsx` — Instant skeleton UI untuk seluruh perpindahan sub-halaman `/dashboard/*`.
  - `app/api/payouts/request/route.ts` — Endpoint `POST` terautentikasi untuk pengajuan pencairan dana ke tabel `agent_payouts`.
  - `components/dashboard/manual-booking-trigger.tsx` — Client wrapper ringan untuk membuka `ManualBookingModal` yang sudah ada dari `/dashboard`.
  - `tests/mitra-live-and-perf.test.mjs` — Test verifikasi performa (React `cache()`, `Promise.all`, `loading.tsx`) dan zero-mock pada semua halaman Mitra.
- **Modify:**
  - `app/(backoffice)/layout.tsx` — Gunakan `getBackofficeContext()`.
  - `components/dashboard/sidebar.tsx` — Lazy `createClient()` hanya saat logout, rapikan link duplikat & perbaiki UX navigasi.
  - `components/dashboard/dashboard-shell.tsx` — Tampilkan banner status verifikasi saat `isVerified === false`.
  - `app/(backoffice)/dashboard/page.tsx` — Gunakan `getBackofficeContext()` + `Promise.all()`, hapus seluruh fallback rows fiktif (ganti empty state + CTA), pasang `ManualBookingTrigger`.
  - `app/(backoffice)/dashboard/packages/page.tsx` — Gunakan `getBackofficeContext()`.
  - `app/(backoffice)/dashboard/schedules/page.tsx` — Gunakan `getBackofficeContext()`.
  - `app/(backoffice)/dashboard/profile/page.tsx` & `components/dashboard/profile-form.tsx` — Gunakan `getBackofficeContext()` dan hapus fallback dummy `"Bambang Pamungkas"` / `"8291038491"`.
  - `app/(backoffice)/dashboard/escrow/page.tsx` & `components/dashboard/escrow-view.tsx` — Muat saldo & riwayat `agent_payouts` live dari Supabase, sambungkan form pencairan ke `POST /api/payouts/request`.
  - `app/(backoffice)/dashboard/schedules/[id]/manifest/page.tsx` — Hapus `MOCK_PASSENGERS` & data hardcoded, ganti kueri live `trip_schedules` + `bookings` + `booking_passengers` milik agen.

---

### Task 1: Cached Backoffice Context & Optimasi Kecepatan Navigasi Mitra

**Files:**
- Create: `lib/backoffice/context.ts`
- Create: `app/(backoffice)/dashboard/loading.tsx`
- Modify: `app/(backoffice)/layout.tsx`
- Modify: `app/(backoffice)/dashboard/packages/page.tsx`
- Modify: `app/(backoffice)/dashboard/schedules/page.tsx`
- Modify: `app/(backoffice)/dashboard/profile/page.tsx`
- Modify: `components/dashboard/sidebar.tsx`
- Test: `tests/mitra-live-and-perf.test.mjs`

**Interfaces:**
- Produces: `getBackofficeContext(): Promise<{ supabase, user, profile, agent }>` (di-wrap `React.cache`, otomatis redirect ke `/login` jika belum login dan ke `/account` jika `role === "customer"`).

- [ ] **Step 1: Tulis test yang gagal di `tests/mitra-live-and-perf.test.mjs`**
  Verifikasi keberadaan `lib/backoffice/context.ts` (menggunakan `cache` dan `Promise.all`), `app/(backoffice)/dashboard/loading.tsx`, dan pemakaian `getBackofficeContext` di layout & halaman dashboard.
- [ ] **Step 2: Jalankan `npx tsx --test tests/mitra-live-and-perf.test.mjs`**
  Pastikan FAIL karena file belum dibuat.
- [ ] **Step 3: Implementasi `lib/backoffice/context.ts` dan `app/(backoffice)/dashboard/loading.tsx`**
  - Di `getBackofficeContext()`: panggil `supabase.auth.getUser()`, lalu jalankan query `profiles` dan `travel_agents` secara paralel via `Promise.all()`.
  - Di `dashboard/loading.tsx`: tampilkan skeleton ringan yang sesuai layout kartu & tabel dashboard.
  - Refactor `layout.tsx`, `packages/page.tsx`, `schedules/page.tsx`, `profile/page.tsx` memakai `getBackofficeContext()`.
  - Di `sidebar.tsx`: pindahkan `createClient()` ke dalam `handleLogout` agar tidak diinisialisasi di setiap render.
- [ ] **Step 4: Jalankan test & typecheck**
  Run: `npm test && npx tsc --noEmit`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git commit -m "perf(backoffice): deduplicate auth queries with React cache and add dashboard loading skeleton"`

---

### Task 2: Zero-Mock Dashboard Utama, Banner Verifikasi, & Trigger Booking Manual

**Files:**
- Create: `components/dashboard/manual-booking-trigger.tsx`
- Modify: `app/(backoffice)/dashboard/page.tsx`
- Modify: `components/dashboard/dashboard-shell.tsx`
- Test: `tests/mitra-live-and-perf.test.mjs`

**Interfaces:**
- Consumes: `getBackofficeContext()` dari Task 1, `ManualBookingModal` dari `components/dashboard/ManualBookingModal.tsx` (tanpa mengubah `ManualBookingModal.tsx` agar `Dev2-BOUNDARY-01` tetap hijau).

- [ ] **Step 1: Tambah test di `tests/mitra-live-and-perf.test.mjs`**
  Pastikan `app/(backoffice)/dashboard/page.tsx` menggunakan `Promise.all`, tidak mengandung fallback `"Anindya Paramitha"` / `"NB-BTM-20261018-0842"`, dan `dashboard-shell.tsx` menampilkan informasi status verifikasi saat `!isVerified`.
- [ ] **Step 2: Jalankan test dan pastikan FAIL.**
- [ ] **Step 3: Implementasi perubahan**
  - Paralelkan query `bookings` (metrics + recent) dan `tour_packages` dengan `Promise.all()`.
  - Ganti seluruh *Stitch fallback rows* pada `upcomingSchedules.length === 0` dan `recentBookings.length === 0` dengan empty state informatif + CTA ke `/dashboard/packages/new` dan `/dashboard/schedules`.
  - Tambahkan banner status *"Menunggu Verifikasi Super Admin"* di `dashboard-shell.tsx` ketika `isVerified === false`.
  - Pasang `ManualBookingTrigger` di toolbar cepat `/dashboard` yang membuka `ManualBookingModal` dengan daftar jadwal aktif milik agen.
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS (termasuk seluruh test `dev2-backoffice-saas.test.mjs`).
- [ ] **Step 5: Commit**
  `git commit -m "feat(dashboard): remove mock fallback rows, add verification banner, and wire manual booking modal"`

---

### Task 3: Live Escrow Vault & Pengajuan Payout Terhubung ke Super Admin

**Files:**
- Create: `app/api/payouts/request/route.ts`
- Modify: `app/(backoffice)/dashboard/escrow/page.tsx`
- Modify: `components/dashboard/escrow-view.tsx`
- Test: `tests/mitra-live-and-perf.test.mjs`

**Interfaces:**
- Produces: `POST /api/payouts/request` menerima `{ amount: number, notes?: string }`, memverifikasi sesi `agent_owner`, menghitung saldo tersedia (`SUM(bookings.agent_payout_amount WHERE payment_status='PAID') - SUM(agent_payouts.amount WHERE status IN ('REQUESTED','APPROVED','TRANSFERRED'))`), lalu insert ke `agent_payouts` dengan `status: 'REQUESTED'`.

- [ ] **Step 1: Tambah test di `tests/mitra-live-and-perf.test.mjs`**
  Pastikan `app/api/payouts/request/route.ts` ada dan menulis ke `agent_payouts`, serta `escrow-view.tsx` & `escrow/page.tsx` tidak mengandung `INITIAL_PAYOUTS` maupun `"Pesona Merapi Tour & Travel"` hardcoded.
- [ ] **Step 2: Jalankan test dan pastikan FAIL.**
- [ ] **Step 3: Implementasi live Escrow & API Payout Request**
  - Buat `app/api/payouts/request/route.ts`.
  - Di `app/(backoffice)/dashboard/escrow/page.tsx`: gunakan `getBackofficeContext()` dan `Promise.all` untuk memuat `bookings` (`PAID`) serta `agent_payouts` milik agen.
  - Di `components/dashboard/escrow-view.tsx`: terima props `businessName`, `bankInfo`, `saldoTertahan`, `saldoSiapCair`, `totalDitransfer`, dan `initialPayouts`; sambungkan submit form ke `POST /api/payouts/request` dan tampilkan empty state jika belum ada riwayat pencairan.
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git commit -m "feat(escrow): connect partner escrow vault and payout requests to live Supabase"`

---

### Task 4: Live Manifes Penumpang & Bersihkan Default Profil

**Files:**
- Modify: `app/(backoffice)/dashboard/schedules/[id]/manifest/page.tsx`
- Modify: `components/dashboard/profile-form.tsx`
- Test: `tests/mitra-live-and-perf.test.mjs`

**Interfaces:**
- Consumes: `getBackofficeContext()` dari Task 1, `PassengerTable`, `BroadcastModal`, `PrintButton`.

- [ ] **Step 1: Tambah test di `tests/mitra-live-and-perf.test.mjs`**
  Pastikan `manifest/page.tsx` tidak mengandung `MOCK_PASSENGERS` / `"Nusantara Tour & Travel"`, dan `profile-form.tsx` tidak mengandung `"Bambang Pamungkas"` / `"8291038491"`.
- [ ] **Step 2: Jalankan test dan pastikan FAIL.**
- [ ] **Step 3: Implementasi kueri live Manifes & pembersihan ProfileForm**
  - Di `manifest/page.tsx`: gunakan `getBackofficeContext()`, query `trip_schedules` join `tour_packages` (validasi milik `agent.id`, jika tidak ditemukan panggil `notFound()`), lalu query `bookings` (`PAID`) join `booking_passengers` untuk menghasilkan daftar peserta riil.
  - Di `profile-form.tsx`: ganti fallback default `"Bambang Pamungkas"` dan `"8291038491"` menjadi string kosong `""`.
- [ ] **Step 4: Jalankan `npm test && npx tsc --noEmit`**
  Expected: PASS (termasuk seluruh test `manifest-*.test.mjs` dan `dev2-backoffice-saas.test.mjs`).
- [ ] **Step 5: Commit**
  `git commit -m "feat(manifest): replace mock passengers with live Supabase queries and clean profile defaults"`
