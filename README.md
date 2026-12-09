# Pasar Sederhana

Web market online sederhana dari 3 bahan:

| Bagian | Tempat | Isi |
|---|---|---|
| **Frontend** (tampilan) | GitHub Pages → folder `docs/` | `index.html` (toko), `admin.html`, CSS, JS |
| **Backend** (logika) | Google Apps Script → `backend/Code.gs` | API router, login admin, simpan pesanan |
| **Database** | Google Sheets | sheet `produk` dan `pesanan` |

Fitur:
- **Pembeli:** lihat dan cari produk, keranjang, checkout, lalu konfirmasi lewat WhatsApp penjual
- **Admin:** login, tambah/edit/sembunyikan produk, lihat pesanan, ubah status (Batal = stok kembali)

---

## Langkah 1 — Siapkan database & backend

1. Buat **Google Spreadsheet baru** (beri nama, misalnya "Database Pasar").
2. Klik **Ekstensi → Apps Script**.
3. Hapus isi `Code.gs` bawaan, lalu **tempel seluruh isi `backend/Code.gs`**. Simpan.
4. Di toolbar, pilih fungsi **`setup`** lalu klik **Run**. Berikan izin akses saat diminta.
   Sheet `produk` (berisi 3 contoh produk) dan `pesanan` akan dibuat otomatis.
5. Buka **⚙️ Project Settings → Script Properties → Add script property**, lalu isi:

   | Property | Contoh | Keterangan |
   |---|---|---|
   | `ADMIN_PASSWORD` | `Pasar#2026!` | Password halaman admin (buat yang kuat) |
   | `NAMA_TOKO` | `Toko Suka Suka` | Tampil di judul toko |
   | `WA_TOKO` | `6281234567890` | Nomor WA penjual (boleh juga diawali 0) |

## Langkah 2 — Deploy backend sebagai Web App

1. Klik **Deploy → New deployment → ⚙️ → Web app**.
2. Isi:
   - **Execute as:** Me
   - **Who has access:** Anyone
3. Klik **Deploy**, lalu **salin URL Web app** (berakhiran `/exec`).
4. Coba buka URL itu di browser. Kalau muncul `{"ok":true,"data":"API Pasar Sederhana aktif."}`, berarti backend sudah jalan.

> **Penting:** kalau nanti `Code.gs` diubah, update lewat **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.
> Jangan "New deployment" lagi, supaya URL-nya **tidak berubah**.

## Langkah 3 — Hubungkan frontend

Buka `docs/js/config.js`, lalu ganti isinya dengan URL tadi:

```js
const API_URL = 'https://script.google.com/macros/s/XXXXXXXX/exec';
```

## Langkah 4 — Upload ke GitHub Pages

1. Buat **repository baru** di GitHub (misalnya `pasar-sederhana`), centang **Public**.
2. Upload **seluruh isi folder ini** (folder `docs/`, `backend/`, dan `README.md`).
   Cara gampang: di halaman repo klik **Add file → Upload files**, lalu seret semua file/folder.
3. Buka **Settings → Pages**:
   - Source: **Deploy from a branch**
   - Branch: **main**, folder: **/docs** → **Save**
4. Tunggu 1–2 menit. Web kamu tersedia di:
   - Toko: `https://USERNAME.github.io/pasar-sederhana/`
   - Admin: `https://USERNAME.github.io/pasar-sederhana/admin.html`

Kenapa folder `docs`? GitHub Pages hanya bisa mengambil dari folder utama (root) atau `/docs`. Jadi `docs` = frontend, `backend` = cadangan kode Apps Script.

---

## Pengamanan yang sudah dipasang

| Ancaman | Penangkal |
|---|---|
| Harga diubah lewat browser | Total & stok **dihitung ulang di server** dari database |
| Masuk admin tanpa izin | Semua aksi admin wajib **token sesi** (berlaku 6 jam) |
| Tebak-tebakan password | Maksimal **5 kali gagal** per 10 menit, lalu dikunci sementara |
| Rahasia bocor di GitHub | Password & nomor WA disimpan di **Script Properties**, bukan di kode |
| Formula injection (`=IMPORTXML...`) | Input yang diawali `= + - @` disimpan sebagai teks biasa |
| XSS (menyisipkan script) | Semua teks ditampilkan dengan `textContent`, bukan `innerHTML` |
| Spam pesanan | Maksimal **3 pesanan per nomor HP** tiap 10 menit |
| Dua pembeli rebutan stok terakhir | `LockService` → proses satu per satu |
| CORS error | Request dikirim sebagai `text/plain` |

**Wajib:** spreadsheet database **jangan di-share "siapa saja yang punya link"**. Biarkan privat, karena cukup Apps Script yang mengaksesnya.

Catatan: kunci login berlaku untuk semua orang. Kalau ada yang sengaja salah password 5 kali, admin juga harus menunggu 10 menit. Untuk toko kecil, ini masih wajar.

## Masalah yang sering muncul

| Gejala | Solusi |
|---|---|
| "API_URL belum diisi" | Isi `docs/js/config.js` lalu upload ulang ke GitHub |
| "Tidak bisa terhubung ke server" | Pastikan Web App di-deploy dengan akses **Anyone** |
| Perubahan `Code.gs` tidak berpengaruh | Buat **New version** di Manage deployments |
| "Sheet produk tidak ada" | Jalankan fungsi `setup` sekali lagi |
| Gambar tidak muncul | Link gambar harus diawali `https://` dan bisa dibuka langsung |
| Halaman GitHub belum berubah | Tunggu 1–2 menit, lalu refresh dengan Ctrl+F5 |

## Ide pengembangan berikutnya

- Upload gambar produk ke Google Drive dari halaman admin
- Kategori produk & filter
- Ongkir per kota
- Notifikasi pesanan baru ke email/Telegram penjual
- Kode Apps Script disimpan di GitHub pakai `clasp`
