'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CABANG_LIST } from '@/lib/constants';

interface ArmadaTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  badgeSisaHari: (sisa: number | null) => React.ReactNode;
  fmtRp: (n: number) => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
}

const INTERVAL_SERVIS_HARI = 90; // Pengingat rutin ganti oli / servis setiap 90 hari (3 bulan)

function toIsoDate(raw: unknown): string {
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
  return '';
}

function diffDaysFromToday(isoDate: string): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`);
  if (isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export default function ArmadaTab({
  activeCabang,
  CabangSelectorCompact,
  badgeSisaHari,
  fmtRp,
  notify,
}: ArmadaTabProps) {
  const [armadaRows, setArmadaRows] = useState<any[]>([]);
  const [loadingArmada, setLoadingArmada] = useState(false);
  const [showArmadaForm, setShowArmadaForm] = useState(false);
  const [armNopol, setArmNopol] = useState('');
  const [armCabang, setArmCabang] = useState(
    activeCabang !== 'ALL' ? activeCabang : 'PURWOKERTO'
  );
  const [armJenis, setArmJenis] = useState('');
  const [armKir, setArmKir] = useState('');
  const [armPajak, setArmPajak] = useState('');
  const [armStnk, setArmStnk] = useState('');
  const [armKet, setArmKet] = useState('');

  const [armSubTab, setArmSubTab] = useState<'unit' | 'perawatan'>('unit');
  const [armMntRows, setArmMntRows] = useState<any[]>([]);
  const [armMntAllRows, setArmMntAllRows] = useState<any[]>([]);
  const [selectedNopol, setSelectedNopol] = useState<string>('');
  const [armMntSummary, setArmMntSummary] = useState({
    totalBiaya: 0,
    totalKasGudang: 0,
    totalKasPenampung: 0,
  });
  const [armMntPeriode, setArmMntPeriode] = useState(() =>
    new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7)
  );
  const [loadingArmMnt, setLoadingArmMnt] = useState(false);

  // Form Perawatan
  const [mntTanggal, setMntTanggal] = useState(() =>
    new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [mntNopol, setMntNopol] = useState('');
  const [mntKategori, setMntKategori] = useState('SERVIS BESAR / KECIL');
  const [mntUraian, setMntUraian] = useState('');
  const [mntBengkel, setMntBengkel] = useState('');
  const [mntOdo, setMntOdo] = useState('');
  const [mntNominal, setMntNominal] = useState('');
  const [mntSumber, setMntSumber] = useState<'KAS_GUDANG' | 'KAS_PENAMPUNG' | 'TIDAK_TERHUBUNG'>(
    'KAS_GUDANG'
  );

  const loadArmada = useCallback(async () => {
    setLoadingArmada(true);
    try {
      const res = await fetch(`/api/armada?cabang=${encodeURIComponent(activeCabang)}`);
      const data = await res.json();
      if (data.ok) {
        const rows = data.rows || [];
        setArmadaRows(rows);
        if (rows.length > 0 && !selectedNopol) {
          setSelectedNopol(rows[0].nopol);
        }
      }
    } finally {
      setLoadingArmada(false);
    }
  }, [activeCabang, selectedNopol]);

  const loadArmadaMnt = useCallback(async () => {
    setLoadingArmMnt(true);
    try {
      const res = await fetch(
        `/api/armada?mode=maintenance&cabang=${encodeURIComponent(activeCabang)}&periode=${encodeURIComponent(armMntPeriode)}`
      );
      const data = await res.json();
      if (data.ok) {
        setArmMntRows(data.rows || []);
        if (data.summary) setArmMntSummary(data.summary);
      }
    } finally {
      setLoadingArmMnt(false);
    }
  }, [activeCabang, armMntPeriode]);

  // Muat seluruh histori perawatan (tanpa filter bulan) untuk pengingat ganti oli/servis & panel histori per unit
  const loadArmadaMntAll = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/armada?mode=maintenance&cabang=${encodeURIComponent(activeCabang)}&periode=`
      );
      const data = await res.json();
      if (data.ok) {
        setArmMntAllRows(data.rows || []);
      }
    } catch {
      // Abaikan jika backend belum mendukung periode kosong
    }
  }, [activeCabang]);

  useEffect(() => {
    loadArmada();
    loadArmadaMntAll();
  }, [loadArmada, loadArmadaMntAll]);

  useEffect(() => {
    if (armSubTab === 'perawatan') {
      loadArmadaMnt();
    }
  }, [armSubTab, loadArmadaMnt]);

  // Hitung tanggal servis / ganti oli terakhir per nopol
  const servisInfoByNopol = useMemo(() => {
    const map: Record<string, { lastDate: string; lastUraian: string; sisaHari: number | null }> =
      {};
    const sourceRows = armMntAllRows.length > 0 ? armMntAllRows : armMntRows;

    sourceRows.forEach((m: any) => {
      const nopol = String(m.nopol || '').trim().toUpperCase();
      if (!nopol) return;
      const kat = String(m.kategori || '').toUpperCase();
      const uraian = String(m.uraian || '').toUpperCase();
      const isServisAtauOli =
        kat.includes('SERVIS') || kat.includes('OLI') || uraian.includes('OLI') || uraian.includes('SERVIS');
      if (!isServisAtauOli) return;

      const iso = toIsoDate(m.tanggal);
      if (!iso) return;
      if (!map[nopol] || iso > map[nopol].lastDate) {
        const nextDate = new Date(`${iso}T00:00:00`);
        nextDate.setDate(nextDate.getDate() + INTERVAL_SERVIS_HARI);
        const nextIso = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(nextDate.getDate()).padStart(2, '0')}`;
        map[nopol] = {
          lastDate: iso,
          lastUraian: String(m.uraian || '-'),
          sisaHari: diffDaysFromToday(nextIso),
        };
      }
    });
    return map;
  }, [armMntAllRows, armMntRows]);

  const historiSelectedUnit = useMemo(() => {
    if (!selectedNopol) return [];
    const target = selectedNopol.trim().toUpperCase();
    const sourceRows = armMntAllRows.length > 0 ? armMntAllRows : armMntRows;
    return sourceRows
      .filter((m: any) => String(m.nopol || '').trim().toUpperCase() === target)
      .sort((a: any, b: any) => toIsoDate(b.tanggal).localeCompare(toIsoDate(a.tanggal)));
  }, [selectedNopol, armMntAllRows, armMntRows]);

  const totalBiayaSelectedUnit = useMemo(
    () => historiSelectedUnit.reduce((s, m) => s + Number(m.nominal || 0), 0),
    [historiSelectedUnit]
  );

  async function simpanArmada(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/armada', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cabang: armCabang,
        nopol: armNopol,
        jenisKendaraan: armJenis,
        tglKir: armKir,
        tglPajak: armPajak,
        tglStnk: armStnk,
        keterangan: armKet,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setArmCabang(activeCabang !== 'ALL' ? activeCabang : 'PURWOKERTO');
      setArmNopol('');
      setArmJenis('');
      setArmKir('');
      setArmPajak('');
      setArmStnk('');
      setArmKet('');
      setShowArmadaForm(false);
      loadArmada();
    } else {
      notify(data.error || 'Gagal menyimpan armada', 'err');
    }
  }

  const editArmada = (a: any) => {
    setArmCabang(a.cabang || (activeCabang !== 'ALL' ? activeCabang : 'PURWOKERTO'));
    setArmNopol(a.nopol || '');
    setArmJenis(a.jenisKendaraan || '');
    setArmKir(a.tglKirISO || '');
    setArmPajak(a.tglPajakISO || '');
    setArmStnk(a.tglStnkISO || '');
    setArmKet(a.keterangan || '');
    setShowArmadaForm(true);
  };

  const hapusArmada = async (id: number, nopol: string) => {
    if (!confirm(`Hapus unit armada ${nopol}?`)) return;
    const res = await fetch(`/api/armada?id=${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.ok) loadArmada();
  };

  const simpanPerawatan = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/armada?mode=maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'maintenance',
        cabang: activeCabang,
        tanggal: mntTanggal,
        nopol: mntNopol,
        kategori: mntKategori,
        uraian: mntUraian,
        bengkel: mntBengkel,
        odometer: mntOdo,
        nominal: mntNominal,
        sumberDana: mntSumber,
      }),
    });
    const data = await res.json();
    alert(data.message || data.error);
    if (data.ok) {
      setMntUraian('');
      setMntBengkel('');
      setMntOdo('');
      setMntNominal('');
      loadArmadaMnt();
      loadArmadaMntAll();
      loadArmada();
    }
  };

  const hapusPerawatan = async (id: number) => {
    if (!confirm('Hapus histori perawatan ini? Mutasi kas terkait (jika ada) juga akan dihapus.'))
      return;
    const res = await fetch(`/api/armada?mode=maintenance&id=${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.ok) {
      loadArmadaMnt();
      loadArmadaMntAll();
    }
  };

  const badgeServis = (nopol: string) => {
    const info = servisInfoByNopol[String(nopol || '').trim().toUpperCase()];
    if (!info) {
      return (
        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 font-bold text-[10px]">
          Belum Ada Data
        </span>
      );
    }
    const sisa = info.sisaHari ?? 0;
    if (sisa < 0) {
      return (
        <span
          title={`Servis terakhir: ${info.lastDate} (${info.lastUraian})`}
          className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]"
        >
          Lewat {Math.abs(sisa)} Hr
        </span>
      );
    }
    if (sisa <= 14) {
      return (
        <span
          title={`Servis terakhir: ${info.lastDate} (${info.lastUraian})`}
          className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]"
        >
          H-{sisa} Hr
        </span>
      );
    }
    return (
      <span
        title={`Servis terakhir: ${info.lastDate} (${info.lastUraian})`}
        className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]"
      >
        {sisa} Hr
      </span>
    );
  };

  const jmlUnit = armadaRows.length;
  const kirKritis = armadaRows.filter((a) => a.sisaKir !== null && a.sisaKir <= 30).length;
  const pajakKritis = armadaRows.filter((a) => a.sisaPajak !== null && a.sisaPajak <= 30).length;
  const stnkKritis = armadaRows.filter((a) => a.sisaStnk !== null && a.sisaStnk <= 30).length;
  const servisKritis = armadaRows.filter((a) => {
    const info = servisInfoByNopol[String(a.nopol || '').trim().toUpperCase()];
    return info && info.sisaHari !== null && info.sisaHari <= 14;
  }).length;

  return (
    <div className="bg-sky-100 h-full w-full flex flex-col overflow-hidden">
      {/* HEADER UTAMA (TERKUNCI DIAM DI ATAS) */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-extrabold text-sm tracking-tight text-white">
            🚛 Armada — <span className="text-amber-300">{activeCabang}</span>
          </h2>
          <span className="hidden xl:inline text-[11px] text-sky-200/80">
            • Monitoring KIR, Pajak, STNK, Ganti Oli &amp; Histori Perawatan
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <div className="bg-white/95 text-slate-900 rounded-lg px-0.5 py-0.5 shadow-xs">
            {CabangSelectorCompact}
          </div>
          {armSubTab === 'unit' && (
            <button
              type="button"
              onClick={() => {
                setArmCabang(activeCabang !== 'ALL' ? activeCabang : 'PURWOKERTO');
                setArmNopol('');
                setArmJenis('');
                setArmKir('');
                setArmPajak('');
                setArmStnk('');
                setArmKet('');
                setShowArmadaForm((prev) => !prev);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-[11px] cursor-pointer transition"
            >
              {showArmadaForm ? '✕ Tutup Form' : '➕ Tambah / Edit Unit'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              loadArmada();
              loadArmadaMntAll();
              if (armSubTab === 'perawatan') loadArmadaMnt();
            }}
            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-[11px] cursor-pointer transition"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* STRIP SUB-TAB & PENGINGAT (BIRU MUDA, TERKUNCI DIAM) */}
      <div className="bg-sky-100 border-b border-sky-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setArmSubTab('unit')}
            className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
              armSubTab === 'unit'
                ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-50'
            }`}
          >
            Unit Armada ({jmlUnit})
          </button>
          <button
            type="button"
            onClick={() => {
              setArmSubTab('perawatan');
              loadArmadaMnt();
            }}
            className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
              armSubTab === 'perawatan'
                ? 'bg-teal-800 text-white border-teal-800 shadow-2xs'
                : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-50'
            }`}
          >
            🔧 Perawatan &amp; Sparepart ({armMntAllRows.length || armMntRows.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {armSubTab === 'unit' ? (
            <>
              {(kirKritis > 0 || pajakKritis > 0 || stnkKritis > 0) && (
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold border border-rose-200">
                  ⚠ {kirKritis + pajakKritis + stnkKritis} Surat Jatuh Tempo ≤ 30 Hr
                </span>
              )}
              {servisKritis > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold border border-amber-300">
                  🛢️ {servisKritis} Unit Waktunya Ganti Oli / Servis
                </span>
              )}
              <span className="text-slate-600 text-[10px]">
                *Klik baris unit untuk melihat histori servis di bawah
              </span>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div>
                <span className="text-slate-600 font-semibold">Total ({armMntPeriode}):</span>{' '}
                <strong className="text-slate-900 font-black">
                  {fmtRp(armMntSummary.totalBiaya)}
                </strong>
              </div>
              <div>
                <span className="text-blue-800 font-semibold">Kas Gudang:</span>{' '}
                <strong className="text-blue-950 font-black">
                  {fmtRp(armMntSummary.totalKasGudang)}
                </strong>
              </div>
              <div>
                <span className="text-teal-800 font-semibold">Kas Penampung:</span>{' '}
                <strong className="text-teal-950 font-black">
                  {fmtRp(armMntSummary.totalKasPenampung)}
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AREA KONTEN UTAMA */}
      {armSubTab === 'unit' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
          {showArmadaForm && (
            <form
              onSubmit={simpanArmada}
              className="bg-slate-50 border-b border-slate-200 p-3 grid grid-cols-2 md:grid-cols-7 gap-2.5 items-end text-[11px] shrink-0"
            >
              <div>
                <label className="block font-bold mb-1">Cabang *</label>
                <select
                  value={armCabang}
                  onChange={(e) => setArmCabang(e.target.value)}
                  className="w-full px-2 py-1.5 border bg-white rounded font-bold focus:outline-none focus:border-blue-600"
                  required
                >
                  {CABANG_LIST.map((cab) => (
                    <option key={cab} value={cab}>
                      {cab}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Nopol *</label>
                <input
                  type="text"
                  value={armNopol}
                  onChange={(e) => setArmNopol(e.target.value)}
                  placeholder="R 1234 AB"
                  className="w-full px-2 py-1.5 border bg-white rounded uppercase"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Jenis Unit</label>
                <input
                  type="text"
                  value={armJenis}
                  onChange={(e) => setArmJenis(e.target.value)}
                  placeholder="L300 / CDE / CDD"
                  className="w-full px-2 py-1.5 border bg-white rounded uppercase"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Jatuh Tempo KIR</label>
                <input
                  type="date"
                  value={armKir}
                  onChange={(e) => setArmKir(e.target.value)}
                  className="w-full px-2 py-1.5 border bg-white rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Jatuh Tempo Pajak</label>
                <input
                  type="date"
                  value={armPajak}
                  onChange={(e) => setArmPajak(e.target.value)}
                  className="w-full px-2 py-1.5 border bg-white rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Jatuh Tempo STNK</label>
                <input
                  type="date"
                  value={armStnk}
                  onChange={(e) => setArmStnk(e.target.value)}
                  className="w-full px-2 py-1.5 border bg-white rounded"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={armKet}
                  onChange={(e) => setArmKet(e.target.value)}
                  placeholder="Ket"
                  className="w-full px-2 py-1.5 border bg-white rounded"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-blue-800 hover:bg-blue-900 text-white font-bold rounded shrink-0 cursor-pointer"
                >
                  💾 Simpan
                </button>
              </div>
            </form>
          )}

          {/* TABEL ATAS: UNIT ARMADA (EDGE-TO-EDGE) */}
          <div className="overflow-auto max-h-[45%] border-b border-sky-200 shrink-0">
            <table className="w-full text-[11px] border-collapse whitespace-nowrap">
              <thead className="bg-sky-800 text-white sticky top-0 z-10">
                <tr>
                  <th className="p-2 text-left">Cabang</th>
                  <th className="p-2 text-left">Nopol</th>
                  <th className="p-2 text-left">Jenis</th>
                  <th className="p-2 text-left">Tgl KIR</th>
                  <th className="p-2 text-center">Status KIR</th>
                  <th className="p-2 text-left">Tgl Pajak</th>
                  <th className="p-2 text-center">Status Pajak</th>
                  <th className="p-2 text-left">Tgl STNK</th>
                  <th className="p-2 text-center">Status STNK</th>
                  <th className="p-2 text-center bg-teal-900/70">Pengingat Oli/Servis</th>
                  <th className="p-2 text-left">Keterangan</th>
                  <th className="p-2 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingArmada ? (
                  <tr>
                    <td colSpan={12} className="p-5 text-center text-slate-500">
                      Memuat data armada...
                    </td>
                  </tr>
                ) : armadaRows.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="p-5 text-center text-slate-500">
                      Belum ada data armada terdaftar.
                    </td>
                  </tr>
                ) : (
                  armadaRows.map((a) => {
                    const isSelected = selectedNopol === a.nopol;
                    return (
                      <tr
                        key={a.id}
                        onClick={() => setSelectedNopol(a.nopol)}
                        className={`cursor-pointer transition ${
                          isSelected ? 'bg-sky-100/80' : 'hover:bg-sky-50/60'
                        }`}
                      >
                        <td className="p-1.5 font-semibold">{a.cabang}</td>
                        <td className="p-1.5 font-extrabold text-blue-950">{a.nopol}</td>
                        <td className="p-1.5">{a.jenisKendaraan}</td>
                        <td className="p-1.5">{a.tglKir}</td>
                        <td className="p-1.5 text-center">{badgeSisaHari(a.sisaKir)}</td>
                        <td className="p-1.5">{a.tglPajak}</td>
                        <td className="p-1.5 text-center">{badgeSisaHari(a.sisaPajak)}</td>
                        <td className="p-1.5">{a.tglStnk}</td>
                        <td className="p-1.5 text-center">{badgeSisaHari(a.sisaStnk)}</td>
                        <td className="p-1.5 text-center bg-teal-50/30">{badgeServis(a.nopol)}</td>
                        <td className="p-1.5 text-slate-500">{a.keterangan}</td>
                        <td
                          className="p-1.5 text-center space-x-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedNopol(a.nopol)}
                            className="px-2 py-0.5 rounded bg-sky-100 hover:bg-sky-200 text-sky-900 font-bold cursor-pointer"
                          >
                            📋 Histori
                          </button>
                          <button
                            type="button"
                            onClick={() => editArmada(a)}
                            className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => hapusArmada(a.id, a.nopol)}
                            className="px-2 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold cursor-pointer"
                          >
                            🗑️
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* PANEL BAWAH: HISTORI SERVIS & GANTI OLI PER KENDARAAN */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="px-4 py-1.5 bg-sky-100 border-b border-sky-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-extrabold text-sky-950">
                  📋 Histori Perawatan &amp; Ganti Oli —{' '}
                  <span className="text-blue-900">{selectedNopol || 'Pilih Unit'}</span>
                </span>
                <span className="text-[11px] font-bold text-rose-700">
                  (Total: {fmtRp(totalBiayaSelectedUnit)})
                </span>
              </div>
              {selectedNopol && (
                <button
                  type="button"
                  onClick={() => {
                    setMntNopol(selectedNopol);
                    setArmSubTab('perawatan');
                    loadArmadaMnt();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-teal-800 hover:bg-teal-900 text-white font-bold text-[11px] cursor-pointer"
                >
                  ➕ Catat Servis / Ganti Oli {selectedNopol}
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-auto bg-white">
              <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                <thead className="bg-slate-800 text-white sticky top-0 z-10">
                  <tr>
                    <th className="p-2 text-left">Tanggal</th>
                    <th className="p-2 text-left">Kategori</th>
                    <th className="p-2 text-left">Uraian &amp; Bengkel</th>
                    <th className="p-2 text-center">Sumber Dana</th>
                    <th className="p-2 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {historiSelectedUnit.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-4 text-center text-slate-500">
                        {selectedNopol
                          ? `Belum ada histori perawatan / ganti oli untuk unit ${selectedNopol}.`
                          : 'Klik salah satu baris armada di atas untuk melihat histori perawatannya.'}
                      </td>
                    </tr>
                  ) : (
                    historiSelectedUnit.map((m) => (
                      <tr key={m.id} className="hover:bg-sky-50/70">
                        <td className="p-1.5 font-semibold">{m.tanggal}</td>
                        <td className="p-1.5 font-bold text-slate-800">{m.kategori}</td>
                        <td className="p-1.5">
                          <span className="font-semibold text-slate-900">{m.uraian}</span>
                          {m.bengkel && (
                            <span className="text-[10px] text-slate-500 ml-2">
                              (Bengkel: {m.bengkel})
                            </span>
                          )}
                        </td>
                        <td className="p-1.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              m.sumberDana === 'KAS_GUDANG'
                                ? 'bg-blue-100 text-blue-900'
                                : m.sumberDana === 'KAS_PENAMPUNG'
                                ? 'bg-teal-100 text-teal-900'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {m.sumberDana === 'KAS_GUDANG'
                              ? 'KAS GUDANG'
                              : m.sumberDana === 'KAS_PENAMPUNG'
                              ? 'KAS PENAMPUNG'
                              : 'HISTORI SAJA'}
                          </span>
                        </td>
                        <td className="p-1.5 text-right font-black text-rose-700">
                          {fmtRp(m.nominal)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: FORM & HISTORI PERAWATAN & SPAREPART */}
      {armSubTab === 'perawatan' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
          <form
            onSubmit={simpanPerawatan}
            className="bg-slate-50 border-b border-slate-200 p-3 grid grid-cols-2 md:grid-cols-4 gap-2.5 items-end text-[11px] shrink-0"
          >
            <div>
              <label className="block font-bold mb-1">Tanggal *</label>
              <input
                type="date"
                value={mntTanggal}
                onChange={(e) => setMntTanggal(e.target.value)}
                className="w-full px-2 py-1.5 border bg-white rounded"
                required
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Nopol Unit *</label>
              <select
                value={mntNopol}
                onChange={(e) => setMntNopol(e.target.value)}
                className="w-full px-2 py-1.5 border bg-white rounded font-bold"
                required
              >
                <option value="">-- Pilih Armada --</option>
                {armadaRows.map((a) => (
                  <option key={a.id} value={a.nopol}>
                    {a.nopol} ({a.jenisKendaraan || a.cabang})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Kategori</label>
              <select
                value={mntKategori}
                onChange={(e) => setMntKategori(e.target.value)}
                className="w-full px-2 py-1.5 border bg-white rounded"
              >
                <option value="SERVIS BESAR / KECIL">SERVIS BESAR / KECIL</option>
                <option value="GANTI OLI">GANTI OLI</option>
                <option value="SPAREPART">SPAREPART</option>
                <option value="GANTI BAN">GANTI BAN</option>
                <option value="BODY / LAS">BODY / LAS</option>
                <option value="KIR">KIR (Auto +6 Bln)</option>
                <option value="PAJAK TAHUNAN">PAJAK TAHUNAN (Auto +1 Thn)</option>
                <option value="PAJAK 5 TAHUNAN / STNK">PAJAK 5 TAHUNAN / STNK (Auto +5 Thn)</option>
                <option value="LAIN-LAIN">LAIN-LAIN</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Sumber Dana (Link Kas) *</label>
              <select
                value={mntSumber}
                onChange={(e) => setMntSumber(e.target.value as any)}
                className="w-full px-2 py-1.5 border bg-white rounded font-bold text-teal-900"
              >
                <option value="KAS_GUDANG">💵 Kas Gudang Cabang</option>
                <option value="KAS_PENAMPUNG">🏦 Kas Penampung / Accounting</option>
                <option value="TIDAK_TERHUBUNG">📋 Catat Histori Saja (Tanpa Kas)</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block font-bold mb-1">Uraian Perawatan / Sparepart *</label>
              <input
                type="text"
                value={mntUraian}
                onChange={(e) => setMntUraian(e.target.value)}
                placeholder="Contoh: Ganti kampas rem depan + oli mesin"
                className="w-full px-2 py-1.5 border bg-white rounded"
                required
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Bengkel / Toko</label>
              <input
                type="text"
                value={mntBengkel}
                onChange={(e) => setMntBengkel(e.target.value)}
                placeholder="Nama bengkel"
                className="w-full px-2 py-1.5 border bg-white rounded"
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block font-bold mb-1">Nominal (Rp) *</label>
                <input
                  type="number"
                  value={mntNominal}
                  onChange={(e) => setMntNominal(e.target.value)}
                  placeholder="250000"
                  className="w-full px-2 py-1.5 border bg-white rounded font-bold text-right"
                  required
                />
              </div>
              <button
                type="submit"
                className="self-end px-3 py-1.5 bg-teal-800 hover:bg-teal-900 text-white font-bold rounded shrink-0 cursor-pointer"
              >
                💾 Simpan
              </button>
            </div>
          </form>

          <div className="px-4 py-1.5 bg-sky-100 border-b border-sky-200 flex items-center justify-between shrink-0">
            <span className="text-xs font-bold text-sky-950">
              Riwayat Perawatan &amp; Sparepart — {armMntPeriode}
            </span>
            <input
              type="month"
              value={armMntPeriode}
              onChange={(e) => setArmMntPeriode(e.target.value)}
              className="px-2 py-1 border border-sky-300 bg-white rounded text-xs font-bold"
            />
          </div>

          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-[11px] border-collapse whitespace-nowrap">
              <thead className="bg-teal-900 text-white sticky top-0 z-10">
                <tr>
                  <th className="p-2 text-left">Tanggal</th>
                  <th className="p-2 text-left">Nopol</th>
                  <th className="p-2 text-left">Kategori</th>
                  <th className="p-2 text-left">Uraian &amp; Bengkel</th>
                  <th className="p-2 text-center">Sumber Dana</th>
                  <th className="p-2 text-right">Nominal</th>
                  <th className="p-2 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingArmMnt ? (
                  <tr>
                    <td colSpan={7} className="p-4 text-center text-slate-500">
                      Memuat histori perawatan...
                    </td>
                  </tr>
                ) : armMntRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-4 text-center text-slate-500">
                      Belum ada histori perawatan pada periode {armMntPeriode}.
                    </td>
                  </tr>
                ) : (
                  armMntRows.map((m) => (
                    <tr key={m.id} className="hover:bg-sky-50/70">
                      <td className="p-1.5 font-semibold">{m.tanggal}</td>
                      <td className="p-1.5 font-extrabold text-blue-950">{m.nopol}</td>
                      <td className="p-1.5">{m.kategori}</td>
                      <td className="p-1.5">
                        <div className="font-semibold text-slate-900">{m.uraian}</div>
                        {m.bengkel && (
                          <div className="text-[10px] text-slate-500">
                            Bengkel: {m.bengkel}
                          </div>
                        )}
                      </td>
                      <td className="p-1.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            m.sumberDana === 'KAS_GUDANG'
                              ? 'bg-blue-100 text-blue-900'
                              : m.sumberDana === 'KAS_PENAMPUNG'
                              ? 'bg-teal-100 text-teal-900'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {m.sumberDana === 'KAS_GUDANG'
                            ? 'KAS GUDANG'
                            : m.sumberDana === 'KAS_PENAMPUNG'
                            ? 'KAS PENAMPUNG'
                            : 'HISTORI SAJA'}
                        </span>
                      </td>
                      <td className="p-1.5 text-right font-black text-rose-700">
                        {fmtRp(m.nominal)}
                      </td>
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => hapusPerawatan(m.id)}
                          className="px-2 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold cursor-pointer"
                        >
                          🗑️
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}