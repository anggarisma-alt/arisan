
/* ArisanKu — frontend statis (GitHub Pages). Backend: GAS REST API via fetch (POST text/plain). */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => 'Rp' + Number(n || 0).toLocaleString('id-ID');
const ic = (n, c = '') => `<svg class="ic ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem('ak_' + k); localStorage.setItem('ak_' + k, v); } catch (e) { return null; } };
const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
const fdate = s => s ? new Date(s + 'T00:00:00Z').toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-';
const empty = t => `<div class="empty">${esc(t)}</div>`;
const S = { token: null, user: null, d: null, page: 'home', aid: null, tab: 'ringkas', jid: null, f: 'aktif' };
const V = {}, T = {};

/* ---------- Jaringan (fetch ke GAS), sesi, cache SWR ---------- */
const Perf = { last: null, log(a, total, srv) { this.last = { a, total: Math.round(total), server: srv, net: Math.round(total - srv) }; if (total > 3000) console.warn('[Perf] lambat', this.last); } };
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const lsd = k => { try { localStorage.removeItem('ak_' + k); } catch (e) { } };
const BOOT_TTL = 60000;   // data dianggap segar 60 dtk (SWR)
async function rpc(action, data, reqId, tmo) {
  let err;
  for (let i = 0; i < 3; i++) {   // retry otomatis; aman untuk tulis karena reqId sama (idempoten di server)
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), tmo), t0 = performance.now();
    try {
      const res = await fetch(GAS_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token: S.token, data, reqId }), signal: ac.signal });
      clearTimeout(tm);
      const r = await res.json(); Perf.log(action, performance.now() - t0, r.ms || 0); return r;
    } catch (e) { clearTimeout(tm); err = e; if (i < 2) await new Promise(s => setTimeout(s, 700 * (i + 1))); }
  }
  throw new Error(navigator.onLine ? 'Server tidak merespons. Coba lagi.' : 'Anda sedang offline.');
}
let busyN = 0;
function busy(on) { busyN += on ? 1 : -1; $('#bar').classList.toggle('on', busyN > 0); }
function call(action, data, ok, fail, write) {
  busy(true);
  rpc(action, data, write ? rid() : null, write ? 90000 : 25000).then(r => {
    busy(false);
    if (r && r.success) ok && ok(r.data);
    else if (r && r.auth) logout(true);
    else { toast((r && r.message) || 'Terjadi kesalahan.', 'err'); fail && fail(r); }
  }).catch(e => { busy(false); toast(e.message, 'err'); fail && fail(e); });
}
function act(action, data, msg, after) {
  call(action, data, r => { toast(msg || 'Berhasil disimpan', 'ok'); closeSheet(); refresh(after && (() => after(r))); }, null, true);
}
function prep(d) { S.d = d; S.user = d.user; d.U = Object.fromEntries(d.users.map(u => [u.id, u])); d.A = Object.fromEntries(d.arisan.map(a => [a.id, a])); return d; }
function saveLocal() { if (!S.d) return; const { U, A, ...raw } = S.d; ls('boot', JSON.stringify({ t: S.t || Date.now(), d: raw })); }
function refresh(cb) {
  call('bootstrap', {}, d => { prep(d); S.t = Date.now(); saveLocal(); render(); cb && cb(); },
    () => { if (!S.d) $('#app').innerHTML = '<div class="empty">Gagal memuat data.<div class="btns" style="justify-content:center"><button class="btn" onclick="refresh()">Coba lagi</button></div></div>'; });
}
function logout(expired) {
  lsd('tok'); lsd('boot');
  Object.assign(S, { token: null, user: null, d: null, page: 'home', aid: null }); closeSheet(); location.hash = ''; render();
  if (expired === true) toast('Sesi berakhir, silakan login ulang.', 'err');
}
function verifyIuran(id, st) {   // optimistic UI: tampil dulu, simpan di belakang layar
  const i = S.d.iuran.find(x => x.id === id), old = { ...i };
  Object.assign(i, st === 'Lunas' ? { status: 'Lunas', tgl_bayar: i.tgl_bayar || today() } : { status: 'Belum Bayar', bukti_id: '', tgl_bayar: '' });
  render(); toast(st === 'Lunas' ? 'Ditandai lunas' : 'Bukti ditolak', 'ok');
  call('verify', { id, status: st }, () => refresh(), () => { Object.assign(i, old); render(); }, true);
}

/* ---------- Helper data ---------- */
const mem = aid => S.d.member.filter(m => m.id_arisan === aid && m.status === 'aktif').sort((a, b) => a.no_urut - b.no_urut);
const jad = aid => S.d.jadwal.filter(j => j.id_arisan === aid).sort((a, b) => a.putaran_ke - b.putaran_ke);
const nextJ = aid => jad(aid).find(j => j.status !== 'Selesai');
const iur = jid => S.d.iuran.filter(i => i.id_jadwal === jid);
const jOf = id => S.d.jadwal.find(j => j.id === id) || {};
const penerimaOf = jid => S.d.penerima.find(p => p.id_jadwal === jid);
const stat = i => (i.status === 'Belum Bayar' && jOf(i.id_jadwal).tanggal < today()) ? 'Terlambat' : i.status;
const isAdmin = () => S.user.role === 'admin';
const canPay = aid => isAdmin() || S.d.member.some(m => m.id_arisan === aid && m.id_user === S.user.id && m.peran_arisan === 'bendahara' && m.status === 'aktif');
const unpaid = s => s === 'Belum Bayar' || s === 'Terlambat';
const badge = s => `<span class="bd ${({ Lunas: 'ok', 'Menunggu Verifikasi': 'warn', 'Belum Bayar': 'mute', Terlambat: 'err', Selesai: 'ok', Terjadwal: 'info', Libur: 'warn' })[s] || 'mute'}">${esc(s)}</span>`;
const hue = s => 205 + [...s].reduce((a, c) => a + c.charCodeAt(0), 0) % 35;
const nm = id => esc((S.d.U[id] || {}).nama || '-');

/* ---------- Router ---------- */
function render() {
  const app = $('#app');
  if (!S.token) { document.body.classList.add('guest'); app.innerHTML = V.login(); return; }
  document.body.classList.remove('guest');
  if (!S.d) { app.innerHTML = '<div class="sk"></div><div class="sk"></div><div class="sk"></div>'; return; }
  app.innerHTML = (V[S.page] || V.home)();
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.p === S.page || (S.page === 'users' || S.page === 'info') && a.dataset.p === 'menu'));
  $('#brand').textContent = S.d.config.APP_NAME || 'ArisanKu';
  const lg = S.d.config.LOGO_URL; if (/^https:\/\//.test(lg || '')) $('#logo').innerHTML = `<img src="${esc(lg)}" alt="Logo">`;
  if (S.page === 'home') drawChart();
}
const nav = h => { location.hash = h; }, go = p => nav('#/' + p);
function openA(id) { S.tab = 'ringkas'; S.jid = null; nav('#/arisan/' + id); }
function setTab(k) { S.tab = k; nav('#/arisan/' + S.aid + '/' + k); }
function route() {   // router hash: tombol Back Android berfungsi
  const h = (location.hash || '#/home').replace(/^#\/?/, '').split('/'), p = h[0] || 'home';
  if (['home', 'arisan', 'tagihan', 'jadwal', 'menu', 'users', 'info', 'kocok'].indexOf(p) < 0) { S.page = 'home'; S.aid = null; }
  else { S.page = p; S.aid = p === 'arisan' && h[1] ? decodeURIComponent(h[1]) : null; if (S.aid && h[2] && T[h[2]]) S.tab = h[2]; }
  if (S.d && (S.page === 'users' || S.page === 'info' || S.page === 'kocok') && !isAdmin()) S.page = 'home';
  render(); window.scrollTo(0, 0);
}

/* ---------- UI util: toast, sheet, form, tema ---------- */
let tt; function toast(m, t) { const e = $('#toast'); e.textContent = m; e.className = 'on ' + (t || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); }
function openSheet(h) { const s = $('#sheet'); s.innerHTML = h; $('#sheetw').classList.add('on'); s.tabIndex = -1; s.focus(); }
function closeSheet() { $('#sheetw').classList.remove('on'); $('#sheet').innerHTML = ''; }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
function ask(title, text, fn, okText = 'Ya, lanjut') {
  openSheet(`<h3>${esc(title)}</h3><p class="mt">${esc(text)}</p><div class="btns"><button class="btn ghost" onclick="closeSheet()">Batal</button><button class="btn" id="askok">${okText}</button></div>`);
  $('#askok').onclick = () => { closeSheet(); fn(); };
}
function openForm(title, fs, fn, okText = 'Simpan') {
  openSheet(`<form id="fm" novalidate><h3>${esc(title)}</h3>${fs.map(f => (f.t === 'switch' ? '' : `<label class="fl" for="f_${f.k}">${esc(f.l)}${f.req ? ' *' : ''}</label>`) + (
    f.t === 'switch' ? `<div class="swr"><div class="gr"><b>${esc(f.l)}</b>${f.hint ? `<small class="mt">${esc(f.hint)}</small>` : ''}</div><label class="swt"><input type="checkbox" role="switch" id="f_${f.k}" aria-label="${esc(f.l)}" ${f.v ? 'checked' : ''}><i></i></label></div>`
    : f.t === 'select' ? `<select class="in" id="f_${f.k}">${f.o.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(f.v ?? '') ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`
    : f.t === 'textarea' ? `<textarea class="in" id="f_${f.k}" rows="3">${esc(f.v)}</textarea>`
    : `<input class="in" id="f_${f.k}" type="${f.t || 'text'}" value="${esc(f.v)}" ${f.m ? `inputmode="${f.m}"` : ''} autocomplete="off">`) + `<div class="er" id="e_${f.k}"></div>`).join('')}
    <div class="btns"><button type="button" class="btn ghost" onclick="closeSheet()">Batal</button><button class="btn" type="submit">${okText}</button></div></form>`);
  $('#fm').onsubmit = e => {
    e.preventDefault(); const v = {}; let bad = false;
    fs.forEach(f => {
      const el = $('#f_' + f.k), x = f.t === 'switch' ? (el.checked ? 'on' : 'off') : el.value.trim(); v[f.k] = x; const er = $('#e_' + f.k); er.textContent = '';
      if (f.req && !x) { er.textContent = f.l + ' wajib diisi.'; bad = true; }
      else if (f.t === 'number' && x && !(Number(x) >= (f.min ?? 0))) { er.textContent = 'Nilai tidak valid.'; bad = true; }
    });
    if (!bad) fn(v);
  };
}
function initTheme() { const t = ls('theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'); setTheme(t); }
function setTheme(t) { document.documentElement.setAttribute('data-theme', t); ls('theme', t); $('#themeIc use').setAttribute('href', t === 'dark' ? '#i-sun' : '#i-moon'); }
function toggleTheme() { setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); if (S.d) render(); }

/* ---------- Login ---------- */
V.login = () => `<div class="login"><div class="top"><div class="logo">${ic('users')}</div><h2 id="lt">ArisanKu</h2><div>Catat arisan jadi mudah &amp; transparan</div></div>
<form class="card" onsubmit="doLogin(event)" novalidate><label class="fl" for="lu">Username</label><input class="in" id="lu" value="${esc(ls('u') || '')}" autocomplete="username" autocapitalize="none">
<label class="fl" for="lp">PIN</label><input class="in" id="lp" type="password" inputmode="numeric" autocomplete="current-password"><div class="er" id="le"></div>
<button class="btn full" id="lb" type="submit">Masuk</button></form></div>`;
function doLogin(e) {
  e.preventDefault(); const un = $('#lu').value.trim(), pin = $('#lp').value;
  if (!un || !pin) { $('#le').textContent = 'Username dan PIN wajib diisi.'; return; }
  $('#le').textContent = ''; $('#lb').disabled = true;
  call('login', { username: un, pin }, r => {
    ls('u', un); ls('tok', r.token); S.token = r.token; prep(r.boot); S.t = Date.now(); saveLocal();
    if (location.hash && location.hash !== '#/home') location.hash = '#/home'; route();
  }, () => { const b = $('#lb'); if (b) b.disabled = false; });
}

/* ---------- Beranda ---------- */
function insights() {
  const d = S.d, t = [], iss = d.iuran.length, l = d.iuran.filter(i => i.status === 'Lunas').length;
  if (iss) t.push(`Kelunasan tagihan saat ini ${Math.round(l / iss * 100)}% (${l} dari ${iss} tagihan).`);
  const names = [...new Set(d.iuran.filter(i => stat(i) === 'Terlambat').map(i => (d.U[i.id_user] || {}).nama))].filter(Boolean);
  if (names.length) t.push(`${names.length} anggota terlambat membayar: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ' dan lainnya' : ''}.`);
  else if (iss) t.push('Tidak ada tagihan yang terlambat.');
  const w = d.iuran.filter(i => i.status === 'Menunggu Verifikasi' && canPay(i.id_arisan)).length;
  if (w) t.push(`${w} bukti pembayaran menunggu verifikasi Anda.`);
  d.arisan.filter(a => a.status === 'aktif').forEach(a => {
    const n = nextJ(a.id); if (!n) return;
    const dd = Math.round((new Date(n.tanggal) - new Date(today())) / 864e5);
    t.push(`${a.nama}: putaran ${n.putaran_ke} ${dd < 0 ? 'terlewat ' + (-dd) + ' hari' : dd === 0 ? 'hari ini' : dd + ' hari lagi'} (${fdate(n.tanggal)}).`);
    const bel = mem(a.id).length - d.penerima.filter(p => p.id_arisan === a.id).length;
    if (bel > 0) t.push(`${a.nama}: ${bel} anggota belum mendapat giliran.`);
  });
  return t.length ? t.slice(0, 6) : ['Belum ada data untuk dianalisis.'];
}
const infoCard = i => `<div class="card"><b>${esc(i.judul)}</b><div class="mt">${fdate(i.tanggal)}${i.id_arisan ? ' · ' + esc((S.d.A[i.id_arisan] || {}).nama) : ''}</div><p style="margin:6px 0 0">${esc(i.isi)}</p></div>`;
V.home = () => {
  const d = S.d, adm = isAdmin(), me = S.user.id, mine = d.iuran.filter(i => i.id_user === me), due = mine.filter(i => unpaid(stat(i)));
  const sumDue = due.reduce((s, i) => s + i.nominal, 0), got = d.iuran.filter(i => i.status === 'Lunas').reduce((s, i) => s + i.nominal, 0);
  const iss = d.iuran.length, pct = iss ? Math.round(d.iuran.filter(i => i.status === 'Lunas').length / iss * 100) : 0, aktif = d.arisan.filter(a => a.status === 'aktif');
  const kp = adm ? [['users', 'Arisan aktif', aktif.length], ['users', 'Anggota', d.users.filter(u => u.role !== 'admin' && u.status === 'aktif').length], ['receipt', 'Terkumpul', rp(got)], ['bell', 'Terlambat', d.iuran.filter(i => stat(i) === 'Terlambat').length]]
    : [['users', 'Arisan diikuti', aktif.length], ['receipt', 'Belum dibayar', due.length], ['bell', 'Total tagihan', rp(sumDue)], ['trophy', 'Sudah dapat', d.penerima.filter(p => p.id_user === me).length]];
  const qa = [['users', 'Arisan', "go('arisan')"], ['receipt', 'Tagihan', "go('tagihan')"], ['calendar', 'Jadwal', "go('jadwal')"], adm ? ['trophy', 'Kocok', "go('kocok')"] : ['menu', 'Akun', "go('menu')"]];
  const nx = aktif.map(a => ({ a, j: nextJ(a.id) })).filter(x => x.j).sort((x, y) => x.j.tanggal < y.j.tanggal ? -1 : 1)[0];
  let nxt = '';
  if (nx) {
    const dd = Math.round((new Date(nx.j.tanggal) - new Date(today())) / 864e5), dt = new Date(nx.j.tanggal + 'T00:00:00Z'), pn = penerimaOf(nx.j.id);
    nxt = `<div class="card nxt"><div class="dt"><b>${dt.getUTCDate()}</b><small>${dt.toLocaleDateString('id-ID', { month: 'short', timeZone: 'UTC' })}</small></div><div class="gr"><small class="mt">Pertemuan berikutnya</small><b>${esc(nx.a.nama)}</b><div class="mt">Putaran ${nx.j.putaran_ke} · ${dd < 0 ? 'terlewat ' + (-dd) + ' hari' : dd === 0 ? 'hari ini' : dd + ' hari lagi'}${pn ? ' · ' + nm(pn.id_user) : ''}</div></div>${dd < 0 ? '<span class="bd err">Terlewat</span>' : badge('Terjadwal')}</div>`;
  }
  return `<div class="hero"><div class="hr"><div><small>Halo,</small><div class="big">${esc(S.user.nama)}</div></div>${ring(pct)}</div><small>${adm ? 'Total iuran terkumpul' : 'Tagihan yang perlu dibayar'}</small><div class="big">${rp(adm ? got : sumDue)}</div></div>
<div class="qa">${qa.map(([i, l, f], x) => `<button onclick="${f}"><i class="t${x}">${ic(i)}</i>${l}</button>`).join('')}</div>${nxt}
<div class="grid">${kp.map(([i, l, v], x) => `<div class="kpi"><i class="ki t${x}">${ic(i)}</i><small>${l}</small><b>${v}</b></div>`).join('')}</div>
<div class="sec"><h3>Insight</h3></div><div class="ins"><h3>${ic('spark')}Analisis otomatis</h3><ul>${insights().map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
<div class="sec"><h3>Kelunasan per putaran</h3></div><div class="card"><div class="chw"><canvas id="ch" role="img" aria-label="Grafik persentase kelunasan per putaran"></canvas></div></div>
${due.length ? `<div class="sec"><h3>Tagihan saya</h3><button class="btn sm ghost" onclick="go('tagihan')">Semua</button></div><div class="list">${due.slice(0, 3).map(r => rowIuran(r, d.A[r.id_arisan], canPay(r.id_arisan), 'mine')).join('')}</div>` : ''}
${d.info.length ? `<div class="sec"><h3>Pengumuman</h3></div><div class="bn">${d.info.slice(0, 5).map(i => `<div><b>${esc(i.judul)}</b><p>${esc(i.isi)}</p><small>${fdate(i.tanggal)}</small></div>`).join('')}</div>` : ''}`;
};
let CH = null;
function loadChart(cb) { if (window.Chart) return cb(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js'; s.onload = cb; document.head.appendChild(s); }
function drawChart() {
  const c = $('#ch'); if (!c) return;
  const d = S.d, js = d.jadwal.filter(j => iur(j.id).length).sort((a, b) => a.tanggal < b.tanggal ? -1 : 1).slice(-8);
  if (!js.length) { c.parentNode.innerHTML = empty('Belum ada tagihan diterbitkan.'); return; }
  loadChart(() => {
    if (CH) CH.destroy(); const col = getComputedStyle(document.documentElement).getPropertyValue('--mu');
    CH = new Chart(c, { type: 'bar', data: { labels: js.map(j => d.A[j.id_arisan].nama.split(' ').pop() + ' #' + j.putaran_ke), datasets: [{ label: 'Kelunasan (%)', data: js.map(j => { const r = iur(j.id); return Math.round(r.filter(x => x.status === 'Lunas').length / r.length * 100); }), backgroundColor: '#2563EB', borderRadius: 8 }] },
      options: { maintainAspectRatio: false, animation: { duration: 300 }, scales: { y: { min: 0, max: 100, ticks: { color: col } }, x: { ticks: { color: col } } }, plugins: { legend: { display: false } } } });
  });
}

/* ---------- Arisan: daftar & detail ---------- */
const card = a => {
  const ms = mem(a.id), n = ms.length, done = jad(a.id).filter(x => x.status === 'Selesai').length, nx = nextJ(a.id), kc = kocokOn() && a.mode_undian !== 'urut';
  return `<button class="ar" onclick="openA('${a.id}')"><div class="thumb" style="--h:${hue(a.nama)}">${esc(a.nama.slice(0, 2).toUpperCase())}</div><div class="ab"><div class="ttl"><b>${esc(a.nama)}</b><span class="bd ${a.status === 'aktif' ? 'ok' : 'mute'}">${a.status === 'aktif' ? 'Aktif' : 'Arsip'}</span></div><div class="pr">${rp(a.nominal)}<small>/${a.periode === 'mingguan' ? 'minggu' : 'bulan'}</small></div><div class="prog"><i style="width:${a.jml_putaran ? done / a.jml_putaran * 100 : 0}%"></i></div><div class="mt">${done}/${a.jml_putaran} putaran · ${nx ? fdate(nx.tanggal) : 'Selesai'}</div><div class="ft"><div class="stack">${ms.slice(0, 4).map(m => `<span>${esc(((S.d.U[m.id_user] || {}).nama || '?').slice(0, 1))}</span>`).join('')}${n > 4 ? `<span>+${n - 4}</span>` : ''}</div><span class="bd info">${kc ? 'Kocok' : 'Urutan'}</span></div></div></button>`;
};
V.arisan = () => {
  if (S.aid) return V.detail();
  const L = S.d.arisan.filter(a => S.f === 'semua' || a.status === S.f);
  return `<div class="topb"><h2>Arisan</h2>${isAdmin() ? `<button class="btn sm" onclick="formArisan()">${ic('plus')}Baru</button>` : ''}</div>
<div class="chips">${[['aktif', 'Aktif'], ['arsip', 'Arsip'], ['semua', 'Semua']].map(([k, l]) => `<button class="chip ${S.f === k ? 'on' : ''}" onclick="S.f='${k}';render()">${l}</button>`).join('')}</div>
<div class="ars">${L.map(card).join('') || empty('Belum ada arisan.')}</div>`;
};
V.detail = () => {
  const a = S.d.A[S.aid]; if (!a) { S.aid = null; return V.arisan(); }
  return `<div class="topb"><button class="ib" aria-label="Kembali" onclick="nav('#/arisan')">${ic('back')}</button><h2>${esc(a.nama)}</h2></div>
<div class="chips" role="tablist">${[['ringkas', 'Ringkasan'], ['anggota', 'Anggota'], ['tagihan', 'Tagihan'], ['jadwal', 'Jadwal'], ['penerima', 'Penerima'], ['laporan', 'Laporan']].map(([k, l]) => `<button role="tab" aria-selected="${S.tab === k}" class="chip ${S.tab === k ? 'on' : ''}" onclick="setTab('${k}')">${l}</button>`).join('')}</div>${T[S.tab](a)}`;
};
T.ringkas = a => {
  const n = mem(a.id).length, nx = nextJ(a.id);
  return `<div class="grid"><div class="kpi"><small>Iuran</small><b>${rp(a.nominal)}</b></div><div class="kpi"><small>Periode</small><b>${a.periode === 'mingguan' ? 'Mingguan' : 'Bulanan'}</b></div><div class="kpi"><small>Dana per putaran</small><b>${rp(a.nominal * n)}</b></div><div class="kpi"><small>Berikutnya</small><b style="font-size:16px">${nx ? fdate(nx.tanggal) : 'Selesai'}</b></div></div>
<div class="card" style="margin-top:12px"><div>${esc(a.deskripsi || 'Tidak ada deskripsi.')}</div><div class="mt">Penentuan penerima: ${kocokOn() && a.mode_undian !== 'urut' ? 'kocok acak' : 'urutan anggota'}</div></div>
<div class="btns">${isAdmin() ? `<button class="btn" onclick="formArisan('${a.id}')">${ic('edit')}Ubah arisan</button>` : ''}${canPay(a.id) ? `<button class="btn ghost" onclick="remind('${a.id}')">${ic('bell')}Kirim pengingat email</button>` : ''}</div>
${S.d.info.filter(i => i.id_arisan === a.id).map(infoCard).join('')}`;
};
T.anggota = a => {
  const got = new Set(S.d.penerima.filter(p => p.id_arisan === a.id).map(p => p.id_user)), adm = isAdmin();
  return (adm ? `<div class="btns"><button class="btn" onclick="addMember('${a.id}')">${ic('plus')}Tambah anggota</button></div>` : '') +
    `<div class="list">${mem(a.id).map(m => `<div class="row"><div class="av">${m.no_urut}</div><div class="gr"><b>${nm(m.id_user)}</b><small>${m.peran_arisan === 'bendahara' ? 'Bendahara · ' : ''}${got.has(m.id_user) ? 'Sudah dapat' : 'Belum dapat'}</small></div>${adm ? `<button class="ib" aria-label="Opsi anggota" onclick="memberOpt('${m.id}')">${ic('edit')}</button>` : ''}</div>`).join('') || empty('Belum ada anggota.')}</div>`;
};
const rowIuran = (r, a, pay, mode) => {
  const u = S.d.U[r.id_user] || {}, s = stat(r), me = r.id_user === S.user.id, j = jOf(r.id_jadwal); let b = '';
  if (me && unpaid(s)) b += `<button class="btn sm" onclick="pickBukti('${r.id}')">${ic('upload')}Bayar</button>`;
  if (r.bukti_id) b += `<button class="ib" aria-label="Lihat bukti pembayaran" onclick="preview('${r.bukti_id}','Bukti ${esc(u.nama)}')">${ic('eye')}</button>`;
  if (pay && s !== 'Lunas') b += `<button class="btn sm ok" onclick="verifyIuran('${r.id}','Lunas')">${ic('check')}Lunas</button>`;
  if (pay && s === 'Menunggu Verifikasi') b += `<button class="ib" aria-label="Tolak bukti" onclick="verifyIuran('${r.id}','Belum Bayar')">${ic('x')}</button>`;
  if (pay && unpaid(s) && u.no_hp && !me) b += `<button class="ib" aria-label="Ingatkan lewat WhatsApp" onclick="wa('${r.id}')">${ic('chat')}</button>`;
  const title = mode === 'mine' ? `${esc(a.nama)} · Putaran ${j.putaran_ke}` : esc(u.nama) + (me ? ' (Saya)' : '');
  return `<div class="row"><div class="gr"><b>${title}</b><small>${mode === 'q' ? esc(a.nama) + ' · ' : ''}${rp(r.nominal)}${r.tgl_bayar ? ' · ' + fdate(r.tgl_bayar) : mode === 'mine' ? ' · ' + fdate(j.tanggal) : ''}</small></div>${badge(s)}<div class="act">${b}</div></div>`;
};
const jSelect = (a, js, j) => `<select class="in" aria-label="Pilih putaran" onchange="S.jid=this.value;render()">${js.map(x => `<option value="${x.id}" ${x.id === j.id ? 'selected' : ''}>Putaran ${x.putaran_ke} · ${fdate(x.tanggal)}</option>`).join('')}</select>`;
const pickJ = a => { const js = jad(a.id); if (!js.length) return null; const j = js.find(x => x.id === S.jid) || nextJ(a.id) || js[js.length - 1]; S.jid = j.id; return { js, j }; };
T.tagihan = a => {
  const p = pickJ(a); if (!p) return empty('Belum ada jadwal.');
  const { js, j } = p, rows = iur(j.id), pay = canPay(a.id), n = mem(a.id).length, l = rows.filter(r => r.status === 'Lunas').length;
  return `${jSelect(a, js, j)}<div class="sum"><b>${l}/${n}</b> lunas · terkumpul ${rp(l * a.nominal)}</div>
${pay && rows.length < n ? `<div class="btns"><button class="btn" onclick="act('tagihan',{id_jadwal:'${j.id}'},'Tagihan diterbitkan')">${rows.length ? 'Sinkronkan tagihan' : 'Terbitkan tagihan'}</button></div>` : ''}
<div class="list">${rows.map(r => rowIuran(r, a, pay)).join('') || empty('Tagihan belum diterbitkan.')}</div>`;
};
const jrow = (j, adm) => {
  const p = penerimaOf(j.id);
  return `<div class="row"><div class="av">${j.putaran_ke}</div><div class="gr"><b>${fdate(j.tanggal)}</b><small>${p ? 'Penerima: ' + nm(p.id_user) : 'Penerima belum ditentukan'}${j.catatan === 'manual' ? ' · tanggal manual' : ''}</small></div>${badge(j.status)}${adm && j.status !== 'Selesai' ? `<button class="ib" aria-label="Ubah tanggal putaran ${j.putaran_ke}" onclick="formTanggal('${j.id}')">${ic('edit')}</button>` : ''}</div>`;
};
T.jadwal = a => {
  const adm = isAdmin(), lb = S.d.libur.filter(l => l.id_arisan === a.id);
  const it = [...jad(a.id).map(j => ({ t: j.tanggal, j })), ...lb.map(l => ({ t: l.tanggal, l }))].sort((x, y) => x.t < y.t ? -1 : 1);
  return (adm ? `<div class="btns"><button class="btn" onclick="formLibur('${a.id}')">${ic('calendar')}Atur libur</button><button class="btn ghost" onclick="act('genJadwal',{id_arisan:'${a.id}'},'Jadwal disinkronkan')">Sinkronkan jadwal</button></div>` : '') +
    `<div class="list">${it.map(x => x.j ? jrow(x.j, adm) : `<div class="row lib"><div class="gr"><b>${fdate(x.l.tanggal)}</b><small>Libur · ${esc(x.l.alasan)}</small></div>${badge('Libur')}${adm ? `<button class="ib" aria-label="Hapus libur" onclick="act('delLibur',{id:'${x.l.id}'},'Libur dihapus')">${ic('trash')}</button>` : ''}</div>`).join('') || empty('Belum ada jadwal.')}</div>`;
};
T.penerima = a => {
  const P = S.d.penerima.filter(p => p.id_arisan === a.id).sort((x, y) => jOf(x.id_jadwal).putaran_ke - jOf(y.id_jadwal).putaran_ke);
  const got = new Set(P.map(p => p.id_user)), bel = mem(a.id).filter(m => !got.has(m.id_user)), nx = nextJ(a.id), pay = canPay(a.id);
  const top = isAdmin() && nx && bel.length && !penerimaOf(nx.id) ? `<div class="btns"><button class="btn" onclick="doDraw('${nx.id}','${a.id}')">${ic('trophy')}${kocokOn() && a.mode_undian !== 'urut' ? 'Kocok arisan' : 'Tentukan penerima (urutan)'} putaran ${nx.putaran_ke}</button><button class="btn ghost" onclick="pickWinner('${nx.id}','${a.id}')">Pilih manual</button></div>` : '';
  return top + `<div class="sec"><h3>Sudah dapat (${P.length})</h3></div><div class="list">${P.map(p => { const j = jOf(p.id_jadwal); return `<div class="row"><div class="av">${j.putaran_ke}</div><div class="gr"><b>${nm(p.id_user)}</b><small>${fdate(j.tanggal)} · ${rp(p.nominal_diterima)}</small></div>${p.tgl_serah ? '<span class="bd ok">Diserahkan</span>' : (pay ? `<button class="btn sm" onclick="act('serah',{id:'${p.id}'},'Ditandai diserahkan')">Tandai diserahkan</button>` : '<span class="bd warn">Belum diserahkan</span>')}</div>`; }).join('') || empty('Belum ada penerima.')}</div>
<div class="sec"><h3>Belum dapat (${bel.length})</h3></div><div class="list">${bel.map(m => `<div class="row"><div class="av">${m.no_urut}</div><div class="gr"><b>${nm(m.id_user)}</b></div></div>`).join('') || empty('Semua anggota sudah mendapat giliran.')}</div>`;
};
function rep(a, j) {
  const rows = iur(j.id).map(i => ({ nama: (S.d.U[i.id_user] || {}).nama || '-', st: stat(i), tgl: i.tgl_bayar || '', nom: i.nominal })), p = penerimaOf(j.id);
  const lunas = rows.filter(r => r.st === 'Lunas').length;
  return { rows, lunas, belum: rows.length - lunas, sum: rows.filter(r => r.st === 'Lunas').reduce((s, r) => s + r.nom, 0), pen: p ? (S.d.U[p.id_user] || {}).nama : '-' };
}
T.laporan = a => {
  const p = pickJ(a); if (!p) return empty('Belum ada jadwal.');
  const { js, j } = p, R = rep(a, j);
  return `${jSelect(a, js, j)}<div class="grid" style="margin-top:12px"><div class="kpi"><small>Terkumpul</small><b>${rp(R.sum)}</b></div><div class="kpi"><small>Lunas</small><b>${R.lunas}/${R.rows.length}</b></div><div class="kpi"><small>Belum bayar</small><b>${R.belum}</b></div><div class="kpi"><small>Penerima</small><b style="font-size:16px">${esc(R.pen)}</b></div></div>
<div class="btns"><button class="btn" onclick="showRep('${a.id}','${j.id}')">${ic('eye')}Pratinjau laporan</button></div>`;
};
function showRep(aid, jid) {
  const a = S.d.A[aid], j = jOf(jid), R = rep(a, j);
  openSheet(`<div class="rep"><h3>Laporan ${esc(a.nama)}</h3><div class="mt">Putaran ${j.putaran_ke} · ${fdate(j.tanggal)} · Penerima: ${esc(R.pen)}</div>
<p>Terkumpul <b>${rp(R.sum)}</b> · Lunas ${R.lunas}/${R.rows.length}</p><div class="tw"><table class="tb"><tr><th>Nama</th><th>Status</th><th>Tgl bayar</th><th>Nominal</th></tr>${R.rows.map(r => `<tr><td>${esc(r.nama)}</td><td>${esc(r.st)}</td><td>${r.tgl ? fdate(r.tgl) : '-'}</td><td>${rp(r.nom)}</td></tr>`).join('')}</table></div></div>
<div class="btns noprint"><button class="btn" id="csvb">${ic('download')}CSV</button><button class="btn ghost" onclick="window.print()">Cetak / PDF</button><button class="btn ghost" onclick="closeSheet()">Tutup</button></div>`);
  $('#csvb').onclick = () => {
    const q = x => '"' + String(x).replace(/"/g, '""') + '"', lines = [['Nama', 'Status', 'Tgl bayar', 'Nominal'].map(q).join(',')].concat(R.rows.map(r => [r.nama, r.st, r.tgl, r.nom].map(q).join(',')));
    const u = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' })), l = document.createElement('a');
    l.href = u; l.download = `laporan_${a.nama.replace(/\W+/g, '_')}_putaran${j.putaran_ke}.csv`; document.body.appendChild(l); l.click(); l.remove();
  };
}

/* ---------- Halaman global ---------- */
V.tagihan = () => {
  const d = S.d, me = S.user.id, mine = d.iuran.filter(i => i.id_user === me).sort((a, b) => jOf(b.id_jadwal).tanggal < jOf(a.id_jadwal).tanggal ? -1 : 1);
  const q = d.iuran.filter(i => i.status === 'Menunggu Verifikasi' && canPay(i.id_arisan));
  return `<div class="topb"><h2>Tagihan</h2></div>${q.length ? `<div class="sec"><h3>Perlu verifikasi (${q.length})</h3></div><div class="list">${q.map(r => rowIuran(r, d.A[r.id_arisan], true, 'q')).join('')}</div>` : ''}
<div class="sec"><h3>Tagihan saya</h3></div><div class="list">${mine.map(r => rowIuran(r, d.A[r.id_arisan], canPay(r.id_arisan), 'mine')).join('') || empty('Belum ada tagihan.')}</div>`;
};
V.jadwal = () => {
  const d = S.d, T0 = today(), it = [];
  d.arisan.filter(a => a.status === 'aktif').forEach(a => {
    jad(a.id).filter(j => j.status === 'Terjadwal').forEach(j => it.push({ t: j.tanggal, a, j }));
    d.libur.filter(l => l.id_arisan === a.id && l.tanggal >= T0).forEach(l => it.push({ t: l.tanggal, a, l }));
  });
  it.sort((x, y) => x.t < y.t ? -1 : 1);
  return `<div class="topb"><h2>Jadwal</h2></div><div class="list">${it.slice(0, 40).map(x => x.j
    ? `<div class="row"><div class="av">${x.j.putaran_ke}</div><div class="gr"><b>${esc(x.a.nama)}</b><small>${fdate(x.t)}</small></div>${x.t < T0 ? '<span class="bd err">Terlewat</span>' : badge('Terjadwal')}</div>`
    : `<div class="row lib"><div class="gr"><b>${esc(x.a.nama)}</b><small>${fdate(x.t)} · Libur: ${esc(x.l.alasan)}</small></div>${badge('Libur')}</div>`).join('') || empty('Belum ada jadwal.')}</div>`;
};
const mi = (i, t, fn) => `<button class="row" style="width:100%;border:0;background:none;text-align:left;cursor:pointer;min-height:52px" onclick="${fn}"><i class="mic">${ic(i)}</i><span class="gr">${t}</span></button>`;
V.menu = () => {
  const adm = isAdmin();
  return `<div class="card" style="display:flex;gap:12px;align-items:center"><div class="av">${esc(S.user.nama.slice(0, 1))}</div><div><b>${esc(S.user.nama)}</b><div class="mt">${adm ? 'Admin' : 'Anggota'} · @${esc(S.user.username)}</div></div></div>
<div class="list">${mi('key', 'Ganti PIN', 'formPin()')}${mi('moon', 'Mode gelap / terang', 'toggleTheme()')}${adm ? mi('trophy', 'Pengaturan kocok arisan', "go('kocok')") + mi('users', 'Kelola anggota (Master Data)', "go('users')") + mi('bell', 'Pengumuman', "go('info')") + mi('edit', 'Pengaturan aplikasi', 'formConfig()') + mi('plus', 'Buat arisan baru', 'formArisan()') : ''}${mi('logout', 'Keluar', 'logout()')}</div>`;
};
V.kocok = () => {
  const on = kocokOn();
  return `<div class="topb"><button class="ib" aria-label="Kembali" onclick="go('menu')">${ic('back')}</button><h2>Kocok Arisan</h2></div>
${outdated() ? `<div class="card" style="border-left:5px solid var(--er)"><b>Backend belum diperbarui</b><div class="mt">${OLD_MSG}</div></div>` : ''}
<div class="card kc-top"><div class="swr"><div class="gr"><b>Aktifkan fitur kocok</b><small class="mt">ON: penerima ditentukan lewat kocokan acak. OFF: semua arisan memakai giliran sesuai nomor urut.</small></div><label class="swt"><input type="checkbox" role="switch" aria-label="Aktifkan kocok arisan" ${on ? 'checked' : ''} onchange="setKocok(this.checked)"><i></i></label></div></div>
<div class="sec"><h3>Pengaturan per arisan</h3></div>
<div class="list">${S.d.arisan.filter(a => a.status === 'aktif').map(a => `<div class="row"><div class="gr"><b>${esc(a.nama)}</b><small>${!on ? 'Giliran urutan (kocok dimatikan)' : a.mode_undian === 'urut' ? 'Giliran urutan' : 'Kocok acak'}</small></div><label class="swt"><input type="checkbox" role="switch" aria-label="Kocok untuk ${esc(a.nama)}" ${a.mode_undian !== 'urut' ? 'checked' : ''} ${on ? '' : 'disabled'} onchange="setKocokA('${a.id}',this.checked)"><i></i></label></div>`).join('') || empty('Belum ada arisan aktif.')}</div>
<p class="mt" style="margin:12px 4px">Pengaturan ini hanya memengaruhi penentuan penerima berikutnya. Penerima yang sudah tercatat tidak berubah, dan admin tetap bisa memilih penerima secara manual.</p>`;
};
V.users = () => `<div class="topb"><button class="ib" aria-label="Kembali" onclick="go('menu')">${ic('back')}</button><h2>Anggota</h2><button class="btn sm" onclick="formUser()">${ic('plus')}Tambah</button></div>
<div class="list">${S.d.users.map(u => `<div class="row"><div class="av">${esc(u.nama.slice(0, 1))}</div><div class="gr"><b>${esc(u.nama)}</b><small>@${esc(u.username)} · ${u.role}${u.status !== 'aktif' ? ' · nonaktif' : ''}</small></div><button class="ib" aria-label="Ubah ${esc(u.nama)}" onclick="formUser('${u.id}')">${ic('edit')}</button><button class="ib" aria-label="Reset PIN ${esc(u.nama)}" onclick="resetPin('${u.id}')">${ic('key')}</button></div>`).join('')}</div>`;
V.info = () => `<div class="topb"><button class="ib" aria-label="Kembali" onclick="go('menu')">${ic('back')}</button><h2>Pengumuman</h2><button class="btn sm" onclick="formInfo()">${ic('plus')}Baru</button></div>
${S.d.info.map(i => infoCard(i).replace(/<\/div>$/, `<button class="btn sm err" style="margin-top:8px" onclick="ask('Hapus pengumuman?','Pengumuman akan dihapus permanen.',()=>act('delInfo',{id:'${i.id}'},'Pengumuman dihapus'))">${ic('trash')}Hapus</button></div>`)).join('') || empty('Belum ada pengumuman.')}`;

/* ---------- Form & aksi ---------- */
function formArisan(id) {
  const a = id ? S.d.A[id] : {};
  openForm(id ? 'Ubah arisan' : 'Arisan baru', [
    { k: 'nama', l: 'Nama arisan', v: a.nama, req: 1 }, { k: 'deskripsi', l: 'Deskripsi', v: a.deskripsi, t: 'textarea' },
    { k: 'nominal', l: 'Iuran per anggota (Rp)', v: a.nominal, t: 'number', m: 'numeric', req: 1, min: 1 },
    { k: 'periode', l: 'Periode', t: 'select', v: a.periode || 'mingguan', o: [['mingguan', 'Mingguan'], ['bulanan', 'Bulanan']] },
    { k: 'tgl_mulai', l: 'Tanggal mulai', t: 'date', v: a.tgl_mulai || today(), req: 1 },
    { k: 'jml_putaran', l: 'Jumlah putaran', v: a.jml_putaran, t: 'number', m: 'numeric', req: 1, min: 1 },
    { k: 'kocok', l: 'Kocok arisan (acak)', t: 'switch', v: a.mode_undian !== 'urut', hint: 'OFF = penerima sesuai nomor urut anggota' },
    { k: 'denda', l: 'Denda keterlambatan (Rp, opsional)', v: a.denda || 0, t: 'number', m: 'numeric' },
    ...(id ? [{ k: 'status', l: 'Status', t: 'select', v: a.status, o: [['aktif', 'Aktif'], ['arsip', 'Arsip']] }] : [])
  ], v => act('saveArisan', { ...v, mode_undian: v.kocok === 'on' ? 'acak' : 'urut', id }, 'Arisan disimpan', r => { if (!id) openA(r.id); }));
}
function formUser(id) {
  const u = id ? S.d.U[id] : {};
  openForm(id ? 'Ubah anggota' : 'Anggota baru', [
    { k: 'nama', l: 'Nama lengkap', v: u.nama, req: 1 }, { k: 'username', l: 'Username', v: u.username, req: 1 },
    { k: 'no_hp', l: 'No. HP / WhatsApp', v: u.no_hp, t: 'tel', m: 'tel' }, { k: 'email', l: 'Email (untuk pengingat)', v: u.email, t: 'email' },
    { k: 'role', l: 'Peran', t: 'select', v: u.role || 'anggota', o: [['anggota', 'Anggota'], ['admin', 'Admin']] },
    { k: 'status', l: 'Status', t: 'select', v: u.status || 'aktif', o: [['aktif', 'Aktif'], ['nonaktif', 'Nonaktif']] }
  ], v => call('saveUser', { ...v, id }, r => { toast('Anggota disimpan', 'ok'); closeSheet(); refresh(() => r.pin && showPin(v.nama, r.pin)); }, null, true));
}
function showPin(n, pin) { openSheet(`<h3>PIN untuk ${esc(n)}</h3><p class="mt">Berikan PIN ini kepada yang bersangkutan dan minta segera menggantinya.</p><div class="hero" style="text-align:center"><div class="big">${esc(pin)}</div></div><div class="btns"><button class="btn" onclick="closeSheet()">Selesai</button></div>`); }
function resetPin(id) { ask('Reset PIN?', 'PIN baru akan dibuat untuk ' + (S.d.U[id] || {}).nama + '.', () => call('resetPin', { id }, r => showPin((S.d.U[id] || {}).nama, r.pin), null, true), 'Reset'); }
function addMember(aid) {
  const have = new Set(mem(aid).map(m => m.id_user)), c = S.d.users.filter(u => u.status === 'aktif' && !have.has(u.id));
  openSheet(`<h3>Tambah anggota arisan</h3><p class="mt">Buat anggota baru (otomatis tersimpan di Master Data) atau pilih dari anggota yang sudah ada.</p><div class="btns" style="flex-direction:column"><button class="btn full" onclick="formNewMember('${aid}')">${ic('plus')}Anggota baru</button>${c.length ? `<button class="btn ghost full" onclick="pickMember('${aid}')">${ic('users')}Pilih dari Master Data (${c.length})</button>` : ''}<button class="btn ghost full" onclick="closeSheet()">Batal</button></div>`);
}
function pickMember(aid) {
  const have = new Set(mem(aid).map(m => m.id_user)), c = S.d.users.filter(u => u.status === 'aktif' && !have.has(u.id));
  openForm('Pilih anggota dari Master Data', [{ k: 'id_user', l: 'Anggota', t: 'select', o: c.map(u => [u.id, u.nama]) }], v => act('memberAdd', { id_arisan: aid, id_user: v.id_user }, 'Anggota ditambahkan'));
}
function formNewMember(aid) {
  openForm('Anggota baru', [
    { k: 'nama', l: 'Nama lengkap', req: 1 }, { k: 'username', l: 'Username (untuk login)', req: 1 },
    { k: 'no_hp', l: 'No. HP / WhatsApp', t: 'tel', m: 'tel' }, { k: 'email', l: 'Email (untuk pengingat, opsional)', t: 'email' }
  ], v => call('memberNew', { id_arisan: aid, ...v }, r => { toast('Anggota baru ditambahkan', 'ok'); closeSheet(); refresh(() => showPin(v.nama, r.pin)); }, null, true), 'Simpan & tambahkan');
  const n = $('#f_nama'), u = $('#f_username'); let touched = false;   // username terisi otomatis dari nama
  u.oninput = () => { touched = true; };
  n.oninput = () => { if (!touched) u.value = n.value.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 20); };
}
function memberOpt(id) {
  const m = S.d.member.find(x => x.id === id);
  openForm('Opsi: ' + (S.d.U[m.id_user] || {}).nama, [
    { k: 'peran_arisan', l: 'Peran di arisan', t: 'select', v: m.peran_arisan, o: [['anggota', 'Anggota'], ['bendahara', 'Bendahara']] },
    { k: 'status', l: 'Status', t: 'select', v: m.status, o: [['aktif', 'Aktif'], ['nonaktif', 'Keluarkan dari arisan']] }
  ], v => act('memberSave', { id, ...v }, 'Anggota diperbarui'));
}
function formLibur(aid) { openForm('Tandai tanggal libur', [{ k: 'tanggal', l: 'Tanggal libur', t: 'date', v: today(), req: 1 }, { k: 'alasan', l: 'Alasan', req: 1 }], v => act('addLibur', { id_arisan: aid, ...v }, 'Libur dicatat, jadwal digeser')); }
function formTanggal(id) { openForm('Ubah tanggal putaran', [{ k: 'tanggal', l: 'Tanggal baru', t: 'date', v: jOf(id).tanggal, req: 1 }], v => act('moveJadwal', { id, ...v }, 'Tanggal diubah')); }
function formInfo() {
  openForm('Pengumuman baru', [{ k: 'id_arisan', l: 'Untuk', t: 'select', o: [['', 'Semua arisan'], ...S.d.arisan.map(a => [a.id, a.nama])] }, { k: 'judul', l: 'Judul', req: 1 }, { k: 'isi', l: 'Isi', t: 'textarea', req: 1 }], v => act('saveInfo', v, 'Pengumuman terbit'));
}
function formPin() {
  openForm('Ganti PIN', [{ k: 'lama', l: 'PIN lama', t: 'password', m: 'numeric', req: 1 }, { k: 'baru', l: 'PIN baru (4–8 angka)', t: 'password', m: 'numeric', req: 1 }], v => call('changePin', v, r => { S.token = r.token; ls('tok', r.token); toast('PIN berhasil diganti', 'ok'); closeSheet(); }, null, true), 'Ganti PIN');
}
function formConfig() {
  const c = S.d.config; openForm('Pengaturan aplikasi', [{ k: 'APP_NAME', l: 'Nama aplikasi', v: c.APP_NAME, req: 1 }, { k: 'LOGO_URL', l: 'URL logo (https, opsional)', v: c.LOGO_URL, t: 'url' }], v => act('saveConfig', v, 'Pengaturan disimpan'));
}
function remind(aid) { call('remind', { id_arisan: aid }, r => toast(`Email terkirim: ${r.terkirim}. Tanpa email: ${r.tanpa_email}.`, 'ok'), null, true); }
function doDraw(jid, aid) {
  const a = S.d.A[aid];
  if (!(kocokOn() && a.mode_undian !== 'urut')) {
    return ask('Tentukan penerima?', 'Penerima berikutnya dipilih sesuai nomor urut dan putaran ditandai selesai.', () => call('draw', { id_jadwal: jid }, r => { refresh(() => openSheet(`<h3>Penerima putaran ini</h3><div class="hero" style="text-align:center">${ic('trophy')}<div class="big">${esc(r.nama)}</div></div><div class="btns"><button class="btn" onclick="closeSheet()">Selesai</button></div>`)); }, null, true));
  }
  const got = new Set(S.d.penerima.filter(p => p.id_arisan === aid).map(p => p.id_user)), names = mem(aid).filter(m => !got.has(m.id_user)).map(m => (S.d.U[m.id_user] || {}).nama);
  openSheet(`<h3>Kocok arisan · putaran ${jOf(jid).putaran_ke}</h3><div class="kocok"><div class="kc-ball" id="kc">?</div></div><div class="mt" id="kcm" style="text-align:center">${names.length} anggota ikut dikocok</div><div class="btns"><button class="btn full" id="kgo">${ic('trophy')}Kocok sekarang</button></div>`);
  $('#kgo').onclick = () => {
    $('#kgo').disabled = true; $('#kcm').textContent = 'Mengocok...'; $('#kc').classList.add('spin');
    let i = 0; const t0 = Date.now(), tick = setInterval(() => { $('#kc').textContent = names[i++ % names.length]; }, 90);
    call('draw', { id_jadwal: jid }, r => {
      setTimeout(() => { clearInterval(tick); const b = $('#kc'); if (!b) return; b.classList.remove('spin'); b.classList.add('win'); b.textContent = r.nama; $('#kcm').textContent = 'Selamat kepada pemenang!'; confetti(); $('#kgo').outerHTML = '<button class="btn full" onclick="closeSheet()">Selesai</button>'; }, Math.max(0, 2000 - (Date.now() - t0)));
      refresh();
    }, () => { clearInterval(tick); closeSheet(); }, true);
  };
}
const kocokOn = () => S.d.config.KOCOK_AKTIF !== 'off';
const NEED_VER = 4, outdated = () => (S.d.ver || 0) < NEED_VER;
const OLD_MSG = 'Backend belum versi terbaru. Di Apps Script: Deploy → Manage deployments → ✏️ → New version → Deploy.';
function setKocok(on) {
  if (outdated()) { toast(OLD_MSG, 'err'); return render(); }
  const old = S.d.config.KOCOK_AKTIF, v = on ? 'on' : 'off'; S.d.config.KOCOK_AKTIF = v; render();
  call('saveConfig', { KOCOK_AKTIF: v }, () => refresh(() => { if ((S.d.config.KOCOK_AKTIF || 'on') !== v) toast('Pengaturan tidak tersimpan di server.', 'err'); else toast('Kocok arisan ' + (on ? 'diaktifkan' : 'dimatikan'), 'ok'); }), () => { S.d.config.KOCOK_AKTIF = old; render(); }, true);
}
function setKocokA(aid, on) {
  if (outdated()) { toast(OLD_MSG, 'err'); return render(); }
  const a = S.d.A[aid], old = a.mode_undian, v = on ? 'acak' : 'urut'; a.mode_undian = v; render();
  call('setMode', { id_arisan: aid, mode_undian: v }, () => refresh(() => { if ((S.d.A[aid] || {}).mode_undian !== v) toast('Pengaturan tidak tersimpan di server.', 'err'); else toast(a.nama + ': ' + (on ? 'kocok acak' : 'giliran urutan'), 'ok'); }), () => { a.mode_undian = old; render(); }, true);
}
function confetti() {
  const c = ['#2563EB', '#60A5FA', '#F59E0B', '#22C55E', '#EC4899', '#FFFFFF'], box = document.createElement('div');
  for (let i = 0; i < 40; i++) { const e = document.createElement('span'); e.className = 'cf'; e.style.cssText = `left:${Math.random() * 100}%;background:${c[i % c.length]};animation-delay:${Math.random() * .5}s;animation-duration:${1.4 + Math.random()}s`; box.appendChild(e); }
  document.body.appendChild(box); setTimeout(() => box.remove(), 3200);
}
const ring = p => `<svg viewBox="0 0 44 44" width="78" height="78" role="img" aria-label="Kelunasan ${p} persen"><circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="5"/><circle cx="22" cy="22" r="18" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(p * 1.131).toFixed(1)} 113.1" transform="rotate(-90 22 22)"/><text x="22" y="26" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">${p}%</text></svg>`;
function pickWinner(jid, aid) {
  const got = new Set(S.d.penerima.filter(p => p.id_arisan === aid).map(p => p.id_user));
  openForm('Pilih penerima manual', [{ k: 'id_user', l: 'Anggota', t: 'select', o: mem(aid).filter(m => !got.has(m.id_user)).map(m => [m.id_user, (S.d.U[m.id_user] || {}).nama]) }], v => act('draw', { id_jadwal: jid, id_user: v.id_user }, 'Penerima ditetapkan'));
}
function wa(id) {
  const r = S.d.iuran.find(x => x.id === id), u = S.d.U[r.id_user], a = S.d.A[r.id_arisan], j = jOf(r.id_jadwal);
  let n = String(u.no_hp).replace(/\D/g, ''); if (n.startsWith('0')) n = '62' + n.slice(1);
  const t = `Halo ${u.nama}, pengingat iuran ${a.nama} putaran ${j.putaran_ke} (${fdate(j.tanggal)}) sebesar ${rp(r.nominal)}. Mohon segera dibayar dan unggah bukti di aplikasi. Terima kasih.`;
  openSheet(`<h3>Ingatkan ${esc(u.nama)}</h3><p class="mt">${esc(t)}</p><div class="btns"><a class="btn ok" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(t)}">${ic('chat')}Buka WhatsApp</a><button class="btn ghost" onclick="closeSheet()">Tutup</button></div>`);
}
function preview(id, t) {
  const f = encodeURIComponent(id);
  openSheet(`<h3>${esc(t)}</h3><iframe title="Pratinjau bukti" src="https://drive.google.com/file/d/${f}/preview"></iframe><div class="btns"><a class="btn" style="text-decoration:none" target="_blank" rel="noopener" href="https://drive.google.com/uc?export=download&id=${f}">${ic('download')}Unduh</a><button class="btn ghost" onclick="closeSheet()">Tutup</button></div>`);
}
function pickBukti(id) { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*,application/pdf'; f.onchange = () => upl(id, f.files[0]); f.click(); }
function shrink(file) {
  return new Promise((res, rej) => {
    const img = new Image(); img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .72)); };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}
async function upl(id, file) {
  if (!file) return;
  try {
    let data, mime = file.type, name = file.name;
    if (mime.startsWith('image/')) { data = await shrink(file); mime = 'image/jpeg'; }
    else if (mime === 'application/pdf' && file.size <= 3e6) data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
    else return toast('Gunakan foto/JPG/PNG atau PDF maksimal 3 MB.', 'err');
    act('upload', { id, data, name, mime }, 'Bukti terkirim, menunggu verifikasi');
  } catch (e) { toast('Gagal membaca file.', 'err'); }
}

/* ---------- Mulai ---------- */
function init() {
  initTheme();
  if (/GANTI_DENGAN/.test(GAS_URL)) { $('#app').innerHTML = '<div class="empty">Isi <b>GAS_URL</b> di <code>js/config.js</code> terlebih dahulu.</div>'; return; }
  S.token = ls('tok') || null;
  let c = null; try { c = JSON.parse(ls('boot') || 'null'); } catch (e) { }
  if (S.token && c && c.d) { prep(c.d); S.t = c.t; route(); if (Date.now() - c.t > BOOT_TTL) refresh(); }   // SWR: tampil cache seketika
  else { route(); if (S.token) refresh(); }
  fetch(GAS_URL + '?action=publicConfig').then(r => r.json()).then(r => { const t = $('#lt'); if (r.success && t && !S.token) t.textContent = r.data.APP_NAME; }).catch(() => { });
}
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.token && S.d && Date.now() - S.t > BOOT_TTL) refresh(); });
window.addEventListener('offline', () => toast('Anda offline. Menampilkan data terakhir.'));
window.addEventListener('online', () => { if (S.token) refresh(); });
init();
