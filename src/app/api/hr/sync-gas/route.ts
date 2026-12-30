import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { canAccessRestricted, getSession, resolveAllowedCabang } from '@/lib/auth';
import { normalizeDateISO, parseNum } from '@/lib/business-rules';

function isDummyCabang(raw: unknown): boolean {
  const s = String(raw || '').trim().toUpperCase();
  return s === '007AAA' || s === 'AAA' || s === 'DUMMY' || s === 'TEST';
}

function normalizeGasCabang(raw: unknown): string {
  const s = String(raw || '').trim().toUpperCase();
  const map: Record<string, string> = {
    '007PWT': 'PURWOKERTO',
    PWT: 'PURWOKERTO',
    '007BMS': 'BANYUMAS SELATAN',
    BMS: 'BANYUMAS SELATAN',
    '007CLP': 'CILACAP',
    CLP: 'CILACAP',
    '007PBG': 'PURBALINGGA',
    PBG: 'PURBALINGGA',
    '007BNR': 'BANJARNEGARA',
    BNR: 'BANJARNEGARA',
    '007KBM': 'KEBUMEN',
    KBM: 'KEBUMEN',
  };
  return map[s] || s || 'PURWOKERTO';
}

let gasSyncTablesReady = false;

async function ensureGasSyncTables() {
  if (gasSyncTablesReady) return;
  await db.batch(
    [
      // 1. Rekap Payroll Mingguan
      `CREATE TABLE IF NOT EXISTS gas_payroll_recap (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sync_id TEXT NOT NULL UNIQUE,
        cabang TEXT NOT NULL,
        lokasi_bayar TEXT NOT NULL,
        periode_label TEXT NOT NULL,
        tgl_bayar TEXT NOT NULL,
        total_karyawan INTEGER DEFAULT 0,
        total_gaji_kotor REAL DEFAULT 0,
        total_potongan_kasbon REAL DEFAULT 0,
        total_gaji_bersih REAL DEFAULT 0,
        detail_json TEXT DEFAULT '[]',
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      // 2. Rekap Performa Absensi
      `CREATE TABLE IF NOT EXISTS gas_absensi_recap (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sync_id TEXT NOT NULL UNIQUE,
        cabang TEXT NOT NULL,
        periode TEXT NOT NULL,
        nik TEXT DEFAULT '',
        nama TEXT NOT NULL,
        jabatan TEXT DEFAULT '',
        hari_kerja INTEGER DEFAULT 0,
        hadir INTEGER DEFAULT 0,
        terlambat INTEGER DEFAULT 0,
        izin_sakit INTEGER DEFAULT 0,
        alpha INTEGER DEFAULT 0,
        jam_lembur REAL DEFAULT 0,
        kerja_pagi INTEGER DEFAULT 0,
        uang_makan INTEGER DEFAULT 0,
        skor_disiplin REAL DEFAULT 100,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      // 3. Rekap Kasbon dari GAS
      `CREATE TABLE IF NOT EXISTS gas_kasbon_recap (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sync_id TEXT NOT NULL UNIQUE,
        id_kasbon TEXT NOT NULL,
        id_karyawan TEXT DEFAULT '',
        nama_karyawan TEXT NOT NULL,
        cabang TEXT NOT NULL,
        tanggal TEXT NOT NULL,
        nominal_kasbon REAL DEFAULT 0,
        keterangan TEXT DEFAULT '',
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      // 4. Rekap Cicilan Kasbon dari GAS
      `CREATE TABLE IF NOT EXISTS gas_cicilan_recap (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sync_id TEXT NOT NULL UNIQUE,
        id_kasbon TEXT NOT NULL,
        id_karyawan TEXT DEFAULT '',
        nama_karyawan TEXT NOT NULL,
        cabang TEXT NOT NULL,
        tanggal_bayar TEXT NOT NULL,
        nominal_cicilan REAL DEFAULT 0,
        sisa_kasbon_setelahnya REAL DEFAULT 0,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      // 5. Master Karyawan dari tb_karyawan GAS
      `CREATE TABLE IF NOT EXISTS gas_karyawan_recap (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        id_karyawan TEXT NOT NULL UNIQUE,
        nama_lengkap TEXT NOT NULL,
        jabatan TEXT DEFAULT '',
        cabang TEXT NOT NULL,
        email TEXT DEFAULT '',
        gaji_harian REAL DEFAULT 0,
        hari_libur_rutin TEXT DEFAULT '',
        status TEXT DEFAULT 'AKTIF',
        insentif_khusus REAL DEFAULT 0,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      // 6. Histori Log Harian Absensi dari tb_absensi GAS
      `CREATE TABLE IF NOT EXISTS gas_absensi_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        id_absen TEXT NOT NULL UNIQUE,
        id_karyawan TEXT DEFAULT '',
        nama TEXT NOT NULL,
        cabang TEXT NOT NULL,
        tanggal TEXT NOT NULL,
        jam_masuk TEXT DEFAULT '',
        jam_keluar TEXT DEFAULT '',
        koordinat TEXT DEFAULT '',
        status_radius TEXT DEFAULT '',
        dapat_kerja_pagi TEXT DEFAULT '',
        dapat_uang_makan TEXT DEFAULT '',
        dapat_overtime TEXT DEFAULT '',
        catatan_koreksi TEXT DEFAULT '',
        link_bukti_manual TEXT DEFAULT '',
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS idx_gas_abs_cab_per ON gas_absensi_recap(cabang, periode)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_pay_cab_tgl ON gas_payroll_recap(lokasi_bayar, tgl_bayar)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_kasbon_cab_tgl ON gas_kasbon_recap(cabang, tanggal)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_cicilan_cab_tgl ON gas_cicilan_recap(cabang, tanggal_bayar)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_kary_cab ON gas_karyawan_recap(cabang, status)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_abs_log_cab_tgl ON gas_absensi_log(cabang, tanggal)`,
    ],
    'write'
  );

  const absInfo = await db.execute(`PRAGMA table_info(gas_absensi_recap)`);
  const absCols = new Set(absInfo.rows.map((r) => String(r.name || '').toLowerCase()));
  if (!absCols.has('kerja_pagi')) {
    try {
      await db.execute(`ALTER TABLE gas_absensi_recap ADD COLUMN kerja_pagi INTEGER DEFAULT 0`);
    } catch {}
  }
  if (!absCols.has('uang_makan')) {
    try {
      await db.execute(`ALTER TABLE gas_absensi_recap ADD COLUMN uang_makan INTEGER DEFAULT 0`);
    } catch {}
  }

  const kasInfo = await db.execute(`PRAGMA table_info(kas_gudang)`);
  const kasCols = new Set(kasInfo.rows.map((r) => String(r.name || '').toLowerCase()));
  if (!kasCols.has('external_ref')) {
    try {
      await db.execute(`ALTER TABLE kas_gudang ADD COLUMN external_ref TEXT DEFAULT NULL`);
    } catch {}
  }
  await db.execute(`UPDATE kas_gudang SET external_ref = NULL WHERE external_ref = ''`);
  try {
    await db.execute(`DROP INDEX IF EXISTS idx_kas_external_ref`);
    await db.execute(`CREATE UNIQUE INDEX IF NOT EXISTS idx_kas_external_ref ON kas_gudang(external_ref)`);
  } catch {}

  // Hapus data dummy 007AAA & konversi kode cabang lama 007XXX
  await db.batch(
    [
      `DELETE FROM gas_absensi_recap WHERE cabang LIKE '007%'`,
      `DELETE FROM gas_payroll_recap WHERE cabang LIKE '007%' OR lokasi_bayar LIKE '007%'`,
      `DELETE FROM gas_kasbon_recap WHERE cabang = '007AAA'`,
      `DELETE FROM gas_cicilan_recap WHERE cabang = '007AAA'`,
      `DELETE FROM gas_karyawan_recap WHERE cabang = '007AAA'`,
      `DELETE FROM kas_gudang WHERE cabang = '007AAA' AND external_ref LIKE 'GAS-%'`,
      `DELETE FROM gas_absensi_log WHERE cabang LIKE '007%'`,
    ],
    'write'
  );

  const codeFixes: [string, string][] = [
    ['007PWT', 'PURWOKERTO'],
    ['007BMS', 'BANYUMAS SELATAN'],
    ['007CLP', 'CILACAP'],
    ['007PBG', 'PURBALINGGA'],
    ['007BNR', 'BANJARNEGARA'],
    ['007KBM', 'KEBUMEN'],
  ];
  for (const [oldCode, newName] of codeFixes) {
    await db.batch(
      [
        { sql: `UPDATE gas_kasbon_recap SET cabang = ? WHERE cabang = ?`, args: [newName, oldCode] },
        { sql: `UPDATE gas_cicilan_recap SET cabang = ? WHERE cabang = ?`, args: [newName, oldCode] },
        { sql: `UPDATE gas_karyawan_recap SET cabang = ? WHERE cabang = ?`, args: [newName, oldCode] },
        { sql: `UPDATE kas_gudang SET cabang = ? WHERE cabang = ?`, args: [newName, oldCode] },
      ],
      'write'
    );
  }

  gasSyncTablesReady = true;
}

// GET: Ambil seluruh rekap GAS untuk Tab HR
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  if (!canAccessRestricted(session.role)) {
    return NextResponse.json({ ok: false, error: 'Data rekap HR & Payroll hanya dapat diakses oleh Admin Cabang atau PUSAT.' }, { status: 403 });
  }

  await ensureGasSyncTables();

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
  const periode = String(
    searchParams.get('periode') || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7)
  ).trim();
  const tanggal = String(searchParams.get('tanggal') || '').trim();

  const [absRes, payRes, kasbonRes, cicilanRes, karyRes, absLogRes] = await Promise.all([
    cab === 'ALL'
      ? db.execute({
          sql: `SELECT * FROM gas_absensi_recap WHERE periode = ? ORDER BY cabang ASC, skor_disiplin DESC, nama ASC`,
          args: [periode],
        })
      : db.execute({
          sql: `SELECT * FROM gas_absensi_recap WHERE cabang = ? AND periode = ? ORDER BY skor_disiplin DESC, nama ASC`,
          args: [cab, periode],
        }),
    cab === 'ALL'
      ? db.execute({
          sql: `SELECT * FROM gas_payroll_recap WHERE substr(tgl_bayar, 1, 7) = ? ORDER BY tgl_bayar DESC, id DESC`,
          args: [periode],
        })
      : db.execute({
          sql: `SELECT * FROM gas_payroll_recap WHERE (cabang = ? OR lokasi_bayar = ?) AND substr(tgl_bayar, 1, 7) = ? ORDER BY tgl_bayar DESC, id DESC`,
          args: [cab, cab, periode],
        }),
    cab === 'ALL'
      ? db.execute({
          sql: `SELECT * FROM gas_kasbon_recap WHERE substr(tanggal, 1, 7) = ? ORDER BY tanggal DESC, id DESC`,
          args: [periode],
        })
      : db.execute({
          sql: `SELECT * FROM gas_kasbon_recap WHERE cabang = ? AND substr(tanggal, 1, 7) = ? ORDER BY tanggal DESC, id DESC`,
          args: [cab, periode],
        }),
    cab === 'ALL'
      ? db.execute({
          sql: `SELECT * FROM gas_cicilan_recap WHERE substr(tanggal_bayar, 1, 7) = ? ORDER BY tanggal_bayar DESC, id DESC`,
          args: [periode],
        })
      : db.execute({
          sql: `SELECT * FROM gas_cicilan_recap WHERE cabang = ? AND substr(tanggal_bayar, 1, 7) = ? ORDER BY tanggal_bayar DESC, id DESC`,
          args: [cab, periode],
        }),
    cab === 'ALL'
      ? db.execute(`SELECT * FROM gas_karyawan_recap ORDER BY cabang ASC, nama_lengkap ASC`)
      : db.execute({
          sql: `SELECT * FROM gas_karyawan_recap WHERE cabang = ? ORDER BY nama_lengkap ASC`,
          args: [cab],
        }),
    tanggal
      ? cab === 'ALL'
        ? db.execute({
            sql: `SELECT * FROM gas_absensi_log WHERE tanggal = ? ORDER BY cabang ASC, jam_masuk ASC, nama ASC`,
            args: [tanggal],
          })
        : db.execute({
            sql: `SELECT * FROM gas_absensi_log WHERE cabang = ? AND tanggal = ? ORDER BY jam_masuk ASC, nama ASC`,
            args: [cab, tanggal],
          })
      : cab === 'ALL'
      ? db.execute({
          sql: `SELECT * FROM gas_absensi_log WHERE substr(tanggal, 1, 7) = ? ORDER BY tanggal DESC, cabang ASC, jam_masuk ASC LIMIT 500`,
          args: [periode],
        })
      : db.execute({
          sql: `SELECT * FROM gas_absensi_log WHERE cabang = ? AND substr(tanggal, 1, 7) = ? ORDER BY tanggal DESC, jam_masuk ASC LIMIT 500`,
          args: [cab, periode],
        }),
  ]);

  return NextResponse.json({
    ok: true,
    periode,
    absensiRecap: absRes.rows,
    payrollRecap: payRes.rows.map((p) => ({
      ...p,
      details: (() => {
        try {
          return JSON.parse(String(p.detail_json || '[]'));
        } catch {
          return [];
        }
      })(),
    })),
    kasbonRecap: kasbonRes.rows,
    cicilanRecap: cicilanRes.rows,
    karyawanRecap: karyRes.rows,
    absensiLog: absLogRes.rows,
  });
}

// POST: Webhook penerima data dari Google Apps Script
export async function POST(req: Request) {
  const secret = process.env.GAS_SYNC_SECRET || '';
  const incomingKey = req.headers.get('x-api-key') || '';
  const keyBuf = Buffer.from(incomingKey);
  const secBuf = Buffer.from(secret);
  const validKey =
    secret.length > 0 && keyBuf.length === secBuf.length && crypto.timingSafeEqual(keyBuf, secBuf);

  if (!validKey) {
    return NextResponse.json({ ok: false, error: 'Invalid API Key' }, { status: 401 });
  }

  await ensureGasSyncTables();

  try {
    const body = await req.json();
    const event = String(body.event || '').trim().toUpperCase();
    const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

    // 0. EVENT: MASTER_KARYAWAN (dari tb_karyawan)
    if (event === 'MASTER_KARYAWAN') {
      const items = Array.isArray(body.items) ? body.items : [];
      const stmts: any[] = [];

      for (const it of items) {
        if (isDummyCabang(it.id_cabang || it.cabang)) continue;
        const idKaryawan = String(it.id_karyawan || '').trim().toUpperCase();
        const nama = String(it.nama_lengkap || it.nama || '').trim().toUpperCase();
        const jabatan = String(it.jabatan || '').trim().toUpperCase();
        const cabang = normalizeGasCabang(it.id_cabang || it.cabang);
        const email = String(it.email || '').trim().toLowerCase();
        const gajiHarian = parseNum(it.gaji_harian);
        const hariLibur = String(it.hari_libur_rutin || '').trim().toUpperCase();
        const status = String(it.status || 'AKTIF').trim().toUpperCase();
        const insentifKhusus = parseNum(it.insentif_khusus);

        if (!idKaryawan || !nama) continue;

        stmts.push({
          sql: `INSERT INTO gas_karyawan_recap
                (id_karyawan, nama_lengkap, jabatan, cabang, email, gaji_harian, hari_libur_rutin, status, insentif_khusus, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id_karyawan) DO UPDATE SET
                  nama_lengkap = excluded.nama_lengkap,
                  jabatan = excluded.jabatan,
                  cabang = excluded.cabang,
                  email = excluded.email,
                  gaji_harian = excluded.gaji_harian,
                  hari_libur_rutin = excluded.hari_libur_rutin,
                  status = excluded.status,
                  insentif_khusus = excluded.insentif_khusus,
                  updated_at = excluded.updated_at`,
          args: [idKaryawan, nama, jabatan, cabang, email, gajiHarian, hariLibur, status, insentifKhusus, nowWib],
        });
      }

      if (stmts.length > 0) await db.batch(stmts, 'write');
      return NextResponse.json({
        ok: true,
        message: `${stmts.length} data master karyawan tersinkron dari GAS.`,
      });
    }

    // 1. EVENT: REKAP_KASBON
    if (event === 'REKAP_KASBON') {
      const items = Array.isArray(body.items) ? body.items : [];
      const stmts: any[] = [];

      for (const it of items) {
        if (isDummyCabang(it.cabang)) continue;
        const syncId = String(it.id_rekap_kasbon || it.syncId || '').trim();
        const idKasbon = String(it.id_kasbon || syncId).trim();
        const idKaryawan = String(it.id_karyawan || '').trim().toUpperCase();
        const nama = String(it.nama_karyawan || it.nama || '').trim().toUpperCase();
        const cabang = normalizeGasCabang(it.cabang);
        const tanggal = normalizeDateISO(it.tanggal);
        const nominal = parseNum(it.nominal_kasbon ?? it.nominal);
        const keterangan = String(it.keterangan || '').trim();

        if (!syncId || !tanggal || !nama || nominal <= 0) continue;

        stmts.push({
          sql: `INSERT INTO gas_kasbon_recap
                (sync_id, id_kasbon, id_karyawan, nama_karyawan, cabang, tanggal, nominal_kasbon, keterangan, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sync_id) DO UPDATE SET
                  id_kasbon = excluded.id_kasbon,
                  id_karyawan = excluded.id_karyawan,
                  nama_karyawan = excluded.nama_karyawan,
                  cabang = excluded.cabang,
                  tanggal = excluded.tanggal,
                  nominal_kasbon = excluded.nominal_kasbon,
                  keterangan = excluded.keterangan,
                  updated_at = excluded.updated_at`,
          args: [syncId, idKasbon, idKaryawan, nama, cabang, tanggal, nominal, keterangan, nowWib],
        });

        const uraianKas = `[GAS] Kasbon (${idKasbon}): ${nama}${keterangan ? ` - ${keterangan}` : ''}`;
        stmts.push({
          sql: `INSERT INTO kas_gudang (cabang, tanggal, jenis, kategori, uraian, nominal, admin, external_ref)
                VALUES (?, ?, 'KELUAR', 'KASBON', ?, ?, 'SYNC-GAS', ?)
                ON CONFLICT(external_ref) DO UPDATE SET
                  cabang = excluded.cabang,
                  tanggal = excluded.tanggal,
                  uraian = excluded.uraian,
                  nominal = excluded.nominal`,
          args: [cabang, tanggal, uraianKas, nominal, `GAS-KASBON-${syncId}`],
        });
      }

      if (stmts.length > 0) await db.batch(stmts, 'write');
      return NextResponse.json({
        ok: true,
        message: `${stmts.length / 2} transaksi kasbon tersinkron ke HR & Kas Gudang.`,
      });
    }

    // 2. EVENT: REKAP_CICILAN
    if (event === 'REKAP_CICILAN') {
      const items = Array.isArray(body.items) ? body.items : [];
      const stmts: any[] = [];

      for (const it of items) {
        if (isDummyCabang(it.cabang)) continue;
        const syncId = String(it.id_rekap_cicilan || it.syncId || '').trim();
        const idKasbon = String(it.id_kasbon || '').trim();
        const idKaryawan = String(it.id_karyawan || '').trim().toUpperCase();
        const nama = String(it.nama_karyawan || it.nama || '').trim().toUpperCase();
        const cabang = normalizeGasCabang(it.cabang);
        const tglBayar = normalizeDateISO(it.tanggal_bayar || it.tanggal);
        const nominalCicilan = parseNum(it.nominal_cicilan);
        const sisaKasbon = parseNum(it.sisa_kasbon_setelahnya);

        if (!syncId || !tglBayar || !nama || nominalCicilan <= 0) continue;

        stmts.push({
          sql: `INSERT INTO gas_cicilan_recap
                (sync_id, id_kasbon, id_karyawan, nama_karyawan, cabang, tanggal_bayar, nominal_cicilan, sisa_kasbon_setelahnya, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sync_id) DO UPDATE SET
                  id_kasbon = excluded.id_kasbon,
                  id_karyawan = excluded.id_karyawan,
                  nama_karyawan = excluded.nama_karyawan,
                  cabang = excluded.cabang,
                  tanggal_bayar = excluded.tanggal_bayar,
                  nominal_cicilan = excluded.nominal_cicilan,
                  sisa_kasbon_setelahnya = excluded.sisa_kasbon_setelahnya,
                  updated_at = excluded.updated_at`,
          args: [syncId, idKasbon, idKaryawan, nama, cabang, tglBayar, nominalCicilan, sisaKasbon, nowWib],
        });
      }

      if (stmts.length > 0) await db.batch(stmts, 'write');
      return NextResponse.json({
        ok: true,
        message: `${stmts.length} transaksi cicilan kasbon berhasil disinkronkan.`,
      });
    }

    // 3. EVENT: PAYROLL_MINGGUAN
    if (event === 'PAYROLL_MINGGUAN') {
      if (isDummyCabang(body.cabang) || isDummyCabang(body.lokasiBayar)) {
        return NextResponse.json({ ok: true, message: 'Cabang dummy 007AAA dilewati.' });
      }

      const syncId = String(body.syncId || '').trim();
      const cabang = normalizeGasCabang(body.cabang || body.lokasiBayar);
      const lokasiBayar = normalizeGasCabang(body.lokasiBayar || cabang);
      const periodeLabel = String(body.periodeLabel || '').trim();
      const tglBayar = normalizeDateISO(body.tglBayar);
      const items = Array.isArray(body.items) ? body.items : [];

      const totalKaryawan = Number(body.totalKaryawan || items.length || 0);
      const totalGajiKotor = parseNum(body.totalGajiKotor);
      const totalPotonganKasbon = parseNum(body.totalPotonganKasbon);
      const totalGajiBersih = parseNum(body.totalGajiBersih);

      if (!syncId || !tglBayar || totalGajiBersih <= 0) {
        return NextResponse.json(
          { ok: false, error: 'syncId, tglBayar, dan totalGajiBersih (> 0) wajib diisi.' },
          { status: 400 }
        );
      }

      const uraianKas = `[GAS] Payroll Mingguan ${periodeLabel || tglBayar} (${totalKaryawan} Karyawan)`;

      await db.batch(
        [
          {
            sql: `INSERT INTO gas_payroll_recap
                  (sync_id, cabang, lokasi_bayar, periode_label, tgl_bayar, total_karyawan,
                   total_gaji_kotor, total_potongan_kasbon, total_gaji_bersih, detail_json, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(sync_id) DO UPDATE SET
                    cabang = excluded.cabang,
                    lokasi_bayar = excluded.lokasi_bayar,
                    periode_label = excluded.periode_label,
                    tgl_bayar = excluded.tgl_bayar,
                    total_karyawan = excluded.total_karyawan,
                    total_gaji_kotor = excluded.total_gaji_kotor,
                    total_potongan_kasbon = excluded.total_potongan_kasbon,
                    total_gaji_bersih = excluded.total_gaji_bersih,
                    detail_json = excluded.detail_json,
                    updated_at = excluded.updated_at`,
            args: [
              syncId,
              cabang,
              lokasiBayar,
              periodeLabel,
              tglBayar,
              totalKaryawan,
              totalGajiKotor,
              totalPotonganKasbon,
              totalGajiBersih,
              JSON.stringify(items),
              nowWib,
            ],
          },
          {
            sql: `INSERT INTO kas_gudang (cabang, tanggal, jenis, kategori, uraian, nominal, admin, external_ref)
                  VALUES (?, ?, 'KELUAR', 'GAJI KARYAWAN', ?, ?, 'SYNC-GAS', ?)
                  ON CONFLICT(external_ref) DO UPDATE SET
                    cabang = excluded.cabang,
                    tanggal = excluded.tanggal,
                    uraian = excluded.uraian,
                    nominal = excluded.nominal`,
            args: [lokasiBayar, tglBayar, uraianKas, totalGajiBersih, `GAS-PAYROLL-${syncId}`],
          },
        ],
        'write'
      );

      return NextResponse.json({
        ok: true,
        message: `Payroll mingguan ${periodeLabel} tersinkron ke HR & Kas Gudang (${lokasiBayar}).`,
      });
    }

    // 4. EVENT: REKAP_ABSENSI
    if (event === 'REKAP_ABSENSI') {
      const periode = String(body.periode || '').trim();
      const validItems = (Array.isArray(body.items) ? body.items : []).filter(
        (it: any) => !isDummyCabang(it.cabang)
      );

      if (!periode || validItems.length === 0) {
        return NextResponse.json({ ok: true, message: 'Tidak ada data absensi aktif pada periode ini.' });
      }

      const stmts = validItems.map((it: any) => {
        const cabItem = normalizeGasCabang(it.cabang);
        const nik = String(it.id_karyawan || it.nik || '').trim().toUpperCase();
        const nama = String(it.nama || '').trim().toUpperCase();
        const jabatan = String(it.jabatan || '').trim().toUpperCase();
        const hariKerja = Number(it.hariKerja || it.hadir || 0);
        const hadir = Number(it.hadir || 0);
        const terlambat = Number(it.terlambat || 0);
        const izinSakit = Number(it.izinSakit || 0);
        const alpha = Number(it.alpha || 0);
        const jamLembur = Number(it.jamLembur || it.overtime || 0);
        const kerjaPagi = Number(it.kerjaPagi || 0);
        const uangMakan = Number(it.uangMakan || 0);
        const skorDisiplin =
          it.skorDisiplin !== undefined
            ? Number(it.skorDisiplin)
            : hariKerja > 0
            ? Math.max(0, Math.min(100, Math.round(((hadir - terlambat * 0.25 - alpha * 1) / hariKerja) * 100)))
            : 100;

        const syncId = `${periode}_${cabItem}_${nik || nama}`;

        return {
          sql: `INSERT INTO gas_absensi_recap
                (sync_id, cabang, periode, nik, nama, jabatan, hari_kerja, hadir,
                 terlambat, izin_sakit, alpha, jam_lembur, kerja_pagi, uang_makan, skor_disiplin, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sync_id) DO UPDATE SET
                  jabatan = excluded.jabatan,
                  hari_kerja = excluded.hari_kerja,
                  hadir = excluded.hadir,
                  terlambat = excluded.terlambat,
                  izin_sakit = excluded.izin_sakit,
                  alpha = excluded.alpha,
                  jam_lembur = excluded.jam_lembur,
                  kerja_pagi = excluded.kerja_pagi,
                  uang_makan = excluded.uang_makan,
                  skor_disiplin = excluded.skor_disiplin,
                  updated_at = excluded.updated_at`,
          args: [
            syncId,
            cabItem,
            periode,
            nik,
            nama,
            jabatan,
            hariKerja,
            hadir,
            terlambat,
            izinSakit,
            alpha,
            jamLembur,
            kerjaPagi,
            uangMakan,
            skorDisiplin,
            nowWib,
          ],
        };
      });

      await db.batch(stmts, 'write');
      return NextResponse.json({
        ok: true,
        message: `Rekap absensi ${validItems.length} karyawan periode ${periode} berhasil disinkronkan.`,
      });
    }

    // 5. EVENT: HISTORI_ABSENSI (Log harian langsung dari tb_absensi)
    if (event === 'HISTORI_ABSENSI') {
      const items = Array.isArray(body.items) ? body.items : [];
      const stmts: any[] = [];

      for (const it of items) {
        if (isDummyCabang(it.cabang)) continue;
        const idAbsen = String(it.id_absen || '').trim();
        const idKaryawan = String(it.id_karyawan || '').trim().toUpperCase();
        const nama = String(it.nama || '').trim().toUpperCase();
        const cabang = normalizeGasCabang(it.cabang);
        const tanggal = normalizeDateISO(it.tanggal);
        const jamMasuk = String(it.jam_masuk || '').trim();
        const jamKeluar = String(it.jam_keluar || '').trim();
        const koordinat = String(it.koordinat || '').trim();
        const statusRadius = String(it.status_radius || '').trim();
        const kerjaPagi = String(it.dapat_kerja_pagi ?? '').trim();
        const uangMakan = String(it.dapat_uang_makan ?? '').trim();
        const overtime = String(it.dapat_overtime ?? '').trim();
        const catatan = String(it.catatan_koreksi || '').trim();
        const linkBukti = String(it.link_bukti_manual || '').trim();

        if (!idAbsen || !tanggal || !nama) continue;

        stmts.push({
          sql: `INSERT INTO gas_absensi_log
                (id_absen, id_karyawan, nama, cabang, tanggal, jam_masuk, jam_keluar,
                 koordinat, status_radius, dapat_kerja_pagi, dapat_uang_makan, dapat_overtime,
                 catatan_koreksi, link_bukti_manual, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id_absen) DO UPDATE SET
                  id_karyawan = excluded.id_karyawan,
                  nama = excluded.nama,
                  cabang = excluded.cabang,
                  tanggal = excluded.tanggal,
                  jam_masuk = excluded.jam_masuk,
                  jam_keluar = excluded.jam_keluar,
                  koordinat = excluded.koordinat,
                  status_radius = excluded.status_radius,
                  dapat_kerja_pagi = excluded.dapat_kerja_pagi,
                  dapat_uang_makan = excluded.dapat_uang_makan,
                  dapat_overtime = excluded.dapat_overtime,
                  catatan_koreksi = excluded.catatan_koreksi,
                  link_bukti_manual = excluded.link_bukti_manual,
                  updated_at = excluded.updated_at`,
          args: [
            idAbsen,
            idKaryawan,
            nama,
            cabang,
            tanggal,
            jamMasuk,
            jamKeluar,
            koordinat,
            statusRadius,
            kerjaPagi,
            uangMakan,
            overtime,
            catatan,
            linkBukti,
            nowWib,
          ],
        });
      }

      if (stmts.length > 0) await db.batch(stmts, 'write');
      return NextResponse.json({
        ok: true,
        message: `${stmts.length} baris histori absensi (tb_absensi) berhasil disinkronkan.`,
      });
    }

    return NextResponse.json({ ok: false, error: `Event tidak dikenal: ${event}` }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memproses webhook GAS';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}