'use client';

import React, { useCallback, useEffect, useState } from 'react';

interface DashboardTabProps {
  user: {
    nama: string;
  };
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  todayWibISO: () => string;
}

export default function DashboardTab({
  user,
  activeCabang,
  CabangSelectorCompact,
  todayWibISO,
}: DashboardTabProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [dashKpi, setDashKpi] = useState<any>({});
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [armadaAlerts, setArmadaAlerts] = useState<any[]>([]);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashLtMode, setDashLtMode] = useState<'TODAY' | 'MONTH' | 'RANGE'>('MONTH');
  const [dashLtStart, setDashLtStart] = useState(() => todayWibISO());
  const [dashLtEnd, setDashLtEnd] = useState(() => todayWibISO());

  const loadDashboard = useCallback(async () => {
    setLoadingDash(true);
    try {
      const params = new URLSearchParams({
        cabang: activeCabang,
        ltMode: dashLtMode,
        ltStart: dashLtStart,
        ltEnd: dashLtEnd,
      });
      const res = await fetch(`/api/dashboard?${params.toString()}`);
      const json = await res.json();
      if (json.ok) {
        setDashKpi({ ...json.kpi, todayISO: json.todayISO, bulanISO: json.bulanISO });
        setArmadaAlerts(Array.isArray(json.armadaAlerts) ? json.armadaAlerts : []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingDash(false);
    }
  }, [activeCabang, dashLtMode, dashLtStart, dashLtEnd]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const jamSekarang = new Date(Date.now() + 7 * 3600 * 1000).getUTCHours();
  const sapaanWaktu =
    jamSekarang < 11
      ? 'Selamat Pagi'
      : jamSekarang < 15
      ? 'Selamat Siang'
      : jamSekarang < 18
      ? 'Selamat Sore'
      : 'Selamat Malam';

  const tmHariIni = dashKpi?.terimaHariIni || {
    resi: 0,
    coly: 0,
    kg: 0,
    m3: 0,
    resiBulan: 0,
  };
  const distHariIni = dashKpi?.distribusiHariIni || {
    resi: 0,
    coly: 0,
    kg: 0,
    m3: 0,
    onTimeResi: 0,
    slaPersen: 0,
  };
  const ltData = dashKpi?.leadTime || {
    periodLabel: dashKpi?.bulanISO || todayWibISO().slice(0, 7),
    totalTerkirimBulan: 0,
    slaPersen: 0,
    avgLeadTime: 0,
    buckets: [],
  };

  const w2 = Number(dashKpi?.waiting2Hari || 0);
  const w3 = Number(dashKpi?.waiting3Hari || 0);
  const w4 = Number(dashKpi?.waiting4PlusHari || 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawBuckets: any[] = ltData.buckets || [];

  const getBucket = (key: string) =>
    rawBuckets.find((b) => String(b.key || '').toUpperCase() === key) || {
      resi: 0,
      coly: 0,
      kg: 0,
      m3: 0,
    };

  const bH1 = getBucket('H1');
  const bH2 = getBucket('H2');
  const bH3 = getBucket('H3');
  const bH4List = rawBuckets.filter((b) =>
    ['H4', 'H5_PLUS', 'H4_PLUS'].includes(String(b.key || '').toUpperCase())
  );

  const bH4 = bH4List.reduce(
    (acc, cur) => ({
      resi: acc.resi + Number(cur.resi || 0),
      coly: acc.coly + Number(cur.coly || 0),
      kg: acc.kg + Number(cur.kg || 0),
      m3: acc.m3 + Number(cur.m3 || 0),
    }),
    { resi: 0, coly: 0, kg: 0, m3: 0 }
  );

  const groupedBuckets = [
    {
      key: 'LT1',
      label: '1 Hari',
      shortLabel: '1 Hari',
      resi: Number(bH1.resi || 0),
      coly: Number(bH1.coly || 0),
      kg: Number(bH1.kg || 0),
      m3: Number(bH1.m3 || 0),
      color: { hex: '#059669', dot: 'bg-emerald-600' },
    },
    {
      key: 'LT2',
      label: '2 Hari',
      shortLabel: '2 Hari',
      resi: Number(bH2.resi || 0),
      coly: Number(bH2.coly || 0),
      kg: Number(bH2.kg || 0),
      m3: Number(bH2.m3 || 0),
      color: { hex: '#0284c7', dot: 'bg-sky-600' },
    },
    {
      key: 'LT3',
      label: '3 Hari',
      shortLabel: '3 Hari',
      resi: Number(bH3.resi || 0),
      coly: Number(bH3.coly || 0),
      kg: Number(bH3.kg || 0),
      m3: Number(bH3.m3 || 0),
      color: { hex: '#d97706', dot: 'bg-amber-600' },
    },
    {
      key: 'LT4',
      label: '≥ 4 Hari',
      shortLabel: '≥ 4 Hari',
      resi: bH4.resi,
      coly: bH4.coly,
      kg: bH4.kg,
      m3: bH4.m3,
      color: { hex: '#e11d48', dot: 'bg-rose-600' },
    },
  ];

  const totalLtResi = groupedBuckets.reduce((acc, b) => acc + b.resi, 0);
  const lt1Persen = totalLtResi > 0 ? Math.round((groupedBuckets[0].resi / totalLtResi) * 100) : 0;

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cumulativePercent = 0;

  const donutSegments = groupedBuckets.map((b) => {
    const pct = totalLtResi > 0 ? b.resi / totalLtResi : 0;
    const persen = totalLtResi > 0 ? Math.round(pct * 100) : 0;
    const strokeDasharray = `${pct * circumference} ${circumference}`;
    const strokeDashoffset = -cumulativePercent * circumference;
    cumulativePercent += pct;
    return {
      ...b,
      pct,
      persen,
      strokeDasharray,
      strokeDashoffset,
    };
  });

  const armadaUrgentCount = armadaAlerts.filter((a) => Number(a.sisaHari) <= 7).length;

  const tickerItems = [
    `👋 Selamat bertugas ${user.nama}! Pantau terus arus barang masuk dan jadwal distribusi harian.`,
    `🎯 STANDAR LEADTIME: 1 Hari = minimal 80% (dari jumlah resi yang terkirim).`,
    w3 > 0
      ? `🚨 Terdapat ${w3} resi umur 3 hari di Waiting List — WAJIB DIKIRIM HARI INI!`
      : `✅ STATUS AMAN: Tidak ada resi umur 3 hari yang tertahan di gudang.`,
    w4 > 0
      ? `⚠️ ${w4} resi umur ≥ 4 hari di Waiting List perlu segera diprioritaskan pengirimannya.`
      : `📦 Hari ini tercatat ${tmHariIni.resi} resi masuk gudang & ${distHariIni.resi} resi sudah terdistribusi.`,
    armadaUrgentCount > 0
      ? `🚛 ARMADA: Ada ${armadaUrgentCount} jadwal pajak/KIR/servis armada yang mendesak atau terlewat!`
      : `🚛 ARMADA: Jadwal pajak, KIR, dan servis armada dalam pantauan aman.`,
  ];

  return (
    <div className="bg-sky-100 overflow-y-auto flex-1 flex flex-col min-h-0">
      {process.env.NEXT_PUBLIC_READONLY === 'true' && (
        <div className="mb-3 rounded-lg border border-amber-400 bg-amber-100 px-3 py-2 text-center text-xs font-extrabold text-amber-900">
          ⚠️ MODE PEMELIHARAAN: Sistem sedang dalam mode perawatan dan tahap pembersihan data uji coba.
          Sementara hanya bisa melihat data (Read-Only).
        </div>
      )}      
      {/* 1. HEADER PAPAN INFORMASI & SAPAAN */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black uppercase tracking-wider shadow-xs">
              BARAKA EXPRESS • {activeCabang === 'ALL' ? 'PUSAT (SEMUA CABANG)' : `CABANG ${activeCabang}`}
            </span>
            <span className="text-sky-200 font-semibold">
              {dashKpi?.todayISO || todayWibISO()} • Periode {dashKpi?.bulanISO || todayWibISO().slice(0, 7)}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5 text-white">
            {sapaanWaktu}, <span className="text-amber-300">{user.nama}</span>!
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-white/95 text-slate-900 rounded-lg px-1 py-0.5 shadow-xs">
            {CabangSelectorCompact}
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            title="Muat ulang data"
            className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold border border-white/25 transition cursor-pointer"
          >
            {loadingDash ? 'Memperbarui...' : '↻ Perbarui'}
          </button>
        </div>
      </div>

      {/* 2. TICKER INFORMASI BERJALAN */}
      <div className="bg-sky-200/90 text-sky-950 px-4 py-2 flex items-center border-b border-sky-300 text-xs shrink-0">
        <div className="overflow-hidden whitespace-nowrap flex-1">
          <div className="animate-baraka-marquee font-bold">
            <div className="flex items-center gap-12 pr-12">
              {tickerItems.map((msg, idx) => (
                <span key={`a-${idx}`}>{msg}</span>
              ))}
            </div>
            <div className="flex items-center gap-12 pr-12" aria-hidden="true">
              {tickerItems.map((msg, idx) => (
                <span key={`b-${idx}`}>{msg}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. RINGKASAN OPERASIONAL 3 KOLOM */}
      <div className="p-4 pb-0 grid grid-cols-1 lg:grid-cols-3 gap-3 bg-sky-100 shrink-0">
        {/* KOLOM 1: WAITING LIST BARANG TERIMA */}
        <div className="bg-white rounded-xl border border-sky-200 shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide">
                ⏳ Waiting List Barang Terima
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                Stok Gudang
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {Number(dashKpi?.waitingResi || 0).toLocaleString('id-ID')}
              </span>
              <span className="text-xs font-bold text-slate-600">
                Resi ({Number(dashKpi?.waitingColy || 0).toLocaleString('id-ID')} Coly)
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Muatan: <strong>{Number(dashKpi?.waitingKg || 0).toLocaleString('id-ID')} Kg</strong> •{' '}
              <strong>{Number(dashKpi?.waitingM3 || 0).toLocaleString('id-ID')} M3</strong>
            </p>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-semibold">Umur 2 Hari</span>
              <span className="font-bold text-sky-700">{w2} Resi</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-700 font-bold flex items-center gap-1.5">
                Umur 3 Hari
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-white text-[9px] font-black">
                  WAJIB DIKIRIM
                </span>
              </span>
              <span className="font-black text-amber-700">{w3} Resi</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-rose-700 font-bold">Umur ≥ 4 Hari</span>
              <span className="font-black text-rose-600">{w4} Resi</span>
            </div>
          </div>
        </div>

        {/* KOLOM 2: BARANG MASUK (TERIMA) HARI INI */}
        <div className="bg-white rounded-xl border border-sky-200 shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide">
                📥 Barang Masuk (Terima) Hari Ini
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                {dashKpi?.todayISO || todayWibISO()}
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-black text-emerald-800 tabular-nums">
                {Number(tmHariIni.resi || 0).toLocaleString('id-ID')}
              </span>
              <span className="text-xs font-bold text-slate-600">
                Resi ({Number(tmHariIni.coly || 0).toLocaleString('id-ID')} Coly)
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Total barang tiba di gudang hari ini
            </p>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Total Berat Masuk</span>
              <span className="font-bold text-slate-800">
                {Number(tmHariIni.kg || 0).toLocaleString('id-ID')} Kg
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Total Kubikasi Masuk</span>
              <span className="font-bold text-slate-800">
                {Number(tmHariIni.m3 || 0).toLocaleString('id-ID')} M3
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-semibold">Akumulasi Masuk Bulan Ini</span>
              <span className="font-black text-emerald-700">
                {Number(tmHariIni.resiBulan || 0).toLocaleString('id-ID')} Resi
              </span>
            </div>
          </div>
        </div>

        {/* KOLOM 3: PERFORMA DISTRIBUSI HARI INI */}
        <div className="bg-white rounded-xl border border-sky-200 shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide">
                🚚 Performa Distribusi Hari Ini
              </span>
              <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold">
                Leadtime Hari Ini: {distHariIni.slaPersen}%
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-black text-sky-800 tabular-nums">
                {Number(distHariIni.resi || 0).toLocaleString('id-ID')}
              </span>
              <span className="text-xs font-bold text-slate-600">
                Resi Terkirim ({Number(distHariIni.coly || 0).toLocaleString('id-ID')} Coly)
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Realisasi pengantaran &amp; ambil gudang hari ini
            </p>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Total Berat Terkirim</span>
              <span className="font-bold text-slate-800">
                {Number(distHariIni.kg || 0).toLocaleString('id-ID')} Kg
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Total Kubikasi Terkirim</span>
              <span className="font-bold text-slate-800">
                {Number(distHariIni.m3 || 0).toLocaleString('id-ID')} M3
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[8px] font-extrabold text-slate-500 uppercase leading-tight px-2">
                Leadtime 1 Hari
              </span>
              <span className="font-black text-sky-700">
                {Number(distHariIni.onTimeResi || 0).toLocaleString('id-ID')} /{' '}
                {Number(distHariIni.resi || 0).toLocaleString('id-ID')} Resi
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. PERFORMA LEAD TIME DISTRIBUSI */}
      <div className="bg-sky-100 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-sm text-slate-900">
              Performa Lead Time Distribusi — {activeCabang === 'ALL' ? 'SEMUA CABANG' : activeCabang}{' '}
              <span className="text-sky-700">({ltData.periodLabel})</span>
            </h3>
            <p className="text-[11px] text-slate-500">
              Target minimum Leadtime 1 Hari = <strong>80%</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setDashLtMode('TODAY')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  dashLtMode === 'TODAY'
                    ? 'bg-sky-800 text-white shadow-2xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setDashLtMode('MONTH')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  dashLtMode === 'MONTH'
                    ? 'bg-sky-800 text-white shadow-2xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Bulan Ini
              </button>
              <button
                type="button"
                onClick={() => setDashLtMode('RANGE')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  dashLtMode === 'RANGE'
                    ? 'bg-sky-800 text-white shadow-2xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Rentang Tanggal
              </button>
            </div>

            {dashLtMode === 'RANGE' && (
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-lg px-2 py-0.5 text-[11px]">
                <input
                  type="date"
                  value={dashLtStart}
                  onChange={(e) => setDashLtStart(e.target.value)}
                  className="bg-transparent font-bold text-slate-800 focus:outline-none"
                />
                <span className="text-slate-400 font-bold">s/d</span>
                <input
                  type="date"
                  value={dashLtEnd}
                  onChange={(e) => setDashLtEnd(e.target.value)}
                  className="bg-transparent font-bold text-slate-800 focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] ml-1">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-bold text-slate-700">
                Terkirim: <strong className="text-slate-950">{totalLtResi} Resi</strong>
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border font-bold ${
                  lt1Persen >= 80
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                Leadtime 1 Hari: <strong>{lt1Persen}%</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-bold text-amber-800">
                Rata-rata: <strong>{ltData.avgLeadTime} Hari</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-5 flex items-center justify-center gap-6 bg-white rounded-xl border border-sky-200 shadow-xs p-3">
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="transparent"
                  stroke="#e2e8f0"
                  strokeWidth="18"
                />
                {donutSegments.map((seg, i) =>
                  seg.pct > 0 ? (
                    <circle
                      key={i}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="transparent"
                      stroke={seg.color.hex}
                      strokeWidth="18"
                      strokeDasharray={seg.strokeDasharray}
                      strokeDashoffset={seg.strokeDashoffset}
                    />
                  ) : null
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[9px] font-extrabold text-slate-500 uppercase">
                  Leadtime 1 Hari
                </span>
                <span
                  className={`text-xl font-black leading-tight ${
                    lt1Persen >= 80 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {lt1Persen}%
                </span>
                <span className="text-[10px] font-semibold text-slate-500">
                  {totalLtResi} Resi
                </span>
              </div>
            </div>

            <div className="space-y-1.5 flex-1 max-w-[180px] text-xs">
              {donutSegments.map((seg, i) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold text-slate-700">
                    <span className={`w-2.5 h-2.5 rounded-full ${seg.color.dot}`} />
                    {seg.shortLabel}
                  </span>
                  <span className="font-black text-slate-900 tabular-nums">
                    {seg.persen}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 overflow-auto bg-white border border-sky-200 shadow-xs rounded-xl">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-900 text-white text-[11px]">
                <tr>
                  <th className="py-2 px-3 text-left">LEADTIME</th>
                  <th className="py-2 px-3 text-right">RESI</th>
                  <th className="py-2 px-3 text-right">COLY</th>
                  <th className="py-2 px-3 text-right">BERAT (KG)</th>
                  <th className="py-2 px-3 text-right">M3</th>
                  <th className="py-2 px-3 text-right">PORSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {donutSegments.map((b, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 font-bold text-slate-800">
                        <span className={`w-2.5 h-2.5 rounded-full ${b.color.dot}`} />
                        {b.label}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-slate-900 tabular-nums">
                      {b.resi.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-700 tabular-nums">
                      {b.coly.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-700 tabular-nums">
                      {b.kg.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-700 tabular-nums">
                      {b.m3.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-slate-900 tabular-nums">
                      {b.persen}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 5. PENGINGAT JADWAL ARMADA (PAJAK TAHUNAN, 5 TAHUNAN, KIR, SERVIS) */}
        <div className="bg-white rounded-xl border border-sky-200 shadow-xs p-3.5 mt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide">
                <span>🚛</span> Pengingat Jadwal Armada
              </h4>
              <p className="text-[11px] text-slate-500">
                Pajak Tahunan, Pajak 5 Tahunan (STNK), KIR &amp; Servis Berkala (H-30 / Terlewat)
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
              {armadaAlerts.length} Pengingat
            </span>
          </div>

          {armadaAlerts.length === 0 ? (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 font-semibold">
              ✅ Semua jadwal pajak, KIR, dan servis berkala armada dalam kondisi aman (&gt; 30 hari).
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
              {armadaAlerts.map((item, idx) => {
                const sisa = Number(item.sisaHari ?? 0);
                const isLate = sisa < 0;
                const isUrgent = sisa >= 0 && sisa <= 7;
                const cardClass = isLate
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : isUrgent
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-sky-50 text-sky-900 border-sky-200';

                return (
                  <div
                    key={`${item.nopol}-${item.jenis}-${idx}`}
                    className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 ${cardClass}`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black tracking-wide truncate">
                        {item.nopol} • {item.jenis}
                      </p>
                      <p className="text-[10px] font-semibold opacity-80 truncate">
                        {activeCabang === 'ALL' && item.cabang ? `${item.cabang} • ` : ''}
                        Jatuh tempo: {item.tanggal}
                      </p>
                    </div>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-white/90 whitespace-nowrap shrink-0 shadow-2xs">
                      {isLate
                        ? `Lewat ${Math.abs(sisa)} hr`
                        : sisa === 0
                        ? 'Hari Ini'
                        : `${sisa} hr lagi`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}