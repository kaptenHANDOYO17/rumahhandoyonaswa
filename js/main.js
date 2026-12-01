// ============================================================
//  Menu utama — SATU DUNIA SAJA, hanya untuk dimainkan berdua.
//  · Akunmu  -> selalu masuk sebagai HANDOYO
//  · Akun Naswa -> selalu masuk sebagai NASWA
//    (peran diklaim sekali, lalu terikat permanen ke akun — tidak bisa tertukar)
//  · Siapa pun yang online lebih dulu otomatis menjadi "server" dunia.
//  · Yang sedang offline karakternya dijalankan komputer (kehendak bebas).
//  · Progres satu dunia itu disimpan terus-menerus ke cloud + perangkat.
// ============================================================
import { Game, readSave, clearSave } from './game.js';
import { UI } from './ui.js';
import { Net, setNetConfig } from './net.js';
import { RelayNet } from './relay.js';
import { siapkanTombol } from './pasang.js';
import { SIM_NAMES } from './data.js';
import {
  Acct, DUNIA, PERAN, probe, cloud,
  pakaiPeran, peranTersimpan, lupakanPeran,
  masukDunia, siapaDiDunia, muatDunia, beat, resetDunia, bacaLokal,
} from './account.js';

const $ = (s) => document.querySelector(s);
const lobby = $('#lobby'), status = $('#lStatus');
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 760;
const quality = { low: mobile, shadows: !mobile, shadowSize: mobile ? 1024 : 2048 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function showPane(p) { document.querySelectorAll('.lpane').forEach((x) => (x.hidden = x.dataset.p !== p)); status.textContent = ''; if (p === 'dunia') { renderDunia(); siapkanTombol(); } }
function setStatus(t, bad) { status.textContent = t; status.classList.toggle('bad', !!bad); }
document.querySelectorAll('[data-pane]').forEach((b) => b.addEventListener('click', () => showPane(b.dataset.pane)));

// ---------------------------------------------------------------- awal
//  TANPA LOGIN. Buka alamatnya -> pilih "aku siapa" sekali -> masuk.
//  Tidak ada nama akun, tidak ada kata sandi, dan tidak ada satu pun langkah
//  yang bisa menggagalkan masuk gara-gara server sedang tidak bisa dihubungi.
(async () => {
  siapkanTombol();
  const peran = peranTersimpan();
  if (peran) { pakaiPeran(peran); showPane('dunia'); } else showPane('peran');
  // Server hanya diperiksa di belakang layar. Kalau tidak ada, game tetap jalan
  // penuh dari simpanan di perangkat ini.
  probe().then(() => { setNetConfig(Acct.config); tampilkanSumber(); }).catch(() => {});
})();

function tampilkanSumber() {
  const el = $('#lSumber'); if (!el) return;
  el.textContent = Acct.db ? '☁️ Progres juga dicadangkan ke cloud' : '💾 Progres tersimpan di perangkat ini';
}

// ---------------------------------------------------------------- pilih peran (sekali, tersimpan di perangkat)
document.querySelectorAll('[data-peran]').forEach((b) => b.addEventListener('click', () => {
  pakaiPeran(b.dataset.peran);
  showPane('dunia');
}));

// ---------------------------------------------------------------- satu dunia
async function renderDunia() {
  const pasangan = PERAN.find((p) => p !== Acct.peran);
  $('#lPeranKu').innerHTML = `Kamu <b>${esc(Acct.peran || '—')}</b> ${Acct.peran === 'Handoyo' ? '👨‍💻 suami · programmer' : '👩‍🎨 istri · pelukis'}`;
  const lok = bacaLokal();
  const hari = lok && lok.world ? Math.floor(lok.world.time / 1440) + 1 : null;
  $('#lInfoDunia').innerHTML = `
    <div class="lworld">
      <b>🏡 Rumah Handoyo &amp; Naswa</b>
      <span>${hari ? `📅 Terakhir sampai <b>hari ke-${hari}</b>` : '✨ Rumah masih baru — kalian mulai dari hari pertama'}</span>
      <span>${esc(pasangan)} dijalankan komputer sampai dia ikut masuk. Begitu dia buka, kalian langsung ketemu di rumah yang sama 💞</span>
      <span id="lSumber" class="muted"></span>
    </div>`;
  tampilkanSumber();
}
$('#lMasuk').addEventListener('click', () => masukKeDunia());
$('#lGantiPeran').addEventListener('click', () => {
  lupakanPeran(); showPane('peran');
});
$('#lReset').addEventListener('click', async () => {
  if (prompt('Ini akan MENGHAPUS progres dunia kalian berdua dan memulai dari hari ke-1. Ketik HAPUS untuk melanjutkan:') !== 'HAPUS') return;
  setStatus('Menghapus dunia…');
  try { await resetDunia(); clearSave(); setStatus('Dunia dikosongkan. Tekan "Masuk ke dunia" untuk mulai dari hari ke-1.'); renderDunia(); } catch (e) { setStatus(e.message, true); }
});


// ================================================================
//  MENJALANKAN GAME & MENYAMBUNGKAN DUA LAPTOP
//
//  Dulu kedua laptop berebut SATU identitas koneksi (griyaasri-hn-HNDNS),
//  jadi siapa pun yang masuk belakangan selalu ditolak dan tersangkut di
//  lobi — dan setelah keluar, identitasnya masih tertahan di server sinyal
//  sampai semenit, sehingga ia sendiri pun tidak bisa masuk lagi.
//
//  Sekarang:
//   · tiap pemain mendaftarkan identitas koneksi SENDIRI yang unik;
//   · database yang memutuskan siapa menjalankan dunia, bukan siapa cepat;
//   · kalau koneksi langsung diblokir jaringan, keduanya tetap masuk ke
//     dunia yang sama lewat relay di server.
// ================================================================
const PREFIX_ID = 'griyaasri-hn-' + DUNIA + '-';
const akuUser = () => (Acct.session && Acct.session.user) || '';

function start(opts) {
  lobby.classList.add('gone');
  const ui = new UI($('#hud'));
  const game = new Game({ ...opts, ui, quality });
  window.__game = game;
  game.init($('#view')); ui.attach(game); game.bgSim();
  if (opts.gallery && opts.gallery.length) game.hh.gallery = (game.hh.gallery || []).length ? game.hh.gallery : opts.gallery;
  window.addEventListener('beforeunload', () => { if (window.__game) { try { window.__game.net && window.__game.net.send({ t: 'bye' }); } catch (e) { /* abaikan */ } window.__game.saveOnExit(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && window.__game) window.__game.save(true); });
  setTimeout(() => lobby.remove(), 700);
  return game;
}

// Detak kehadiran: menandai dunia tetap hidup, mengumumkan identitas koneksi kita,
// dan memberi tahu siapa yang sedang menjalankan dunia.
function duniaLoop(g) {
  const tick = async () => {
    const j = await beat({
      peerId: g.peerId || null,
      mode: g.net && g.net.relay ? 'relay' : 'p2p',
      host: g.isHost, minta: g.isHost,
      hari: Math.floor(g.hh.world.time / 1440) + 1,
    });
    if (!j) return;
    if (g._aturBeat) g._aturBeat();
    g.duniaLive = j.live; g.pasanganInfo = j.pasangan;
    // Dunia tidak boleh terbelah dua. Kalau database bilang pasangan kita yang
    // menjalankan dunia padahal kita juga merasa server, kita yang mengalah
    // dan menyambung ke dia — supaya progres tetap satu.
    if (g.isHost && j.server && j.server !== akuUser() && !g._mengalah) {
      g._mengalah = true;
      g.save(true);                      // simpan dulu sebelum mengalah, jangan sampai ada yang hilang
      g.ui.toast(`${g.pasangan} sudah menjalankan dunia — menyambung ke dunianya supaya progres tetap satu…`, 'info', true);
      ambilAlih(g); return;
    }
    if (!g.isHost) g._mengalah = false;
    // Pasangan terdeteksi online tapi tak kunjung tersambung langsung?
    // Server menjemputnya lewat relay supaya mereka tetap satu dunia.
    if (g.isHost && !g.peerOnline && !(g.net && g.net.relay)) nyalakanRelayHost(g);
  };
  const atur = () => {
    const perlu = g.peerOnline ? 15000 : 5000;        // rapat saat menunggu, longgar saat sudah berdua
    if (g._beatMs === perlu) return;
    g._beatMs = perlu; clearInterval(g._beatIv); g._beatIv = setInterval(tick, perlu);
  };
  tick(); atur(); g._aturBeat = atur;
}

// ---------------- penangan sambungan ----------------
function siapkanHost(g, net, aku, pasangan, idKu) {
  g.peran = aku; g.pasangan = pasangan; g.duniaKode = DUNIA; g.roomCode = DUNIA; g.peerId = idKu || null;
  g.hh.sims[pasangan].autonomy = true; g.hh.sims[pasangan].dijalankanKomputer = true;
  hostHandlers(g, net, pasangan);
  if (cloud()) duniaLoop(g);              // tanpa database, tidak ada yang perlu ditanyakan
  g.save(true);
}
function hostHandlers(g, net, pasangan) {
  if (!net) return;                       // main sendiri dulu; pasangan dijalankan komputer
  net.onMsg = (m) => g.onNet(m);
  net.onOpen = () => {
    g.peerOnline = true; g._sent = null;
    g.hh.sims[pasangan].autonomy = false; g.hh.sims[pasangan].dijalankanKomputer = false;
    g.ui.toast(`${pasangan} masuk — sekarang kalian main bersama 💞`, 'good', true);
    g.ui.refresh();
    if (g.ui.voiceOn && net.callRemote) setTimeout(() => net.callRemote(), 1000);
  };
  net.onClose = () => {
    if (!g.peerOnline) return;
    g.peerOnline = false; g.hh.sims[pasangan].autonomy = true; g.hh.sims[pasangan].dijalankanKomputer = true;
    g.save(true); g.ui.refresh();
    g.ui.toast(`${pasangan} keluar — progres tersimpan, ${pasangan} dijalankan komputer 🤖`, 'info', true);
  };
}
function siapkanTamu(g, net, aku, idKu) {
  g.peran = aku; g.pasangan = SIM_NAMES.find((n) => n !== aku); g.duniaKode = DUNIA; g.roomCode = DUNIA; g.peerId = idKu || null;
  g.linkHilang = () => ambilAlih(g);
  net.onMsg = (x) => g.onNet(x);
  net.onClose = () => ambilAlih(g);
  duniaLoop(g);
}

// ---------------- masuk ke dunia ----------------
//  TANPA DATABASE. Dua pemain, dua identitas koneksi yang sudah pasti:
//      griyaasri-hn-HNDNS-Handoyo   dan   griyaasri-hn-HNDNS-Naswa
//  Jadi tidak ada lagi yang perlu ditanyakan ke server soal "siapa yang online".
//
//  Aturannya sederhana dan tidak pernah rebutan:
//   1. Ketuk pintu pasangan. Kalau dia sudah di dalam -> kita jadi tamu.
//   2. Kalau belum ada -> kita yang buka rumah, lalu menunggu sambil main.
//  Naswa menunggu sebentar sebelum mengetuk, supaya kalau keduanya membuka
//  di detik yang sama, Handoyo-lah yang jadi tuan rumah — bukan dua-duanya.
//
//  Yang paling penting: TIDAK ADA satu langkah pun di sini yang bisa
//  menggagalkan masuk. Apa pun yang terjadi dengan jaringan, rumahnya tetap
//  terbuka dari simpanan di perangkat ini.
async function masukKeDunia() {
  const aku = Acct.peran;
  if (!aku) return showPane('peran');
  const pasangan = PERAN.find((n) => n !== aku);
  const idKu = PREFIX_ID + aku, idPasangan = PREFIX_ID + pasangan;

  if (aku === 'Naswa') { setStatus('Menyiapkan rumah…'); await sleep(1500); }

  let net = null;
  try { net = new Net(aku.toLowerCase()); net.myId = idKu; } catch (e) { net = null; }

  // 1 — ketuk pintu pasangan
  if (net) {
    setStatus(`Melihat apakah ${pasangan} sudah di rumah…`);
    try {
      const hasil = await sambungKe(net, idPasangan, aku);
      if (hasil && hasil.t === 'welcome') return mulaiTamu(net, hasil, aku, idKu);
    } catch (e) { /* belum ada / diblokir — kita saja yang buka rumah */ }
  }

  // 2 — kita yang buka rumah
  setStatus('Membuka rumah…');
  if (net && net.peer && net.peer.open && !net.peer.destroyed) {
    // Peer kita sudah terdaftar waktu mengetuk tadi dan sudah siap menerima
    // sambungan. Tinggal ganti peran jadi tuan rumah — tidak perlu daftar ulang.
    net.isHost = true; net.peerId = net.peer.id || idKu;
  } else {
    try { net && net.destroy(); } catch (e) { /* abaikan */ }
    net = new Net(aku.toLowerCase()); net.myId = idKu;
    let siap = false;
    for (let c = 0; c < 2 && !siap; c++) {
      try { await net.daftar(c ? idKu + '-' + Math.random().toString(36).slice(2, 5) : idKu); siap = true; }
      catch (e) { if (c) { try { net.destroy(); } catch (e2) { /* abaikan */ } net = null; } else await sleep(1200); }
    }
  }

  // 3 — kalau sambungan langsung sama sekali tidak bisa dipakai, coba relay
  //     (hanya kalau database memang dipasang). Kalau tidak ada juga, tetap main.
  if (!net) {
    try { if (cloud()) return await masukLewatRelay(aku, pasangan, 'Sambungan langsung tidak bisa dibuka.'); } catch (e) { /* abaikan */ }
    return mulaiHost(null, aku, pasangan, idKu);
  }
  return mulaiHost(net, aku, pasangan, idKu);
}

function sambungKe(net, idTujuan, aku) {
  return new Promise((resolve) => {
    let selesai = false; const beres = (v) => { if (!selesai) { selesai = true; resolve(v); } };
    net.onFull = () => beres('penuh');
    net.onMsg = (m) => { if (m.t === 'welcome') beres(m); };
    net.sambung(idTujuan, { peran: aku, user: akuUser() }).catch((e) => beres(e));
    setTimeout(() => beres(new Error('timeout')), 10000);
  });
}

async function mulaiHost(net, aku, pasangan, idKu) {
  const best = await muatDunia();
  let data = best && best.data; let pindahan = false;
  if (!data) { const lama = readSave(); if (lama && lama.world) { data = lama; pindahan = true; } }
  const g = start({ mode: 'host', mySims: [aku, 'Oyen', 'Kapi'], net, save: data, gallery: (best && best.gallery) || [] });
  siapkanHost(g, net, aku, pasangan, idKu);
  const hari = data ? Math.floor(data.world.time / 1440) + 1 : 1;
  g.ui.toast(
    data
      ? `Selamat datang kembali — hari ke-${hari} 💾. Kamu ${aku}; ${pasangan} dijalankan komputer sampai dia ikut masuk.`
      : `Selamat datang di rumah kalian 🏡 Kamu ${aku}; ${pasangan} dijalankan komputer sampai dia ikut masuk.`,
    'good', true,
  );
}
function mulaiTamu(net, m, aku, idKu) {
  const punyaku = (m.mySims && m.mySims.includes(aku)) ? m.mySims : [aku];
  const g = start({ mode: 'guest', mySims: [...punyaku, 'Oyen', 'Kapi'], net });
  siapkanTamu(g, net, aku, idKu);
  g.ui.toast(`Masuk dunia sebagai ${aku} 💞 — ${g.pasangan} sedang menjalankan dunia`, 'good', true);
}

// ---------------- jalan cadangan: lewat server (relay) ----------------
async function masukLewatRelay(aku, pasangan, alasan) {
  setStatus('Mencoba lewat server…');
  const j = await beat({ mode: 'relay', minta: false, hari: 0 });
  if (j && j.server && j.server !== akuUser()) {
    const net = new RelayNet({ sebagai: 'guest', peran: aku });
    const g = start({ mode: 'guest', mySims: [aku, 'Oyen', 'Kapi'], net });
    siapkanTamu(g, net, aku, null);
    net.send({ t: 'hello', uid: akuUser(), peran: aku, relay: true });
    g.ui.toast(`${alasan} Kalian tetap main di dunia yang sama lewat server 🛰️ — gerakan terasa sedikit lebih lambat dan obrolan suara tidak tersedia di mode ini.`, 'info', true);
    return;
  }
  const best = await muatDunia();
  const net = new RelayNet({ sebagai: 'host', peran: aku });
  const g = start({ mode: 'host', mySims: [aku, 'Oyen', 'Kapi'], net, save: best && best.data, gallery: (best && best.gallery) || [] });
  siapkanHost(g, net, aku, pasangan, null);
  g.ui.toast(`${alasan} Kamu menjalankan dunia; ${pasangan} akan menyusul lewat server 🛰️`, 'info', true);
}
// Server menjemput pasangan lewat relay kalau ia terdeteksi online
// tapi koneksi langsung tak kunjung terbentuk.
function nyalakanRelayHost(g) {
  if (g._relayHost) return; g._relayHost = true;
  const relay = new RelayNet({ sebagai: 'host', peran: g.peran });
  relay.onMsg = (m) => g.onNet(m);
  relay.onOpen = () => {
    const lama = g.net; g.net = relay; g._sent = null;
    try { lama && lama.relay !== true && lama.destroy && lama.destroy(); } catch (e) { /* abaikan */ }
    g.peerOnline = true;
    g.hh.sims[g.pasangan].autonomy = false; g.hh.sims[g.pasangan].dijalankanKomputer = false;
    g.ui.toast(`${g.pasangan} masuk lewat server 🛰️ — kalian tetap main di dunia yang sama.`, 'good', true);
    g.ui.refresh();
  };
  relay.onClose = () => {
    if (g.net !== relay) return;
    g._relayHost = false;
    g.peerOnline = false;
    g.hh.sims[g.pasangan].autonomy = true; g.hh.sims[g.pasangan].dijalankanKomputer = true;
    g.save(true); g.ui.refresh();
  };
}

// ---------------- pasangan terputus: sambung ulang / ambil alih ----------------
async function ambilAlih(g) {
  if (g._ambil) return; g._ambil = true;
  g.ui.toast('Pasanganmu terputus… mencoba menyambung lagi ⏳', 'info', true);
  const aku = g.peran || 'Naswa'; const pasangan = SIM_NAMES.find((n) => n !== aku);
  for (let i = 0; i < 8; i++) {
    await sleep(i ? 4000 : 2500);
    const j = await beat({ peerId: g.peerId, mode: g.net && g.net.relay ? 'relay' : 'p2p', minta: false, hari: Math.floor(g.hh.world.time / 1440) + 1 });
    // pasangan masih menjalankan dunia → sambung lagi ke identitas koneksinya
    if (j && j.server && j.server !== akuUser() && j.pasangan && j.pasangan.peerId) {
      const n1 = new Net(akuUser()); n1.myId = (g.peerId || PREFIX_ID + aku) + '-r' + i;
      const hasil = await sambungKe(n1, j.pasangan.peerId, aku);
      if (hasil && hasil.t === 'welcome') {
        try { g.net && g.net.destroy && g.net.destroy(); } catch (e) { /* abaikan */ }
        g.net = n1; siapkanTamu(g, n1, aku, n1.myId); clearInterval(g._beatIv); duniaLoop(g);
        g._ambil = false; g.ui.toast('Tersambung lagi ke pasanganmu ✅', 'good'); return;
      }
      n1.destroy();
    }
    // tidak ada server lain → kita yang ambil alih dunia
    if (!j || !j.server || j.server === akuUser()) {
      const idBaru = PREFIX_ID + aku + '-' + Math.random().toString(36).slice(2, 6);
      const n2 = new Net(akuUser()); n2.myId = idBaru;
      try {
        await n2.daftar(idBaru);
        await beat({ peerId: idBaru, mode: 'p2p', minta: true, host: true, hari: Math.floor(g.hh.world.time / 1440) + 1 });
        try { g.net && g.net.destroy && g.net.destroy(); } catch (e) { /* abaikan */ }
        g.becomeHost(n2); g.peerId = idBaru;
        hostHandlers(g, n2, pasangan); clearInterval(g._beatIv); duniaLoop(g);
        g.hh.sims[pasangan].dijalankanKomputer = true; g.ui.refresh();
        g._ambil = false;
        g.ui.toast(`Sekarang kamu yang menjalankan dunia 🏠 — progres aman, ${pasangan} dijalankan komputer`, 'good', true);
        return;
      } catch (e) { n2.destroy(); }
    }
  }
  // benar-benar tidak bisa P2P: lanjut lewat server supaya tetap bisa main
  g._ambil = false;
  if (!(g.net && g.net.relay)) {
    const jj = await beat({ peerId: g.peerId, mode: 'relay', minta: false, hari: Math.floor(g.hh.world.time / 1440) + 1 });
    const akuTamu = !!(jj && jj.server && jj.server !== akuUser());
    const relay = new RelayNet({ sebagai: akuTamu ? 'guest' : 'host', peran: aku });
    try { g.net && g.net.destroy && g.net.destroy(); } catch (e) { /* abaikan */ }
    g.net = relay;
    if (akuTamu) {
      g.mode = 'guest'; g.snapBase = null; g._mengalah = false;
      siapkanTamu(g, relay, aku, g.peerId);
      relay.send({ t: 'hello', uid: akuUser(), peran: aku, relay: true });
      g.ui.toast(`Dialihkan lewat server 🛰️ — kamu bergabung ke dunia yang dijalankan ${pasangan}. Progres tetap satu.`, 'info', true);
    } else {
      g.mode = 'host';
      hostHandlers(g, relay, pasangan);
      g.ui.toast('Koneksi langsung tidak bisa dipulihkan — dialihkan lewat server 🛰️. Progres tetap aman.', 'info', true);
    }
    clearInterval(g._beatIv); duniaLoop(g);
  }
}
