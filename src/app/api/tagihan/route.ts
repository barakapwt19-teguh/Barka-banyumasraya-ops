import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { formatDateID, normalizeDateISO, parseNum } from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

async function getBarangKirimCols() {
  try {
    const info = await db.execute(`PRAGMA table_info(barang_kirim)`);
    const cols = new Set(info.rows.map((r) => String(r.name || '').toLowerCase()));
    if (cols.size === 0) return null;
    return {
      tglBrg: cols.has('tgl_barang') ? 'tgl_barang' : 'tgl_brg',
      resi: cols.has('no_resi') ? 'no_resi' : 'resi',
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

    const { searchParams } = new URL(req.url);
    const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
    const bkCols = await getBarangKirimCols();

    // 1. Ambil TAGIHAN dari DISTRIBUSI
    const distSql =
      cab === 'ALL'
        ? `SELECT d.cabang, d.tanggal, d.no_resi, d.pengirim, d.penerima, d.penerima_aktual,
                  d.tujuan_nom, d.sopir,
                  p.tgl_lunas, p.nominal_bayar, p.metode_bayar, p.keterangan AS ket_lunas
           FROM distribusi d
           LEFT JOIN pelunasan_tagihan p ON d.no_resi = p.no_resi
           WHERE UPPER(d.bayar) = 'TAGIHAN'
           ORDER BY CASE WHEN p.no_resi IS NULL THEN 0 ELSE 1 END, d.tanggal ASC, d.id ASC`
        : `SELECT d.cabang, d.tanggal, d.no_resi, d.pengirim, d.penerima, d.penerima_aktual,
                  d.tujuan_nom, d.sopir,
                  p.tgl_lunas, p.nominal_bayar, p.metode_bayar, p.keterangan AS ket_lunas
           FROM distribusi d
           LEFT JOIN pelunasan_tagihan p ON d.no_resi = p.no_resi
           WHERE d.cabang = ? AND UPPER(d.bayar) = 'TAGIHAN'
           ORDER BY CASE WHEN p.no_resi IS NULL THEN 0 ELSE 1 END, d.tanggal ASC, d.id ASC`;

    const distRes = await db.execute({ sql: distSql, args: cab === 'ALL' ? [] : [cab] });

    // 2. Ambil TAGIHAN dari BARANG KIRIM
    let bkRawRows: any[] = [];
    if (bkCols && bkCols.hasBayar) {
      const bkSql =
        cab === 'ALL'
          ? `SELECT b.cabang, b.${bkCols.tglBrg} AS tanggal, b.${bkCols.resi} AS no_resi,
                    b.pengirim, b.penerima, b.tujuan, b.tunai,
                    p.tgl_lunas, p.nominal_bayar, p.metode_bayar, p.keterangan AS ket_lunas
             FROM barang_kirim b
             LEFT JOIN pelunasan_tagihan p ON b.${bkCols.resi} = p.no_resi
             WHERE b.tunai > 0 AND UPPER(b.bayar) = 'TAGIHAN'
             ORDER BY CASE WHEN p.no_resi IS NULL THEN 0 ELSE 1 END, b.${bkCols.tglBrg} ASC, b.id ASC`
          : `SELECT b.cabang, b.${bkCols.tglBrg} AS tanggal, b.${bkCols.resi} AS no_resi,
                    b.pengirim, b.penerima, b.tujuan, b.tunai,
                    p.tgl_lunas, p.nominal_bayar, p.metode_bayar, p.keterangan AS ket_lunas
             FROM barang_kirim b
             LEFT JOIN pelunasan_tagihan p ON b.${bkCols.resi} = p.no_resi
             WHERE b.cabang = ? AND b.tunai > 0 AND UPPER(b.bayar) = 'TAGIHAN'
             ORDER BY CASE WHEN p.no_resi IS NULL THEN 0 ELSE 1 END, b.${bkCols.tglBrg} ASC, b.id ASC`;

      const bkRes = await db.execute({ sql: bkSql, args: cab === 'ALL' ? [] : [cab] });
      bkRawRows = bkRes.rows;
    }

    let tagihanDistribusiBelumLunas = 0;
    let tagihanKirimBelumLunas = 0;
    let totalSudahLunas = 0;

    // Petakan baris Tagihan Distribusi
    const distribusiRows = distRes.rows.map((r) => {
      const nominal = Number(r.tujuan_nom || 0);
      const terbayar = Number(r.nominal_bayar || 0);
      const isLunas = Boolean(r.tgl_lunas);

      if (isLunas) {
        totalSudahLunas += terbayar;
      } else {
        tagihanDistribusiBelumLunas += nominal;
      }

      const penerimaManifes = String(r.penerima || '').trim();
      const penerimaAktual = String(r.penerima_aktual || '').trim();
      // Format sesuai permintaan: Nama di manifes, tambahkan (penerima aktual) jika ada & berbeda
      let displayPenerima = penerimaManifes || penerimaAktual || '-';
      if (
        penerimaManifes &&
        penerimaAktual &&
        penerimaAktual.toUpperCase() !== penerimaManifes.toUpperCase()
      ) {
        displayPenerima = `${penerimaManifes} (${penerimaAktual})`;
      }

      return {
        sumber: 'DISTRIBUSI',
        cabang: String(r.cabang || ''),
        tanggalISO: String(r.tanggal || ''),
        tanggal: formatDateID(String(r.tanggal || '')),
        resi: String(r.no_resi || ''),
        pengirim: String(r.pengirim || ''),
        penerimaManifes,
        penerimaAktual,
        customer: displayPenerima,
        sopir: String(r.sopir || '-'),
        nominalTagihan: nominal,
        status: isLunas ? 'LUNAS' : 'BELUM LUNAS',
        tglLunas: isLunas ? formatDateID(String(r.tgl_lunas)) : '-',
        nominalBayar: terbayar,
        metodeBayar: String(r.metode_bayar || '-'),
        ketLunas: String(r.ket_lunas || ''),
      };
    });

    // Petakan baris Tagihan Barang Kirim
    const kirimRows = bkRawRows.map((r) => {
      const nominal = Number(r.tunai || 0);
      const terbayar = Number(r.nominal_bayar || 0);
      const isLunas = Boolean(r.tgl_lunas);

      if (isLunas) {
        totalSudahLunas += terbayar;
      } else {
        tagihanKirimBelumLunas += nominal;
      }

      const pengirim = String(r.pengirim || '').trim();
      const penerima = String(r.penerima || '').trim();
      const tujuan = String(r.tujuan || '').trim();

      return {
        sumber: 'BARANG KIRIM',
        cabang: String(r.cabang || ''),
        tanggalISO: String(r.tanggal || ''),
        tanggal: formatDateID(String(r.tanggal || '')),
        resi: String(r.no_resi || ''),
        pengirim,
        penerima,
        tujuan,
        customer: pengirim || '-',
        sopir: `${penerima}${tujuan ? ` (${tujuan})` : ''}`,
        nominalTagihan: nominal,
        status: isLunas ? 'LUNAS' : 'BELUM LUNAS',
        tglLunas: isLunas ? formatDateID(String(r.tgl_lunas)) : '-',
        nominalBayar: terbayar,
        metodeBayar: String(r.metode_bayar || '-'),
        ketLunas: String(r.ket_lunas || ''),
      };
    });

    const totalTagihanBelumLunas = tagihanDistribusiBelumLunas + tagihanKirimBelumLunas;

    return NextResponse.json({
      ok: true,
      summary: {
        tagihanDistribusiBelumLunas,
        tagihanKirimBelumLunas,
        totalTagihanBelumLunas,
        totalSudahLunas,
      },
      distribusiRows,
      kirimRows,
      rows: [...distribusiRows, ...kirimRows],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal memuat data tagihan';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
    const resi = String(body.resi || '').trim().toUpperCase();
    const tglLunas = normalizeDateISO(body.tglLunas);
    const nominalBayar = parseNum(body.nominalBayar);
    const metodeBayar = String(body.metodeBayar || 'TRANSFER').trim().toUpperCase();
    const customer = String(body.customer || '').trim().toUpperCase();
    const nominalTagihan = parseNum(body.nominalTagihan);
    const sumber = String(body.sumber || 'DISTRIBUSI').trim().toUpperCase();
    const keterangan = String(body.keterangan || '').trim();

    if (!resi || !tglLunas || nominalBayar <= 0) {
      return NextResponse.json({ ok: false, error: 'Resi, tanggal lunas, dan nominal wajib diisi.' }, { status: 400 });
    }

    const oldRes = await db.execute({
      sql: `SELECT cabang, no_resi, customer, nominal_tagihan, nominal_bayar, tgl_lunas, metode_bayar, keterangan
            FROM pelunasan_tagihan WHERE no_resi = ? LIMIT 1`,
      args: [resi],
    });
    const oldRow = oldRes.rows[0] || null;

    await db.execute({
      sql: `INSERT INTO pelunasan_tagihan (cabang, no_resi, customer, nominal_tagihan, nominal_bayar, tgl_lunas, metode_bayar, keterangan, admin)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(no_resi) DO UPDATE SET
              nominal_bayar = excluded.nominal_bayar,
              tgl_lunas = excluded.tgl_lunas,
              metode_bayar = excluded.metode_bayar,
              keterangan = excluded.keterangan`,
      args: [targetCab, resi, customer, nominalTagihan, nominalBayar, tglLunas, metodeBayar, keterangan, session.nama],
    });

    await logAudit({
      user: session,
      modul: 'TAGIHAN',
      aksi: oldRow ? 'EDIT' : 'TAMBAH',
      targetId: resi,
      ringkasan: `${oldRow ? 'Koreksi' : 'Pelunasan'} [${sumber}] ${resi} (${targetCab}) • ${metodeBayar} Rp ${nominalBayar.toLocaleString('id-ID')}`,
      dataLama: oldRow
        ? {
            tglLunas: oldRow.tgl_lunas,
            nominalBayar: Number(oldRow.nominal_bayar || 0),
            metodeBayar: oldRow.metode_bayar,
            keterangan: oldRow.keterangan,
          }
        : null,
      dataBaru: {
        sumber,
        customer,
        nominalTagihan,
        tglLunas,
        nominalBayar,
        metodeBayar,
        keterangan,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      message: `Tagihan [${sumber}] resi ${resi} dilunasi (${metodeBayar}) & tersinkron ke Rekap Kas.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan pelunasan tagihan';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}