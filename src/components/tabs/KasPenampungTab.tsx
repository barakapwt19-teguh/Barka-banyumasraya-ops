'use client';

import React, { useCallback, useEffect, useState } from 'react';

interface KasPenampungTabProps {
  fmtRp: (n: number) => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
}

type SubTabKey = 'PUSAT' | 'REKAP' | 'KELUAR' | 'BANK';

export default function KasPenampungTab({ fmtRp, notify }: KasPenampungTabProps) {
  const todayIsoPen = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const [penBulan, setPenBulan] = useState(() => todayIsoPen.slice(0, 7));
  const [penData, setPenData] = useState<any>(null);
  const [loadingPen, setLoadingPen] = useState(false);
  const [savingPen, setSavingPen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<SubTabKey>('PUSAT');

  const [formKeluar, setFormKeluar] = useState({
    tanggal: todayIsoPen,
    kategori: 'OPERASIONAL_PUSAT',
    metode: 'TRANSFER',
    cabangTerkait: 'ALL',
    uraian: '',
    nominal: '',
  });
  const [formPusat, setFormPusat] = useState({
    tanggal: todayIsoPen,
    cabangTerkait: 'PURWOKERTO',
    uraian: '',
    nominal: '',
  });
  const [formBank, setFormBank] = useState({
    tanggal: todayIsoPen,
    uraian: '',
    nominal: '',
  });

  const loadPenampung = useCallback(async () => {
    setLoadingPen(true);
    try {
      const res = await fetch(`/api/penampung?bulan=${encodeURIComponent(penBulan)}`);
      const data = await res.json();
      if (data.ok) setPenData(data);
    } finally {
      setLoadingPen(false);
    }
  }, [penBulan]);

  useEffect(() => {
    loadPenampung();
  }, [loadPenampung]);

  async function submitPenampung(
    payload: {
      tanggal: string;
      kategori: string;
      metode?: string;
      cabangTerkait: string;
      uraian: string;
      nominal: string;
    },
    onSuccess: () => void
  ) {
    setSavingPen(true);
    try {
      const res = await fetch('/api/penampung', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.ok) {
        notify(data.message);
        onSuccess();
        loadPenampung();
      } else {
        notify(data.error || 'Gagal menyimpan mutasi penampung', 'err');
      }
    } finally {
      setSavingPen(false);
    }
  }

  async function hapusPenampung(id: number) {
    if (!confirm('Hapus mutasi Kas Penampung ini?')) return;
    const res = await fetch(`/api/penampung?id=${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      loadPenampung();
    }
  }

  const mutasiAll: any[] = penData?.mutasiPenampungRows || [];
  const setorPusatRows = mutasiAll.filter((m) => m.kategori === 'SETOR_PUSAT');
  const setorBankRows = mutasiAll.filter((m) => m.kategori === 'SETOR_TUNAI_BANK');
  const pengeluaranRows = mutasiAll.filter(
    (m) => m.kategori !== 'SETOR_PUSAT' && m.kategori !== 'SETOR_TUNAI_BANK'
  );
  const jadwalPusat: any[] = penData?.jadwalSetorPusatPerTanggal || [];

  const belumSetorPusat = jadwalPusat.reduce(
    (sum: number, j: any) => sum + Number(j.sisa || 0),
    0
  );
  const totalSaldoPen = Number(penData?.summary?.totalSaldo || 0);
  const selisihSaldo = totalSaldoPen - belumSetorPusat;

  return (
    <div className="bg-sky-50 h-full w-full flex flex-col overflow-hidden text-xs">
      {/* 1. HEADER UTAMA */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-extrabold text-sm text-white tracking-tight truncate">
            🏦 Kas Penampung — <span className="text-amber-300">{penBulan}</span>
          </h2>
          <span className="hidden xl:inline text-[11px] text-sky-200/80">
            • Saldo Cash &amp; Bank, Pengeluaran, Kewajiban Setor Pusat (H+4) &amp; Setor Tunai Bank
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <div className="flex items-center gap-1 bg-white/95 text-slate-900 rounded-lg px-2 py-1 shadow-xs">
            <span className="text-slate-500 font-semibold">Periode:</span>
            <input
              type="month"
              value={penBulan}
              onChange={(e) => setPenBulan(e.target.value)}
              className="bg-transparent font-extrabold text-slate-800 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={loadPenampung}
            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-[11px] shadow-xs cursor-pointer transition"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* 2. STRIP RINGKASAN SALDO */}
      {penData?.summary && (
        <div className="bg-sky-100 border-b border-sky-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] tabular-nums shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <div>
              <span className="text-emerald-800 font-bold">Cash:</span>{' '}
              <strong className="text-emerald-950 font-black">
                {fmtRp(penData.summary.saldoCash)}
              </strong>
            </div>
            <div>
              <span className="text-sky-800 font-bold">Rekening:</span>{' '}
              <strong className="text-sky-950 font-black">
                {fmtRp(penData.summary.saldoRekening)}
              </strong>
            </div>
            <div className="px-2 py-0.5 rounded bg-blue-950 text-white">
              <span className="text-sky-200 font-semibold">Total Saldo:</span>{' '}
              <strong className="font-black">{fmtRp(penData.summary.totalSaldo)}</strong>
            </div>
            <div>
              <span className="text-amber-800 font-bold">Pengeluaran:</span>{' '}
              <strong className="text-amber-950 font-black">
                {fmtRp(penData.summary.totalKeluarNonGudang)}
              </strong>
            </div>
            <div>
              <span className="text-indigo-800 font-bold">Setor Pusat:</span>{' '}
              <strong className="text-indigo-950 font-black">
                {fmtRp(penData.summary.totalSetorPusat)}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div>
              <span className="text-rose-800 font-bold">Belum Setor (6 Cabang):</span>{' '}
              <strong className="text-rose-700 font-black">{fmtRp(belumSetorPusat)}</strong>
            </div>
            <span
              className={`px-2 py-0.5 rounded font-black text-[10.5px] ${
                selisihSaldo >= 0
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-100 text-rose-800 border border-rose-200'
              }`}
            >
              Selisih: {selisihSaldo >= 0 ? '+' : ''}
              {fmtRp(selisihSaldo)}
            </span>
          </div>
        </div>
      )}

      {/* 3. NAVIGASI SUB-TAB (AGAR LEGA & TIDAK BERTUMPUK) */}
      <div className="bg-white border-b border-slate-200 px-4 py-1.5 flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveSubTab('PUSAT')}
          className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition cursor-pointer ${
            activeSubTab === 'PUSAT'
              ? 'bg-indigo-900 text-white shadow-xs'
              : 'bg-slate-100 text-slate-700 hover:bg-indigo-50'
          }`}
        >
          📤 Setor ke Pusat (H+4)
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('REKAP')}
          className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition cursor-pointer ${
            activeSubTab === 'REKAP'
              ? 'bg-sky-800 text-white shadow-xs'
              : 'bg-slate-100 text-slate-700 hover:bg-sky-50'
          }`}
        >
          📥 Rekap Setoran Cabang
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('KELUAR')}
          className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition cursor-pointer ${
            activeSubTab === 'KELUAR'
              ? 'bg-amber-800 text-white shadow-xs'
              : 'bg-slate-100 text-slate-700 hover:bg-amber-50'
          }`}
        >
          💸 Pengeluaran &amp; Lain-lain ({pengeluaranRows.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('BANK')}
          className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition cursor-pointer ${
            activeSubTab === 'BANK'
              ? 'bg-teal-800 text-white shadow-xs'
              : 'bg-slate-100 text-slate-700 hover:bg-teal-50'
          }`}
        >
          🏧 Setor Tunai ke Bank ({setorBankRows.length})
        </button>
      </div>

      {/* 4. ISI KONTEN FULL-WIDTH PER SUB-TAB */}
      <div className="flex-1 min-h-0 overflow-auto p-3">
        {!penData?.summary ? (
          <div className="p-8 text-center text-slate-500 font-semibold bg-white rounded-xl border border-slate-200">
            {loadingPen ? 'Memuat data Kas Penampung...' : 'Belum ada data untuk periode ini.'}
          </div>
        ) : activeSubTab === 'REKAP' ? (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 font-extrabold text-blue-950 text-xs">
              📥 Rekap Setoran Cabang ke Penampung ({penBulan})
            </div>
            <div className="overflow-auto">
              <table className="w-full border-collapse text-xs whitespace-nowrap">
                <thead className="bg-sky-800 text-white">
                  <tr>
                    <th className="p-2.5 text-left">Cabang</th>
                    <th className="p-2.5 text-right">Setor Cash</th>
                    <th className="p-2.5 text-right">Setor Transfer</th>
                    <th className="p-2.5 text-right">Total Masuk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(penData.rekapPerCabang || []).map((c: any) => (
                    <tr key={c.cabang} className="hover:bg-sky-50/60">
                      <td className="p-2.5 font-bold text-blue-950">{c.cabang}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtRp(c.setorCash)}</td>
                      <td className="p-2.5 text-right tabular-nums">{fmtRp(c.setorTransfer)}</td>
                      <td className="p-2.5 text-right font-extrabold text-emerald-700 tabular-nums">
                        {fmtRp(c.totalMasuk)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeSubTab === 'KELUAR' ? (
          <div className="bg-white rounded-xl border border-amber-200 shadow-xs overflow-hidden">
            <div className="bg-amber-50 px-4 py-2 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-amber-950 text-xs">
                💸 Pengeluaran &amp; Lain-lain ({pengeluaranRows.length})
              </span>
              <div className="flex items-center gap-3 text-[11px] tabular-nums">
                <span className="text-emerald-800 font-bold">
                  Keluar Cash: {fmtRp(penData.summary.totalKeluarCash || 0)}
                </span>
                <span className="text-sky-800 font-bold">
                  Keluar TF: {fmtRp(penData.summary.totalKeluarTransfer || 0)}
                </span>
                <span className="font-black text-amber-900">
                  Total: {fmtRp(penData.summary.totalKeluarNonGudang)}
                </span>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitPenampung(
                  { ...formKeluar, cabangTerkait: 'ALL' },
                  () => setFormKeluar((p) => ({ ...p, uraian: '', nominal: '' }))
                );
              }}
              className="p-3 bg-amber-50/40 border-b border-amber-100 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs"
            >
              <input
                type="date"
                value={formKeluar.tanggal}
                onChange={(e) => setFormKeluar({ ...formKeluar, tanggal: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg"
                required
              />
              <select
                value={formKeluar.kategori}
                onChange={(e) => setFormKeluar({ ...formKeluar, kategori: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg font-bold"
              >
                <option value="OPERASIONAL_PUSAT">OPERASIONAL</option>
                <option value="CICILAN_KENDARAAN">CICILAN</option>
                <option value="PERAWATAN ARMADA">ARMADA</option>
                <option value="ORDER_ATK">ATK</option>
                <option value="SETOR_OWNER">OWNER</option>
                <option value="MASUK_LAIN">MASUK LAIN</option>
              </select>
              <select
                value={formKeluar.metode}
                onChange={(e) => setFormKeluar({ ...formKeluar, metode: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg font-bold"
              >
                <option value="TRANSFER">TRANSFER (Rekening)</option>
                <option value="CASH">CASH (Tunai)</option>
              </select>
              <input
                type="text"
                placeholder="Uraian..."
                value={formKeluar.uraian}
                onChange={(e) => setFormKeluar({ ...formKeluar, uraian: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg"
                required
              />
              <input
                type="number"
                placeholder="Nominal"
                value={formKeluar.nominal}
                onChange={(e) => setFormKeluar({ ...formKeluar, nominal: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg text-right font-bold"
                required
              />
              <button
                type="submit"
                disabled={savingPen}
                className="px-3 py-1.5 bg-amber-800 hover:bg-amber-900 text-white font-bold rounded-lg cursor-pointer"
              >
                + Simpan
              </button>
            </form>
            <div className="overflow-auto">
              <table className="w-full border-collapse text-xs whitespace-nowrap">
                <thead className="bg-amber-900 text-white sticky top-0 z-10">
                  <tr>
                    <th className="p-2.5 text-left">Tanggal</th>
                    <th className="p-2.5 text-left">Kategori</th>
                    <th className="p-2.5 text-center">Metode</th>
                    <th className="p-2.5 text-left">Uraian</th>
                    <th className="p-2.5 text-right">Nominal</th>
                    <th className="p-2.5 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pengeluaranRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">
                        Belum ada pengeluaran &amp; lain-lain periode ini.
                      </td>
                    </tr>
                  ) : (
                    pengeluaranRows.map((m: any) => {
                      const isFromArmada = String(m.externalRef || '').startsWith('ARM-MNT-');
                      const isCash = String(m.metode || 'TRANSFER').toUpperCase() === 'CASH';
                      return (
                        <tr key={m.id} className="hover:bg-amber-50/30">
                          <td className="p-2 font-semibold">{m.tanggal}</td>
                          <td className="p-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                m.kategori === 'PERAWATAN ARMADA'
                                  ? 'bg-teal-100 text-teal-900'
                                  : m.jenis === 'MASUK'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {m.kategori}
                            </span>
                          </td>
                          <td className="p-2 text-center">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                isCash
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {isCash ? 'CASH' : 'TF'}
                            </span>
                          </td>
                          <td className="p-2">
                            {m.uraian}
                            {isFromArmada && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[9px] font-bold">
                                🔗 ARMADA
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-right font-extrabold tabular-nums">
                            {fmtRp(m.nominal)}
                          </td>
                          <td className="p-2 text-center">
                            {isFromArmada ? (
                              <span className="text-[10px] text-slate-400">Via Armada</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => hapusPenampung(m.id)}
                                className="text-rose-600 hover:underline font-bold cursor-pointer"
                              >
                                Hapus
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeSubTab === 'BANK' ? (
          <div className="bg-white rounded-xl border border-teal-200 shadow-xs overflow-hidden">
            <div className="bg-teal-50 px-4 py-2 border-b border-teal-200 flex items-center justify-between text-xs">
              <span className="font-extrabold text-teal-950">
                🏧 Setor Tunai ke Bank ({setorBankRows.length})
              </span>
              <span className="font-black text-teal-800 tabular-nums">
                {fmtRp(penData.summary.totalSetorBank)}
              </span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitPenampung(
                  { ...formBank, kategori: 'SETOR_TUNAI_BANK', metode: 'CASH', cabangTerkait: 'ALL' },
                  () => setFormBank((p) => ({ ...p, uraian: '', nominal: '' }))
                );
              }}
              className="p-3 bg-teal-50/40 border-b border-teal-100 grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs"
            >
              <input
                type="date"
                value={formBank.tanggal}
                onChange={(e) => setFormBank({ ...formBank, tanggal: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg"
                required
              />
              <input
                type="text"
                placeholder="Nama Bank / No. Slip..."
                value={formBank.uraian}
                onChange={(e) => setFormBank({ ...formBank, uraian: e.target.value })}
                className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg"
                required
              />
              <input
                type="number"
                placeholder="Nominal"
                value={formBank.nominal}
                onChange={(e) => setFormBank({ ...formBank, nominal: e.target.value })}
                className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg text-right font-bold"
                required
              />
              <button
                type="submit"
                disabled={savingPen}
                className="px-3 py-1.5 bg-teal-800 hover:bg-teal-900 text-white font-bold rounded-lg cursor-pointer"
              >
                + Setor
              </button>
            </form>
            <div className="overflow-auto">
              <table className="w-full border-collapse text-xs whitespace-nowrap">
                <thead className="bg-teal-900 text-white sticky top-0 z-10">
                  <tr>
                    <th className="p-2.5 text-left">Tanggal</th>
                    <th className="p-2.5 text-left">Uraian / Bank</th>
                    <th className="p-2.5 text-right">Nominal</th>
                    <th className="p-2.5 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {setorBankRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400">
                        Belum ada setor tunai (bank) periode ini.
                      </td>
                    </tr>
                  ) : (
                    setorBankRows.map((m: any) => (
                      <tr key={m.id} className="hover:bg-teal-50/30">
                        <td className="p-2 font-semibold">{m.tanggal}</td>
                        <td className="p-2">{m.uraian}</td>
                        <td className="p-2 text-right font-extrabold text-teal-800 tabular-nums">
                          {fmtRp(m.nominal)}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => hapusPenampung(m.id)}
                            className="text-rose-600 hover:underline font-bold cursor-pointer"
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
        ) : (
          <div className="space-y-3">
            <div className="bg-white rounded-xl border border-indigo-200 shadow-xs overflow-hidden">
              <div className="bg-indigo-50 px-4 py-2 border-b border-indigo-200 flex items-center justify-between text-xs">
                <span className="font-extrabold text-indigo-950">
                  📤 Setor ke Pusat — Estimasi Jatuh Tempo H+4 ({penBulan})
                </span>
                <span className="font-black text-indigo-800 tabular-nums">
                  Sudah: {fmtRp(penData.summary.totalSetorPusat)}
                </span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitPenampung(
                    { ...formPusat, kategori: 'SETOR_PUSAT', metode: 'TRANSFER' },
                    () => setFormPusat((p) => ({ ...p, uraian: '', nominal: '' }))
                  );
                }}
                className="p-3 bg-indigo-50/40 border-b border-indigo-100 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs"
              >
                <input
                  type="date"
                  value={formPusat.tanggal}
                  onChange={(e) => setFormPusat({ ...formPusat, tanggal: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg"
                  required
                />
                <select
                  value={formPusat.cabangTerkait}
                  onChange={(e) => setFormPusat({ ...formPusat, cabangTerkait: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg font-bold"
                >
                  <option value="PURWOKERTO">PWT</option>
                  <option value="CILACAP">CLP</option>
                  <option value="PURBALINGGA">PBG</option>
                  <option value="BANJARNEGARA">BNR</option>
                  <option value="KEBUMEN">KBM</option>
                  <option value="BANYUMAS SELATAN">BMS</option>
                </select>
                <input
                  type="text"
                  placeholder="No. Bukti / Ket TF..."
                  value={formPusat.uraian}
                  onChange={(e) => setFormPusat({ ...formPusat, uraian: e.target.value })}
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg"
                  required
                />
                <input
                  type="number"
                  placeholder="Nominal"
                  value={formPusat.nominal}
                  onChange={(e) => setFormPusat({ ...formPusat, nominal: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg text-right font-bold"
                  required
                />
                <button
                  type="submit"
                  disabled={savingPen}
                  className="px-3 py-1.5 bg-indigo-900 hover:bg-indigo-950 text-white font-bold rounded-lg cursor-pointer"
                >
                  + Setor
                </button>
              </form>
              <div className="overflow-auto">
                <table className="w-full border-collapse text-xs whitespace-nowrap">
                  <thead className="bg-indigo-900 text-white sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 text-left">Jatuh Tempo (H+4)</th>
                      <th className="p-2.5 text-left">Cabang</th>
                      <th className="p-2.5 text-right">Estimasi Setor</th>
                      <th className="p-2.5 text-right">Sudah Setor</th>
                      <th className="p-2.5 text-right">Sisa</th>
                      <th className="p-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {jadwalPusat.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-400">
                          Belum ada estimasi jatuh tempo H+4 pada bulan {penBulan}.
                        </td>
                      </tr>
                    ) : (
                      jadwalPusat.map((j: any) => (
                        <tr key={j.key || j.tglJatuhTempoISO} className="hover:bg-indigo-50/30">
                          <td className="p-2 font-bold text-indigo-950">
                            {j.tglJatuhTempo}{' '}
                            <span className="text-[10px] text-slate-400 font-normal">
                              (Trx: {j.tglTransaksi})
                            </span>
                          </td>
                          <td className="p-2 text-[11px] font-bold text-slate-600">
                            {j.cabang || '-'}
                          </td>
                          <td className="p-2 text-right font-semibold tabular-nums">
                            {fmtRp(j.kewajiban)}
                          </td>
                          <td className="p-2 text-right font-bold text-emerald-700 tabular-nums">
                            {fmtRp(j.sudahSetor)}
                          </td>
                          <td className="p-2 text-right font-black text-rose-700 tabular-nums">
                            {fmtRp(Math.max(0, j.sisa))}
                          </td>
                          <td className="p-2 text-center">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                j.sisa <= 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : j.isLewat
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {j.sisa <= 0 ? 'LUNAS' : j.isLewat ? 'JATUH TEMPO' : 'BELUM JT'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {setorPusatRows.length > 0 && (
              <div className="bg-white rounded-xl border border-indigo-100 shadow-xs p-3">
                <div className="text-xs font-extrabold text-indigo-900 mb-2">
                  Riwayat Transfer Setor Pusat ({setorPusatRows.length})
                </div>
                <div className="space-y-1.5">
                  {setorPusatRows.map((m: any) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between text-xs bg-indigo-50/40 px-3 py-1.5 rounded-lg border border-indigo-100"
                    >
                      <span>
                        <b>{m.tanggal}</b> ({m.cabangTerkait}) — {m.uraian}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-indigo-800 tabular-nums">
                          {fmtRp(m.nominal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => hapusPenampung(m.id)}
                          className="text-rose-600 hover:underline font-bold cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}