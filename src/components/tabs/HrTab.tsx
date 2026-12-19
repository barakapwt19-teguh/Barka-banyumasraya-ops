'use client';

import React, { useCallback, useEffect, useState } from 'react';

interface HrTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  fmtRp: (n: number) => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
}

export default function HrTab({
  activeCabang,
  CabangSelectorCompact,
  fmtRp,
  notify,
}: HrTabProps) {
  const [hrSubTab, setHrSubTab] = useState<'gas_recap' | 'absensi' | 'payroll' | 'karyawan'>(
    'gas_recap'
  );
  const [hrPeriode, setHrPeriode] = useState(() => new Date().toISOString().slice(0, 7));
  const [hrTanggal, setHrTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [employees, setEmployees] = useState<any[]>([]);
  const [loadingHr, setLoadingHr] = useState(false);

  // Tambah Karyawan
  const [karyNik, setKaryNik] = useState('');
  const [karyNama, setKaryNama] = useState('');
  const [karyJabatan, setKaryJabatan] = useState('SOPIR');
  const [karyGapok, setKaryGapok] = useState('');
  const [karyTunj, setKaryTunj] = useState('');

  // Edit Payroll per baris
  const [payrollDraft, setPayrollDraft] = useState<
    Record<number, { bonus: string; kasbon: string }>
  >({});

  // Data Sinkronisasi GAS
  const [gasHrData, setGasHrData] = useState<{
    absensiRecap: any[];
    payrollRecap: any[];
    kasbonRecap: any[];
    cicilanRecap: any[];
    karyawanRecap: any[];
    absensiLog: any[];
  }>({
    absensiRecap: [],
    payrollRecap: [],
    kasbonRecap: [],
    cicilanRecap: [],
    karyawanRecap: [],
    absensiLog: [],
  });
  const [expandedPayrollId, setExpandedPayrollId] = useState<number | null>(null);
  const [historiAbsTanggal, setHistoriAbsTanggal] = useState<string>('');

  const loadHr = useCallback(async () => {
    setLoadingHr(true);
    try {
      const res = await fetch(
        `/api/hr?cabang=${encodeURIComponent(activeCabang)}&periode=${encodeURIComponent(
          hrPeriode
        )}&tanggal=${encodeURIComponent(hrTanggal)}`
      );
      const data = await res.json();
      if (data.ok) {
        setEmployees(data.employees || []);
        const draft: Record<number, { bonus: string; kasbon: string }> = {};
        (data.employees || []).forEach((e: any) => {
          draft[e.id] = {
            bonus: String(e.bonusRitase || 0),
            kasbon: String(e.potonganKasbon || 0),
          };
        });
        setPayrollDraft(draft);
      }
    } finally {
      setLoadingHr(false);
    }
  }, [activeCabang, hrPeriode, hrTanggal]);

  const loadGasHr = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        cabang: activeCabang,
        periode: hrPeriode,
      });
      if (historiAbsTanggal) {
        params.set('tanggal', historiAbsTanggal);
      }
      const res = await fetch(`/api/hr/sync-gas?${params.toString()}`);
      const data = await res.json();
      if (data.ok) {
        setGasHrData({
          absensiRecap: data.absensiRecap || [],
          payrollRecap: data.payrollRecap || [],
          kasbonRecap: data.kasbonRecap || [],
          cicilanRecap: data.cicilanRecap || [],
          karyawanRecap: data.karyawanRecap || [],
          absensiLog: data.absensiLog || [],
        });
      }
    } catch (err) {
      console.error('loadGasHr error:', err);
    }
  }, [activeCabang, hrPeriode, historiAbsTanggal]);

  useEffect(() => {
    loadHr();
    loadGasHr();
  }, [loadHr, loadGasHr]);

  async function tambahKaryawan(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/hr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ADD_KARYAWAN',
        cabang: activeCabang,
        nik: karyNik,
        nama: karyNama,
        jabatan: karyJabatan,
        gajiPokok: karyGapok,
        tunjanganHarian: karyTunj,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setKaryNik('');
      setKaryNama('');
      setKaryGapok('');
      setKaryTunj('');
      loadHr();
    } else {
      notify(data.error || 'Gagal menambah karyawan', 'err');
    }
  }

  async function finalisasiPayroll(emp: any) {
    const draft = payrollDraft[emp.id] || { bonus: '0', kasbon: '0' };
    const res = await fetch('/api/hr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_PAYROLL',
        cabang: emp.cabang,
        karyawanId: emp.id,
        periode: hrPeriode,
        hariHadir: emp.jmlHadir,
        gajiPokok: emp.gajiPokok,
        totalTunjangan: emp.totalTunjangan,
        bonusRitase: draft.bonus,
        potonganKasbon: draft.kasbon,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      loadHr();
    } else {
      notify(data.error || 'Gagal menyimpan payroll', 'err');
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-clip">
      {/* STICKY HEADER KARTU TAB */}
      <div className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur border-b border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setHrSubTab('gas_recap')}
            className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
              hrSubTab === 'gas_recap'
                ? 'bg-teal-900 text-white shadow-sm'
                : 'bg-teal-50 text-teal-950 border border-teal-200 hover:bg-teal-100'
            }`}
          >
            🔗 Performa &amp; Payroll GAS ({(gasHrData.absensiRecap || []).length})
          </button>
          <button
            type="button"
            onClick={() => setHrSubTab('absensi')}
            className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
              hrSubTab === 'absensi'
                ? 'bg-blue-950 text-white shadow-sm'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            🕒 Histori Absensi ({(gasHrData.absensiLog || []).length})
          </button>
          <button
            type="button"
            onClick={() => setHrSubTab('payroll')}
            className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
              hrSubTab === 'payroll'
                ? 'bg-blue-950 text-white shadow-sm'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            💵 Slip Payroll Manual
          </button>
          <button
            type="button"
            onClick={() => setHrSubTab('karyawan')}
            className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
              hrSubTab === 'karyawan'
                ? 'bg-blue-950 text-white shadow-sm'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            👥 Data Karyawan ({(gasHrData.karyawanRecap || []).length || employees.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {CabangSelectorCompact}
          {hrSubTab === 'absensi' && (
            <div className="flex items-center gap-1 bg-white px-2 py-1 border border-slate-300 rounded-lg">
              <span className="text-[10px] font-bold text-slate-500">TGL:</span>
              <input
                type="date"
                value={historiAbsTanggal}
                onChange={(e) => setHistoriAbsTanggal(e.target.value)}
                className="font-bold text-slate-800 bg-transparent outline-none"
              />
              {historiAbsTanggal && (
                <button
                  type="button"
                  onClick={() => setHistoriAbsTanggal('')}
                  title="Tampilkan seluruh bulan ini"
                  className="text-rose-600 font-black px-1 hover:bg-rose-50 rounded cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          )}
          <input
            type="month"
            value={hrPeriode}
            onChange={(e) => {
              setHrPeriode(e.target.value);
              setHistoriAbsTanggal('');
            }}
            className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg font-bold text-slate-800"
          />
          <button
            type="button"
            onClick={() => {
              loadHr();
              loadGasHr();
            }}
            className="px-3 py-1 bg-blue-800 hover:bg-blue-900 text-white font-bold rounded-lg shadow-sm cursor-pointer"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* KONTEN DINAMIS DI DALAM 1 KARTU */}
      <div className="p-3.5 space-y-4">
        {/* SUB-TAB GAS: REKAP PERFORMA ABSENSI, KASBON, CICILAN & PAYROLL MINGGUAN DARI GAS */}
        {hrSubTab === 'gas_recap' && (() => {
          const absList = gasHrData.absensiRecap || [];
          const payList = gasHrData.payrollRecap || [];
          const kasbonList = gasHrData.kasbonRecap || [];
          const cicilanList = gasHrData.cicilanRecap || [];

          const totalKaryawanGas = absList.length;
          const avgDisiplin =
            totalKaryawanGas > 0
              ? Math.round(
                  absList.reduce((s, a) => s + Number(a.skor_disiplin || 0), 0) / totalKaryawanGas
                )
              : 0;
          const totalTerlambat = absList.reduce((s, a) => s + Number(a.terlambat || 0), 0);
          const totalAlpha = absList.reduce((s, a) => s + Number(a.alpha || 0), 0);
          const totalGajiTersinkron = payList.reduce(
            (s, p) => s + Number(p.total_gaji_bersih || 0),
            0
          );
          const totalKasbonBulanIni = kasbonList.reduce(
            (s, k) => s + Number(k.nominal_kasbon || 0),
            0
          );
          const totalCicilanBulanIni = cicilanList.reduce(
            (s, c) => s + Number(c.nominal_cicilan || 0),
            0
          );

          const cabangMap: Record<string, any> = {};
          absList.forEach((a) => {
            const c = String(a.cabang || 'LAINNYA');
            if (!cabangMap[c]) {
              cabangMap[c] = {
                cabang: c,
                karyawan: 0,
                hadir: 0,
                kerjaPagi: 0,
                uangMakan: 0,
                terlambat: 0,
                izinSakit: 0,
                alpha: 0,
                lembur: 0,
                skorSum: 0,
              };
            }
            cabangMap[c].karyawan += 1;
            cabangMap[c].hadir += Number(a.hadir || 0);
            cabangMap[c].kerjaPagi += Number(a.kerja_pagi || 0);
            cabangMap[c].uangMakan += Number(a.uang_makan || 0);
            cabangMap[c].terlambat += Number(a.terlambat || 0);
            cabangMap[c].izinSakit += Number(a.izin_sakit || 0);
            cabangMap[c].alpha += Number(a.alpha || 0);
            cabangMap[c].lembur += Number(a.jam_lembur || 0);
            cabangMap[c].skorSum += Number(a.skor_disiplin || 0);
          });
          const cabangSummary = Object.values(cabangMap);

          return (
            <div className="space-y-4">
              {/* 4 Kartu KPI Sinkronisasi GAS */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-[11px]">
                <div className="bg-slate-50/70 p-3 rounded-lg border border-slate-200">
                  <div className="text-slate-500 font-semibold">Karyawan &amp; Skor Disiplin</div>
                  <div className="text-base font-black text-slate-900 mt-0.5">
                    {totalKaryawanGas} Org • {avgDisiplin}%
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Telat: {totalTerlambat}x • Alpha: {totalAlpha} hr
                  </div>
                </div>
                <div className="bg-rose-50/40 p-3 rounded-lg border border-rose-200">
                  <div className="text-rose-700 font-semibold">Kasbon &amp; Cicilan ({hrPeriode})</div>
                  <div className="text-base font-black text-rose-900 mt-0.5">
                    {fmtRp(totalKasbonBulanIni)}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-bold mt-0.5">
                    Cicilan Terbayar: {fmtRp(totalCicilanBulanIni)}
                  </div>
                </div>
                <div className="bg-blue-50/40 p-3 rounded-lg border border-blue-200">
                  <div className="text-blue-700 font-semibold">Total Payroll Masuk Kas</div>
                  <div className="text-base font-black text-blue-950 mt-0.5">
                    {fmtRp(totalGajiTersinkron)}
                  </div>
                  <div className="text-[10px] text-blue-700 mt-0.5">
                    {payList.length} Periode Mingguan
                  </div>
                </div>
                <div className="bg-teal-50/70 p-3 rounded-lg border border-teal-200">
                  <div className="text-teal-900 font-bold">Status Koneksi GAS</div>
                  <div className="text-xs font-extrabold text-emerald-700 mt-1">
                    ● Endpoint Webhook Aktif
                  </div>
                  <div className="text-[10px] text-slate-600 mt-0.5">
                    Kasbon &amp; Gaji otomatis masuk Kas Gudang
                  </div>
                </div>
              </div>

              {/* Ringkasan Performa Per Cabang */}
              {cabangSummary.length > 0 && (
                <div className="rounded-lg border border-slate-200 p-3">
                  <h3 className="font-bold text-xs text-slate-800 mb-2">
                    🏢 Rekapitulasi Performa Kehadiran Tiap Cabang — {hrPeriode}
                  </h3>
                  <div className="overflow-auto border border-slate-200 rounded">
                    <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                      <thead className="bg-slate-800 text-white">
                        <tr>
                          <th className="p-2 text-left">Cabang</th>
                          <th className="p-2 text-center">Jml Karyawan</th>
                          <th className="p-2 text-center">Total Hadir</th>
                          <th className="p-2 text-center">Kerja Pagi</th>
                          <th className="p-2 text-center">Uang Makan</th>
                          <th className="p-2 text-center">Terlambat</th>
                          <th className="p-2 text-center">Alpha</th>
                          <th className="p-2 text-center">Overtime</th>
                          <th className="p-2 text-center">Rata-Rata Disiplin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {cabangSummary.map((c: any) => {
                          const avg = c.karyawan > 0 ? Math.round(c.skorSum / c.karyawan) : 0;
                          return (
                            <tr key={c.cabang} className="hover:bg-slate-50">
                              <td className="p-1.5 font-bold text-blue-950">{c.cabang}</td>
                              <td className="p-1.5 text-center">{c.karyawan}</td>
                              <td className="p-1.5 text-center font-bold text-emerald-700">
                                {c.hadir} Hr
                              </td>
                              <td className="p-1.5 text-center">{c.kerjaPagi}x</td>
                              <td className="p-1.5 text-center">{c.uangMakan}x</td>
                              <td className="p-1.5 text-center text-amber-700 font-semibold">
                                {c.terlambat}x
                              </td>
                              <td className="p-1.5 text-center text-rose-700 font-bold">
                                {c.alpha} Hr
                              </td>
                              <td className="p-1.5 text-center">{c.lembur}x</td>
                              <td className="p-1.5 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded font-extrabold ${
                                    avg >= 90
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : avg >= 75
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {avg}%
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tabel Performa Absensi Tiap Karyawan */}
              <div className="rounded-lg border border-slate-200 p-3">
                <h3 className="font-bold text-xs text-slate-800 mb-2">
                  👤 Rincian Performa Absensi Tiap Karyawan (Sync GAS) — {hrPeriode}
                </h3>
                <div className="overflow-auto max-h-80 border border-slate-200 rounded">
                  <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                    <thead className="bg-blue-950 text-white sticky top-0 z-10">
                      <tr>
                        <th className="p-2 text-left">Cabang</th>
                        <th className="p-2 text-left">ID / NIK</th>
                        <th className="p-2 text-left">Nama Karyawan</th>
                        <th className="p-2 text-left">Jabatan</th>
                        <th className="p-2 text-center">Hadir</th>
                        <th className="p-2 text-center">Kerja Pagi</th>
                        <th className="p-2 text-center">Uang Makan</th>
                        <th className="p-2 text-center">Telat</th>
                        <th className="p-2 text-center">Alpha</th>
                        <th className="p-2 text-center">Overtime</th>
                        <th className="p-2 text-center">Skor Disiplin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {absList.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="p-4 text-center text-slate-500">
                            {loadingHr
                              ? 'Memuat data...'
                              : `Belum ada kiriman rekap absensi dari GAS untuk periode ${hrPeriode}.`}
                          </td>
                        </tr>
                      ) : (
                        absList.map((a) => {
                          const skor = Number(a.skor_disiplin || 0);
                          return (
                            <tr key={a.id} className="hover:bg-slate-50">
                              <td className="p-1.5 font-semibold">{a.cabang}</td>
                              <td className="p-1.5 text-slate-500">{a.nik || '-'}</td>
                              <td className="p-1.5 font-bold text-slate-900">{a.nama}</td>
                              <td className="p-1.5 text-slate-600">{a.jabatan || '-'}</td>
                              <td className="p-1.5 text-center font-bold text-emerald-700">
                                {a.hadir} Hr
                              </td>
                              <td className="p-1.5 text-center">{a.kerja_pagi || 0}x</td>
                              <td className="p-1.5 text-center">{a.uang_makan || 0}x</td>
                              <td className="p-1.5 text-center text-amber-700">{a.terlambat}</td>
                              <td className="p-1.5 text-center font-bold text-rose-700">
                                {a.alpha}
                              </td>
                              <td className="p-1.5 text-center">{a.jam_lembur}x</td>
                              <td className="p-1.5 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded font-extrabold ${
                                    skor >= 90
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : skor >= 75
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {skor}%
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Riwayat Sinkronisasi Payroll Mingguan GAS -> Kas Gudang */}
              <div className="rounded-lg border border-slate-200 p-3">
                <h3 className="font-bold text-xs text-slate-800 mb-2">
                  💵 Riwayat Payroll Mingguan GAS (Otomatis Tercatat ke Kas Gudang) — {hrPeriode}
                </h3>
                <div className="overflow-auto border border-slate-200 rounded">
                  <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                    <thead className="bg-teal-900 text-white">
                      <tr>
                        <th className="p-2 text-left">Tgl Bayar</th>
                        <th className="p-2 text-left">Periode Mingguan</th>
                        <th className="p-2 text-left">Lokasi Bayar (Kas)</th>
                        <th className="p-2 text-center">Jml Karyawan</th>
                        <th className="p-2 text-right">Gaji Kotor</th>
                        <th className="p-2 text-right">Pot. Kasbon</th>
                        <th className="p-2 text-right">Gaji Bersih (Keluar Kas)</th>
                        <th className="p-2 text-center">Rincian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {payList.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-4 text-center text-slate-500">
                            Belum ada sinkronisasi payroll mingguan dari GAS pada bulan {hrPeriode}.
                          </td>
                        </tr>
                      ) : (
                        payList.map((p) => (
                          <React.Fragment key={p.id}>
                            <tr className="hover:bg-teal-50/40">
                              <td className="p-1.5 font-semibold">{p.tgl_bayar}</td>
                              <td className="p-1.5 font-bold text-slate-900">
                                {p.periode_label || p.sync_id}
                              </td>
                              <td className="p-1.5">
                                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 font-bold text-[10px]">
                                  {p.lokasi_bayar}
                                </span>
                              </td>
                              <td className="p-1.5 text-center font-bold">
                                {p.total_karyawan} Org
                              </td>
                              <td className="p-1.5 text-right">{fmtRp(p.total_gaji_kotor)}</td>
                              <td className="p-1.5 text-right text-rose-700">
                                -{fmtRp(p.total_potongan_kasbon)}
                              </td>
                              <td className="p-1.5 text-right font-black text-teal-950">
                                {fmtRp(p.total_gaji_bersih)}
                              </td>
                              <td className="p-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedPayrollId(
                                      expandedPayrollId === p.id ? null : p.id
                                    )
                                  }
                                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 font-bold text-slate-800 cursor-pointer"
                                >
                                  {expandedPayrollId === p.id ? '▲ Tutup' : '▼ Detail Slip'}
                                </button>
                              </td>
                            </tr>
                            {expandedPayrollId === p.id && Array.isArray(p.details) && (
                              <tr>
                                <td colSpan={8} className="bg-slate-50 p-2.5">
                                  <div className="border border-slate-200 rounded bg-white overflow-auto">
                                    <table className="w-full text-[10px] border-collapse">
                                      <thead className="bg-slate-200 text-slate-800">
                                        <tr>
                                          <th className="p-1.5 text-left">Nama</th>
                                          <th className="p-1.5 text-left">Keterangan Hadir</th>
                                          <th className="p-1.5 text-right">Gaji Pokok</th>
                                          <th className="p-1.5 text-right">Insentif Lain</th>
                                          <th className="p-1.5 text-right">Pot. Kasbon</th>
                                          <th className="p-1.5 text-right">Total Diterima</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {p.details.map((d: any, idx: number) => (
                                          <tr key={idx}>
                                            <td className="p-1.5 font-bold">{d.nama}</td>
                                            <td className="p-1.5">{d.jabatan || '-'}</td>
                                            <td className="p-1.5 text-right">
                                              {fmtRp(d.gajiPokok || 0)}
                                            </td>
                                            <td className="p-1.5 text-right">
                                              {fmtRp(d.tunjangan || 0)}
                                            </td>
                                            <td className="p-1.5 text-right text-rose-700">
                                              -{fmtRp(d.kasbon || 0)}
                                            </td>
                                            <td className="p-1.5 text-right font-extrabold text-blue-950">
                                              {fmtRp(d.gajiBersih || 0)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Rekap Kasbon & Rekap Cicilan dari GAS */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-bold text-xs text-slate-800">
                      💸 Rekap Kasbon Karyawan (Otomatis Masuk Kas) — {hrPeriode}
                    </h3>
                    <span className="text-[11px] font-black text-rose-700">
                      Total: {fmtRp(totalKasbonBulanIni)}
                    </span>
                  </div>
                  <div className="overflow-auto max-h-72 border border-slate-200 rounded">
                    <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                      <thead className="bg-rose-900 text-white sticky top-0 z-10">
                        <tr>
                          <th className="p-2 text-left">Tanggal</th>
                          <th className="p-2 text-left">Cabang</th>
                          <th className="p-2 text-left">Karyawan</th>
                          <th className="p-2 text-right">Nominal</th>
                          <th className="p-2 text-left">Keterangan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {kasbonList.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-500">
                              Belum ada data kasbon bulan {hrPeriode}.
                            </td>
                          </tr>
                        ) : (
                          kasbonList.map((k) => (
                            <tr key={k.id} className="hover:bg-rose-50/40">
                              <td className="p-1.5">{k.tanggal}</td>
                              <td className="p-1.5 font-semibold">{k.cabang}</td>
                              <td className="p-1.5 font-bold text-slate-900">
                                {k.nama_karyawan}
                              </td>
                              <td className="p-1.5 text-right font-extrabold text-rose-700">
                                {fmtRp(k.nominal_kasbon)}
                              </td>
                              <td className="p-1.5 text-slate-600">{k.keterangan || '-'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-bold text-xs text-slate-800">
                      🧾 Rekap Cicilan Potong Kasbon — {hrPeriode}
                    </h3>
                    <span className="text-[11px] font-black text-emerald-700">
                      Terbayar: {fmtRp(totalCicilanBulanIni)}
                    </span>
                  </div>
                  <div className="overflow-auto max-h-72 border border-slate-200 rounded">
                    <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                      <thead className="bg-emerald-900 text-white sticky top-0 z-10">
                        <tr>
                          <th className="p-2 text-left">Tgl Bayar</th>
                          <th className="p-2 text-left">Cabang</th>
                          <th className="p-2 text-left">Karyawan</th>
                          <th className="p-2 text-right">Cicilan</th>
                          <th className="p-2 text-right">Sisa Kasbon</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {cicilanList.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-500">
                              Belum ada data cicilan kasbon bulan {hrPeriode}.
                            </td>
                          </tr>
                        ) : (
                          cicilanList.map((c) => (
                            <tr key={c.id} className="hover:bg-emerald-50/40">
                              <td className="p-1.5">{c.tanggal_bayar}</td>
                              <td className="p-1.5 font-semibold">{c.cabang}</td>
                              <td className="p-1.5 font-bold text-slate-900">
                                {c.nama_karyawan}
                              </td>
                              <td className="p-1.5 text-right font-extrabold text-emerald-700">
                                {fmtRp(c.nominal_cicilan)}
                              </td>
                              <td className="p-1.5 text-right font-bold text-amber-800">
                                {fmtRp(c.sisa_kasbon_setelahnya)}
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
          );
        })()}

        {/* SUB-TAB 1: HISTORI ABSENSI (DARI tb_absensi GAS) */}
        {hrSubTab === 'absensi' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-sm text-slate-800">
                  🕒 Histori Kehadiran Karyawan (`tb_absensi`) —{' '}
                  {historiAbsTanggal ? `Tanggal ${historiAbsTanggal}` : `Periode ${hrPeriode}`} ({activeCabang})
                </h2>
                <p className="text-[10px] text-slate-500">
                  Log presensi harian langsung dari Google Apps Script (cabang dummy 007AAA otomatis diabaikan).
                </p>
              </div>
              <span className="px-2.5 py-1 rounded bg-blue-50 border border-blue-200 text-[11px] font-extrabold text-blue-950">
                Total Log: {(gasHrData.absensiLog || []).length} Catatan
              </span>
            </div>

            <div className="overflow-auto max-h-[68vh] border border-slate-200 rounded-lg">
              <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                <thead className="bg-blue-950 text-white sticky top-0 z-10">
                  <tr>
                    <th className="p-2 text-left">Tanggal</th>
                    <th className="p-2 text-left">Cabang</th>
                    <th className="p-2 text-left">ID Karyawan</th>
                    <th className="p-2 text-left">Nama Karyawan</th>
                    <th className="p-2 text-center">Jam Masuk</th>
                    <th className="p-2 text-center">Jam Keluar</th>
                    <th className="p-2 text-center">Radius / GPS</th>
                    <th className="p-2 text-center">Kerja Pagi</th>
                    <th className="p-2 text-center">Uang Makan</th>
                    <th className="p-2 text-center">Overtime</th>
                    <th className="p-2 text-left">Catatan / Koreksi</th>
                    <th className="p-2 text-center">Bukti</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(gasHrData.absensiLog || []).length === 0 ? (
                    <tr>
                      <td colSpan={12} className="p-6 text-center text-slate-500">
                        Belum ada data histori absensi untuk filter ini. Jalankan `syncSemuaDataKeNextJs()` di GAS lalu klik Refresh.
                      </td>
                    </tr>
                  ) : (
                    (gasHrData.absensiLog || []).map((row: any) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="p-1.5 font-semibold text-slate-800">{row.tanggal}</td>
                        <td className="p-1.5 font-bold text-blue-950">{row.cabang}</td>
                        <td className="p-1.5 font-mono text-slate-500">{row.id_karyawan || '-'}</td>
                        <td className="p-1.5 font-bold text-slate-900">{row.nama}</td>
                        <td className="p-1.5 text-center font-mono text-emerald-700 font-bold">
                          {row.jam_masuk || '-'}
                        </td>
                        <td className="p-1.5 text-center font-mono text-amber-800 font-bold">
                          {row.jam_keluar || '-'}
                        </td>
                        <td className="p-1.5 text-center">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              String(row.status_radius || '').toUpperCase().includes('DALAM') ||
                              String(row.status_radius || '').toUpperCase() === 'VALID'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {row.status_radius || '-'}
                          </span>
                        </td>
                        <td className="p-1.5 text-center">
                          {row.dapat_kerja_pagi && row.dapat_kerja_pagi !== '0' ? (
                            <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 font-bold text-[10px]">
                              {row.dapat_kerja_pagi}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="p-1.5 text-center">
                          {row.dapat_uang_makan && row.dapat_uang_makan !== '0' ? (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 font-bold text-[10px]">
                              {row.dapat_uang_makan}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="p-1.5 text-center">
                          {row.dapat_overtime && row.dapat_overtime !== '0' ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                              {row.dapat_overtime}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="p-1.5 text-slate-600 max-w-xs truncate" title={row.catatan_koreksi || ''}>
                          {row.catatan_koreksi || '-'}
                        </td>
                        <td className="p-1.5 text-center">
                          {row.link_bukti_manual && String(row.link_bukti_manual).startsWith('http') ? (
                            <a
                              href={row.link_bukti_manual}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[10px]"
                            >
                              📎 Lihat
                            </a>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: PAYROLL MANUAL */}
        {hrSubTab === 'payroll' && (
          <div className="space-y-3">
            <h2 className="font-bold text-sm">
              💵 Kalkulasi Payroll &amp; Penggajian — Periode {hrPeriode} ({activeCabang})
            </h2>
            <div className="overflow-auto border border-slate-200 rounded">
              <table className="w-full border-collapse whitespace-nowrap">
                <thead className="bg-blue-950 text-white">
                  <tr>
                    <th className="p-2 text-left">Nama</th>
                    <th className="p-2 text-left">Jabatan</th>
                    <th className="p-2 text-center">Hadir</th>
                    <th className="p-2 text-right">Gaji Pokok</th>
                    <th className="p-2 text-right">Tunj. Hadir</th>
                    <th className="p-2 text-right">(+) Bonus / Ritase</th>
                    <th className="p-2 text-right">(-) Kasbon</th>
                    <th className="p-2 text-right">Take Home Pay</th>
                    <th className="p-2 text-center">Status &amp; Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {employees.map((e) => {
                    const d = payrollDraft[e.id] || { bonus: '0', kasbon: '0' };
                    const thp =
                      e.gajiPokok +
                      e.totalTunjangan +
                      (Number(d.bonus) || 0) -
                      (Number(d.kasbon) || 0);
                    return (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="p-1.5 font-bold">{e.nama}</td>
                        <td className="p-1.5">{e.jabatan}</td>
                        <td className="p-1.5 text-center font-bold">{e.jmlHadir} Hr</td>
                        <td className="p-1.5 text-right">{fmtRp(e.gajiPokok)}</td>
                        <td className="p-1.5 text-right">{fmtRp(e.totalTunjangan)}</td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={d.bonus}
                            onChange={(ev) =>
                              setPayrollDraft((prev) => ({
                                ...prev,
                                [e.id]: { ...d, bonus: ev.target.value },
                              }))
                            }
                            className="w-24 px-1.5 py-0.5 border rounded text-right"
                          />
                        </td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={d.kasbon}
                            onChange={(ev) =>
                              setPayrollDraft((prev) => ({
                                ...prev,
                                [e.id]: { ...d, kasbon: ev.target.value },
                              }))
                            }
                            className="w-24 px-1.5 py-0.5 border rounded text-right text-red-600"
                          />
                        </td>
                        <td className="p-1.5 text-right font-extrabold text-blue-950 bg-blue-50">
                          {fmtRp(thp)}
                        </td>
                        <td className="p-1.5 text-center">
                          <button
                            onClick={() => finalisasiPayroll(e)}
                            className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded cursor-pointer"
                          >
                            {e.statusBayar === 'FINAL' ? '✓ Update Slip' : '💾 Finalkan Slip'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: MASTER KARYAWAN */}
        {hrSubTab === 'karyawan' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-teal-200 p-3 overflow-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div>
                  <h3 className="font-bold text-xs text-teal-950">
                    🔗 Master Karyawan Tersinkron dari GAS (`tb_karyawan`) — {activeCabang}
                  </h3>
                  <p className="text-[10px] text-slate-500">
                    Data otomatis diambil dari sheet `tb_karyawan` (cabang dummy 007AAA otomatis diabaikan).
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded bg-teal-50 border border-teal-200 text-[11px] font-extrabold text-teal-900">
                  Total: {(gasHrData.karyawanRecap || []).length} Karyawan
                </span>
              </div>

              <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                <thead className="bg-teal-900 text-white">
                  <tr>
                    <th className="p-2 text-left">Cabang</th>
                    <th className="p-2 text-left">ID Karyawan</th>
                    <th className="p-2 text-left">Nama Lengkap</th>
                    <th className="p-2 text-left">Jabatan</th>
                    <th className="p-2 text-right">Gaji Harian</th>
                    <th className="p-2 text-right">Insentif Khusus</th>
                    <th className="p-2 text-center">Libur Rutin</th>
                    <th className="p-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(gasHrData.karyawanRecap || []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-4 text-center text-slate-500">
                        Belum ada data master karyawan tersinkron dari GAS. Jalankan `syncSemuaDataKeNextJs()` di GAS.
                      </td>
                    </tr>
                  ) : (
                    (gasHrData.karyawanRecap || []).map((k: any) => (
                      <tr key={k.id} className="hover:bg-teal-50/40">
                        <td className="p-1.5 font-semibold">{k.cabang}</td>
                        <td className="p-1.5 font-mono text-slate-600">{k.id_karyawan}</td>
                        <td className="p-1.5 font-bold text-slate-900">{k.nama_lengkap}</td>
                        <td className="p-1.5">{k.jabatan || '-'}</td>
                        <td className="p-1.5 text-right font-semibold">{fmtRp(k.gaji_harian)}</td>
                        <td className="p-1.5 text-right">{fmtRp(k.insentif_khusus)}</td>
                        <td className="p-1.5 text-center">{k.hari_libur_rutin || '-'}</td>
                        <td className="p-1.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              k.status === 'AKTIF'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {k.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="space-y-3">
              <form
                onSubmit={tambahKaryawan}
                className="bg-slate-50/60 rounded-lg border border-slate-200 p-3 grid grid-cols-2 md:grid-cols-6 gap-2.5 items-end"
              >
                <div>
                  <label className="block font-bold mb-1">NIK / Kode</label>
                  <input
                    type="text"
                    value={karyNik}
                    onChange={(e) => setKaryNik(e.target.value)}
                    placeholder="EMP-01"
                    className="w-full px-2 py-1.5 border bg-white rounded uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Nama Lengkap *</label>
                  <input
                    type="text"
                    value={karyNama}
                    onChange={(e) => setKaryNama(e.target.value)}
                    placeholder="Nama Karyawan"
                    className="w-full px-2 py-1.5 border bg-white rounded uppercase"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Jabatan</label>
                  <select
                    value={karyJabatan}
                    onChange={(e) => setKaryJabatan(e.target.value)}
                    className="w-full px-2 py-1.5 border bg-white rounded"
                  >
                    <option value="SOPIR">SOPIR</option>
                    <option value="KENEK">KENEK</option>
                    <option value="ADMIN">ADMIN CABANG</option>
                    <option value="GUDANG">CHECKER / GUDANG</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Gaji Pokok / Bln</label>
                  <input
                    type="number"
                    value={karyGapok}
                    onChange={(e) => setKaryGapok(e.target.value)}
                    placeholder="2000000"
                    className="w-full px-2 py-1.5 border bg-white rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Uang Makan / Hari</label>
                  <input
                    type="number"
                    value={karyTunj}
                    onChange={(e) => setKaryTunj(e.target.value)}
                    placeholder="25000"
                    className="w-full px-2 py-1.5 border bg-white rounded"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded cursor-pointer"
                >
                  ➕ Tambah Karyawan
                </button>
              </form>

              <div className="rounded-lg border border-slate-200 p-3 overflow-auto">
                <h3 className="font-bold text-xs text-slate-700 mb-2">
                  📋 Daftar Karyawan Manual / Lokal Web ({employees.length})
                </h3>
                <table className="w-full border-collapse whitespace-nowrap">
                  <thead className="bg-blue-950 text-white">
                    <tr>
                      <th className="p-2 text-left">Cabang</th>
                      <th className="p-2 text-left">NIK</th>
                      <th className="p-2 text-left">Nama</th>
                      <th className="p-2 text-left">Jabatan</th>
                      <th className="p-2 text-right">Gaji Pokok</th>
                      <th className="p-2 text-right">Tunjangan Harian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {employees.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-4 text-center text-slate-500">
                          Belum ada karyawan input manual.
                        </td>
                      </tr>
                    ) : (
                      employees.map((e) => (
                        <tr key={e.id}>
                          <td className="p-1.5 font-semibold">{e.cabang}</td>
                          <td className="p-1.5">{e.nik || '-'}</td>
                          <td className="p-1.5 font-bold">{e.nama}</td>
                          <td className="p-1.5">{e.jabatan}</td>
                          <td className="p-1.5 text-right">{fmtRp(e.gajiPokok)}</td>
                          <td className="p-1.5 text-right">{fmtRp(e.tunjanganHarian)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}