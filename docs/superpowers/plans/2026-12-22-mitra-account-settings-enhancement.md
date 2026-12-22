# Rencana Implementasi: Pengembangan Halaman Pengaturan Akun Mitra (`/dashboard/profile`)

> **Status:** Siap direview sebelum eksekusi
> **Target Role:** Mitra Operator (`agent_owner` / `agent_staff`)
> **Prinsip:** Zero mock/hardcoded status, Anti-Slop Mode 1 (During), kompatibel penuh dengan kontrak test `Dev2-PR-01..03` & `mitra-live-and-perf`.

---

## 1. Tujuan & Masalah yang Diselesaikan

1. **Mengaktifkan 4 tab navigasi** yang sebelumnya hanya mengganti highlight tanpa menyaring konten.
2. **Menghapus status verifikasi hardcoded** (*"Terverifikasi Mitra UMKM • Badge Aktif • OSS Kemenparekraf"*) dan kode internal (`REQ-FUNC-PROF-01`), diganti status live dari `travel_agents.is_verified` & indikator kelengkapan profil KYC.
3. **Menyimpan `cancellation_policy` ke database** (saat ini kolom baru ada di `tour_packages`, belum di `travel_agents`).
4. **Menambahkan fitur operasional penting bagi mitra:**
   - Upload **Logo Usaha** dan **Banner Storefront** ke Supabase Storage dengan pratinjau langsung.
   - **Salin Link Storefront** sekali klik & toggle **Status Etalase Aktif/Nonaktif** (`travel_agents.is_active`).
   - Edit **Profil Pemilik Akun** (`profiles.full_name`, `profiles.phone_number`) yang sebelumnya tidak punya input UI.
   - **Ubah Kata Sandi** langsung melalui Supabase Auth (`supabase.auth.updateUser({ password })`) dengan validasi konfirmasi.

---

## 2. Daftar File yang Akan Dibuat / Dimodifikasi

| No | File | Perubahan |
|---|---|---|
| 1 | `supabase/migrations/20261222000004_mitra_profile_assets_and_policy.sql` *(baru)* | Menambah kolom `cancellation_policy TEXT` pada `travel_agents` + membuat bucket publik `agent-assets` beserta policy Storage (read publik, write terautentikasi). |
| 2 | `types/database.types.ts` | Menambahkan `cancellation_policy: string \| null` pada `travel_agents` (`Row`, `Insert`, `Update`). |
| 3 | `app/api/dashboard/profile/upload-media/route.ts` *(baru)* | Endpoint `POST` multipart untuk upload `logo` atau `banner` (validasi auth mitra, MIME PNG/JPG/WEBP, maks 2MB, simpan ke bucket `agent-assets`, update `logo_url` / `banner_url` pada `travel_agents`, kembalikan `publicUrl`). |
| 4 | `components/dashboard/profile-form.tsx` | Refactor lengkap menjadi 4 tab fungsional + banner status verifikasi dinamis + KYC Readiness Bar + Live Storefront Preview (dengan logo & banner asli) + Ubah Kata Sandi + Template Kebijakan Refund + Sesi Akun. |
| 5 | `tests/mitra-profile-settings.test.mjs` *(baru)* | Unit/contract tests untuk migrasi, route upload media, 4 tab aktif, zero hardcoded badge, ubah password, dan persistensi `cancellation_policy`. |

---

## 3. Rincian Tugas Implementasi (Step-by-Step)

### Task 1: Migrasi Database & Storage Bucket
- Buat `supabase/migrations/20261222000004_mitra_profile_assets_and_policy.sql`:
  - `ALTER TABLE public.travel_agents ADD COLUMN IF NOT EXISTS cancellation_policy TEXT;`
  - Insert bucket `agent-assets` (`public = true`, limit 2MB, MIME `image/png`, `image/jpeg`, `image/webp`) ke `storage.buckets` dengan `ON CONFLICT (id) DO NOTHING`.
  - Tambahkan RLS policy untuk `storage.objects` pada `bucket_id = 'agent-assets'`.
- Terapkan migrasi ke local Postgres (`supabase_db_Nusabook`).
- Perbarui `types/database.types.ts` agar `travel_agents` menyertakan `cancellation_policy`.

### Task 2: Endpoint Upload Media Mitra (`POST /api/dashboard/profile/upload-media`)
- Verifikasi sesi user aktif lewat `createClient()` (server) dan pastikan user adalah pemilik `travel_agents` (`owner_id = user.id`).
- Baca `formData`:
  - `kind`: `"logo"` atau `"banner"` (tolak jika selain itu, HTTP 400).
  - `file`: validasi tipe `image/png`, `image/jpeg`, `image/webp` dan ukuran `<= 2 * 1024 * 1024` (2 MB).
- Upload ke `agent-assets/${agent.id}/${kind}-${Date.now()}.${ext}` menggunakan service/authenticated client.
- Update kolom `logo_url` atau `banner_url` pada `travel_agents` dan kembalikan `{ success: true, url, kind }`.

### Task 3: Refactor 4 Tab Fungsional di `components/dashboard/profile-form.tsx`
1. **Header & Status Banner Dinamis:**
   - Ganti banner hardcoded dengan status asli:
     - Jika `agent?.is_verified`: badge hijau **Mitra Terverifikasi** + ID Mitra (`NSB-ID-${agent.id.slice(0, 6).toUpperCase()}`).
     - Jika belum: badge kuning **Menunggu Verifikasi Super Admin** + penjelasan singkat.
   - Tambahkan **Kelengkapan Profil (KYC Readiness Bar)** menghitung item wajib yang terisi: Nama Usaha, Deskripsi, WhatsApp, Kota & Alamat, Rekening Bank lengkap, dan Logo Usaha.
   - Hapus label kode internal `REQ-FUNC-PROF-01`.
2. **Tab 1: Identitas Usaha & Kontak (`identitas`)**
   - Input Nama Usaha, Deskripsi Profil Bisnis, WhatsApp Hotline, Instagram Handle, Kota Operasional, Alamat Kantor Fisik.
3. **Tab 2: Branding & Storefront (`branding`)**
   - Upload **Logo Usaha** (rasio 1:1, maks 2MB) & **Banner Storefront** (rasio 16:9, maks 2MB) terhubung ke `POST /api/dashboard/profile/upload-media`, plus tombol hapus gambar jika ingin reset.
   - Tampilkan alamat Storefront (`/${agent.slug}`) + tombol **Salin Link** dengan feedback *"Tersalin"*.
   - Toggle **Status Etalase Toko** (`is_active`): *Aktif di Marketplace* vs *Tutup Sementara*.
4. **Tab 3: Rekening & Kebijakan Refund (`escrow`)**
   - Form Rekening Bank Pencairan Escrow (Bank, Nomor Rekening hanya angka/validasi dasar, Atas Nama).
   - Form **Kebijakan Pembatalan & Refund** (`cancellationPolicy`, tetap menjaga `onChange={(e) => setCancellationPolicy(e.target.value)}` untuk kontrak `Dev2-PR-01/02`) + 2 tombol template cepat (*Fleksibel H-7* & *Standar H-3*) yang dapat diedit bebas.
   - Pastikan `handleSubmit` ikut menyimpan `cancellation_policy` dan `is_active` ke `travel_agents`.
5. **Tab 4: Akun Pemilik & Keamanan (`akun`)**
   - Form **Data Pemilik Akun**: Email login (read-only), Nama Lengkap (`fullName`), Nomor HP Pribadi (`phoneNumber`) — tersimpan ke tabel `profiles`.
   - Form **Ubah Kata Sandi**: Password Baru (min. 8 karakter) + Konfirmasi Password Baru, memanggil `supabase.auth.updateUser({ password })` dengan validasi mismatch & feedback sukses/error mandiri.
   - Kartu **Sesi Akun** (tombol `Keluar Akun` tetap tersedia).
6. **Kolom Kanan (Live Sidebar Preview):**
   - **Pratinjau Storefront Real-Time:** menampilkan `bannerUrl`, `logoUrl` (fallback inisial), `businessName`, status verifikasi asli, `description`, `city`, dan `slug`.
   - **Ringkasan Kelengkapan KYC** & **Kartu Sesi Akun**.

### Task 4: Pengujian & Verifikasi
- Buat `tests/mitra-profile-settings.test.mjs` untuk memverifikasi:
  - Migrasi `cancellation_policy` & bucket `agent-assets` ada.
  - Route `POST /api/dashboard/profile/upload-media` memvalidasi auth, tipe file, dan ukuran file.
  - `profile-form.tsx` merender konten per tab (`activeTab ===`), tidak mengandung `REQ-FUNC-PROF-01` atau hardcoded `OSS Kemenparekraf`, menyimpan `cancellation_policy`, serta mendukung ubah kata sandi & upload media.
- Jalankan `npx tsc --noEmit && npm test` dan pastikan seluruh test (termasuk `Dev2-PR-01..03` dan Anti-Slop Hard Gates) lulus 100%.

---

## 4. Batasan & Risiko
- **Kompatibilitas Test Lama:** Kontrak `Dev2-PR-01`, `Dev2-PR-02`, `Dev2-PR-03` dan `mitra-live-and-perf.test.mjs` harus tetap lulus tanpa perubahan yang melemahkan assertion.
- **Storage Local Supabase:** Pastikan container `supabase_storage_Nusabook` berjalan jika user ingin langsung mengetes upload logo/banner di lokal (akan kita cek otomatis saat eksekusi).
