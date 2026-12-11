import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { normalizeDateISO, parseNum } from '@/lib/business-rules';

async function ensureGasSyncTables() {
  await db.batch(
    [
      // 1. Rekap Payroll Mingguan dari GAS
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
      // 2. Rekap Performa Absensi per Cabang & Karyawan dari GAS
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
        skor_disiplin REAL DEFAULT 100,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS idx_gas_abs_cab_per ON gas_absensi_recap(cabang, periode)`,
      `CREATE INDEX IF NOT EXISTS idx_gas_pay_cab_tgl ON gas_payroll_recap(lokasi_bayar, tgl_bayar)`,
    ],
    'write'
  );

  // Tambahkan kolom external_ref di kas_gudang untuk mencegah mutasi dobel dari GAS
  const info = await db.execute(`PRAGMA table_info(kas_gudang)`);
  const cols = new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));
  if (!cols.has('external_ref')) {
    try {
      await db.execute(`ALTER TABLE kas_gudang ADD COLUMN external_ref TEXT DEFAULT NULL`);
    } catch {
      // Abaikan jika kolom sudah ada
    }
  }

  // Pastikan tidak ada string kosong '' yang bentrok saat dibuat UNIQUE INDEX
  await db.execute(`UPDATE kas_gudang SET external_ref = NULL WHERE external_ref = ''`);

  // Hapus index lama jika sempat terbuat sebagai partial index, lalu buat UNIQUE INDEX penuh
  try {
    await db.execute(`DROP INDEX IF EXISTS idx_kas_external_ref`);
    await db.execute(`CREATE UNIQUE INDEX IF NOT EXISTS idx_kas_external_ref ON kas_gudang(external_ref)`);
  } catch {
    // Abaikan jika sudah sesuai
  }
}

// GET: Dipanggil oleh Tab HR di Next.js untuk menampilkan rekap performa & riwayat payroll GAS
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensureGasSyncTables();

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
  const periode = String(
    searchParams.get('periode') || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7)
  ).trim();

  const absRes =
    cab === 'ALL'
      ? await db.execute({
          sql: `SELECT * FROM gas_absensi_recap WHERE periode = ? ORDER BY cabang ASC, skor_disiplin DESC, nama ASC`,
          args: [periode],
        })
      : await db.execute({
          sql: `SELECT * FROM gas_absensi_recap WHERE cabang = ? AND periode = ? ORDER BY skor_disiplin DESC, nama ASC`,
          args: [cab, periode],
        });

  const payRes =
    cab === 'ALL'
      ? await db.execute({
          sql: `SELECT * FROM gas_payroll_recap WHERE substr(tgl_bayar, 1, 7) = ? ORDER BY tgl_bayar DESC, id DESC`,
          args: [periode],
        })
      : await db.execute({
          sql: `SELECT * FROM gas_payroll_recap WHERE (cabang = ? OR lokasi_bayar = ?) AND substr(tgl_bayar, 1, 7) = ? ORDER BY tgl_bayar DESC, id DESC`,
          args: [cab, cab, periode],
        });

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
  });
}

// POST: Webhook penerima data dari Google Apps Script (GAS)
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

    // 1. EVENT: KASBON BARU -> Otomatis masuk Kas Gudang (KELUAR / KASBON)
    if (event === 'KASBON_BARU') {
      const syncId = String(body.syncId || '').trim();
      const cabang = String(body.lokasiBayar || body.cabang || 'PURWOKERTO').trim().toUpperCase();
      const tanggal = normalizeDateISO(body.tanggal);
      const nama = String(body.nama || '').trim().toUpperCase();
      const keterangan = String(body.keterangan || '').trim();
      const nominal = parseNum(body.nominal);

      if (!syncId || !tanggal || !nama || nominal <= 0) {
        return NextResponse.json(
          { ok: false, error: 'syncId, tanggal, nama, dan nominal (> 0) wajib diisi.' },
          { status: 400 }
        );
      }

      const uraian = `[GAS] Kasbon Karyawan: ${nama}${keterangan ? ` (${keterangan})` : ''}`;

      await db.execute({
        sql: `INSERT INTO kas_gudang (cabang, tanggal, jenis, kategori, uraian, nominal, admin, external_ref)
              VALUES (?, ?, 'KELUAR', 'KASBON', ?, ?, 'SYNC-GAS', ?)
              ON CONFLICT(external_ref) DO UPDATE SET
                cabang = excluded.cabang,
                tanggal = excluded.tanggal,
                uraian = excluded.uraian,
                nominal = excluded.nominal`,
        args: [cabang, tanggal, uraian, nominal, `GAS-KASBON-${syncId}`],
      });

      return NextResponse.json({
        ok: true,
        message: `Kasbon ${nama} (${nominal}) tersinkron ke Kas Gudang ${cabang}.`,
      });
    }

    // 2. EVENT: PAYROLL MINGGUAN -> Simpan Rekap Gaji + Potong Kas Gudang (GAJI KARYAWAN)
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
        message: `Payroll ${periodeLabel} tersinkron ke HR & Kas Gudang (${lokasiBayar}).`,
      });
    }

    // 3. EVENT: REKAP ABSENSI -> Perbarui Performa Kehadiran Tiap Cabang & Karyawan
    if (event === 'REKAP_ABSENSI') {
      const periode = String(body.periode || '').trim(); // Format: YYYY-MM
      const items = Array.isArray(body.items) ? body.items : [];

      if (!periode || items.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'periode (YYYY-MM) dan daftar items absensi wajib diisi.' },
          { status: 400 }
        );
      }

      const stmts = items.map((it: any) => {
        const cabItem = String(it.cabang || body.cabang || 'PURWOKERTO').trim().toUpperCase();
        const nik = String(it.nik || '').trim().toUpperCase();
        const nama = String(it.nama || '').trim().toUpperCase();
        const jabatan = String(it.jabatan || '').trim().toUpperCase();
        const hariKerja = Number(it.hariKerja || 0);
        const hadir = Number(it.hadir || 0);
        const terlambat = Number(it.terlambat || 0);
        const izinSakit = Number(it.izinSakit || 0);
        const alpha = Number(it.alpha || 0);
        const jamLembur = Number(it.jamLembur || 0);
        const skorDisiplin =
          it.skorDisiplin !== undefined
            ? Number(it.skorDisiplin)
            : hariKerja > 0
            ? Math.max(0, Math.round(((hadir - terlambat * 0.25 - alpha * 1) / hariKerja) * 100))
            : 100;

        const syncId = `${periode}_${cabItem}_${nik || nama}`;

        return {
          sql: `INSERT INTO gas_absensi_recap
                (sync_id, cabang, periode, nik, nama, jabatan, hari_kerja, hadir,
                 terlambat, izin_sakit, alpha, jam_lembur, skor_disiplin, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sync_id) DO UPDATE SET
                  jabatan = excluded.jabatan,
                  hari_kerja = excluded.hari_kerja,
                  hadir = excluded.hadir,
                  terlambat = excluded.terlambat,
                  izin_sakit = excluded.izin_sakit,
                  alpha = excluded.alpha,
                  jam_lembur = excluded.jam_lembur,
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