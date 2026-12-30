import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { formatDateID, normalizeDateISO, parseNum } from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

async function ensureKasTables() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS kas_saldo_aktual (
      cabang TEXT NOT NULL,
      tanggal TEXT NOT NULL,
      nominal REAL NOT NULL DEFAULT 0,
      updated_by TEXT DEFAULT '',
      updated_at TEXT DEFAULT '',
      PRIMARY KEY (cabang, tanggal)
    )
  `);
}

function getYesterdayWibISO(): string {
  const yesterdayMs = Date.now() + 7 * 3600 * 1000 - 24 * 3600 * 1000;
  return new Date(yesterdayMs).toISOString().slice(0, 10);
}

async function checkCashFisikLock(cabang: string) {
  const targetCab = String(cabang || '').trim().toUpperCase();
  const yesterdayISO = getYesterdayWibISO();

  if (!targetCab || targetCab === 'ALL') {
    return { isLocked: false, missingDate: null, message: '' };
  }

  const cekRes = await db.execute({
    sql: `SELECT nominal FROM kas_saldo_aktual WHERE UPPER(cabang) = ? AND tanggal = ? LIMIT 1`,
    args: [targetCab, yesterdayISO],
  });

  const isFilled = cekRes.rows.length > 0;
  return {
    isLocked: !isFilled,
    missingDate: isFilled ? null : yesterdayISO,
    message: isFilled
      ? ''
      : `Input Kas Keluar dikunci: Saldo Cash Fisik cabang ${targetCab} tanggal ${formatDateID(yesterdayISO)} (${yesterdayISO}) belum diisi. Isi Cash Fisik terlebih dahulu agar akses otomatis terbuka.`,
  };
}

async function getBarangKirimCols() {
  try {
    const info = await db.execute(`PRAGMA table_info(barang_kirim)`);
    const cols = new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));
    if (cols.size === 0) return null;
    return {
      tglBrg: cols.has('tgl_barang') ? 'tgl_barang' : 'tgl_brg',
      hasBayar: cols.has('bayar'),
    };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    await ensureKasTables();

    const { searchParams } = new URL(req.url);
    const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
    const rawBulan = String(searchParams.get('bulan') || '').trim();
    const todayWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const bulan = /^\d{4}-\d{2}$/.test(rawBulan) ? rawBulan : todayWib.slice(0, 7);

    const conditions: string[] = ['substr(tanggal, 1, 7) = ?'];
    const args: (string | number)[] = [bulan];
    if (cab !== 'ALL') {
      conditions.unshift('cabang = ?');
      args.unshift(cab);
    }
    const whereSql = `WHERE ${conditions.join(' AND ')}`;

    const [kasRes, distRes, lunasRes, saldoAktualRes, lockStatus] = await Promise.all([
      db.execute({
        sql: `SELECT * FROM kas_gudang ${whereSql}
                AND UPPER(COALESCE(kategori, '')) <> 'PELUNASAN_TAGIHAN'
              ORDER BY tanggal DESC, id DESC LIMIT 1000`,
        args,
      }),
      db.execute({
        sql: `SELECT cabang, tanggal, tujuan_nom, bayar, bbm, lb, lain_lain FROM distribusi ${whereSql}`,
        args,
      }),
      db.execute({
        sql: `SELECT cabang, tgl_lunas, nominal_bayar, metode_bayar FROM pelunasan_tagihan WHERE ${
          cab !== 'ALL' ? 'cabang = ? AND ' : ''
        }substr(tgl_lunas, 1, 7) = ?`,
        args,
      }),
      db.execute({
        sql: `SELECT tanggal, SUM(nominal) AS nominal FROM kas_saldo_aktual ${whereSql} GROUP BY tanggal`,
        args,
      }),
      checkCashFisikLock(cab),
    ]);

    const bkCols = await getBarangKirimCols();
    let bkRows: any[] = [];
    if (bkCols) {
      const krmConds = [`substr(${bkCols.tglBrg}, 1, 7) = ?`];
      if (cab !== 'ALL') krmConds.unshift('cabang = ?');
      const krmRes = await db.execute({
        sql: `SELECT cabang, ${bkCols.tglBrg} AS tanggal, tunai, ${
          bkCols.hasBayar ? 'bayar' : "'LUNAS' AS bayar"
        } FROM barang_kirim WHERE ${krmConds.join(' AND ')}`,
        args,
      });
      bkRows = krmRes.rows;
    }

    const saldoAktualMap: Record<string, number> = {};
    for (const r of saldoAktualRes.rows) {
      const tgl = String(r.tanggal || '').slice(0, 10);
      if (tgl) saldoAktualMap[tgl] = Number(r.nominal || 0);
    }

    let saldoAwalCash = 0;
    let saldoAwalRekening = 0;
    try {
      const saRes = await db.execute({
        sql:
          cab === 'ALL'
            ? `SELECT SUM(nominal_cash) AS cash, SUM(nominal_rekening) AS rek
               FROM saldo_awal_migrasi
               WHERE UPPER(kategori) = 'KAS_GUDANG'`
            : `SELECT SUM(nominal_cash) AS cash, SUM(nominal_rekening) AS rek
               FROM saldo_awal_migrasi
               WHERE UPPER(kategori) = 'KAS_GUDANG' AND UPPER(cabang) = ?`,
        args: cab === 'ALL' ? [] : [cab.toUpperCase()],
      });
      saldoAwalCash = Number(saRes.rows[0]?.cash || 0);
      saldoAwalRekening = Number(saRes.rows[0]?.rek || 0);
    } catch {
      // Abaikan jika tabel saldo_awal_migrasi belum dibuat
    }

    const [yrStr, moStr] = bulan.split('-');
    const year = Number(yrStr);
    const month = Number(moStr);
    const daysInMonth = new Date(year, month, 0).getDate();

    const recapMap: Record<
      string,
      {
        tanggalISO: string;
        tanggal: string;
        setoranMsk: number;
        bbm: number;
        lb: number;
        totalSetoran: number;
        lokalanTunai: number;
        tagihanMasuk: number;
        tagihanMasukTransfer: number;
        tagihanDistKirim: number;
        setorCash: number;
        setorTransfer: number;
      }
    > = {};

    for (let d = 1; d <= daysInMonth; d++) {
      const dd = String(d).padStart(2, '0');
      const iso = `${bulan}-${dd}`;
      recapMap[iso] = {
        tanggalISO: iso,
        tanggal: `${dd}/${moStr}/${yrStr.slice(2)}`,
        setoranMsk: 0,
        bbm: 0,
        lb: 0,
        totalSetoran: 0,
        lokalanTunai: 0,
        tagihanMasuk: 0,
        tagihanMasukTransfer: 0,
        tagihanDistKirim: 0,
        setorCash: 0,
        setorTransfer: 0,
      };
    }

    let setoranDistribusi = 0;
    let transferMasukAdminCabang = 0;
    let transferMasukOwnerPwt = 0;

    for (const r of distRes.rows) {
      const rowCab = String(r.cabang || '').trim().toUpperCase();
      const isPwt = rowCab === 'PURWOKERTO';
      const tgl = String(r.tanggal || '').slice(0, 10);
      const bayar = String(r.bayar || '').toUpperCase();
      const nom = Number(r.tujuan_nom || 0);
      const bbm = Number(r.bbm || 0);
      const lb = Number(r.lb || 0);
      const lain = Number(r.lain_lain || 0);

      const msk = bayar === 'LUNAS' ? nom : 0;
      const net = msk - bbm + lb + lain;
      setoranDistribusi += net;

      if (bayar === 'TRANSFER') {
        if (isPwt) transferMasukOwnerPwt += nom;
        else transferMasukAdminCabang += nom;
      }

      if (recapMap[tgl]) {
        recapMap[tgl].setoranMsk += msk;
        recapMap[tgl].bbm += bbm;
        recapMap[tgl].lb += lb;
        recapMap[tgl].totalSetoran += net;
        if (bayar === 'TAGIHAN') recapMap[tgl].tagihanDistKirim += nom;
        if (bayar === 'TRANSFER' && isPwt) recapMap[tgl].setorTransfer += nom;
      }
    }

    let tunaiBarangKirim = 0;
    for (const r of bkRows) {
      const rowCab = String(r.cabang || '').trim().toUpperCase();
      const isPwt = rowCab === 'PURWOKERTO';
      const tgl = String(r.tanggal || '').slice(0, 10);
      const bayar = String(r.bayar || 'LUNAS').toUpperCase();
      const tunai = Number(r.tunai || 0);
      if (tunai <= 0) continue;

      if (bayar === 'LUNAS') tunaiBarangKirim += tunai;
      if (bayar === 'TRANSFER') {
        if (isPwt) transferMasukOwnerPwt += tunai;
        else transferMasukAdminCabang += tunai;
      }

      if (recapMap[tgl]) {
        if (bayar === 'LUNAS') recapMap[tgl].lokalanTunai += tunai;
        else if (bayar === 'TAGIHAN') recapMap[tgl].tagihanDistKirim += tunai;
        else if (bayar === 'TRANSFER' && isPwt) recapMap[tgl].setorTransfer += tunai;
      }
    }

    let tagihanMasukCash = 0;
    let tagihanMasukTransfer = 0;
    for (const r of lunasRes.rows) {
      const rowCab = String(r.cabang || '').trim().toUpperCase();
      const isPwt = rowCab === 'PURWOKERTO';
      const tgl = String(r.tgl_lunas || '').slice(0, 10);
      const nom = Number(r.nominal_bayar || 0);
      const metode = String(r.metode_bayar || 'TUNAI').toUpperCase();

      if (metode === 'TRANSFER') {
        tagihanMasukTransfer += nom;
        if (isPwt) {
          transferMasukOwnerPwt += nom;
          if (recapMap[tgl]) recapMap[tgl].setorTransfer += nom;
        } else {
          transferMasukAdminCabang += nom;
          if (recapMap[tgl]) recapMap[tgl].tagihanMasukTransfer += nom;
        }
      } else {
        tagihanMasukCash += nom;
        if (recapMap[tgl]) recapMap[tgl].tagihanMasuk += nom;
      }
    }

    let totalSetorCash = 0;
    let totalSetorTransferAdmin = 0;
    let totalBiayaOperasionalGajiKasbon = 0;

    const rows = kasRes.rows.map((r) => {
      const tgl = String(r.tanggal || '').slice(0, 10);
      const jenis = String(r.jenis || 'KELUAR').toUpperCase();
      const kategori = String(r.kategori || '').toUpperCase();
      const uraian = String(r.uraian || '');
      const nom = Number(r.nominal || 0);

      if (kategori === 'SETOR_CASH') {
        totalSetorCash += nom;
        if (recapMap[tgl]) recapMap[tgl].setorCash += nom;
      } else if (kategori === 'SETOR_TRANSFER') {
        totalSetorTransferAdmin += nom;
        if (recapMap[tgl]) recapMap[tgl].setorTransfer += nom;
      } else {
        totalBiayaOperasionalGajiKasbon += nom;
      }

      return {
        id: Number(r.id),
        cabang: String(r.cabang),
        tanggal: formatDateID(tgl),
        tanggalISO: tgl,
        jenis,
        kategori,
        uraian,
        nominal: nom,
        admin: String(r.admin || ''),
      };
    });

    const dailyRecap = Object.values(recapMap);
    const recapTotals = dailyRecap.reduce(
      (acc, d) => ({
        setoranMsk: acc.setoranMsk + d.setoranMsk,
        bbm: acc.bbm + d.bbm,
        lb: acc.lb + d.lb,
        totalSetoran: acc.totalSetoran + d.totalSetoran,
        lokalanTunai: acc.lokalanTunai + d.lokalanTunai,
        tagihanMasuk: acc.tagihanMasuk + d.tagihanMasuk,
        tagihanMasukTransfer: acc.tagihanMasukTransfer + d.tagihanMasukTransfer,
        tagihanDistKirim: acc.tagihanDistKirim + d.tagihanDistKirim,
        setorCash: acc.setorCash + d.setorCash,
        setorTransfer: acc.setorTransfer + d.setorTransfer,
      }),
      {
        setoranMsk: 0,
        bbm: 0,
        lb: 0,
        totalSetoran: 0,
        lokalanTunai: 0,
        tagihanMasuk: 0,
        tagihanMasukTransfer: 0,
        tagihanDistKirim: 0,
        setorCash: 0,
        setorTransfer: 0,
      }
    );

    const totalKasKeluarCash = totalSetorCash + totalBiayaOperasionalGajiKasbon;
    const saldoFisikCash =
      saldoAwalCash + setoranDistribusi + tunaiBarangKirim + tagihanMasukCash - totalKasKeluarCash;
    const saldoRekeningAdminCabang = Math.max(
      0,
      saldoAwalRekening + transferMasukAdminCabang - totalSetorTransferAdmin
    );

    return NextResponse.json({
      ok: true,
      bulan,
      lockStatus,
      summary: {
        saldoAwalCash,
        saldoAwalRekening,
        setoranDistribusi,
        tunaiBarangKirim,
        tagihanMasukCash,
        tagihanMasukTransfer,
        totalSetorCash,
        totalBiayaOperasionalGajiKasbon,
        totalKasKeluarCash,
        saldoFisikCash,
        transferMasukAdminCabang,
        transferMasukOwnerPwt,
        totalSetorTransferAdmin,
        saldoRekeningAdminCabang,
        totalSetorTransferAll: recapTotals.setorTransfer,
      },
      saldoAktualMap,
      dailyRecap,
      recapTotals,
      rows,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memuat data kas gudang';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  await ensureKasTables();

  try {
    const body = await req.json();
    const action = String(body.action || '').toUpperCase();
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;

    // Aksi 1: Simpan / Hapus Saldo Aktual Cash fisik (Otomatis membuka kunci jika kemarin diisi)
    if (action === 'SIMPAN_SALDO_AKTUAL') {
      const tanggal = normalizeDateISO(body.tanggal);
      if (!tanggal) {
        return NextResponse.json({ ok: false, error: 'Tanggal saldo aktual tidak valid.' }, { status: 400 });
      }

      const rawVal = String(body.nominal ?? '').trim();
      const nowWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

      const oldRes = await db.execute({
        sql: `SELECT nominal FROM kas_saldo_aktual WHERE cabang = ? AND tanggal = ? LIMIT 1`,
        args: [targetCab, tanggal],
      });
      const oldNom = oldRes.rows[0] ? Number(oldRes.rows[0].nominal || 0) : null;

      if (rawVal === '') {
        await db.execute({
          sql: `DELETE FROM kas_saldo_aktual WHERE cabang = ? AND tanggal = ?`,
          args: [targetCab, tanggal],
        });

        await logAudit({
          user: session,
          modul: 'KAS_GUDANG',
          aksi: 'HAPUS',
          targetId: `${targetCab}:${tanggal}`,
          ringkasan: `Kosongkan saldo aktual cash ${targetCab} tgl ${tanggal}`,
          dataLama: oldNom !== null ? { tanggal, cabang: targetCab, nominal: oldNom } : null,
          ipAddress: getClientIp(req),
        });

        return NextResponse.json({ ok: true, message: 'Saldo aktual cash dikosongkan.' });
      }

      const nominal = parseNum(rawVal);
      if (!/^[0-9.,\s]+$/.test(rawVal) || !Number.isFinite(nominal) || nominal < 0) {
        return NextResponse.json(
          { ok: false, error: 'Nominal saldo aktual cash tidak valid (harus angka >= 0).' },
          { status: 400 }
        );
      }
      await db.execute({
        sql: `INSERT INTO kas_saldo_aktual (cabang, tanggal, nominal, updated_by, updated_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(cabang, tanggal) DO UPDATE SET
                nominal = excluded.nominal,
                updated_by = excluded.updated_by,
                updated_at = excluded.updated_at`,
        args: [targetCab, tanggal, nominal, session.nama, nowWib],
      });

      await logAudit({
        user: session,
        modul: 'KAS_GUDANG',
        aksi: oldNom === null ? 'TAMBAH' : 'EDIT',
        targetId: `${targetCab}:${tanggal}`,
        ringkasan: `Saldo aktual cash ${targetCab} tgl ${tanggal}: Rp ${nominal.toLocaleString('id-ID')}`,
        dataLama: oldNom !== null ? { tanggal, cabang: targetCab, nominal: oldNom } : null,
        dataBaru: { tanggal, cabang: targetCab, nominal },
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({
        ok: true,
        message: `Saldo aktual cash (${targetCab} • ${tanggal}) tersimpan ke database.`,
      });
    }

    // Aksi 2: Catat Kas Keluar / Setoran
    const tanggal = normalizeDateISO(body.tanggal);
    const kategori = String(body.kategori || 'OPERASIONAL').trim().toUpperCase();
    const jenis = kategori === 'SETOR_CASH' || kategori === 'SETOR_TRANSFER' ? 'SETOR' : 'KELUAR';
    const uraian = String(body.uraian || '').trim();
    const nominal = parseNum(body.nominal);

    // CEK PENGUNCIAN: Hanya berlaku untuk KAS KELUAR (bukan SETOR)
    if (jenis === 'KELUAR') {
      const lockStatus = await checkCashFisikLock(targetCab);
      if (lockStatus.isLocked) {
        return NextResponse.json(
          {
            ok: false,
            locked: true,
            missingDate: lockStatus.missingDate,
            error: lockStatus.message,
          },
          { status: 423 }
        );
      }
    }

    if (!tanggal || !uraian || nominal <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Tanggal, uraian, dan nominal (> 0) wajib diisi.' },
        { status: 400 }
      );
    }

    const insertRes = await db.execute({
      sql: `INSERT INTO kas_gudang (cabang, tanggal, jenis, kategori, uraian, nominal, admin)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [targetCab, tanggal, jenis, kategori, uraian, nominal, session.nama],
    });

    await logAudit({
      user: session,
      modul: 'KAS_GUDANG',
      aksi: 'TAMBAH',
      targetId: insertRes.lastInsertRowid ? String(insertRes.lastInsertRowid) : null,
      ringkasan: `${kategori} (${targetCab}) — ${uraian} Rp ${nominal.toLocaleString('id-ID')}`,
      dataBaru: { cabang: targetCab, tanggal, jenis, kategori, uraian, nominal },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, message: 'Mutasi kas / setoran berhasil dicatat.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan kas';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get('id') || 0);
    if (!id) return NextResponse.json({ ok: false, error: 'ID transaksi tidak valid.' }, { status: 400 });

    const existingRes = await db.execute({
      sql: `SELECT id, cabang, tanggal, jenis, kategori, uraian, nominal, admin, external_ref
            FROM kas_gudang WHERE id = ? LIMIT 1`,
      args: [id],
    });
    const oldRow = existingRes.rows[0] || null;
    if (!oldRow) {
      return NextResponse.json({ ok: false, error: 'Mutasi kas tidak ditemukan.' }, { status: 404 });
    }
    if (session.role !== 'PUSAT' && String(oldRow.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
      return NextResponse.json(
        { ok: false, error: 'Anda tidak dapat menghapus mutasi kas milik cabang lain.' },
        { status: 403 }
      );
    }
    const extRef = String(oldRow.external_ref || '');
    if (extRef.startsWith('ARM-MNT-')) {
      return NextResponse.json(
        { ok: false, error: 'Mutasi ini berasal dari Perawatan Armada. Hapus melalui tab Armada agar data tetap sinkron.' },
        { status: 400 }
      );
    }
    if (extRef.startsWith('GAS-')) {
      return NextResponse.json(
        { ok: false, error: 'Mutasi otomatis dari sinkronisasi GAS tidak dapat dihapus langsung dari Kas Gudang.' },
        { status: 400 }
      );
    }

    await db.execute({ sql: 'DELETE FROM kas_gudang WHERE id = ?', args: [id] });

    if (oldRow) {
      await logAudit({
        user: session,
        modul: 'KAS_GUDANG',
        aksi: 'HAPUS',
        targetId: String(id),
        ringkasan: `Hapus ${String(oldRow.kategori)} (${String(oldRow.cabang)}) — ${String(oldRow.uraian)} Rp ${Number(oldRow.nominal || 0).toLocaleString('id-ID')}`,
        dataLama: {
          cabang: oldRow.cabang,
          tanggal: oldRow.tanggal,
          jenis: oldRow.jenis,
          kategori: oldRow.kategori,
          uraian: oldRow.uraian,
          nominal: Number(oldRow.nominal || 0),
        },
        ipAddress: getClientIp(req),
      });
    }

    return NextResponse.json({ ok: true, message: 'Mutasi kas dihapus.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menghapus kas';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}