/** Halaman admin */
const STATUS = ['Baru', 'Diproses', 'Dikirim', 'Selesai', 'Batal'];
let token = ambilToken();
let produkAdmin = [];

/* ---------- Token sesi (hilang saat tab ditutup) ---------- */
function ambilToken() {
  try { return sessionStorage.getItem('tokenAdmin'); } catch (e) { return null; }
}
function setToken(t) {
  token = t;
  try {
    if (t) sessionStorage.setItem('tokenAdmin', t);
    else sessionStorage.removeItem('tokenAdmin');
  } catch (e) { /* abaikan */ }
}

/** Panggil API admin; kalau sesi habis, kembali ke halaman login */
async function api(action, data) {
  try {
    return await panggilApi(action, data, token);
  } catch (e) {
    if (e.message === 'SESI_HABIS') {
      setToken(null);
      tampilLogin('Sesi habis, silakan masuk lagi.');
      throw new Error('Sesi habis.');
    }
    throw e;
  }
}

/* ---------- Login / logout ---------- */
function tampilLogin(pesan = '') {
  $('halLogin').hidden = false;
  $('halAdmin').hidden = true;
  $('btnKeluar').hidden = true;
  $('pesanLogin').textContent = pesan;
}
function tampilAdmin() {
  $('halLogin').hidden = true;
  $('halAdmin').hidden = false;
  $('btnKeluar').hidden = false;
  muatProduk();
}

$('formLogin').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const btn = $('btnMasuk');
  btn.disabled = true;
  $('pesanLogin').textContent = '';
  try {
    const hasil = await panggilApi('loginAdmin', { password: new FormData(ev.target).get('password') });
    setToken(hasil.token);
    ev.target.reset();
    tampilAdmin();
  } catch (e) {
    $('pesanLogin').textContent = e.message;
    $('pesanLogin').classList.add('error');
  } finally {
    btn.disabled = false;
  }
});

$('btnKeluar').addEventListener('click', async () => {
  try { await panggilApi('logoutAdmin', {}, token); } catch (e) { /* abaikan */ }
  setToken(null);
  tampilLogin('Kamu sudah keluar.');
});

/* ---------- Tab ---------- */
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('aktif', b === btn));
    document.querySelectorAll('.tab-isi').forEach(t => { t.hidden = t.id !== btn.dataset.tab; });
    if (btn.dataset.tab === 'tabPesanan') muatPesanan();
  });
});

/* ---------- Produk ---------- */
async function muatProduk() {
  const tbody = $('tabelProduk');
  tbody.replaceChildren(el('tr', {}, el('td', { colSpan: 5, className: 'info' }, 'Memuat...')));
  try {
    produkAdmin = await api('adminProduk');
    renderTabelProduk();
  } catch (e) {
    tbody.replaceChildren(el('tr', {}, el('td', { colSpan: 5, className: 'pesan error' }, e.message)));
  }
}

function renderTabelProduk() {
  const tbody = $('tabelProduk');
  tbody.replaceChildren();
  if (!produkAdmin.length) {
    tbody.append(el('tr', {}, el('td', { colSpan: 5, className: 'info' }, 'Belum ada produk.')));
    return;
  }
  produkAdmin.forEach(p => {
    tbody.append(
      el('tr', {},
        el('td', {}, p.nama),
        el('td', {}, rupiah(p.harga)),
        el('td', {}, p.stok),
        el('td', {}, el('span', { className: 'label ' + (p.aktif ? 'hijau' : 'abu') }, p.aktif ? 'Tampil' : 'Disembunyikan')),
        el('td', { className: 'aksi-sel' },
          el('button', { className: 'btn-kedua kecil', onclick: () => isiFormEdit(p) }, 'Edit'),
          el('button', { className: 'btn-kedua kecil', onclick: () => toggleTampil(p) }, p.aktif ? 'Sembunyikan' : 'Tampilkan')
        )
      )
    );
  });
}

function isiFormEdit(p) {
  const f = $('formProduk');
  f.produkId.value = p.id;
  f.nama.value = p.nama;
  f.harga.value = p.harga;
  f.stok.value = p.stok;
  f.gambar.value = p.gambar;
  f.deskripsi.value = p.deskripsi;
  f.aktif.checked = p.aktif;
  $('judulForm').textContent = 'Edit Produk';
  $('btnBatalEdit').hidden = false;
  f.scrollIntoView({ behavior: 'smooth' });
}

function resetForm() {
  const f = $('formProduk');
  f.reset();
  f.produkId.value = '';
  $('judulForm').textContent = 'Tambah Produk';
  $('btnBatalEdit').hidden = true;
}
$('btnBatalEdit').addEventListener('click', resetForm);

async function toggleTampil(p) {
  try {
    await api('simpanProduk', { ...p, aktif: !p.aktif });
    toast(p.aktif ? 'Produk disembunyikan' : 'Produk ditampilkan');
    muatProduk();
  } catch (e) {
    toast(e.message);
  }
}

$('formProduk').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const btn = $('btnSimpan');
  const pesan = $('pesanProduk');
  btn.disabled = true;
  pesan.textContent = '';
  pesan.classList.remove('error');
  try {
    await api('simpanProduk', {
      id: f.produkId.value,
      nama: f.nama.value,
      harga: f.harga.value,
      stok: f.stok.value,
      gambar: f.gambar.value,
      deskripsi: f.deskripsi.value,
      aktif: f.aktif.checked,
    });
    toast('Produk tersimpan');
    resetForm();
    muatProduk();
  } catch (e) {
    pesan.textContent = e.message;
    pesan.classList.add('error');
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Pesanan ---------- */
async function muatPesanan() {
  const wadah = $('daftarPesanan');
  wadah.replaceChildren(el('p', { className: 'info' }, 'Memuat pesanan...'));
  try {
    const daftar = await api('daftarPesanan');
    wadah.replaceChildren();
    if (!daftar.length) {
      wadah.append(el('p', { className: 'info' }, 'Belum ada pesanan.'));
      return;
    }
    daftar.forEach(o => wadah.append(kartuPesanan(o)));
  } catch (e) {
    wadah.replaceChildren(el('p', { className: 'pesan error' }, e.message));
  }
}

function kartuPesanan(o) {
  const pilihStatus = el('select', { disabled: o.status === 'Batal' },
    STATUS.map(s => el('option', { value: s, selected: s === o.status }, s))
  );
  pilihStatus.addEventListener('change', async () => {
    const baru = pilihStatus.value;
    if (baru === 'Batal' && !confirm('Batalkan pesanan ' + o.id + '? Stok akan dikembalikan.')) {
      pilihStatus.value = o.status;
      return;
    }
    pilihStatus.disabled = true;
    try {
      await api('ubahStatus', { id: o.id, status: baru });
      toast('Status diubah ke ' + baru);
      muatPesanan();
      if (baru === 'Batal') muatProduk();
    } catch (e) {
      toast(e.message);
      pilihStatus.value = o.status;
      pilihStatus.disabled = false;
    }
  });

  const hp = String(o.hp).replace(/\D/g, '');
  const hpWa = hp.startsWith('0') ? '62' + hp.slice(1) : hp;

  return el('article', { className: 'kotak pesanan status-' + o.status.toLowerCase() },
    el('div', { className: 'pesanan-kepala' },
      el('div', {}, el('strong', {}, o.id), el('div', { className: 'info' }, o.tanggal)),
      pilihStatus
    ),
    el('p', {}, o.nama, ' · ',
      el('a', { href: 'https://wa.me/' + hpWa, target: '_blank', rel: 'noopener' }, o.hp)),
    el('p', { className: 'info' }, o.alamat),
    o.catatan ? el('p', { className: 'info' }, 'Catatan: ' + o.catatan) : null,
    el('ul', { className: 'daftar-item' },
      o.items.map(i => el('li', {}, i.nama + ' × ' + i.qty + ' = ' + rupiah(i.subtotal)))
    ),
    el('p', { className: 'harga' }, 'Total: ' + rupiah(o.total))
  );
}
$('btnMuatPesanan').addEventListener('click', muatPesanan);

/* ---------- Mulai ---------- */
if (token) tampilAdmin();
else tampilLogin();
