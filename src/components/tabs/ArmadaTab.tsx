'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CABANG_LIST } from '@/lib/db';

interface ArmadaTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  badgeSisaHari: (sisa: number | null) => React.ReactNode;
  fmtRp: (n: number) => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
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
  const [mntKategori, setMntKategori] = useState('SERVIS RUTIN');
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
      if (data.ok) setArmadaRows(data.rows || []);
    } finally {
      setLoadingArmada(false);
    }
  }, [activeCabang]);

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

  useEffect(() => {
    loadArmada();
  }, [loadArmada]);

  useEffect(() => {
    if (armSubTab === 'perawatan') {
      loadArmadaMnt();
    }
  }, [armSubTab, loadArmadaMnt]);

  async function simpanArmada(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/armada', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cabang: armCabang, // <-- gunakan armCabang, bukan activeCabang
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
      loadArmada();
    } else {
      notify(data.error || 'Gagal menyimpan armada', 'err');
    }
  }

  const editArmada = (a: any) => {
    setArmCabang(a.cabang || (activeCabang !== 'ALL' ? activeCabang : 'PURWOKERTO')); // <-- ikutkan cabang asli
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
      loadArmada();
    }
  };

  const hapusPerawatan = async (id: number) => {
    if (!confirm('Hapus histori perawatan ini? Mutasi kas terkait (jika ada) juga akan dihapus.'))
      return;
    const res = await fetch(`/api/armada?mode=maintenance&id=${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.ok) loadArmadaMnt();
  };

  const jmlUnit = armadaRows.length;
  const kirKritis = armadaRows.filter((a) => a.sisaKir !== null && a.sisaKir <= 30).length;
  const pajakKritis = armadaRows.filter((a) => a.sisaPajak !== null && a.sisaPajak <= 30).length;
  const stnkKritis = armadaRows.filter((a) => a.sisaStnk !== null && a.sisaStnk <= 30).length;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-clip">
      {/* STICKY HEADER KARTU TAB */}
      <div className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur border-b border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-extrabold text-sm text-blue-950 mr-1">
            🚛 Armada — {activeCabang}
          </h2>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setArmSubTab('unit')}
              className={`px-3 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                armSubTab === 'unit'
                  ? 'bg-blue-950 text-white shadow-sm'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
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
              className={`px-3 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                armSubTab === 'perawatan'
                  ? 'bg-teal-900 text-white shadow-sm'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              🔧 Perawatan &amp; Sparepart ({armMntRows.length})
            </button>
          </div>

          {(kirKritis > 0 || pajakKritis > 0 || stnkKritis > 0) && armSubTab === 'unit' && (
            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[11px] font-bold">
              ⚠ {kirKritis + pajakKritis + stnkKritis} Jatuh Tempo ≤ 30 Hr
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {CabangSelectorCompact}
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
              className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg text-xs cursor-pointer"
            >
              {showArmadaForm ? '✕ Tutup Form' : '➕ Tambah / Edit Unit'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (armSubTab === 'unit') {
                loadArmada();
              } else {
                loadArmadaMnt();
              }
            }}
            className="px-3 py-1 bg-blue-800 hover:bg-blue-900 text-white font-bold rounded-lg text-xs cursor-pointer"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* ISI KONTEN */}
      <div className="p-3.5 space-y-3">
        {/* SUB-TAB 1: DAFTAR UNIT ARMADA */}
        {armSubTab === 'unit' && (
          <>
            {showArmadaForm && (
              <form
                onSubmit={simpanArmada}
                className="bg-slate-50/70 rounded-lg border border-slate-200 p-3 grid grid-cols-2 md:grid-cols-7 gap-2.5 items-end text-[11px]"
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

            <div className="overflow-auto max-h-[68vh] border border-slate-200 rounded-lg">
              <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                <thead className="bg-blue-950 text-white sticky top-0 z-10">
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
                    <th className="p-2 text-left">Keterangan</th>
                    <th className="p-2 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loadingArmada ? (
                    <tr>
                      <td colSpan={11} className="p-5 text-center text-slate-500">
                        Memuat data armada...
                      </td>
                    </tr>
                  ) : armadaRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-5 text-center text-slate-500">
                        Belum ada data armada terdaftar.
                      </td>
                    </tr>
                  ) : (
                    armadaRows.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="p-1.5 font-semibold">{a.cabang}</td>
                        <td className="p-1.5 font-extrabold text-blue-950">{a.nopol}</td>
                        <td className="p-1.5">{a.jenisKendaraan}</td>
                        <td className="p-1.5">{a.tglKir}</td>
                        <td className="p-1.5 text-center">{badgeSisaHari(a.sisaKir)}</td>
                        <td className="p-1.5">{a.tglPajak}</td>
                        <td className="p-1.5 text-center">{badgeSisaHari(a.sisaPajak)}</td>
                        <td className="p-1.5">{a.tglStnk}</td>
                        <td className="p-1.5 text-center">{badgeSisaHari(a.sisaStnk)}</td>
                        <td className="p-1.5 text-slate-500">{a.keterangan}</td>
                        <td className="p-1.5 text-center space-x-1">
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* SUB-TAB 2: HISTORI PERAWATAN & SPAREPART */}
        {armSubTab === 'perawatan' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <div className="text-slate-500 font-semibold">
                  Total Biaya Perawatan ({armMntPeriode})
                </div>
                <div className="text-base font-black text-slate-900">
                  {fmtRp(armMntSummary.totalBiaya)}
                </div>
              </div>
              <div className="bg-blue-50/60 p-2.5 rounded-lg border border-blue-200">
                <div className="text-blue-700 font-semibold">Dari Kas Gudang</div>
                <div className="text-base font-black text-blue-950">
                  {fmtRp(armMntSummary.totalKasGudang)}
                </div>
              </div>
              <div className="bg-teal-50/60 p-2.5 rounded-lg border border-teal-200">
                <div className="text-teal-800 font-semibold">
                  Dari Kas Penampung / Accounting
                </div>
                <div className="text-base font-black text-teal-950">
                  {fmtRp(armMntSummary.totalKasPenampung)}
                </div>
              </div>
            </div>

            <form
              onSubmit={simpanPerawatan}
              className="bg-slate-50/70 rounded-lg border border-slate-200 p-3 grid grid-cols-2 md:grid-cols-4 gap-2.5 items-end text-[11px]"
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

            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                Riwayat Perawatan &amp; Sparepart — {armMntPeriode}
              </span>
              <input
                type="month"
                value={armMntPeriode}
                onChange={(e) => setArmMntPeriode(e.target.value)}
                className="px-2 py-1 border rounded text-xs font-bold"
              />
            </div>

            <div className="overflow-auto max-h-[55vh] border border-slate-200 rounded-lg">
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
                      <tr key={m.id} className="hover:bg-slate-50">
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
    </div>
  );
}