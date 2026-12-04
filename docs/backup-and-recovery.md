# Prosedur Backup, Ekspor, dan Pemulihan Data KKN SPACE

## 1. Status Backup Supabase Saat Ini
Berdasarkan audit remote project `kkn-space-rebuild` (`aofwlbvxsczcpqgwtanb`):
- `walg_enabled`: `true`
- `pitr_enabled`: `false`
- `backups` terjadwal pada paket saat ini: **kosong (`[]`)**

Karena tidak ada backup fisik terjadwal otomatis pada level paket Supabase saat ini, tim operasional KKN **wajib melakukan ekspor berkala** secara mandiri.

## 2. Backup Data Terstruktur (XLSX & JSON)
Super Admin dapat mengunduh snapshot data operasional melalui **Admin Console -> Pemeliharaan & Backup** (`AdminMaintenancePage`):
- **Format XLSX (`kkn-space-backup-YYYY-MM-DD.xlsx`)**: Berisi multi-sheet (`Manifest`, `Anggota`, `Program Kerja`, `Milestone`, `Dokumentasi`, `Keuangan`, `Inventaris`, `Sponsor & Mitra`, `Direktori Kontak`) beserta ID relasi.
- **Format JSON (`kkn-space-backup-YYYY-MM-DD.json`)**: Berisi seluruh struktur data dan `manifest.counts` untuk verifikasi integritas atau impor ulang ke lingkungan non-production.

## 3. Aset Media Storage (`kkn-private`)
Ekspor XLSX dan JSON **tidak** mengunduh file biner (foto, video, PDF, DOCX) dari bucket privat `kkn-private`.
- Untuk mencadangkan file Storage, gunakan Supabase CLI / skrip terautentikasi pada lingkungan admin untuk menyinkronkan isi bucket `kkn-private` beserta metadata `file_objects`.
- Referensi `media_file_ids` pada ekspor JSON/XLSX digunakan untuk memverifikasi kecocokan antara metadata database dan file biner.

## 4. Prosedur Pemulihan (Non-Production Terlebih Dahulu)
1. **Jangan pernah melakukan restore langsung ke database production** sebelum uji coba di branch/project non-production.
2. Siapkan project/instance Supabase lokal (`supabase start`) atau project staging terpisah.
3. Terapkan seluruh migration dari `supabase/migrations/` secara berurutan (`supabase db push`).
4. Validasi file backup JSON (`manifest.counts` sesuai jumlah record per entitas) lalu impor secara bertahap mengikuti urutan dependensi relasi: `group_settings` -> `kkn_team_directory` -> `work_programs` -> `work_program_milestones` -> `activity_documentations` -> `finance_categories` & `finance_transactions` -> `inventory_items` -> `sponsors` -> `stakeholder_contacts`.
5. Unggah kembali aset biner `kkn-private` dan cocokkan `file_objects.id` serta `object_path`.
