'use client';

import React, { Fragment, useCallback, useEffect, useMemo, useState } from 'react';

interface DistribusiTabProps {
  activeCabang: string;
  CabangSelectorCompact: React.ReactNode;
  fmtRp: (n: number) => string;
  parseNum: (val: unknown) => number;
  todayWibISO: () => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
  manifesRows: any[];
  loadManifes: () => void;
  setEditDistItem: (item: any | null) => void;
  setOpenModalAg: (open: boolean) => void;
  setLoscheckModalItems: (items: any[]) => void;
  setPendingDistPayload: (payload: any) => void;
  reloadTrigger?: number;
}

export default function DistribusiTab({
  activeCabang,
  CabangSelectorCompact,
  fmtRp,
  parseNum,
  todayWibISO,
  notify,
  manifesRows,
  loadManifes,
  setEditDistItem,
  setOpenModalAg,
  setLoscheckModalItems,
  setPendingDistPayload,
  reloadTrigger = 0,
}: DistribusiTabProps) {
  const [distData, setDistData] = useState<{ rows: any[]; suratList: any[]; sopirSummary: any[] }>({
    rows: [],
    suratList: [],
    sopirSummary: [],
  });
  const [loadingDist, setLoadingDist] = useState(false);
  const [openPasteDist, setOpenPasteDist] = useState(false);
  const [rawPasteDist, setRawPasteDist] = useState('');
  const [distOverrides, setDistOverrides] = useState<
    Record<
      number,
      {
        penerimaAktual?: string;
        leadTimeSheet?: string;
        tujuanNom?: string;
        bayar?: string;
        lainLain?: string;
        ketDist?: string;
      }
    >
  >({});
  const [distSopir, setDistSopir] = useState('');
  const [distKenek, setDistKenek] = useState('');
  const [distBbm, setDistBbm] = useState('0');
  const [distLb, setDistLb] = useState('0');
  const [filterTglSetoran, setFilterTglSetoran] = useState('ALL');
  const [filterSopirSetoran, setFilterSopirSetoran] = useState('ALL');
  const [searchDist, setSearchDist] = useState('');
  const [expandedSurat, setExpandedSurat] = useState<Record<string, boolean>>({});
  const [distSubTab, setDistSubTab] = useState<'setoran' | 'realisasi'>('setoran');

  // Filter & Paginasi Data Barang Terdistribusi
  const [distStartDate, setDistStartDate] = useState('');
  const [distEndDate, setDistEndDate] = useState('');
  const [distPage, setDistPage] = useState(1);
  const [distPageSize, setDistPageSize] = useState(50);
  const [distMeta, setDistMeta] = useState({
    summary: {
      totalResi: 0,
      totalColy: 0,
      totalKg: 0,
      totalM3: 0,
      totalFeeTerima: 0,
      totalTunai: 0,
      totalVa: 0,
      totalOmset: 0,
      tujuanLunas: 0,
      tujuanTagihan: 0,
      tujuanTransfer: 0,
    },
    pagination: {
      page: 1,
      pageSize: 50,
      totalRows: 0,
      totalPages: 1,
      hasActiveFilter: false,
    },
  });

  const loadDistribusi = useCallback(async () => {
    setLoadingDist(true);
    try {
      const params = new URLSearchParams({
        cabang: activeCabang,
        requireFilter: '1',
        page: String(distPage),
        pageSize: String(distPageSize),
      });
      if (distStartDate) params.set('startDate', distStartDate);
      if (distEndDate) params.set('endDate', distEndDate);
      if (searchDist?.trim()) params.set('q', searchDist.trim());

      const res = await fetch(`/api/distribusi?${params.toString()}`);
      const data = await res.json();
      if (data.ok) {
        setDistData({
          rows: data.rows || [],
          suratList: data.suratList || [],
          sopirSummary: data.sopirSummary || [],
        });
        if (data.summary || data.pagination) {
          setDistMeta((prev) => ({
            summary: data.summary || prev.summary,
            pagination: data.pagination || prev.pagination,
          }));
        }
      }
    } finally {
      setLoadingDist(false);
    }
  }, [activeCabang, distStartDate, distEndDate, searchDist, distPage, distPageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDistribusi();
    }, searchDist ? 300 : 0);
    return () => clearTimeout(timer);
  }, [loadDistribusi, reloadTrigger, searchDist]);

  useEffect(() => {
    loadManifes();
  }, [activeCabang, loadManifes]);

  const parsedDist = useMemo(() => {
    const existingDistResis = new Set(distData.rows.map((r) => String(r.resi || '').toUpperCase()));
    const manifesMap = new Map(
      manifesRows.map((m) => [String(m.resi || '').trim().toUpperCase(), m])
    );
    
    const seenInPaste = new Set<string>();
    const validMethods = ['LUNAS', 'TAGIHAN', 'TRANSFER'];

    return rawPasteDist
      .split(/\r?\n/)
      .map((l) => l.replace(/\r$/, ''))
      .filter((l) => l.trim().length > 0)
      .map((line, idx) => {
        const c = line.split('\t').map((x) => x.trim());
        const ov = distOverrides[idx] || {};

        const tanggal = c[0] || '';
        const resi = (c[1] || '').toUpperCase();
        const pengirim = (c[2] || '').toUpperCase();
        const penerima = (c[3] || '').toUpperCase();
        const tujuan = (c[4] || '').toUpperCase();
        const koli = c[5] || '0';
        const muat = c[6] || '';
        const tunai = c[7] || '0';
        const tujuanNom = ov.tujuanNom !== undefined ? ov.tujuanNom : c[8] || '0';
        const va = c[9] || '0';
        // Hapus fallback `|| penerima` agar wajib terisi di hasil paste
        const penerimaAktual = (
          ov.penerimaAktual !== undefined ? ov.penerimaAktual : c[10] || ''
        ).toUpperCase();
        const leadTimeSheet = (
          ov.leadTimeSheet !== undefined ? ov.leadTimeSheet : c[11] || ''
        ).trim();
        const area = (c[12] || tujuan).toUpperCase();
        // Hapus auto-fill 'LUNAS' agar kolom Bayar wajib diisi
        const bayar = (
          ov.bayar !== undefined ? ov.bayar : c[13] || ''
        ).toUpperCase();
        const lainLain = ov.lainLain !== undefined ? ov.lainLain : c[14] || '0';
        const ketDist = ov.ketDist !== undefined ? ov.ketDist : c[15] || '';

        const numTunai = parseNum(tunai);
        const numTujuan = parseNum(tujuanNom);
        const numVa = parseNum(va);

        const mInfo = manifesMap.get(resi.trim().toUpperCase());
        const tglMasuk = mInfo?.tglMasuk || '';

        const errors: string[] = [];
        if (!tanggal) errors.push('Tgl Kirim kosong');
        if (!resi) errors.push('No. Resi kosong');
        if (!tglMasuk) errors.push('LOSCHECK (Belum ada di Barang Terima)');

        // 1. Wajib ada nominal (Tunai / Tujuan / VA > 0)
        if (numTunai <= 0 && numTujuan <= 0 && numVa <= 0) {
          errors.push('Nominal (Tunai/Tujuan/VA) kosong/0');
        }

        // 2. Penerima Aktual wajib diisi
        if (!penerimaAktual || penerimaAktual === '-') {
          errors.push('Penerima Aktual kosong');
        }

        // 3. Lead Time wajib diisi (boleh 0, tapi tidak boleh kosong/bukan angka)
        if (
          leadTimeSheet === '' ||
          leadTimeSheet === '-' ||
          isNaN(Number(leadTimeSheet)) ||
          Number(leadTimeSheet) < 0
        ) {
          errors.push('Lead Time kosong/tidak valid');
        }

        // 4. Metode Bayar HANYA wajib jika Tujuan (COD) > 0
        if (numTujuan > 0 && !validMethods.includes(bayar)) {
          errors.push(`Bayar "${bayar || 'KOSONG'}" harus LUNAS/TAGIHAN/TRANSFER`);
        }

        if (resi) {
          if (existingDistResis.has(resi)) errors.push('Resi sudah terdistribusi');
          else if (seenInPaste.has(resi)) errors.push('Dobel di Paste');
          seenInPaste.add(resi);
        }

        return {
          rowNum: idx + 1,
          tanggal,
          tglMasuk,
          leadTimeSheet,
          resi,
          pengirim,
          penerima,
          tujuan,
          koli,
          muat,
          tunai,
          tujuanNom,
          va,
          penerimaAktual,
          area,
          bayar,
          lainLain,
          ketDist,
          isValid: errors.length === 0,
          errorMsg: errors.join(', '),
        };
      });
  }, [rawPasteDist, distData.rows, manifesRows, distOverrides, parseNum]);

  const distErrorCount = useMemo(
    () => parsedDist.filter((x) => !x.isValid).length,
    [parsedDist]
  );
  const canSaveDist = parsedDist.length > 0 && distErrorCount === 0;
  const loscheckOnlyRows = useMemo(
    () => parsedDist.filter((x) => !x.tglMasuk && x.resi),
    [parsedDist]
  );
  const nonLoscheckErrors = useMemo(
    () => parsedDist.filter((x) => !x.isValid && !x.errorMsg.includes('LOSCHECK')),
    [parsedDist]
  );

  async function simpanDistribusi() {
    if (!distSopir.trim()) return notify('Nama Sopir wajib diisi.', 'err');
    if (parsedDist.length === 0) {
      return notify('Tempel baris resi distribusi terlebih dahulu.', 'err');
    }
    if (nonLoscheckErrors.length > 0) {
      return notify(
        `Masih ada ${nonLoscheckErrors.length} baris belum lengkap/valid. Cek kolom Nominal, Penerima Aktual, Lead Time, dan Metode Bayar.`,
        'err'
      );
    }

    const payload = {
      cabang: activeCabang,
      sopir: distSopir,
      kenek: distKenek,
      bbm: distBbm,
      lb: distLb,
      items: parsedDist,
    };

    const res = await fetch('/api/distribusi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (data.needLoscheck && Array.isArray(data.missingResis)) {
      setPendingDistPayload(payload);
      setLoscheckModalItems(data.missingResis);
      notify(data.message, 'err');
      return;
    }

    if (data.ok) {
      notify(data.message);
      setRawPasteDist('');
      setOpenPasteDist(false);
      loadDistribusi();
      loadManifes();
    } else {
      notify(data.error || 'Gagal menyimpan distribusi', 'err');
    }
  }

  useEffect(() => {
    if (reloadTrigger && reloadTrigger > 0) {
      setRawPasteDist('');
      setOpenPasteDist(false);
      setDistSopir('');
      setDistKenek('');
      setDistBbm('0');
      setDistLb('0');
    }
  }, [reloadTrigger]);

  const uniqueTglSetoran = useMemo(
    () => Array.from(new Set(distData.sopirSummary.map((s) => s.tanggal))),
    [distData.sopirSummary]
  );
  const uniqueSopirSetoran = useMemo(
    () => Array.from(new Set(distData.sopirSummary.map((s) => s.sopir))),
    [distData.sopirSummary]
  );
  const filteredSopirSummary = useMemo(
    () =>
      distData.sopirSummary.filter(
        (s) =>
          (filterTglSetoran === 'ALL' || s.tanggal === filterTglSetoran) &&
          (filterSopirSetoran === 'ALL' || s.sopir === filterSopirSetoran)
      ),
    [distData.sopirSummary, filterTglSetoran, filterSopirSetoran]
  );
  const filteredSuratList = useMemo(
    () =>
      distData.suratList.filter(
        (s) =>
          (filterTglSetoran === 'ALL' || s.tanggal === filterTglSetoran) &&
          (filterSopirSetoran === 'ALL' || s.sopir === filterSopirSetoran)
      ),
    [distData.suratList, filterTglSetoran, filterSopirSetoran]
  );

  const { summary: dSum, pagination: dPag } = distMeta;
  const showTableRows = dPag.hasActiveFilter;

  const totalOmsetDist =
    dSum.totalOmset ||
    Number(dSum.totalTunai || 0) +
      Number(dSum.tujuanLunas || 0) +
      Number(dSum.tujuanTagihan || 0) +
      Number(dSum.tujuanTransfer || 0) +
      Number(dSum.totalVa || 0);

  return (
    <div className="bg-sky-100 h-full w-full flex flex-col overflow-hidden">
      {/* HEADER SUB-MENU DISTRIBUSI (TERKUNCI DIAM DI ATAS) */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setDistSubTab('setoran')}
            className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition cursor-pointer ${
              distSubTab === 'setoran'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'bg-white/10 text-sky-100 hover:bg-white/20'
            }`}
          >
            💵 Rekap Setoran &amp; Surat Jalan ({filteredSuratList.length})
          </button>
          <button
            onClick={() => setDistSubTab('realisasi')}
            className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition cursor-pointer ${
              distSubTab === 'realisasi'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'bg-white/10 text-sky-100 hover:bg-white/20'
            }`}
          >
            ✅ Data Barang Terdistribusi ({dSum.totalResi} Resi)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="bg-white/95 text-slate-900 rounded-lg px-0.5 py-0.5 shadow-xs">
            {CabangSelectorCompact}
          </div>
          <button
            onClick={() => setOpenPasteDist((v) => !v)}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
          >
            {openPasteDist ? '✕ Tutup Form Paste' : '🚚 + Input / Paste Distribusi'}
          </button>
          <button
            onClick={() => setOpenModalAg(true)}
            className="bg-rose-600 hover:bg-rose-500 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
          >
            🏢 + Ambil Gudang (AG)
          </button>
          <button
            onClick={loadDistribusi}
            className="bg-sky-600 hover:bg-sky-500 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
          >
            🔄 Muat Ulang
          </button>
        </div>
      </div>

      {/* FORM SMART PASTE SURAT JALAN DISTRIBUSI */}
      {openPasteDist && (
        <div className="bg-white border-b border-sky-200 p-3 space-y-2.5 shrink-0 max-h-[55vh] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-xs text-sky-950">
              🚚 Input / Paste Surat Jalan Distribusi — {activeCabang}
            </h2>
            <button
              onClick={() => setOpenPasteDist(false)}
              className="text-rose-600 font-bold hover:underline cursor-pointer"
            >
              ✕ Tutup Form Paste
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <div>
              <label className="block font-bold mb-1">Nama Sopir *</label>
              <input
                type="text"
                value={distSopir}
                onChange={(e) => setDistSopir(e.target.value)}
                placeholder="Wajib diisi (Contoh: MAUD)"
                className="w-full px-2.5 py-1 border border-slate-300 rounded-lg uppercase"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Kenek</label>
              <input
                type="text"
                value={distKenek}
                onChange={(e) => setDistKenek(e.target.value)}
                placeholder="-"
                className="w-full px-2.5 py-1 border border-slate-300 rounded-lg uppercase"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">(-) Potongan BBM Trip</label>
              <input
                type="number"
                value={distBbm}
                onChange={(e) => setDistBbm(e.target.value)}
                className="w-full px-2.5 py-1 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">(+) Tambahan LB Trip</label>
              <input
                type="number"
                value={distLb}
                onChange={(e) => setDistLb(e.target.value)}
                className="w-full px-2.5 py-1 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Urutan 16 kolom Excel:{' '}
            <code>
              TANGGAL | RESI | PENGIRIM | PENERIMA | TUJUAN | KOLI | MUAT | TUNAI | TUJUAN (COD) | VA | PENERIMA AKTUAL | LEAD TIME | AREA | BAYAR | LAIN-LAIN | KETERANGAN
            </code>
          </p>
          <textarea
            rows={4}
            value={rawPasteDist}
            onChange={(e) => {
              setRawPasteDist(e.target.value);
              setDistOverrides({});
            }}
            placeholder="Tempel (Ctrl+V) baris distribusi dari Excel (14–16 kolom sampai BAYAR / LAIN-LAIN / KETERANGAN)..."
            className="w-full p-2 border border-slate-300 rounded-lg font-mono text-[11px]"
          />

          {/* PRATINJAU VALIDASI DISTRIBUSI */}
          {parsedDist.length > 0 && (
            <div className="overflow-auto max-h-56 border border-slate-200 rounded-lg">
              <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                <thead className="bg-slate-800 text-white sticky top-0 z-10">
                  <tr>
                    <th className="p-1.5 text-center">Brs</th>
                    <th className="p-1.5 text-left">Status Validasi</th>
                    <th className="p-1.5 text-left">Tgl Masuk</th>
                    <th className="p-1.5 text-left">Tgl Kirim</th>
                    <th className="p-1.5 text-left">No. Resi</th>
                    <th className="p-1.5 text-left">Penerima Resi</th>
                    <th className="p-1.5 text-center">Koli</th>
                    <th className="p-1.5 text-left">Penerima Aktual *</th>
                    <th className="p-1.5 text-center">LT (Hr) *</th>
                    <th className="p-1.5 text-right">Tujuan COD</th>
                    <th className="p-1.5 text-center">Metode Bayar</th>
                    <th className="p-1.5 text-right">Lain2</th>
                    <th className="p-1.5 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {parsedDist.map((p) => {
                    const updateRow = (patch: Partial<(typeof distOverrides)[number]>) =>
                      setDistOverrides((prev) => ({
                        ...prev,
                        [p.rowNum - 1]: { ...prev[p.rowNum - 1], ...patch },
                      }));

                    const codVal = parseNum(p.tujuanNom);
                    const bayarInvalid =
                      codVal > 0 && !['LUNAS', 'TAGIHAN', 'TRANSFER'].includes(p.bayar);

                    return (
                      <tr
                        key={p.rowNum}
                        className={p.isValid ? 'bg-white' : 'bg-rose-50 text-rose-900'}
                      >
                        <td className="p-1 text-center font-bold">{p.rowNum}</td>
                        <td className="p-1 font-bold">
                          {p.isValid ? (
                            <span className="text-emerald-700">✅ SIAP</span>
                          ) : (
                            <span className="text-rose-700">❌ {p.errorMsg}</span>
                          )}
                        </td>
                        <td className="p-1">{p.tglMasuk || '(Manual)'}</td>
                        <td className="p-1">{p.tanggal || '-'}</td>
                        <td className="p-1 font-bold">{p.resi || '-'}</td>
                        <td className="p-1 max-w-[140px] truncate" title={p.penerima || '-'}>
                          {p.penerima || '-'}
                        </td>
                        <td className="p-1 text-center font-bold">{p.koli || '0'}</td>

                        {/* Penerima Aktual (Editable) */}
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.penerimaAktual}
                            onChange={(e) => updateRow({ penerimaAktual: e.target.value })}
                            placeholder="Wajib diisi"
                            className={`w-32 px-1.5 py-0.5 border rounded uppercase text-[11px] focus:outline-none focus:border-sky-600 ${
                              !p.penerimaAktual || p.penerimaAktual === '-'
                                ? 'border-rose-400 bg-rose-50'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </td>

                        {/* Lead Time (Editable) */}
                        <td className="p-1 text-center">
                          <input
                            type="number"
                            min={0}
                            value={p.leadTimeSheet}
                            onChange={(e) => updateRow({ leadTimeSheet: e.target.value })}
                            placeholder="0"
                            className={`w-14 px-1 py-0.5 text-center border rounded text-[11px] focus:outline-none focus:border-sky-600 ${
                              p.leadTimeSheet === '' || isNaN(Number(p.leadTimeSheet))
                                ? 'border-rose-400 bg-rose-50'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </td>

                        {/* Tujuan COD (Editable) */}
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.tujuanNom}
                            onChange={(e) => updateRow({ tujuanNom: e.target.value })}
                            className="w-24 px-1.5 py-0.5 text-right border border-slate-300 rounded bg-white font-semibold focus:outline-none focus:border-sky-600"
                          />
                        </td>

                        {/* Metode Bayar (Dropdown) */}
                        <td className="p-1 text-center">
                          <select
                            value={
                              ['LUNAS', 'TAGIHAN', 'TRANSFER'].includes(p.bayar)
                                ? p.bayar
                                : ''
                            }
                            onChange={(e) => updateRow({ bayar: e.target.value })}
                            className={`px-1.5 py-0.5 border rounded font-bold text-[11px] focus:outline-none focus:border-sky-600 ${
                              bayarInvalid
                                ? 'border-rose-500 bg-rose-100 text-rose-800'
                                : 'border-slate-300 bg-white text-slate-800'
                            }`}
                          >
                            <option value="">{codVal > 0 ? 'Pilih...' : '-'}</option>
                            <option value="LUNAS">LUNAS</option>
                            <option value="TAGIHAN">TAGIHAN</option>
                            <option value="TRANSFER">TRANSFER</option>
                          </select>
                        </td>

                        {/* Lain2 (Editable) */}
                        <td className="p-1 text-right">
                          <input
                            type="text"
                            value={p.lainLain}
                            onChange={(e) => updateRow({ lainLain: e.target.value })}
                            placeholder="0"
                            className={`w-20 px-1.5 py-0.5 text-right border border-slate-300 rounded font-semibold focus:outline-none focus:border-sky-600 ${
                              parseNum(p.lainLain) < 0
                                ? 'text-rose-600 bg-rose-50/60'
                                : parseNum(p.lainLain) > 0
                                ? 'text-emerald-700 bg-emerald-50/60'
                                : 'bg-white'
                            }`}
                          />
                        </td>

                        {/* Keterangan (Editable) */}
                        <td className="p-1">
                          <input
                            type="text"
                            value={p.ketDist}
                            onChange={(e) => updateRow({ ketDist: e.target.value })}
                            placeholder="Ket / parkir / tip..."
                            className="w-36 px-1.5 py-0.5 border border-slate-300 rounded bg-white text-slate-800 focus:outline-none focus:border-sky-600"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold">
              {!distSopir.trim() ? (
                <span className="text-rose-600">
                  🔒 Isi Nama Sopir terlebih dahulu untuk membuka tombol simpan
                </span>
              ) : parsedDist.length === 0 ? (
                <span className="text-slate-500">Tempel baris resi distribusi di atas</span>
              ) : nonLoscheckErrors.length > 0 ? (
                <span className="text-rose-600">
                  🔒 Terkunci: Ada {nonLoscheckErrors.length} baris bermasalah / metode bayar kosong!
                </span>
              ) : loscheckOnlyRows.length > 0 ? (
                <span className="text-amber-700">
                  ⚠️ Ditemukan {loscheckOnlyRows.length} resi LOSCHECK (belum ada di Barang Terima). Lengkapi dulu sebelum simpan.
                </span>
              ) : (
                <span className="text-emerald-700">
                  ✅ Siap simpan {parsedDist.length} resi (1 Surat Jalan)
                </span>
              )}
            </div>

            {loscheckOnlyRows.length > 0 && nonLoscheckErrors.length === 0 && distSopir.trim() ? (
              <button
                type="button"
                onClick={simpanDistribusi}
                className="font-bold px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer transition"
              >
                ⚠️ Lengkapi Loscheck ({loscheckOnlyRows.length} Resi)
              </button>
            ) : (
              <button
                onClick={simpanDistribusi}
                disabled={!canSaveDist}
                className={`font-bold px-4 py-1.5 rounded-lg transition ${
                  canSaveDist
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                    : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                }`}
              >
                {canSaveDist
                  ? `💾 Simpan Surat Jalan (${parsedDist.length} Resi)`
                  : '🔒 Simpan Terkunci'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* SUB-MENU 1: REKAP SETORAN & SURAT JALAN */}
      {distSubTab === 'setoran' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
          {/* Strip Filter Biru Muda */}
          <div className="px-4 py-1.5 bg-sky-100 border-b border-sky-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <h2 className="font-extrabold text-xs text-sky-950">
              💵 Rekap Setoran Harian (Per Tanggal &amp; Sopir / AG) — {activeCabang}
            </h2>
            <div className="flex items-center gap-1.5">
              <select
                value={filterTglSetoran}
                onChange={(e) => setFilterTglSetoran(e.target.value)}
                className="px-2 py-1 border border-sky-300 bg-white rounded-lg font-semibold text-[11px]"
              >
                <option value="ALL">Semua Tanggal</option>
                {uniqueTglSetoran.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={filterSopirSetoran}
                onChange={(e) => setFilterSopirSetoran(e.target.value)}
                className="px-2 py-1 border border-sky-300 bg-white rounded-lg font-semibold text-[11px]"
              >
                <option value="ALL">Semua Sopir &amp; AG</option>
                {uniqueSopirSetoran.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full border-collapse whitespace-nowrap text-[11px]">
              <thead className="bg-sky-800 text-white sticky top-0 z-10">
                <tr>
                  <th className="py-1.5 px-2 text-left">Tanggal</th>
                  <th className="py-1.5 px-2 text-left">Sopir / AG</th>
                  <th className="py-1.5 px-2 text-center">Jml Surat</th>
                  <th className="py-1.5 px-2 text-center">Jml Resi</th>
                  <th className="py-1.5 px-2 text-right">Tujuan Lunas (Cash)</th>
                  <th className="py-1.5 px-2 text-right">Tagihan</th>
                  <th className="py-1.5 px-2 text-right">Transfer</th>
                  <th className="py-1.5 px-2 text-right">(-) BBM</th>
                  <th className="py-1.5 px-2 text-right">(+) LB</th>
                  <th className="py-1.5 px-2 text-right">(+/-) Lain2</th>
                  <th className="py-1.5 px-2 text-right">Total Setoran Masuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSopirSummary.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-3 text-center text-slate-500">
                      Belum ada data setoran distribusi.
                    </td>
                  </tr>
                ) : (
                  filteredSopirSummary.map((sp, i) => (
                    <tr key={i} className="hover:bg-sky-50/70">
                      <td className="py-1 px-2">{sp.tanggal}</td>
                      <td className="py-1 px-2 font-bold">{sp.sopir}</td>
                      <td className="py-1 px-2 text-center">{sp.totalSurat}</td>
                      <td className="py-1 px-2 text-center">{sp.totalResi}</td>
                      <td className="py-1 px-2 text-right text-emerald-700 font-bold tabular-nums">
                        {fmtRp(sp.tujuanLunas)}
                      </td>
                      <td className="py-1 px-2 text-right text-amber-600 tabular-nums">
                        {fmtRp(sp.tujuanTagihan)}
                      </td>
                      <td className="py-1 px-2 text-right text-sky-700 tabular-nums">
                        {fmtRp(sp.tujuanTransfer)}
                      </td>
                      <td className="py-1 px-2 text-right text-rose-600 tabular-nums">
                        {fmtRp(sp.bbm)}
                      </td>
                      <td className="py-1 px-2 text-right text-emerald-600 tabular-nums">
                        {fmtRp(sp.lb)}
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">{fmtRp(sp.lainLain)}</td>
                      <td className="py-1 px-2 text-right font-extrabold text-sky-950 bg-sky-50 tabular-nums">
                        {fmtRp(sp.netSetoran)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="px-4 py-1.5 bg-sky-100 border-y border-sky-200 font-bold text-sky-950 text-[11px]">
              📄 Rincian Per Surat Distribusi (Klik &quot;Lihat Resi&quot; untuk koreksi/edit resi di dalam surat jalan):
            </div>

            <table className="w-full border-collapse whitespace-nowrap text-[11px]">
              <thead className="bg-sky-800 text-white sticky top-0 z-10">
                <tr>
                  <th className="py-1.5 px-2 text-left">No. Surat</th>
                  <th className="py-1.5 px-2 text-left">Tanggal</th>
                  <th className="py-1.5 px-2 text-left">Sopir / AG</th>
                  <th className="py-1.5 px-2 text-center">Jml Resi</th>
                  <th className="py-1.5 px-2 text-right">Bruto Tujuan</th>
                  <th className="py-1.5 px-2 text-right">(-) Tagihan</th>
                  <th className="py-1.5 px-2 text-right">(-) Transfer</th>
                  <th className="py-1.5 px-2 text-right">(-) BBM</th>
                  <th className="py-1.5 px-2 text-right">(+) LB</th>
                  <th className="py-1.5 px-2 text-right">(+/-) Lain2</th>
                  <th className="py-1.5 px-2 text-right">Total Setoran Masuk</th>
                  <th className="py-1.5 px-2 text-center">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSuratList.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="p-3 text-center text-slate-500">
                      Belum ada surat distribusi.
                    </td>
                  </tr>
                ) : (
                  filteredSuratList.map((s) => (
                    <Fragment key={s.noSurat}>
                      <tr className="hover:bg-sky-50/70">
                        <td className="py-1 px-2 font-bold text-sky-900">{s.noSurat}</td>
                        <td className="py-1 px-2">{s.tanggal}</td>
                        <td className="py-1 px-2 font-bold">{s.sopir}</td>
                        <td className="py-1 px-2 text-center">{s.resiList.length}</td>
                        <td className="py-1 px-2 text-right tabular-nums">
                          {fmtRp(s.totalTujuanBruto)}
                        </td>
                        <td className="py-1 px-2 text-right text-amber-600 tabular-nums">
                          {fmtRp(s.tujuanTagihan)}
                        </td>
                        <td className="py-1 px-2 text-right text-sky-700 tabular-nums">
                          {fmtRp(s.tujuanTransfer)}
                        </td>
                        <td className="py-1 px-2 text-right text-rose-600 tabular-nums">
                          {fmtRp(s.bbm)}
                        </td>
                        <td className="py-1 px-2 text-right text-emerald-600 tabular-nums">
                          {fmtRp(s.lb)}
                        </td>
                        <td className="py-1 px-2 text-right tabular-nums">{fmtRp(s.lainLain)}</td>
                        <td className="py-1 px-2 text-right font-extrabold text-sky-950 bg-sky-50 tabular-nums">
                          {fmtRp(s.netSetoran)}
                        </td>
                        <td className="py-1 px-2 text-center">
                          <button
                            onClick={() =>
                              setExpandedSurat((prev) => ({
                                ...prev,
                                [s.noSurat]: !prev[s.noSurat],
                              }))
                            }
                            className="px-2 py-0.5 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 rounded font-bold text-[10px] cursor-pointer"
                          >
                            📋 Lihat &amp; Edit Resi
                          </button>
                        </td>
                      </tr>
                      {expandedSurat[s.noSurat] && (
                        <tr className="bg-slate-50">
                          <td colSpan={12} className="p-2 whitespace-normal">
                            <div className="flex flex-wrap gap-1.5">
                              {s.resiList.map((r: any) => (
                                <div
                                  key={r.resi}
                                  className="flex items-center gap-1.5 px-2 py-1 bg-white border border-sky-200 rounded-lg text-[11px]"
                                >
                                  <span className="font-bold text-sky-900">{r.resi}</span>
                                  <span>
                                    ({r.penerimaAktual} | {fmtRp(r.tujuanNominal)} -{' '}
                                    <strong>{r.bayar}</strong>)
                                  </span>
                                  <button
                                    onClick={() =>
                                      setEditDistItem({
                                        ...r,
                                        sopir: r.sopir || s.sopir || '',
                                        tanggalISO: r.tanggalISO || s.tanggalISO || '',
                                        bayar: ['LUNAS', 'TAGIHAN', 'TRANSFER'].includes(
                                          (r.bayar || '').toUpperCase()
                                        )
                                          ? r.bayar.toUpperCase()
                                          : 'LUNAS',
                                      })
                                    }
                                    className="px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-bold text-[10px] cursor-pointer"
                                  >
                                    ✏️ Edit
                                  </button>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-MENU 2: DATA BARANG SUDAH TERDISTRIBUSI */}
      {distSubTab === 'realisasi' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
          {/* Strip Filter & Ringkasan Biru Muda */}
          <div className="bg-sky-100 border-b border-sky-200 shrink-0">
            <div className="px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                <div>
                  <span className="text-slate-600 font-semibold">Total:</span>{' '}
                  <strong className="text-blue-950 font-black">
                    {dSum.totalResi.toLocaleString('id-ID')} Resi /{' '}
                    {dSum.totalColy.toLocaleString('id-ID')} Coly
                  </strong>
                  <span className="text-slate-500 ml-1">
                    ({Number(dSum.totalKg || 0).toLocaleString('id-ID')} Kg •{' '}
                    {Number(dSum.totalM3 || 0).toLocaleString('id-ID')} M3)
                  </span>
                </div>
                <div>
                  <span className="text-teal-800 font-semibold">Omset:</span>{' '}
                  <strong className="text-teal-800 font-black">{fmtRp(totalOmsetDist)}</strong>
                </div>
                <div>
                  <span className="text-emerald-800 font-semibold">Lunas:</span>{' '}
                  <strong className="text-emerald-700 font-black">
                    {fmtRp(dSum.tujuanLunas)}
                  </strong>
                </div>
                <div>
                  <span className="text-amber-800 font-semibold">Tagihan:</span>{' '}
                  <strong className="text-amber-700 font-black">
                    {fmtRp(dSum.tujuanTagihan)}
                  </strong>
                </div>
                <div>
                  <span className="text-sky-800 font-semibold">TF:</span>{' '}
                  <strong className="text-sky-700 font-black">
                    {fmtRp(dSum.tujuanTransfer || 0)}
                  </strong>
                </div>
                <div>
                  <span className="text-indigo-800 font-semibold">VA:</span>{' '}
                  <strong className="text-indigo-700 font-black">
                    {fmtRp(dSum.totalVa || 0)}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <div className="flex items-center gap-1 bg-white border border-sky-300 rounded-lg px-2 py-0.5">
                  <span className="text-slate-500 font-semibold">Dari:</span>
                  <input
                    type="date"
                    value={distStartDate}
                    onChange={(e) => {
                      setDistStartDate(e.target.value);
                      setDistPage(1);
                    }}
                    className="bg-transparent font-bold text-slate-800 focus:outline-none"
                  />
                  <span className="text-slate-400">s/d</span>
                  <input
                    type="date"
                    value={distEndDate}
                    onChange={(e) => {
                      setDistEndDate(e.target.value);
                      setDistPage(1);
                    }}
                    className="bg-transparent font-bold text-slate-800 focus:outline-none"
                  />
                </div>

                <input
                  type="text"
                  value={searchDist}
                  onChange={(e) => {
                    setSearchDist(e.target.value);
                    setDistPage(1);
                  }}
                  placeholder="Cari resi / sopir / penerima aktual..."
                  className="px-2.5 py-1 text-[11px] bg-white border border-sky-300 rounded-lg w-52 focus:outline-none focus:border-sky-600"
                />

                {(distStartDate || distEndDate || searchDist) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDistStartDate('');
                      setDistEndDate('');
                      setSearchDist('');
                      setDistPage(1);
                    }}
                    className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[10px] cursor-pointer"
                  >
                    ✕ Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {!showTableRows ? (
            <div className="flex-1 flex flex-col items-center justify-center bg-sky-50/40 p-6 text-center">
              <div className="text-sm font-extrabold text-sky-950">
                📅 Pilih Rentang Tanggal atau Ketik Kolom Pencarian untuk Menampilkan Data
              </div>
              <p className="text-[11px] text-slate-600 max-w-md mt-1">
                Untuk menjaga performa tetap ringan saat data mencapai ribuan baris, tabel detail hanya dimuat
                setelah Anda memilih tanggal <b>Dari – s/d</b> atau mengisi kotak pencarian resi/sopir/penerima.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const today = todayWibISO();
                    setDistStartDate(today);
                    setDistEndDate(today);
                    setDistPage(1);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-800 hover:bg-sky-900 text-white font-bold text-[11px] cursor-pointer"
                >
                  📆 Tampilkan Distribusi Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const today = todayWibISO();
                    setDistStartDate(`${today.slice(0, 7)}-01`);
                    setDistEndDate(today);
                    setDistPage(1);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-sky-900 border border-sky-300 font-bold text-[11px] cursor-pointer"
                >
                  🗓️ Tampilkan Bulan Ini
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="overflow-auto flex-1 min-h-0">
                <table className="w-full border-collapse text-[11px] leading-tight">
                  <thead className="bg-sky-800 text-white sticky top-0 z-10">
                    <tr>
                      <th className="py-1.5 px-1.5 text-left w-20">Tgl Masuk</th>
                      <th className="py-1.5 px-1.5 text-left w-20">Tgl Kirim</th>
                      <th className="py-1.5 px-1.5 text-left w-36">No. Resi</th>
                      <th className="py-1.5 px-1.5 text-left w-52 max-w-[210px] whitespace-nowrap">
                        Penerima Resi (Aktual)
                      </th>
                      <th className="py-1.5 px-1.5 text-right w-14">Koli</th>
                      <th className="py-1.5 px-1.5 text-right w-14">KG</th>
                      <th className="py-1.5 px-1.5 text-right w-14">M3</th>
                      <th className="py-1.5 px-1.5 text-center w-16">Lead Time</th>
                      <th className="py-1.5 px-1.5 text-right w-14">% Fee</th>
                      <th className="py-1.5 px-1.5 text-right w-24">Fee Terima</th>
                      <th className="py-1.5 px-1.5 text-right w-24">Tujuan (COD)</th>
                      <th className="py-1.5 px-1.5 text-center w-20">Bayar</th>
                      <th className="py-1.5 px-1.5 text-left w-28">Sopir / AG</th>
                      <th className="py-1.5 px-1.5 text-left w-28">Keterangan</th>
                      <th className="py-1.5 px-1.5 text-center w-14">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {loadingDist ? (
                      <tr>
                        <td colSpan={15} className="p-4 text-center text-slate-500">
                          Memuat realisasi distribusi...
                        </td>
                      </tr>
                    ) : distData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="p-4 text-center text-slate-500">
                          Tidak ada data distribusi pada rentang tanggal / pencarian tersebut.
                        </td>
                      </tr>
                    ) : (
                      distData.rows.map((r) => (
                        <tr key={r.id} className="hover:bg-sky-50/70">
                          <td className="py-1 px-1.5 whitespace-nowrap">{r.tglMasuk}</td>
                          <td className="py-1 px-1.5 whitespace-nowrap">{r.tanggal}</td>
                          <td className="py-1 px-1.5 whitespace-nowrap font-bold text-sky-900">
                            {r.resi}
                          </td>
                          <td
                            title={(() => {
                              const pResi = String(r.penerima || '').trim();
                              const pAktual = String(r.penerimaAktual || '').trim();
                              return pResi && pAktual && pResi.toUpperCase() !== pAktual.toUpperCase()
                                ? `${pResi} (${pAktual})`
                                : pResi || pAktual || '-';
                            })()}
                            className="py-1 px-1.5 font-semibold text-slate-900 whitespace-nowrap max-w-[210px] truncate"
                          >
                            {(() => {
                              const pResi = String(r.penerima || '').trim();
                              const pAktual = String(r.penerimaAktual || '').trim();
                              if (pResi && pAktual && pResi.toUpperCase() !== pAktual.toUpperCase()) {
                                return (
                                  <span>
                                    {pResi}{' '}
                                    <span className="font-normal text-slate-500">({pAktual})</span>
                                  </span>
                                );
                              }
                              return pResi || pAktual || '-';
                            })()}
                          </td>
                          <td className="py-1 px-1.5 text-right whitespace-nowrap font-semibold text-slate-700">
                            {Number(r.koli || 0) > 0 ? Number(r.koli).toLocaleString('id-ID') : '-'}
                          </td>
                          <td className="py-1 px-1.5 text-right whitespace-nowrap font-semibold text-slate-700">
                            {Number(r.kg || 0) > 0 ? Number(r.kg).toLocaleString('id-ID') : '-'}
                          </td>
                          <td className="py-1 px-1.5 text-right whitespace-nowrap font-semibold text-slate-700">
                            {Number(r.m3 || 0) > 0 ? Number(r.m3).toLocaleString('id-ID') : '-'}
                          </td>
                          <td className="py-1 px-1.5 text-center whitespace-nowrap font-bold">
                            {r.ltHitung} Hr
                          </td>
                          <td
                            className={`py-1 px-1.5 text-right whitespace-nowrap font-bold tabular-nums ${
                              r.persenFee < 0 ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {r.persenFee}%
                          </td>
                          <td
                            className={`py-1 px-1.5 text-right whitespace-nowrap font-bold tabular-nums ${
                              r.feeTerima < 0 ? 'text-rose-600' : 'text-sky-950'
                            }`}
                          >
                            {fmtRp(r.feeTerima)}
                          </td>
                          <td className="py-1 px-1.5 text-right whitespace-nowrap tabular-nums">
                            {fmtRp(r.tujuanNominal)}
                          </td>
                          <td className="py-1 px-1.5 text-center whitespace-nowrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                r.bayar === 'LUNAS'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.bayar === 'TAGIHAN'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {r.bayar}
                            </span>
                          </td>
                          <td className="py-1 px-1.5 whitespace-nowrap">{r.sopir}</td>
                          <td
                            title={r.ketDist}
                            className="py-1 px-1.5 max-w-[130px] truncate text-slate-600"
                          >
                            {r.ketDist || '-'}
                          </td>
                          <td className="py-1 px-1.5 text-center whitespace-nowrap">
                            <button
                              onClick={() =>
                                setEditDistItem({
                                  ...r,
                                  bayar: ['LUNAS', 'TAGIHAN', 'TRANSFER'].includes(
                                    (r.bayar || '').toUpperCase()
                                  )
                                    ? r.bayar.toUpperCase()
                                    : 'LUNAS',
                                })
                              }
                              className="px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded text-[10px] font-bold cursor-pointer"
                            >
                              ✏️ Edit
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-1.5 bg-sky-100 border-t border-sky-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                <div className="text-slate-700">
                  Menampilkan{' '}
                  <b>
                    {dPag.totalRows === 0 ? 0 : (dPag.page - 1) * dPag.pageSize + 1}–
                    {Math.min(dPag.page * dPag.pageSize, dPag.totalRows)}
                  </b>{' '}
                  dari <b>{dPag.totalRows.toLocaleString('id-ID')}</b> resi
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={distPageSize}
                    onChange={(e) => {
                      setDistPageSize(Number(e.target.value));
                      setDistPage(1);
                    }}
                    className="px-2 py-1 border border-sky-300 rounded bg-white font-bold text-slate-700"
                  >
                    <option value={50}>50 / hal</option>
                    <option value={100}>100 / hal</option>
                    <option value={200}>200 / hal</option>
                  </select>

                  <button
                    type="button"
                    disabled={dPag.page <= 1}
                    onClick={() => setDistPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 border border-sky-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
                  >
                    ‹ Sebelumnya
                  </button>
                  <span className="font-bold text-slate-800">
                    Hal {dPag.page} / {dPag.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={dPag.page >= dPag.totalPages}
                    onClick={() => setDistPage((p) => Math.min(dPag.totalPages, p + 1))}
                    className="px-2.5 py-1 border border-sky-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
                  >
                    Berikutnya ›
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}