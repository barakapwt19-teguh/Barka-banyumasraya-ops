'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';

interface KirimTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  fmtRp: (n: number) => string;
  parseNum: (val: unknown) => number;
  notify: (msg: string, type?: 'ok' | 'err') => void;
  setEditKirimItem: (item: any | null) => void;
  reloadTrigger?: number;
}

export default function KirimTab({
  activeCabang,
  CabangSelectorCompact,
  fmtRp,
  parseNum,
  notify,
  setEditKirimItem,
  reloadTrigger = 0,
}: KirimTabProps) {
  const [kirimRows, setKirimRows] = useState<any[]>([]);
  const [kirimSummary, setKirimSummary] = useState<any>({
    totalResi: 0,
    totalColy: 0,
    totalKg: 0,
    totalM3: 0,
    totalTunaiLunas: 0,
    totalTunaiTagihan: 0,
    totalTunaiTransfer: 0,
    totalTujuan: 0,
    totalVa: 0,
  });
  const [loadingKirim, setLoadingKirim] = useState(false);
  const [openPasteKirim, setOpenPasteKirim] = useState(false);
  const [rawPasteKirim, setRawPasteKirim] = useState('');
  const [kirimOverrides, setKirimOverrides] = useState<
    Record<
      number,
      {
        tglBrg?: string;
        resi?: string;
        pengirim?: string;
        penerima?: string;
        tujuan?: string;
        partai?: string;
        kg?: string;
        m3?: string;
        tunai?: string;
        tujuanNom?: string;
        va?: string;
        bayar?: string;
        ket?: string;
      }
    >
  >({});

  // Filter & Paginasi Barang Kirim
  const [kirimStartDate, setKirimStartDate] = useState('');
  const [kirimEndDate, setKirimEndDate] = useState('');
  const [kirimSearch, setKirimSearch] = useState('');
  const [kirimPage, setKirimPage] = useState(1);
  const [kirimPageSize, setKirimPageSize] = useState(50);
  const [kirimPagination, setKirimPagination] = useState({
    page: 1,
    pageSize: 50,
    totalRows: 0,
    totalPages: 1,
  });

  const loadKirim = useCallback(async () => {
    setLoadingKirim(true);
    try {
      const params = new URLSearchParams({
        cabang: activeCabang,
        page: String(kirimPage),
        pageSize: String(kirimPageSize),
      });
      if (kirimStartDate) params.set('startDate', kirimStartDate);
      if (kirimEndDate) params.set('endDate', kirimEndDate);
      if (kirimSearch.trim()) params.set('q', kirimSearch.trim());

      const res = await fetch(`/api/barang-kirim?${params.toString()}`);
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (res.ok && data.ok) {
        setKirimRows(data.rows || []);
        if (data.summary) setKirimSummary(data.summary);
        if (data.pagination) setKirimPagination(data.pagination);
      }
    } catch (err) {
      console.error('loadKirim error:', err);
    } finally {
      setLoadingKirim(false);
    }
  }, [activeCabang, kirimStartDate, kirimEndDate, kirimSearch, kirimPage, kirimPageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadKirim();
    }, kirimSearch ? 300 : 0);
    return () => clearTimeout(timer);
  }, [loadKirim, reloadTrigger, kirimSearch]);

  const parsedKirim = useMemo(() => {
    const existingKirimResis = new Set(kirimRows.map((r) => String(r.resi || '').toUpperCase()));
    const seenInPaste = new Set<string>();
    const validMethods = ['LUNAS', 'TAGIHAN', 'TRANSFER'];

    return rawPasteKirim
      .split(/\r?\n/)
      .map((l) => l.replace(/\r$/, ''))
      .filter((l) => l.trim().length > 0)
      .map((line, idx) => {
        const c = line.split('\t').map((x) => x.trim());
        const ov = kirimOverrides[idx] || {};

        const tglBrg = ov.tglBrg !== undefined ? ov.tglBrg : c[0] || '';
        const tglBrkt = c[1] || tglBrg;
        const pengirim = (ov.pengirim !== undefined ? ov.pengirim : c[2] || '').toUpperCase();
        const resi = (ov.resi !== undefined ? ov.resi : c[3] || '').toUpperCase();
        const penerima = (ov.penerima !== undefined ? ov.penerima : c[4] || '').toUpperCase();
        const tujuan = (ov.tujuan !== undefined ? ov.tujuan : c[5] || '').toUpperCase().replace(/^\d{3}/, '');
        const partai = ov.partai !== undefined ? ov.partai : c[6] || '0';
        const kg = ov.kg !== undefined ? ov.kg : c[7] || '0';
        const m3 = ov.m3 !== undefined ? ov.m3 : c[8] || '0';
        const tunai = ov.tunai !== undefined ? ov.tunai : c[9] || '0';
        const tujuanNom = ov.tujuanNom !== undefined ? ov.tujuanNom : c[10] || '0';
        const va = ov.va !== undefined ? ov.va : c[11] || '0';
        const bayar = (ov.bayar !== undefined ? ov.bayar : c[12] || '').toUpperCase();
        const ket = ov.ket !== undefined ? ov.ket : c[14] || '';

        const numPartai = parseNum(partai);
        const numKg = Number(String(kg).replace(/\./g, '').replace(',', '.')) || 0;
        const numM3 = Number(String(m3).replace(/\./g, '').replace(',', '.')) || 0;
        const numTunai = parseNum(tunai);
        const numTujuan = parseNum(tujuanNom);
        const numVa = parseNum(va);

        const errors: string[] = [];
        if (!tglBrg) errors.push('Tgl Barang kosong');
        if (!resi) errors.push('No. Resi kosong');
        if (!pengirim) errors.push('Pengirim kosong');
        if (!penerima) errors.push('Penerima kosong');
        if (!tujuan) errors.push('Tujuan kosong');
        if (numPartai <= 0) errors.push('Partai kosong');
        if (numKg <= 0 && numM3 <= 0) errors.push('Kg/M3 kosong');
        if (numTunai <= 0 && numTujuan <= 0 && numVa <= 0) {
          errors.push('Tunai/Tujuan/VA kosong');
        }
        if (numTunai > 0 && !validMethods.includes(bayar)) {
          errors.push('Tunai wajib pilih Bayar (LUNAS/TAGIHAN/TRANSFER)');
        }
        if (resi) {
          if (existingKirimResis.has(resi)) errors.push('Resi sudah ada');
          else if (seenInPaste.has(resi)) errors.push('Dobel di Paste');
          seenInPaste.add(resi);
        }

        return {
          rowNum: idx + 1,
          tglBrg,
          tglBrkt,
          pengirim,
          resi,
          penerima,
          tujuan,
          partai,
          kg,
          m3,
          tunai,
          tujuanNom,
          va,
          numTunai,
          bayar,
          ket,
          isValid: errors.length === 0,
          errorMsg: errors.join(', '),
        };
      });
  }, [rawPasteKirim, kirimRows, kirimOverrides, parseNum]);

  async function simpanKirim() {
    if (parsedKirim.length === 0) return notify('Tempel data barang kirim terlebih dahulu.', 'err');
    if (parsedKirim.some((p) => !p.isValid)) {
      return notify(
        'Masih ada baris yang belum valid atau dobel. Perbaiki dulu di tabel preview.',
        'err'
      );
    }
    setLoadingKirim(true);
    try {
      const res = await fetch('/api/barang-kirim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cabang: activeCabang, items: parsedKirim }),
      });
      const data = await res.json();
      if (data.ok) {
        notify(
          data.message || `Berhasil menyimpan ${data.inserted || parsedKirim.length} resi Barang Kirim.`
        );
        setRawPasteKirim('');
        setKirimOverrides({});
        setOpenPasteKirim(false);
        loadKirim();
      } else {
        notify(data.error || 'Gagal menyimpan barang kirim', 'err');
      }
    } catch {
      notify('Terjadi kesalahan jaringan saat menyimpan barang kirim.', 'err');
    } finally {
      setLoadingKirim(false);
    }
  }

  const totalOmsetKirim =
    kirimSummary.totalOmsetKirim ??
    Number(kirimSummary.totalTunaiLunas || 0) +
      Number(kirimSummary.totalTunaiTagihan || 0) +
      Number(kirimSummary.totalTunaiTransfer || 0) +
      Number(kirimSummary.totalTujuan || 0) +
      Number(kirimSummary.totalVa || 0);

  return (
    <div className="bg-sky-100 flex-1 flex flex-col min-h-0 h-full overflow-hidden">
      {/* HEADER + FILTER + RINGKASAN SATU BARIS (SENADA DENGAN DASHBOARD & TERIMA) */}
      <div className="shrink-0">
        {/* Baris 1: Judul, Filter Tanggal, Pencarian & Tombol */}
        <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700">
          <h2 className="font-extrabold text-sm tracking-tight text-white">
            📤 Data Barang Kirim —{' '}
            <span className="text-amber-300">{activeCabang}</span>{' '}
            <span className="text-sky-200 font-bold text-xs">
              ({Number(kirimSummary.totalResi || 0).toLocaleString('id-ID')} Resi)
            </span>
          </h2>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className="bg-white/95 text-slate-900 rounded-lg px-0.5 py-0.5 shadow-xs">
              {CabangSelectorCompact}
            </div>

            <div className="flex items-center gap-1 bg-white/95 text-slate-900 rounded-lg px-2 py-1 shadow-xs">
              <span className="text-slate-500 font-semibold">Dari:</span>
              <input
                type="date"
                value={kirimStartDate}
                onChange={(e) => {
                  setKirimStartDate(e.target.value);
                  setKirimPage(1);
                }}
                className="bg-transparent font-bold text-slate-800 focus:outline-none"
              />
              <span className="text-slate-400">s/d</span>
              <input
                type="date"
                value={kirimEndDate}
                onChange={(e) => {
                  setKirimEndDate(e.target.value);
                  setKirimPage(1);
                }}
                className="bg-transparent font-bold text-slate-800 focus:outline-none"
              />
            </div>

            <input
              type="text"
              value={kirimSearch}
              onChange={(e) => {
                setKirimSearch(e.target.value);
                setKirimPage(1);
              }}
              placeholder="Cari resi / pengirim / penerima / tujuan..."
              className="px-2.5 py-1.5 text-[11px] bg-white text-slate-900 placeholder:text-slate-400 border border-white/20 rounded-lg w-52 focus:outline-none focus:ring-1 focus:ring-amber-300"
            />

            {(kirimStartDate || kirimEndDate || kirimSearch) && (
              <button
                type="button"
                onClick={() => {
                  setKirimStartDate('');
                  setKirimEndDate('');
                  setKirimSearch('');
                  setKirimPage(1);
                }}
                className="px-2 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-bold text-[10px] cursor-pointer transition"
              >
                ✕ Reset
              </button>
            )}

            <button
              onClick={() => setOpenPasteKirim((v) => !v)}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
            >
              {openPasteKirim ? '✕ Tutup Form Paste' : '📤 + Input / Paste'}
            </button>
            <button
              onClick={loadKirim}
              className="bg-sky-600 hover:bg-sky-500 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
            >
              🔄 Muat Ulang
            </button>
          </div>
        </div>

        {/* Baris 2: Strip Ringkasan Rapat (Biru Muda) */}
        <div className="px-4 py-1.5 bg-sky-100 text-slate-800 border-b border-sky-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <div>
            <span className="text-slate-600 font-semibold">Total:</span>{' '}
            <strong className="text-blue-950 font-black">
              {Number(kirimSummary.totalResi || 0).toLocaleString('id-ID')} Resi /{' '}
              {Number(kirimSummary.totalColy || 0).toLocaleString('id-ID')} Coly
            </strong>
            <span className="text-slate-500 ml-1">
              ({Number(kirimSummary.totalKg || 0).toLocaleString('id-ID')} Kg •{' '}
              {Number(kirimSummary.totalM3 || 0).toLocaleString('id-ID')} M3)
            </span>
          </div>
          <div>
            <span className="text-teal-800 font-semibold">Omset Kirim:</span>{' '}
            <strong className="text-teal-800 font-black">{fmtRp(totalOmsetKirim)}</strong>
          </div>
          <div>
            <span className="text-emerald-800 font-semibold">Lunas:</span>{' '}
            <strong className="text-emerald-700 font-black">
              {fmtRp(kirimSummary.totalTunaiLunas)}
            </strong>
          </div>
          <div>
            <span className="text-amber-800 font-semibold">Tagihan:</span>{' '}
            <strong className="text-amber-700 font-black">
              {fmtRp(kirimSummary.totalTunaiTagihan)}
            </strong>
          </div>
          <div>
            <span className="text-sky-800 font-semibold">Transfer:</span>{' '}
            <strong className="text-sky-700 font-black">
              {fmtRp(kirimSummary.totalTunaiTransfer)}
            </strong>
          </div>
          <div>
            <span className="text-purple-800 font-semibold">COD:</span>{' '}
            <strong className="text-purple-700 font-black">
              {fmtRp(kirimSummary.totalTujuan)}
            </strong>
          </div>
          <div>
            <span className="text-indigo-800 font-semibold">VA:</span>{' '}
            <strong className="text-indigo-700 font-black">{fmtRp(kirimSummary.totalVa)}</strong>
          </div>
        </div>
      </div>

      {/* Area Scrollable: Form Paste + Pratinjau + Tabel Data Barang Kirim (MENYATU PENUH) */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-white flex flex-col">
        {openPasteKirim && (
          <div className="p-3 bg-slate-50 border-b border-slate-300 space-y-2 shrink-0">
            <p className="text-[11px] text-slate-600">
              Urutan 14 kolom Excel:{' '}
              <code>
                Tgl Brg | Tgl Brkt | Pengirim | No Resi | Penerima | Tujuan | Partai | Kg | M3 | Tunai | Tujuan Nom | VA | Bayar | Ket
              </code>
            </p>
            <textarea
              rows={4}
              value={rawPasteKirim}
              onChange={(e) => {
                const val = e.target.value;
                setRawPasteKirim(val);
                if (!val.trim()) setKirimOverrides({});
                setKirimOverrides({});
              }}
              placeholder="Tempel (Ctrl+V) baris barang kirim dari Excel di sini..."
              className="w-full p-2 border border-slate-300 rounded font-mono text-[11px] bg-white"
            />

            {parsedKirim.length > 0 && (() => {
              const invalidKirimCount = parsedKirim.filter((p) => !p.isValid).length;
              const hasInvalidKirim = invalidKirimCount > 0;
              const sumPartai = parsedKirim.reduce((s, p) => s + parseNum(p.partai), 0);
              const sumTunai = parsedKirim.reduce((s, p) => s + parseNum(p.tunai), 0);
              const sumTujuan = parsedKirim.reduce((s, p) => s + parseNum(p.tujuanNom), 0);
              const sumVa = parsedKirim.reduce((s, p) => s + parseNum(p.va), 0);

              return (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center gap-3 px-3 py-2 bg-sky-100/80 border border-sky-300 rounded text-[11px] text-slate-800">
                    <span className="font-extrabold text-sky-950">📊 Kroscek Hasil Paste:</span>
                    <span>
                      Total Resi: <b>{parsedKirim.length}</b>
                    </span>
                    <span>
                      Partai: <b>{sumPartai}</b>
                    </span>
                    <span>
                      Tunai: <b className="text-emerald-800">{fmtRp(sumTunai)}</b>
                    </span>
                    <span>
                      Tujuan: <b className="text-purple-800">{fmtRp(sumTujuan)}</b>
                    </span>
                    <span>
                      VA: <b className="text-indigo-800">{fmtRp(sumVa)}</b>
                    </span>
                  </div>

                  <div className="max-h-72 overflow-y-auto overflow-x-auto border border-slate-300 rounded bg-white">
                    <table className="w-full text-[10px] leading-tight border-collapse">
                      <thead className="bg-slate-800 text-white sticky top-0 z-10">
                        <tr>
                          <th className="px-1 py-1.5 text-center whitespace-nowrap">Brs</th>
                          <th className="px-1 py-1.5 text-left whitespace-nowrap">Status</th>
                          <th className="px-1 py-1.5 text-left whitespace-nowrap">Tgl</th>
                          <th className="px-1 py-1.5 text-left whitespace-nowrap">No. Resi</th>
                          <th className="px-1 py-1.5 text-left">Pengirim</th>
                          <th className="px-1 py-1.5 text-left">Penerima</th>
                          <th className="px-1 py-1.5 text-center whitespace-nowrap">Tuj</th>
                          <th className="px-1 py-1.5 text-center whitespace-nowrap">Coly</th>
                          <th className="px-1 py-1.5 text-right whitespace-nowrap">Kg</th>
                          <th className="px-1 py-1.5 text-right whitespace-nowrap">M3</th>
                          <th className="px-1 py-1.5 text-right whitespace-nowrap">Tunai</th>
                          <th className="px-1 py-1.5 text-right whitespace-nowrap">Tujuan</th>
                          <th className="px-1 py-1.5 text-right whitespace-nowrap">VA</th>
                          <th className="px-1 py-1.5 text-center whitespace-nowrap">Bayar</th>
                          <th className="px-1 py-1.5 text-left whitespace-nowrap">Ket</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {parsedKirim.map((p) => {
                          const updateRow = (patch: Partial<(typeof kirimOverrides)[number]>) =>
                            setKirimOverrides((prev) => ({
                              ...prev,
                              [p.rowNum - 1]: { ...prev[p.rowNum - 1], ...patch },
                            }));

                          return (
                            <tr
                              key={p.rowNum}
                              className={p.isValid ? 'bg-white hover:bg-slate-50' : 'bg-rose-50 text-rose-900'}
                            >
                              <td className="px-1 py-1 text-center font-bold whitespace-nowrap">{p.rowNum}</td>
                              <td
                                className="px-1 py-1 font-bold max-w-[125px] truncate"
                                title={p.isValid ? 'SIAP' : p.errorMsg}
                              >
                                {p.isValid ? (
                                  <span className="text-emerald-700">✅ SIAP</span>
                                ) : (
                                  <span className="text-rose-700">❌ {p.errorMsg}</span>
                                )}
                              </td>
                              <td className="px-1 py-1 whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.tglBrg}
                                  onChange={(e) => updateRow({ tglBrg: e.target.value })}
                                  className="w-16 px-1 py-0.5 border border-slate-300 rounded bg-white text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1 whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.resi}
                                  onChange={(e) => updateRow({ resi: e.target.value })}
                                  className="w-28 px-1 py-0.5 border border-slate-300 rounded bg-white font-bold text-blue-900 text-[10px] uppercase"
                                />
                              </td>
                              <td className="px-1 py-1 whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.pengirim}
                                  onChange={(e) => updateRow({ pengirim: e.target.value })}
                                  className="w-24 px-1 py-0.5 border border-slate-300 rounded bg-white text-[10px] uppercase"
                                />
                              </td>
                              <td className="px-1 py-1 whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.penerima}
                                  onChange={(e) => updateRow({ penerima: e.target.value })}
                                  className="w-24 px-1 py-0.5 border border-slate-300 rounded bg-white text-[10px] uppercase"
                                />
                              </td>
                              <td className="px-1 py-1 text-center whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.tujuan}
                                  onChange={(e) => updateRow({ tujuan: e.target.value })}
                                  className="w-14 px-1 py-0.5 text-center border border-slate-300 rounded bg-white text-[10px] uppercase font-semibold"
                                />
                              </td>
                              <td className="px-1 py-1 text-center whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.partai}
                                  onChange={(e) => updateRow({ partai: e.target.value })}
                                  className="w-10 px-1 py-0.5 text-center border border-slate-300 rounded bg-white text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1 text-right whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.kg}
                                  onChange={(e) => updateRow({ kg: e.target.value })}
                                  className="w-12 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1 text-right whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.m3}
                                  onChange={(e) => updateRow({ m3: e.target.value })}
                                  className="w-12 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1 text-right whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.tunai}
                                  onChange={(e) => updateRow({ tunai: e.target.value })}
                                  className="w-16 px-1 py-0.5 text-right border border-slate-300 rounded bg-white font-semibold text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1 text-right whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.tujuanNom}
                                  onChange={(e) => updateRow({ tujuanNom: e.target.value })}
                                  className="w-16 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1 text-right whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.va}
                                  onChange={(e) => updateRow({ va: e.target.value })}
                                  className="w-16 px-1 py-0.5 text-right border border-slate-300 rounded bg-white text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1 text-center whitespace-nowrap">
                                <select
                                  value={p.bayar}
                                  onChange={(e) => updateRow({ bayar: e.target.value })}
                                  className={`px-0.5 py-0.5 border rounded text-[10px] font-bold focus:outline-none ${
                                    p.numTunai > 0 && !p.bayar
                                      ? 'border-rose-500 bg-rose-100 text-rose-900'
                                      : 'border-slate-300 bg-white text-slate-800'
                                  }`}
                                >
                                  <option value="">{p.numTunai > 0 ? '-- WAJIB --' : '-'}</option>
                                  <option value="LUNAS">LUNAS</option>
                                  <option value="TAGIHAN">TAGIHAN</option>
                                  <option value="TRANSFER">TRANSFER</option>
                                </select>
                              </td>
                              <td className="px-1 py-1 whitespace-nowrap">
                                <input
                                  type="text"
                                  value={p.ket}
                                  onChange={(e) => updateRow({ ket: e.target.value })}
                                  placeholder="Ket..."
                                  className="w-20 px-1 py-0.5 border border-slate-300 rounded bg-white text-[10px] text-slate-800 focus:outline-none focus:border-sky-600"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap justify-between items-center gap-2 pt-1">
                    <div className="text-xs font-bold">
                      {hasInvalidKirim ? (
                        <span className="text-rose-700">
                          ⛔ Ditemukan {invalidKirimCount} baris belum valid/dobel. Perbaiki dulu sebelum menyimpan.
                        </span>
                      ) : (
                        <span className="text-emerald-700">
                          ✅ Siap simpan {parsedKirim.length} resi Barang Kirim
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={hasInvalidKirim || loadingKirim}
                      onClick={simpanKirim}
                      className={`text-white font-bold px-4 py-1.5 rounded text-xs shadow cursor-pointer ${
                        hasInvalidKirim || loadingKirim
                          ? 'bg-slate-400 cursor-not-allowed'
                          : 'bg-emerald-700 hover:bg-emerald-800'
                      }`}
                    >
                      {loadingKirim
                        ? 'Menyimpan...'
                        : hasInvalidKirim
                        ? '🔒 Tombol Simpan Terkunci'
                        : `💾 Simpan Barang Kirim (${parsedKirim.length} Resi)`}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Tabel Data Barang Kirim Tersimpan (Edge-to-Edge) */}
        <div className="overflow-x-auto w-full flex-1">
          <table className="w-full text-[11px] leading-tight border-collapse whitespace-nowrap">
            <thead className="bg-sky-800 text-white sticky top-0 z-10">
              <tr>
                <th className="py-1.5 px-1.5 text-left">Tgl Barang</th>
                <th className="py-1.5 px-1.5 text-left">No. Resi</th>
                <th className="py-1.5 px-1.5 text-left max-w-[130px]">Pengirim</th>
                <th className="py-1.5 px-1.5 text-left max-w-[140px]">Penerima</th>
                <th className="py-1.5 px-1 text-center">Tjn</th>
                <th className="py-1.5 px-1 text-center">Coly</th>
                <th className="py-1.5 px-1 text-right">Kg</th>
                <th className="py-1.5 px-1 text-right">M3</th>
                <th className="py-1.5 px-1.5 text-right bg-teal-900/70">Fee Kirim</th>
                <th className="py-1.5 px-1.5 text-right">Tunai</th>
                <th className="py-1.5 px-1.5 text-right">Tujuan</th>
                <th className="py-1.5 px-1.5 text-right">VA</th>
                <th className="py-1.5 px-1 text-center">Bayar</th>
                <th className="py-1.5 px-1.5 text-left max-w-[110px]">Ket</th>
                <th className="py-1.5 px-1 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingKirim ? (
                <tr>
                  <td colSpan={15} className="p-4 text-center text-slate-500">
                    Memuat data barang kirim...
                  </td>
                </tr>
              ) : kirimRows.length === 0 ? (
                <tr>
                  <td colSpan={15} className="p-4 text-center text-slate-500">
                    Belum ada data barang kirim pada filter tersebut.
                  </td>
                </tr>
              ) : (
                kirimRows.map((r) => {
                  const ketText = r.keterangan || r.ket || '-';
                  return (
                    <tr key={r.id} className="hover:bg-sky-50/70">
                      <td className="py-1 px-1.5 font-medium">
                        {r.tglBarang || r.tglBerangkat || '-'}
                      </td>
                      <td className="py-1 px-1.5 font-bold text-blue-900">{r.resi}</td>
                      <td title={r.pengirim} className="py-1 px-1.5 max-w-[130px] truncate">
                        {r.pengirim}
                      </td>
                      <td title={r.penerima} className="py-1 px-1.5 max-w-[140px] truncate">
                        {r.penerima}
                      </td>
                      <td className="py-1 px-1 text-center font-semibold">{r.tujuan}</td>
                      <td className="py-1 px-1 text-center">{r.coly ?? r.partai}</td>
                      <td className="py-1 px-1 text-right">{r.kg}</td>
                      <td className="py-1 px-1 text-right">{r.m3}</td>
                      <td className="py-1 px-1.5 text-right font-bold text-teal-800 bg-teal-50/40">
                        {fmtRp(
                          r.feeKirim ??
                            Math.round(((Number(r.kg) || 0) + (Number(r.m3) || 0) * 250) * 2350 * 0.15)
                        )}
                      </td>
                      <td className="py-1 px-1.5 text-right font-semibold">{fmtRp(r.tunai)}</td>
                      <td className="py-1 px-1.5 text-right">{fmtRp(r.tujuanNom)}</td>
                      <td className="py-1 px-1.5 text-right">{fmtRp(r.va)}</td>
                      <td className="py-1 px-1 text-center">
                        {r.bayar ? (
                          <span
                            className={`px-1 py-0.5 rounded text-[9px] font-bold ${
                              r.bayar === 'LUNAS'
                                ? 'bg-emerald-100 text-emerald-800'
                                : r.bayar === 'TAGIHAN'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {r.bayar}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td
                        title={ketText}
                        className="py-1 px-1.5 max-w-[110px] truncate text-slate-600"
                      >
                        {ketText}
                      </td>
                      <td className="py-1 px-1 text-center">
                        <button
                          type="button"
                          onClick={() => setEditKirimItem({ ...r })}
                          className="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[10px] cursor-pointer"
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

      {/* Bar Paginasi Barang Kirim */}
      <div className="px-4 py-1.5 bg-sky-100 border-t border-sky-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="text-slate-700">
          Menampilkan{' '}
          <b>
            {kirimPagination.totalRows === 0
              ? 0
              : (kirimPagination.page - 1) * kirimPagination.pageSize + 1}
            –
            {Math.min(kirimPagination.page * kirimPagination.pageSize, kirimPagination.totalRows)}
          </b>{' '}
          dari <b>{kirimPagination.totalRows.toLocaleString('id-ID')}</b> resi
        </div>

        <div className="flex items-center gap-2">
          <select
            value={kirimPageSize}
            onChange={(e) => {
              setKirimPageSize(Number(e.target.value));
              setKirimPage(1);
            }}
            className="px-2 py-1 border border-sky-300 rounded bg-white font-bold text-slate-700"
          >
            <option value={50}>50 / hal</option>
            <option value={100}>100 / hal</option>
            <option value={200}>200 / hal</option>
          </select>

          <button
            type="button"
            disabled={kirimPagination.page <= 1}
            onClick={() => setKirimPage((p) => Math.max(1, p - 1))}
            className="px-2.5 py-1 border border-sky-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
          >
            ‹ Sebelumnya
          </button>
          <span className="font-bold text-slate-800">
            Hal {kirimPagination.page} / {kirimPagination.totalPages}
          </span>
          <button
            type="button"
            disabled={kirimPagination.page >= kirimPagination.totalPages}
            onClick={() => setKirimPage((p) => Math.min(kirimPagination.totalPages, p + 1))}
            className="px-2.5 py-1 border border-sky-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
          >
            Berikutnya ›
          </button>
        </div>
      </div>
    </div>
  );
}