'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';

interface TagihanTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  fmtRp: (n: number) => string;
  onOpenLunas: (item: any) => void;
  reloadTrigger?: number;
}

export default function TagihanTab({
  activeCabang,
  CabangSelectorCompact,
  fmtRp,
  onOpenLunas,
  reloadTrigger = 0,
}: TagihanTabProps) {
  const [tagihanData, setTagihanData] = useState<{
    summary: {
      tagihanDistribusiBelumLunas: number;
      tagihanKirimBelumLunas: number;
      totalTagihanBelumLunas: number;
      totalSudahLunas: number;
    };
    distribusiRows: any[];
    kirimRows: any[];
  }>({
    summary: {
      tagihanDistribusiBelumLunas: 0,
      tagihanKirimBelumLunas: 0,
      totalTagihanBelumLunas: 0,
      totalSudahLunas: 0,
    },
    distribusiRows: [],
    kirimRows: [],
  });
  const [loadingTagihan, setLoadingTagihan] = useState(false);
  const [tagihanSubTab, setTagihanSubTab] = useState<'DISTRIBUSI' | 'KIRIM'>('DISTRIBUSI');
  const [filterStatusTagihan, setFilterStatusTagihan] = useState('ALL');
  const [searchTagihan, setSearchTagihan] = useState('');

  const loadTagihan = useCallback(async () => {
    setLoadingTagihan(true);
    try {
      const res = await fetch(`/api/tagihan?cabang=${encodeURIComponent(activeCabang)}`);
      const data = await res.json();
      if (data.ok) {
        setTagihanData({
          summary: data.summary,
          distribusiRows: data.distribusiRows || [],
          kirimRows: data.kirimRows || [],
        });
      }
    } finally {
      setLoadingTagihan(false);
    }
  }, [activeCabang]);

  useEffect(() => {
    loadTagihan();
  }, [loadTagihan, reloadTrigger]);

  const filteredTagihanDistribusi = useMemo(() => {
    const q = searchTagihan.trim().toLowerCase();
    return tagihanData.distribusiRows.filter((r) => {
      if (filterStatusTagihan !== 'ALL' && r.status !== filterStatusTagihan) return false;
      if (q) {
        const hay = `${r.resi} ${r.customer} ${r.sopir}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tagihanData.distribusiRows, filterStatusTagihan, searchTagihan]);

  const filteredTagihanKirim = useMemo(() => {
    const q = searchTagihan.trim().toLowerCase();
    return tagihanData.kirimRows.filter((r) => {
      if (filterStatusTagihan !== 'ALL' && r.status !== filterStatusTagihan) return false;
      if (q) {
        const hay = `${r.resi} ${r.customer} ${r.penerima || ''} ${r.tujuan || ''} ${r.sopir || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tagihanData.kirimRows, filterStatusTagihan, searchTagihan]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 space-y-2.5 flex-1 flex flex-col min-h-0">
      {/* BARIS 1: JUDUL HALAMAN & KONTROL FILTER */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-extrabold text-sm text-slate-800 truncate">
            🧾 Piutang &amp; Tagihan Customer — {activeCabang}
          </h2>
          <span className="hidden xl:inline text-[11px] text-slate-500">
            - Monitoring pelunasan tagihan distribusi &amp; barang kirim
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CabangSelectorCompact}
          <input
            type="text"
            value={searchTagihan}
            onChange={(e) => setSearchTagihan(e.target.value)}
            placeholder="Cari resi / nama customer..."
            className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs w-44 sm:w-52"
          />
          <select
            value={filterStatusTagihan}
            onChange={(e) => setFilterStatusTagihan(e.target.value)}
            className="px-2.5 py-1 border border-slate-300 rounded-lg font-bold text-xs bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="BELUM LUNAS">BELUM LUNAS</option>
            <option value="LUNAS">SUDAH LUNAS</option>
          </select>
          <button
            type="button"
            onClick={loadTagihan}
            className="px-3 py-1 bg-blue-800 hover:bg-blue-900 text-white font-bold rounded-lg text-xs transition cursor-pointer"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* BARIS 2: 3 KARTU RINGKASAN MENYATU DI DALAM PANEL */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="bg-sky-50/70 px-3 py-2 rounded-lg border border-sky-200/90 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
              Tagihan Distribusi (Belum Lunas)
            </p>
            <p className="text-lg font-black text-sky-800 leading-tight mt-0.5 tabular-nums">
              {fmtRp(tagihanData.summary.tagihanDistribusiBelumLunas)}
            </p>
            <p className="text-[10px] text-slate-500">
              {tagihanData.distribusiRows.filter((r) => r.status !== 'LUNAS').length} resi belum lunas
            </p>
          </div>
          <span className="text-xl opacity-80">🚚</span>
        </div>

        <div className="bg-indigo-50/70 px-3 py-2 rounded-lg border border-indigo-200/90 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
              Tagihan Barang Kirim (Belum Lunas)
            </p>
            <p className="text-lg font-black text-indigo-800 leading-tight mt-0.5 tabular-nums">
              {fmtRp(tagihanData.summary.tagihanKirimBelumLunas)}
            </p>
            <p className="text-[10px] text-slate-500">
              {tagihanData.kirimRows.filter((r) => r.status !== 'LUNAS').length} resi belum lunas
            </p>
          </div>
          <span className="text-xl opacity-80">📤</span>
        </div>

        <div className="bg-amber-50/80 px-3 py-2 rounded-lg border border-amber-300/90 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
              Total Piutang Belum Lunas
            </p>
            <p className="text-lg font-black text-amber-700 leading-tight mt-0.5 tabular-nums">
              {fmtRp(tagihanData.summary.totalTagihanBelumLunas)}
            </p>
            <p className="text-[10px] font-bold text-emerald-700">
              Sudah Lunas: {fmtRp(tagihanData.summary.totalSudahLunas)}
            </p>
          </div>
          <span className="text-xl opacity-80">💰</span>
        </div>
      </div>

      {/* BARIS 3: SUB-TAB SWITCHER */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTagihanSubTab('DISTRIBUSI')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition cursor-pointer ${
              tagihanSubTab === 'DISTRIBUSI'
                ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            🚚 Tagihan Distribusi ({filteredTagihanDistribusi.length})
          </button>
          <button
            type="button"
            onClick={() => setTagihanSubTab('KIRIM')}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition cursor-pointer ${
              tagihanSubTab === 'KIRIM'
                ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            📤 Tagihan Barang Kirim ({filteredTagihanKirim.length})
          </button>
        </div>

        <span className="text-[11px] text-slate-500">
          Menampilkan{' '}
          <strong className="text-slate-800">
            {tagihanSubTab === 'DISTRIBUSI'
              ? filteredTagihanDistribusi.length
              : filteredTagihanKirim.length}
          </strong>{' '}
          data tagihan
        </span>
      </div>

      {/* BARIS 4: TABEL UTAMA */}
      {tagihanSubTab === 'DISTRIBUSI' && (
        <div className="overflow-auto max-h-[calc(100vh-195px)] flex-1 min-h-0 border border-slate-200 rounded-lg">
          <table className="w-full text-[11px] leading-tight border-collapse whitespace-nowrap">
            <thead className="bg-sky-800 text-white sticky top-0 z-10">
              <tr>
                <th className="py-1.5 px-2 text-left">Tgl Kirim</th>
                <th className="py-1.5 px-2 text-left">No. Resi</th>
                <th className="py-1.5 px-2 text-left">Penerima Resi (Aktual)</th>
                <th className="py-1.5 px-2 text-left">Sopir / AG</th>
                <th className="py-1.5 px-2 text-right">Nominal Tagihan</th>
                <th className="py-1.5 px-2 text-center">Status</th>
                <th className="py-1.5 px-2 text-left">Tgl Lunas &amp; Metode</th>
                <th className="py-1.5 px-2 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingTagihan ? (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-slate-500">
                    Memuat tagihan distribusi...
                  </td>
                </tr>
              ) : filteredTagihanDistribusi.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-slate-500">
                    Tidak ada data tagihan distribusi pada cabang {activeCabang}.
                  </td>
                </tr>
              ) : (
                filteredTagihanDistribusi.map((t) => (
                  <tr key={`dist-${t.resi}`} className="hover:bg-sky-50/60">
                    <td className="py-1.5 px-2">{t.tanggal}</td>
                    <td className="py-1.5 px-2 font-bold text-blue-900">{t.resi}</td>
                    <td className="py-1.5 px-2 font-semibold">{t.customer}</td>
                    <td className="py-1.5 px-2">{t.sopir}</td>
                    <td className="py-1.5 px-2 text-right font-bold tabular-nums">
                      {fmtRp(t.nominalTagihan)}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          t.status === 'LUNAS'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-1.5 px-2">
                      {t.status === 'LUNAS'
                        ? `${t.tglLunas} (${t.metodeBayar} - ${fmtRp(t.nominalBayar)})`
                        : '-'}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      {t.status !== 'LUNAS' && (
                        <button
                          type="button"
                          onClick={() => onOpenLunas(t)}
                          className="px-2.5 py-0.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded text-[10px] cursor-pointer"
                        >
                          ✓ Lunasi
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tagihanSubTab === 'KIRIM' && (
        <div className="overflow-auto max-h-[calc(100vh-195px)] flex-1 min-h-0 border border-slate-200 rounded-lg">
          <table className="w-full text-[11px] leading-tight border-collapse whitespace-nowrap">
            <thead className="bg-sky-800 text-white sticky top-0 z-10">
              <tr>
                <th className="py-1.5 px-2 text-left">Tgl Barang</th>
                <th className="py-1.5 px-2 text-left">No. Resi</th>
                <th className="py-1.5 px-2 text-left">Pengirim (Customer Tagihan)</th>
                <th className="py-1.5 px-2 text-left">Penerima &amp; Tujuan</th>
                <th className="py-1.5 px-2 text-right">Nominal Tagihan</th>
                <th className="py-1.5 px-2 text-center">Status</th>
                <th className="py-1.5 px-2 text-left">Tgl Lunas &amp; Metode</th>
                <th className="py-1.5 px-2 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingTagihan ? (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-slate-500">
                    Memuat tagihan barang kirim...
                  </td>
                </tr>
              ) : filteredTagihanKirim.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-slate-500">
                    Tidak ada data tagihan barang kirim pada cabang {activeCabang}.
                  </td>
                </tr>
              ) : (
                filteredTagihanKirim.map((t) => (
                  <tr key={`kirim-${t.resi}`} className="hover:bg-sky-50/60">
                    <td className="py-1.5 px-2">{t.tanggal}</td>
                    <td className="py-1.5 px-2 font-bold text-blue-900">{t.resi}</td>
                    <td className="py-1.5 px-2 font-semibold">{t.customer}</td>
                    <td className="py-1.5 px-2">{t.sopir}</td>
                    <td className="py-1.5 px-2 text-right font-bold tabular-nums">
                      {fmtRp(t.nominalTagihan)}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          t.status === 'LUNAS'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-1.5 px-2">
                      {t.status === 'LUNAS'
                        ? `${t.tglLunas} (${t.metodeBayar} - ${fmtRp(t.nominalBayar)})`
                        : '-'}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      {t.status !== 'LUNAS' && (
                        <button
                          type="button"
                          onClick={() => onOpenLunas(t)}
                          className="px-2.5 py-0.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded text-[10px] cursor-pointer"
                        >
                          ✓ Lunasi
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}