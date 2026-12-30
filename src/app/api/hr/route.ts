import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { canAccessRestricted, getSession, resolveAllowedCabang } from '@/lib/auth';
import { getClientIp, logAudit } from '@/lib/audit';
import { currentWibMonthISO, normalizeDateISO, parseNum, todayWibISO } from '@/lib/business-rules';

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
  const periode = String(searchParams.get('periode') || currentWibMonthISO()).trim();
  const tanggal = String(searchParams.get('tanggal') || todayWibISO()).trim();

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

  const canSeePayroll = canAccessRestricted(session.role);
  const employees = karyRes.rows.map((r) => {
    const gajiPokok = canSeePayroll ? Number(r.gaji_pokok || 0) : 0;
    const tunjHarian = canSeePayroll ? Number(r.tunjangan_harian || 0) : 0;
    const jmlHadir = Number(r.jml_hadir || 0);
    const totalTunjangan = canSeePayroll ? tunjHarian * jmlHadir : 0;
    const bonusRitase = canSeePayroll ? Number(r.bonus_ritase || 0) : 0;
    const potonganKasbon = canSeePayroll ? Number(r.potongan_kasbon || 0) : 0;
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
      totalTerima: canSeePayroll
        ? r.total_terima !== null
          ? Number(r.total_terima)
          : estimasiGaji
        : 0,
      statusBayar: canSeePayroll ? String(r.status_bayar || 'BELUM FINAL') : '',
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
      if (!canAccessRestricted(session.role)) {
        return NextResponse.json(
          { ok: false, error: 'Hanya Admin Cabang atau PUSAT yang dapat menambah data karyawan.' },
          { status: 403 }
        );
      }
      const nama = String(body.nama || '').trim().toUpperCase();
      if (!nama) return NextResponse.json({ ok: false, error: 'Nama karyawan wajib diisi.' }, { status: 400 });

      const ins = await db.execute({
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
      await logAudit({
        user: session,
        modul: 'HR',
        aksi: 'TAMBAH',
        targetId: ins.lastInsertRowid ? String(ins.lastInsertRowid) : nama,
        ringkasan: `Tambah karyawan ${nama} (${targetCab})`,
        dataBaru: { cabang: targetCab, nama, jabatan: String(body.jabatan || 'SOPIR').trim().toUpperCase() },
        ipAddress: getClientIp(req),
      });
      return NextResponse.json({ ok: true, message: `Karyawan ${nama} berhasil ditambahkan.` });
    }

    if (action === 'ABSEN') {
      const karyawanId = Number(body.karyawanId);
      const tanggal = normalizeDateISO(body.tanggal);
      const status = String(body.status || 'HADIR').trim().toUpperCase();
      const lemburJam = parseNum(body.lemburJam);
      if (!karyawanId || !tanggal) {
        return NextResponse.json({ ok: false, error: 'Karyawan dan tanggal absensi wajib valid.' }, { status: 400 });
      }

      const karyRes = await db.execute({
        sql: `SELECT id, cabang FROM karyawan WHERE id = ? LIMIT 1`,
        args: [karyawanId],
      });
      const kary = karyRes.rows[0];
      if (!kary) {
        return NextResponse.json({ ok: false, error: 'Karyawan tidak ditemukan.' }, { status: 404 });
      }
      const karyCab = String(kary.cabang || '').toUpperCase();
      if (session.role !== 'PUSAT' && karyCab !== session.cabang.toUpperCase()) {
        return NextResponse.json(
          { ok: false, error: 'Anda tidak dapat menginput absensi karyawan cabang lain.' },
          { status: 403 }
        );
      }

      await db.execute({
        sql: `INSERT INTO absensi (cabang, karyawan_id, tanggal, status, lembur_jam)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(karyawan_id, tanggal) DO UPDATE SET
                status = excluded.status,
                lembur_jam = excluded.lembur_jam`,
        args: [karyCab, karyawanId, tanggal, status, lemburJam],
      });
      return NextResponse.json({ ok: true, message: `Absensi (${status}) tersimpan.` });
    }

    if (action === 'SAVE_PAYROLL') {
      if (!canAccessRestricted(session.role)) {
        return NextResponse.json(
          { ok: false, error: 'Hanya Admin Cabang atau PUSAT yang dapat menyimpan payroll.' },
          { status: 403 }
        );
      }
      const karyawanId = Number(body.karyawanId);
      const periode = String(body.periode || '').trim();
      const hariHadir = Number(body.hariHadir || 0);
      const gajiPokok = parseNum(body.gajiPokok);
      const totalTunjangan = parseNum(body.totalTunjangan);
      const bonusRitase = parseNum(body.bonusRitase);
      const potonganKasbon = parseNum(body.potonganKasbon);
      const totalTerima = gajiPokok + totalTunjangan + bonusRitase - potonganKasbon;

      const karyRes = await db.execute({
        sql: `SELECT id, cabang, nama FROM karyawan WHERE id = ? LIMIT 1`,
        args: [karyawanId],
      });
      const kary = karyRes.rows[0];
      if (!kary) {
        return NextResponse.json({ ok: false, error: 'Karyawan tidak ditemukan.' }, { status: 404 });
      }
      const karyCab = String(kary.cabang || '').toUpperCase();
      if (session.role !== 'PUSAT' && karyCab !== session.cabang.toUpperCase()) {
        return NextResponse.json(
          { ok: false, error: 'Anda tidak dapat memfinalkan payroll karyawan cabang lain.' },
          { status: 403 }
        );
      }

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
        args: [karyCab, periode, karyawanId, hariHadir, gajiPokok, totalTunjangan, bonusRitase, potonganKasbon, totalTerima],
      });

      await logAudit({
        user: session,
        modul: 'HR',
        aksi: 'EDIT',
        targetId: `${karyawanId}:${periode}`,
        ringkasan: `Finalisasi payroll ${String(kary.nama)} (${karyCab}) periode ${periode} Rp ${totalTerima.toLocaleString('id-ID')}`,
        dataBaru: { karyawanId, cabang: karyCab, periode, hariHadir, gajiPokok, totalTunjangan, bonusRitase, potonganKasbon, totalTerima },
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({ ok: true, message: 'Slip payroll karyawan berhasil difinalkan.' });
    }

    return NextResponse.json({ ok: false, error: 'Aksi tidak dikenal.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memproses data HR';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}