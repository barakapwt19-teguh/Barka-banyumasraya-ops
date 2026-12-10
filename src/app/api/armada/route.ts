import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { formatDateID, normalizeDateISO } from '@/lib/business-rules';

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));

  const sql =
    cab === 'ALL'
      ? `SELECT * FROM armada ORDER BY cabang ASC, nopol ASC`
      : `SELECT * FROM armada WHERE cabang = ? ORDER BY nopol ASC`;

  const res = await db.execute({ sql, args: cab === 'ALL' ? [] : [cab] });
  const todayMs = Date.now() + 7 * 3600 * 1000;

  const sisaHari = (iso: string) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
    const targetMs = new Date(`${iso.slice(0, 10)}T12:00:00Z`).getTime();
    return Math.ceil((targetMs - todayMs) / 86400000);
  };

  const rows = res.rows.map((r) => {
    const kirISO = String(r.tgl_kir || '');
    const pajakISO = String(r.tgl_pajak || '');
    const stnkISO = String(r.tgl_stnk || '');
    return {
      id: Number(r.id),
      cabang: String(r.cabang),
      nopol: String(r.nopol),
      jenisKendaraan: String(r.jenis_kendaraan || ''),
      tglKir: formatDateID(kirISO),
      sisaKir: sisaHari(kirISO),
      tglPajak: formatDateID(pajakISO),
      sisaPajak: sisaHari(pajakISO),
      tglStnk: formatDateID(stnkISO),
      sisaStnk: sisaHari(stnkISO),
      keterangan: String(r.keterangan || ''),
    };
  });

  return NextResponse.json({ ok: true, rows });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
    const nopol = String(body.nopol || '').trim().toUpperCase().replace(/\s+/g, ' ');

    if (!nopol) {
      return NextResponse.json({ ok: false, error: 'Nomor polisi wajib diisi.' }, { status: 400 });
    }

    await db.execute({
      sql: `INSERT INTO armada (cabang, nopol, jenis_kendaraan, tgl_kir, tgl_pajak, tgl_stnk, keterangan)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(nopol) DO UPDATE SET
              cabang = excluded.cabang,
              jenis_kendaraan = excluded.jenis_kendaraan,
              tgl_kir = excluded.tgl_kir,
              tgl_pajak = excluded.tgl_pajak,
              tgl_stnk = excluded.tgl_stnk,
              keterangan = excluded.keterangan`,
      args: [
        targetCab,
        nopol,
        String(body.jenisKendaraan || '').trim().toUpperCase(),
        normalizeDateISO(body.tglKir),
        normalizeDateISO(body.tglPajak),
        normalizeDateISO(body.tglStnk),
        String(body.keterangan || '').trim(),
      ],
    });

    return NextResponse.json({ ok: true, message: `Data armada ${nopol} tersimpan.` });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan data armada';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}