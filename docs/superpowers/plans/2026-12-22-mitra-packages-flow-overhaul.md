# Rencana Implementasi: Pembenahan Flow Menu Paket Wisata & Tambah Paket (`/dashboard/packages`)

> **Status:** Siap direview sebelum eksekusi
> **Target Role:** Mitra Operator (`agent_owner` / `agent_staff`)
> **Prinsip:** Flow end-to-end tanpa jalan buntu, 100% live DB, Anti-Slop Mode 1 (During), menjaga penuh kontrak test `Dev2-PF-01..05` & `Dev2-SL-01..08`.

---

## 1. Masalah yang Diselesaikan

1. **Bug Validasi Thumbnail Lokal:** Validasi `parsedThumb.protocol !== "https:"` di `package-form.tsx` menolak URL hasil upload Supabase Storage lokal (`http://127.0.0.1:54321/...`).
2. **Flow Putus antara Paket & Jadwal:** Form tambah paket tidak memiliki input jadwal keberangkatan pertama, kuota, dan harga per pax (harga di kartu pratinjau kanan masih hardcoded `Rp 375.000`). Akibatnya paket yang dipublikasikan tidak muncul di katalog depan sebelum mitra pindah manual ke menu Jadwal.
3. **Stepper 5 Langkah Tidak Fungsional:** Klik step 1..5 tidak memfilter section, langkah 4 (*Kuota & Pricing Tier*) dan 5 (*SIMAKSI & Asuransi*) kosong tanpa form, serta masih ada label internal `Modul FR-5.1`.
4. **Kesenjangan Informasi di Daftar Paket (`/dashboard/packages`):**
   - Tidak ada indikator bila paket berstatus `PUBLISHED` tetapi belum punya jadwal aktif (`0 Batch Jadwal`).
   - Tombol **Jadwal** di kartu paket mengarah ke `/dashboard/schedules` umum tanpa memfilter ke paket tersebut.
   - Tombol **Lihat Storefront** tetap aktif untuk paket berstatus `DRAF` (menghasilkan 404).
5. **Performa & Slug Duplikat:** `new/page.tsx` dan `edit/page.tsx` belum memakai `getBackofficeContext()`, dan `package-form.tsx` belum menangani bentrok `UNIQUE(agent_id, slug)` secara ramah.

---

## 2. Daftar File yang Akan Dimodifikasi / Dibuat

| No | File | Perubahan |
|---|---|---|
| 1 | `components/dashboard/package-form.tsx` | Refactor menjadi **4 langkah fungsional** (tab klik + tombol *Sebelumnya/Lanjut*): (1) Info Dasar & Upload Banner, (2) Rute & Itinerary, (3) Fasilitas & Kebijakan, (4) Jadwal Pertama, Kuota & Harga/Pax (opsional saat buat paket baru, otomatis insert ke `trip_schedules` bila diaktifkan). Perbaiki validasi URL thumbnail, hapus badge `Modul FR-5.1`, ganti harga pratinjau hardcoded `Rp 375.000` dengan harga live, serta tangani error duplicate slug dengan suffix unik otomatis. |
| 2 | `components/dashboard/packages-list.tsx` | Tambahkan badge peringatan *"Perlu jadwal agar tayang"* saat `pkg.is_published && pkg.schedules_count === 0`, arahkan tombol **Jadwal** ke `/dashboard/schedules?packageId=${pkg.id}`, dan tampilkan tombol **Storefront** hanya bila `pkg.is_published && pkg.schedules_count > 0 && agentSlug`. |
| 3 | `app/(backoffice)/dashboard/packages/page.tsx` | Pastikan hitungan `schedules_count` hanya menghitung jadwal non-deleted yang belum lewat (`departure_date >= today`) agar selaras dengan syarat tayang di halaman publik. |
| 4 | `app/(backoffice)/dashboard/schedules/page.tsx` & `components/dashboard/schedules-list.tsx` | Baca query parameter `?packageId=` agar saat mitra klik tombol **Jadwal** dari kartu paket, halaman Jadwal otomatis terfilter ke paket tersebut (dan default form tambah jadwal ikut memilih paket itu). |
| 5 | `app/(backoffice)/dashboard/packages/new/page.tsx` & `app/(backoffice)/dashboard/packages/[id]/edit/page.tsx` | Gunakan `getBackofficeContext()` (cached) agar perpindahan halaman lebih cepat dan konsisten dengan halaman backoffice lain. |
| 6 | `tests/mitra-packages-flow.test.mjs` *(baru)* | Unit/contract tests untuk memastikan 4 langkah fungsional, validasi thumbnail lokal/https, pembuatan jadwal awal (`trip_schedules`), filter `?packageId=` di jadwal, dan badge peringatan di daftar paket. |

---

## 3. Rincian Tugas Implementasi (Step-by-Step)

### Task 1: Optimasi Server Pages & Hitungan Jadwal Aktif
- Ubah `app/(backoffice)/dashboard/packages/new/page.tsx` dan `app/(backoffice)/dashboard/packages/[id]/edit/page.tsx` memakai `getBackofficeContext()`.
- Di `app/(backoffice)/dashboard/packages/page.tsx`, ikutkan `departure_date` pada select `trip_schedules(id, departure_date, deleted_at)` dan hitung `schedules_count` dari jadwal yang `!s.deleted_at && s.departure_date >= today`.
- Di `app/(backoffice)/dashboard/schedules/page.tsx`, baca `searchParams` (`packageId`) dan teruskan `initialPackageFilter` ke `<SchedulesList />`.

### Task 2: Refactor `components/dashboard/package-form.tsx` (4 Langkah Fungsional + Jadwal Awal)
- **Stepper 4 Langkah Nyata:**
  1. `Info Dasar & Foto Banner` (judul, kategori, kota, titik kumpul, durasi hari/malam, upload foto banner, deskripsi)
  2. `Rute & Itinerary` (tetap menjaga `handleAddDay`, `handleRemoveDay`, `Tambah Hari`, `Hapus Hari` + `itinerary.length > 1` untuk kontrak `Dev2-PF-01..03`)
  3. `Fasilitas & Ketentuan` (termasuk, tidak termasuk, serta info kebijakan)
  4. `Jadwal & Harga Awal` *(khusus mode buat paket baru; pada mode edit tampilkan ringkasan + tombol cepat ke `/dashboard/schedules?packageId=${initialData.id}`)*:
     - Toggle *"Buat jadwal keberangkatan pertama sekarang"* (aktif secara default saat membuat paket baru).
     - Input Tanggal Berangkat (default besok, validasi `>= today`), Tanggal Pulang (otomatis mengikuti `durationDays`), Kuota Kursi (default `14`), dan Harga per Pax (default `350000`).
- **Navigasi Langkah:** Tombol *Kembali* & *Lanjut ke Langkah Berikutnya* di bawah form, selain bisa klik langsung di stepper atas.
- **Validasi Thumbnail:** Terima `https:`, `http://127.0.0.1`, `http://localhost`, atau path relatif `/images/...`.
- **Hapus Hardcode:** Hapus badge `Modul FR-5.1` dan ganti `Rp 375.000` di kartu pratinjau kanan dengan `formatRupiah(initialPricePerPax)` (atau *"Harga diatur di jadwal"* bila toggle jadwal awal dimatikan).
- **Simpan Atomik (Paket + Jadwal Pertama):**
  - Saat `insert` ke `tour_packages`, pakai `.select("id").single()`. Jika error kode `23505` (duplicate slug), otomatis retry sekali dengan suffix 4 karakter unik.
  - Jika mode buat baru dan toggle jadwal awal aktif, langsung insert baris pertama ke `trip_schedules` menggunakan `package_id` yang baru dibuat.

### Task 3: Pembenahan `components/dashboard/packages-list.tsx` & `schedules-list.tsx`
- Di `packages-list.tsx`:
  - Jika `pkg.is_published && pkg.schedules_count === 0`, tampilkan badge peringatan kuning *"Perlu jadwal agar tayang"* dengan link langsung ke `/dashboard/schedules?packageId=${pkg.id}`.
  - Ubah tombol **Jadwal** menjadi `/dashboard/schedules?packageId=${pkg.id}`.
  - Hanya tampilkan link **Lihat Storefront** (`/${agentSlug}/packages/${pkg.slug}`) jika `agentSlug && pkg.is_published && pkg.schedules_count > 0`.
- Di `schedules-list.tsx`:
  - Terima prop opsional `initialPackageFilter?: string` untuk inisialisasi `packageFilter`, `formPackageId`, dan `batchPackageId`.

### Task 4: Pengujian, Verifikasi & Commit
- Buat `tests/mitra-packages-flow.test.mjs`.
- Jalankan `npm test` (pastikan semua test termasuk `Dev2-PF-01..05`, `Dev2-SL-01..08`, dan Anti-Slop Hard Gates lulus 100%).
- Commit seluruh perubahan ke branch `Main`.
