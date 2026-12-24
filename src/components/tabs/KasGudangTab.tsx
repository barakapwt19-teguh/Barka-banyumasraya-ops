'use client';

import React, { useCallback, useEffect, useState } from 'react';

interface KasGudangTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  fmtRp: (n: number) => string;
  todayWibISO: () => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
  simpanSaldoAktualHarian: () => void;
  saldoAktualCashInput: string;
  setSaldoAktualCashInput: (val: string) => void;
  saldoAktualTgl: string;
  setSaldoAktualTgl: (val: string) => void;
  savedSaldoAktualMap: Record<string, number>;
  setSavedSaldoAktualMap: React.Dispatch<React.SetStateAction<Record<string, number>>>;
}

export default function KasGudangTab({
  activeCabang,
  CabangSelectorCompact,
  fmtRp,
  todayWibISO,
  notify,
  simpanSaldoAktualHarian,
  saldoAktualCashInput,
  setSaldoAktualCashInput,
  saldoAktualTgl,
  setSaldoAktualTgl,
  savedSaldoAktualMap,
  setSavedSaldoAktualMap,
}: KasGudangTabProps) {
  const [kasData, setKasData] = useState<{
    summary: any;
    dailyRecap: any[];
    recapTotals: any;
    rows: any[];
  }>({
    summary: {
      setoranDistribusi: 0,
      tunaiBarangKirim: 0,
      pelunasanTagihanTunai: 0,
      pelunasanTagihanTransfer: 0,
      totalPelunasanTagihan: 0,
      kasMasukManual: 0,
      totalMasuk: 0,
      kasKeluar: 0,
      totalSetorCash: 0,
      saldoAkhir: 0,
      saldoFisikCash: 0,
    },
    dailyRecap: [],
    recapTotals: {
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
    },
    rows: [],
  });

  const [loadingKas, setLoadingKas] = useState(false);
  const [kasBulan, setKasBulan] = useState(() => new Date().toISOString().slice(0, 7));
  const [kasTgl, setKasTgl] = useState(() => new Date().toISOString().slice(0, 10));
  const [kasJenis, setKasJenis] = useState<'KELUAR' | 'SETOR'>('KELUAR');
  const [kasKategori, setKasKategori] = useState('OPERASIONAL');
  const [kasUraian, setKasUraian] = useState('');
  const [kasNominal, setKasNominal] = useState('');

  const loadKas = useCallback(async () => {
    setLoadingKas(true);
    try {
      const res = await fetch(
        `/api/kas?cabang=${encodeURIComponent(activeCabang)}&bulan=${encodeURIComponent(kasBulan)}`
      );
      const data = await res.json();
      if (data.ok) {
        setKasData({
          summary: data.summary,
          dailyRecap: data.dailyRecap || [],
          recapTotals: data.recapTotals || {},
          rows: data.rows || [],
        });
        setSavedSaldoAktualMap(data.saldoAktualMap || {});
      }
    } finally {
      setLoadingKas(false);
    }
  }, [activeCabang, kasBulan, setSavedSaldoAktualMap]);

  useEffect(() => {
    loadKas();
  }, [loadKas]);

  async function simpanKas(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/kas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cabang: activeCabang,
        tanggal: kasTgl,
        jenis: kasJenis,
        kategori: kasKategori,
        uraian: kasUraian,
        nominal: kasNominal,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setKasUraian('');
      setKasNominal('');
      loadKas();
    } else {
      notify(data.error || 'Gagal menyimpan kas', 'err');
    }
  }

  async function hapusKas(id: number) {
    if (!confirm('Hapus mutasi kas ini?')) return;
    const res = await fetch(`/api/kas?id=${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      loadKas();
    } else {
      notify(data.error || 'Gagal menghapus mutasi kas', 'err');
    }
  }

  const fmtDash = (val: unknown) => {
    const n = Number(val || 0);
    return n === 0 ? '-' : n.toLocaleString('id-ID');
  };
  const rt = kasData.recapTotals || {};

  const toIsoDate = (raw: unknown) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const parts = s.split(/[/-]/);
    if (parts.length === 3 && parts[0].length <= 2) {
      const dd = parts[0].padStart(2, '0');
      const mm = parts[1].padStart(2, '0');
      const yyyy = parts[2].length === 2 ? `20${parts[2]}` : parts[2].slice(0, 4);
      return `${yyyy}-${mm}-${dd}`;
    }
    return s;
  };

  const keluarByDate: Record<string, number> = {};
  (kasData.rows || []).forEach((k: any) => {
    if (String(k.jenis || '').toUpperCase() === 'KELUAR') {
      const isoKey = toIsoDate(k.tanggal);
      if (isoKey) {
        keluarByDate[isoKey] = (keluarByDate[isoKey] || 0) + Number(k.nominal || 0);
      }
    }
  });

  let runningSaldoSistem = 0;
  const dailyWithSaldo = (kasData.dailyRecap || []).map((d: any) => {
    const kasKeluarHarian = keluarByDate[d.tanggalISO] || 0;
    const mutasiNetHarian =
      Number(d.totalSetoran || 0) +
      Number(d.lokalanTunai || 0) +
      Number(d.tagihanMasuk || 0) -
      kasKeluarHarian -
      Number(d.setorCash || 0);
    runningSaldoSistem += mutasiNetHarian;

    const hasSavedAktual = Object.prototype.hasOwnProperty.call(
      savedSaldoAktualMap,
      d.tanggalISO
    );
    const saldoAktualTersimpan = hasSavedAktual
      ? Number(savedSaldoAktualMap[d.tanggalISO])
      : null;
    const selisihHarian =
      saldoAktualTersimpan !== null ? saldoAktualTersimpan - runningSaldoSistem : null;

    const hasActivity =
      d.setoranMsk !== 0 ||
      d.bbm !== 0 ||
      d.lb !== 0 ||
      d.lokalanTunai !== 0 ||
      d.tagihanMasuk !== 0 ||
      (d.tagihanMasukTransfer || 0) !== 0 || // <-- tambah ini
      d.tagihanDistKirim !== 0 ||
      d.setorCash !== 0 ||
      d.setorTransfer !== 0 ||
      kasKeluarHarian !== 0 ||
      hasSavedAktual;

    return {
      ...d,
      kasKeluarHarian,
      saldoSistemHarian: runningSaldoSistem,
      saldoAktualTersimpan,
      selisihHarian,
      hasActivity,
    };
  });

  const saldoSistemCash = Number(kasData.summary?.saldoFisikCash || 0);
  const todayIsoStr = todayWibISO();
  const sudahInputHariIni = Object.prototype.hasOwnProperty.call(
    savedSaldoAktualMap,
    todayIsoStr
  );

  const savedEntriesBulanIni = dailyWithSaldo.filter(
    (d: any) => d.saldoAktualTersimpan !== null
  );
  const lastSavedEntry =
    savedEntriesBulanIni.length > 0
      ? savedEntriesBulanIni[savedEntriesBulanIni.length - 1]
      : null;

  const hasAktualInput = saldoAktualCashInput.trim() !== '';
  const nilaiAktualAcuan = hasAktualInput
    ? Number(saldoAktualCashInput) || 0
    : lastSavedEntry
    ? Number(lastSavedEntry.saldoAktualTersimpan)
    : 0;

  const pembandingSistem =
    !hasAktualInput && lastSavedEntry
      ? Number(lastSavedEntry.saldoSistemHarian)
      : saldoSistemCash;

  const selisihAktif = nilaiAktualAcuan - pembandingSistem;
  const perluPeringatanMerah =
    (!hasAktualInput && (!lastSavedEntry || !sudahInputHariIni)) || selisihAktif < 0;

  return (
    <div className="bg-sky-100 h-full w-full flex flex-col overflow-hidden">
      {/* HEADER UTAMA (TERKUNCI DIAM DI ATAS) */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <h2 className="font-extrabold text-sm tracking-tight text-white">
          💰 Kas Gudang &amp; Rekap Setoran Harian —{' '}
          <span className="text-amber-300">{activeCabang}</span>{' '}
          <span className="text-sky-200 font-bold text-xs">({kasBulan})</span>
        </h2>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <div className="bg-white/95 text-slate-900 rounded-lg px-0.5 py-0.5 shadow-xs">
            {CabangSelectorCompact}
          </div>
          <div className="flex items-center gap-1 bg-white/95 text-slate-900 rounded-lg px-2 py-1 shadow-xs">
            <span className="text-slate-500 font-semibold">Periode:</span>
            <input
              type="month"
              value={kasBulan}
              onChange={(e) => setKasBulan(e.target.value)}
              className="bg-transparent font-bold text-slate-800 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={loadKas}
            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-[11px] cursor-pointer transition"
          >
            🔄 Muat Ulang
          </button>
        </div>
      </div>

      {/* STRIP RINGKASAN & INPUT OPNAME CASH (BIRU MUDA, UKURAN TEGAS, IKUT TERKUNCI DIAM) */}
      <div className="bg-sky-100 border-b border-sky-200 px-4 py-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 shrink-0">
        {/* Kiri: Saldo Cash Sistem & Saldo Rekening */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-bold text-slate-600">💵 Saldo Cash Sistem:</span>
            <strong className="text-base font-black text-blue-950 tabular-nums">
              {fmtRp(saldoSistemCash)}
            </strong>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-xs font-bold text-indigo-800">🏦 Saldo Rekening:</span>
            <strong className="text-base font-black text-indigo-900 tabular-nums">
              {fmtRp(kasData.summary.saldoRekeningAdminCabang)}
            </strong>
            <span className="text-[11px] font-semibold text-slate-500">
              {activeCabang === 'PURWOKERTO'
                ? `(TF Owner: ${fmtRp(kasData.summary.transferMasukOwnerPwt || 0)})`
                : '(TF Masuk − Setor TF)'}
            </span>
          </div>
        </div>

        {/* Kanan: Input Saldo Aktual Cash (Fisik) + Badge Status */}
        <div className="flex flex-wrap items-center gap-2">
          {hasAktualInput ? (
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-black ${
                selisihAktif === 0
                  ? 'bg-emerald-600 text-white'
                  : selisihAktif > 0
                  ? 'bg-sky-600 text-white'
                  : 'bg-rose-600 text-white'
              }`}
            >
              {selisihAktif === 0
                ? '✓ KLOP'
                : selisihAktif > 0
                ? `LEBIH +${fmtRp(selisihAktif)}`
                : `⚠️ MINUS ${fmtRp(selisihAktif)}`}
            </span>
          ) : !lastSavedEntry ? (
            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black">
              ⚠️ BELUM OPNAME
            </span>
          ) : !sudahInputHariIni ? (
            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black">
              ⏰ HARI INI BELUM DIINPUT
            </span>
          ) : selisihAktif === 0 ? (
            <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black">
              ✓ OPNAME KLOP
            </span>
          ) : selisihAktif > 0 ? (
            <span className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-black">
              LEBIH +{fmtRp(selisihAktif)}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black">
              ⚠️ MINUS {fmtRp(selisihAktif)}
            </span>
          )}

          <div className="flex items-center gap-1.5 bg-white border border-sky-300 rounded-lg px-2 py-1 shadow-xs">
            <span className="text-[11px] font-bold text-slate-600">Fisik:</span>
            <input
              type="date"
              value={saldoAktualTgl}
              onChange={(e) => setSaldoAktualTgl(e.target.value)}
              className="bg-transparent text-slate-900 font-bold text-[11px] focus:outline-none"
            />
            <span className="text-slate-300">|</span>
            <span className="text-[11px] font-bold text-slate-500">Rp</span>
            <input
              type="number"
              value={saldoAktualCashInput}
              onChange={(e) => setSaldoAktualCashInput(e.target.value)}
              placeholder="Saldo cash fisik..."
              className="w-32 bg-transparent text-slate-950 font-black text-xs text-right tabular-nums focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={simpanSaldoAktualHarian}
            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] border border-amber-500/40 transition cursor-pointer shrink-0"
          >
            💾 Simpan Opname
          </button>
        </div>
      </div>

      {/* AREA SCROLLABLE PENUH (BISA DI-SCROLL SAMPAI FORM & RINCIAN MUTASI DI BAWAH) */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col">
        {/* JUDUL TABEL REKAPAN HARIAN */}
        <div className="px-4 py-1.5 bg-sky-100/70 border-b border-sky-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <h3 className="font-extrabold text-xs text-sky-950">
            📊 Tabel Rekapan Harian Kas &amp; Setoran ({kasBulan})
          </h3>
          <span className="text-[10px] text-slate-600">
            *Kolom <strong>SALDO AKTUAL CASH</strong> kosong sebelum admin menginput &amp; menekan tombol <strong>Simpan Opname</strong>
          </span>
        </div>

        {/* TABEL REKAPAN HARIAN (MENYATU PENUH EDGE-TO-EDGE) */}
        <div className="overflow-x-auto bg-white border-b border-sky-200 shrink-0">
          <table className="w-full text-[11px] border-collapse whitespace-nowrap font-mono">
            <thead className="bg-sky-800 text-white sticky top-0 z-10 font-sans">
              <tr>
                <th className="py-1.5 px-2 text-center border border-sky-700">TANGGAL</th>
                <th className="py-1.5 px-2 text-right border border-sky-700">SETORAN MSK</th>
                <th className="py-1.5 px-2 text-right border border-sky-700">BBM</th>
                <th className="py-1.5 px-2 text-right border border-sky-700">LB</th>
                <th className="py-1.5 px-2 text-right border border-sky-700 bg-sky-900">
                  TOTAL SETORAN
                </th>
                <th className="py-1.5 px-2 text-right border border-sky-700">LOKALAN TUNAI</th>
                <th className="py-1.5 px-2 text-right border border-sky-700">TAGIHAN MASUK</th>
                <th className="py-1.5 px-2 text-right border border-sky-700 text-rose-200">
                  TAGIHAN DIST+KIRIM
                </th>
                <th className="py-1.5 px-2 text-right border border-sky-700 text-amber-200">
                  KAS KELUAR
                </th>
                <th className="py-1.5 px-2 text-right border border-sky-700 bg-emerald-900">
                  SETOR CASH
                </th>
                <th className="py-1.5 px-2 text-right border border-sky-700 bg-indigo-900">
                  SETOR TRANSFER
                </th>
                <th className="py-1.5 px-2 text-right border border-sky-700 bg-blue-950 text-amber-300">
                  SALDO AKTUAL CASH
                </th>
              </tr>
            </thead>
            <tbody>
              {loadingKas ? (
                <tr>
                  <td colSpan={12} className="p-4 text-center font-sans text-slate-500">
                    Menghitung rekapan harian...
                  </td>
                </tr>
              ) : (
                dailyWithSaldo.map((d: any) => (
                  <tr
                    key={d.tanggalISO}
                    className={
                      d.hasActivity
                        ? 'bg-white hover:bg-sky-50'
                        : 'bg-slate-50/60 text-slate-400'
                    }
                  >
                    <td className="py-1 px-2 text-center border border-slate-200 font-semibold text-slate-800">
                      {d.tanggal}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200">
                      {fmtDash(d.setoranMsk)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200">
                      {fmtDash(d.bbm)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200">
                      {fmtDash(d.lb)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200 font-bold text-slate-900 bg-sky-50/40">
                      {fmtDash(d.totalSetoran)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200">
                      {fmtDash(d.lokalanTunai)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200">
                      {Number(d.tagihanMasuk || 0) > 0 || Number(d.tagihanMasukTransfer || 0) > 0 ? (
                        <div className="leading-tight">
                          {Number(d.tagihanMasuk || 0) > 0 && (
                            <div className="text-slate-900">
                              {Number(d.tagihanMasuk).toLocaleString('id-ID')}
                            </div>
                          )}
                          {Number(d.tagihanMasukTransfer || 0) > 0 && (
                            <div className="text-[10px] font-bold text-indigo-700">
                              TF: {Number(d.tagihanMasukTransfer).toLocaleString('id-ID')}
                            </div>
                          )}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200 font-semibold text-rose-600">
                      {fmtDash(d.tagihanDistKirim)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200 font-semibold text-amber-700">
                      {fmtDash(d.kasKeluarHarian)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200 font-bold text-emerald-800 bg-emerald-50/30">
                      {fmtDash(d.setorCash)}
                    </td>
                    <td className="py-1 px-2 text-right border border-slate-200 font-bold text-indigo-800 bg-indigo-50/30">
                      {fmtDash(d.setorTransfer)}
                    </td>
                    <td
                      className={`py-1 px-2 text-right border border-slate-200 font-black bg-blue-50/50 ${
                        d.saldoAktualTersimpan === null
                          ? 'text-slate-300'
                          : d.selisihHarian !== null && d.selisihHarian < 0
                          ? 'text-rose-700'
                          : 'text-blue-950'
                      }`}
                    >
                      {d.saldoAktualTersimpan === null ? (
                        '-'
                      ) : (
                        <span>
                          {d.saldoAktualTersimpan.toLocaleString('id-ID')}
                          {d.selisihHarian !== null && d.selisihHarian < 0 && (
                            <span className="ml-1 text-[9px] text-rose-600 font-sans">
                              ({d.selisihHarian.toLocaleString('id-ID')})
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="bg-sky-100 font-extrabold text-slate-950 border-t-2 border-slate-400">
              <tr>
                <td className="py-1.5 px-2 text-center border border-slate-300 font-sans">
                  TOTAL
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300">
                  {fmtDash(rt.setoranMsk)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300">
                  {fmtDash(rt.bbm)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300">
                  {fmtDash(rt.lb)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300 bg-sky-200">
                  {fmtDash(rt.totalSetoran)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300">
                  {fmtDash(rt.lokalanTunai)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300">
                  {Number(rt.tagihanMasuk || 0) > 0 || Number(rt.tagihanMasukTransfer || 0) > 0 ? (
                    <div className="leading-tight">
                      {Number(rt.tagihanMasuk || 0) > 0 && (
                        <div className="text-slate-950">
                          {Number(rt.tagihanMasuk).toLocaleString('id-ID')}
                        </div>
                      )}
                      {Number(rt.tagihanMasukTransfer || 0) > 0 && (
                        <div className="text-[10px] font-bold text-indigo-700">
                          TF: {Number(rt.tagihanMasukTransfer).toLocaleString('id-ID')}
                        </div>
                      )}
                    </div>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300 text-rose-700">
                  {fmtDash(rt.tagihanDistKirim)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300 text-amber-800">
                  {fmtDash(kasData.summary.totalBiayaOperasionalGajiKasbon)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300 bg-emerald-200/70">
                  {fmtDash(rt.setorCash)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300 bg-indigo-200/70">
                  {fmtDash(rt.setorTransfer)}
                </td>
                <td className="py-1.5 px-2 text-right border border-slate-300 bg-blue-950 text-amber-300">
                  {lastSavedEntry
                    ? Number(lastSavedEntry.saldoAktualTersimpan).toLocaleString('id-ID')
                    : '-'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* FORM CATAT MUTASI & RINCIAN MUTASI KAS */}
        <div className="p-3 grid grid-cols-1 lg:grid-cols-3 gap-3 bg-sky-100 shrink-0">
          <form
            onSubmit={simpanKas}
            className="bg-white rounded-xl border border-sky-200 shadow-xs p-3.5 space-y-2.5 text-xs"
          >
            <h3 className="font-bold text-sm text-blue-950 border-b pb-1.5">
              ➕ Catat Mutasi Kas Keluar &amp; Setoran
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold mb-1">Tanggal</label>
                <input
                  type="date"
                  value={kasTgl}
                  onChange={(e) => setKasTgl(e.target.value)}
                  className="w-full px-2 py-1.5 border rounded"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Jenis</label>
                <select
                  value={kasJenis}
                  onChange={(e) => {
                    const val = e.target.value as 'KELUAR' | 'SETOR';
                    setKasJenis(val);
                    setKasKategori(val === 'SETOR' ? 'SETOR_CASH' : 'OPERASIONAL');
                  }}
                  className="w-full px-2 py-1.5 border rounded font-bold"
                >
                  <option value="KELUAR">KAS KELUAR</option>
                  <option value="SETOR">SETORAN CABANG</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Kategori</label>
              {kasJenis === 'SETOR' ? (
                <select
                  value={kasKategori}
                  onChange={(e) => setKasKategori(e.target.value)}
                  className="w-full px-2 py-1.5 border rounded font-bold bg-emerald-50/40"
                >
                  <option value="SETOR_CASH">SETOR CASH (Kurangi Saldo Cash Gudang)</option>
                  <option value="SETOR_TRANSFER">
                    SETOR TRANSFER (Kurangi Saldo Rek. Admin Cabang)
                  </option>
                </select>
              ) : (
                <select
                  value={kasKategori}
                  onChange={(e) => setKasKategori(e.target.value)}
                  className="w-full px-2 py-1.5 border rounded font-bold"
                >
                  <option value="OPERASIONAL">BIAYA OPERASIONAL GUDANG</option>
                  <option value="GAJI">GAJI KARYAWAN</option>
                  <option value="BON_KARYAWAN">KASBON / PINJAMAN</option>
                  <option value="KAS_KELUAR_LAIN">KAS KELUAR LAIN-LAIN</option>
                </select>
              )}
            </div>
            <div>
              <label className="block font-bold mb-1">Nominal (Rp)</label>
              <input
                type="number"
                value={kasNominal}
                onChange={(e) => setKasNominal(e.target.value)}
                placeholder="Contoh: 5250000"
                className="w-full px-2 py-1.5 border rounded font-bold"
                required
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Uraian / Keterangan</label>
              <input
                type="text"
                value={kasUraian}
                onChange={(e) => setKasUraian(e.target.value)}
                placeholder="Setor tunai BCA / Transfer Rek Pusat / Gaji / Operasional"
                className="w-full px-2 py-1.5 border rounded"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 bg-blue-900 hover:bg-blue-950 text-white font-bold rounded-lg cursor-pointer"
            >
              💾 Simpan Transaksi Kas
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-xl border border-sky-200 shadow-xs p-3.5 space-y-2">
            <h3 className="font-bold text-sm text-blue-950">
              📒 Rincian Mutasi Kas Gudang ({kasData.rows.length})
            </h3>
            <div className="overflow-auto max-h-[340px] border border-slate-200 rounded-lg">
              <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                <thead className="bg-sky-800 text-white sticky top-0">
                  <tr>
                    <th className="p-2 text-left">Tanggal</th>
                    <th className="p-2 text-center">Jenis</th>
                    <th className="p-2 text-left">Kategori</th>
                    <th className="p-2 text-left">Uraian</th>
                    <th className="p-2 text-right">Nominal</th>
                    <th className="p-2 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {kasData.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-slate-500">
                        Belum ada mutasi kas pada bulan {kasBulan}.
                      </td>
                    </tr>
                  ) : (
                    kasData.rows.map((k) => (
                      <tr key={k.id} className="hover:bg-sky-50/70">
                        <td className="p-1.5">{k.tanggal}</td>
                        <td className="p-1.5 text-center">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                              k.jenis === 'SETOR'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {k.jenis}
                          </span>
                        </td>
                        <td className="p-1.5 font-semibold">{k.kategori}</td>
                        <td className="p-1.5">{k.uraian}</td>
                        <td className="p-1.5 text-right font-bold">{fmtRp(k.nominal)}</td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => hapusKas(k.id)}
                            className="px-2 py-0.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded font-bold cursor-pointer"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}