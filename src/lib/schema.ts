import { db } from './db';

export async function initDatabaseSchema() {
  await db.batch([
    // 1. Akun Pengguna (Pusat & Admin 6 Cabang)
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      nama TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'ADMIN_CABANG',
      cabang TEXT NOT NULL DEFAULT 'PURWOKERTO',
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )`,

    // 2. Barang Terima (MANIFES_CABANG)
    `CREATE TABLE IF NOT EXISTS manifes_terima (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      supir TEXT DEFAULT '',
      tgl_resi TEXT NOT NULL,
      tgl_masuk TEXT NOT NULL,
      pengirim TEXT DEFAULT '',
      no_resi TEXT UNIQUE NOT NULL,
      penerima TEXT DEFAULT '',
      tujuan_area TEXT DEFAULT '',
      coly REAL DEFAULT 0,
      kg REAL DEFAULT 0,
      m3 REAL DEFAULT 0,
      tunai REAL DEFAULT 0,
      tujuan_nom REAL DEFAULT 0,
      va REAL DEFAULT 0,
      keterangan TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_manifes_cab_tgl ON manifes_terima(cabang, tgl_masuk)`,

    // 3. Distribusi Kurir & Ambil Gudang
    `CREATE TABLE IF NOT EXISTS distribusi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      no_surat TEXT NOT NULL,
      tanggal TEXT NOT NULL,
      no_resi TEXT UNIQUE NOT NULL,
      pengirim TEXT DEFAULT '',
      penerima TEXT DEFAULT '',
      tujuan_area TEXT DEFAULT '',
      koli REAL DEFAULT 0,
      muat TEXT DEFAULT '',
      tunai REAL DEFAULT 0,
      tujuan_nom REAL DEFAULT 0,
      va REAL DEFAULT 0,
      penerima_aktual TEXT NOT NULL,
      lead_time INTEGER DEFAULT 1,
      area TEXT DEFAULT '',
      bayar TEXT DEFAULT '',
      lain_lain REAL DEFAULT 0,
      ket_dist TEXT DEFAULT '',
      sopir TEXT NOT NULL,
      kenek TEXT DEFAULT '',
      admin TEXT DEFAULT '',
      bbm REAL DEFAULT 0,
      lb REAL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_dist_cab_tgl ON distribusi(cabang, tanggal)`,
    `CREATE INDEX IF NOT EXISTS idx_dist_surat ON distribusi(no_surat)`,

    // 4. Barang Kirim
    `CREATE TABLE IF NOT EXISTS barang_kirim (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      tgl_brg TEXT NOT NULL,
      tgl_brkt TEXT NOT NULL,
      pengirim TEXT DEFAULT '',
      no_resi TEXT UNIQUE NOT NULL,
      penerima TEXT DEFAULT '',
      tujuan TEXT DEFAULT '',
      partai TEXT DEFAULT '',
      kg REAL DEFAULT 0,
      m3 REAL DEFAULT 0,
      tunai REAL DEFAULT 0,
      tujuan_nom REAL DEFAULT 0,
      va REAL DEFAULT 0,
      bayar TEXT DEFAULT '',
      keterangan TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_brgkrm_cab_tgl ON barang_kirim(cabang, tgl_brkt)`,

    // 5. Kas Gudang Harian (Masuk & Keluar)
    `CREATE TABLE IF NOT EXISTS kas_gudang (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      tanggal TEXT NOT NULL,
      jenis TEXT NOT NULL,
      kategori TEXT DEFAULT '',
      uraian TEXT NOT NULL,
      nominal REAL DEFAULT 0,
      admin TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_kas_cab_tgl ON kas_gudang(cabang, tanggal)`,

    // 6. Armada (KIR & Pajak)
    `CREATE TABLE IF NOT EXISTS armada (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      nopol TEXT UNIQUE NOT NULL,
      jenis_kendaraan TEXT DEFAULT '',
      tgl_kir TEXT DEFAULT '',
      tgl_pajak TEXT DEFAULT '',
      tgl_stnk TEXT DEFAULT '',
      keterangan TEXT DEFAULT ''
    )`,
    // 7. Pelunasan Tagihan / Piutang
    `CREATE TABLE IF NOT EXISTS pelunasan_tagihan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      no_resi TEXT UNIQUE NOT NULL,
      sumber TEXT NOT NULL DEFAULT 'DISTRIBUSI',
      customer TEXT DEFAULT '',
      nominal_tagihan REAL DEFAULT 0,
      nominal_bayar REAL DEFAULT 0,
      tgl_lunas TEXT NOT NULL,
      metode_bayar TEXT DEFAULT 'TRANSFER',
      keterangan TEXT DEFAULT '',
      admin TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_tagihan_cab ON pelunasan_tagihan(cabang, tgl_lunas)`,

    // 8. Master Karyawan Cabang
    `CREATE TABLE IF NOT EXISTS karyawan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      nik TEXT DEFAULT '',
      nama TEXT NOT NULL,
      jabatan TEXT NOT NULL DEFAULT 'SOPIR',
      gaji_pokok REAL DEFAULT 0,
      tunjangan_harian REAL DEFAULT 0,
      status_aktif INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )`,

    // 9. Absensi Harian Karyawan
    `CREATE TABLE IF NOT EXISTS absensi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      karyawan_id INTEGER NOT NULL,
      tanggal TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'HADIR',
      lembur_jam REAL DEFAULT 0,
      keterangan TEXT DEFAULT '',
      UNIQUE(karyawan_id, tanggal)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_absensi_cab_tgl ON absensi(cabang, tanggal)`,

    // 10. Payroll / Slip Gaji Bulanan
    `CREATE TABLE IF NOT EXISTS payroll (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cabang TEXT NOT NULL,
      periode TEXT NOT NULL,
      karyawan_id INTEGER NOT NULL,
      hari_hadir INTEGER DEFAULT 0,
      gaji_pokok REAL DEFAULT 0,
      total_tunjangan REAL DEFAULT 0,
      bonus_ritase REAL DEFAULT 0,
      potongan_kasbon REAL DEFAULT 0,
      total_terima REAL DEFAULT 0,
      status_bayar TEXT DEFAULT 'DRAFT',
      UNIQUE(karyawan_id, periode)
    )`,
  ], 'write');
}