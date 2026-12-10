import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { normalizeDateISO, parseNum } from '@/lib/business-rules';

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
  const periode = String(searchParams.get('periode') || new Date().toISOString().slice(0, 7)).trim();
  const tanggal = String(searchParams.get('tanggal') || new Date().toISOString().slice(0, 10)).trim();

  const cabWhere = cab === 'ALL' ? '' : 'WHERE k.cabang = ?';
  const args = cab === 'ALL' ? [] : [cab];

  // 1. Daftar karyawan + status absensi tanggal dipilih + rekap hadir bulan dipilih
  const karyRes = await db.execute({
    sql: `SELECT k.*,
                 a.status AS status_hari_ini,
                 a.lembur_jam AS lembur_hari_ini,
                 (SELECT COUNT(*) FROM absensi ab WHERE ab.karyawan_id = k.id AND substr(ab.tanggal, 1, 7) = ? AND ab.status = 'HADIR') AS jml_hadir,
                 (SELECT COALESCE(SUM(ab.lembur_jam), 0) FROM absensi ab WHERE ab.karyawan_id = k.id AND substr(ab.tanggal, 1, 7) = ?) AS total_lembur,
                 p.bonus_ritase, p.potongan_kasbon, p.total_terima, p.status_bayar
          FROM karyawan k
          LEFT JOIN absensi a ON k.id = a.karyawan_id AND a.tanggal = ?
          LEFT JOIN payroll p ON k.id = p.karyawan_id AND p.periode = ?
          ${cabWhere}
          ORDER BY k.cabang ASC, k.nama ASC`,
    args: [periode, periode, tanggal, periode, ...args],
  });

  const employees = karyRes.rows.map((r) => {
    const gajiPokok = Number(r.gaji_pokok || 0);
    const tunjHarian = Number(r.tunjangan_harian || 0);
    const jmlHadir = Number(r.jml_hadir || 0);
    const totalTunjangan = tunjHarian * jmlHadir;
    const bonusRitase = Number(r.bonus_ritase || 0);
    const potonganKasbon = Number(r.potongan_kasbon || 0);
    const estimasiGaji = gajiPokok + totalTunjangan + bonusRitase - potonganKasbon;

    return {
      id: Number(r.id),
      cabang: String(r.cabang),
      nik: String(r.nik || ''),
      nama: String(r.nama),
      jabatan: String(r.jabatan || ''),
      gajiPokok,
      tunjanganHarian: tunjHarian,
      statusHariIni: String(r.status_hari_ini || 'BELUM ABSEN'),
      lemburHariIni: Number(r.lembur_hari_ini || 0),
      jmlHadir,
      totalLembur: Number(r.total_lembur || 0),
      totalTunjangan,
      bonusRitase,
      potonganKasbon,
      totalTerima: r.total_terima !== null ? Number(r.total_terima) : estimasiGaji,
      statusBayar: String(r.status_bayar || 'BELUM FINAL'),
    };
  });

  return NextResponse.json({ ok: true, periode, tanggal, employees });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;

    if (action === 'ADD_KARYAWAN') {
      const nama = String(body.nama || '').trim().toUpperCase();
      if (!nama) return NextResponse.json({ ok: false, error: 'Nama karyawan wajib diisi.' }, { status: 400 });

      await db.execute({
        sql: `INSERT INTO karyawan (cabang, nik, nama, jabatan, gaji_pokok, tunjangan_harian)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          targetCab,
          String(body.nik || '').trim().toUpperCase(),
          nama,
          String(body.jabatan || 'SOPIR').trim().toUpperCase(),
          parseNum(body.gajiPokok),
          parseNum(body.tunjanganHarian),
        ],
      });
      return NextResponse.json({ ok: true, message: `Karyawan ${nama} berhasil ditambahkan.` });
    }

    if (action === 'ABSEN') {
      const karyawanId = Number(body.karyawanId);
      const tanggal = normalizeDateISO(body.tanggal);
      const status = String(body.status || 'HADIR').trim().toUpperCase();
      const lemburJam = parseNum(body.lemburJam);

      await db.execute({
        sql: `INSERT INTO absensi (cabang, karyawan_id, tanggal, status, lembur_jam)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(karyawan_id, tanggal) DO UPDATE SET
                status = excluded.status,
                lembur_jam = excluded.lembur_jam`,
        args: [targetCab, karyawanId, tanggal, status, lemburJam],
      });
      return NextResponse.json({ ok: true, message: `Absensi (${status}) tersimpan.` });
    }

    if (action === 'SAVE_PAYROLL') {
      const karyawanId = Number(body.karyawanId);
      const periode = String(body.periode || '').trim();
      const hariHadir = Number(body.hariHadir || 0);
      const gajiPokok = parseNum(body.gajiPokok);
      const totalTunjangan = parseNum(body.totalTunjangan);
      const bonusRitase = parseNum(body.bonusRitase);
      const potonganKasbon = parseNum(body.potonganKasbon);
      const totalTerima = gajiPokok + totalTunjangan + bonusRitase - potonganKasbon;

      await db.execute({
        sql: `INSERT INTO payroll (cabang, periode, karyawan_id, hari_hadir, gaji_pokok, total_tunjangan, bonus_ritase, potongan_kasbon, total_terima, status_bayar)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'FINAL')
              ON CONFLICT(karyawan_id, periode) DO UPDATE SET
                hari_hadir = excluded.hari_hadir,
                gaji_pokok = excluded.gaji_pokok,
                total_tunjangan = excluded.total_tunjangan,
                bonus_ritase = excluded.bonus_ritase,
                potongan_kasbon = excluded.potongan_kasbon,
                total_terima = excluded.total_terima,
                status_bayar = 'FINAL'`,
        args: [targetCab, periode, karyawanId, hariHadir, gajiPokok, totalTunjangan, bonusRitase, potonganKasbon, totalTerima],
      });
      return NextResponse.json({ ok: true, message: 'Slip payroll karyawan berhasil difinalkan.' });
    }

    return NextResponse.json({ ok: false, error: 'Aksi tidak dikenal.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memproses data HR';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}