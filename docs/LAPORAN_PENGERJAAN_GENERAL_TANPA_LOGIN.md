# Laporan Pengerjaan: Sisi General (Tanpa Login) & Alur Pemesanan Tamu Ala Traveloka

**Tanggal Pengerjaan**: 22 Desember 2026  
**Basis Kode**: Sinkron dengan `origin/Main` (`fbde3fe`)  
**Fokus Cakupan**: Seluruh halaman, navigasi, pencarian, pelacakan tiket, dan alur *checkout* publik tanpa wajib login (*General / Guest Flow*).  
**Status Verifikasi**: TypeScript `0` error | Unit & Integration Tests **`181 / 181 PASS`** | Production Build (`npm run build`) **SUKSES**

---

## 1. Tujuan & Batas Isolasi Tim

Pengerjaan ini membenahi pengalaman pengunjung umum (**tanpa login**) dari halaman utama hingga penerbitan E-Tiket agar cepat, responsif, dan mengikuti standar alur aplikasi pemesanan perjalanan seperti **Traveloka**:

1. **Menghilangkan rasa berat & jeda ~5 detik** saat berpindah dari daftar paket menuju Detail Paket dan Form Pemesanan.
2. **Menyediakan alur tamu (*Guest Flow*) yang murni dan bersih**, tanpa mencampuradukkan elemen akun dummy, tombol mati, atau tautan yang melempar tamu ke panel internal.
3. **Menjaga batas aman tim (Zero Merge Conflict)** dengan **tidak mengubah satu pun file** di area milik anggota tim lain:
   - Tidak menyentuh `app/(auth)/login/*` dan `app/(auth)/register/*`
   - Tidak menyentuh `app/account/*`
   - Tidak menyentuh `app/(backoffice)/dashboard/*`
   - Tidak menyentuh `app/(admin)/admin/*`

---

## 2. Rincian Apa Saja yang Dikerjakan (Sebelum vs Sesudah)

### A. Optimasi Performa Server, Aset, & Navigasi Instan
| Kondisi Sebelumnya | Perbaikan yang Dikerjakan |
| :--- | :--- |
| Halaman utama (`/`) memuat daftar paket murni lewat `useEffect` di browser sehingga selalu berkedip *skeleton* saat pertama dibuka. | `app/page.tsx` kini mengambil `initialCatalog` langsung di server melalui `fetchPublicCatalog()` sehingga beranda langsung merender kartu paket pada HTML awal tanpa jeda kedip. |
| Halaman Etalase (`/[slug]`) dan Detail Paket (`/[slug]/packages/[packageSlug]`) memakai `createClient()` berbasis `cookies()` yang mematikan *cache* Next.js dan mengeksekusi query ganda di `generateMetadata` + komponen halaman. | Dibuat klien publik bebas cookie `lib/supabase/public.ts` (`createPublicReadClient`), dipadukan dengan `React.cache()` untuk mendeduplikasi query server, `revalidate = 30`, serta *cache* kapabilitas skema `deleted_at` selama 60 detik. |
| Seluruh kartu paket di Home melakukan *auto-prefetch* SSR serentak dan belum ada `loading.tsx` di rute publik, sehingga layar tampak membeku ~5 detik saat tombol **Pesan Sekarang** diklik. | Dipasang `prefetch={false}` + status spinner instan (*"Memuat..."*) pada kartu/tombol CTA, serta ditambahkan **4 file `loading.tsx`** di seluruh rute publik (`[slug]`, `packages/[packageSlug]`, `booking`, `bookings/[bookingCode]`). |
| `next dev` berjalan tanpa Turbopack, `favicon.ico` menghasilkan 404 lambat, dan Google Material Symbols memuat rentang *variable axis* penuh yang besar. | Diaktifkan `next dev --turbopack` (`Ready in ~1.8s`), ditambahkan generator ikon `app/icon.tsx`, dan dirampingkan URL font Material Symbols serta konfigurasi *variable font* `Plus_Jakarta_Sans` di `app/layout.tsx`. |
| Hitung mundur 1 detik (`setInterval`) disimpan di *state* utama halaman Booking (1.300+ baris) dan Pembayaran (1.700+ baris) sehingga seluruh form di-*rerender* ulang setiap detik. | Timer dipisahkan ke komponen mandiri `components/bookings/countdown-timer.tsx` (`variant="inline"` dan `variant="card"`), sehingga form input peserta bebas dari *re-render* per detik. |

### B. Fitur "Cek Pesanan" Tanpa Login Ala Traveloka (*Retrieve Booking*)
- **Masalah sebelumnya**: Setelah API `GET /api/bookings/[bookingCode]` diamankan dengan token HMAC (`authorizeBookingAccess`), modal *"Cek Tiket Saya"* di beranda hanya meminta Kode Booking tanpa token dan langsung mengarahkan ke `/bookings/[kode]`, menyebabkan tamu selalu ditolak **`403 Akses Ditolak`** (serta masih menampilkan tombol bocoran kode contoh).
- **Solusi yang dibangun**:
  1. **`lib/bookings/retrieve-helper.ts`**: Normalisasi nomor telepon Indonesia (`08xx`, `+628xx`, `628xx` -> `628...`) dan pencocokan email (*case-insensitive*) atau WhatsApp pemesan.
  2. **`POST /api/bookings/retrieve` (`app/api/bookings/retrieve/route.ts`)**: Memverifikasi pasangan `bookingCode` + `contact` (Email/No. WhatsApp) terhadap database, menerbitkan token HMAC resmi (`signBookingToken`) beserta cookie `HttpOnly`, lalu mengarahkan otomatis ke:
     - `/bookings/[kode]/payment?token=...` jika status masih `UNPAID` atau `WAITING_VERIFICATION`.
     - `/bookings/[kode]?token=...` jika status sudah `PAID`, `EXPIRED`, atau `CANCELLED`.
  3. **`components/marketplace/booking-retrieve-modal.tsx` & `retrieve-booking-trigger.tsx`**: Modal verifikasi 2-input yang dapat diakses dari Navbar Beranda, Etalase Mitra, Detail Paket, Halaman 404, hingga layar *Akses E-Tiket Terproteksi* (mendukung tombol `Escape` dan bebas bocoran kode dummy).

### C. Penataan Navbar Bebas Duplikat, Pencarian Home, & Kalender WIB
1. **Penataan Navbar & Dropdown `Portal Akses` Bebas Duplikat (`app/explore/page.tsx` & `app/(storefront)/[slug]/booking/page.tsx`)**:
   - Bar kiri Navbar dibuat ringkas untuk pengunjung umum: **Logo Nusabook**, **Jelajah Wisata**, **Cek Tiket Saya** (terhubung ke modal verifikasi baru `BookingRetrieveModal` bebas error 403), dan tombol oranye **Gabung Mitra** (tombol `Akun Pelanggan` di bar kiri dihapus).
   - Dropdown kanan atas (**Portal Akses**) dibersihkan dari menu duplikat `Daftar Mitra Baru`, dan menu **Portal Wisatawan (Tiket Saya)** (`/account`) hanya ditampilkan secara dinamis apabila user sedang login (`customerSession` aktif).
2. **Perbaikan Filter, Kalender WIB, & Operan Jumlah Peserta (`?pax=`)**:
   - **Perbaikan Bug Timezone WIB**: Mengganti `toISOString().slice(0, 10)` (yang menggeser tanggal pilihan mundur 1 hari pada zona waktu UTC+7) dengan `formatLocalDateKey()` di `lib/date-utils.ts`, serta mencocokkan rentang tanggal terhadap seluruh jadwal aktif paket (`scheduleDates[]`).
   - **Pengaktifan Kontrol Pencarian**: Mengganti tab mati `"Family & Outing"` menjadi tab aktif **`Paket Multi-Hari (2H+)`**, mengaktifkan tombol **`Cari Kuota`** (menutup kalender, reset ke halaman 1, dan *smooth-scroll* ke `#katalog-paket`), me-*reset* otomatis `currentPage` ke `1` setiap ada perubahan filter, menampilkan *highlight* fasilitas nyata tiap paket di kartu, serta meneruskan `?pax=` ke halaman Detail Paket.
3. **Katalog Pure-DB + Mode Testing Lokal Opsional (`lib/catalog-query.ts` & `lib/local-dev-fixture.ts`)**:
   - Secara default 100% mengikuti standar Pure-DB (`departure_date >= today` murni dari PostgreSQL), serta mendukung opsi *opt-in* khusus lingkungan pengembangan lokal melalui variabel `.env.local` (`LOCAL_DEV_DUMMY_PACKAGES=true`, tidak aktif di produksi/test).

### D. Penyelarasan Alur Transaksi Tamu 3-Langkah (*Progress Stepper*)
- Dibuat komponen seragam **`components/bookings/booking-stepper.tsx`** dengan 3 tahapan jelas ala Traveloka:
  **`1. Isi Data` -> `2. Pembayaran` -> `3. E-Tiket Terbit`**
  dan dipasang secara konsisten pada:
  - Halaman Form Booking (`app/(storefront)/[slug]/booking/page.tsx`)
  - Halaman Instruksi Pembayaran (`app/bookings/[bookingCode]/payment/page.tsx`)
  - Halaman E-Tiket Resmi (`app/bookings/[bookingCode]/page.tsx`)
- Pada mode tamu (belum login) di halaman Form Booking, tombol publik injeksi akun demo dan *chip* `"Isi Cepat dari Penumpang Tersimpan"` disembunyikan agar data contoh tidak bocor ke pengunjung umum, sembari tetap mempertahankan fitur *Auto-Fill* bagi pelanggan yang login.
- Menghapus angka rating statis `4.9 (128 Ulasan)` di header Detail Paket agar hanya merender rata-rata ulasan nyata dari database, serta memperbaiki `GET /api/reviews` agar tidak melempar HTTP 500 saat tabel opsional belum tersedia.

---

## 3. Daftar Lengkap File yang Dibuat & Dimodifikasi

### File Baru yang Dibuat (16 File)
| Path File | Fungsi Utama |
| :--- | :--- |
| `lib/supabase/public.ts` | Klien pembacaan publik Supabase tanpa `cookies()` + *cache* deteksi skema `deleted_at`. |
| `lib/catalog-query.ts` | Query katalog publik terpusat + *Smart Merge* 8 paket wisata aktif & peta `scheduleDetails`. |
| `lib/local-dev-fixture.ts` | Fixture paket dummy *opt-in* khusus lingkungan pengembangan lokal (`LOCAL_DEV_DUMMY_PACKAGES=true` di `.env.local`, nonaktif di produksi/test). |
| `lib/date-utils.ts` | Utilitas tanggal lokal WIB (`formatLocalDateKey`) bebas pergeseran UTC dan aman untuk Client Component. |
| `lib/bookings/retrieve-helper.ts` | Normalisasi nomor WhatsApp Indonesia dan verifikasi kecocokan kontak pemesan. |
| `app/api/bookings/retrieve/route.ts` | Endpoint `POST` verifikasi Cek Pesanan tamu + penerbitan token HMAC & cookie `HttpOnly`. |
| `components/marketplace/public-navbar.tsx` | Komponen Navbar publik terpusat agar seluruh halaman non-login memiliki susunan navigasi dan dropdown `Portal Akses` yang 100% seragam. |
| `components/marketplace/booking-retrieve-modal.tsx` | Dialog modal Cek Pesanan & E-Tiket (Kode Reservasi + Email/WhatsApp). |
| `components/marketplace/retrieve-booking-trigger.tsx` | Tombol pemicu modal Cek Pesanan untuk dipasang di Server/Client Header & halaman 404. |
| `components/bookings/booking-stepper.tsx` | Komponen *Progress Stepper* 3-langkah seragam (`Isi Data`, `Pembayaran`, `E-Tiket Terbit`). |
| `components/bookings/countdown-timer.tsx` | Komponen hitung mundur terisolasi (inline & kartu progress) anti-*rerender* form utama. |
| `app/icon.tsx` | Generator ikon aplikasi resmi Nusabook (`32x32` PNG) agar tidak terjadi 404 `favicon.ico`. |
| `app/(storefront)/[slug]/loading.tsx` | Skeleton loading instan halaman Etalase Mitra. |
| `app/(storefront)/[slug]/packages/[packageSlug]/loading.tsx` | Skeleton loading instan halaman Detail Paket Wisata. |
| `app/(storefront)/[slug]/booking/loading.tsx` | Skeleton loading instan halaman Form Pemesanan (Checkout). |
| `app/bookings/[bookingCode]/loading.tsx` | Skeleton loading instan halaman Pembayaran & E-Tiket. |
| `tests/general-guest-flow.test.mjs` | Suite pengujian otomatis khusus performa publik, filter WIB, Cek Pesanan, Stepper, & 8 paket katalog. |
| `docs/superpowers/specs/2026-12-22-general-guest-flow-design.md` & `docs/superpowers/plans/2026-12-22-general-guest-flow.md` | Dokumen spesifikasi arsitektur & rencana implementasi fitur General Guest Flow. |

### File Eksisting yang Dimodifikasi (14 File)
| Path File | Ringkasan Perubahan |
| :--- | :--- |
| `package.json` | Mengaktifkan `next dev --turbopack` pada skrip `dev`. |
| `app/layout.tsx` | Optimasi *variable font* `Plus_Jakarta_Sans` (memperbaiki `next build`) & perampingan font Material Symbols. |
| `app/page.tsx` | Mengambil `initialCatalog` di server (`revalidate = 30`) dan meneruskannya ke `MarketplaceExplorePage`. |
| `app/explore/page.tsx` | Navbar ringkas bebas duplikat + dropdown `Portal Akses` dinamis, modal `BookingRetrieveModal`, perbaikan kalender WIB & filter, `prefetch={false}`, dan operan `?pax=`. |
| `app/(storefront)/[slug]/page.tsx` | Migrasi ke `createPublicReadClient` + `React.cache()`, penyaringan jadwal lewat, dan penyeragaman `PublicNavbar`. |
| `app/(storefront)/[slug]/packages/[packageSlug]/page.tsx` | Migrasi ke `createPublicReadClient` + `React.cache()`, *schema-resilient query*, dan penyaringan jadwal lewat. |
| `app/(storefront)/[slug]/packages/[packageSlug]/package-detail-view.tsx` | Penyeragaman `PublicNavbar`, pemindahan *breadcrumb* ke bawah header, pembacaan `?pax=` dari URL, penghapusan angka ulasan statis, dan *loading state* tombol Pesan Sekarang. |
| `app/(storefront)/[slug]/booking/page.tsx` | Penyeragaman Navbar & dropdown `Portal Akses` dinamis persis seperti Home, integrasi `BookingStepper` (Langkah 1) & `CountdownTimer`, serta penyembunyian akun/chip demo di mode tamu. |
| `app/bookings/[bookingCode]/payment/page.tsx` | Penyeragaman `PublicNavbar`, integrasi `BookingStepper` (Langkah 2) & `CountdownTimer` kartu terisolasi. |
| `app/bookings/[bookingCode]/page.tsx` | Penyeragaman `PublicNavbar` (`printHidden`), integrasi `BookingStepper` (Langkah 3), dan tombol verifikasi kontak langsung pada layar akses terproteksi. |
| `app/not-found.tsx` | Mengarahkan tombol *Cek Pesanan Saya* ke modal verifikasi tamu (bukan ke `/account` yang wajib login). |
| `app/api/packages/quota/route.ts` | Menggunakan `fetchPublicCatalog()` terpusat. |
| `app/api/reviews/route.ts` | Menangani ketiadaan tabel opsional ulasan dengan respons HTTP 200 kosong yang aman (bebas error 500). |
| `lib/payment/pricing.ts` | Menambahkan *fallback query* tahan skema apabila kolom `deleted_at` belum dimigrasikan di database Cloud. |

---

## 4. Hasil Pengujian & Verifikasi

1. **Pengecekan Tipe Statis (`npx tsc --noEmit`)**: Lulus (`0` error).
2. **Seluruh Automated Tests (`npm test`)**: **`181 / 181 PASS`** (`0` gagal), termasuk seluruh pengujian keamanan, atomisitas database, *anti-slop compliance*, performa aset, serta pengujian baru `tests/general-guest-flow.test.mjs`.
3. **Production Build (`npm run build`)**: Lulus penuh tanpa error Webpack maupun *font loader*.
4. **Uji Klik Browser End-to-End (`http://localhost:3000`)**:
   - Desktop (`1280x800`) & Mobile (`390x844`, nol *horizontal overflow*, menu mobile berfungsi).
   - Ke-8 paket wisata tampil utuh, tab kategori & filter jumlah peserta menyaring jumlah kartu secara akurat, modal **Cek Pesanan** memvalidasi kode + kontak dan menutup dengan `Escape`, serta perpindahan ke Detail Paket (`?pax=3` + Diskon Rombongan 5%) hingga halaman Form *Guest Checkout* berjalan cepat tanpa error 500/konsol.

---

## 5. Catatan Penting untuk Ketua Tim (Sinkronisasi Database Supabase Cloud)

Agar penyimpanan transaksi baru sampai tahap akhir pembayaran (`POST /api/bookings` yang memanggil fungsi RPC PostgreSQL `create_booking_with_payment_atomic`) berjalan penuh di database Cloud bersama (`qpbarnvnapkfnntvbnjx.supabase.co`), mohon jalankan (*Run*) pada **Supabase Dashboard -> SQL Editor**:
1. File migrasi terbaru di `supabase/migrations/20261222000001_*.sql` s/d `20261222000010_*.sql`.
2. File data master & paket wisata `supabase/seed.sql`.
