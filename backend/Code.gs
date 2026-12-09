/**
 * PASAR SEDERHANA — Backend (Google Apps Script)
 * ------------------------------------------------
 * Frontend : GitHub Pages (folder docs/)
 * Database : Google Sheets (spreadsheet tempat script ini menempel)
 *
 * Semua request dari frontend masuk ke doPost() dengan format:
 *   { "action": "namaAksi", "data": {...}, "token": "..." }
 *
 * Fungsi yang namanya diakhiri "_" adalah fungsi internal.
 */

const STATUS_PESANAN = ['Baru', 'Diproses', 'Dikirim', 'Selesai', 'Batal'];
const KOLOM_PRODUK = ['id', 'nama', 'harga', 'stok', 'gambar', 'deskripsi', 'aktif'];
const KOLOM_PESANAN = ['id', 'tanggal', 'nama', 'hp', 'alamat', 'catatan', 'items', 'total', 'status'];
const LAMA_SESI_DETIK = 6 * 60 * 60; // 6 jam (batas maksimal CacheService)
const ZONA = 'Asia/Jakarta';

/* =========================================================
 * ROUTER — satu pintu untuk semua request
 * ========================================================= */
const ROUTES = {
  // Publik (pembeli)
  infoToko:      { fn: infoToko_ },
  daftarProduk:  { fn: daftarProduk_ },
  buatPesanan:   { fn: buatPesanan_ },
  // Admin
  loginAdmin:    { fn: loginAdmin_ },
  logoutAdmin:   { fn: logoutAdmin_,   admin: true },
  adminProduk:   { fn: adminProduk_,   admin: true },
  simpanProduk:  { fn: simpanProduk_,  admin: true },
  daftarPesanan: { fn: daftarPesanan_, admin: true },
  ubahStatus:    { fn: ubahStatus_,    admin: true },
};

function doPost(e) {
  let hasil;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const rute = ROUTES[req.action];
    if (!rute) throw new Error('Aksi tidak dikenal.');
    if (rute.admin) cekSesiAdmin_(req.token); // satpam: aksi admin wajib token
    hasil = { ok: true, data: rute.fn(req.data || {}, req) };
  } catch (err) {
    hasil = { ok: false, error: err.message || String(err) };
  }
  return json_(hasil);
}

function doGet() {
  return json_({ ok: true, data: 'API Pasar Sederhana aktif.' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* =========================================================
 * PUBLIK
 * ========================================================= */
function infoToko_() {
  let wa = String(prop_('WA_TOKO', '')).replace(/\D/g, '');
  if (wa.startsWith('0')) wa = '62' + wa.slice(1); // 0812... → 62812...
  return {
    nama: prop_('NAMA_TOKO', 'Pasar Sederhana'),
    wa: wa,
  };
}

function daftarProduk_() {
  const cache = CacheService.getScriptCache();
  const tersimpan = cache.get('produk_publik');
  if (tersimpan) return JSON.parse(tersimpan);

  const data = bacaTabel_('produk')
    .filter(p => isAktif_(p.aktif))
    .map(p => ({
      id: String(p.id),
      nama: String(p.nama),
      harga: Number(p.harga) || 0,
      stok: Number(p.stok) || 0,
      gambar: String(p.gambar || ''),
      deskripsi: String(p.deskripsi || ''),
    }));
  cache.put('produk_publik', JSON.stringify(data), 60); // simpan 60 detik
  return data;
}

function buatPesanan_(d) {
  const nama = teks_(d.nama, 'Nama', 2, 100);
  const hp = String(d.hp || '').replace(/\D/g, '');
  if (hp.length < 9 || hp.length > 15) throw new Error('Nomor HP tidak valid.');
  const alamat = teks_(d.alamat, 'Alamat', 5, 300);
  const catatan = teks_(d.catatan || '', 'Catatan', 0, 200);
  if (!Array.isArray(d.items) || d.items.length === 0) throw new Error('Keranjang kosong.');
  if (d.items.length > 30) throw new Error('Terlalu banyak jenis barang.');

  // Anti-spam: maksimal 3 pesanan per nomor HP tiap 10 menit
  batasiFrekuensi_('pesan_' + hp, 3, 600,
    'Terlalu banyak pesanan dari nomor ini. Coba lagi beberapa menit lagi.');

  // Gabungkan item dengan id yang sama
  const jumlah = {};
  d.items.forEach(it => {
    const id = String(it.id || '');
    const qty = Math.floor(Number(it.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 99) throw new Error('Jumlah barang tidak valid.');
    jumlah[id] = (jumlah[id] || 0) + qty;
  });

  // Kunci supaya dua pembeli tidak membeli stok terakhir bersamaan
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = sheet_('produk');
    const kolStok = kolom_(sh, 'stok');
    const peta = {};
    bacaTabel_('produk').forEach(p => { peta[String(p.id)] = p; });

    // Harga dan stok SELALU diambil dari database, bukan dari browser
    const rincian = [];
    let total = 0;
    Object.keys(jumlah).forEach(id => {
      const p = peta[id];
      const qty = jumlah[id];
      if (!p || !isAktif_(p.aktif)) throw new Error('Ada produk yang sudah tidak tersedia. Muat ulang halaman.');
      const stok = Number(p.stok) || 0;
      if (stok < qty) throw new Error('Stok "' + p.nama + '" tinggal ' + stok + '.');
      const harga = Number(p.harga) || 0;
      rincian.push({ id: id, nama: String(p.nama), harga: harga, qty: qty, subtotal: harga * qty });
      total += harga * qty;
    });

    // Semua valid → kurangi stok
    rincian.forEach(r => {
      const p = peta[r.id];
      sh.getRange(p._baris, kolStok).setValue((Number(p.stok) || 0) - r.qty);
    });

    const id = 'ORD-' + Utilities.formatDate(new Date(), ZONA, 'yyMMddHHmmss') + '-' +
      Math.floor(Math.random() * 900 + 100);
    tambahBaris_('pesanan', {
      id: id,
      tanggal: new Date(),
      nama: nama,
      hp: "'" + hp, // tanda ' supaya angka 0 di depan tidak hilang
      alamat: alamat,
      catatan: catatan,
      items: JSON.stringify(rincian),
      total: total,
      status: 'Baru',
    });
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove('produk_publik');
    return { id: id, total: total, items: rincian };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * ADMIN — login & sesi
 * ========================================================= */
function loginAdmin_(d) {
  const pw = prop_('ADMIN_PASSWORD', '');
  if (!pw) throw new Error('Password admin belum diatur di Script Properties.');

  const cache = CacheService.getScriptCache();
  const gagal = Number(cache.get('login_gagal') || 0);
  if (gagal >= 5) throw new Error('Terlalu banyak percobaan login. Tunggu 10 menit.');

  if (String(d.password || '') !== pw) {
    cache.put('login_gagal', String(gagal + 1), 600);
    Utilities.sleep(800); // memperlambat tebak-tebakan password
    throw new Error('Password salah.');
  }
  cache.remove('login_gagal');

  const token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('sesi_' + token, 'admin', LAMA_SESI_DETIK);
  return { token: token };
}

function cekSesiAdmin_(token) {
  if (!token || CacheService.getScriptCache().get('sesi_' + token) !== 'admin') {
    throw new Error('SESI_HABIS');
  }
}

function logoutAdmin_(d, req) {
  CacheService.getScriptCache().remove('sesi_' + req.token);
  return true;
}

/* =========================================================
 * ADMIN — produk
 * ========================================================= */
function adminProduk_() {
  return bacaTabel_('produk').map(p => ({
    id: String(p.id),
    nama: String(p.nama),
    harga: Number(p.harga) || 0,
    stok: Number(p.stok) || 0,
    gambar: String(p.gambar || ''),
    deskripsi: String(p.deskripsi || ''),
    aktif: isAktif_(p.aktif),
  }));
}

function simpanProduk_(d) {
  const data = {
    nama: teks_(d.nama, 'Nama produk', 2, 100),
    harga: angka_(d.harga, 'Harga', 0, 1e9, false),
    stok: angka_(d.stok, 'Stok', 0, 1e6, true),
    gambar: urlGambar_(d.gambar),
    deskripsi: teks_(d.deskripsi || '', 'Deskripsi', 0, 500),
    aktif: d.aktif !== false,
  };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    let id = String(d.id || '');
    if (id) {
      const p = bacaTabel_('produk').find(x => String(x.id) === id);
      if (!p) throw new Error('Produk tidak ditemukan.');
      tulisBaris_('produk', p._baris, Object.assign({ id: id }, data));
    } else {
      id = 'P-' + Utilities.getUuid().slice(0, 8);
      tambahBaris_('produk', Object.assign({ id: id }, data));
    }
    CacheService.getScriptCache().remove('produk_publik');
    return { id: id };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * ADMIN — pesanan
 * ========================================================= */
function daftarPesanan_() {
  return bacaTabel_('pesanan')
    .reverse()          // terbaru di atas
    .slice(0, 200)      // batasi 200 pesanan terakhir
    .map(o => ({
      id: String(o.id),
      tanggal: o.tanggal ? Utilities.formatDate(new Date(o.tanggal), ZONA, 'dd/MM/yyyy HH:mm') : '',
      nama: String(o.nama),
      hp: String(o.hp),
      alamat: String(o.alamat),
      catatan: String(o.catatan || ''),
      items: parseItems_(o.items),
      total: Number(o.total) || 0,
      status: String(o.status),
    }));
}

function ubahStatus_(d) {
  const status = String(d.status || '');
  if (STATUS_PESANAN.indexOf(status) < 0) throw new Error('Status tidak valid.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const o = bacaTabel_('pesanan').find(x => String(x.id) === String(d.id));
    if (!o) throw new Error('Pesanan tidak ditemukan.');
    if (o.status === status) return true;
    if (o.status === 'Batal') throw new Error('Pesanan yang sudah batal tidak bisa diubah lagi.');

    // Pesanan dibatalkan → stok dikembalikan
    if (status === 'Batal') {
      const shProduk = sheet_('produk');
      const kolStok = kolom_(shProduk, 'stok');
      const produk = bacaTabel_('produk');
      parseItems_(o.items).forEach(it => {
        const p = produk.find(x => String(x.id) === String(it.id));
        if (p) shProduk.getRange(p._baris, kolStok).setValue((Number(p.stok) || 0) + (Number(it.qty) || 0));
      });
      CacheService.getScriptCache().remove('produk_publik');
    }

    const sh = sheet_('pesanan');
    sh.getRange(o._baris, kolom_(sh, 'status')).setValue(status);
    return true;
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * SETUP — jalankan SEKALI dari editor Apps Script
 * ========================================================= */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(ZONA);
  buatSheet_(ss, 'produk', KOLOM_PRODUK);
  buatSheet_(ss, 'pesanan', KOLOM_PESANAN);

  const sh = ss.getSheetByName('produk');
  if (sh.getLastRow() === 1) {
    const contoh = [
      ['P-contoh1', 'Kopi Bubuk Robusta 250g', 35000, 20, 'https://placehold.co/400x300/png?text=Kopi', 'Kopi robusta sangrai sedang, cocok untuk kopi tubruk.', true],
      ['P-contoh2', 'Keripik Singkong Pedas', 15000, 50, 'https://placehold.co/400x300/png?text=Keripik', 'Renyah dengan pedas yang pas. Isi 200 gram.', true],
      ['P-contoh3', 'Madu Hutan 500ml', 90000, 10, 'https://placehold.co/400x300/png?text=Madu', 'Madu murni dari hutan, tanpa campuran.', true],
    ];
    sh.getRange(2, 1, contoh.length, contoh[0].length).setValues(contoh);
    sh.getRange(2, KOLOM_PRODUK.indexOf('aktif') + 1, contoh.length, 1).insertCheckboxes();
  }

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('NAMA_TOKO')) props.setProperty('NAMA_TOKO', 'Pasar Sederhana');
  Logger.log('Setup selesai. Jangan lupa isi ADMIN_PASSWORD dan WA_TOKO di Script Properties.');
}

/* =========================================================
 * HELPER
 * ========================================================= */
function prop_(kunci, bawaan) {
  const v = PropertiesService.getScriptProperties().getProperty(kunci);
  return v === null ? bawaan : v;
}

function sheet_(nama) {
  const sh = SpreadsheetApp.getActive().getSheetByName(nama);
  if (!sh) throw new Error('Sheet "' + nama + '" tidak ada. Jalankan setup() dulu.');
  return sh;
}

function buatSheet_(ss, nama, kolom) {
  let sh = ss.getSheetByName(nama);
  if (!sh) sh = ss.insertSheet(nama);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, kolom.length).setValues([kolom]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function kolom_(sh, nama) {
  const kepala = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const i = kepala.indexOf(nama);
  if (i < 0) throw new Error('Kolom "' + nama + '" tidak ditemukan.');
  return i + 1;
}

/** Baca seluruh sheet sekaligus (cepat), ubah jadi array objek. */
function bacaTabel_(nama) {
  const nilai = sheet_(nama).getDataRange().getValues();
  const kepala = nilai.shift().map(String);
  const hasil = [];
  nilai.forEach((baris, i) => {
    if (baris[0] === '' || baris[0] === null) return; // lewati baris kosong
    const o = { _baris: i + 2 };
    kepala.forEach((k, j) => { o[k] = baris[j]; });
    hasil.push(o);
  });
  return hasil;
}

function tambahBaris_(nama, obj) {
  const sh = sheet_(nama);
  const kepala = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  sh.appendRow(kepala.map(k => aman_(obj[k] === undefined ? '' : obj[k])));
}

function tulisBaris_(nama, baris, obj) {
  const sh = sheet_(nama);
  const lebar = sh.getLastColumn();
  const kepala = sh.getRange(1, 1, 1, lebar).getValues()[0].map(String);
  const lama = sh.getRange(baris, 1, 1, lebar).getValues()[0];
  const baru = kepala.map((k, j) => (obj[k] === undefined ? lama[j] : aman_(obj[k])));
  sh.getRange(baris, 1, 1, lebar).setValues([baru]);
}

/** Cegah formula injection: teks diawali = + - @ diberi tanda ' supaya tidak dijalankan sebagai rumus. */
function aman_(v) {
  if (typeof v !== 'string') return v;
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function teks_(v, label, min, maks) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (s.length < min) throw new Error(min <= 1 ? label + ' wajib diisi.' : label + ' terlalu pendek.');
  if (s.length > maks) throw new Error(label + ' maksimal ' + maks + ' karakter.');
  return s;
}

function angka_(v, label, min, maks, bulat) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > maks) throw new Error(label + ' tidak valid.');
  return bulat ? Math.floor(n) : n;
}

function urlGambar_(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (s.length > 500 || !/^https:\/\/[^\s"'<>]+$/i.test(s)) {
    throw new Error('Link gambar harus diawali https://');
  }
  return s;
}

function isAktif_(v) {
  return v === true || String(v).toUpperCase() === 'TRUE';
}

function parseItems_(v) {
  try { return JSON.parse(v) || []; } catch (e) { return []; }
}

function batasiFrekuensi_(kunci, maks, detik, pesan) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(kunci) || 0);
  if (n >= maks) throw new Error(pesan);
  cache.put(kunci, String(n + 1), detik);
}
