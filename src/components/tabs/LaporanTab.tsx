'use client';

import React, { useCallback, useEffect, useState } from 'react';

interface LaporanTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  fmtRp: (n: number) => string;
  todayWibISO: () => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
}

export default function LaporanTab({
  activeCabang,
  CabangSelectorCompact,
  fmtRp,
  todayWibISO,
  notify,
}: LaporanTabProps) {
  const [lapBulan, setLapBulan] = useState(() => new Date().toISOString().slice(0, 7));
  const [lapRows, setLapRows] = useState<any[]>([]);
  const [lapDailyRows, setLapDailyRows] = useState<any[]>([]);
  const [lapDailyTotals, setLapDailyTotals] = useState<any>(null);
  const [lapRecon, setLapRecon] = useState<any>(null);
  const [lapAdjForm, setLapAdjForm] = useState({
    hutangAplikasi: '',
    saldoAwal: '',
    orderAtk: '',
    cicilanKendaraan: '',
    penyesuaianLain: '',
    catatan: '',
  });
  const [loadingLap, setLoadingLap] = useState(false);
  const [savingLapAdj, setSavingLapAdj] = useState(false);
  const [lapDailyAdjForm, setLapDailyAdjForm] = useState({
    tanggal: todayWibISO(),
    kategori: 'ORDER ATK',
    nominal: '',
    keterangan: '',
  });
  const [savingDailyAdj, setSavingDailyAdj] = useState(false);

  const loadLaporan = useCallback(async () => {
    setLoadingLap(true);
    try {
      const res = await fetch(
        `/api/laporan?cabang=${encodeURIComponent(activeCabang)}&bulan=${encodeURIComponent(
          lapBulan
        )}`
      );
      const data = await res.json();
      if (data.ok) {
        setLapRows(data.summaryPerCabang || []);
        setLapDailyRows(data.dailyRows || []);
        setLapDailyTotals(data.dailyTotals || null);
        setLapRecon(data.reconciliation || null);
        if (data.reconciliation) {
          setLapAdjForm({
            hutangAplikasi: String(data.reconciliation.hutangAplikasi || 0),
            saldoAwal: String(data.reconciliation.saldoAwal || 0),
            orderAtk: String(data.reconciliation.orderAtk || 0),
            cicilanKendaraan: String(data.reconciliation.cicilanKendaraan || 0),
            penyesuaianLain: String(data.reconciliation.penyesuaianLain || 0),
            catatan: String(data.reconciliation.catatan || ''),
          });
        }
      }
    } finally {
      setLoadingLap(false);
    }
  }, [activeCabang, lapBulan]);

  useEffect(() => {
    loadLaporan();
  }, [loadLaporan]);

  async function tambahPenyesuaianHarian(e: React.FormEvent) {
    e.preventDefault();
    setSavingDailyAdj(true);
    try {
      const res = await fetch('/api/laporan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD_DAILY_ADJ',
          cabang: activeCabang,
          ...lapDailyAdjForm,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        notify(data.error || 'Gagal menambah penyesuaian', 'err');
      } else {
        setLapDailyAdjForm((prev) => ({ ...prev, nominal: '', keterangan: '' }));
        if (lapDailyAdjForm.tanggal.slice(0, 7) !== lapBulan) {
          setLapBulan(lapDailyAdjForm.tanggal.slice(0, 7));
        }
        await loadLaporan();
      }
    } finally {
      setSavingDailyAdj(false);
    }
  }

  async function hapusPenyesuaianHarian(id: number) {
    if (!confirm('Hapus item penyesuaian ini?')) return;
    const res = await fetch('/api/laporan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_DAILY_ADJ', id }),
    });
    const data = await res.json();
    if (data.ok) await loadLaporan();
  }

  const volTerima = lapRecon?.volTerima || { resi: 0, coly: 0, kg: 0, m3: 0 };
  const volKirim = lapRecon?.volKirim || { resi: 0, coly: 0, kg: 0, m3: 0 };
  const totTerima = Number(lapDailyTotals?.terimaTotal || 0);
  const totKirim = Number(lapDailyTotals?.kirimTotal || 0);
  const totPendapatan = totTerima + totKirim;
  const totFee = Number(lapDailyTotals?.feeTerima || 0) + Number(lapDailyTotals?.feeKirim || 0);
  const totPenyesuaian = Number(lapDailyTotals?.penyesuaianNominal || 0);
  const totKewajiban = Number(lapDailyTotals?.kewajibanSetor || 0);

  return (
    <div className="bg-white rounded-2xl border border-slate-300 shadow-sm overflow-hidden h-[calc(100vh-1.25rem)] flex flex-col text-xs">
      {/* 1. HEADER KARTU SLATE-BLUE (TERKUNCI DI ATAS) */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <div>
          <h2 className="font-extrabold text-sm text-white tracking-tight">
            📊 Laporan Bulanan &amp; Rekapitulasi Omset —{' '}
            {activeCabang === 'ALL' ? 'GABUNGAN 6 CABANG' : activeCabang}{' '}
            <span className="text-amber-300">({lapBulan})</span>
          </h2>
          <p className="text-[11px] text-slate-300">
            Ringkasan Omset Barang Terima &amp; Kirim, Input Penyesuaian &amp; Rincian Harian 1 Bulan Penuh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-white/95 text-slate-900 rounded-lg px-1 py-0.5 shadow-xs">
            {CabangSelectorCompact}
          </div>
          <div className="flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-lg px-2.5 py-1">
            <label className="font-bold text-sky-200 text-[11px]">Periode:</label>
            <input
              type="month"
              value={lapBulan}
              onChange={(e) => {
                const val = e.target.value;
                setLapBulan(val);
                if (val && lapDailyAdjForm.tanggal.slice(0, 7) !== val) {
                  setLapDailyAdjForm((prev) => ({ ...prev, tanggal: `${val}-01` }));
                }
              }}
              className="bg-transparent font-extrabold text-white text-[11px] focus:outline-none [color-scheme:dark]"
            />
          </div>
          <button
            onClick={loadLaporan}
            className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-lg text-[11px] shadow-xs transition cursor-pointer"
          >
            {loadingLap ? 'Memuat...' : '↻ Muat Laporan'}
          </button>
        </div>
      </div>

      {/* 2. RINGKASAN OMSET & FORM INPUT PENYESUAIAN */}
      <div className="grid grid-cols-1 xl:grid-cols-12 bg-slate-50/80 border-b border-slate-300 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 shrink-0">
        {/* KOLOM 1: OMSET BARANG TERIMA */}
        <div className="xl:col-span-3 px-3 py-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-extrabold text-sky-900 uppercase tracking-tight">
                📥 Omset Barang Terima
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[9.5px] font-bold">
                {Number(volTerima.resi || 0).toLocaleString('id-ID')} Resi •{' '}
                {Number(volTerima.coly || 0).toLocaleString('id-ID')} Coly
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-1">
              <span className="text-[15px] font-black text-sky-950 tabular-nums">
                {fmtRp(totTerima)}
              </span>
              <span className="text-[9.5px] text-slate-500 font-semibold">
                {Number(volTerima.kg || 0).toLocaleString('id-ID')} Kg •{' '}
                {Number(volTerima.m3 || 0).toLocaleString('id-ID')} M3
              </span>
            </div>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-200/80 grid grid-cols-3 gap-1 text-[9.5px]">
            <div>
              <span className="text-slate-500 block">Tunai</span>
              <span className="font-bold text-slate-800 tabular-nums">
                {fmtRp(Number(lapDailyTotals?.terimaTunai || 0))}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Tujuan</span>
              <span className="font-bold text-slate-800 tabular-nums">
                {fmtRp(Number(lapDailyTotals?.terimaTujuan || 0))}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">VA</span>
              <span className="font-bold text-slate-800 tabular-nums">
                {fmtRp(Number(lapDailyTotals?.terimaVa || 0))}
              </span>
            </div>
          </div>
        </div>

        {/* KOLOM 2: OMSET BARANG KIRIM */}
        <div className="xl:col-span-3 px-3 py-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-extrabold text-teal-900 uppercase tracking-tight">
                📤 Omset Barang Kirim
              </span>
              <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 text-[9.5px] font-bold">
                {Number(volKirim.resi || 0).toLocaleString('id-ID')} Resi •{' '}
                {Number(volKirim.coly || 0).toLocaleString('id-ID')} Coly
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-1">
              <span className="text-[15px] font-black text-teal-950 tabular-nums">
                {fmtRp(totKirim)}
              </span>
              <span className="text-[9.5px] text-slate-500 font-semibold">
                {Number(volKirim.kg || 0).toLocaleString('id-ID')} Kg •{' '}
                {Number(volKirim.m3 || 0).toLocaleString('id-ID')} M3
              </span>
            </div>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-200/80 grid grid-cols-3 gap-1 text-[9.5px]">
            <div>
              <span className="text-slate-500 block">Tunai</span>
              <span className="font-bold text-slate-800 tabular-nums">
                {fmtRp(Number(lapDailyTotals?.kirimTunai || 0))}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Tujuan</span>
              <span className="font-bold text-slate-800 tabular-nums">
                {fmtRp(Number(lapDailyTotals?.kirimTujuan || 0))}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">VA</span>
              <span className="font-bold text-slate-800 tabular-nums">
                {fmtRp(Number(lapDailyTotals?.kirimVa || 0))}
              </span>
            </div>
          </div>
        </div>

        {/* KOLOM 3: TOTAL PENDAPATAN, FEE & KEWAJIBAN SETOR */}
        <div className="xl:col-span-3 px-3 py-2 flex flex-col justify-between bg-blue-50/40">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-extrabold text-blue-950 uppercase tracking-tight">
                💰 Total Pendapatan &amp; Setor
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[9.5px] font-bold">
                Fee: {fmtRp(Math.round(totFee))}
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-1">
              <span className="text-[15px] font-black text-blue-950 tabular-nums">
                {fmtRp(totPendapatan)}
              </span>
              <span className="text-[9.5px] font-bold text-purple-800">
                Penyesuaian: {fmtRp(Math.round(totPenyesuaian))}
              </span>
            </div>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-200/80 grid grid-cols-3 gap-1 text-[9.5px]">
            <div>
              <span className="text-slate-500 block">Fee Terima</span>
              <span className="font-bold text-emerald-700 tabular-nums">
                {fmtRp(Math.round(Number(lapDailyTotals?.feeTerima || 0)))}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Fee Kirim</span>
              <span className="font-bold text-emerald-700 tabular-nums">
                {fmtRp(Math.round(Number(lapDailyTotals?.feeKirim || 0)))}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Kewajiban Setor</span>
              <span className="font-extrabold text-blue-900 tabular-nums">
                {fmtRp(Math.round(totKewajiban))}
              </span>
            </div>
          </div>
        </div>

        {/* KOLOM 4: FORM INPUT PENYESUAIAN HARIAN */}
        <form
          onSubmit={tambahPenyesuaianHarian}
          className="xl:col-span-3 px-3 py-2 bg-purple-50/50 flex flex-col justify-between gap-1.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-extrabold text-purple-950 uppercase tracking-tight">
              📝 Input Penyesuaian Setoran
            </span>
            <span className="text-[9px] text-purple-700 font-semibold whitespace-nowrap">
              (+ tambah / − kurang)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              required
              value={lapDailyAdjForm.tanggal}
              onChange={(e) => setLapDailyAdjForm({ ...lapDailyAdjForm, tanggal: e.target.value })}
              disabled={activeCabang === 'ALL'}
              className="w-full min-w-0 px-1.5 py-1 border border-slate-300 rounded bg-white text-[10.5px] font-bold text-slate-800"
            />
            <select
              value={lapDailyAdjForm.kategori}
              onChange={(e) => setLapDailyAdjForm({ ...lapDailyAdjForm, kategori: e.target.value })}
              disabled={activeCabang === 'ALL'}
              className="w-full min-w-0 px-1.5 py-1 border border-slate-300 rounded bg-white text-[10.5px] font-bold text-slate-800"
            >
              <option value="ORDER ATK">Order ATK &amp; Barcode</option>
              <option value="CICILAN KENDARAAN">Cicilan Kendaraan</option>
              <option value="KLAIM BARANG">Klaim Barang (-)</option>
              <option value="PENYESUAIAN LAIN">Penyesuaian Lain</option>
            </select>
          </div>

          <div className="grid grid-cols-12 gap-1">
            <input
              type="number"
              required
              placeholder="Nominal"
              value={lapDailyAdjForm.nominal}
              onChange={(e) => setLapDailyAdjForm({ ...lapDailyAdjForm, nominal: e.target.value })}
              disabled={activeCabang === 'ALL'}
              className="col-span-4 min-w-0 px-1.5 py-1 border border-slate-300 rounded bg-white text-[10.5px] font-extrabold text-right text-slate-900"
            />
            <input
              type="text"
              placeholder="Keterangan..."
              value={lapDailyAdjForm.keterangan}
              onChange={(e) =>
                setLapDailyAdjForm({ ...lapDailyAdjForm, keterangan: e.target.value })
              }
              disabled={activeCabang === 'ALL'}
              className="col-span-5 min-w-0 px-1.5 py-1 border border-slate-300 rounded bg-white text-[10.5px] text-slate-800"
            />
            <button
              type="submit"
              disabled={savingDailyAdj || activeCabang === 'ALL'}
              title={
                activeCabang === 'ALL'
                  ? 'Pilih cabang spesifik untuk input penyesuaian'
                  : 'Simpan penyesuaian'
              }
              className="col-span-3 px-1.5 py-1 bg-purple-800 hover:bg-purple-900 disabled:bg-slate-400 text-white font-bold rounded text-[10.5px] cursor-pointer truncate"
            >
              {savingDailyAdj ? '...' : '+ Simpan'}
            </button>
          </div>
        </form>
      </div>

      {/* 3. SUB-HEADER TABEL HARIAN */}
      <div className="bg-slate-100 px-3.5 py-1.5 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <span className="font-extrabold text-slate-800 text-[11px]">
          📅 Rincian Harian Omset, Fee, Penyesuaian &amp; Kewajiban Setor ({lapBulan})
        </span>
        <span className="text-[10px] text-slate-600 font-medium">
          Kewajiban Setor = (Tujuan Terima − Fee Terima) + (Tunai Kirim − Fee Kirim) + Penyesuaian
        </span>
      </div>

      {/* 4. TABEL REKAP HARIAN 1 BULAN PENUH */}
      <div className="overflow-auto flex-1 min-h-0">
        <table className="w-full table-fixed border-collapse whitespace-nowrap text-[10px]">
          <colgroup>
            <col className="w-[62px]" />
            <col className="w-[64px]" />
            <col className="w-[68px]" />
            <col className="w-[62px]" />
            <col className="w-[72px]" />
            <col className="w-[64px]" />
            <col className="w-[64px]" />
            <col className="w-[62px]" />
            <col className="w-[70px]" />
            <col className="w-[66px]" />
            <col className="w-[62px]" />
            <col className="w-[64px]" />
            <col className="w-[105px]" />
            <col className="w-[76px]" />
            <col className="w-[74px]" />
            <col className="w-[74px]" />
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr className="text-white text-[9.5px] leading-tight">
              <th
                rowSpan={2}
                className="sticky left-0 z-30 py-1.5 px-1 bg-slate-900 border-r border-slate-700 text-center"
              >
                TANGGAL
              </th>
              <th colSpan={4} className="py-1 px-1 bg-sky-900 border-r border-sky-700 text-center">
                OMSET TERIMA - TERKIRIM
              </th>
              <th
                colSpan={4}
                className="py-1 px-1 bg-teal-900 border-r border-teal-700 text-center"
              >
                OMSET KIRIM
              </th>
              <th
                rowSpan={2}
                className="py-1.5 px-1 bg-emerald-900 border-r border-emerald-700 text-right"
              >
                FEE TERIMA
              </th>
              <th
                rowSpan={2}
                className="py-1.5 px-1 bg-emerald-800 border-r border-emerald-700 text-right"
              >
                FEE KIRIM
              </th>
              <th
                colSpan={2}
                className="py-1 px-1 bg-purple-900 border-r border-purple-700 text-center"
              >
                PENYESUAIAN
              </th>
              <th
                rowSpan={2}
                className="py-1 px-1.5 bg-blue-950 border-r border-blue-800 text-right whitespace-normal"
              >
                KEWAJIBAN
                <br />
                SETOR
              </th>
              <th
                rowSpan={2}
                className="py-1 px-1 bg-amber-800 border-r border-amber-700 text-right whitespace-normal"
              >
                ESTIMASI
                <br />
                (H+4)
              </th>
              <th rowSpan={2} className="py-1.5 px-1.5 bg-indigo-900 text-right">
                SETOR PUSAT
              </th>
            </tr>
            <tr className="text-white text-[9px] leading-tight">
              <th className="py-1 px-1 bg-sky-800 border-r border-sky-700 text-right">TUNAI</th>
              <th className="py-1 px-1 bg-sky-800 border-r border-sky-700 text-right">TUJUAN</th>
              <th className="py-1 px-1 bg-sky-800 border-r border-sky-700 text-right">VA</th>
              <th className="py-1 px-1.5 bg-sky-950 border-r border-sky-700 text-right">TOTAL</th>
              <th className="py-1 px-1 bg-teal-800 border-r border-teal-700 text-right">TUNAI</th>
              <th className="py-1 px-1 bg-teal-800 border-r border-teal-700 text-right">TUJUAN</th>
              <th className="py-1 px-1 bg-teal-800 border-r border-teal-700 text-right">VA</th>
              <th className="py-1 px-1.5 bg-teal-950 border-r border-teal-700 text-right">TOTAL</th>
              <th className="py-1 px-1 bg-purple-800 border-r border-purple-700 text-right">
                NOMINAL
              </th>
              <th className="py-1 px-1.5 bg-purple-950 border-r border-purple-700 text-left">
                KETERANGAN
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 tabular-nums">
            {loadingLap ? (
              <tr>
                <td colSpan={16} className="p-6 text-center text-slate-500 font-semibold">
                  Menghitung laporan harian &amp; bulanan...
                </td>
              </tr>
            ) : (
              lapDailyRows.map((d) => {
                const hasAct =
                  d.terimaTotal > 0 ||
                  d.kirimTotal > 0 ||
                  d.penyesuaianNominal !== 0 ||
                  d.setorPusatTransfer > 0 ||
                  d.estimasiSetorH4 > 0;
                return (
                  <tr
                    key={d.tanggalISO}
                    className={
                      hasAct ? 'hover:bg-sky-50/70 bg-white' : 'text-slate-400 bg-slate-50/40'
                    }
                  >
                    <td className="sticky left-0 z-10 bg-inherit py-1.5 px-1 font-bold text-center border-r border-slate-200 text-slate-800">
                      {d.tanggal}
                    </td>
                    <td className="py-1.5 px-1 text-right truncate">
                      {d.terimaTunai ? d.terimaTunai.toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="py-1.5 px-1 text-right truncate">
                      {d.terimaTujuan ? d.terimaTujuan.toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="py-1.5 px-1 text-right truncate">
                      {d.terimaVa ? d.terimaVa.toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-bold bg-sky-50/60 border-r border-slate-200 text-sky-950 truncate">
                      {d.terimaTotal ? d.terimaTotal.toLocaleString('id-ID') : '-'}
                    </td>

                    <td className="py-1.5 px-1 text-right truncate">
                      {d.kirimTunai ? d.kirimTunai.toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="py-1.5 px-1 text-right truncate">
                      {d.kirimTujuan ? d.kirimTujuan.toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="py-1.5 px-1 text-right truncate">
                      {d.kirimVa ? d.kirimVa.toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-bold bg-teal-50/60 border-r border-slate-200 text-teal-950 truncate">
                      {d.kirimTotal ? d.kirimTotal.toLocaleString('id-ID') : '-'}
                    </td>

                    <td className="py-1.5 px-1 text-right text-emerald-700 font-semibold truncate">
                      {d.feeTerima ? Math.round(d.feeTerima).toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="py-1.5 px-1 text-right text-emerald-700 font-semibold border-r border-slate-200 truncate">
                      {d.feeKirim ? Math.round(d.feeKirim).toLocaleString('id-ID') : '-'}
                    </td>

                    <td className="py-1.5 px-1 text-right font-bold text-purple-800 bg-purple-50/40 border-r border-slate-200 truncate">
                      {d.penyesuaianNominal
                        ? Math.round(d.penyesuaianNominal).toLocaleString('id-ID')
                        : '-'}
                    </td>
                    <td className="py-1.5 px-1.5 text-left text-slate-700 bg-purple-50/30 border-r border-slate-200 truncate">
                      {d.penyesuaianItems && d.penyesuaianItems.length > 0 ? (
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate" title={d.penyesuaianKeterangan}>
                            {d.penyesuaianKeterangan}
                          </span>
                          {d.penyesuaianItems.map((item: any) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => hapusPenyesuaianHarian(item.id)}
                              title={`Hapus: ${item.kategori} (${item.nominal.toLocaleString(
                                'id-ID'
                              )})`}
                              className="text-rose-600 hover:text-rose-800 font-black text-[10px] shrink-0 cursor-pointer"
                            >
                              ×
                            </button>
                          ))}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>

                    <td className="py-1.5 px-1.5 text-right font-extrabold text-blue-900 bg-blue-50/40 border-r border-slate-200 truncate">
                      {d.kewajibanSetor
                        ? Math.round(d.kewajibanSetor).toLocaleString('id-ID')
                        : '-'}
                    </td>
                    <td className="py-1.5 px-1 text-right font-semibold text-amber-800 bg-amber-50/40 border-r border-slate-200 truncate">
                      {d.estimasiSetorH4
                        ? Math.round(d.estimasiSetorH4).toLocaleString('id-ID')
                        : '-'}
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-extrabold text-indigo-800 bg-indigo-50/40 truncate">
                      {d.setorPusatTransfer
                        ? d.setorPusatTransfer.toLocaleString('id-ID')
                        : '-'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {lapDailyTotals && (
            <tfoot className="sticky bottom-0 z-20 bg-slate-900 text-white font-extrabold text-[10px] tabular-nums">
              <tr>
                <td className="sticky left-0 z-30 bg-slate-900 py-2 px-1 text-center border-r border-slate-700">
                  TOTAL
                </td>
                <td className="py-2 px-1 text-right truncate">
                  {lapDailyTotals.terimaTunai.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right truncate">
                  {lapDailyTotals.terimaTujuan.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right truncate">
                  {lapDailyTotals.terimaVa.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1.5 text-right bg-sky-950 border-r border-slate-700 truncate">
                  {lapDailyTotals.terimaTotal.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right truncate">
                  {lapDailyTotals.kirimTunai.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right truncate">
                  {lapDailyTotals.kirimTujuan.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right truncate">
                  {lapDailyTotals.kirimVa.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1.5 text-right bg-teal-950 border-r border-slate-700 truncate">
                  {lapDailyTotals.kirimTotal.toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right text-emerald-300 truncate">
                  {Math.round(lapDailyTotals.feeTerima).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right text-emerald-300 border-r border-slate-700 truncate">
                  {Math.round(lapDailyTotals.feeKirim).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right text-purple-300 border-r border-slate-700 truncate">
                  {Math.round(lapDailyTotals.penyesuaianNominal || 0).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1.5 text-left text-purple-200 border-r border-slate-700 text-[9.5px] truncate">
                  Penyesuaian
                </td>
                <td className="py-2 px-1.5 text-right text-sky-300 border-r border-slate-700 truncate">
                  {Math.round(lapDailyTotals.kewajibanSetor).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1 text-right text-amber-300 border-r border-slate-700 truncate">
                  {Math.round(lapDailyTotals.estimasiSetorH4).toLocaleString('id-ID')}
                </td>
                <td className="py-2 px-1.5 text-right text-indigo-300 truncate">
                  {lapDailyTotals.setorPusatTransfer.toLocaleString('id-ID')}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}