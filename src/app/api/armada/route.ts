import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, resolveAllowedCabang } from '@/lib/auth';
import { formatDateID, normalizeDateISO, parseNum } from '@/lib/business-rules';
import { logAudit, getClientIp } from '@/lib/audit';

function addMonthsISO(baseIso: string, monthsToAdd: number): string {
  const clean = /^\d{4}-\d{2}-\d{2}$/.test(baseIso)
    ? baseIso
    : new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + monthsToAdd, d));
  if (dt.getUTCDate() !== d) {
    dt.setUTCDate(0);
  }
  return dt.toISOString().slice(0, 10);
}

async function ensureMaintenanceTable() {
  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS armada_maintenance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cabang TEXT NOT NULL,
        nopol TEXT NOT NULL,
        tanggal TEXT NOT NULL,
        kategori TEXT NOT NULL DEFAULT 'SERVIS RUTIN',
        uraian TEXT NOT NULL,
        bengkel TEXT DEFAULT '',
        odometer INTEGER DEFAULT 0,
        nominal REAL NOT NULL DEFAULT 0,
        sumber_dana TEXT NOT NULL DEFAULT 'KAS_GUDANG',
        external_ref TEXT UNIQUE,
        admin TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS idx_arm_mnt_cab_tgl ON armada_maintenance(cabang, tanggal)`,
      `CREATE INDEX IF NOT EXISTS idx_arm_mnt_nopol ON armada_maintenance(nopol)`,
    ],
    'write'
  );

  const kasInfo = await db.execute(`PRAGMA table_info(kas_gudang)`);
  const kasCols = new Set(kasInfo.rows.map((r) => String(r.name || '').toLowerCase()));
  if (!kasCols.has('external_ref')) {
    try {
      await db.execute(`ALTER TABLE kas_gudang ADD COLUMN external_ref TEXT DEFAULT NULL`);
      await db.execute(`CREATE UNIQUE INDEX IF NOT EXISTS idx_kas_external_ref ON kas_gudang(external_ref)`);
    } catch {}
  }
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const mode = String(searchParams.get('mode') || '').trim().toLowerCase();
  const cab = resolveAllowedCabang(session, searchParams.get('cabang'));

  // MODE: HISTORI PERAWATAN & SPAREPART
  if (mode === 'maintenance') {
    await ensureMaintenanceTable();
    const periode = String(searchParams.get('periode') || '').trim();
    const nopol = String(searchParams.get('nopol') || '').trim().toUpperCase();

    let sql = `SELECT * FROM armada_maintenance WHERE 1=1`;
    const args: any[] = [];

    if (cab !== 'ALL') {
      sql += ` AND cabang = ?`;
      args.push(cab);
    }
    if (periode && /^\d{4}-\d{2}$/.test(periode)) {
      sql += ` AND substr(tanggal, 1, 7) = ?`;
      args.push(periode);
    }
    if (nopol) {
      sql += ` AND nopol = ?`;
      args.push(nopol);
    }

    sql += ` ORDER BY tanggal DESC, id DESC LIMIT 500`;
    const res = await db.execute({ sql, args });

    const rows = res.rows.map((r) => ({
      id: Number(r.id),
      cabang: String(r.cabang),
      nopol: String(r.nopol),
      tanggal: formatDateID(String(r.tanggal || '')),
      tanggalISO: String(r.tanggal || '').slice(0, 10),
      kategori: String(r.kategori || ''),
      uraian: String(r.uraian || ''),
      bengkel: String(r.bengkel || ''),
      odometer: Number(r.odometer || 0),
      nominal: Number(r.nominal || 0),
      sumberDana: String(r.sumber_dana || 'KAS_GUDANG'),
      externalRef: String(r.external_ref || ''),
      admin: String(r.admin || ''),
    }));

    const totalBiaya = rows.reduce((s, r) => s + r.nominal, 0);
    const totalKasGudang = rows
      .filter((r) => r.sumberDana === 'KAS_GUDANG')
      .reduce((s, r) => s + r.nominal, 0);
    const totalKasPenampung = rows
      .filter((r) => r.sumberDana === 'KAS_PENAMPUNG')
      .reduce((s, r) => s + r.nominal, 0);

    return NextResponse.json({
      ok: true,
      rows,
      summary: { totalBiaya, totalKasGudang, totalKasPenampung },
    });
  }

  // MODE DEFAULT: DAFTAR UNIT ARMADA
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
    const kirISO = String(r.tgl_kir || '').slice(0, 10);
    const pajakISO = String(r.tgl_pajak || '').slice(0, 10);
    const stnkISO = String(r.tgl_stnk || '').slice(0, 10);
    return {
      id: Number(r.id),
      cabang: String(r.cabang),
      nopol: String(r.nopol),
      jenisKendaraan: String(r.jenis_kendaraan || ''),
      tglKir: formatDateID(kirISO),
      tglKirISO: /^\d{4}-\d{2}-\d{2}$/.test(kirISO) ? kirISO : '',
      sisaKir: sisaHari(kirISO),
      tglPajak: formatDateID(pajakISO),
      tglPajakISO: /^\d{4}-\d{2}-\d{2}$/.test(pajakISO) ? pajakISO : '',
      sisaPajak: sisaHari(pajakISO),
      tglStnk: formatDateID(stnkISO),
      tglStnkISO: /^\d{4}-\d{2}-\d{2}$/.test(stnkISO) ? stnkISO : '',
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
    const { searchParams } = new URL(req.url);
    const mode = String(searchParams.get('mode') || body.mode || '').trim().toLowerCase();
    const cab = resolveAllowedCabang(session, body.cabang);
    const targetCab = cab === 'ALL' ? 'PURWOKERTO' : cab;
    const nopol = String(body.nopol || '').trim().toUpperCase().replace(/\s+/g, ' ');

    if (!nopol) {
      return NextResponse.json({ ok: false, error: 'Nomor polisi wajib diisi.' }, { status: 400 });
    }

    // MODE: SIMPAN PERAWATAN & AUTO-UPDATE JATUH TEMPO
    if (mode === 'maintenance') {
      await ensureMaintenanceTable();
      const tanggal = normalizeDateISO(body.tanggal);
      const kategori = String(body.kategori || 'SERVIS RUTIN').trim().toUpperCase();
      const uraian = String(body.uraian || '').trim();
      const bengkel = String(body.bengkel || '').trim();
      const odometer = Number(body.odometer || 0);
      const nominal = parseNum(body.nominal);
      const sumberDana = String(body.sumberDana || 'KAS_GUDANG').trim().toUpperCase();
      const adminName = String(session.nama || session.username || 'ADMIN').toUpperCase();

      if (!tanggal || !uraian || nominal <= 0) {
        return NextResponse.json(
          { ok: false, error: 'Tanggal, uraian perbaikan, dan nominal (> 0) wajib diisi.' },
          { status: 400 }
        );
      }

      if (sumberDana === 'KAS_PENAMPUNG' && session.role !== 'PUSAT') {
        return NextResponse.json(
          { ok: false, error: 'Hanya akun PUSAT yang dapat membebankan perawatan ke Kas Penampung.' },
          { status: 403 }
        );
      }

      if (session.role !== 'PUSAT') {
        const ownerRes = await db.execute({
          sql: `SELECT cabang FROM armada WHERE nopol = ? LIMIT 1`,
          args: [nopol],
        });
        const ownerRow = ownerRes.rows[0];
        if (ownerRow && String(ownerRow.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
          return NextResponse.json(
            { ok: false, error: 'Unit armada ini milik cabang lain.' },
            { status: 403 }
          );
        }
      }

      const ref = `ARM-MNT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const uraianKas = `[ARMADA] ${nopol} • ${kategori}: ${uraian}${bengkel ? ` (${bengkel})` : ''}`;

      const stmts: any[] = [
        {
          sql: `INSERT INTO armada_maintenance
                (cabang, nopol, tanggal, kategori, uraian, bengkel, odometer, nominal, sumber_dana, external_ref, admin)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [targetCab, nopol, tanggal, kategori, uraian, bengkel, odometer, nominal, sumberDana, ref, adminName],
        },
      ];

      if (sumberDana === 'KAS_GUDANG') {
        stmts.push({
          sql: `INSERT INTO kas_gudang (cabang, tanggal, jenis, kategori, uraian, nominal, admin, external_ref)
                VALUES (?, ?, 'KELUAR', 'PERAWATAN ARMADA', ?, ?, ?, ?)`,
          args: [targetCab, tanggal, uraianKas, nominal, adminName, ref],
        });
      } else if (sumberDana === 'KAS_PENAMPUNG') {
        stmts.push({
          sql: `INSERT INTO kas_penampung (cabang_terkait, tanggal, jenis, kategori, uraian, nominal, admin, external_ref, created_at)
                VALUES (?, ?, 'KELUAR', 'PERAWATAN ARMADA', ?, ?, ?, ?, ?)`,
          args: [
            targetCab,
            tanggal,
            uraianKas,
            nominal,
            adminName,
            ref,
            new Date(Date.now() + 7 * 3600 * 1000).toISOString(),
          ],
        });
      }

      // Auto-update jatuh tempo KIR / Pajak Tahunan / STNK 5 Tahunan
      let autoUpdateMsg = '';
      if (
        kategori === 'KIR' ||
        kategori === 'PAJAK TAHUNAN' ||
        kategori === 'PAJAK 5 TAHUNAN / STNK'
      ) {
        const armRes = await db.execute({
          sql: `SELECT id, tgl_kir, tgl_pajak, tgl_stnk FROM armada WHERE nopol = ? LIMIT 1`,
          args: [nopol],
        });
        const arm = armRes.rows[0];
        if (arm) {
          if (kategori === 'KIR') {
            const base = String(arm.tgl_kir || '').slice(0, 10) || tanggal;
            const nextKir = addMonthsISO(base, 6);
            stmts.push({
              sql: `UPDATE armada SET tgl_kir = ? WHERE id = ?`,
              args: [nextKir, Number(arm.id)],
            });
            autoUpdateMsg = ` Jatuh tempo KIR diperbarui ke ${nextKir}.`;
          } else if (kategori === 'PAJAK TAHUNAN') {
            const base = String(arm.tgl_pajak || '').slice(0, 10) || tanggal;
            const nextPajak = addMonthsISO(base, 12);
            stmts.push({
              sql: `UPDATE armada SET tgl_pajak = ? WHERE id = ?`,
              args: [nextPajak, Number(arm.id)],
            });
            autoUpdateMsg = ` Jatuh tempo Pajak diperbarui ke ${nextPajak}.`;
          } else if (kategori === 'PAJAK 5 TAHUNAN / STNK') {
            const baseStnk = String(arm.tgl_stnk || '').slice(0, 10) || tanggal;
            const basePajak = String(arm.tgl_pajak || '').slice(0, 10) || tanggal;
            const nextStnk = addMonthsISO(baseStnk, 60);
            const nextPajak = addMonthsISO(basePajak, 12);
            stmts.push({
              sql: `UPDATE armada SET tgl_stnk = ?, tgl_pajak = ? WHERE id = ?`,
              args: [nextStnk, nextPajak, Number(arm.id)],
            });
            autoUpdateMsg = ` Jatuh tempo STNK diperbarui ke ${nextStnk} & Pajak ke ${nextPajak}.`;
          }
        }
      }

      await db.batch(stmts, 'write');

      await logAudit({
        user: session,
        modul: 'ARMADA',
        aksi: 'TAMBAH',
        targetId: nopol,
        ringkasan: `Perawatan ${nopol} (${targetCab}) • ${kategori}: ${uraian} Rp ${nominal.toLocaleString('id-ID')} [${sumberDana}]`,
        dataBaru: { cabang: targetCab, nopol, tanggal, kategori, uraian, bengkel, odometer, nominal, sumberDana },
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({
        ok: true,
        message: `Perawatan ${nopol} tersimpan${
          sumberDana === 'KAS_GUDANG'
            ? ' & otomatis tercatat di Kas Gudang.'
            : sumberDana === 'KAS_PENAMPUNG'
            ? ' & otomatis tercatat di Kas Penampung.'
            : '.'
        }${autoUpdateMsg}`,
      });
    }

    // MODE DEFAULT: SIMPAN / EDIT UNIT ARMADA
    const jenisKendaraan = String(body.jenisKendaraan || '').trim().toUpperCase();
    const tglKir = normalizeDateISO(body.tglKir);
    const tglPajak = normalizeDateISO(body.tglPajak);
    const tglStnk = normalizeDateISO(body.tglStnk);
    const keterangan = String(body.keterangan || '').trim();

    const oldRes = await db.execute({
      sql: `SELECT cabang, nopol, jenis_kendaraan, tgl_kir, tgl_pajak, tgl_stnk, keterangan
            FROM armada WHERE nopol = ? LIMIT 1`,
      args: [nopol],
    });
    const oldRow = oldRes.rows[0] || null;

    if (oldRow && session.role !== 'PUSAT' && String(oldRow.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
      return NextResponse.json(
        { ok: false, error: 'Anda tidak dapat mengubah unit armada milik cabang lain.' },
        { status: 403 }
      );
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
      args: [targetCab, nopol, jenisKendaraan, tglKir, tglPajak, tglStnk, keterangan],
    });

    await logAudit({
      user: session,
      modul: 'ARMADA',
      aksi: oldRow ? 'EDIT' : 'TAMBAH',
      targetId: nopol,
      ringkasan: `${oldRow ? 'Edit' : 'Tambah'} unit armada ${nopol} (${targetCab})`,
      dataLama: oldRow
        ? {
            cabang: oldRow.cabang,
            nopol: oldRow.nopol,
            jenisKendaraan: oldRow.jenis_kendaraan,
            tglKir: oldRow.tgl_kir,
            tglPajak: oldRow.tgl_pajak,
            tglStnk: oldRow.tgl_stnk,
            keterangan: oldRow.keterangan,
          }
        : null,
      dataBaru: { cabang: targetCab, nopol, jenisKendaraan, tglKir, tglPajak, tglStnk, keterangan },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ ok: true, message: `Data armada ${nopol} tersimpan.` });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan data armada';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const mode = String(searchParams.get('mode') || '').trim().toLowerCase();
    const id = Number(searchParams.get('id'));
    if (!id) {
      return NextResponse.json({ ok: false, error: 'ID tidak valid.' }, { status: 400 });
    }

    // MODE: HAPUS PERAWATAN & MUTASI KAS TERKAIT
    if (mode === 'maintenance') {
      await ensureMaintenanceTable();
      const rowRes = await db.execute({
        sql: `SELECT cabang, nopol, tanggal, kategori, uraian, nominal, external_ref, sumber_dana
              FROM armada_maintenance WHERE id = ?`,
        args: [id],
      });
      const row = rowRes.rows[0];
      if (!row) {
        return NextResponse.json({ ok: false, error: 'Data tidak ditemukan.' }, { status: 404 });
      }

      if (session.role !== 'PUSAT' && String(row.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
        return NextResponse.json(
          { ok: false, error: 'Anda tidak dapat menghapus histori perawatan cabang lain.' },
          { status: 403 }
        );
      }
      if (String(row.sumber_dana || '').toUpperCase() === 'KAS_PENAMPUNG' && session.role !== 'PUSAT') {
        return NextResponse.json(
          { ok: false, error: 'Histori yang dibebankan ke Kas Penampung hanya dapat dihapus oleh PUSAT.' },
          { status: 403 }
        );
      }

      const ref = String(row.external_ref || '');
      const sumber = String(row.sumber_dana || '');
      const stmts: any[] = [{ sql: `DELETE FROM armada_maintenance WHERE id = ?`, args: [id] }];

      if (ref && sumber === 'KAS_GUDANG') {
        stmts.push({ sql: `DELETE FROM kas_gudang WHERE external_ref = ?`, args: [ref] });
      } else if (ref && sumber === 'KAS_PENAMPUNG') {
        stmts.push({ sql: `DELETE FROM kas_penampung WHERE external_ref = ?`, args: [ref] });
      }

      await db.batch(stmts, 'write');

      await logAudit({
        user: session,
        modul: 'ARMADA',
        aksi: 'HAPUS',
        targetId: String(row.nopol || id),
        ringkasan: `Hapus perawatan ${String(row.nopol)} (${String(row.cabang)}) • ${String(row.kategori)}: ${String(row.uraian)} Rp ${Number(row.nominal || 0).toLocaleString('id-ID')}`,
        dataLama: {
          cabang: row.cabang,
          nopol: row.nopol,
          tanggal: row.tanggal,
          kategori: row.kategori,
          uraian: row.uraian,
          nominal: Number(row.nominal || 0),
          sumberDana: sumber,
        },
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({ ok: true, message: 'Histori perawatan & mutasi kas terkait telah dihapus.' });
    }

    // MODE DEFAULT: HAPUS UNIT ARMADA
    const oldRes = await db.execute({
      sql: `SELECT cabang, nopol, jenis_kendaraan, tgl_kir, tgl_pajak, tgl_stnk, keterangan
            FROM armada WHERE id = ? LIMIT 1`,
      args: [id],
    });
    const oldRow = oldRes.rows[0] || null;
    if (!oldRow) {
      return NextResponse.json({ ok: false, error: 'Data armada tidak ditemukan.' }, { status: 404 });
    }
    if (session.role !== 'PUSAT' && String(oldRow.cabang || '').toUpperCase() !== session.cabang.toUpperCase()) {
      return NextResponse.json(
        { ok: false, error: 'Anda tidak dapat menghapus unit armada milik cabang lain.' },
        { status: 403 }
      );
    }

    await db.execute({ sql: `DELETE FROM armada WHERE id = ?`, args: [id] });

    if (oldRow) {
      await logAudit({
        user: session,
        modul: 'ARMADA',
        aksi: 'HAPUS',
        targetId: String(oldRow.nopol || id),
        ringkasan: `Hapus unit armada ${String(oldRow.nopol)} (${String(oldRow.cabang)})`,
        dataLama: {
          cabang: oldRow.cabang,
          nopol: oldRow.nopol,
          jenisKendaraan: oldRow.jenis_kendaraan,
          tglKir: oldRow.tgl_kir,
          tglPajak: oldRow.tgl_pajak,
          tglStnk: oldRow.tgl_stnk,
          keterangan: oldRow.keterangan,
        },
        ipAddress: getClientIp(req),
      });
    }

    return NextResponse.json({ ok: true, message: 'Data armada dihapus.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menghapus data';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}