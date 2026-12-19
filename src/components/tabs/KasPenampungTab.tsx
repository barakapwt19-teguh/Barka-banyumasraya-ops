'use client';

import React, { useCallback, useEffect, useState } from 'react';

interface KasPenampungTabProps {
  fmtRp: (n: number) => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
}

export default function KasPenampungTab({ fmtRp, notify }: KasPenampungTabProps) {
  const todayIsoPen = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const [penBulan, setPenBulan] = useState(() => todayIsoPen.slice(0, 7));
  const [penData, setPenData] = useState<any>(null);
  const [loadingPen, setLoadingPen] = useState(false);
  const [savingPen, setSavingPen] = useState(false);

  const [formKeluar, setFormKeluar] = useState({
    tanggal: todayIsoPen,
    kategori: 'OPERASIONAL_PUSAT',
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

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-clip text-xs">
      {/* STICKY HEADER KARTU TAB */}
      <div className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur border-b border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-extrabold text-sm text-blue-950">
            🏦 Kas Penampung — {penBulan}
          </h2>
          <p className="text-[10px] text-slate-500">
            Pantau saldo cash &amp; rekening, pengeluaran &amp; lain-lain, estimasi kewajiban setor pusat (H+4) &amp; setor tunai bank.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={penBulan}
            onChange={(e) => setPenBulan(e.target.value)}
            className="px-2.5 py-1 border border-slate-300 rounded-lg font-bold bg-white"
          />
          <button
            type="button"
            onClick={loadPenampung}
            className="px-3 py-1 bg-blue-800 hover:bg-blue-900 text-white font-bold rounded-lg cursor-pointer"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* ISI KONTEN */}
      <div className="p-3.5 space-y-3.5">
        {!penData?.summary ? (
          <div className="p-6 text-center text-slate-400">
            {loadingPen ? 'Memuat data Kas Penampung...' : 'Belum ada data untuk periode ini.'}
          </div>
        ) : (
          <>
            {/* 6 KARTU RINGKASAN */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="bg-gradient-to-br from-white to-emerald-50/80 p-3 rounded-xl border border-emerald-200">
                <p className="text-[10px] font-bold text-slate-500">Saldo Cash (Tunai)</p>
                <p className="text-base font-black text-emerald-700 mt-1">
                  {fmtRp(penData.summary.saldoCash)}
                </p>
                <p className="text-[9px] text-slate-400 mt-0.5">
                  Masuk {fmtRp(penData.summary.totalSetorCashCabang)} − Bank {fmtRp(penData.summary.totalSetorBank)}
                </p>
              </div>

              <div className="bg-gradient-to-br from-white to-sky-50/80 p-3 rounded-xl border border-sky-200">
                <p className="text-[10px] font-bold text-slate-500">Saldo Rekening (Bank)</p>
                <p className="text-base font-black text-sky-800 mt-1">
                  {fmtRp(penData.summary.saldoRekening)}
                </p>
                <p className="text-[9px] text-slate-400 mt-0.5">
                  TF Cabang + Setor − Keluar − Pusat
                </p>
              </div>

              <div className="bg-gradient-to-r from-blue-950 to-sky-900 text-white p-3 rounded-xl shadow-sm">
                <p className="text-[10px] font-bold text-sky-200 uppercase">Total Saldo</p>
                <p className="text-base font-black mt-1">
                  {fmtRp(penData.summary.totalSaldo)}
                </p>
                <p className="text-[9px] text-sky-200/90 mt-0.5">Cash + Rekening Bank</p>
              </div>

              <div className="bg-gradient-to-br from-white to-amber-50/80 p-3 rounded-xl border border-amber-200">
                <p className="text-[10px] font-bold text-slate-500">Total Pengeluaran</p>
                <p className="text-base font-black text-amber-700 mt-1">
                  {fmtRp(penData.summary.totalKeluarNonGudang)}
                </p>
                <p className="text-[9px] text-slate-400 mt-0.5">Armada, Cicilan, ATK, dll</p>
              </div>

              <div className="bg-gradient-to-br from-white to-indigo-50/80 p-3 rounded-xl border border-indigo-200">
                <p className="text-[10px] font-bold text-slate-500">Total Setor Pusat</p>
                <p className="text-base font-black text-indigo-800 mt-1">
                  {fmtRp(penData.summary.totalSetorPusat)}
                </p>
                <p className="text-[9px] text-rose-600 font-bold mt-0.5">
                  Sisa H+4: {fmtRp(Math.round(penData.summary.sisaKewajibanJatuhTempoH4))}
                </p>
              </div>

              <div className="bg-gradient-to-br from-white to-rose-50/80 p-3 rounded-xl border border-rose-200 flex flex-col justify-between">
                <p className="text-[10px] font-bold text-rose-800">
                  Belum Setor Pusat (6 Cabang)
                </p>
                {(() => {
                  const belumSetorPusat = (penData.jadwalSetorPusatPerTanggal || []).reduce(
                    (sum: number, j: any) => sum + Number(j.sisa || 0),
                    0
                  );
                  const totalSaldoPen = Number(penData.summary.totalSaldo || 0);
                  const selisih = totalSaldoPen - belumSetorPusat;
                  return (
                    <>
                      <p className="text-base font-black text-rose-700 mt-1">
                        {fmtRp(belumSetorPusat)}
                      </p>
                      <p
                        className={`text-[9px] font-extrabold mt-0.5 ${
                          selisih >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        Total Saldo − Total Kewajiban = {selisih >= 0 ? '+' : ''}
                        {fmtRp(selisih)}
                      </p>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* BARIS 1: REKAP SETORAN CABANG (KIRI) | PENGELUARAN & LAIN-LAIN (KANAN) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-5 border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 border-b font-extrabold text-blue-950">
                  📥 Rekap Setoran Cabang ke Penampung
                </div>
                <div className="overflow-auto">
                  <table className="w-full border-collapse text-[11px] whitespace-nowrap">
                    <thead className="bg-blue-950 text-white">
                      <tr>
                        <th className="p-2 text-left">Cabang</th>
                        <th className="p-2 text-right">Setor Cash</th>
                        <th className="p-2 text-right">Setor Transfer</th>
                        <th className="p-2 text-right">Total Masuk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(penData.rekapPerCabang || []).map((c: any) => (
                        <tr key={c.cabang} className="hover:bg-slate-50">
                          <td className="p-2 font-bold text-blue-950">{c.cabang}</td>
                          <td className="p-2 text-right">{fmtRp(c.setorCash)}</td>
                          <td className="p-2 text-right">{fmtRp(c.setorTransfer)}</td>
                          <td className="p-2 text-right font-extrabold text-emerald-700">
                            {fmtRp(c.totalMasuk)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-7 border border-amber-200 rounded-lg overflow-hidden flex flex-col">
                <div className="bg-amber-50/70 px-3 py-2 border-b border-amber-200 flex items-center justify-between">
                  <span className="font-extrabold text-amber-950">
                    💸 Pengeluaran &amp; Lain-lain ({pengeluaranRows.length})
                  </span>
                  <span className="text-[11px] font-black text-amber-800">
                    {fmtRp(penData.summary.totalKeluarNonGudang)}
                  </span>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitPenampung(
                      { ...formKeluar, cabangTerkait: 'ALL' },
                      () => setFormKeluar((p) => ({ ...p, uraian: '', nominal: '' }))
                    );
                  }}
                  className="p-2 bg-amber-50/30 border-b border-amber-100 grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]"
                >
                  <input
                    type="date"
                    value={formKeluar.tanggal}
                    onChange={(e) => setFormKeluar({ ...formKeluar, tanggal: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded"
                    required
                  />
                  <select
                    value={formKeluar.kategori}
                    onChange={(e) => setFormKeluar({ ...formKeluar, kategori: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded font-bold"
                  >
                    <option value="OPERASIONAL_PUSAT">OPERASIONAL</option>
                    <option value="CICILAN_KENDARAAN">CICILAN</option>
                    <option value="PERAWATAN ARMADA">ARMADA</option>
                    <option value="ORDER_ATK">ATK</option>
                    <option value="SETOR_OWNER">OWNER</option>
                    <option value="MASUK_LAIN">MASUK LAIN</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Uraian..."
                    value={formKeluar.uraian}
                    onChange={(e) => setFormKeluar({ ...formKeluar, uraian: e.target.value })}
                    className="col-span-2 sm:col-span-1 px-2 py-1 border border-slate-300 bg-white rounded"
                    required
                  />
                  <input
                    type="number"
                    placeholder="Nominal"
                    value={formKeluar.nominal}
                    onChange={(e) => setFormKeluar({ ...formKeluar, nominal: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded text-right font-bold"
                    required
                  />
                  <button
                    type="submit"
                    disabled={savingPen}
                    className="px-2 py-1 bg-amber-800 hover:bg-amber-900 text-white font-bold rounded cursor-pointer"
                  >
                    + Simpan
                  </button>
                </form>
                <div className="overflow-auto max-h-60">
                  <table className="w-full border-collapse text-[11px] whitespace-nowrap">
                    <thead className="bg-amber-900 text-white sticky top-0 z-10">
                      <tr>
                        <th className="p-2 text-left">Tanggal</th>
                        <th className="p-2 text-left">Kategori</th>
                        <th className="p-2 text-left">Uraian</th>
                        <th className="p-2 text-right">Nominal</th>
                        <th className="p-2 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {pengeluaranRows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-4 text-center text-slate-400">
                            Belum ada pengeluaran &amp; lain-lain periode ini.
                          </td>
                        </tr>
                      ) : (
                        pengeluaranRows.map((m: any) => {
                          const isFromArmada = String(m.externalRef || '').startsWith('ARM-MNT-');
                          return (
                            <tr key={m.id} className="hover:bg-amber-50/30">
                              <td className="p-2 font-semibold">{m.tanggal}</td>
                              <td className="p-2">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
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
                              <td className="p-2">
                                {m.uraian}
                                {isFromArmada && (
                                  <span className="ml-1 px-1 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[9px] font-bold">
                                    🔗 ARMADA
                                  </span>
                                )}
                              </td>
                              <td className="p-2 text-right font-extrabold">{fmtRp(m.nominal)}</td>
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
            </div>

            {/* BARIS 2: SETOR PUSAT H+4 (KIRI) | SETOR TUNAI BANK (KANAN) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="border border-indigo-200 rounded-lg overflow-hidden">
                <div className="bg-indigo-50/70 px-3 py-2 border-b border-indigo-200 flex items-center justify-between">
                  <span className="font-extrabold text-indigo-950">
                    📤 Setor ke Pusat — Estimasi Jatuh Tempo H+4 ({penBulan})
                  </span>
                  <span className="text-[11px] font-black text-indigo-800">
                    Sudah: {fmtRp(penData.summary.totalSetorPusat)}
                  </span>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitPenampung(
                      { ...formPusat, kategori: 'SETOR_PUSAT' },
                      () => setFormPusat((p) => ({ ...p, uraian: '', nominal: '' }))
                    );
                  }}
                  className="p-2 bg-indigo-50/30 border-b border-indigo-100 grid grid-cols-2 sm:grid-cols-6 gap-1.5 text-[11px]"
                >
                  <input
                    type="date"
                    value={formPusat.tanggal}
                    onChange={(e) => setFormPusat({ ...formPusat, tanggal: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded"
                    required
                  />
                  <select
                    value={formPusat.cabangTerkait}
                    onChange={(e) => setFormPusat({ ...formPusat, cabangTerkait: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded font-bold"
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
                    className="col-span-2 px-2 py-1 border border-slate-300 bg-white rounded"
                    required
                  />
                  <input
                    type="number"
                    placeholder="Nominal"
                    value={formPusat.nominal}
                    onChange={(e) => setFormPusat({ ...formPusat, nominal: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded text-right font-bold"
                    required
                  />
                  <button
                    type="submit"
                    disabled={savingPen}
                    className="px-2 py-1 bg-indigo-900 hover:bg-indigo-950 text-white font-bold rounded cursor-pointer"
                  >
                    + Setor
                  </button>
                </form>
                <div className="overflow-auto max-h-64">
                  <table className="w-full border-collapse text-[11px] whitespace-nowrap">
                    <thead className="bg-indigo-900 text-white sticky top-0 z-10">
                      <tr>
                        <th className="p-2 text-left">Jatuh Tempo (H+4)</th>
                        <th className="p-2 text-left">Cabang</th>
                        <th className="p-2 text-right">Estimasi Setor</th>
                        <th className="p-2 text-right">Sudah Setor</th>
                        <th className="p-2 text-right">Sisa</th>
                        <th className="p-2 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {jadwalPusat.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-slate-400">
                            Belum ada estimasi jatuh tempo H+4 pada bulan {penBulan}.
                          </td>
                        </tr>
                      ) : (
                        jadwalPusat.map((j: any) => (
                          <tr key={j.key || j.tglJatuhTempoISO} className="hover:bg-indigo-50/30">
                            <td className="p-2 font-bold text-indigo-950">
                              {j.tglJatuhTempo}
                              <span className="block text-[9px] text-slate-400 font-normal">
                                Trx: {j.tglTransaksi}
                              </span>
                            </td>
                            <td className="p-2 text-[10px] font-bold text-slate-600">{j.cabang || '-'}</td>
                            <td className="p-2 text-right font-semibold">{fmtRp(j.kewajiban)}</td>
                            <td className="p-2 text-right font-bold text-emerald-700">{fmtRp(j.sudahSetor)}</td>
                            <td className="p-2 text-right font-black text-rose-700">{fmtRp(Math.max(0, j.sisa))}</td>
                            <td className="p-2 text-center">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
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
                {setorPusatRows.length > 0 && (
                  <div className="border-t border-indigo-100 bg-indigo-50/20 p-2 max-h-32 overflow-auto">
                    <div className="text-[10px] font-bold text-indigo-900 mb-1">
                      Riwayat Transfer Setor Pusat ({setorPusatRows.length}):
                    </div>
                    <div className="space-y-1">
                      {setorPusatRows.map((m: any) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between text-[10px] bg-white px-2 py-1 rounded border border-indigo-100"
                        >
                          <span>
                            <b>{m.tanggal}</b> ({m.cabangTerkait}) — {m.uraian}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-indigo-800">{fmtRp(m.nominal)}</span>
                            <button
                              type="button"
                              onClick={() => hapusPenampung(m.id)}
                              className="text-rose-600 font-bold cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="border border-teal-200 rounded-lg overflow-hidden">
                <div className="bg-teal-50/70 px-3 py-2 border-b border-teal-200 flex items-center justify-between">
                  <span className="font-extrabold text-teal-950">
                    🏧 Setor Tunai ke Bank ({setorBankRows.length})
                  </span>
                  <span className="text-[11px] font-black text-teal-800">
                    {fmtRp(penData.summary.totalSetorBank)}
                  </span>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitPenampung(
                      { ...formBank, kategori: 'SETOR_TUNAI_BANK', cabangTerkait: 'ALL' },
                      () => setFormBank((p) => ({ ...p, uraian: '', nominal: '' }))
                    );
                  }}
                  className="p-2 bg-teal-50/30 border-b border-teal-100 grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]"
                >
                  <input
                    type="date"
                    value={formBank.tanggal}
                    onChange={(e) => setFormBank({ ...formBank, tanggal: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Nama Bank / No. Slip..."
                    value={formBank.uraian}
                    onChange={(e) => setFormBank({ ...formBank, uraian: e.target.value })}
                    className="col-span-2 px-2 py-1 border border-slate-300 bg-white rounded"
                    required
                  />
                  <input
                    type="number"
                    placeholder="Nominal"
                    value={formBank.nominal}
                    onChange={(e) => setFormBank({ ...formBank, nominal: e.target.value })}
                    className="px-2 py-1 border border-slate-300 bg-white rounded text-right font-bold"
                    required
                  />
                  <button
                    type="submit"
                    disabled={savingPen}
                    className="px-2 py-1 bg-teal-800 hover:bg-teal-900 text-white font-bold rounded cursor-pointer"
                  >
                    + Setor
                  </button>
                </form>
                <div className="overflow-auto max-h-64">
                  <table className="w-full border-collapse text-[11px] whitespace-nowrap">
                    <thead className="bg-teal-900 text-white sticky top-0 z-10">
                      <tr>
                        <th className="p-2 text-left">Tanggal</th>
                        <th className="p-2 text-left">Uraian / Bank</th>
                        <th className="p-2 text-right">Nominal</th>
                        <th className="p-2 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {setorBankRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-4 text-center text-slate-400">
                            Belum ada setor tunai (bank) periode ini.
                          </td>
                        </tr>
                      ) : (
                        setorBankRows.map((m: any) => (
                          <tr key={m.id} className="hover:bg-teal-50/30">
                            <td className="p-2 font-semibold">{m.tanggal}</td>
                            <td className="p-2">{m.uraian}</td>
                            <td className="p-2 text-right font-extrabold text-teal-800">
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
            </div>
          </>
        )}
      </div>
    </div>
  );
}