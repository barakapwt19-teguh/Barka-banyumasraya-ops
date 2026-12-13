import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { normalizeDateISO, parseNum } from '@/lib/business-rules';

async function ensureGasSyncTables() {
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
      `CREATE INDEX IF NOT EXISTS idx_gas_abs_cab_per ON gas_absensi_recap(cabang, periode)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_pay_cab_tgl ON gas_payroll_recap(lokasi_bayar, tgl_bayar)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_kasbon_cab_tgl ON gas_kasbon_recap(cabang, tanggal)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_cicilan_cab_tgl ON gas_cicilan_recap(cabang, tanggal_bayar)`,
    ],
    'write'
  );

  // Migrasi kolom tambahan jika tabel gas_absensi_recap sudah terlanjur dibuat sebelumnya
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

  // Pastikan external_ref di kas_gudang memiliki UNIQUE INDEX penuh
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
}

// GET: Ambil seluruh rekap GAS untuk Tab HR
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensureGasSyncTables();

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
  const periode = String(
    searchParams.get('periode') || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7)
  ).trim();

  const [absRes, payRes, kasbonRes, cicilanRes] = await Promise.all([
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
  });
}

// POST: Webhook penerima data dari Google Apps Script
export async function POST(req: Request) {
  const secret = process.env.GAS_SYNC_SECRET;
  const incomingKey = req.headers.get('x-api-key') || '';

  if (!secret || incomingKey !== secret) {
    return NextResponse.json({ ok: false, error: 'Invalid API Key' }, { status: 401 });
  }

  await ensureGasSyncTables();

  try {
    const body = await req.json();
    const event = String(body.event || '').trim().toUpperCase();
    const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

    // 1. EVENT: REKAP_KASBON (Bulk dari tb_rekap_kasbon -> Simpan ke HR + Otomatis Catat Kas Keluar)
    if (event === 'REKAP_KASBON') {
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return NextResponse.json({ ok: true, message: 'Tidak ada data kasbon baru untuk disinkronkan.' });
      }

      const stmts: any[] = [];
      for (const it of items) {
        const syncId = String(it.id_rekap_kasbon || it.syncId || '').trim();
        const idKasbon = String(it.id_kasbon || syncId).trim();
        const idKaryawan = String(it.id_karyawan || '').trim();
        const nama = String(it.nama_karyawan || it.nama || '').trim().toUpperCase();
        const cabang = String(it.cabang || 'PURWOKERTO').trim().toUpperCase();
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

    // 2. EVENT: REKAP_CICILAN (Bulk dari tb_rekap_cicilan -> Simpan ke HR, tidak double potong kas)
    if (event === 'REKAP_CICILAN') {
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return NextResponse.json({ ok: true, message: 'Tidak ada data cicilan untuk disinkronkan.' });
      }

      const stmts: any[] = [];
      for (const it of items) {
        const syncId = String(it.id_rekap_cicilan || it.syncId || '').trim();
        const idKasbon = String(it.id_kasbon || '').trim();
        const idKaryawan = String(it.id_karyawan || '').trim();
        const nama = String(it.nama_karyawan || it.nama || '').trim().toUpperCase();
        const cabang = String(it.cabang || 'PURWOKERTO').trim().toUpperCase();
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

    // 3. EVENT: PAYROLL_MINGGUAN (Terima grup payroll mingguan -> Simpan HR + Catat Pengeluaran Gaji Bersih di Kas Gudang)
    if (event === 'PAYROLL_MINGGUAN') {
      const syncId = String(body.syncId || '').trim();
      const cabang = String(body.cabang || body.lokasiBayar || 'PURWOKERTO').trim().toUpperCase();
      const lokasiBayar = String(body.lokasiBayar || cabang).trim().toUpperCase();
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

      const uraianKas = `[GAS] Payroll ${periodeLabel || tglBayar} (${totalKaryawan} Karyawan)`;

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
        message: `Payroll ${periodeLabel} tersinkron ke HR & Kas Gudang (${lokasiBayar}).`,
      });
    }

    // 4. EVENT: REKAP_ABSENSI (Hasil agregasi bulanan dari tb_absensi per karyawan & cabang)
    if (event === 'REKAP_ABSENSI') {
      const periode = String(body.periode || '').trim();
      const items = Array.isArray(body.items) ? body.items : [];

      if (!periode || items.length === 0) {
        return NextResponse.json({ ok: true, message: 'Tidak ada data absensi pada periode ini.' });
      }

      const stmts = items.map((it: any) => {
        const cabItem = String(it.cabang || 'PURWOKERTO').trim().toUpperCase();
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
        message: `Rekap absensi ${items.length} karyawan periode ${periode} berhasil disinkronkan.`,
      });
    }

    return NextResponse.json({ ok: false, error: `Event tidak dikenal: ${event}` }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memproses webhook GAS';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}