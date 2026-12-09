/**
 * Penghubung frontend (GitHub) ↔ backend (Apps Script).
 * Semua komunikasi ke server lewat fungsi panggilApi().
 */
async function panggilApi(action, data = {}, token = null) {
  if (!API_URL || API_URL.includes('TEMPEL_URL')) {
    throw new Error('API_URL belum diisi di js/config.js');
  }
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      // text/plain supaya tidak kena masalah CORS (preflight) di Apps Script
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, data, token }),
    });
  } catch (e) {
    throw new Error('Tidak bisa terhubung ke server. Periksa koneksi internet.');
  }
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'Terjadi kesalahan.');
  return json.data;
}

function rupiah(n) {
  return 'Rp' + Number(n || 0).toLocaleString('id-ID');
}

function $(id) {
  return document.getElementById(id);
}

/**
 * Membuat elemen HTML dengan aman.
 * Teks selalu dimasukkan sebagai teks biasa (bukan innerHTML) → aman dari XSS.
 */
function el(tag, props = {}, ...anak) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  anak.flat().forEach(a => {
    if (a === null || a === undefined || a === false) return;
    node.append(a instanceof Node ? a : String(a));
  });
  return node;
}

/** Gambar hanya ditampilkan kalau link-nya https:// */
function gambarAman(url, alt) {
  const cadangan = () => el('div', { className: 'gambar-kosong' }, '🛍️');
  if (!/^https:\/\//i.test(url || '')) return cadangan();
  const img = el('img', { src: url, alt: alt || '', loading: 'lazy', className: 'gambar' });
  img.addEventListener('error', () => img.replaceWith(cadangan()));
  return img;
}

let _timerToast;
function toast(pesan) {
  let t = $('toast');
  if (!t) {
    t = el('div', { id: 'toast', className: 'toast' });
    document.body.append(t);
  }
  t.textContent = pesan;
  t.classList.add('tampil');
  clearTimeout(_timerToast);
  _timerToast = setTimeout(() => t.classList.remove('tampil'), 2000);
}
