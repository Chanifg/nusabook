# Spesifikasi Desain: Pembenahan Sisi General (Tanpa Login) & Alur Pemesanan Tamu Ala Traveloka

**Tanggal**: 2026-12-22
**Status**: Disetujui (*Approved*)
**Cakupan**: Seluruh halaman publik tanpa wajib login (`/`, `/explore`, `/[slug]`, `/[slug]/packages/[packageSlug]`, `/[slug]/booking`, `/bookings/[bookingCode]/payment`, `/bookings/[bookingCode]`) beserta endpoint pencarian pesanan tamu (`/api/bookings/retrieve`).
**Design Read (`antislop`)**: Marketplace B2C dan alur reservasi wisata Indonesia untuk pengunjung umum menggunakan sistem desain *Canonical Stitch Nusabook* (`#003178`, `#fc820c`, `#faf8ff`, font *Plus Jakarta Sans*), dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.

---

## 1. Masalah yang Diselesaikan
1. **Klik "Pesan Sekarang" terasa lambat (~5 detik)**: Kartu katalog melakukan *auto-prefetch* massal ke halaman Detail Paket yang memanggil `cookies()` (mematikan cache Next.js dan mengeksekusi gelombang query berurutan), belum ada `loading.tsx` di rute publik, beranda melakukan *fetch* katalog murni di browser (kedip skeleton), `favicon.ico` 404, font Material Symbols memuat seluruh rentang axis, dan belum memakai `--turbopack` pada mode dev.
2. **Fitur "Cek Tiket Saya" error `403 Akses Ditolak` bagi tamu**: Endpoint `GET /api/bookings/[bookingCode]` membutuhkan token akses HMAC, sedangkan modal pelacakan di beranda hanya meminta kode booking tanpa verifikasi kepemilikan.
3. **Navbar & kontrol pencarian di beranda belum sesuai mode Tanpa Login**: Masih terdapat tombol lonceng notifikasi mati, avatar inisial `"PN - Portal Akses"` saat belum login, tombol `"Cari Kuota"` tanpa aksi, tab kategori `"Family & Outing"` yang tidak tersambung ke filter, bug konversi zona waktu UTC (`toISOString()`) yang menggeser tanggal filter kalender mundur 1 hari di WIB, `currentPage` yang tidak kembali ke halaman 1 saat filter berubah, teks fasilitas kartu yang seragam, serta jumlah peserta (`paxCount`) yang belum terbawa ke halaman Detail Paket.
4. **Pengalaman transaksi tamu 3-langkah & *re-render* form setiap detik**: Halaman Booking dan Payment menyimpan *state* hitung mundur 1 detik di komponen utama (>1.300 baris) sehingga memicu *re-render* seluruh form tiap detik, belum memiliki indikator langkah (*Progress Stepper* 1-2-3 ala Traveloka), dan masih menampilkan tombol injeksi akun demo di tampilan publik.

---

## 2. Arsitektur Solusi

### 2.1 Optimasi Kecepatan Publik & Deduplikasi Query Server
- **`lib/supabase/public.ts`**: Menyediakan `createPublicReadClient()` berbasis anon key tanpa `cookies()` untuk pembacaan tabel publik (`travel_agents`, `tour_packages`, `trip_schedules`, `trip_reviews`, `trip_faqs`).
- **`lib/catalog-query.ts`**: Menyediakan fungsi server `fetchPublicCatalog()` yang mengekstrak logika katalog aktif + seluruh tanggal jadwal terbuka (`scheduleDates[]`) agar dapat dipanggil langsung oleh Server Component `app/page.tsx` (sebagai `initialCatalog` ke `MarketplaceExplorePage` sehingga beranda tampil instan tanpa kedip skeleton) maupun oleh `GET /api/packages/quota`.
- **Deduplikasi `React.cache()` & `revalidate = 30`**: Pada `app/(storefront)/[slug]/page.tsx` dan `app/(storefront)/[slug]/packages/[packageSlug]/page.tsx`, pembacaan data dibungkus `cache()` sehingga `generateMetadata` dan komponen halaman berbagi hasil query yang sama dalam satu siklus render, dan `reviews` + `faqs` diambil secara paralel.
- **Transisi Instan**: Menambahkan `loading.tsx` pada `app/(storefront)/[slug]/`, `app/(storefront)/[slug]/packages/[packageSlug]/`, `app/(storefront)/[slug]/booking/`, dan `app/bookings/[bookingCode]/`, menambahkan `app/icon.tsx`, memangkas URL font Material Symbols menjadi bobot terfokus (`opsz,wght,FILL,GRAD@24,400..600,0..1,0`), serta mengaktifkan `next dev --turbopack` di `package.json`.

### 2.2 Verifikasi "Cek Pesanan" Tamu Ala Traveloka (`POST /api/bookings/retrieve`)
- **Endpoint `app/api/bookings/retrieve/route.ts`**:
  - Menerima `{ bookingCode, contact }` (`contact` berupa alamat email atau nomor WhatsApp pemesan).
  - Mengambil baris pesanan dari database melalui `getServerDbClient()`, mencocokkan email (*case-insensitive*) **atau** nomor telepon yang dinormalisasi (`08xx` / `+628xx` / `628xx` menjadi digit kanonis `628...`) secara waktu konstan.
  - Jika cocok, menerbitkan token HMAC resmi via `signBookingToken(bookingCode)`, memasang cookie `HttpOnly` (`getBookingAccessCookieName(bookingCode)`), dan mengembalikan `redirectUrl`:
    - Status `UNPAID` atau `WAITING_VERIFICATION` diarahkan ke `/bookings/[bookingCode]/payment?token=...`
    - Status `PAID`, `EXPIRED`, `CANCELLED`, atau `PAID_AFTER_EXPIRED` diarahkan ke `/bookings/[bookingCode]?token=...`
  - Jika tidak ditemukan atau kontak tidak cocok, mengembalikan pesan kesalahan generik yang aman agar kode booking tidak dapat ditebak (*anti-enumeration*).
- **Komponen `<BookingRetrieveModal />` (`components/marketplace/booking-retrieve-modal.tsx`)**:
  - Dapat dibuka dari Navbar Beranda/Explore, Etalase Agen, maupun Detail Paket, mendukung penutupan dengan tombol `Escape`, tanpa tombol bocoran kode booking dummy.

### 2.3 Navbar Tamu & Pencarian Beranda (`app/explore/page.tsx`)
- **Navbar Mode Tanpa Login**:
  - Menghapus tombol lonceng notifikasi mati.
  - Saat `customerSession` kosong (belum login): menampilkan navigasi bersih **Jelajah Wisata**, **Cek Pesanan**, **Gabung Mitra**, serta tombol **Masuk** (`/login`) dan **Daftar** (`/register`), ditambah tombol menu *mobile* responsif.
  - Saat `customerSession` terisi (sedang login): tetap menampilkan menu profil pelanggan dinamis (`getCustomerSession`) menuju `/account` atau ganti akun.
- **Perbaikan Filter & Kartu**:
  - Format tanggal lokal `YYYY-MM-DD` tanpa pergeseran UTC (`formatLocalDateKey`), memeriksa kecocokan terhadap daftar `scheduleDates` aktif paket.
  - Tab kategori diselaraskan dengan data nyata: *Semua Kategori*, *Open Trip Gabungan*, *Private Trip Eksklusif*, dan *Multi-Hari & Grup (2H+)*.
  - Tombol **"Cari Kuota"** menutup dropdown kalender, mengembalikan halaman ke `1`, dan menggulir halus ke bagian daftar hasil `#katalog-paket`.
  - Perubahan filter otomatis me-reset `currentPage` ke `1`.
  - Meta kartu menampilkan ringkasan fasilitas nyata dari `facilitiesIncluded` paket, link kartu memakai `prefetch={false}` dengan umpan balik klik instan, dan meneruskan `?pax=${paxCount}` ke Detail Paket.

### 2.4 Stepper 3-Langkah & Isolasi Timer (`components/bookings/`)
- **`components/bookings/booking-stepper.tsx`**: Menampilkan tahapan transaksi tamu ala Traveloka (`1. Isi Data Pemesan`, `2. Pembayaran`, `3. E-Tiket Terbit`) secara konsisten di halaman Booking, Pembayaran, dan E-Tiket.
- **`components/bookings/countdown-timer.tsx`**: Mengisolasi `setInterval(..., 1000)` di komponen kecil mandiri sehingga halaman form Booking dan halaman Pembayaran bebas dari *re-render* menyeluruh setiap detik.
- **Pembersihan Banner Tamu di Checkout**: Menghapus tombol publik injeksi akun demo di halaman Booking, sembari tetap mempertahankan banner *Masuk untuk isi otomatis* dan fitur *Auto-Fill Penumpang Tersimpan* (`getCustomerSession`) jika pelanggan sudah login.

---

## 3. Batas Aman Tim & Kepatuhan Pengujian
- Tidak mengubah file `/login`, `/register`, `/account`, `/dashboard/*`, maupun `/admin/*`.
- Menjaga kompatibilitas penuh dengan seluruh 175 *automated tests* yang sudah ada (`npm test`) dan lulus aturan `antislop` (nol *em-dash*, nol *buzzwords*, nol kontrol mati, nol *placeholder* terlarang).
