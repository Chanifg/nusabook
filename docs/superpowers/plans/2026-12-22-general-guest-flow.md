# General Guest Flow (Traveloka-Style) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merombak performa, navigasi, pencarian, fitur Cek Pesanan, dan alur transaksi 3-langkah pada seluruh halaman publik Tanpa Login (General) Nusabook agar cepat (<200 ms respons visual) dan mulus ala Traveloka tanpa merusak modul tim lain.

**Architecture:** Menggunakan klien pembacaan publik bebas `cookies()` (`lib/supabase/public.ts`) dengan deduplikasi `React.cache()` dan `initialCatalog` dari Server Component untuk memangkas latensi SSR, dilengkapi endpoint verifikasi tamu `POST /api/bookings/retrieve` berbasis pencocokan kontak + token HMAC, serta komponen modular terisolasi (`BookingRetrieveModal`, `BookingStepper`, `CountdownTimer`).

**Tech Stack:** Next.js 15 App Router, TypeScript, Tailwind CSS (Canonical Stitch Tokens), Supabase PostgreSQL, Node.js Test Runner (`tsx --test`).

**Spec:** `docs/superpowers/specs/2026-12-22-general-guest-flow-design.md`

## Global Constraints
- Nol karakter *em-dash* (`\u2014`) di seluruh file `app/`, `components/`, dan `lib/` (`antislop` R-02).
- Nol URL Unsplash, Google AIDA, Lorem ipsum, nomor dummy `081234567890`, atau `href="#"` mati.
- Tidak menyentuh file milik tim lain di `app/(auth)/`, `app/account/`, `app/(backoffice)/`, dan `app/(admin)/`.
- Seluruh 175 pengujian eksisting ditambah pengujian baru wajib lulus (`npm test` dan `npm run build`).

---

### Task 1: Server Performance, Public Read Cache, & Instant Loading Skeletons

**Files:**
- Create: `lib/supabase/public.ts`
- Create: `lib/catalog-query.ts`
- Create: `app/icon.tsx`
- Create: `app/(storefront)/[slug]/loading.tsx`
- Create: `app/(storefront)/[slug]/packages/[packageSlug]/loading.tsx`
- Create: `app/(storefront)/[slug]/booking/loading.tsx`
- Create: `app/bookings/[bookingCode]/loading.tsx`
- Modify: `package.json`
- Modify: `app/layout.tsx`
- Modify: `app/api/packages/quota/route.ts`
- Modify: `app/(storefront)/[slug]/page.tsx`
- Modify: `app/(storefront)/[slug]/packages/[packageSlug]/page.tsx`
- Test: `tests/general-guest-flow.test.mjs`

- [ ] **Step 1: Write failing tests for public read client, loading skeletons, and icon**
- [ ] **Step 2: Implement cookie-free `createPublicReadClient`, shared `fetchPublicCatalog`, deduplicated storefront/package detail queries, `app/icon.tsx`, slim Material Symbols font link, `--turbopack` dev script, and 4 public `loading.tsx` boundaries**
- [ ] **Step 3: Verify tests pass**

### Task 2: Traveloka-Style Guest Booking Retrieval (`POST /api/bookings/retrieve` & Modal)

**Files:**
- Create: `app/api/bookings/retrieve/route.ts`
- Create: `components/marketplace/booking-retrieve-modal.tsx`
- Test: `tests/general-guest-flow.test.mjs`

- [ ] **Step 1: Write failing tests for contact normalization, verification, and HMAC token issuance**
- [ ] **Step 2: Implement `POST /api/bookings/retrieve` and accessible `<BookingRetrieveModal />`**
- [ ] **Step 3: Verify tests pass**

### Task 3: Home / Explore Guest Navbar, Live Filters, WIB Calendar Fix, & SSR Initial Catalog

**Files:**
- Modify: `app/page.tsx`
- Modify: `app/explore/page.tsx`
- Modify: `app/(storefront)/[slug]/page.tsx`
- Modify: `app/(storefront)/[slug]/packages/[packageSlug]/package-detail-view.tsx`
- Test: `tests/general-guest-flow.test.mjs`

- [ ] **Step 1: Write failing tests for guest navbar, WIB date filter, Cari Kuota action, and pax query propagation**
- [ ] **Step 2: Update `app/page.tsx` to pass `initialCatalog`, clean up guest Navbar in `app/explore/page.tsx`, wire `<BookingRetrieveModal />`, fix WIB date key & multi-schedule filter, fix category tabs, reset pagination on filter change, add `prefetch={false}` + navigation loading state, and accept `?pax=` in `PackageDetailView`**
- [ ] **Step 3: Verify tests pass**

### Task 4: 3-Step Traveloka Transaction Stepper & Isolated Countdown Timer

**Files:**
- Create: `components/bookings/booking-stepper.tsx`
- Create: `components/bookings/countdown-timer.tsx`
- Modify: `app/(storefront)/[slug]/booking/page.tsx`
- Modify: `app/bookings/[bookingCode]/payment/page.tsx`
- Modify: `app/bookings/[bookingCode]/page.tsx`
- Test: `tests/general-guest-flow.test.mjs`

- [ ] **Step 1: Write failing tests for 3-step stepper, isolated countdown timer, and clean guest checkout banner**
- [ ] **Step 2: Implement `<BookingStepper />` and `<CountdownTimer />`, integrate across Booking, Payment, and E-Ticket pages, and remove public demo customer injection button from Booking page**
- [ ] **Step 3: Run full `npm test` and `npm run build` and verify in live browser**
