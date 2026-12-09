/** Halaman toko (pembeli) */
const state = {
  produk: [],
  keranjang: muatKeranjang(), // { idProduk: jumlah }
  toko: { nama: 'Pasar Sederhana', wa: '' },
};

/* ---------- Penyimpanan keranjang di browser ---------- */
function muatKeranjang() {
  try { return JSON.parse(localStorage.getItem('keranjang') || '{}'); } catch (e) { return {}; }
}
function simpanKeranjang() {
  try { localStorage.setItem('keranjang', JSON.stringify(state.keranjang)); } catch (e) { /* abaikan */ }
}
function cariProduk(id) {
  return state.produk.find(p => p.id === id);
}
/** Buang produk yang sudah tidak ada & sesuaikan jumlah dengan stok terbaru */
function rapikanKeranjang() {
  for (const id of Object.keys(state.keranjang)) {
    const p = cariProduk(id);
    if (!p || p.stok <= 0) delete state.keranjang[id];
    else state.keranjang[id] = Math.min(state.keranjang[id], p.stok);
  }
  simpanKeranjang();
}

/* ---------- Mulai ---------- */
async function mulai() {
  try {
    const [toko, produk] = await Promise.all([panggilApi('infoToko'), panggilApi('daftarProduk')]);
    state.toko = toko;
    state.produk = produk;
    $('namaToko').textContent = toko.nama;
    document.title = toko.nama;
    rapikanKeranjang();
    renderProduk();
    renderKeranjang();
    $('statusMuat').hidden = true;
  } catch (e) {
    $('statusMuat').textContent = 'Gagal memuat produk: ' + e.message;
  }
}

/* ---------- Daftar produk ---------- */
function renderProduk() {
  const kata = $('cari').value.trim().toLowerCase();
  const wadah = $('daftarProduk');
  wadah.replaceChildren();
  const daftar = state.produk.filter(p => p.nama.toLowerCase().includes(kata));
  if (!daftar.length) {
    wadah.append(el('p', { className: 'info' }, state.produk.length ? 'Produk tidak ditemukan.' : 'Belum ada produk.'));
    return;
  }
  daftar.forEach(p => {
    const habis = p.stok <= 0;
    wadah.append(
      el('article', { className: 'kartu' },
        gambarAman(p.gambar, p.nama),
        el('div', { className: 'kartu-isi' },
          el('h3', {}, p.nama),
          el('p', { className: 'deskripsi' }, p.deskripsi),
          el('p', { className: 'harga' }, rupiah(p.harga)),
          el('p', { className: 'stok' }, habis ? 'Stok habis' : 'Stok: ' + p.stok),
          el('button', {
            className: 'btn-utama',
            disabled: habis,
            onclick: () => tambahKeKeranjang(p.id),
          }, habis ? 'Habis' : '+ Keranjang')
        )
      )
    );
  });
}

/* ---------- Keranjang ---------- */
function tambahKeKeranjang(id) {
  const p = cariProduk(id);
  if (!p) return;
  const sekarang = state.keranjang[id] || 0;
  if (sekarang >= p.stok) return toast('Stok tidak mencukupi');
  state.keranjang[id] = sekarang + 1;
  simpanKeranjang();
  renderKeranjang();
  toast('Ditambahkan ke keranjang');
}

function ubahJumlah(id, selisih) {
  const p = cariProduk(id);
  const baru = (state.keranjang[id] || 0) + selisih;
  if (baru <= 0) delete state.keranjang[id];
  else if (p && baru > p.stok) return toast('Stok tidak mencukupi');
  else state.keranjang[id] = baru;
  simpanKeranjang();
  renderKeranjang();
}

function renderKeranjang() {
  const isi = $('isiKeranjang');
  isi.replaceChildren();
  let total = 0;
  let jumlahItem = 0;

  for (const [id, qty] of Object.entries(state.keranjang)) {
    const p = cariProduk(id);
    if (!p) continue;
    total += p.harga * qty;
    jumlahItem += qty;
    isi.append(
      el('div', { className: 'baris-keranjang' },
        el('div', {},
          el('div', { className: 'nama-item' }, p.nama),
          el('div', { className: 'info' }, rupiah(p.harga) + ' × ' + qty + ' = ' + rupiah(p.harga * qty))
        ),
        el('div', { className: 'pengatur' },
          el('button', { onclick: () => ubahJumlah(id, -1), 'aria-label': 'Kurangi' }, '−'),
          el('span', {}, qty),
          el('button', { onclick: () => ubahJumlah(id, 1), 'aria-label': 'Tambah' }, '+')
        )
      )
    );
  }
  if (!jumlahItem) isi.append(el('p', { className: 'info' }, 'Keranjang masih kosong.'));

  $('jumlahKeranjang').textContent = jumlahItem;
  $('totalKeranjang').textContent = rupiah(total); // hanya tampilan; total resmi dihitung server
  $('btnPesan').disabled = jumlahItem === 0;
}

/* ---------- Checkout ---------- */
function tampilPesan(teks, error = false) {
  const p = $('pesanCheckout');
  p.textContent = teks;
  p.classList.toggle('error', error);
}

$('formCheckout').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const items = Object.entries(state.keranjang).map(([id, qty]) => ({ id, qty }));
  if (!items.length) return tampilPesan('Keranjang masih kosong.', true);

  const f = new FormData(ev.target);
  const pembeli = {
    nama: f.get('nama'),
    hp: f.get('hp'),
    alamat: f.get('alamat'),
    catatan: f.get('catatan'),
  };
  const btn = $('btnPesan');
  btn.disabled = true;
  btn.textContent = 'Memproses...';
  tampilPesan('');

  try {
    const hasil = await panggilApi('buatPesanan', { ...pembeli, items });
    state.keranjang = {};
    simpanKeranjang();
    ev.target.reset();
    tampilSukses(hasil, pembeli);
    try { state.produk = await panggilApi('daftarProduk'); } catch (e) { /* abaikan */ }
    renderProduk();
  } catch (e) {
    tampilPesan(e.message, true);
  } finally {
    btn.textContent = 'Buat Pesanan';
    renderKeranjang();
  }
});

function tampilSukses(hasil, pembeli) {
  $('noPesanan').textContent = hasil.id;
  $('totalPesanan').textContent = rupiah(hasil.total);

  const link = $('linkWa');
  if (state.toko.wa) {
    const daftar = hasil.items.map(i => '- ' + i.nama + ' x' + i.qty + ' = ' + rupiah(i.subtotal)).join('\n');
    const teks =
      'Halo ' + state.toko.nama + ', saya mau konfirmasi pesanan.\n\n' +
      'No. pesanan: ' + hasil.id + '\n' + daftar + '\n' +
      'Total: ' + rupiah(hasil.total) + '\n\n' +
      'Nama: ' + pembeli.nama + '\nAlamat: ' + pembeli.alamat;
    link.href = 'https://wa.me/' + state.toko.wa + '?text=' + encodeURIComponent(teks);
    link.hidden = false;
  } else {
    link.hidden = true;
  }
  $('panelKeranjang').hidden = true;
  $('panelSukses').hidden = false;
}

/* ---------- Panel buka/tutup ---------- */
$('btnKeranjang').addEventListener('click', () => { $('panelKeranjang').hidden = false; });
document.querySelectorAll('.panel').forEach(panel => {
  panel.addEventListener('click', (ev) => {
    if (ev.target === panel || ev.target.closest('[data-tutup]')) panel.hidden = true;
  });
});
$('cari').addEventListener('input', renderProduk);

mulai();
