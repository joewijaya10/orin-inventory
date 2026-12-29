/**
 * ORIN Scan API (Google Apps Script, terikat ke spreadsheet Stock_Opname_ORIN)
 *
 * Dipanggil oleh halaman scan di HP. Menulis ke sheet yang sama seperti kalau
 * Maria mengetik/scan di komputer, jadi semua rumus, Cek, Rekap dan Upload tetap jalan.
 *
 * SETUP: set ORIN_PIN di Script properties, jalankan izinkan, lalu Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone). Lihat PANDUAN_SETUP.md.
 */

var API_VERSION = 3;          // versi protokol; tetap 3 agar app lama tetap jalan
var FEATURES = ['hapus'];     // v3.2: hapus item yang sudah terkirim
var MAX_BATCH = 40;
var JOURNAL = '_ORIN_SCAN_JOURNAL';

var SH = {
  OPNAME: 'Stok Opname',
  PINDAH: 'Pindah Gudang',
  ECERAN: 'Roll Eceran',
  KELUAR: 'Keluar Barang',
  MAP: 'Accurate Map'
};
var OP_FIRST = 5, OP_LAST = 15004, BLOCK_W = 6;
var PG_FIRST = 5, PG_LAST = 2004;
var RE_FIRST = 5, RE_LAST = 1004;
var KB_FIRST = 5, KB_LAST = 5004;
var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function doGet() {
  return out_({ ok: true, version: API_VERSION, features: FEATURES, msg: 'ORIN scan API aktif' });
}

function doPost(e) {
  var lock = LockService.getScriptLock(), locked = false;
  try {
    if (!e || !e.postData || e.postData.contents.length > 100000) throw new Error('Request tidak valid');
    var req = JSON.parse(e.postData.contents);
    var pin = PropertiesService.getScriptProperties().getProperty('ORIN_PIN');
    if (!pin || !/^\d{8,}$/.test(pin)) throw new Error('Konfigurasi PIN server belum selesai');
    if (!req || String(req.pin) !== pin) return out_({ok:false,error:'PIN salah'});
    if (req.action === 'boot') return out_(hBoot());
    if (req.action !== 'kirim' && req.action !== 'hapus') throw new Error('Aksi tidak dikenal');
    if (!Array.isArray(req.items) || req.items.length > MAX_BATCH || !/^[a-zA-Z0-9-]{16,100}$/.test(String(req.requestId || ''))) throw new Error('Batch/request ID tidak valid; gunakan aplikasi v2');
    if (['opname','pindah','eceran','keluar'].indexOf(req.mode) < 0) throw new Error('Mode tidak dikenal');
    if (!req.items.length && !(req.mode === 'opname' && req.tutup === true)) throw new Error('Antrean kosong');
    if (req.tutup && (req.mode !== 'opname' || req.items.length)) throw new Error('Tutup sesi harus dikirim terpisah setelah seluruh antrean berhasil');
    if (req.action === 'hapus' && (req.tutup || req.items.length !== 1)) throw new Error('Hapus dilakukan satu item per permintaan');
    lock.waitLock(25000); locked = true;
    return out_(journalSend_(req));
  } catch (err) {
    return out_({ ok: false, uncertain:locked, error: String((err && err.message) || err) });
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (x) {} }
  }
}

/* Simpan tanda sebelum menyentuh stok. Jika terputus sesudah menulis, jangan tulis dua kali. */
function journalSend_(req) {
  var sh = sheet_(JOURNAL);
  var payload = JSON.stringify([req.mode,req.gudang,req.sesi,req.tutup,req.items]);
  if (payload.length > 30000) return {ok:false,error:'Isi batch terlalu panjang'};
  var digest = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,payload));
  var n = sh.getLastRow(), found = n > 1 ? sh.getRange(2,1,n-1,1).createTextFinder(req.requestId).matchEntireCell(true).findNext() : null;
  if (found) {
    var x = sh.getRange(found.getRow(),2,1,3).getValues()[0];
    if (x[0] !== digest) return {ok:false, uncertain:true, error:'Request ID sama tetapi isi berbeda. Hubungi admin.'};
    if (x[1] === 'DONE') return JSON.parse(x[2]);
    if (x[1] === 'VERIFY') return resumeVerify_(sh, found.getRow(), JSON.parse(x[2]));
    return {ok:false,uncertain:true,error:'Pengiriman terdahulu belum dipastikan. Admin perlu cek jurnal dan sheet sebelum mengulang.'};
  }
  var row = n + 1;
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
  sh.getRange(row,1,1,6).setValues([[req.requestId,digest,'PENDING','',new Date(),payload]]);
  SpreadsheetApp.flush();
  var result;
  try {
    result = hKirim(req);
    SpreadsheetApp.flush();
    sh.getRange(row,3,1,2).setValues([['DONE',JSON.stringify(result)]]);
    SpreadsheetApp.flush();
    return result;
  } catch(err) {
    if(err.verify){
      // Data sudah tertulis, tetapi kolom Cek belum selesai dihitung. Simpan keadaan; kirim ulang dengan ID sama akan melanjutkan.
      sh.getRange(row,3,1,2).setValues([['VERIFY',JSON.stringify(err.verify)]]);SpreadsheetApp.flush();
      return {ok:false,uncertain:true,error:'Sheet masih menghitung ulang. Data aman dan akan dicek lagi otomatis.'};
    }
    if(err.safe){
      var noWrite={ok:false,error:String(err.message||err)};
      sh.getRange(row,3,1,2).setValues([['DONE',JSON.stringify(noWrite)]]);SpreadsheetApp.flush();return noWrite;
    }
    // Jangan ulang otomatis jika eksekusi mungkin sudah menulis data.
    return {ok:false,uncertain:true,error:'Perlu pemeriksaan admin: '+String(err.message||err)};
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('ORIN_SPREADSHEET_ID');
  if (!id) throw new Error('Jalankan izinkan dari editor Apps Script terlebih dahulu');
  return SpreadsheetApp.openById(id);
}
function sheet_(name) {
  var s = ss_().getSheetByName(name);
  if (!s) throw new Error('Sheet tidak ditemukan: ' + name);
  return s;
}

/* ---------- data referensi ---------- */

/* getRange yang aman kalau sheet punya baris lebih sedikit dari yang diminta */
function rng_(sh, r, c, nr, nc) {
  var max = sh.getMaxRows();
  if (r > max) throw new Error('Sheet '+sh.getName()+' belum memiliki baris '+r);
  if (r + nr - 1 > max) nr = max - r + 1;
  if (nr < 1) nr = 1;
  return sh.getRange(r, c, nr, nc || 1);
}

function gudangList_() {
  var v = rng_(sheet_(SH.MAP), 2, 8, 29, 1).getValues();
  var r = [];
  for (var i = 0; i < v.length; i++) {
    var g = String(v[i][0]).trim();
    if (g) r.push(g); else break;
  }
  return r;
}

function produkMap_() {
  var sh=sheet_(SH.MAP);
  var r = rng_(sh, 2, 1, Math.max(1,Math.min(10000,sh.getLastRow()-1)), 6);
  var v = r.getValues(), display = r.getDisplayValues();
  var map = Object.create(null);
  for (var i = 0; i < v.length; i++) {
    var kode = String(v[i][1]).trim();
    if (!kode) continue;
    var rec = [kode, String(v[i][2]), Number(v[i][4]) || 0];
    var b1 = barcode_(typeof v[i][0] === 'number' && /^0\d+$/.test(display[i][0]) ? display[i][0] : v[i][0]);
    var b2 = barcode_(typeof v[i][5] === 'number' && /^0\d+$/.test(display[i][5]) ? display[i][5] : v[i][5]);
    [b1,b2].forEach(function(b){if(!b)return;if(map[b] && map[b][0]!==rec[0])throw new Error('Barcode produk ganda di Accurate Map: '+b);map[b]=rec;});
  }
  return map;
}

function barcode_(v) {
  if (typeof v === 'number' && (!Number.isSafeInteger(v) || v<0)) throw new Error('Barcode angka terlalu panjang atau tidak valid; simpan sebagai Plain text di Accurate Map');
  var s = String(v == null ? '' : v).trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(s) ? s : '';
}
function barcodeCell_(b) {
  // Pertahankan tipe numerik lama jika aman; leading zero dan angka panjang harus teks.
  return /^(0|[1-9]\d{0,14})$/.test(b) ? Number(b) : b;
}
function formatProductText_(sh,row,col,values) {
  values.forEach(function(v,i){if(typeof v==='string')sh.getRange(row+i,col).setNumberFormat('@');});
}
function cekProduk_(barcode) {
  var b = barcode_(barcode);
  var rec = produkMap_()[b];
  if (!rec) throw new Error('Barcode produk tidak ada di Accurate Map: ' + b);
  return { barcode: b, kode: rec[0], nama: rec[1], isi: rec[2] };
}

function cekUnique_(u) {
  var s = String(u || '').trim();
  if (!/^\d{8,80}$/.test(s)) throw new Error('Unique Barcode tidak valid: ' + s);
  return s;
}

function parseTanggal_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) throw new Error('Tanggal tidak valid');
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2])-1 || d.getDate() !== Number(m[3])) throw new Error('Tanggal tidak valid');
  return d;
}

function labelTanggal_(s) {
  parseTanggal_(s);
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) throw new Error('Tanggal tidak valid');
  return Number(m[3]) + ' ' + BULAN[Number(m[2]) - 1] + ' ' + m[1].slice(2);
}

/* index (0-based) baris terakhir yang terisi di salah satu kolom; -1 kalau kosong */
function lastUsed_(sh, first, last, cols) {
  var n = last - first + 1, best = -1;
  for (var c = 0; c < cols.length; c++) {
    var v = rng_(sh, first, cols[c], n, 1).getValues();
    for (var i = v.length - 1; i > best; i--) {
      if (v[i][0] !== '' && v[i][0] !== null) { best = i; break; }
    }
  }
  return best;
}

function waitCek_(sh, row, col) {
  var val = '';
  for (var i = 0; i < 24; i++) {
    SpreadsheetApp.flush();
    val = String(sh.getRange(row, col).getDisplayValue());
    if (val !== '' && val.indexOf('Loading') < 0) return val;
    Utilities.sleep(500);
  }
  return val;
}

/* ---------- helper blok Stok Opname ---------- */

function opBlock_(gudang) {
  var i = gudangList_().indexOf(gudang);
  if (i < 0) safeFail_('Gudang tidak dikenal: ' + gudang);
  return 1 + i * BLOCK_W;
}

function opState_(gudang) {
  var sh = sheet_(SH.OPNAME), col = opBlock_(gudang);
  var n = OP_LAST - OP_FIRST + 1;
  var bc = rng_(sh, OP_FIRST, col, n, 1).getValues();
  var uq = rng_(sh, OP_FIRST, col + 1, n, 1).getValues();
  var last = -1;
  for (var i = bc.length - 1; i >= 0; i--) {
    if ((bc[i][0] !== '' && bc[i][0] !== null) || (uq[i][0] !== '' && uq[i][0] !== null)) { last = i; break; }
  }
  var marker = -1, open = false, label = '';
  for (var j = last; j >= 0; j--) {
    var t = String(bc[j][0]);
    if (/^\s*selesai/i.test(t)) { marker = j; open = false; break; }
    if (/^\s*sesi\s/i.test(t)) { marker = j; open = true; label = t.replace(/^\s*sesi\s+/i, '').trim(); break; }
  }
  var uniq = {};
  if (open) {
    for (var k = marker + 1; k <= last; k++) {
      var u = String(uq[k][0]).trim();
      if (u) uniq[u] = OP_FIRST + k;
    }
  }
  return { sh: sh, col: col, last: last, open: open, label: label, uniq: uniq };
}

function ecerSet_(sh) {
  var v = rng_(sh, RE_FIRST, 4, RE_LAST - RE_FIRST + 1, 1).getValues();
  var s = {};
  for (var i = 0; i < v.length; i++) { var x = String(v[i][0]).trim(); if (x) s[x] = RE_FIRST + i; }
  return s;
}

/* tunggu sampai kolom Cek untuk k baris terisi semua; kembalikan array nilainya */
function waitCekRange_(sh, row, k, col, tries) {
  var vals = [];
  for (var t = 0; t < (tries || 40); t++) {
    SpreadsheetApp.flush();
    vals = sh.getRange(row, col, k, 1).getDisplayValues();
    var siap = true;
    for (var i = 0; i < k; i++) {
      var s = String(vals[i][0]);
      if (s === '' || s.indexOf('Loading') >= 0) { siap = false; break; }
    }
    if (siap) break;
    Utilities.sleep(500);
  }
  return vals;
}

function safeFail_(msg){var e=new Error(msg);e.safe=true;throw e;}
function gagal_(i, msg) { return { i: i, ok: false, error: msg }; }

/* Cek hasil rumus untuk k baris yang baru ditulis. Jika belum siap: lempar error.verify (keadaan disimpan di jurnal). */
function verifyRows_(spec, res, tries) {
  var sh = sheet_(spec.sheet);
  var cek = waitCekRange_(sh, spec.row, spec.k, spec.col, tries);
  var k, c;
  for (k = 0; k < spec.k; k++) {
    if (String(sh.getRange(spec.row + k, spec.uc).getValue()).trim() !== spec.us[k]) {
      var e1 = new Error('Baris ' + (spec.row + k) + ' di Sheet sudah berubah; admin perlu cek jurnal');
      e1.final = true; throw e1;
    }
    c = String(cek[k][0]).trim().toUpperCase();
    if (!c || c.indexOf('LOADING') >= 0 || c.indexOf('#') === 0) {
      var e2 = new Error('Kolom Cek belum siap; baris ' + (spec.row + k));
      e2.verify = { spec: spec, res: res }; throw e2;
    }
  }
  for (k = 0; k < spec.k; k++) {
    c = String(cek[k][0]).trim().toUpperCase();
    if (c !== spec.ok) {
      for (var z = 0; z < spec.clear.length; z++) sh.getRange(spec.row + k, spec.clear[z][0], 1, spec.clear[z][1]).clearContent();
      var r = res.filter(function (x) { return x.i === spec.idx[k]; })[0];
      r.ok = false; r.error = spec.pre + (c || 'belum bisa dicek'); delete r.nama;
    }
  }
  return res;
}

function resumeVerify_(sh, row, state) {
  try {
    var res = verifyRows_(state.spec, state.res, 40);
    var result = { ok: true, results: res };
    sh.getRange(row, 3, 1, 2).setValues([['DONE', JSON.stringify(result)]]);
    SpreadsheetApp.flush();
    return result;
  } catch (err) {
    if (err.verify) return { ok: false, uncertain: true, error: 'Sheet masih menghitung ulang. Data aman dan akan dicek lagi otomatis.' };
    return { ok: false, uncertain: true, error: 'Perlu pemeriksaan admin: ' + String((err && err.message) || err) };
  }
}

/* ---------- KIRIM ANTREAN (batch) ---------- */

function kirimOpname_(req) {
  var res = [], items = req.items || [];
  var st = opState_(req.gudang);
  var label = labelTanggal_(req.sesi);
  var row = OP_FIRST + st.last + 1;
  var marker = false;
  if (st.open) {
    if (st.label.toLowerCase() !== label.toLowerCase()) {
      safeFail_('Di sheet, sesi ' + req.gudang + ' masih terbuka dengan tanggal "' + st.label + '", sedangkan antrean ini "' + label + '". Samakan tanggal sesi, atau tutup sesi lama dulu.');
    }
  } else {
    if (req.tutup) return {ok:false,error:'Tidak ada sesi terbuka untuk ditutup'};
    marker = true;
  }
  var seen = {}, vals = [], map = produkMap_();
  for (var i = 0; i < items.length; i++) {
    try {
      var b = barcode_(items[i].barcode), u = cekUnique_(items[i].unique);
      var rec = map[b];
      if (!rec) { res.push(gagal_(i, 'Barcode produk tidak ada di Accurate Map')); continue; }
      if (st.uniq[u]) { res.push(gagal_(i, 'Unique sudah ada di sesi ini (baris ' + st.uniq[u] + ')')); continue; }
      if (seen[u]) { res.push(gagal_(i, 'Unique dobel di antrean')); continue; }
      seen[u] = 1;
      vals.push([barcodeCell_(b), u]);
      res.push({ i: i, ok: true, nama: rec[1] });
    } catch (e) { res.push(gagal_(i, String(e.message || e))); }
  }
  if (!vals.length && !req.tutup) return {ok:true,results:res,sesi:label,mulai:false,tutup:false};
  var need = vals.length + (marker ? 1 : 0) + (req.tutup ? 1 : 0);
  if (row + need - 1 > Math.min(OP_LAST,st.sh.getMaxRows())) safeFail_('Blok gudang tidak cukup baris');
  if (marker) { st.sh.getRange(row, st.col).setValue('SESI ' + label); row++; }
  if (vals.length) { formatProductText_(st.sh,row,st.col,vals.map(function(v){return v[0]})); st.sh.getRange(row, st.col+1, vals.length, 1).setNumberFormat('@'); st.sh.getRange(row, st.col, vals.length, 2).setValues(vals); row += vals.length; }
  if (req.tutup) { st.sh.getRange(row, st.col).setValue('SELESAI'); }
  return { ok: true, results: res, sesi: label, mulai: marker, tutup: !!req.tutup };
}

function kirimPindah_(req) {
  var res = [], items = req.items || [], g = gudangList_(), map = produkMap_();
  var seen = {}, rows = [], idx = [];
  for (var i = 0; i < items.length; i++) {
    try {
      var it = items[i], b = barcode_(it.barcode), u = cekUnique_(it.unique);
      if (!map[b]) { res.push(gagal_(i, 'Barcode produk tidak ada di Accurate Map')); continue; }
      if (g.indexOf(it.dari) < 0 || g.indexOf(it.ke) < 0) { res.push(gagal_(i, 'Gudang tidak dikenal')); continue; }
      if (it.dari === it.ke) { res.push(gagal_(i, 'Gudang asal dan tujuan sama')); continue; }
      var key = u + '|' + it.dari + '|' + it.ke;
      if (seen[key]) { res.push(gagal_(i, 'Dobel di antrean')); continue; }
      seen[key] = 1;
      rows.push({ tgl: parseTanggal_(it.tanggal), b: barcodeCell_(b), u: u, dari: it.dari, ke: it.ke });
      idx.push(i);
      res.push({ i: i, ok: true, nama: map[b][1] });
    } catch (e) { res.push(gagal_(i, String(e.message || e))); }
  }
  if (rows.length) {
    var sh = sheet_(SH.PINDAH);
    var row = PG_FIRST + lastUsed_(sh, PG_FIRST, PG_LAST, [2, 3]) + 1;
    if (row + rows.length - 1 > Math.min(PG_LAST,sh.getMaxRows())) safeFail_('Sheet Pindah Gudang tidak cukup baris');
    formatProductText_(sh,row,2,rows.map(function(r){return r.b}));
    sh.getRange(row,3,rows.length,1).setNumberFormat('@');
    sh.getRange(row, 1, rows.length, 3).setValues(rows.map(function (r) { return [r.tgl, r.b, r.u]; }));
    sh.getRange(row, 6, rows.length, 2).setValues(rows.map(function (r) { return [r.dari, r.ke]; }));
    verifyRows_({sheet:SH.PINDAH,row:row,k:rows.length,col:9,ok:'OK',clear:[[1,3],[6,2]],idx:idx,uc:3,us:rows.map(function(r){return r.u}),pre:'Ditolak: '}, res);
  }
  return { ok: true, results: res };
}

function kirimEceran_(req) {
  var res = [], items = req.items || [], map = produkMap_();
  var sh = sheet_(SH.ECERAN), ada = ecerSet_(sh), seen = {}, rows = [], idx = [];
  for (var i = 0; i < items.length; i++) {
    try {
      var it = items[i], b = barcode_(it.barcode), u = cekUnique_(it.unique);
      if (!map[b]) { res.push(gagal_(i, 'Barcode produk tidak ada di Accurate Map')); continue; }
      if (ada[u]) { res.push(gagal_(i, 'Roll sudah dibuka eceran (baris ' + ada[u] + ')')); continue; }
      if (seen[u]) { res.push(gagal_(i, 'Dobel di antrean')); continue; }
      seen[u] = 1;
      rows.push({ tgl: parseTanggal_(it.tanggal), b: barcodeCell_(b), u: u });
      idx.push(i);
      res.push({ i: i, ok: true, nama: map[b][1] });
    } catch (e) { res.push(gagal_(i, String(e.message || e))); }
  }
  if (rows.length) {
    var row = RE_FIRST + lastUsed_(sh, RE_FIRST, RE_LAST, [3, 4]) + 1;
    if (row + rows.length - 1 > Math.min(RE_LAST,sh.getMaxRows())) safeFail_('Sheet Roll Eceran tidak cukup baris');
    formatProductText_(sh,row,3,rows.map(function(r){return r.b}));
    sh.getRange(row,4,rows.length,1).setNumberFormat('@');
    sh.getRange(row, 2, rows.length, 3).setValues(rows.map(function (r) { return [r.tgl, r.b, r.u]; }));
    verifyRows_({sheet:SH.ECERAN,row:row,k:rows.length,col:11,ok:'AKTIF',clear:[[2,3]],idx:idx,uc:4,us:rows.map(function(r){return r.u}),pre:'Ditolak: status '}, res);
  }
  return { ok: true, results: res };
}

function kirimKeluar_(req) {
  var res = [], items = req.items || [], map = produkMap_();
  var re = sheet_(SH.ECERAN), ec = ecerSet_(re), seen = {}, rows = [], idx = [];
  for (var i = 0; i < items.length; i++) {
    try {
      var it = items[i], b = barcode_(it.barcode), u = cekUnique_(it.unique);
      var nota = String(it.nota || '').trim();
      if (!map[b]) { res.push(gagal_(i, 'Barcode produk tidak ada di Accurate Map')); continue; }
      if (!nota || /^[=+@-]/.test(nota) || nota.length > 150) { res.push(gagal_(i, 'Isi No. Nota')); continue; }
      var meter = (it.meter === '' || it.meter === null || it.meter === undefined) ? null : Number(String(it.meter).replace(',', '.'));
      if (ec[u]) {
        if (meter === null || !isFinite(meter)) {
          res.push({ i: i, ok: false, needMeter: true, sisa: re.getRange(ec[u], 10).getDisplayValue(), error: 'Roll eceran: isi meter yang terjual.' });
          continue;
        }
        if (meter <= 0) { res.push(gagal_(i, 'Meter harus lebih dari 0')); continue; }
      } else {
        if (meter !== null) { res.push(gagal_(i, 'Bukan roll eceran. Kosongkan meter untuk roll utuh.')); continue; }
        if (seen[u]) { res.push(gagal_(i, 'Roll dobel di antrean')); continue; }
        seen[u] = 1;
      }
      rows.push({ tgl: parseTanggal_(it.tanggal), nota: nota, b: barcodeCell_(b), u: u, m: meter });
      idx.push(i);
      res.push({ i: i, ok: true, nama: map[b][1] });
    } catch (e) { res.push(gagal_(i, String(e.message || e))); }
  }
  if (rows.length) {
    var sh = sheet_(SH.KELUAR);
    var row = KB_FIRST + lastUsed_(sh, KB_FIRST, KB_LAST, [3, 4]) + 1;
    if (row + rows.length - 1 > Math.min(KB_LAST,sh.getMaxRows())) safeFail_('Sheet Keluar Barang tidak cukup baris');
    formatProductText_(sh,row,3,rows.map(function(r){return r.b}));
    sh.getRange(row,4,rows.length,1).setNumberFormat('@');
    sh.getRange(row, 1, rows.length, 4).setValues(rows.map(function (r) { return [r.tgl, r.nota, r.b, r.u]; }));
    for (var m = 0; m < rows.length; m++) { if (rows[m].m !== null) sh.getRange(row + m, 9).setValue(rows[m].m); }
    verifyRows_({sheet:SH.KELUAR,row:row,k:rows.length,col:11,ok:'OK',clear:[[1,4],[9,1]],idx:idx,uc:4,us:rows.map(function(r){return r.u}),pre:'Ditolak: '}, res);
  }
  return { ok: true, results: res };
}

function hKirim(req) {
  if (req.action === 'hapus') return hapus_(req);
  if (req.mode === 'opname') return kirimOpname_(req);
  if (req.mode === 'pindah') return kirimPindah_(req);
  if (req.mode === 'eceran') return kirimEceran_(req);
  if (req.mode === 'keluar') return kirimKeluar_(req);
  throw new Error('Mode tidak dikenal');
}

/* ---------- HAPUS item yang sudah terkirim (v3.2) ----------
 * Hanya mengosongkan sel scan pada baris yang isinya persis sama dengan yang dikirim app
 * (produk, unique, dan konteks). Rumus tidak disentuh. Baris yang sudah berubah atau tidak cocok
 * tidak dihapus; app menampilkan alasannya dan admin menghapus manual. */

function same_(v, s) { return String(v == null ? '' : v).trim() === String(s == null ? '' : s).trim(); }
function sameDate_(v, ymd, tz) {
  return (v instanceof Date) && Utilities.formatDate(v, tz, 'yyyy-MM-dd') === String(ymd || '');
}

function hapus_(req) {
  var it = (req.items || [])[0];
  if (!it) safeFail_('Tidak ada item untuk dihapus');
  var b, u, r;
  try { b = barcode_(it.barcode); u = cekUnique_(it.unique); } catch (e) { safeFail_(String((e && e.message) || e)); }
  if (!b) safeFail_('Barcode tidak valid');
  if (req.mode === 'opname') r = hapusOpname_(req, b, u);
  else if (req.mode === 'pindah') r = hapusPindah_(it, b, u);
  else if (req.mode === 'eceran') r = hapusEceran_(it, b, u);
  else r = hapusKeluar_(it, b, u);
  return { ok: true, results: [r.ok ? { i: 0, ok: true, row: r.row } : gagal_(0, r.error)] };
}

function hapusOpname_(req, b, u) {
  var label = labelTanggal_(req.sesi), st = opState_(req.gudang);
  if (!st.open) return { ok: false, error: 'Sesi ' + req.gudang + ' sudah ditutup (SELESAI), jadi tidak bisa dihapus dari app. Hapus manual di Sheet.' };
  if (st.label.toLowerCase() !== label.toLowerCase()) return { ok: false, error: 'Sesi yang terbuka di Sheet bertanggal "' + st.label + '", bukan "' + label + '". Hapus manual di Sheet.' };
  var row = st.uniq[u];
  if (!row) return { ok: false, error: 'Unique tidak ditemukan di sesi ini (mungkin sudah dihapus).' };
  if (!same_(st.sh.getRange(row, st.col).getValue(), b)) return { ok: false, error: 'Baris ' + row + ' berisi produk lain. Hapus manual di Sheet.' };
  st.sh.getRange(row, st.col, 1, 2).clearContent();
  return { ok: true, row: row };
}

function hapusPindah_(it, b, u) {
  var sh = sheet_(SH.PINDAH), tz = ss_().getSpreadsheetTimeZone();
  var v = rng_(sh, PG_FIRST, 1, PG_LAST - PG_FIRST + 1, 7).getValues();
  for (var i = v.length - 1; i >= 0; i--) {
    var r = v[i];
    if (!same_(r[2], u) || !same_(r[1], b) || !same_(r[5], it.dari) || !same_(r[6], it.ke) || !sameDate_(r[0], it.tanggal, tz)) continue;
    sh.getRange(PG_FIRST + i, 1, 1, 3).clearContent();
    sh.getRange(PG_FIRST + i, 6, 1, 2).clearContent();
    return { ok: true, row: PG_FIRST + i };
  }
  return { ok: false, error: 'Baris tidak ditemukan di Pindah Gudang (mungkin sudah dihapus atau diubah). Cek di Sheet.' };
}

function hapusEceran_(it, b, u) {
  var sh = sheet_(SH.ECERAN), row = ecerSet_(sh)[u];
  if (!row) return { ok: false, error: 'Roll tidak ditemukan di Roll Eceran (mungkin sudah dihapus).' };
  if (!same_(sh.getRange(row, 3).getValue(), b)) return { ok: false, error: 'Baris ' + row + ' berisi produk lain. Hapus manual di Sheet.' };
  var kv = rng_(sheet_(SH.KELUAR), KB_FIRST, 4, KB_LAST - KB_FIRST + 1, 1).getValues();
  for (var i = 0; i < kv.length; i++) {
    if (same_(kv[i][0], u)) return { ok: false, error: 'Roll ini sudah tercatat di Keluar Barang (baris ' + (KB_FIRST + i) + '). Hapus catatan keluarnya dulu.' };
  }
  sh.getRange(row, 2, 1, 3).clearContent();
  return { ok: true, row: row };
}

function hapusKeluar_(it, b, u) {
  var sh = sheet_(SH.KELUAR), tz = ss_().getSpreadsheetTimeZone();
  var v = rng_(sh, KB_FIRST, 1, KB_LAST - KB_FIRST + 1, 9).getValues();
  var nota = String(it.nota || '').trim();
  var meter = (it.meter === '' || it.meter === null || it.meter === undefined) ? null : Number(String(it.meter).replace(',', '.'));
  for (var i = v.length - 1; i >= 0; i--) {
    var r = v[i];
    if (!same_(r[3], u) || !same_(r[2], b) || !same_(r[1], nota) || !sameDate_(r[0], it.tanggal, tz)) continue;
    var mv = (r[8] === '' || r[8] === null || r[8] === undefined) ? null : Number(r[8]);
    if ((meter === null) !== (mv === null)) continue;
    if (meter !== null && Math.abs(meter - mv) > 1e-9) continue;
    sh.getRange(KB_FIRST + i, 1, 1, 4).clearContent();
    sh.getRange(KB_FIRST + i, 9).clearContent();
    return { ok: true, row: KB_FIRST + i };
  }
  return { ok: false, error: 'Baris tidak ditemukan di Keluar Barang (mungkin sudah dihapus atau diubah). Cek di Sheet.' };
}

/* ---------- boot: data untuk halaman (disimpan di HP) ---------- */

function hBoot() {
  var map = produkMap_(), prod = Object.create(null);
  for (var k in map) prod[k] = [map[k][0], map[k][1], map[k][2]];
  return { ok: true, version: API_VERSION, features: FEATURES, gudang: gudangList_(), produk: prod };
}

/* Jalankan sekali dari editor terikat ke spreadsheet. PIN di Project Settings > Script properties. */
function izinkan() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Buka Apps Script dari spreadsheet yang benar');
  var p = PropertiesService.getScriptProperties();
  if (!/^\d{8,}$/.test(p.getProperty('ORIN_PIN') || '')) throw new Error('Set ORIN_PIN minimal 8 digit acak di Script properties');
  Object.keys(SH).forEach(function(k){if(!ss.getSheetByName(SH[k]))throw new Error('Sheet tidak ditemukan: '+SH[k]);});
  p.setProperty('ORIN_SPREADSHEET_ID',ss.getId());
  var j = ss.getSheetByName(JOURNAL);
  if (!j) {
    j=ss.insertSheet(JOURNAL);
    j.appendRow(['Request ID','Payload SHA256','Status','Response JSON','Waktu','Payload (tanpa PIN)']);
    j.hideSheet();
  }
  Logger.log(gudangList_().join(', '));
}
