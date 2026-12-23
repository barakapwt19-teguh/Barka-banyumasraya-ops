'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BuktiBayarThermalModal from '@/components/BuktiBayarThermalModal';

interface TerimaTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  CABANG_LIST: readonly string[];
  parseNum: (val: unknown) => number;
  fmtRp: (n: number) => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
  setEditManifesItem: (item: any | null) => void;
}

export default function TerimaTab({
  activeCabang,
  CabangSelectorCompact,
  CABANG_LIST,
  parseNum,
  fmtRp,
  notify,
  setEditManifesItem,
}: TerimaTabProps) {
  const [manifesRows, setManifesRows] = useState<any[]>([]);
  const [existingResis, setExistingResis] = useState<string[]>([]);
  const [loadingManifes, setLoadingManifes] = useState(false);
  const [openPasteManifes, setOpenPasteManifes] = useState(false);
  const [rawPasteManifes, setRawPasteManifes] = useState('');
  const [searchManifes, setSearchManifes] = useState('');
  const [openBuktiBayar, setOpenBuktiBayar] = useState(false);

  const loadManifes = useCallback(async () => {
    setLoadingManifes(true);
    try {
      const res = await fetch(`/api/manifes?cabang=${encodeURIComponent(activeCabang)}`);
      const data = await res.json();
      if (data.ok) {
        setManifesRows(data.rows || []);
        setExistingResis(data.existingResis || []);
      }
    } finally {
      setLoadingManifes(false);
    }
  }, [activeCabang]);

  useEffect(() => {
    loadManifes();
  }, [loadManifes]);

  const parsedManifes = useMemo(() => {
    const dbSet = new Set(existingResis.map((r) => r.toUpperCase()));
    const seenInPaste = new Set<string>();

    return rawPasteManifes
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const c = line.split('\t').map((x) => x.trim());
        const hasCabPrefix = CABANG_LIST.includes((c[0] || '').toUpperCase());
        const offset = hasCabPrefix ? 1 : 0;

        const tglMasuk = c[offset + 2] || '';
        const pengirim = (c[offset + 3] || '').toUpperCase();
        const resi = (c[offset + 4] || '').toUpperCase();
        const penerima = (c[offset + 5] || '').toUpperCase();
        const tuj = (c[offset + 6] || '').toUpperCase();

        const rawColy = c[offset + 7] ?? '';
        const rawKg = c[offset + 8] ?? '';
        const rawM3 = c[offset + 9] ?? '';
        const rawTunai = c[offset + 10] ?? '';
        const rawTujuan = c[offset + 11] ?? '';
        const rawVa = c[offset + 12] ?? '';

        const numColy = parseNum(rawColy);
        const numKg = parseNum(rawKg);
        const numM3 = parseNum(rawM3);
        const numTunai = parseNum(rawTunai);
        const numTujuan = parseNum(rawTujuan);
        const numVa = parseNum(rawVa);

        // Hilangkan kode cabang asal seperti 002SPK / 002BSA dari kolom keterangan
        const rawKet = c[offset + 13] || '';
        const cleanKet = /^\d{3}[A-Z]{2,5}$/i.test(rawKet) ? '' : rawKet;

        const errors: string[] = [];
        if (!tglMasuk) errors.push('Tgl Masuk kosong');
        if (!resi) errors.push('No. Resi kosong');
        if (!pengirim) errors.push('Pengirim kosong');
        if (!penerima) errors.push('Penerima kosong');
        if (!tuj) errors.push('Tujuan kosong');
        if (numColy <= 0) errors.push('Coly kosong/0');

        // Wajib salah satu Kg atau M3 terisi > 0
        if (numKg <= 0 && numM3 <= 0) {
          errors.push('Kg & M3 kosong/0');
        }

        // Wajib salah satu Tunai, Tujuan (COD), atau VA terisi > 0
        if (numTunai <= 0 && numTujuan <= 0 && numVa <= 0) {
          errors.push('Tunai/Tujuan/VA kosong/0');
        }

        if (resi) {
          if (dbSet.has(resi)) errors.push('Dobel di Database');
          else if (seenInPaste.has(resi)) errors.push('Dobel di Paste');
          seenInPaste.add(resi);
        }

        return {
          rowNum: idx + 1,
          cab: hasCabPrefix ? c[0].toUpperCase() : activeCabang,
          supir: c[offset] || '',
          tglResi: c[offset + 1] || '',
          tglMasuk,
          pengirim,
          resi,
          penerima,
          tuj,
          coly: rawColy || '0',
          kg: rawKg || '0',
          m3: rawM3 || '0',
          tunai: rawTunai || '0',
          tujuan: rawTujuan || '0',
          va: rawVa || '0',
          ket: cleanKet,
          isValid: errors.length === 0,
          errorMsg: errors.join(', '),
        };
      });
  }, [rawPasteManifes, activeCabang, existingResis, CABANG_LIST, parseNum]);

  const manifesErrorCount = useMemo(
    () => parsedManifes.filter((x) => !x.isValid).length,
    [parsedManifes]
  );
  const canSaveManifes = parsedManifes.length > 0 && manifesErrorCount === 0;

  async function simpanManifes() {
    if (!canSaveManifes) return;
    const res = await fetch('/api/manifes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cabang: activeCabang,
        items: parsedManifes,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message || 'Manifes berhasil disimpan');
      setRawPasteManifes('');
      setOpenPasteManifes(false);
      loadManifes();
    } else {
      notify(data.error || 'Gagal menyimpan manifes', 'err');
    }
  }

  const filteredManifes = useMemo(() => {
    const q = searchManifes.trim().toLowerCase();
    if (!q) return manifesRows;
    return manifesRows.filter(
      (r) =>
        r.resi.toLowerCase().includes(q) ||
        r.penerima.toLowerCase().includes(q) ||
        r.pengirim.toLowerCase().includes(q)
    );
  }, [manifesRows, searchManifes]);

  // 5 Kartu Ringkasan Waiting List Barang Terima
  const totalColy = filteredManifes.reduce((s, r) => s + Number(r.coly ?? r.koli ?? 0), 0);
  const totalKg = filteredManifes.reduce((s, r) => s + Number(r.kg || 0), 0);
  const totalM3 = filteredManifes.reduce((s, r) => s + Number(r.m3 || 0), 0);

  let totalTunai = 0;
  let totalTujuan = 0;
  let totalVa = 0;
  let omsetLebih4Hari = 0;
  let resiLebih4Hari = 0;

  for (const r of filteredManifes) {
    const tunai = Number(r.tunai || 0);
    const tujuan = Number(r.tujuan ?? r.tujuanNominal ?? r.tujuanNom ?? 0);
    const va = Number(r.va || 0);
    const omsetRow = tunai + tujuan + va;
    const umur = Number(r.umurHari ?? r.umur ?? r.leadTime ?? 0);

    totalTunai += tunai;
    totalTujuan += tujuan;
    totalVa += va;

    if (umur >= 4) {
      omsetLebih4Hari += omsetRow;
      resiLebih4Hari += 1;
    }
  }

  const totalOmsetWaitingList = totalTunai + totalTujuan + totalVa;

  return (
    <>
      {openPasteManifes && (
        <div className="bg-white rounded-lg border border-blue-200 shadow-sm p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-blue-950">
              📋 Smart Paste Manifes Barang Terima — {activeCabang}
            </h2>
            <button
              onClick={() => setOpenPasteManifes(false)}
              className="text-red-600 font-bold hover:underline cursor-pointer"
            >
              ✕ Tutup Form Paste
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Urutan kolom Excel:{' '}
            <code>
              [Cabang Opsional] | Supir | Tgl Resi | Tgl Masuk | Pengirim | No Resi | Penerima | Tujuan | Coly | Kg | M3 | Tunai | Tujuan Nom | VA | (Kode Asal otomatis diabaikan)
            </code>
          </p>
          <textarea
            rows={4}
            value={rawPasteManifes}
            onChange={(e) => setRawPasteManifes(e.target.value)}
            placeholder="Tempel (Ctrl+V) baris dari Excel/Spreadsheet di sini..."
            className="w-full p-2 border border-slate-300 rounded font-mono text-[11px]"
          />

          {/* PRATINJAU VALIDASI ANTI-KOSONG & ANTI-DOBEL */}
          {parsedManifes.length > 0 && (
            <div className="overflow-auto max-h-48 border border-slate-200 rounded">
              <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                <thead className="bg-slate-800 text-white sticky top-0">
                  <tr>
                    <th className="p-1.5 text-center">Brs</th>
                    <th className="p-1.5 text-left">Status Validasi</th>
                    <th className="p-1.5 text-left">Tgl Masuk</th>
                    <th className="p-1.5 text-left">No. Resi</th>
                    <th className="p-1.5 text-left">Pengirim</th>
                    <th className="p-1.5 text-left">Penerima</th>
                    <th className="p-1.5 text-left">Tujuan</th>
                    <th className="p-1.5 text-right">Tunai</th>
                    <th className="p-1.5 text-right">Tujuan COD</th>
                    <th className="p-1.5 text-right">VA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {parsedManifes.map((p) => (
                    <tr
                      key={p.rowNum}
                      className={p.isValid ? 'bg-white' : 'bg-red-50 text-red-900'}
                    >
                      <td className="p-1 text-center font-bold">{p.rowNum}</td>
                      <td className="p-1 font-bold">
                        {p.isValid ? (
                          <span className="text-emerald-700">✅ SIAP</span>
                        ) : (
                          <span className="text-red-700">❌ {p.errorMsg}</span>
                        )}
                      </td>
                      <td className="p-1">{p.tglMasuk || '-'}</td>
                      <td className="p-1 font-bold">{p.resi || '-'}</td>
                      <td className="p-1">{p.pengirim || '-'}</td>
                      <td className="p-1">{p.penerima || '-'}</td>
                      <td className="p-1">{p.tuj || '-'}</td>
                      <td className="p-1 text-right">{p.tunai}</td>
                      <td className="p-1 text-right">{p.tujuan}</td>
                      <td className="p-1 text-right">{p.va}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold">
              {parsedManifes.length === 0 ? (
                <span className="text-slate-500">Belum ada baris ditempel</span>
              ) : manifesErrorCount > 0 ? (
                <span className="text-red-600">
                  🔒 Tombol Simpan Terkunci: Ada {manifesErrorCount} baris kosong/dobel dari{' '}
                  {parsedManifes.length} baris! Perbaiki teks paste di atas.
                </span>
              ) : (
                <span className="text-emerald-700">
                  ✅ Semua {parsedManifes.length} resi valid &amp; siap disimpan
                </span>
              )}
            </div>
            <button
              onClick={simpanManifes}
              disabled={!canSaveManifes}
              className={`font-bold px-4 py-1.5 rounded transition ${
                canSaveManifes
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                  : 'bg-slate-300 text-slate-500 cursor-not-allowed'
              }`}
            >
              {canSaveManifes
                ? `💾 Simpan Manifes (${parsedManifes.length} Resi)`
                : '🔒 Simpan Terkunci'}
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-sky-200 shadow-sm p-2.5 flex-1 flex flex-col min-h-0 gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-extrabold text-xs text-sky-950">
              ⏳ Waiting List Barang Terima — {activeCabang} ({filteredManifes.length} Resi)
            </h2>
            <span className="hidden xl:inline text-[11px] text-slate-500">
              - Urutan masuk terlama di atas
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {CabangSelectorCompact}
            <input
              type="text"
              value={searchManifes}
              onChange={(e) => setSearchManifes(e.target.value)}
              placeholder="Cari resi / penerima / pengirim..."
              className="px-2.5 py-1 text-[11px] border border-slate-300 rounded-lg w-52 focus:outline-none focus:border-sky-600"
            />
            <button
              onClick={() => setOpenPasteManifes((v) => !v)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
            >
              {openPasteManifes ? '✕ Tutup Form Paste' : '📦 + Input / Paste'}
            </button>
            <button
              type="button"
              onClick={() => setOpenBuktiBayar(true)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              🧾 Bukti Bayar
            </button>
            <button
              onClick={loadManifes}
              className="bg-sky-700 hover:bg-sky-800 text-white font-bold px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
            >
              🔄 Muat Ulang
            </button>
          </div>
        </div>

        {/* 5 KARTU RINGKASAN WAITING LIST BARANG TERIMA */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="bg-gradient-to-br from-white to-slate-50 p-3 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-[10px] font-bold text-slate-500">Waiting List Gudang</p>
            <p className="text-base font-black text-blue-950 mt-1">
              {filteredManifes.length} Resi / {totalColy} Coly
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">Stok belum didistribusi</p>
          </div>

          <div className="bg-gradient-to-br from-white to-sky-50/70 p-3 rounded-xl border border-sky-200 shadow-sm">
            <p className="text-[10px] font-bold text-slate-500">Total Kg &amp; Kubikasi</p>
            <p className="text-base font-black text-sky-900 mt-1">
              {totalKg.toLocaleString('id-ID')} Kg • {totalM3.toLocaleString('id-ID')} M3
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">Akumulasi berat &amp; volume</p>
          </div>

          <div className="bg-gradient-to-br from-white to-purple-50/70 p-3 rounded-xl border border-purple-200 shadow-sm">
            <p className="text-[10px] font-bold text-slate-500">Total Nominal Tujuan (COD)</p>
            <p className="text-base font-black text-purple-800 mt-1">{fmtRp(totalTujuan)}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">Tagihan tujuan di waiting list</p>
          </div>

          <div className="bg-gradient-to-br from-white to-rose-50/80 p-3 rounded-xl border border-rose-200 shadow-sm">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold text-rose-800">Omset Barang ≥ 4 Hari</span>
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-rose-100 text-rose-800">
                {resiLebih4Hari} Resi
              </span>
            </div>
            <p className="text-base font-black text-rose-700 mt-1">{fmtRp(omsetLebih4Hari)}</p>
            <p className="text-[10px] text-rose-600/80 mt-0.5">Tunai + Tujuan + VA (≥ 4 Hr)</p>
          </div>

          <div className="col-span-2 sm:col-span-1 bg-gradient-to-br from-white to-emerald-50/80 p-3 rounded-xl border border-emerald-200 shadow-sm">
            <p className="text-[10px] font-bold text-emerald-800">Total Omset Waiting List</p>
            <p className="text-base font-black text-emerald-700 mt-1">
              {fmtRp(totalOmsetWaitingList)}
            </p>
            <p
              className="text-[9.5px] text-slate-500 mt-0.5 truncate"
              title={`Tunai: ${fmtRp(totalTunai)} | Tujuan: ${fmtRp(totalTujuan)} | VA: ${fmtRp(totalVa)}`}
            >
              Tunai {fmtRp(totalTunai)} • Tuj {fmtRp(totalTujuan)} • VA {fmtRp(totalVa)}
            </p>
          </div>
        </div>

        {/* TABEL WAITING LIST */}
        <div className="overflow-auto max-h-[calc(100vh-145px)] border border-slate-200 rounded-lg">
          <table className="w-full border-collapse text-[11px] leading-tight">
            <thead className="bg-sky-800 text-white sticky top-0 z-10">
              <tr>
                <th className="py-1.5 px-1.5 text-center w-12">Umur</th>
                <th className="py-1.5 px-1.5 text-left w-20">Tgl Masuk</th>
                <th className="py-1.5 px-1.5 text-left w-36">No. Resi</th>
                <th className="py-1.5 px-1.5 text-left max-w-[155px]">Pengirim</th>
                <th className="py-1.5 px-1.5 text-left max-w-[165px]">Penerima</th>
                <th className="py-1.5 px-1.5 text-left w-16">Tujuan</th>
                <th className="py-1.5 px-1 text-right w-10">Coly</th>
                <th className="py-1.5 px-1 text-right w-11">Kg</th>
                <th className="py-1.5 px-1 text-right w-10">M3</th>
                <th className="py-1.5 px-1.5 text-right w-20">Tunai</th>
                <th className="py-1.5 px-1.5 text-right w-24">Tujuan (COD)</th>
                <th className="py-1.5 px-1.5 text-right w-20">VA</th>
                <th className="py-1.5 px-1.5 text-left max-w-[110px]">Ket</th>
                <th className="py-1.5 px-1.5 text-center w-14">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingManifes ? (
                <tr>
                  <td colSpan={14} className="p-4 text-center text-slate-500">
                    Memuat data manifes dari Turso...
                  </td>
                </tr>
              ) : filteredManifes.length === 0 ? (
                <tr>
                  <td colSpan={14} className="p-4 text-center text-slate-500">
                    Tidak ada barang menunggu di gudang.
                  </td>
                </tr>
              ) : (
                filteredManifes.map((r) => {
                  const badgeColor =
                    r.umurHari >= 5
                      ? 'bg-rose-100 text-rose-800 border border-rose-200'
                      : r.umurHari >= 3
                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-200';
                  const displayKet = /^\d{3}[A-Z]{2,5}$/i.test(r.ket || '') ? '' : r.ket;
                  return (
                    <tr key={r.id} className="hover:bg-sky-50/70 transition-colors">
                      <td className="py-1 px-1.5 text-center whitespace-nowrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${badgeColor}`}
                        >
                          {r.umurHari} Hr
                        </span>
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap text-slate-700">
                        {r.tglMasuk}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap font-bold text-sky-900">
                        {r.resi}
                      </td>
                      <td
                        title={r.pengirim}
                        className="py-1 px-1.5 max-w-[155px] truncate text-slate-700"
                      >
                        {r.pengirim}
                      </td>
                      <td
                        title={r.penerima}
                        className="py-1 px-1.5 max-w-[165px] truncate font-semibold text-slate-900"
                      >
                        {r.penerima}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap text-slate-700">{r.tuj}</td>
                      <td className="py-1 px-1 text-right whitespace-nowrap tabular-nums">
                        {r.coly}
                      </td>
                      <td className="py-1 px-1 text-right whitespace-nowrap tabular-nums">
                        {r.kg}
                      </td>
                      <td className="py-1 px-1 text-right whitespace-nowrap tabular-nums">
                        {r.m3}
                      </td>
                      <td className="py-1 px-1.5 text-right whitespace-nowrap tabular-nums text-slate-700">
                        {fmtRp(r.tunai)}
                      </td>
                      <td className="py-1 px-1.5 text-right whitespace-nowrap tabular-nums font-bold text-sky-950">
                        {fmtRp(r.tujuan)}
                      </td>
                      <td className="py-1 px-1.5 text-right whitespace-nowrap tabular-nums text-slate-700">
                        {fmtRp(r.va)}
                      </td>
                      <td
                        title={displayKet}
                        className="py-1 px-1.5 max-w-[110px] truncate text-amber-700 font-medium"
                      >
                        {displayKet || '-'}
                      </td>
                      <td className="py-1 px-1.5 text-center whitespace-nowrap">
                        <button
                          onClick={() =>
                            setEditManifesItem({
                              ...r,
                              ket: displayKet,
                            })
                          }
                          className="px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded text-[10px] font-bold cursor-pointer"
                        >
                          ✏️ Edit
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      <BuktiBayarThermalModal
        isOpen={openBuktiBayar}
        onClose={() => setOpenBuktiBayar(false)}
        cabang={activeCabang}
        items={manifesRows.map((r) => ({
          no_resi: String(r.resi || ''),
          pengirim: String(r.pengirim || ''),
          penerima: String(r.penerima || ''),
          coly: Number(r.coly ?? r.koli ?? 0),
          kg: Number(r.kg ?? 0),
          m3: Number(r.m3 ?? 0),
          tujuan_nom: Number(r.tujuan ?? r.tujuanNominal ?? r.tujuanNom ?? 0),
          cabang: activeCabang,
        }))}
      />
    </>
  );
}