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

async function ensurePaymentDetailSchema() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS pelunasan_tagihan_detail (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      no_resi TEXT NOT NULL,
      cabang TEXT NOT NULL,
      tgl_bayar TEXT NOT NULL,
      nominal_bayar REAL NOT NULL DEFAULT 0,
      metode_bayar TEXT NOT NULL,
      keterangan TEXT,
      admin TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

function buildStatusAndSummary(
  nominalTagihan: number,
  detailRows: Array<{ tgl_bayar: string; nominal_bayar: number; metode_bayar: string; keterangan: string }>,
  legacy: { tgl_lunas: unknown; nominal_bayar: unknown; metode_bayar: unknown; ket_lunas: unknown }
) {
  // Jika sudah punya riwayat di pelunasan_tagihan_detail, pakai itu.
  // Jika belum ada tapi sudah ada di tabel lama pelunasan_tagihan, gunakan sebagai riwayat awal.
  const riwayat =
    detailRows.length > 0
      ? detailRows
      : legacy.tgl_lunas && Number(legacy.nominal_bayar || 0) > 0
      ? [
          {
            tgl_bayar: String(legacy.tgl_lunas),
            nominal_bayar: Number(legacy.nominal_bayar || 0),
            metode_bayar: String(legacy.metode_bayar || 'TUNAI').toUpperCase(),
            keterangan: String(legacy.ket_lunas || ''),
          },
        ]
      : [];

  const totalBayar = riwayat.reduce((sum, item) => sum + Number(item.nominal_bayar || 0), 0);
  const sisaTagihan = Math.max(0, nominalTagihan - totalBayar);

  let status: 'BELUM LUNAS' | 'SEBAGIAN' | 'LUNAS' = 'BELUM LUNAS';
  if (totalBayar > 0 && totalBayar >= nominalTagihan) {
    status = 'LUNAS';
  } else if (totalBayar > 0 && totalBayar < nominalTagihan) {
    status = 'SEBAGIAN';
  }

  const last = riwayat[riwayat.length - 1];
  const uniqueMetode = Array.from(new Set(riwayat.map((r) => r.metode_bayar))).join(' + ');

  return {
    status,
    nominalBayar: totalBayar,
    sisaTagihan,
    tglLunas: last ? formatDateID(last.tgl_bayar) : '-',
    metodeBayar: uniqueMetode || '-',
    ketLunas: last ? last.keterangan : '',
    riwayatBayar: riwayat.map((r) => ({
      tgl: formatDateID(r.tgl_bayar),
      tglISO: r.tgl_bayar,
      nominal: Number(r.nominal_bayar || 0),
      metode: r.metode_bayar,
      keterangan: r.keterangan,
    })),
  };
}

export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    await ensurePaymentDetailSchema();

    const { searchParams } = new URL(req.url);
    const cab = resolveAllowedCabang(session, searchParams.get('cabang'));
    const bkCols = await getBarangKirimCols();

    // Helper normalisasi kode cabang dari data saldo awal migrasi
    const normCabang = (raw: unknown) => {
      const s = String(raw || '').replace(/\./g, '').trim().toUpperCase();
      if (s.includes('PWT') || s.includes('PURWOKERTO')) return 'PURWOKERTO';
      if (s.includes('PBG') || s.includes('PURBALINGGA')) return 'PURBALINGGA';
      if (s.includes('BNR') || s.includes('BANJARNEGARA')) return 'BANJARNEGARA';
      if (s.includes('CLP') || s.includes('CILACAP')) return 'CILACAP';
      if (s.includes('KBM') || s.includes('KEBUMEN')) return 'KEBUMEN';
      if (s.includes('BMS') || s.includes('BANYUMAS')) return 'BANYUMAS SELATAN';
      return s || 'PURWOKERTO';
    };

    // Ambil seluruh riwayat pembayaran detail
    const detailRes = await db.execute(
      `SELECT no_resi, tgl_bayar, nominal_bayar, metode_bayar, keterangan
       FROM pelunasan_tagihan_detail
       ORDER BY tgl_bayar ASC, id ASC`
    );
    const detailMap = new Map<
      string,
      Array<{ tgl_bayar: string; nominal_bayar: number; metode_bayar: string; keterangan: string }>
    >();
    for (const r of detailRes.rows) {
      const key = String(r.no_resi || '').trim().toUpperCase();
      if (!detailMap.has(key)) detailMap.set(key, []);
      detailMap.get(key)!.push({
        tgl_bayar: String(r.tgl_bayar || ''),
        nominal_bayar: Number(r.nominal_bayar || 0),
        metode_bayar: String(r.metode_bayar || 'TUNAI').toUpperCase(),
        keterangan: String(r.keterangan || ''),
      });
    }

    // Ambil juga ringkasan pelunasan lama (untuk pencocokan tagihan migrasi)
    const legacyRes = await db.execute(
      `SELECT no_resi, tgl_lunas, nominal_bayar, metode_bayar, keterangan FROM pelunasan_tagihan`
    );
    const legacyMap = new Map<string, any>();
    for (const r of legacyRes.rows) {
      legacyMap.set(String(r.no_resi || '').trim().toUpperCase(), r);
    }

    // 1. Ambil TAGIHAN dari DISTRIBUSI
    const distSql =
      cab === 'ALL'
        ? `SELECT d.cabang, d.tanggal, d.no_resi, d.pengirim, d.penerima, d.penerima_aktual,
                  d.tujuan_nom, d.sopir,
                  p.tgl_lunas, p.nominal_bayar, p.metode_bayar, p.keterangan AS ket_lunas
           FROM distribusi d
           LEFT JOIN pelunasan_tagihan p ON d.no_resi = p.no_resi
           WHERE UPPER(d.bayar) = 'TAGIHAN'
           ORDER BY d.tanggal ASC, d.id ASC`
        : `SELECT d.cabang, d.tanggal, d.no_resi, d.pengirim, d.penerima, d.penerima_aktual,
                  d.tujuan_nom, d.sopir,
                  p.tgl_lunas, p.nominal_bayar, p.metode_bayar, p.keterangan AS ket_lunas
           FROM distribusi d
           LEFT JOIN pelunasan_tagihan p ON d.no_resi = p.no_resi
           WHERE d.cabang = ? AND UPPER(d.bayar) = 'TAGIHAN'
           ORDER BY d.tanggal ASC, d.id ASC`;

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
             ORDER BY b.${bkCols.tglBrg} ASC, b.id ASC`
          : `SELECT b.cabang, b.${bkCols.tglBrg} AS tanggal, b.${bkCols.resi} AS no_resi,
                    b.pengirim, b.penerima, b.tujuan, b.tunai,
                    p.tgl_lunas, p.nominal_bayar, p.metode_bayar, p.keterangan AS ket_lunas
             FROM barang_kirim b
             LEFT JOIN pelunasan_tagihan p ON b.${bkCols.resi} = p.no_resi
             WHERE b.cabang = ? AND b.tunai > 0 AND UPPER(b.bayar) = 'TAGIHAN'
             ORDER BY b.${bkCols.tglBrg} ASC, b.id ASC`;

      const bkRes = await db.execute({ sql: bkSql, args: cab === 'ALL' ? [] : [cab] });
      bkRawRows = bkRes.rows;
    }

    // 3. Ambil TAGIHAN LAMA dari tabel saldo_awal_migrasi
    let saldoAwalTagihanRows: any[] = [];
    try {
      const saRes = await db.execute(
        `SELECT kategori, cabang, tanggal, ref_kode, nama, nominal_cash, keterangan
         FROM saldo_awal_migrasi
         WHERE UPPER(kategori) IN ('TAGIHAN_DISTRIBUSI', 'TAGIHAN_KIRIM')
         ORDER BY tanggal ASC, id ASC`
      );
      saldoAwalTagihanRows = saRes.rows;
    } catch {
      // Abaikan jika tabel saldo_awal_migrasi belum dibuat
    }

    let tagihanDistribusiBelumLunas = 0;
    let tagihanKirimBelumLunas = 0;
    let totalSudahLunas = 0;

    // Petakan baris Tagihan Distribusi (normal)
    const distMapResi = new Set<string>();
    const distribusiRows: any[] = distRes.rows.map((r) => {
      const resi = String(r.no_resi || '').trim().toUpperCase();
      distMapResi.add(resi);
      const nominal = Number(r.tujuan_nom || 0);
      const pay = buildStatusAndSummary(nominal, detailMap.get(resi) || [], {
        tgl_lunas: r.tgl_lunas,
        nominal_bayar: r.nominal_bayar,
        metode_bayar: r.metode_bayar,
        ket_lunas: r.ket_lunas,
      });

      totalSudahLunas += pay.nominalBayar;
      tagihanDistribusiBelumLunas += pay.sisaTagihan;

      const penerimaManifes = String(r.penerima || '').trim();
      const penerimaAktual = String(r.penerima_aktual || '').trim();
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
        ...pay,
      };
    });

    // Petakan baris Tagihan Barang Kirim (normal)
    const kirimMapResi = new Set<string>();
    const kirimRows: any[] = bkRawRows.map((r) => {
      const resi = String(r.no_resi || '').trim().toUpperCase();
      kirimMapResi.add(resi);
      const nominal = Number(r.tunai || 0);
      const pay = buildStatusAndSummary(nominal, detailMap.get(resi) || [], {
        tgl_lunas: r.tgl_lunas,
        nominal_bayar: r.nominal_bayar,
        metode_bayar: r.metode_bayar,
        ket_lunas: r.ket_lunas,
      });

      totalSudahLunas += pay.nominalBayar;
      tagihanKirimBelumLunas += pay.sisaTagihan;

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
        ...pay,
      };
    });

    // Gabungkan Tagihan Lama dari saldo_awal_migrasi
    for (const r of saldoAwalTagihanRows) {
      const kat = String(r.kategori || '').toUpperCase();
      const rowCab = normCabang(r.cabang);
      if (cab !== 'ALL' && rowCab !== cab) continue;

      const resi = String(r.ref_kode || '').trim().toUpperCase();
      if (!resi) continue;

      const nominal = Number(r.nominal_cash || 0);
      const leg = legacyMap.get(resi) || {};
      const pay = buildStatusAndSummary(nominal, detailMap.get(resi) || [], {
        tgl_lunas: leg.tgl_lunas,
        nominal_bayar: leg.nominal_bayar,
        metode_bayar: leg.metode_bayar,
        ket_lunas: leg.keterangan,
      });

      if (kat === 'TAGIHAN_DISTRIBUSI' && !distMapResi.has(resi)) {
        totalSudahLunas += pay.nominalBayar;
        tagihanDistribusiBelumLunas += pay.sisaTagihan;
        distribusiRows.push({
          sumber: 'DISTRIBUSI',
          cabang: rowCab,
          tanggalISO: String(r.tanggal || ''),
          tanggal: formatDateID(String(r.tanggal || '')),
          resi,
          pengirim: '',
          penerimaManifes: String(r.nama || ''),
          penerimaAktual: '',
          customer: String(r.nama || '-'),
          sopir: 'SALDO AWAL',
          nominalTagihan: nominal,
          ...pay,
        });
      } else if (kat === 'TAGIHAN_KIRIM' && !kirimMapResi.has(resi)) {
        totalSudahLunas += pay.nominalBayar;
        tagihanKirimBelumLunas += pay.sisaTagihan;
        kirimRows.push({
          sumber: 'BARANG KIRIM',
          cabang: rowCab,
          tanggalISO: String(r.tanggal || ''),
          tanggal: formatDateID(String(r.tanggal || '')),
          resi,
          pengirim: String(r.nama || ''),
          penerima: '',
          tujuan: '',
          customer: String(r.nama || '-'),
          sopir: 'SALDO AWAL',
          nominalTagihan: nominal,
          ...pay,
        });
      }
    }

    const rank = (s: string) => (s === 'BELUM LUNAS' ? 0 : s === 'SEBAGIAN' ? 1 : 2);
    distribusiRows.sort((a, b) => rank(a.status) - rank(b.status) || a.tanggalISO.localeCompare(b.tanggalISO));
    kirimRows.sort((a, b) => rank(a.status) - rank(b.status) || a.tanggalISO.localeCompare(b.tanggalISO));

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
    await ensurePaymentDetailSchema();

    const body = await req.json();
    const resi = String(body.resi || '').trim().toUpperCase();
    const tglLunas = normalizeDateISO(body.tglLunas);
    const nominalBayar = parseNum(body.nominalBayar);
    const metodeBayar = String(body.metodeBayar || 'TRANSFER').trim().toUpperCase();
    const keterangan = String(body.keterangan || '').trim();
    const reqSumber = String(body.sumber || '').trim().toUpperCase();

    if (!resi || !tglLunas || nominalBayar <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Resi, tanggal bayar, dan nominal (> 0) wajib diisi.' },
        { status: 400 }
      );
    }
    if (!['TUNAI', 'TRANSFER'].includes(metodeBayar)) {
      return NextResponse.json(
        { ok: false, error: 'Metode bayar harus TUNAI atau TRANSFER.' },
        { status: 400 }
      );
    }

    // Lookup nominal tagihan & pemilik cabang LANGSUNG dari database (jangan percaya input client)
    const normCabangPost = (raw: unknown) => {
      const s = String(raw || '').replace(/\./g, '').trim().toUpperCase();
      if (s.includes('PWT') || s.includes('PURWOKERTO')) return 'PURWOKERTO';
      if (s.includes('PBG') || s.includes('PURBALINGGA')) return 'PURBALINGGA';
      if (s.includes('BNR') || s.includes('BANJARNEGARA')) return 'BANJARNEGARA';
      if (s.includes('CLP') || s.includes('CILACAP')) return 'CILACAP';
      if (s.includes('KBM') || s.includes('KEBUMEN')) return 'KEBUMEN';
      if (s.includes('BMS') || s.includes('BANYUMAS')) return 'BANYUMAS SELATAN';
      return s || 'PURWOKERTO';
    };

    const bkCols = await getBarangKirimCols();
    let foundTagihan: { cabang: string; nominalTagihan: number; sumber: string; customer: string } | null = null;

    const distLookup = await db.execute({
      sql: `SELECT cabang, tujuan_nom, penerima, penerima_aktual
            FROM distribusi
            WHERE UPPER(no_resi) = ? AND UPPER(bayar) = 'TAGIHAN'
            LIMIT 1`,
      args: [resi],
    });
    if (distLookup.rows.length > 0 && reqSumber !== 'BARANG KIRIM') {
      const r = distLookup.rows[0];
      foundTagihan = {
        cabang: String(r.cabang || '').trim().toUpperCase(),
        nominalTagihan: Number(r.tujuan_nom || 0),
        sumber: 'DISTRIBUSI',
        customer: String(r.penerima || r.penerima_aktual || body.customer || '').trim().toUpperCase(),
      };
    }

    if (!foundTagihan && bkCols && bkCols.hasBayar) {
      const bkLookup = await db.execute({
        sql: `SELECT cabang, tunai, pengirim
              FROM barang_kirim
              WHERE UPPER(${bkCols.resi}) = ? AND tunai > 0 AND UPPER(bayar) = 'TAGIHAN'
              LIMIT 1`,
        args: [resi],
      });
      if (bkLookup.rows.length > 0) {
        const r = bkLookup.rows[0];
        foundTagihan = {
          cabang: String(r.cabang || '').trim().toUpperCase(),
          nominalTagihan: Number(r.tunai || 0),
          sumber: 'BARANG KIRIM',
          customer: String(r.pengirim || body.customer || '').trim().toUpperCase(),
        };
      }
    }

    if (!foundTagihan) {
      try {
        const saLookup = await db.execute({
          sql: `SELECT kategori, cabang, nama, nominal_cash
                FROM saldo_awal_migrasi
                WHERE UPPER(kategori) IN ('TAGIHAN_DISTRIBUSI', 'TAGIHAN_KIRIM')
                  AND UPPER(COALESCE(ref_kode, '')) = ?
                LIMIT 1`,
          args: [resi],
        });
        if (saLookup.rows.length > 0) {
          const r = saLookup.rows[0];
          foundTagihan = {
            cabang: normCabangPost(r.cabang),
            nominalTagihan: Number(r.nominal_cash || 0),
            sumber: String(r.kategori || '').toUpperCase() === 'TAGIHAN_KIRIM' ? 'BARANG KIRIM' : 'DISTRIBUSI',
            customer: String(r.nama || body.customer || '').trim().toUpperCase(),
          };
        }
      } catch {
        // Abaikan jika tabel saldo_awal_migrasi belum ada
      }
    }

    if (!foundTagihan || foundTagihan.nominalTagihan <= 0) {
      return NextResponse.json(
        { ok: false, error: `Tagihan aktif untuk resi ${resi} tidak ditemukan.` },
        { status: 404 }
      );
    }

    if (session.role !== 'PUSAT' && foundTagihan.cabang !== session.cabang.toUpperCase()) {
      return NextResponse.json(
        { ok: false, error: 'Anda tidak memiliki akses untuk melunasi tagihan cabang lain.' },
        { status: 403 }
      );
    }

    const targetCab = foundTagihan.cabang;
    const nominalTagihan = foundTagihan.nominalTagihan;
    const sumber = foundTagihan.sumber;
    const customer = foundTagihan.customer;

    const existingDetailRes = await db.execute({
      sql: `SELECT tgl_bayar, nominal_bayar, metode_bayar, keterangan
            FROM pelunasan_tagihan_detail
            WHERE UPPER(no_resi) = ?
            ORDER BY tgl_bayar ASC, id ASC`,
      args: [resi],
    });
    const oldRes = await db.execute({
      sql: `SELECT cabang, no_resi, customer, nominal_tagihan, nominal_bayar, tgl_lunas, metode_bayar, keterangan
            FROM pelunasan_tagihan WHERE UPPER(no_resi) = ? LIMIT 1`,
      args: [resi],
    });
    const oldRow = oldRes.rows[0] || null;

    const needCopyLegacy =
      existingDetailRes.rows.length === 0 && Boolean(oldRow) && Number(oldRow?.nominal_bayar || 0) > 0;

    const priorPayments = needCopyLegacy
      ? [
          {
            tgl_bayar: String(oldRow!.tgl_lunas || tglLunas),
            nominal_bayar: Number(oldRow!.nominal_bayar || 0),
            metode_bayar: String(oldRow!.metode_bayar || 'TUNAI').toUpperCase(),
          },
        ]
      : existingDetailRes.rows.map((r) => ({
          tgl_bayar: String(r.tgl_bayar || ''),
          nominal_bayar: Number(r.nominal_bayar || 0),
          metode_bayar: String(r.metode_bayar || '').toUpperCase(),
        }));

    const alreadyPaid = priorPayments.reduce((sum, r) => sum + r.nominal_bayar, 0);
    const remainingBefore = Math.max(0, nominalTagihan - alreadyPaid);
    if (remainingBefore <= 0) {
      return NextResponse.json(
        { ok: false, error: `Tagihan resi ${resi} sudah LUNAS.` },
        { status: 400 }
      );
    }
    if (nominalBayar > remainingBefore) {
      return NextResponse.json(
        {
          ok: false,
          error: `Nominal bayar melebihi sisa tagihan (Rp ${remainingBefore.toLocaleString('id-ID')}).`,
        },
        { status: 400 }
      );
    }

    const allAfter = [
      ...priorPayments,
      { tgl_bayar: tglLunas, nominal_bayar: nominalBayar, metode_bayar: metodeBayar },
    ].sort((a, b) => a.tgl_bayar.localeCompare(b.tgl_bayar));

    const totalBayar = allAfter.reduce((sum, r) => sum + r.nominal_bayar, 0);
    const metodeGabungan = Array.from(new Set(allAfter.map((r) => r.metode_bayar))).join(' + ');
    const tglTerakhir = allAfter[allAfter.length - 1]?.tgl_bayar || tglLunas;
    const statusAkhir = totalBayar >= nominalTagihan ? 'LUNAS' : 'SEBAGIAN';
    const sisa = Math.max(0, nominalTagihan - totalBayar);

    const stmts: { sql: string; args: (string | number)[] }[] = [];
    if (needCopyLegacy && oldRow) {
      stmts.push({
        sql: `INSERT INTO pelunasan_tagihan_detail (no_resi, cabang, tgl_bayar, nominal_bayar, metode_bayar, keterangan, admin)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          resi,
          String(oldRow.cabang || targetCab),
          String(oldRow.tgl_lunas || tglLunas),
          Number(oldRow.nominal_bayar || 0),
          String(oldRow.metode_bayar || 'TUNAI').toUpperCase(),
          String(oldRow.keterangan || ''),
          session.nama,
        ],
      });
    }
    stmts.push({
      sql: `INSERT INTO pelunasan_tagihan_detail (no_resi, cabang, tgl_bayar, nominal_bayar, metode_bayar, keterangan, admin)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [resi, targetCab, tglLunas, nominalBayar, metodeBayar, keterangan, session.nama],
    });
    stmts.push({
      sql: `INSERT INTO pelunasan_tagihan (cabang, no_resi, customer, nominal_tagihan, nominal_bayar, tgl_lunas, metode_bayar, keterangan, admin)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(no_resi) DO UPDATE SET
              nominal_tagihan = excluded.nominal_tagihan,
              nominal_bayar = excluded.nominal_bayar,
              tgl_lunas = excluded.tgl_lunas,
              metode_bayar = excluded.metode_bayar,
              keterangan = excluded.keterangan`,
      args: [
        targetCab,
        resi,
        customer,
        nominalTagihan,
        totalBayar,
        tglTerakhir,
        metodeGabungan,
        keterangan,
        session.nama,
      ],
    });

    await db.batch(stmts, 'write');

    await logAudit({
      user: session,
      modul: 'TAGIHAN',
      aksi: oldRow ? 'EDIT' : 'TAMBAH',
      targetId: resi,
      ringkasan: `${statusAkhir === 'LUNAS' ? 'Pelunasan' : 'Cicilan'} [${sumber}] ${resi} (${targetCab}) • ${metodeBayar} Rp ${nominalBayar.toLocaleString('id-ID')} (Total: Rp ${totalBayar.toLocaleString('id-ID')} / Rp ${nominalTagihan.toLocaleString('id-ID')})`,
      dataLama: oldRow
        ? {
            tglLunas: oldRow.tgl_lunas,
            nominalBayar: Number(oldRow.nominal_bayar || 0),
            metodeBayar: oldRow.metode_bayar,
          }
        : null,
      dataBaru: {
        sumber,
        customer,
        nominalTagihan,
        tglBayar: tglLunas,
        nominalBayarBaru: nominalBayar,
        totalBayar,
        sisa,
        metodeBayar,
        metodeGabungan,
        statusAkhir,
        keterangan,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      ok: true,
      message:
        statusAkhir === 'LUNAS'
          ? `Tagihan [${sumber}] resi ${resi} LUNAS (${metodeGabungan}) — Total Rp ${totalBayar.toLocaleString('id-ID')}.`
          : `Pembayaran ${metodeBayar} Rp ${nominalBayar.toLocaleString('id-ID')} tercatat. Status: SEBAGIAN (Sisa Rp ${sisa.toLocaleString('id-ID')}).`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan pelunasan tagihan';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}