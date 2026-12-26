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

  const belumLunasDistCount = tagihanData.distribusiRows.filter((r) => r.status !== 'LUNAS').length;
  const belumLunasKirimCount = tagihanData.kirimRows.filter((r) => r.status !== 'LUNAS').length;

  const renderStatusBadge = (status: string) => {
    if (status === 'LUNAS') {
      return (
        <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-emerald-100 text-emerald-800">
          LUNAS
        </span>
      );
    }
    if (status === 'SEBAGIAN') {
      return (
        <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-orange-100 text-orange-800">
          SEBAGIAN
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-amber-100 text-amber-800">
        BELUM LUNAS
      </span>
    );
  };

  const renderRiwayatBayar = (t: any) => {
    if (t.status === 'BELUM LUNAS') return '-';
    const list = Array.isArray(t.riwayatBayar) ? t.riwayatBayar : [];
    const ringkas =
      list.length > 0
        ? list.map((r: any) => `${r.tgl} (${r.metode} ${fmtRp(r.nominal)})`).join(' + ')
        : `${t.tglLunas} (${t.metodeBayar} - ${fmtRp(t.nominalBayar)})`;

    if (t.status === 'SEBAGIAN') {
      return (
        <div className="leading-tight">
          <div>{ringkas}</div>
          <div className="text-[10px] font-bold text-orange-700">
            Sisa: {fmtRp(t.sisaTagihan)}
          </div>
        </div>
      );
    }
    return ringkas;
  };

  return (
    <div className="bg-sky-100 h-full w-full flex flex-col overflow-hidden">
      {/* HEADER UTAMA */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-extrabold text-sm tracking-tight text-white truncate">
            🧾 Tagihan Customer —{' '}
            <span className="text-amber-300">{activeCabang}</span>
          </h2>
          <span className="hidden xl:inline text-[11px] text-sky-200/80">
            - Monitoring pelunasan tagihan distribusi &amp; barang kirim
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <div className="bg-white/95 text-slate-900 rounded-lg px-0.5 py-0.5 shadow-xs">
            {CabangSelectorCompact}
          </div>
          <input
            type="text"
            value={searchTagihan}
            onChange={(e) => setSearchTagihan(e.target.value)}
            placeholder="Cari resi / nama customer..."
            className="px-2.5 py-1.5 text-[11px] bg-white text-slate-900 placeholder:text-slate-400 border border-white/20 rounded-lg w-44 sm:w-52 focus:outline-none focus:ring-1 focus:ring-amber-300"
          />
          <select
            value={filterStatusTagihan}
            onChange={(e) => setFilterStatusTagihan(e.target.value)}
            className="px-2.5 py-1.5 bg-white text-slate-900 border border-white/20 rounded-lg font-bold text-[11px] focus:outline-none focus:ring-1 focus:ring-amber-300"
          >
            <option value="ALL">Semua Status</option>
            <option value="BELUM LUNAS">BELUM LUNAS</option>
            <option value="SEBAGIAN">SEBAGIAN</option>
            <option value="LUNAS">SUDAH LUNAS</option>
          </select>
          <button
            type="button"
            onClick={loadTagihan}
            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-[11px] transition cursor-pointer"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* STRIP RINGKASAN & SUB-TAB SWITCHER */}
      <div className="bg-sky-100 border-b border-sky-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTagihanSubTab('DISTRIBUSI')}
            className={`px-3 py-1 rounded-lg font-bold text-[11px] border transition cursor-pointer ${
              tagihanSubTab === 'DISTRIBUSI'
                ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                : 'bg-white text-sky-900 border-sky-300 hover:bg-sky-50'
            }`}
          >
            🚚 Tagihan Distribusi ({filteredTagihanDistribusi.length})
          </button>
          <button
            type="button"
            onClick={() => setTagihanSubTab('KIRIM')}
            className={`px-3 py-1 rounded-lg font-bold text-[11px] border transition cursor-pointer ${
              tagihanSubTab === 'KIRIM'
                ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                : 'bg-white text-sky-900 border-sky-300 hover:bg-sky-50'
            }`}
          >
            📤 Tagihan Barang Kirim ({filteredTagihanKirim.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <div>
            <span className="text-slate-600 font-semibold">Distribusi:</span>{' '}
            <strong className="text-sky-900 font-black tabular-nums">
              {fmtRp(tagihanData.summary.tagihanDistribusiBelumLunas)}
            </strong>
            <span className="text-[10px] text-slate-500 ml-1">({belumLunasDistCount} resi)</span>
          </div>
          <div>
            <span className="text-slate-600 font-semibold">Kirim:</span>{' '}
            <strong className="text-indigo-900 font-black tabular-nums">
              {fmtRp(tagihanData.summary.tagihanKirimBelumLunas)}
            </strong>
            <span className="text-[10px] text-slate-500 ml-1">({belumLunasKirimCount} resi)</span>
          </div>
          <div>
            <span className="text-amber-800 font-semibold">Total Piutang:</span>{' '}
            <strong className="text-amber-700 font-black tabular-nums">
              {fmtRp(tagihanData.summary.totalTagihanBelumLunas)}
            </strong>
          </div>
          <div>
            <span className="text-emerald-800 font-semibold">Sudah Dibayar:</span>{' '}
            <strong className="text-emerald-700 font-black tabular-nums">
              {fmtRp(tagihanData.summary.totalSudahLunas)}
            </strong>
          </div>
        </div>
      </div>

      {/* TABEL DISTRIBUSI */}
      {tagihanSubTab === 'DISTRIBUSI' && (
        <div className="flex-1 min-h-0 overflow-auto bg-white">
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
                  <tr key={`dist-${t.resi}`} className="hover:bg-sky-50/70">
                    <td className="py-1.5 px-2">{t.tanggal}</td>
                    <td className="py-1.5 px-2 font-bold text-blue-900">{t.resi}</td>
                    <td className="py-1.5 px-2 font-semibold">{t.customer}</td>
                    <td className="py-1.5 px-2">{t.sopir}</td>
                    <td className="py-1.5 px-2 text-right font-bold tabular-nums">
                      {fmtRp(t.nominalTagihan)}
                    </td>
                    <td className="py-1.5 px-2 text-center">{renderStatusBadge(t.status)}</td>
                    <td className="py-1.5 px-2">{renderRiwayatBayar(t)}</td>
                    <td className="py-1.5 px-2 text-center">
                      {t.status !== 'LUNAS' && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLunas({
                              ...t,
                              nominalTagihanDefault: t.sisaTagihan ?? t.nominalTagihan,
                            })
                          }
                          className={`px-2.5 py-0.5 text-white font-bold rounded text-[10px] cursor-pointer ${
                            t.status === 'SEBAGIAN'
                              ? 'bg-orange-600 hover:bg-orange-700'
                              : 'bg-emerald-700 hover:bg-emerald-800'
                          }`}
                        >
                          {t.status === 'SEBAGIAN' ? '+ Bayar Sisa' : '✓ Lunasi'}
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

      {/* TABEL BARANG KIRIM */}
      {tagihanSubTab === 'KIRIM' && (
        <div className="flex-1 min-h-0 overflow-auto bg-white">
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
                  <tr key={`kirim-${t.resi}`} className="hover:bg-sky-50/70">
                    <td className="py-1.5 px-2">{t.tanggal}</td>
                    <td className="py-1.5 px-2 font-bold text-blue-900">{t.resi}</td>
                    <td className="py-1.5 px-2 font-semibold">{t.customer}</td>
                    <td className="py-1.5 px-2">{t.sopir}</td>
                    <td className="py-1.5 px-2 text-right font-bold tabular-nums">
                      {fmtRp(t.nominalTagihan)}
                    </td>
                    <td className="py-1.5 px-2 text-center">{renderStatusBadge(t.status)}</td>
                    <td className="py-1.5 px-2">{renderRiwayatBayar(t)}</td>
                    <td className="py-1.5 px-2 text-center">
                      {t.status !== 'LUNAS' && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLunas({
                              ...t,
                              nominalTagihanDefault: t.sisaTagihan ?? t.nominalTagihan,
                            })
                          }
                          className={`px-2.5 py-0.5 text-white font-bold rounded text-[10px] cursor-pointer ${
                            t.status === 'SEBAGIAN'
                              ? 'bg-orange-600 hover:bg-orange-700'
                              : 'bg-emerald-700 hover:bg-emerald-800'
                          }`}
                        >
                          {t.status === 'SEBAGIAN' ? '+ Bayar Sisa' : '✓ Lunasi'}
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