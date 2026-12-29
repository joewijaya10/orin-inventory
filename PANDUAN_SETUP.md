# ORIN Scan v3.2: panduan pasang ke HP (step by step)

Total waktu sekitar 20 menit, dikerjakan sekali oleh Joe. Maria hanya membuka link.
Tidak perlu Claude Code. Semua dikerjakan di browser komputer.

## A. Siapkan file
1. Unduh ORIN_Scan_v3.zip lalu ekstrak. Isinya: Code.gs, index.html, sw.js, manifest.webmanifest, icon-192.png, icon-512.png, dan 6 file baca angka (ocr-lib.js, ocr-worker.js, ocr-core.js, ocr-core-simd.js, eng.traineddata.gz, OCR_LICENSE.txt). Semua file ikut diunggah ke GitHub, termasuk 6 file baca angka (total sekitar 11 MB).
2. Disarankan mencoba dulu di salinan Sheet (File > Make a copy). Kalau sudah lancar, ulangi langkah B di Sheet asli.

## B. Pasang penghubung di Google Sheet
1. Buka Sheet Stock_Opname_ORIN. Menu Extensions > Apps Script.
2. Di editor, klik file Code.gs. Hapus semua isinya, lalu tempel seluruh isi Code.gs dari zip (buka dengan Notepad, Ctrl+A, Ctrl+C). Tekan Ctrl+S.
3. Klik ikon roda gigi (Project Settings) di kiri.
   - Time zone: pilih (GMT+07:00) Jakarta.
   - Script properties > Add script property. Property: ORIN_PIN. Value: angka acak minimal 8 digit (bukan tanggal lahir). Save script properties. Catat PIN ini.
4. Klik ikon < > (Editor). Di menu fungsi di atas pilih izinkan, lalu klik Run.
   - Klik Review permissions, pilih akun Google Anda, lalu Advanced > Go to ... > Allow.
   - Tunggu sampai Execution log menulis nama gudang (TC 4 5, TC 3, 12, ...). Tab tersembunyi _ORIN_SCAN_JOURNAL ikut dibuat otomatis.
5. Klik Deploy > New deployment. Klik ikon roda gigi di samping Select type, pilih Web app.
   - Execute as: Me.
   - Who has access: Anyone.
   - Klik Deploy, lalu Copy Web app URL (berakhiran /exec).
6. Tempel URL itu di tab browser baru. Harus muncul tulisan yang memuat "ok":true dan "version":3.

## C. Taruh halaman scan di internet (GitHub Pages, gratis)
Kamera HP hanya jalan di alamat https, jadi index.html harus dihosting.
1. Buka github.com, daftar atau login.
2. Klik New repository. Nama: orin-scan. Pilih Public. Klik Create repository.
3. Klik uploading an existing file. Seret 5 file ini: index.html, sw.js, manifest.webmanifest, icon-192.png, icon-512.png (jangan Code.gs). Klik Commit changes.
4. Buka Settings > Pages. Source: Deploy from a branch. Branch: main, folder / (root). Save.
5. Tunggu 1 sampai 2 menit, muat ulang halaman Pages. Alamatnya: https://NAMAGITHUB.github.io/orin-scan/
6. File di GitHub tidak berisi PIN atau data produk. Data produk baru diunduh HP lewat PIN.

## D. Buat link untuk Maria
Gabungkan alamat GitHub, tanda #, dan Web app URL:

https://NAMAGITHUB.github.io/orin-scan/#https://script.google.com/macros/s/XXXX/exec

Kirim link ke Maria lewat WhatsApp. Kirim PIN secara terpisah.

## E. Di HP Maria (sekali saja, butuh internet)
Android (Chrome):
1. Tekan link di WhatsApp, pilih buka di Chrome (bukan browser dalam WhatsApp).
2. Masukkan PIN di kotak Pengaturan lalu Simpan. Tunggu tulisan "Data produk diperbarui".
3. Menu titik tiga > Add to Home screen (atau Install app).
iPhone (Safari):
1. Tekan link, buka di Safari.
2. Masukkan PIN, Simpan, tunggu data produk.
3. Tombol Share > Add to Home Screen.
4. Buka dari ikon baru. Kalau pengaturan kosong lagi, masukkan PIN lalu Simpan sekali lagi (penyimpanan ikon bisa terpisah dari Safari).
Kedua HP: saat pertama menyalakan kamera, tekan Izinkan.

## F. Uji pertama (di salinan Sheet)
1. Opname: pilih gudang, scan 2 roll (produk dulu, lalu Unique). Nama produk harus muncul.
2. Nyalakan mode pesawat, scan 3 roll lagi. Pojok atas menulis "offline · 3 menunggu".
3. Matikan mode pesawat. Dalam beberapa detik antrean terkirim sendiri ("online · semua terkirim"). Cek di Sheet: baris masuk di blok gudang yang benar.
4. Ulangi untuk tab Pindah, Buka Eceran, dan Keluar. Scan satu barcode salah dengan sengaja: harus ditolak (merah) dengan alasannya.

## G. Cara pakai Maria sehari-hari
- Pilih tab, isi kotak biru. Ada 3 cara memasukkan kode (tab kecil di atas kamera):
  1. Barcode (kamera). Tekan Nyalakan kamera. Arahkan barcode ke kotak bidik di tengah, lalu TAHAN tombol merah "Tahan untuk scan". Satu tahan = satu kode. Lepas, lalu tahan lagi untuk kode kedua. Barcode di luar kotak bidik diabaikan, jadi HP boleh bergeser tanpa menscan produk lain. Pengaturan "tahan tombol" bisa dimatikan (mode otomatis, butuh pembacaan stabil beberapa kali).
  2. Angka. Foto label, aplikasi membaca angka di label (nama produk dan nomor di bawah barcode). Cadangan untuk barcode pudar atau kotor. Hasilnya harus dicek mata: nomor unique tampil di kolom yang bisa diedit, lalu tekan Pakai.
  3. Manual. Ketik barcode, atau cari produk lewat nama atau kode (misalnya 8500 542), pilih, lalu ketik nomor unique.
- Salah scan? Tekan "↩ Batalkan scan terakhir" (membatalkan slot, lalu item antrean terbaru, lalu item yang sudah terkirim). Tanda ✕ besar di tiap item antrean menghapus satu item.
- Item yang sudah terkirim muncul di "Sudah terkirim". Tombol "Hapus dari Sheet" menghapus barisnya di Sheet (hanya jika baris masih cocok persis). Butuh Code.gs v3.2, lihat di bawah.
- Scan barcode produk (nama muncul), lalu Unique Barcode. Dua kode terbaca = masuk antrean. Tidak perlu menunggu.
- Kirim otomatis sekarang menunggu 8 detik setelah scan terakhir supaya masih sempat dibatalkan.
- Offline atau sinyal jelek: terus scan. Data tersimpan di HP dan terkirim sendiri saat ada sinyal.
- Pojok atas: "offline · N menunggu", "mengirim…", atau "online · semua terkirim".
- Item merah = ditolak Sheet. Baca alasannya, perbaiki atau hapus dengan tanda X.
- Tutup sesi opname: centang "Tutup sesi" lalu tekan Kirim sekarang, hanya pada pengiriman terakhir gudang itu.
- Jangan membuka aplikasi di dua tab atau dua browser sekaligus.

## H. Kalau ada masalah
- Kamera tidak hidup: buka lewat Chrome atau Safari langsung, lalu cek izin kamera di pengaturan HP.
- "Gagal ambil data produk": periksa PIN, link /exec, dan Deploy diatur Anyone.
- "Backend lama": di Apps Script pilih Deploy > Manage deployments > ikon pensil > Version: New version > Deploy.
- Status "tertunda": tunggu, kirim ulang jalan otomatis dengan ID yang sama (tidak menulis dobel). Kalau lebih dari 10 menit, kabari admin untuk membuka tab _ORIN_SCAN_JOURNAL (View > Hidden sheets).
- Ekspor CSV berkala dari tombol CSV sebagai cadangan.

## I. Keamanan
Siapa pun yang punya link dan PIN bisa menulis ke Sheet. Jangan bagikan di luar tim. Kalau HP hilang, ganti ORIN_PIN di Script properties.

## J. Pakai scanner fisik (USB / Bluetooth)

Scanner yang dipasang sebagai keyboard (kebanyakan scanner murah, mode HID) bisa dipakai di aplikasi ini, di laptop maupun di HP.

1. Colok scanner (USB, atau adaptor USB-C / Lightning di HP) atau pairing Bluetooth. Scanner harus dalam mode keyboard / HID, bukan mode SPP.
2. Buka aplikasi. Scan saja, tidak perlu menyentuh kolom apa pun. Scan pertama yang cepat akan mengaktifkan mode scanner otomatis (bisa juga dicentang di pengaturan: "Pakai scanner fisik").
3. Urutan sama dengan kamera: scan barcode produk dulu (nama produk muncul), lalu Unique Barcode. Hasilnya masuk antrean dan terkirim sendiri ke Sheet, termasuk saat offline.
4. Scanner sebaiknya mengirim Enter (atau Tab) setelah tiap kode. Kalau tidak ada akhiran, aplikasi tetap membaca kode setelah jeda singkat.
5. Tab Keluar: klik kolom No. Nota lalu scan barcode nota atau ketik, tekan Enter. Fokus kembali ke kolom scan.
6. Kalau mode scanner aktif di HP, keyboard layar tidak muncul untuk kolom "Ketik barcode". Matikan centang di pengaturan jika perlu mengetik manual.

Scan langsung ke sel Google Sheet di laptop juga masih bisa seperti biasa (klik sel Barcode, scan, lalu sel Unique). Urutan kolom dan akhiran scanner (Enter atau Tab) menentukan ke mana kursor pindah, jadi atur akhiran scanner sesuai kebiasaan Maria. Cara ini butuh internet dan tidak punya antrean offline.

## K. Pembaruan v3.2 (hapus dari Sheet)
Tombol "Hapus dari Sheet" butuh Code.gs terbaru. Tanpa itu aplikasi tetap jalan, tombolnya nonaktif dan hapus dilakukan langsung di Sheet.
1. Buka Extensions > Apps Script, ganti isi Code.gs dengan Code.gs v3.2, Save.
2. Deploy > Manage deployments > ikon pensil > Version: New version > Deploy. Link /exec tetap sama.
3. Unggah semua file baru ke GitHub (ganti yang lama). Di HP Maria, buka ulang aplikasi dua kali supaya versi baru terpasang.
Aturan hapus: hanya menghapus kolom scan (formula tidak disentuh), hanya jika baris cocok persis. Opname hanya saat sesi masih terbuka dan tanggalnya sama. Roll Eceran ditolak jika unique sudah ada di Keluar Barang. Kalau ditolak, hapus manual di Sheet.

## Belum teruji

Scanner fisik diuji dengan ketikan cepat tiruan di Chrome (Enter, Tab, tanpa akhiran, fokus di tombol atau pilihan, offline). Belum diuji dengan perangkat scanner asli.
Versi ini diuji di komputer (Chrome simulasi) dan tiruan Sheet. Belum diuji di iPhone atau Android asli dan di Apps Script asli. Lakukan Uji pertama (bagian F) sebelum dipakai di produksi.
Baca angka diuji pada 2 foto label asli: foto yang bersih terbaca (produk dan nomor unique), foto yang kotor tidak terbaca dan aplikasi menyuruh memakai cara 3. Tahan tombol, kotak bidik, dan Batalkan diuji dengan kamera tiruan, bukan kamera HP asli.
