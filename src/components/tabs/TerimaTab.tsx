'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BuktiBayarThermalModal from '@/components/BuktiBayarThermalModal';
import { parseDecimal } from '@/lib/business-rules';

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
  const [manifesOverrides, setManifesOverrides] = useState<
    Record<
      number,
      {
        tglMasuk?: string;
        resi?: string;
        pengirim?: string;
        penerima?: string;
        tuj?: string;
        coly?: string;
        kg?: string;
        m3?: string;
        tunai?: string;
        tujuan?: string;
        va?: string;
        ket?: string;
      }
    >
  >({});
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
        const ov = manifesOverrides[idx] || {};

        const tglMasuk = ov.tglMasuk !== undefined ? ov.tglMasuk : c[offset + 2] || '';
        const pengirim = (ov.pengirim !== undefined ? ov.pengirim : c[offset + 3] || '').toUpperCase();
        const resi = (ov.resi !== undefined ? ov.resi : c[offset + 4] || '').toUpperCase();
        const penerima = (ov.penerima !== undefined ? ov.penerima : c[offset + 5] || '').toUpperCase();
        const tuj = (ov.tuj !== undefined ? ov.tuj : c[offset + 6] || '').toUpperCase();

        const rawColy = ov.coly !== undefined ? ov.coly : c[offset + 7] ?? '';
        const rawKg = ov.kg !== undefined ? ov.kg : c[offset + 8] ?? '';
        const rawM3 = ov.m3 !== undefined ? ov.m3 : c[offset + 9] ?? '';
        const rawTunai = ov.tunai !== undefined ? ov.tunai : c[offset + 10] ?? '';
        const rawTujuan = ov.tujuan !== undefined ? ov.tujuan : c[offset + 11] ?? '';
        const rawVa = ov.va !== undefined ? ov.va : c[offset + 12] ?? '';

        const numColy = parseNum(rawColy);
        const numKg = parseDecimal(rawKg);
        const numM3 = parseDecimal(rawM3);
        const numTunai = parseNum(rawTunai);
        const numTujuan = parseNum(rawTujuan);
        const numVa = parseNum(rawVa);

        // Hilangkan kode cabang asal seperti 002SPK / 002BSA dari kolom keterangan
        const rawKet = ov.ket !== undefined ? ov.ket : c[offset + 13] || '';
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
  }, [rawPasteManifes, activeCabang, existingResis, CABANG_LIST, parseNum, manifesOverrides]);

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
      setManifesOverrides({});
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
            onChange={(e) => { setRawPasteManifes(e.target.value); setManifesOverrides({}); }}
            placeholder="Tempel (Ctrl+V) baris dari Excel/Spreadsheet di sini..."
            className="w-full p-2 border border-slate-300 rounded font-mono text-[11px]"
          />

          {/* PRATINJAU VALIDASI ANTI-KOSONG & ANTI-DOBEL */}
          {parsedManifes.length > 0 && (
            <div className="overflow-auto max-h-56 border border-slate-200 rounded">
              <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                <thead className="bg-slate-800 text-white sticky top-0 z-10">
                  <tr>
                    <th className="p-1.5 text-center">Brs</th>
                    <th className="p-1.5 text-left">Status Validasi</th>
                    <th className="p-1.5 text-left">Tgl Masuk *</th>
                    <th className="p-1.5 text-left">No. Resi *</th>
                    <th className="p-1.5 text-left">Pengirim *</th>
                    <th className="p-1.5 text-left">Penerima *</th>
                    <th className="p-1.5 text-left">Tujuan *</th>
                    <th className="p-1.5 text-right">Coly *</th>
                    <th className="p-1.5 text-right">Kg</th>
                    <th className="p-1.5 text-right">M3</th>
                    <th className="p-1.5 text-right">Tunai</th>
                    <th className="p-1.5 text-right">Tujuan COD</th>
                    <th className="p-1.5 text-right">VA</th>
                    <th className="p-1.5 text-left">Ket</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {parsedManifes.map((p) => {
                    const updateRow = (patch: Partial<(typeof manifesOverrides)[number]>) =>
                      setManifesOverrides((prev) => ({
                        ...prev,
                        [p.rowNum - 1]: { ...prev[p.rowNum - 1], ...patch },
                      }));

                    return (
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
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.tglMasuk}
                            onChange={(e) => updateRow({ tglMasuk: e.target.value })}
                            className="w-20 px-1 py-0.5 border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.resi}
                            onChange={(e) => updateRow({ resi: e.target.value })}
                            className="w-32 px-1 py-0.5 border border-slate-300 rounded bg-white font-bold text-[11px] uppercase"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.pengirim}
                            onChange={(e) => updateRow({ pengirim: e.target.value })}
                            className="w-28 px-1 py-0.5 border border-slate-300 rounded bg-white text-[11px] uppercase"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.penerima}
                            onChange={(e) => updateRow({ penerima: e.target.value })}
                            className="w-28 px-1 py-0.5 border border-slate-300 rounded bg-white text-[11px] uppercase"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.tuj}
                            onChange={(e) => updateRow({ tuj: e.target.value })}
                            className="w-20 px-1 py-0.5 border border-slate-300 rounded bg-white text-[11px] uppercase"
                          />
                        </td>
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.coly}
                            onChange={(e) => updateRow({ coly: e.target.value })}
                            className="w-12 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.kg}
                            onChange={(e) => updateRow({ kg: e.target.value })}
                            className="w-14 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.m3}
                            onChange={(e) => updateRow({ m3: e.target.value })}
                            className="w-14 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.tunai}
                            onChange={(e) => updateRow({ tunai: e.target.value })}
                            className="w-20 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.tujuan}
                            onChange={(e) => updateRow({ tujuan: e.target.value })}
                            className="w-20 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.va}
                            onChange={(e) => updateRow({ va: e.target.value })}
                            className="w-20 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.ket}
                            onChange={(e) => updateRow({ ket: e.target.value })}
                            placeholder="Ket..."
                            className="w-24 px-1 py-0.5 border border-slate-300 rounded bg-white text-[11px]"
                          />
                        </td>
                      </tr>
                    );
                  })}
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

      <div className="bg-sky-100 flex-1 flex flex-col min-h-0">
        {/* HEADER + TOMBOL AKSI + RINGKASAN SATU BARIS (SENADA DENGAN DASHBOARD) */}
        <div>
          {/* Baris 1: Judul, Selector Cabang, Pencarian & Tombol */}
          <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700">
            <div className="flex items-center gap-2">
              <h2 className="font-extrabold text-sm tracking-tight text-white">
                ⏳ Waiting List Barang Terima —{' '}
                <span className="text-amber-300">{activeCabang}</span>{' '}
                <span className="text-sky-200 font-bold text-xs">
                  ({filteredManifes.length} Resi)
                </span>
              </h2>
              <span className="hidden xl:inline text-[11px] text-sky-200/80">
                • Urutan masuk terlama di atas
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="bg-white/95 text-slate-900 rounded-lg px-0.5 py-0.5 shadow-xs">
                {CabangSelectorCompact}
              </div>
              <input
                type="text"
                value={searchManifes}
                onChange={(e) => setSearchManifes(e.target.value)}
                placeholder="Cari resi / penerima / pengirim..."
                className="px-2.5 py-1.5 text-[11px] bg-white text-slate-900 placeholder:text-slate-400 border border-white/20 rounded-lg w-52 focus:outline-none focus:ring-1 focus:ring-amber-300"
              />
              <button
                onClick={() => setOpenPasteManifes((v) => !v)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
              >
                {openPasteManifes ? '✕ Tutup Form Paste' : '📦 + Input / Paste'}
              </button>
              <button
                type="button"
                onClick={() => setOpenBuktiBayar(true)}
                className="px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white border border-white/25 text-[11px] font-bold rounded-lg cursor-pointer transition"
              >
                🧾 Bukti Bayar
              </button>
              <button
                onClick={loadManifes}
                className="bg-sky-600 hover:bg-sky-500 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
              >
                🔄 Muat Ulang
              </button>
            </div>
          </div>

          {/* Baris 2: Strip Ringkasan Rapat (Biru Muda) */}
          <div className="px-4 py-1.5 bg-sky-100 text-slate-800 border-b border-sky-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
            <div>
              <span className="text-slate-600 font-semibold">Waiting:</span>{' '}
              <strong className="text-blue-950 font-black">
                {filteredManifes.length} Resi / {totalColy} Coly
              </strong>
            </div>
            <div>
              <span className="text-slate-600 font-semibold">Berat/Vol:</span>{' '}
              <strong className="text-sky-900 font-black">
                {totalKg.toLocaleString('id-ID')} Kg • {totalM3.toLocaleString('id-ID')} M3
              </strong>
            </div>
            <div>
              <span className="text-slate-600 font-semibold">COD:</span>{' '}
              <strong className="text-purple-800 font-black">{fmtRp(totalTujuan)}</strong>
            </div>
            <div>
              <span className="text-rose-700 font-semibold">≥ 4 Hari:</span>{' '}
              <strong className="text-rose-700 font-black">
                {resiLebih4Hari} Resi ({fmtRp(omsetLebih4Hari)})
              </strong>
            </div>
            <div
              title={`Tunai: ${fmtRp(totalTunai)} | Tujuan: ${fmtRp(totalTujuan)} | VA: ${fmtRp(totalVa)}`}
            >
              <span className="text-emerald-800 font-semibold">Total Omset:</span>{' '}
              <strong className="text-emerald-700 font-black">{fmtRp(totalOmsetWaitingList)}</strong>
              <span className="hidden 2xl:inline text-[10px] text-slate-600 ml-1.5">
                (Tunai {fmtRp(totalTunai)} • Tuj {fmtRp(totalTujuan)} • VA {fmtRp(totalVa)})
              </span>
            </div>
          </div>
        </div>

        {/* TABEL WAITING LIST (MENYATU PENUH TANPA JARAK/KARTU) */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="overflow-auto bg-white flex-1 max-h-[calc(100vh-100px)]">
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