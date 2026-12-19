'use client';

import React, { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CABANG_LIST } from '@/lib/db';
import { UserSession } from '@/lib/auth';
import { parseNum } from '@/lib/business-rules';
import KasPenampungTab from './tabs/KasPenampungTab';

type MenuKey =
  | 'dashboard'
  | 'terima'
  | 'distribusi'
  | 'kirim'
  | 'tagihan'
  | 'kas'  
  | 'hr'
  | 'armada'
  | 'laporan'
  | 'penampung'
  | 'pengaturan';

const fmtRp = (n: number) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
const todayWibISO = () =>
  new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

export default function OpsDashboard({ user }: { user: UserSession }) {
  const router = useRouter();
  const [activeMenu, setActiveMenu] = useState<MenuKey>('dashboard');
  const [sidebarPinned, setSidebarPinned] = useState(false); // Default auto-collapse agar area kerja luas
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const sidebarOpen = sidebarPinned || sidebarHovered;

  const [activeCabang, setActiveCabang] = useState<string>(
    user.role === 'PUSAT' ? 'PURWOKERTO' : user.cabang
  );
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);

  const notify = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  // ================= 0. DASHBOARD UTAMA =================
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [dashKpi, setDashKpi] = useState<any>({});
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashLtMode, setDashLtMode] = useState<'TODAY' | 'MONTH' | 'RANGE'>('MONTH');
  const [dashLtStart, setDashLtStart] = useState(() => todayWibISO());
  const [dashLtEnd, setDashLtEnd] = useState(() => todayWibISO());

  // ================= 1. BARANG TERIMA =================
  const [manifesRows, setManifesRows] = useState<any[]>([]);
  const [existingResis, setExistingResis] = useState<string[]>([]);
  const [loadingManifes, setLoadingManifes] = useState(false);
  const [openPasteManifes, setOpenPasteManifes] = useState(false);
  const [rawPasteManifes, setRawPasteManifes] = useState('');
  const [searchManifes, setSearchManifes] = useState('');
  const [editManifesItem, setEditManifesItem] = useState<any | null>(null);

  // ================= 2. DISTRIBUSI & SETORAN =================
  const [distData, setDistData] = useState<{ rows: any[]; suratList: any[]; sopirSummary: any[] }>({
    rows: [],
    suratList: [],
    sopirSummary: [],
  });
  const [loadingDist, setLoadingDist] = useState(false);
  const [openPasteDist, setOpenPasteDist] = useState(false);
  const [rawPasteDist, setRawPasteDist] = useState('');
  const [distOverrides, setDistOverrides] = useState<
    Record<number, { lainLain?: string; ketDist?: string }>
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
  const [editDistItem, setEditDistItem] = useState<any | null>(null);
  const [loscheckModalItems, setLoscheckModalItems] = useState<any[]>([]);
  const [pendingDistPayload, setPendingDistPayload] = useState<any>(null);
  const [savingLoscheck, setSavingLoscheck] = useState(false);

  // Modal Ambil Gudang (AG)
  const [openModalAg, setOpenModalAg] = useState(false);
  const [agTgl, setAgTgl] = useState(() => new Date().toISOString().slice(0, 10));
  const [agResi, setAgResi] = useState('');
  const [agPenerima, setAgPenerima] = useState('');
  const [agTujuanNom, setAgTujuanNom] = useState('0');
  const [agBayar, setAgBayar] = useState('LUNAS');
  const [agLain, setAgLain] = useState('0');
  const [agKet, setAgKet] = useState('');

  // ================= 3. BARANG KIRIM =================
  const [kirimRows, setKirimRows] = useState<any[]>([]);
  const [kirimSummary, setKirimSummary] = useState<any>({
    totalResi: 0,
    totalColy: 0,
    totalKg: 0,
    totalM3: 0,
    totalTunaiLunas: 0,
    totalTunaiTagihan: 0,
    totalTunaiTransfer: 0,
    totalTujuan: 0,
    totalVa: 0,
  });
  const [loadingKirim, setLoadingKirim] = useState(false);
  const [openPasteKirim, setOpenPasteKirim] = useState(false);
  const [rawPasteKirim, setRawPasteKirim] = useState('');
  const [kirimOverrides, setKirimOverrides] = useState<
    Record<number, { bayar?: string; ket?: string }>
  >({});
  const [editKirimItem, setEditKirimItem] = useState<any | null>(null);

  // ================= 4. TAGIHAN / PIUTANG =================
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
  const [modalLunasItem, setModalLunasItem] = useState<any | null>(null);
  const [lunasTgl, setLunasTgl] = useState(() => new Date().toISOString().slice(0, 10));
  const [lunasNominal, setLunasNominal] = useState('');
  const [lunasMetode, setLunasMetode] = useState('TRANSFER');
  const [lunasKet, setLunasKet] = useState('');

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

  // ================= 5. KAS GUDANG =================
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
  const [saldoAktualCashInput, setSaldoAktualCashInput] = useState('');
  const [saldoAktualTgl, setSaldoAktualTgl] = useState(() => todayWibISO());
  const [savedSaldoAktualMap, setSavedSaldoAktualMap] = useState<Record<string, number>>({});

  // ================= 6. ABSENSI & PAYROLL (HR) =================
  const [hrSubTab, setHrSubTab] = useState<'gas_recap' | 'absensi' | 'payroll' | 'karyawan'>('gas_recap');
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
  const [payrollDraft, setPayrollDraft] = useState<Record<number, { bonus: string; kasbon: string }>>({});

  // ================= 7. ARMADA =================
  const [armadaRows, setArmadaRows] = useState<any[]>([]);
  const [loadingArmada, setLoadingArmada] = useState(false);
  const [showArmadaForm, setShowArmadaForm] = useState(false);
  const [armNopol, setArmNopol] = useState('');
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

  const editArmada = (a: any) => {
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
  const [mntSumber, setMntSumber] = useState<'KAS_GUDANG' | 'KAS_PENAMPUNG' | 'TIDAK_TERHUBUNG'>('KAS_GUDANG');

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
      loadArmada(); // <--- langsung refresh tanggal KIR/Pajak/STNK di tab Unit
    }
  };

  const hapusPerawatan = async (id: number) => {
    if (!confirm('Hapus histori perawatan ini? Mutasi kas terkait (jika ada) juga akan dihapus.')) return;
    const res = await fetch(`/api/armada?mode=maintenance&id=${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.ok) loadArmadaMnt();
  };

  // ================= 8. LAPORAN BULANAN =================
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
        alert(data.error || 'Gagal menambah penyesuaian');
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

  

  // ================= 9. PENGATURAN & USER =================
  const [userList, setUserList] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newRole, setNewRole] = useState<'CABANG' | 'PUSAT'>('CABANG');
  const [newUserCabang, setNewUserCabang] = useState('PURWOKERTO');
  const [newUserPass, setNewUserPass] = useState('baraka123');
  const [myNewPass, setMyNewPass] = useState('');
  
  // ================= LOADERS =================
  const loadDashboard = async () => {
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
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingDash(false);
    }
  };

  useEffect(() => {
    if (activeMenu === 'dashboard') loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashLtMode, dashLtStart, dashLtEnd]);

  const loadManifes = useCallback(async () => {
    setLoadingManifes(true);
    try {
      const res = await fetch(`/api/manifes?cabang=${encodeURIComponent(activeCabang)}`);
      const data = await res.json();
      if (data.ok) {
        setManifesRows(data.rows || []);
        setExistingResis(data.existingResis || []);
      }
    } finally {
      setLoadingManifes(false);
    }
  }, [activeCabang]);

  // State Filter & Paginasi Data Barang Terdistribusi
  const [distStartDate, setDistStartDate] = useState('');
  const [distEndDate, setDistEndDate] = useState('');
  const [distPage, setDistPage] = useState(1);
  const [distPageSize, setDistPageSize] = useState(50);
  const [distMeta, setDistMeta] = useState<{
    summary: {
      totalResi: number;
      totalColy: number;
      totalKg: number;
      totalM3: number;
      totalFeeTerima: number;
      totalTunai: number;
      totalVa: number;
      totalOmset: number;
      tujuanLunas: number;
      tujuanTagihan: number;
      tujuanTransfer: number;
    };
    pagination: {
      page: number;
      pageSize: number;
      totalRows: number;
      totalPages: number;
      hasActiveFilter: boolean;
    };
  }>({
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

  // State Filter & Paginasi Barang Kirim
  const [kirimStartDate, setKirimStartDate] = useState('');
  const [kirimEndDate, setKirimEndDate] = useState('');
  const [kirimSearch, setKirimSearch] = useState('');
  const [kirimPage, setKirimPage] = useState(1);
  const [kirimPageSize, setKirimPageSize] = useState(50);
  const [kirimPagination, setKirimPagination] = useState({
    page: 1,
    pageSize: 50,
    totalRows: 0,
    totalPages: 1,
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

  const loadKirim = useCallback(async () => {
    setLoadingKirim(true);
    try {
      const params = new URLSearchParams({
        cabang: activeCabang,
        page: String(kirimPage),
        pageSize: String(kirimPageSize),
      });
      if (kirimStartDate) params.set('startDate', kirimStartDate);
      if (kirimEndDate) params.set('endDate', kirimEndDate);
      if (kirimSearch.trim()) params.set('q', kirimSearch.trim());

      const res = await fetch(`/api/barang-kirim?${params.toString()}`);
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (res.ok && data.ok) {
        setKirimRows(data.rows || []);
        if (data.summary) setKirimSummary(data.summary);
        if (data.pagination) setKirimPagination(data.pagination);
      }
    } catch (err) {
      console.error('loadKirim error:', err);
    } finally {
      setLoadingKirim(false);
    }
  }, [activeCabang, kirimStartDate, kirimEndDate, kirimSearch, kirimPage, kirimPageSize]);
  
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
  }, [activeCabang, kasBulan]);

  const loadHr = useCallback(async () => {
    setLoadingHr(true);
    try {
      const res = await fetch(
        `/api/hr?cabang=${encodeURIComponent(activeCabang)}&periode=${encodeURIComponent(hrPeriode)}&tanggal=${encodeURIComponent(hrTanggal)}`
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
    if (activeMenu === 'hr') {
      loadHr();
      loadGasHr();
    }
  }, [activeMenu, activeCabang, hrPeriode, hrTanggal, loadHr, loadGasHr]);
  
  const loadLaporan = useCallback(async () => {
    setLoadingLap(true);
    try {
      const res = await fetch(
        `/api/laporan?cabang=${encodeURIComponent(activeCabang)}&bulan=${encodeURIComponent(lapBulan)}`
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

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      if (data.ok) setUserList(data.users || []);
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    if (activeMenu === 'dashboard') loadDashboard();
    else if (activeMenu === 'terima') loadManifes();
    else if (activeMenu === 'distribusi') loadDistribusi();
    else if (activeMenu === 'kirim') loadKirim();
    else if (activeMenu === 'tagihan') loadTagihan();
    else if (activeMenu === 'kas') loadKas();
    else if (activeMenu === 'hr') loadHr();
    else if (activeMenu === 'armada') loadArmada();
    else if (activeMenu === 'laporan') loadLaporan();
    else if (activeMenu === 'pengaturan') loadUsers();    
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMenu, activeCabang]);

  // Trigger otomatis saat filter tanggal, pencarian, atau halaman Distribusi berubah
  useEffect(() => {
    if (activeMenu !== 'distribusi') return;
    const timer = setTimeout(() => {
      loadDistribusi();
    }, searchDist ? 300 : 0);
    return () => clearTimeout(timer);
  }, [activeMenu, activeCabang, distStartDate, distEndDate, searchDist, distPage, distPageSize, loadDistribusi]);

  // Trigger otomatis saat filter tanggal, pencarian, atau halaman Barang Kirim berubah
  useEffect(() => {
    if (activeMenu !== 'kirim') return;
    const timer = setTimeout(() => {
      loadKirim();
    }, kirimSearch ? 300 : 0);
    return () => clearTimeout(timer);
  }, [activeMenu, activeCabang, kirimStartDate, kirimEndDate, kirimSearch, kirimPage, kirimPageSize, loadKirim]);

  const CabangSelectorCompact = (
    <div className="flex items-center gap-1.5 bg-sky-50 border border-sky-200 px-2 py-1 rounded-lg">
      <span className="text-[10px] font-extrabold text-sky-900">CABANG:</span>
      <select
        value={activeCabang}
        onChange={(e) => setActiveCabang(e.target.value)}
        disabled={user.role !== 'PUSAT'}
        className="text-xs font-black text-blue-950 bg-transparent focus:outline-none cursor-pointer"
      >
        {user.role === 'PUSAT' && <option value="ALL">SEMUA CABANG</option>}
        {CABANG_LIST.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </div>
  );

  const simpanSaldoAktualHarian = async () => {
    if (activeCabang === 'ALL') {
      notify('Pilih salah satu cabang spesifik (bukan SEMUA CABANG) untuk menyimpan Saldo Aktual Cash.', 'err');
      return;
    }
    if (saldoAktualCashInput.trim() === '') {
      notify('Peringatan: Saldo Aktual Cash wajib diisi sebelum disimpan!', 'err');
      return;
    }
    const nominal = Number(saldoAktualCashInput);
    if (Number.isNaN(nominal) || nominal < 0) {
      notify('Nominal Saldo Aktual Cash tidak valid.', 'err');
      return;
    }

    try {
      const res = await fetch('/api/kas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SIMPAN_SALDO_AKTUAL',
          cabang: activeCabang,
          tanggal: saldoAktualTgl,
          nominal,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        notify(data.error || 'Gagal menyimpan Saldo Aktual Cash ke database.', 'err');
        return;
      }

      setSavedSaldoAktualMap((prev) => ({ ...prev, [saldoAktualTgl]: nominal }));
      setSaldoAktualCashInput('');
      notify(data.message || 'Saldo Aktual Cash berhasil disimpan ke database.');
    } catch {
      notify('Terjadi kesalahan jaringan saat menyimpan Saldo Aktual Cash.', 'err');
    }
  };

  // ================= PARSER SMART PASTE =================
  const parsedManifes = useMemo(() => {
    const dbSet = new Set(existingResis.map((r) => r.toUpperCase()));
    const seenInPaste = new Set<string>();

    return rawPasteManifes
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const c = line.split('\t').map((x) => x.trim());
        const hasCabPrefix = CABANG_LIST.includes((c[0] || '').toUpperCase() as any);
        const offset = hasCabPrefix ? 1 : 0;

        const tglMasuk = c[offset + 2] || '';
        const pengirim = (c[offset + 3] || '').toUpperCase();
        const resi = (c[offset + 4] || '').toUpperCase();
        const penerima = (c[offset + 5] || '').toUpperCase();
        const tuj = (c[offset + 6] || '').toUpperCase();

        const rawColy = c[offset + 7] ?? '';
        const rawKg = c[offset + 8] ?? '';
        const rawM3 = c[offset + 9] ?? '';
        const rawTunai = c[offset + 10] ?? '';
        const rawTujuan = c[offset + 11] ?? '';
        const rawVa = c[offset + 12] ?? '';

        const numColy = parseNum(rawColy);
        const numKg = parseNum(rawKg);
        const numM3 = parseNum(rawM3);
        const numTunai = parseNum(rawTunai);
        const numTujuan = parseNum(rawTujuan);
        const numVa = parseNum(rawVa);

        // Hilangkan kode cabang asal seperti 002SPK / 002BSA dari kolom keterangan
        const rawKet = c[offset + 13] || '';
        const cleanKet = /^\d{3}[A-Z]{2,5}$/i.test(rawKet) ? '' : rawKet;

        const errors: string[] = [];
        if (!tglMasuk) errors.push('Tgl Masuk kosong');
        if (!resi) errors.push('No. Resi kosong');
        if (!pengirim) errors.push('Pengirim kosong');
        if (!penerima) errors.push('Penerima kosong');
        if (!tuj) errors.push('Tujuan kosong');
        if (numColy <= 0) errors.push('Coly kosong/0');

        // Wajib salah satu Kg atau M3 terisi > 0
        if (numKg <= 0 && numM3 <= 0) {
          errors.push('Kg & M3 kosong/0');
        }

        // Wajib salah satu Tunai, Tujuan (COD), atau VA terisi > 0
        if (numTunai <= 0 && numTujuan <= 0 && numVa <= 0) {
          errors.push('Tunai/Tujuan/VA kosong/0');
        }

        if (resi) {
          if (dbSet.has(resi)) errors.push('Dobel di Database');
          else if (seenInPaste.has(resi)) errors.push('Dobel di Paste');
          seenInPaste.add(resi);
        }

        return {
          rowNum: idx + 1,
          cab: hasCabPrefix ? c[0].toUpperCase() : activeCabang,
          supir: c[offset] || '',
          tglResi: c[offset + 1] || '',
          tglMasuk,
          pengirim,
          resi,
          penerima,
          tuj,
          coly: rawColy || '0',
          kg: rawKg || '0',
          m3: rawM3 || '0',
          tunai: rawTunai || '0',
          tujuan: rawTujuan || '0',
          va: rawVa || '0',
          ket: cleanKet,
          isValid: errors.length === 0,
          errorMsg: errors.join(', '),
        };
      });
  }, [rawPasteManifes, activeCabang, existingResis]);

  const manifesErrorCount = useMemo(
    () => parsedManifes.filter((x) => !x.isValid).length,
    [parsedManifes]
  );
  const canSaveManifes = parsedManifes.length > 0 && manifesErrorCount === 0;

  async function simpanEditManifes(e: React.FormEvent) {
    e.preventDefault();
    if (!editManifesItem) return;
    const res = await fetch('/api/manifes', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editManifesItem),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setEditManifesItem(null);
      loadManifes();
    } else {
      notify(data.error || 'Gagal memperbarui resi', 'err');
    }
  }

  const parsedDist = useMemo(() => {
    const existingDistResis = new Set(distData.rows.map((r) => String(r.resi || '').toUpperCase()));
    const manifesMap = new Map(manifesRows.map((m) => [String(m.resi || '').toUpperCase(), m]));
    const seenInPaste = new Set<string>();
    const validMethods = ['LUNAS', 'TAGIHAN', 'TRANSFER'];

    return rawPasteDist
      .split(/\r?\n/)
      .map((l) => l.replace(/\r$/, ''))
      .filter((l) => l.trim().length > 0)
      .map((line, idx) => {
        const c = line.split('\t').map((x) => x.trim());
        const ov = distOverrides[idx] || {};

        const tanggal = c[0] || '';                                    // Col 1: TANGGAL (01/12/26)
        const resi = (c[1] || '').toUpperCase();                       // Col 2: RESI
        const pengirim = (c[2] || '').toUpperCase();                   // Col 3: PENGIRIM
        const penerima = (c[3] || '').toUpperCase();                   // Col 4: PENERIMA
        const tujuan = (c[4] || '').toUpperCase();                     // Col 5: TUJUAN
        const koli = c[5] || '0';                                      // Col 6: KOLI
        const muat = c[6] || '';                                       // Col 7: MUAT
        const tunai = c[7] || '0';                                     // Col 8: TUNAI
        const tujuanNom = c[8] || '0';                                 // Col 9: TUJUAN (COD)
        const va = c[9] || '0';                                        // Col 10: VA
        const penerimaAktual = (c[10] || penerima || '').toUpperCase(); // Col 11: PENERIMA AKTUAL
        const leadTimeSheet = c[11] || '';                             // Col 12: LEAD TIME
        const area = (c[12] || tujuan).toUpperCase();                  // Col 13: AREA
        const rawBayar = (c[13] || '').toUpperCase();                  // Col 14: BAYAR
        const lainLain = ov.lainLain !== undefined ? ov.lainLain : (c[14] || '0'); // Col 15: LAIN LAIN
        const ketDist = ov.ketDist !== undefined ? ov.ketDist : (c[15] || '');     // Col 16: KETERANGAN

        const numTunai = parseNum(tunai);
        const numTujuan = parseNum(tujuanNom);
        const numVa = parseNum(va);

        // Jika Tujuan COD = 0 (resi Tunai / VA) dan kolom BAYAR kosong, otomatis set LUNAS
        let bayar = rawBayar;
        if (!bayar && numTujuan === 0 && (numTunai > 0 || numVa > 0)) {
          bayar = 'LUNAS';
        }

        const mInfo = manifesMap.get(resi);
        const tglMasuk = mInfo?.tglMasuk || '';

        const errors: string[] = [];
        if (!tanggal) errors.push('Tgl Kirim kosong');
        if (!resi) errors.push('No. Resi kosong');
        if (!penerimaAktual) errors.push('Penerima Aktual kosong');
        if (!leadTimeSheet && !tglMasuk) errors.push('Lead Time / Tgl Masuk kosong');
        if (!validMethods.includes(bayar)) {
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
  }, [rawPasteDist, distData.rows, manifesRows, distOverrides]);

  const distErrorCount = useMemo(
    () => parsedDist.filter((x) => !x.isValid).length,
    [parsedDist]
  );
  const canSaveDist =
    distSopir.trim().length > 0 && parsedDist.length > 0 && distErrorCount === 0;
  
  const parsedKirim = useMemo(() => {
    const existingKirimResis = new Set(kirimRows.map((r) => String(r.resi || '').toUpperCase()));
    const seenInPaste = new Set<string>();
    const validMethods = ['LUNAS', 'TAGIHAN', 'TRANSFER'];

    return rawPasteKirim
      .split(/\r?\n/)
      .map((l) => l.replace(/\r$/, ''))
      .filter((l) => l.trim().length > 0)
      .map((line, idx) => {
        const c = line.split('\t').map((x) => x.trim());
        const ov = kirimOverrides[idx] || {};

        const tglBrg = c[0] || '';                                         // Col 1: TGL Barang
        const tglBrkt = c[1] || tglBrg;                                    // Col 2: TGL Berangkat
        const pengirim = (c[2] || '').toUpperCase();                       // Col 3: Pengirim
        const resi = (c[3] || '').toUpperCase();                           // Col 4: No. RESI
        const penerima = (c[4] || '').toUpperCase();                       // Col 5: Penerima
        const tujuan = (c[5] || '').toUpperCase().replace(/^\d{3}/, '');   // Col 6: Tujuan (hapus kode 3 digit depan)
        const partai = c[6] || '0';                                        // Col 7: Partai (Coly)
        const kg = c[7] || '0';                                            // Col 8: Berat Kg
        const m3 = c[8] || '0';                                            // Col 9: Berat M3
        const tunai = c[9] || '0';                                         // Col 10: Tunai
        const tujuanNom = c[10] || '0';                                    // Col 11: Tujuan (COD)
        const va = c[11] || '0';                                           // Col 12: VA
        const bayar = (ov.bayar !== undefined ? ov.bayar : (c[12] || '')).toUpperCase(); // Col 13: Bayar
        const ket = ov.ket !== undefined ? ov.ket : (c[13] || '');                       // Col 14: Keterangan

        const numPartai = parseNum(partai);
        const numKg = Number(String(kg).replace(/\./g, '').replace(',', '.')) || 0;
        const numM3 = Number(String(m3).replace(/\./g, '').replace(',', '.')) || 0;
        const numTunai = parseNum(tunai);
        const numTujuan = parseNum(tujuanNom);
        const numVa = parseNum(va);

        const errors: string[] = [];
        if (!tglBrg) errors.push('Tgl Barang kosong');
        if (!resi) errors.push('No. Resi kosong');
        if (!pengirim) errors.push('Pengirim kosong');
        if (!penerima) errors.push('Penerima kosong');
        if (!tujuan) errors.push('Tujuan kosong');
        if (numPartai <= 0) errors.push('Partai kosong');
        if (numKg <= 0 && numM3 <= 0) errors.push('Kg/M3 kosong');
        if (numTunai <= 0 && numTujuan <= 0 && numVa <= 0) {
          errors.push('Tunai/Tujuan/VA kosong');
        }
        // Aturan wajib: jika Tunai > 0, kolom Bayar WAJIB LUNAS / TAGIHAN / TRANSFER
        if (numTunai > 0 && !validMethods.includes(bayar)) {
          errors.push('Tunai wajib pilih Bayar (LUNAS/TAGIHAN/TRANSFER)');
        }
        if (resi) {
          if (existingKirimResis.has(resi)) errors.push('Resi sudah ada');
          else if (seenInPaste.has(resi)) errors.push('Dobel di Paste');
          seenInPaste.add(resi);
        }

        return {
          rowNum: idx + 1,
          tglBrg,
          tglBrkt,
          pengirim,
          resi,
          penerima,
          tujuan,
          partai,
          kg,
          m3,
          tunai,
          tujuanNom,
          va,
          numTunai,
          bayar,
          ket,
          isValid: errors.length === 0,
          errorMsg: errors.join(', '),
        };
      });
  }, [rawPasteKirim, kirimRows, kirimOverrides]);

  // ================= SUBMIT HANDLERS =================
  async function simpanManifes() {
    if (parsedManifes.length === 0) return notify('Tempel data manifes terlebih dahulu.', 'err');
    const res = await fetch('/api/manifes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cabang: activeCabang, items: parsedManifes }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setRawPasteManifes('');
      setOpenPasteManifes(false);
      loadManifes();
    } else {
      notify(data.error || 'Gagal menyimpan', 'err');
    }
  }

  async function simpanDistribusi() {
    if (!distSopir.trim()) return notify('Nama Sopir wajib diisi.', 'err');
    if (parsedDist.length === 0) return notify('Tempel baris resi distribusi terlebih dahulu.', 'err');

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

  async function submitLoscheckAndDistribusi(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingDistPayload) return;

    for (const lc of loscheckModalItems) {
      const berat = (Number(lc.kg) || 0) + (Number(lc.m3) || 0);
      if (!lc.tglMasuk || berat <= 0 || lc.tujuanNom === '' || lc.tujuanNom === null) {
        notify(
          `Resi ${lc.resi}: Tgl Masuk, Kg/M3 (> 0), dan Nominal Bayar (isi 0 jika non-COD) wajib diisi!`,
          'err'
        );
        return;
      }
    }

    setSavingLoscheck(true);
    try {
      const res = await fetch('/api/distribusi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...pendingDistPayload,
          loscheckItems: loscheckModalItems,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        notify(data.message);
        setLoscheckModalItems([]);
        setPendingDistPayload(null);
        setRawPasteDist('');
        setOpenPasteDist(false);
        loadDistribusi();
        loadManifes();
      } else {
        notify(data.error || 'Gagal menyimpan data loscheck', 'err');
      }
    } finally {
      setSavingLoscheck(false);
    }
  }

  async function simpanAg(e: React.FormEvent) {
    e.preventDefault();
    if (!agResi.trim() || !agPenerima.trim()) {
      return notify('Nomor resi dan penerima aktual AG wajib diisi.', 'err');
    }
    const res = await fetch('/api/distribusi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cabang: activeCabang,
        sopir: 'AMBIL GUDANG (AG)',
        kenek: '-',
        bbm: 0,
        lb: 0,
        items: [
          {
            tanggal: agTgl,
            resi: agResi,
            penerimaAktual: agPenerima,
            tujuanNom: agTujuanNom,
            bayar: agBayar,
            lainLain: agLain,
            ketDist: agKet || 'Ambil Gudang',
          },
        ],
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setAgResi('');
      setAgPenerima('');
      setAgTujuanNom('0');
      setAgLain('0');
      setAgKet('');
      setOpenModalAg(false);
      loadDistribusi();
      loadManifes();
    } else {
      notify(data.error || 'Gagal simpan AG', 'err');
    }
  }

  async function simpanEditDist(e: React.FormEvent) {
    e.preventDefault();
    if (!editDistItem) return;
    const res = await fetch('/api/distribusi', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editDistItem),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setEditDistItem(null);
      loadDistribusi();
    } else {
      notify(data.error || 'Gagal memperbarui distribusi', 'err');
    }
  }

  async function simpanKirim() {
    if (parsedKirim.length === 0) return notify('Tempel data barang kirim terlebih dahulu.', 'err');
    if (parsedKirim.some((p) => !p.isValid)) {
      return notify('Masih ada baris yang belum valid atau dobel. Perbaiki dulu di tabel preview.', 'err');
    }
    setLoadingKirim(true);
    try {
      const res = await fetch('/api/barang-kirim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cabang: activeCabang, items: parsedKirim }),
      });
      const data = await res.json();
      if (data.ok) {
        notify(data.message || `Berhasil menyimpan ${data.inserted || parsedKirim.length} resi Barang Kirim.`);
        setRawPasteKirim('');
        setKirimOverrides({});
        setOpenPasteKirim(false);
        loadKirim();
      } else {
        notify(data.error || 'Gagal menyimpan barang kirim', 'err');
      }
    } catch {
      notify('Terjadi kesalahan jaringan saat menyimpan barang kirim.', 'err');
    } finally {
      setLoadingKirim(false);
    }
  }

  async function simpanEditKirim(e: React.FormEvent) {
    e.preventDefault();
    if (!editKirimItem) return;
    setLoadingKirim(true);
    try {
      const res = await fetch('/api/barang-kirim', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editKirimItem),
      });
      const data = await res.json();
      if (data.ok) {
        notify(`Resi ${editKirimItem.resi} berhasil diperbarui.`);
        setEditKirimItem(null);
        loadKirim();
      } else {
        notify(data.error || 'Gagal mengedit barang kirim', 'err');
      }
    } catch {
      notify('Terjadi kesalahan jaringan saat mengedit barang kirim.', 'err');
    } finally {
      setLoadingKirim(false);
    }
  }

  async function simpanPelunasanTagihan(e: React.FormEvent) {
    e.preventDefault();
    if (!modalLunasItem) return;
    const res = await fetch('/api/tagihan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cabang: modalLunasItem.cabang,
        resi: modalLunasItem.resi,
        customer: modalLunasItem.customer,
        nominalTagihan: modalLunasItem.nominalTagihan,
        nominalBayar: lunasNominal,
        tglLunas: lunasTgl,
        metodeBayar: lunasMetode,
        sumber: modalLunasItem.sumber,
        keterangan: lunasKet,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setModalLunasItem(null);
      loadTagihan();
    } else {
      notify(data.error || 'Gagal melunasi tagihan', 'err');
    }
  }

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
        const hay = `${r.resi} ${r.customer} ${r.penerima} ${r.tujuan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tagihanData.kirimRows, filterStatusTagihan, searchTagihan]);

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

  async function simpanRekonsiliasiBulanan(e: React.FormEvent) {
    e.preventDefault();
    if (activeCabang === 'ALL') {
      notify('Pilih salah satu cabang spesifik (bukan SEMUA CABANG) untuk menyimpan penyesuaian bulanan.', 'err');
      return;
    }
    setSavingLapAdj(true);
    try {
      const res = await fetch('/api/laporan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cabang: activeCabang,
          bulan: lapBulan,
          ...lapAdjForm,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        notify(data.message);
        loadLaporan();
      } else {
        notify(data.error || 'Gagal menyimpan rekonsiliasi bulanan', 'err');
      }
    } finally {
      setSavingLapAdj(false);
    }
  }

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

  async function simpanAbsen(karyawanId: number, status: string) {
    const res = await fetch('/api/hr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ABSEN',
        cabang: activeCabang,
        karyawanId,
        tanggal: hrTanggal,
        status,
        lemburJam: 0,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      loadHr();
    } else {
      notify(data.error || 'Gagal absen', 'err');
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

  async function simpanArmada(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/armada', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cabang: activeCabang,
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

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  async function handleTambahUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ADD_USER',
        username: newUsername,
        nama: newNama,
        role: newRole,
        cabang: newUserCabang,
        password: newUserPass,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setNewUsername('');
      setNewNama('');
      loadUsers();
    } else {
      notify(data.error || 'Gagal menambah user', 'err');
    }
  }

  async function handleGantiPassword(targetUserId: number, pwd: string) {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CHANGE_PASSWORD',
        userId: targetUserId,
        newPassword: pwd,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      setMyNewPass('');
    } else {
      notify(data.error || 'Gagal mengubah password', 'err');
    }
  }

  async function handleHapusUser(userId: number, uname: string) {
    if (!confirm(`Hapus akun user "${uname}"?`)) return;
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_USER', userId }),
    });
    const data = await res.json();
    if (data.ok) {
      notify(data.message);
      loadUsers();
    } else {
      notify(data.error || 'Gagal menghapus user', 'err');
    }
  }

  // ================= FILTERED LISTS =================
  const filteredManifes = useMemo(() => {
    const q = searchManifes.trim().toLowerCase();
    if (!q) return manifesRows;
    return manifesRows.filter(
      (r) =>
        r.resi.toLowerCase().includes(q) ||
        r.penerima.toLowerCase().includes(q) ||
        r.pengirim.toLowerCase().includes(q)
    );
  }, [manifesRows, searchManifes]);

  const uniqueTglSetoran = useMemo(
    () => [...new Set(distData.sopirSummary.map((x) => x.tanggal).filter(Boolean))],
    [distData.sopirSummary]
  );

  const uniqueSopirSetoran = useMemo(
    () => [...new Set(distData.sopirSummary.map((x) => x.sopir).filter(Boolean))],
    [distData.sopirSummary]
  );

  const filteredSopirSummary = useMemo(() => {
    return distData.sopirSummary.filter((x) => {
      const okTgl = filterTglSetoran === 'ALL' || x.tanggal === filterTglSetoran;
      const okSopir = filterSopirSetoran === 'ALL' || x.sopir === filterSopirSetoran;
      return okTgl && okSopir;
    });
  }, [distData.sopirSummary, filterTglSetoran, filterSopirSetoran]);

  const filteredSuratList = useMemo(() => {
    return distData.suratList.filter((x) => {
      const okTgl = filterTglSetoran === 'ALL' || x.tanggal === filterTglSetoran;
      const okSopir = filterSopirSetoran === 'ALL' || x.sopir === filterSopirSetoran;
      return okTgl && okSopir;
    });
  }, [distData.suratList, filterTglSetoran, filterSopirSetoran]);

  const filteredDistRows = useMemo(() => {
    const q = searchDist.trim().toLowerCase();
    if (!q) return distData.rows;
    return distData.rows.filter(
      (r) =>
        r.resi.toLowerCase().includes(q) ||
        r.sopir.toLowerCase().includes(q) ||
        r.penerimaAktual.toLowerCase().includes(q)
    );
  }, [distData.rows, searchDist]);
  
  const menuItems: { key: MenuKey; icon: string; label: string; badge?: number }[] = [
    { key: 'dashboard', icon: '🏠', label: 'Dashboard Utama' },
    { key: 'terima', icon: '📦', label: 'Barang Terima', badge: manifesRows.length },
    { key: 'distribusi', icon: '🚚', label: 'Distribusi & AG' },
    { key: 'kirim', icon: '📤', label: 'Barang Kirim' },
    { key: 'tagihan', icon: '🧾', label: 'Tagihan Customer' },
    { key: 'kas', icon: '💰', label: 'Kas Gudang' },    
    { key: 'hr', icon: '👥', label: 'Absensi & Payroll' },
    { key: 'armada', icon: '🚛', label: 'Armada' },
    { key: 'laporan', icon: '📊', label: 'Laporan Bulanan' },
    { key: 'penampung', icon: '🏦', label: 'Kas Penampung' },
    { key: 'pengaturan', icon: '⚙️', label: 'Pengaturan' },
  ];

  const badgeSisaHari = (sisa: number | null) => {
    if (sisa === null) return <span className="text-slate-400">-</span>;
    if (sisa < 0)
      return (
        <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-bold">
          Lewat {Math.abs(sisa)} Hr
        </span>
      );
    if (sisa <= 30)
      return (
        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
          H-{sisa} Hr
        </span>
      );
    return (
      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
        {sisa} Hr
      </span>
    );
  };

  return (
    <div className="min-h-screen flex bg-sky-200/80 text-slate-800 text-xs">
      {/* TOAST NOTIFIKASI */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-xl shadow-lg font-bold text-white ${
            toast.type === 'ok' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* OVERLAY MOBILE SIDEBAR */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs md:hidden"
        />
      )}

      {/* ==================== SIDEBAR FLEKSIBEL MODERN (AUTO-HOVER + PIN) ==================== */}
      <aside
        onMouseEnter={() => setSidebarHovered(true)}
        onMouseLeave={() => setSidebarHovered(false)}
        className={`fixed md:sticky top-0 left-0 z-40 h-screen bg-gradient-to-b from-sky-800 via-sky-700 to-blue-800 text-white flex flex-col justify-between transition-all duration-200 ease-out shadow-xl md:rounded-r-2xl shrink-0 ${
          sidebarOpen ? 'w-60' : 'w-[68px]'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
      >
        <div className="overflow-y-auto overflow-x-hidden">
          {/* HEADER SIDEBAR */}
          <div
            className={`h-14 flex items-center border-b border-sky-600/60 ${
              sidebarOpen ? 'px-3.5 justify-between' : 'px-0 justify-center'
            }`}
          >
            <div className="flex items-center gap-2.5 overflow-hidden">
              <span className="bg-amber-400 text-sky-950 font-black w-9 h-9 rounded-xl flex items-center justify-center text-sm shrink-0 shadow-sm">
                B
              </span>
              {sidebarOpen && (
                <div className="leading-tight truncate">
                  <p className="font-black text-xs tracking-wide text-white">
                    BARAKA Express
                  </p>
                  <p className="text-[10px] text-sky-200 truncate">
                    Laporan &amp; Rekap Kas Gudang
                  </p>
                </div>
              )}
            </div>

            {sidebarOpen && (
              <button
                onClick={() => setSidebarPinned((v) => !v)}
                title={sidebarPinned ? 'Lepas Kunci Sidebar (Auto-Hover)' : 'Kunci Sidebar Tetap Lebar'}
                className={`hidden md:flex items-center justify-center w-7 h-7 rounded-lg text-[11px] font-bold transition shrink-0 ${
                  sidebarPinned
                    ? 'bg-amber-400 text-sky-950 shadow-xs'
                    : 'hover:bg-sky-600/70 text-sky-200'
                }`}
              >
                📌
              </button>
            )}

            <button
              onClick={() => setMobileMenuOpen(false)}
              className="md:hidden text-sky-100 font-bold px-2"
            >
              ✕
            </button>
          </div>

          {/* DAFTAR MENU NAVIGASI */}
          <nav className="p-2 space-y-1">
            {menuItems.map((item) => {
              const active = activeMenu === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setActiveMenu(item.key);
                    setMobileMenuOpen(false);
                  }}
                  title={item.label}
                  className={`w-full flex items-center py-2.5 rounded-xl font-bold transition-all duration-150 ${
                    sidebarOpen ? 'px-2.5 justify-between' : 'px-0 justify-center'
                  } ${
                    active
                      ? 'bg-white text-sky-900 shadow-md scale-[1.01]'
                      : 'text-sky-100 hover:bg-sky-600/60 hover:text-white'
                  }`}
                >
                  <div className={`flex items-center overflow-hidden ${sidebarOpen ? 'gap-3' : 'justify-center'}`}>
                    <span className="text-base w-6 text-center shrink-0">{item.icon}</span>
                    {sidebarOpen && <span className="truncate">{item.label}</span>}
                  </div>
                  {sidebarOpen && typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                        active ? 'bg-sky-700 text-white' : 'bg-sky-900/70 text-sky-100'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* FOOTER USER DI SIDEBAR */}
        <div className="p-3 border-t border-sky-600/60 space-y-2 overflow-hidden">
          {sidebarOpen && (
            <div className="px-1.5 py-1 rounded-lg bg-sky-900/40">
              <p className="font-bold text-white truncate">{user?.nama || 'Memuat...'}</p>
              <p className="text-[10px] text-sky-200 truncate">
                {user?.role === 'PUSAT' ? 'Akses Pusat (6 Cabang)' : `Cabang ${user?.cabang || '-'}`}
              </p>
            </div>
          )}
          <button
            onClick={handleLogout}
            title="Keluar dari Sistem"
            className="w-full py-2 px-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-xs transition"
          >
            <span className="shrink-0">🚪</span>
            {sidebarOpen && <span className="truncate">Keluar</span>}
          </button>
        </div>
      </aside>

      {/* ==================== AREA KONTEN KANAN ==================== */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOPBAR MOBILE SAJA (DESKTOP LANGSUNG GUNAKAN HEADER MASING-MASING HALAMAN) */}
        <div className="md:hidden bg-blue-950 text-white px-3 py-1.5 flex items-center justify-between sticky top-0 z-20">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="px-2 py-1 rounded bg-sky-700 font-bold text-xs"
          >
            ☰ Menu
          </button>
          {CabangSelectorCompact}
        </div>

        {/* ISI HALAMAN SESUAI MENU SIDEBAR */}
        <main className="p-2.5 space-y-2.5 flex-1 flex flex-col min-h-0">
          {/* ==================== 0. DASHBOARD UTAMA (PAPAN INFORMASI OPERASIONAL) ==================== */}
          {activeMenu === 'dashboard' && (() => {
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

            const chartPalette = [
              { hex: '#059669', dot: 'bg-emerald-600' },
              { hex: '#0284c7', dot: 'bg-sky-600' },
              { hex: '#d97706', dot: 'bg-amber-600' },
              { hex: '#ea580c', dot: 'bg-orange-600' },
              { hex: '#e11d48', dot: 'bg-rose-600' },
            ];

            const buckets: any[] = ltData.buckets || [];
            const totalLtResi = buckets.reduce((acc, b) => acc + Number(b.resi || 0), 0);
            const radius = 54;
            const circumference = 2 * Math.PI * radius;
            let cumulativePercent = 0;

            const donutSegments = buckets.map((b, i) => {
              const val = Number(b.resi || 0);
              const pct = totalLtResi > 0 ? val / totalLtResi : 0;
              const strokeDasharray = `${pct * circumference} ${circumference}`;
              const strokeDashoffset = -cumulativePercent * circumference;
              cumulativePercent += pct;
              return {
                ...b,
                pct,
                color: chartPalette[i % chartPalette.length],
                strokeDasharray,
                strokeDashoffset,
              };
            });

            const tickerItems = [
              `👋 Selamat bertugas ${user.nama}! Pantau terus arus barang masuk dan jadwal distribusi harian.`,
              w3 > 0
                ? `🚨 PENGUMUMAN: Terdapat ${w3} resi umur 3 hari di Waiting List — WAJIB DIKIRIM HARI INI!`
                : `✅ STATUS AMAN: Tidak ada resi umur 3 hari yang tertahan di gudang.`,
              w4 > 0
                ? `⚠️ PERHATIAN: ${w4} resi umur ≥ 4 hari di Waiting List perlu segera diprioritaskan pengirimannya.`
                : `🎯 TARGET SLA: Pertahankan ketepatan pengiriman maksimal H+2 s/d H+3 demi kepuasan pelanggan.`,
              `📦 Hari ini tercatat ${tmHariIni.resi} resi masuk gudang & ${distHariIni.resi} resi sudah terdistribusi.`,
            ];

            return (
              <div className="bg-slate-100 rounded-2xl border border-slate-300 shadow-sm overflow-hidden flex-1 flex flex-col min-h-0">
                {/* 1. HEADER PAPAN INFORMASI & SAPAAN */}
                <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-4 border-b border-slate-700">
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
                    <p className="text-[11px] text-slate-300">
                      Papan Informasi Operasional — Waiting List Gudang, Barang Masuk Hari Ini &amp; Performa Distribusi.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="bg-white/95 text-slate-900 rounded-lg px-1 py-0.5 shadow-xs">
                      {CabangSelectorCompact}
                    </div>
                    <button
                      onClick={loadDashboard}
                      title="Muat ulang data papan informasi"
                      className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold border border-white/25 transition cursor-pointer"
                    >
                      {loadingDash ? 'Memperbarui...' : '↻ Perbarui'}
                    </button>
                  </div>
                </div>

                {/* 2. TICKER PENGUMUMAN BERJALAN */}
                <div className="bg-slate-900 text-amber-200 px-4 py-1.5 flex items-center gap-3 border-b border-slate-700 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[10px] tracking-wider shrink-0">
                    PENGUMUMAN
                  </span>
                  <div className="overflow-hidden whitespace-nowrap flex-1">
                    <div className="animate-baraka-marquee font-semibold">
                      <div className="flex items-center gap-10 pr-10">
                        {tickerItems.map((msg, idx) => (
                          <span key={`a-${idx}`}>{msg}</span>
                        ))}
                      </div>
                      <div className="flex items-center gap-10 pr-10" aria-hidden="true">
                        {tickerItems.map((msg, idx) => (
                          <span key={`b-${idx}`}>{msg}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. RINGKASAN OPERASIONAL 3 KOLOM: WAITING LIST | BARANG MASUK HARI INI | DISTRIBUSI HARI INI */}
                <div className="grid grid-cols-1 lg:grid-cols-3 bg-white border-b border-slate-300 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                  {/* KOLOM 1: WAITING LIST BARANG TERIMA */}
                  <div className="p-4 flex flex-col justify-between">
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
                  <div className="p-4 flex flex-col justify-between">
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
                  <div className="p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide">
                          🚚 Performa Distribusi Hari Ini
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold">
                          SLA Hari Ini: {distHariIni.slaPersen}%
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
                        <span className="text-slate-600 font-semibold">Tepat Waktu (≤ H+3)</span>
                        <span className="font-black text-sky-700">
                          {Number(distHariIni.onTimeResi || 0).toLocaleString('id-ID')} /{' '}
                          {Number(distHariIni.resi || 0).toLocaleString('id-ID')} Resi
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. PERFORMA LEAD TIME DISTRIBUSI (FILTER: HARI INI / BULAN INI / RENTANG TANGGAL) */}
                <div className="bg-white p-4 flex-1 flex flex-col min-h-0 justify-between gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-sm text-slate-900">
                        Performa Lead Time Distribusi — {activeCabang === 'ALL' ? 'SEMUA CABANG' : activeCabang}{' '}
                        <span className="text-sky-700">({ltData.periodLabel})</span>
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Proporsi kecepatan distribusi barang berdasarkan selisih Tanggal Masuk sampai Tanggal Terkirim.
                      </p>
                    </div>

                    {/* KONTROL PEMILIH PERIODE LEAD TIME */}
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
                          Terkirim: <strong className="text-slate-950">{ltData.totalTerkirimBulan} Resi</strong>
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                          SLA ≤ H+3: <strong>{ltData.slaPersen}%</strong>
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-bold text-amber-800">
                          Rata-rata: <strong>{ltData.avgLeadTime} Hari</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* DIAGRAM LINGKARAN (DONUT CHART SVG) + TABEL RINCIAN SLA */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center flex-1 min-h-0">
                    {/* Kiri: Donut Chart SVG + Legenda */}
                    <div className="lg:col-span-5 flex items-center justify-center gap-6 bg-slate-50/80 rounded-xl border border-slate-200/80 p-3 h-full">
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
                            SLA ≤ H+3
                          </span>
                          <span className="text-xl font-black text-slate-900 leading-tight">
                            {ltData.slaPersen}%
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            {ltData.totalTerkirimBulan} Resi
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5 flex-1 max-w-[180px] text-xs">
                        {donutSegments.map((seg, i) => (
                          <div key={i} className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 font-semibold text-slate-700">
                              <span className={`w-2.5 h-2.5 rounded-full ${seg.color.dot}`} />
                              {seg.key === 'H5_PLUS' ? '> H+4' : seg.key.replace('H', 'H+')}
                            </span>
                            <span className="font-black text-slate-900 tabular-nums">
                              {seg.persen}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Kanan: Tabel Rincian Lead Time */}
                    <div className="lg:col-span-7 overflow-auto border border-slate-200 rounded-xl h-full">
                      <table className="w-full text-xs border-collapse">
                        <thead className="bg-slate-900 text-white text-[11px]">
                          <tr>
                            <th className="py-2 px-3 text-left">KATEGORI LEAD TIME</th>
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
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2 font-bold text-slate-800">
                                  <span className={`w-2.5 h-2.5 rounded-full ${b.color.dot}`} />
                                  {b.label}
                                </div>
                                <div className="text-[10px] text-slate-400 pl-4.5">{b.desc}</div>
                              </td>
                              <td className="py-2 px-3 text-right font-black text-slate-900 tabular-nums">
                                {Number(b.resi || 0).toLocaleString('id-ID')}
                              </td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-700 tabular-nums">
                                {Number(b.coly || 0).toLocaleString('id-ID')}
                              </td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-700 tabular-nums">
                                {Number(b.kg || 0).toLocaleString('id-ID')}
                              </td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-700 tabular-nums">
                                {Number(b.m3 || 0).toLocaleString('id-ID')}
                              </td>
                              <td className="py-2 px-3 text-right font-black text-slate-900 tabular-nums">
                                {b.persen}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ==================== 1. BARANG TERIMA ==================== */}
          {activeMenu === 'terima' && (
            <>
              {openPasteManifes && (
                <div className="bg-white rounded-lg border border-blue-200 shadow-sm p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-sm text-blue-950">
                      📋 Smart Paste Manifes Barang Terima — {activeCabang}
                    </h2>
                    <button
                      onClick={() => setOpenPasteManifes(false)}
                      className="text-red-600 font-bold hover:underline"
                    >
                      ✕ Tutup Form Paste
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Urutan kolom Excel: <code>[Cabang Opsional] | Supir | Tgl Resi | Tgl Masuk | Pengirim | No Resi | Penerima | Tujuan | Coly | Kg | M3 | Tunai | Tujuan Nom | VA | (Kode Asal otomatis diabaikan)</code>
                  </p>
                  <textarea
                    rows={4}
                    value={rawPasteManifes}
                    onChange={(e) => setRawPasteManifes(e.target.value)}
                    placeholder="Tempel (Ctrl+V) baris dari Excel/Spreadsheet di sini..."
                    className="w-full p-2 border border-slate-300 rounded font-mono text-[11px]"
                  />

                  {/* PRATINJAU VALIDASI ANTI-KOSONG & ANTI-DOBEL */}
                  {parsedManifes.length > 0 && (
                    <div className="overflow-auto max-h-48 border border-slate-200 rounded">
                      <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                        <thead className="bg-slate-800 text-white sticky top-0">
                          <tr>
                            <th className="p-1.5 text-center">Brs</th>
                            <th className="p-1.5 text-left">Status Validasi</th>
                            <th className="p-1.5 text-left">Tgl Masuk</th>
                            <th className="p-1.5 text-left">No. Resi</th>
                            <th className="p-1.5 text-left">Pengirim</th>
                            <th className="p-1.5 text-left">Penerima</th>
                            <th className="p-1.5 text-left">Tujuan</th>
                            <th className="p-1.5 text-right">Tunai</th>
                            <th className="p-1.5 text-right">Tujuan COD</th>
                            <th className="p-1.5 text-right">VA</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {parsedManifes.map((p) => (
                            <tr
                              key={p.rowNum}
                              className={p.isValid ? 'bg-white' : 'bg-red-50 text-red-900'}
                            >
                              <td className="p-1 text-center font-bold">{p.rowNum}</td>
                              <td className="p-1 font-bold">
                                {p.isValid ? (
                                  <span className="text-emerald-700">✅ SIAP</span>
                                ) : (
                                  <span className="text-red-700">❌ {p.errorMsg}</span>
                                )}
                              </td>
                              <td className="p-1">{p.tglMasuk || '-'}</td>
                              <td className="p-1 font-bold">{p.resi || '-'}</td>
                              <td className="p-1">{p.pengirim || '-'}</td>
                              <td className="p-1">{p.penerima || '-'}</td>
                              <td className="p-1">{p.tuj || '-'}</td>
                              <td className="p-1 text-right">{p.tunai}</td>
                              <td className="p-1 text-right">{p.tujuan}</td>
                              <td className="p-1 text-right">{p.va}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold">
                      {parsedManifes.length === 0 ? (
                        <span className="text-slate-500">Belum ada baris ditempel</span>
                      ) : manifesErrorCount > 0 ? (
                        <span className="text-red-600">
                          🔒 Tombol Simpan Terkunci: Ada {manifesErrorCount} baris kosong/dobel dari {parsedManifes.length} baris! Perbaiki teks paste di atas.
                        </span>
                      ) : (
                        <span className="text-emerald-700">
                          ✅ Semua {parsedManifes.length} resi valid &amp; siap disimpan
                        </span>
                      )}
                    </div>
                    <button
                      onClick={simpanManifes}
                      disabled={!canSaveManifes}
                      className={`font-bold px-4 py-1.5 rounded transition ${
                        canSaveManifes
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                          : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {canSaveManifes
                        ? `💾 Simpan Manifes (${parsedManifes.length} Resi)`
                        : '🔒 Simpan Terkunci'}
                    </button>
                  </div>
                </div>
              )}

              <div className="bg-white rounded-xl border border-sky-200 shadow-sm p-2.5 flex-1 flex flex-col min-h-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-extrabold text-xs text-sky-950">
                      ⏳ Waiting List Barang Terima — {activeCabang} ({filteredManifes.length} Resi)
                    </h2>
                    <span className="hidden xl:inline text-[11px] text-slate-500">
                      - Urutan masuk terlama di atas
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CabangSelectorCompact}  {/* <--- TARUH DI SINI */}
                    <input
                      type="text"
                      value={searchManifes}
                      onChange={(e) => setSearchManifes(e.target.value)}
                      placeholder="Cari resi / penerima / pengirim..."
                      className="px-2.5 py-1 text-[11px] border border-slate-300 rounded-lg w-52 focus:outline-none focus:border-sky-600"
                    />
                    <button
                      onClick={() => setOpenPasteManifes((v) => !v)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1 rounded-lg text-[11px]"
                    >
                      {openPasteManifes ? '✕ Tutup Form Paste' : '📦 + Input / Paste'}
                    </button>
                    <button
                      onClick={loadManifes}
                      className="bg-sky-700 hover:bg-sky-800 text-white font-bold px-2.5 py-1 rounded-lg text-[11px]"
                    >
                      🔄 Muat Ulang
                    </button>
                  </div>
                </div>

                {/* 5 KARTU RINGKASAN WAITING LIST BARANG TERIMA */}
                {(() => {
                  const totalColy = filteredManifes.reduce((s, r) => s + Number(r.coly ?? r.koli ?? 0), 0);
                  const totalKg = filteredManifes.reduce((s, r) => s + Number(r.kg || 0), 0);
                  const totalM3 = filteredManifes.reduce((s, r) => s + Number(r.m3 || 0), 0);

                  let totalTunai = 0;
                  let totalTujuan = 0;
                  let totalVa = 0;
                  let omsetLebih4Hari = 0;
                  let resiLebih4Hari = 0;

                  for (const r of filteredManifes) {
                    const tunai = Number(r.tunai || 0);
                    const tujuan = Number(r.tujuan ?? r.tujuanNominal ?? r.tujuanNom ?? 0);
                    const va = Number(r.va || 0);
                    const omsetRow = tunai + tujuan + va;
                    const umur = Number(r.umurHari ?? r.umur ?? r.leadTime ?? 0);

                    totalTunai += tunai;
                    totalTujuan += tujuan;
                    totalVa += va;

                    if (umur >= 4) {
                      omsetLebih4Hari += omsetRow;
                      resiLebih4Hari += 1;
                    }
                  }

                  const totalOmsetWaitingList = totalTunai + totalTujuan + totalVa;

                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                      {/* 1. Waiting List Gudang */}
                      <div className="bg-gradient-to-br from-white to-slate-50 p-3 rounded-xl border border-slate-200 shadow-sm">
                        <p className="text-[10px] font-bold text-slate-500">Waiting List Gudang</p>
                        <p className="text-base font-black text-blue-950 mt-1">
                          {filteredManifes.length} Resi / {totalColy} Coly
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Stok belum didistribusi</p>
                      </div>

                      {/* 2. Total Kg & Kubikasi */}
                      <div className="bg-gradient-to-br from-white to-sky-50/70 p-3 rounded-xl border border-sky-200 shadow-sm">
                        <p className="text-[10px] font-bold text-slate-500">Total Kg &amp; Kubikasi</p>
                        <p className="text-base font-black text-sky-900 mt-1">
                          {totalKg.toLocaleString('id-ID')} Kg • {totalM3.toLocaleString('id-ID')} M3
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Akumulasi berat &amp; volume</p>
                      </div>

                      {/* 3. Total Nominal Tujuan (COD) */}
                      <div className="bg-gradient-to-br from-white to-purple-50/70 p-3 rounded-xl border border-purple-200 shadow-sm">
                        <p className="text-[10px] font-bold text-slate-500">Total Nominal Tujuan (COD)</p>
                        <p className="text-base font-black text-purple-800 mt-1">
                          {fmtRp(totalTujuan)}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">Tagihan tujuan di waiting list</p>
                      </div>

                      {/* 4. Omset Barang ≥ 4 Hari */}
                      <div className="bg-gradient-to-br from-white to-rose-50/80 p-3 rounded-xl border border-rose-200 shadow-sm">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-rose-800">Omset Barang ≥ 4 Hari</span>
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-rose-100 text-rose-800">
                            {resiLebih4Hari} Resi
                          </span>
                        </div>
                        <p className="text-base font-black text-rose-700 mt-1">
                          {fmtRp(omsetLebih4Hari)}
                        </p>
                        <p className="text-[10px] text-rose-600/80 mt-0.5">
                          Tunai + Tujuan + VA (≥ 4 Hr)
                        </p>
                      </div>

                      {/* 5. Total Omset Waiting List (Tunai + VA + Tujuan) */}
                      <div className="col-span-2 sm:col-span-1 bg-gradient-to-br from-white to-emerald-50/80 p-3 rounded-xl border border-emerald-200 shadow-sm">
                        <p className="text-[10px] font-bold text-emerald-800">
                          Total Omset Waiting List
                        </p>
                        <p className="text-base font-black text-emerald-700 mt-1">
                          {fmtRp(totalOmsetWaitingList)}
                        </p>
                        <p
                          className="text-[9.5px] text-slate-500 mt-0.5 truncate"
                          title={`Tunai: ${fmtRp(totalTunai)} | Tujuan: ${fmtRp(totalTujuan)} | VA: ${fmtRp(totalVa)}`}
                        >
                          Tunai {fmtRp(totalTunai)} • Tuj {fmtRp(totalTujuan)} • VA {fmtRp(totalVa)}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* TINGGI TABEL MAKSIMAL MENGISI LAYAR + FONT & PADDING RAPAT */}
                <div className="overflow-auto max-h-[calc(100vh-145px)] border border-slate-200 rounded-lg">
                  <table className="w-full border-collapse text-[11px] leading-tight">
                    <thead className="bg-sky-800 text-white sticky top-0 z-10">
                      <tr>
                        <th className="py-1.5 px-1.5 text-center w-12">Umur</th>
                        <th className="py-1.5 px-1.5 text-left w-20">Tgl Masuk</th>
                        <th className="py-1.5 px-1.5 text-left w-36">No. Resi</th>
                        <th className="py-1.5 px-1.5 text-left max-w-[155px]">Pengirim</th>
                        <th className="py-1.5 px-1.5 text-left max-w-[165px]">Penerima</th>
                        <th className="py-1.5 px-1.5 text-left w-16">Tujuan</th>
                        <th className="py-1.5 px-1 text-right w-10">Coly</th>
                        <th className="py-1.5 px-1 text-right w-11">Kg</th>
                        <th className="py-1.5 px-1 text-right w-10">M3</th>
                        <th className="py-1.5 px-1.5 text-right w-20">Tunai</th>
                        <th className="py-1.5 px-1.5 text-right w-24">Tujuan (COD)</th>
                        <th className="py-1.5 px-1.5 text-right w-20">VA</th>
                        <th className="py-1.5 px-1.5 text-left max-w-[110px]">Ket</th>
                        <th className="py-1.5 px-1.5 text-center w-14">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {loadingManifes ? (
                        <tr>
                          <td colSpan={14} className="p-4 text-center text-slate-500">
                            Memuat data manifes dari Turso...
                          </td>
                        </tr>
                      ) : filteredManifes.length === 0 ? (
                        <tr>
                          <td colSpan={14} className="p-4 text-center text-slate-500">
                            Tidak ada barang menunggu di gudang.
                          </td>
                        </tr>
                      ) : (
                        filteredManifes.map((r) => {
                          const badgeColor =
                            r.umurHari >= 5
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : r.umurHari >= 3
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200';
                          const displayKet = /^\d{3}[A-Z]{2,5}$/i.test(r.ket || '') ? '' : r.ket;
                          return (
                            <tr key={r.id} className="hover:bg-sky-50/70 transition-colors">
                              <td className="py-1 px-1.5 text-center whitespace-nowrap">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${badgeColor}`}>
                                  {r.umurHari} Hr
                                </span>
                              </td>
                              <td className="py-1 px-1.5 whitespace-nowrap text-slate-700">
                                {r.tglMasuk}
                              </td>
                              <td className="py-1 px-1.5 whitespace-nowrap font-bold text-sky-900">
                                {r.resi}
                              </td>
                              <td
                                title={r.pengirim}
                                className="py-1 px-1.5 max-w-[155px] truncate text-slate-700"
                              >
                                {r.pengirim}
                              </td>
                              <td
                                title={r.penerima}
                                className="py-1 px-1.5 max-w-[165px] truncate font-semibold text-slate-900"
                              >
                                {r.penerima}
                              </td>
                              <td className="py-1 px-1.5 whitespace-nowrap text-slate-700">
                                {r.tuj}
                              </td>
                              <td className="py-1 px-1 text-right whitespace-nowrap tabular-nums">
                                {r.coly}
                              </td>
                              <td className="py-1 px-1 text-right whitespace-nowrap tabular-nums">
                                {r.kg}
                              </td>
                              <td className="py-1 px-1 text-right whitespace-nowrap tabular-nums">
                                {r.m3}
                              </td>
                              <td className="py-1 px-1.5 text-right whitespace-nowrap tabular-nums text-slate-700">
                                {fmtRp(r.tunai)}
                              </td>
                              <td className="py-1 px-1.5 text-right whitespace-nowrap tabular-nums font-bold text-sky-950">
                                {fmtRp(r.tujuan)}
                              </td>
                              <td className="py-1 px-1.5 text-right whitespace-nowrap tabular-nums text-slate-700">
                                {fmtRp(r.va)}
                              </td>
                              <td
                                title={displayKet}
                                className="py-1 px-1.5 max-w-[110px] truncate text-amber-700 font-medium"
                              >
                                {displayKet || '-'}
                              </td>
                              <td className="py-1 px-1.5 text-center whitespace-nowrap">
                                <button
                                  onClick={() =>
                                    setEditManifesItem({
                                      ...r,
                                      ket: displayKet,
                                    })
                                  }
                                  className="px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded text-[10px] font-bold"
                                >
                                  ✏️ Edit
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ==================== 2. DISTRIBUSI & AMBIL GUDANG ==================== */}
          {activeMenu === 'distribusi' && (
            <div className="h-[calc(100vh-1.25rem)] overflow-hidden flex flex-col space-y-2.5">
              {/* FORM SMART PASTE SURAT JALAN DISTRIBUSI */}
              {openPasteDist && (
                <div className="bg-white rounded-xl border border-sky-200 shadow-sm p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-xs text-sky-950">
                      🚚 Input / Paste Surat Jalan Distribusi — {activeCabang}
                    </h2>
                    <button
                      onClick={() => setOpenPasteDist(false)}
                      className="text-rose-600 font-bold hover:underline"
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
                    Urutan 16 kolom Excel: <code>TANGGAL | RESI | PENGIRIM | PENERIMA | TUJUAN | KOLI | MUAT | TUNAI | TUJUAN (COD) | VA | PENERIMA AKTUAL | LEAD TIME | AREA | BAYAR | LAIN-LAIN | KETERANGAN</code>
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
                    <div className="overflow-auto max-h-44 border border-slate-200 rounded-lg">
                      <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                        <thead className="bg-slate-800 text-white sticky top-0">
                          <tr>
                            <th className="p-1.5 text-center">Brs</th>
                            <th className="p-1.5 text-left">Status Validasi</th>
                            <th className="p-1.5 text-left">Tgl Masuk</th>
                            <th className="p-1.5 text-left">Tgl Kirim</th>
                            <th className="p-1.5 text-left">No. Resi</th>
                            <th className="p-1.5 text-left">Penerima Aktual</th>
                            <th className="p-1.5 text-right">Tujuan COD</th>
                            <th className="p-1.5 text-center">Metode Bayar</th>
                            <th className="p-1.5 text-right">Lain2</th>
                            <th className="p-1.5 text-left">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {parsedDist.map((p) => (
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
                              <td className="p-1">{p.penerimaAktual || '-'}</td>
                              <td className="p-1 text-right">{p.tujuanNom}</td>
                              <td className="p-1 text-center font-extrabold">{p.bayar || '-'}</td>
                              <td className="p-1 text-right">
                                <input
                                  type="text"
                                  value={p.lainLain}
                                  onChange={(e) =>
                                    setDistOverrides((prev) => ({
                                      ...prev,
                                      [p.rowNum - 1]: {
                                        ...prev[p.rowNum - 1],
                                        lainLain: e.target.value,
                                      },
                                    }))
                                  }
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
                              <td className="p-1">
                                <input
                                  type="text"
                                  value={p.ketDist}
                                  onChange={(e) =>
                                    setDistOverrides((prev) => ({
                                      ...prev,
                                      [p.rowNum - 1]: {
                                        ...prev[p.rowNum - 1],
                                        ketDist: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Ket / parkir / tip..."
                                  className="w-36 px-1.5 py-0.5 border border-slate-300 rounded bg-white text-slate-800 focus:outline-none focus:border-sky-600"
                                />
                              </td>
                            </tr>
                          ))}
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
                      ) : distErrorCount > 0 ? (
                        <span className="text-rose-600">
                          🔒 Terkunci: Ada {distErrorCount} baris bermasalah / metode bayar kosong!
                        </span>
                      ) : (
                        <span className="text-emerald-700">
                          ✅ Siap simpan {parsedDist.length} resi (1 Surat Jalan)
                        </span>
                      )}
                    </div>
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
                  </div>
                </div>
              )}

              {/* HEADER SUB-MENU DISTRIBUSI */}
              <div className="bg-white rounded-xl border border-sky-200 shadow-sm p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setDistSubTab('setoran')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition ${
                      distSubTab === 'setoran'
                        ? 'bg-sky-800 text-white shadow-xs'
                        : 'bg-sky-50 text-sky-900 hover:bg-sky-100'
                    }`}
                  >
                    💵 Rekap Setoran &amp; Surat Jalan ({filteredSuratList.length})
                  </button>
                  <button
                    onClick={() => setDistSubTab('realisasi')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition ${
                      distSubTab === 'realisasi'
                        ? 'bg-sky-800 text-white shadow-xs'
                        : 'bg-sky-50 text-sky-900 hover:bg-sky-100'
                    }`}
                  >
                    ✅ Data Barang Terdistribusi ({distMeta.summary.totalResi} Resi)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {CabangSelectorCompact}  {/* <--- TARUH DI SINI */}
                  <button
                    onClick={() => setOpenPasteDist((v) => !v)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px]"
                  >
                    {openPasteDist ? '✕ Tutup Form Paste' : '🚚 + Input / Paste Distribusi'}
                  </button>
                  <button
                    onClick={() => setOpenModalAg(true)}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px]"
                  >
                    🏢 + Ambil Gudang (AG)
                  </button>
                  <button
                    onClick={loadDistribusi}
                    className="bg-sky-700 hover:bg-sky-800 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px]"
                  >
                    🔄 Muat Ulang
                  </button>
                </div>
              </div>

              {/* SUB-MENU 1: REKAP SETORAN & SURAT JALAN */}
              {distSubTab === 'setoran' && (
                <div className="bg-white rounded-xl border border-sky-200 shadow-sm p-2.5 space-y-3 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-extrabold text-xs text-sky-950">
                      💵 Rekap Setoran Harian (Per Tanggal &amp; Sopir / AG) — {activeCabang}
                    </h2>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={filterTglSetoran}
                        onChange={(e) => setFilterTglSetoran(e.target.value)}
                        className="px-2 py-1 border border-slate-300 rounded-lg font-semibold text-[11px]"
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
                        className="px-2 py-1 border border-slate-300 rounded-lg font-semibold text-[11px]"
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

                  {/* TABEL RINGKASAN SOPIR / AG */}
                  <div className="overflow-auto max-h-52 border border-slate-200 rounded-lg">
                    <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                      <thead className="bg-sky-800 text-white sticky top-0">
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
                              <td className="py-1 px-2 text-right tabular-nums">
                                {fmtRp(sp.lainLain)}
                              </td>
                              <td className="py-1 px-2 text-right font-extrabold text-sky-950 bg-sky-50 tabular-nums">
                                {fmtRp(sp.netSetoran)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* TABEL RINCIAN PER SURAT JALAN (DENGAN TOMBOL EDIT RESI DI DALAMNYA) */}
                  <div>
                    <p className="font-bold text-slate-700 mb-1.5 text-[11px]">
                      📄 Rincian Per Surat Distribusi (Klik &quot;Lihat Resi&quot; untuk koreksi/edit resi di dalam surat jalan):
                    </p>
                    <div className="overflow-auto max-h-[calc(100vh-310px)] border border-slate-200 rounded-lg">
                      <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                        <thead className="bg-sky-800 text-white sticky top-0">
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
                                  <td className="py-1 px-2 text-right tabular-nums">
                                    {fmtRp(s.lainLain)}
                                  </td>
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
                                      className="px-2 py-0.5 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 rounded font-bold text-[10px]"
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
                                                  bayar: ['LUNAS', 'TAGIHAN', 'TRANSFER'].includes((r.bayar || '').toUpperCase())
                                                    ? r.bayar.toUpperCase()
                                                    : 'LUNAS',
                                                })
                                              }
                                              className="px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-bold text-[10px]"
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
                </div>
              )}

              {/* SUB-MENU 2: DATA BARANG SUDAH TERDISTRIBUSI (FILTER RENTANG TANGGAL + CARI + PAGINASI) */}
              {distSubTab === 'realisasi' && (() => {
                const { summary: dSum, pagination: dPag } = distMeta;
                const showTableRows = dPag.hasActiveFilter;

                return (
                  <div className="bg-white rounded-xl border border-sky-200 shadow-sm p-2.5 flex-1 flex flex-col min-h-0">
                    {/* Header & Bar Filter Rentang Tanggal + Pencarian */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
                      <h2 className="font-extrabold text-xs text-sky-950">
                        ✅ Data Barang Sudah Terdistribusi — {activeCabang} ({dSum.totalResi.toLocaleString('id-ID')} Resi)
                      </h2>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-lg px-2 py-0.5">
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
                          className="px-2.5 py-1 text-[11px] border border-slate-300 rounded-lg w-56 focus:outline-none focus:border-sky-600"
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
                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[10px] cursor-pointer"
                          >
                            ✕ Reset
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Kartu Ringkasan Totalan Data Barang Terdistribusi */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] mb-2 shrink-0">
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">
                          {showTableRows ? 'Terdistribusi (Hasil Filter)' : 'Total Terdistribusi'}
                        </div>
                        <div className="font-extrabold text-slate-900 text-xs">
                          {dSum.totalResi.toLocaleString('id-ID')} Resi / {dSum.totalColy.toLocaleString('id-ID')} Coly
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-sky-50 border border-sky-200">
                        <div className="text-sky-700">Total Berat &amp; Kubikasi</div>
                        <div className="font-extrabold text-sky-900 text-xs">
                          {Number(dSum.totalKg || 0).toLocaleString('id-ID')} Kg •{' '}
                          {Number(dSum.totalM3 || 0).toLocaleString('id-ID')} M3
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-teal-50 border border-teal-200">
                        <div className="text-teal-700 font-semibold">Total Omset Terdistribusi</div>
                        <div className="font-black text-teal-950 text-xs">
                          {fmtRp(
                            dSum.totalOmset ||
                              Number(dSum.totalTunai || 0) +
                                Number(dSum.tujuanLunas || 0) +
                                Number(dSum.tujuanTagihan || 0) +
                                Number(dSum.tujuanTransfer || 0) +
                                Number(dSum.totalVa || 0)
                          )}
                        </div>
                        <div className="text-[10px] text-teal-800 font-semibold mt-0.5">
                          Transfer: {fmtRp(dSum.tujuanTransfer || 0)} • VA: {fmtRp(dSum.totalVa || 0)}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                        <div className="text-emerald-700">Tujuan (LUNAS)</div>
                        <div className="font-extrabold text-emerald-900 text-xs">{fmtRp(dSum.tujuanLunas)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                        <div className="text-amber-700">Tujuan (TAGIHAN)</div>
                        <div className="font-extrabold text-amber-900 text-xs">{fmtRp(dSum.tujuanTagihan)}</div>
                      </div>
                    </div>

                    {/* Area Konten: Panduan Filter Awal atau Tabel Realisasi */}
                    {!showTableRows ? (
                      <div className="flex-1 flex flex-col items-center justify-center border border-dashed border-sky-300 rounded-xl bg-sky-50/40 p-6 text-center">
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
                        <div className="overflow-auto flex-1 min-h-0 border border-slate-200 rounded-lg">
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
                                            bayar: ['LUNAS', 'TAGIHAN', 'TRANSFER'].includes((r.bayar || '').toUpperCase())
                                              ? r.bayar.toUpperCase()
                                              : 'LUNAS',
                                          })
                                        }
                                        className="px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded text-[10px] font-bold"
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

                        {/* Bar Paginasi Distribusi */}
                        <div className="mt-2 pt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                          <div className="text-slate-600">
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
                              className="px-2 py-1 border border-slate-300 rounded bg-white font-bold text-slate-700"
                            >
                              <option value={50}>50 / hal</option>
                              <option value={100}>100 / hal</option>
                              <option value={200}>200 / hal</option>
                            </select>

                            <button
                              type="button"
                              disabled={dPag.page <= 1}
                              onClick={() => setDistPage((p) => Math.max(1, p - 1))}
                              className="px-2.5 py-1 border border-slate-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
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
                              className="px-2.5 py-1 border border-slate-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
                            >
                              Berikutnya ›
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ==================== 3. BARANG KIRIM (RENTANG TANGGAL + PAGINASI) ==================== */}
          {activeMenu === 'kirim' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 h-[calc(100vh-1.25rem)] overflow-hidden flex flex-col space-y-2.5">
              {/* Header & Filter Rentang Tanggal + Pencarian */}
              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                <h2 className="font-extrabold text-sm text-blue-950">
                  📤 Data Barang Kirim — {activeCabang} ({Number(kirimSummary.totalResi || 0).toLocaleString('id-ID')} Resi)
                </h2>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {CabangSelectorCompact}

                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1">
                    <span className="text-slate-500 font-semibold">Dari:</span>
                    <input
                      type="date"
                      value={kirimStartDate}
                      onChange={(e) => {
                        setKirimStartDate(e.target.value);
                        setKirimPage(1);
                      }}
                      className="bg-transparent font-bold text-slate-800 focus:outline-none"
                    />
                    <span className="text-slate-400">s/d</span>
                    <input
                      type="date"
                      value={kirimEndDate}
                      onChange={(e) => {
                        setKirimEndDate(e.target.value);
                        setKirimPage(1);
                      }}
                      className="bg-transparent font-bold text-slate-800 focus:outline-none"
                    />
                  </div>

                  <input
                    type="text"
                    value={kirimSearch}
                    onChange={(e) => {
                      setKirimSearch(e.target.value);
                      setKirimPage(1);
                    }}
                    placeholder="Cari resi / pengirim / penerima / tujuan..."
                    className="px-2.5 py-1 border border-slate-300 rounded-lg w-52 focus:outline-none focus:border-blue-700"
                  />

                  {(kirimStartDate || kirimEndDate || kirimSearch) && (
                    <button
                      type="button"
                      onClick={() => {
                        setKirimStartDate('');
                        setKirimEndDate('');
                        setKirimSearch('');
                        setKirimPage(1);
                      }}
                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[10px] cursor-pointer"
                    >
                      ✕ Reset
                    </button>
                  )}

                  <button
                    onClick={() => setOpenPasteKirim((v) => !v)}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                  >
                    {openPasteKirim ? '✕ Tutup Form Paste' : '📤 + Input / Paste'}
                  </button>
                  <button
                    onClick={loadKirim}
                    className="bg-blue-800 hover:bg-blue-900 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                  >
                    🔄 Muat Ulang
                  </button>
                </div>
              </div>

              {/* Kartu Ringkasan Total Barang Kirim Tersimpan (7 Kartu) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-[11px] shrink-0">
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Total Resi / Coly</div>
                  <div className="font-extrabold text-slate-900 text-xs mt-0.5">
                    {Number(kirimSummary.totalResi || 0).toLocaleString('id-ID')} Resi /{' '}
                    {Number(kirimSummary.totalColy || 0).toLocaleString('id-ID')} Coly
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {Number(kirimSummary.totalKg || 0).toLocaleString('id-ID')} Kg •{' '}
                    {Number(kirimSummary.totalM3 || 0).toLocaleString('id-ID')} M3
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-teal-50 border border-teal-200">
                  <div className="text-teal-700 font-semibold">Total Omset Kirim</div>
                  <div className="font-black text-teal-950 text-xs mt-0.5">
                    {fmtRp(
                      kirimSummary.totalOmsetKirim ??
                        Number(kirimSummary.totalTunaiLunas || 0) +
                          Number(kirimSummary.totalTunaiTagihan || 0) +
                          Number(kirimSummary.totalTunaiTransfer || 0) +
                          Number(kirimSummary.totalTujuan || 0) +
                          Number(kirimSummary.totalVa || 0)
                    )}
                  </div>
                  <div className="text-[10px] text-teal-700 mt-0.5">Tunai + Tujuan + VA</div>
                </div>
                <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-emerald-700">Tunai (LUNAS)</div>
                  <div className="font-extrabold text-emerald-900 text-xs mt-0.5">
                    {fmtRp(kirimSummary.totalTunaiLunas)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                  <div className="text-amber-700">Tunai (TAGIHAN)</div>
                  <div className="font-extrabold text-amber-900 text-xs mt-0.5">
                    {fmtRp(kirimSummary.totalTunaiTagihan)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-sky-50 border border-sky-200">
                  <div className="text-sky-700">Tunai (TRANSFER)</div>
                  <div className="font-extrabold text-sky-900 text-xs mt-0.5">
                    {fmtRp(kirimSummary.totalTunaiTransfer)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-purple-50 border border-purple-200">
                  <div className="text-purple-700">Bayar Tujuan (COD)</div>
                  <div className="font-extrabold text-purple-900 text-xs mt-0.5">
                    {fmtRp(kirimSummary.totalTujuan)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-indigo-50 border border-indigo-200">
                  <div className="text-indigo-700">Bayar VA</div>
                  <div className="font-extrabold text-indigo-900 text-xs mt-0.5">
                    {fmtRp(kirimSummary.totalVa)}
                  </div>
                </div>
              </div>

              {openPasteKirim && (
                <div className="p-3 bg-slate-50 border border-slate-300 rounded-lg space-y-2 shrink-0">
                  <p className="text-[11px] text-slate-600">
                    Urutan 14 kolom Excel: <code>Tgl Brg | Tgl Brkt | Pengirim | No Resi | Penerima | Tujuan | Partai | Kg | M3 | Tunai | Tujuan Nom | VA | Bayar | Ket</code>
                  </p>
                  <textarea
                    rows={5}
                    value={rawPasteKirim}
                    onChange={(e) => {
                      setRawPasteKirim(e.target.value);
                      setKirimOverrides({});
                    }}
                    placeholder="Tempel (Ctrl+V) baris barang kirim dari Excel di sini..."
                    className="w-full p-2 border border-slate-300 rounded font-mono text-[11px] bg-white"
                  />

                  {parsedKirim.length > 0 && (() => {
                    const invalidKirimCount = parsedKirim.filter((p) => !p.isValid).length;
                    const hasInvalidKirim = invalidKirimCount > 0;
                    const sumPartai = parsedKirim.reduce((s, p) => s + parseNum(p.partai), 0);
                    const sumTunai = parsedKirim.reduce((s, p) => s + parseNum(p.tunai), 0);
                    const sumTujuan = parsedKirim.reduce((s, p) => s + parseNum(p.tujuanNom), 0);
                    const sumVa = parsedKirim.reduce((s, p) => s + parseNum(p.va), 0);

                    return (
                      <div className="space-y-2 pt-1">
                        <div className="flex flex-wrap items-center gap-3 px-3 py-2 bg-sky-100/80 border border-sky-300 rounded text-[11px] text-slate-800">
                          <span className="font-extrabold text-sky-950">📊 Kroscek Hasil Paste:</span>
                          <span>Total Resi: <b>{parsedKirim.length}</b></span>
                          <span>Partai: <b>{sumPartai}</b></span>
                          <span>Tunai: <b className="text-emerald-800">{fmtRp(sumTunai)}</b></span>
                          <span>Tujuan: <b className="text-purple-800">{fmtRp(sumTujuan)}</b></span>
                          <span>VA: <b className="text-indigo-800">{fmtRp(sumVa)}</b></span>
                        </div>

                        <div className="max-h-72 overflow-auto border border-slate-300 rounded bg-white">
                          <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                            <thead className="bg-slate-800 text-white sticky top-0 z-10">
                              <tr>
                                <th className="p-1.5 text-center">Brs</th>
                                <th className="p-1.5 text-left">Status Validasi</th>
                                <th className="p-1.5 text-left">Tgl Brg</th>
                                <th className="p-1.5 text-left">No. Resi</th>
                                <th className="p-1.5 text-left">Pengirim</th>
                                <th className="p-1.5 text-left">Penerima</th>
                                <th className="p-1.5 text-center">Tujuan</th>
                                <th className="p-1.5 text-center">Coly</th>
                                <th className="p-1.5 text-right">Kg</th>
                                <th className="p-1.5 text-right">M3</th>
                                <th className="p-1.5 text-right">Tunai</th>
                                <th className="p-1.5 text-right">Tujuan</th>
                                <th className="p-1.5 text-right">VA</th>
                                <th className="p-1.5 text-center">Bayar (Wajib Tunai)</th>
                                <th className="p-1.5 text-left">Keterangan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {parsedKirim.map((p) => (
                                <tr
                                  key={p.rowNum}
                                  className={p.isValid ? 'bg-white hover:bg-slate-50' : 'bg-rose-50 text-rose-900'}
                                >
                                  <td className="p-1 text-center font-bold">{p.rowNum}</td>
                                  <td className="p-1 font-bold">
                                    {p.isValid ? (
                                      <span className="text-emerald-700">✅ SIAP</span>
                                    ) : (
                                      <span className="text-rose-700">❌ {p.errorMsg}</span>
                                    )}
                                  </td>
                                  <td className="p-1">{p.tglBrg || '-'}</td>
                                  <td className="p-1 font-bold text-blue-900">{p.resi || '-'}</td>
                                  <td className="p-1">{p.pengirim || '-'}</td>
                                  <td className="p-1">{p.penerima || '-'}</td>
                                  <td className="p-1 text-center font-semibold">{p.tujuan || '-'}</td>
                                  <td className="p-1 text-center">{p.partai}</td>
                                  <td className="p-1 text-right">{p.kg}</td>
                                  <td className="p-1 text-right">{p.m3}</td>
                                  <td className="p-1 text-right font-semibold">{p.tunai}</td>
                                  <td className="p-1 text-right">{p.tujuanNom}</td>
                                  <td className="p-1 text-right">{p.va}</td>
                                  <td className="p-1 text-center">
                                    <select
                                      value={p.bayar}
                                      onChange={(e) =>
                                        setKirimOverrides((prev) => ({
                                          ...prev,
                                          [p.rowNum - 1]: {
                                            ...prev[p.rowNum - 1],
                                            bayar: e.target.value,
                                          },
                                        }))
                                      }
                                      className={`px-1 py-0.5 border rounded text-[11px] font-bold focus:outline-none ${
                                        p.numTunai > 0 && !p.bayar
                                          ? 'border-rose-500 bg-rose-100 text-rose-900'
                                          : 'border-slate-300 bg-white text-slate-800'
                                      }`}
                                    >
                                      <option value="">{p.numTunai > 0 ? '-- WAJIB --' : '-'}</option>
                                      <option value="LUNAS">LUNAS</option>
                                      <option value="TAGIHAN">TAGIHAN</option>
                                      <option value="TRANSFER">TRANSFER</option>
                                    </select>
                                  </td>
                                  <td className="p-1">
                                    <input
                                      type="text"
                                      value={p.ket}
                                      onChange={(e) =>
                                        setKirimOverrides((prev) => ({
                                          ...prev,
                                          [p.rowNum - 1]: {
                                            ...prev[p.rowNum - 1],
                                            ket: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="Keterangan..."
                                      className="w-32 px-1.5 py-0.5 border border-slate-300 rounded bg-white text-slate-800 focus:outline-none focus:border-sky-600"
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex flex-wrap justify-between items-center gap-2 pt-1">
                          <div className="text-xs font-bold">
                            {hasInvalidKirim ? (
                              <span className="text-rose-700">
                                ⛔ Ditemukan {invalidKirimCount} baris belum valid/dobel. Perbaiki dulu sebelum menyimpan.
                              </span>
                            ) : (
                              <span className="text-emerald-700">
                                ✅ Siap simpan {parsedKirim.length} resi Barang Kirim
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={hasInvalidKirim || loadingKirim}
                            onClick={simpanKirim}
                            className={`text-white font-bold px-4 py-1.5 rounded text-xs shadow ${
                              hasInvalidKirim || loadingKirim
                                ? 'bg-slate-400 cursor-not-allowed'
                                : 'bg-emerald-700 hover:bg-emerald-800'
                            }`}
                          >
                            {loadingKirim
                              ? 'Menyimpan...'
                              : hasInvalidKirim
                              ? '🔒 Tombol Simpan Terkunci'
                              : `💾 Simpan Barang Kirim (${parsedKirim.length} Resi)`}
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Tabel Data Barang Kirim Tersimpan */}
              <div className="overflow-auto flex-1 min-h-0 w-full border border-slate-200 rounded-lg">
                <table className="w-full text-[11px] leading-tight border-collapse whitespace-nowrap">
                  <thead className="bg-blue-950 text-white sticky top-0 z-10">
                    <tr>
                      <th className="py-1.5 px-1.5 text-left">Tgl Barang</th>
                      <th className="py-1.5 px-1.5 text-left">No. Resi</th>
                      <th className="py-1.5 px-1.5 text-left max-w-[130px]">Pengirim</th>
                      <th className="py-1.5 px-1.5 text-left max-w-[140px]">Penerima</th>
                      <th className="py-1.5 px-1 text-center">Tjn</th>
                      <th className="py-1.5 px-1 text-center">Coly</th>
                      <th className="py-1.5 px-1 text-right">Kg</th>
                      <th className="py-1.5 px-1 text-right">M3</th>
                      <th className="py-1.5 px-1.5 text-right bg-teal-900/70">Fee Kirim</th>
                      <th className="py-1.5 px-1.5 text-right">Tunai</th>
                      <th className="py-1.5 px-1.5 text-right">Tujuan</th>
                      <th className="py-1.5 px-1.5 text-right">VA</th>
                      <th className="py-1.5 px-1 text-center">Bayar</th>
                      <th className="py-1.5 px-1.5 text-left max-w-[110px]">Ket</th>
                      <th className="py-1.5 px-1 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {loadingKirim ? (
                      <tr>
                        <td colSpan={15} className="p-4 text-center text-slate-500">
                          Memuat data barang kirim...
                        </td>
                      </tr>
                    ) : kirimRows.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="p-4 text-center text-slate-500">
                          Belum ada data barang kirim pada filter tersebut.
                        </td>
                      </tr>
                    ) : (
                      kirimRows.map((r) => {
                        const ketText = r.keterangan || r.ket || '-';
                        return (
                          <tr key={r.id} className="hover:bg-sky-50/70">
                            <td className="py-1 px-1.5 font-medium">{r.tglBarang || r.tglBerangkat || '-'}</td>
                            <td className="py-1 px-1.5 font-bold text-blue-900">{r.resi}</td>
                            <td title={r.pengirim} className="py-1 px-1.5 max-w-[130px] truncate">
                              {r.pengirim}
                            </td>
                            <td title={r.penerima} className="py-1 px-1.5 max-w-[140px] truncate">
                              {r.penerima}
                            </td>
                            <td className="py-1 px-1 text-center font-semibold">{r.tujuan}</td>
                            <td className="py-1 px-1 text-center">{r.coly ?? r.partai}</td>
                            <td className="py-1 px-1 text-right">{r.kg}</td>
                            <td className="py-1 px-1 text-right">{r.m3}</td>
                            <td className="py-1 px-1.5 text-right font-bold text-teal-800 bg-teal-50/40">
                              {fmtRp(
                                r.feeKirim ??
                                  Math.round(((Number(r.kg) || 0) + (Number(r.m3) || 0) * 250) * 2350 * 0.15)
                              )}
                            </td>
                            <td className="py-1 px-1.5 text-right font-semibold">{fmtRp(r.tunai)}</td>
                            <td className="py-1 px-1.5 text-right">{fmtRp(r.tujuanNom)}</td>
                            <td className="py-1 px-1.5 text-right">{fmtRp(r.va)}</td>
                            <td className="py-1 px-1 text-center">
                              {r.bayar ? (
                                <span
                                  className={`px-1 py-0.5 rounded text-[9px] font-bold ${
                                    r.bayar === 'LUNAS'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : r.bayar === 'TAGIHAN'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-sky-100 text-sky-800'
                                  }`}
                                >
                                  {r.bayar}
                                </span>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td title={ketText} className="py-1 px-1.5 max-w-[110px] truncate text-slate-600">
                              {ketText}
                            </td>
                            <td className="py-1 px-1 text-center">
                              <button
                                type="button"
                                onClick={() => setEditKirimItem({ ...r })}
                                className="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[10px]"
                              >
                                ✏️ Edit
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bar Paginasi Barang Kirim */}
              <div className="pt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                <div className="text-slate-600">
                  Menampilkan{' '}
                  <b>
                    {kirimPagination.totalRows === 0
                      ? 0
                      : (kirimPagination.page - 1) * kirimPagination.pageSize + 1}
                    –{Math.min(kirimPagination.page * kirimPagination.pageSize, kirimPagination.totalRows)}
                  </b>{' '}
                  dari <b>{kirimPagination.totalRows.toLocaleString('id-ID')}</b> resi
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={kirimPageSize}
                    onChange={(e) => {
                      setKirimPageSize(Number(e.target.value));
                      setKirimPage(1);
                    }}
                    className="px-2 py-1 border border-slate-300 rounded bg-white font-bold text-slate-700"
                  >
                    <option value={50}>50 / hal</option>
                    <option value={100}>100 / hal</option>
                    <option value={200}>200 / hal</option>
                  </select>

                  <button
                    type="button"
                    disabled={kirimPagination.page <= 1}
                    onClick={() => setKirimPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 border border-slate-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
                  >
                    ‹ Sebelumnya
                  </button>
                  <span className="font-bold text-slate-800">
                    Hal {kirimPagination.page} / {kirimPagination.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={kirimPagination.page >= kirimPagination.totalPages}
                    onClick={() => setKirimPage((p) => Math.min(kirimPagination.totalPages, p + 1))}
                    className="px-2.5 py-1 border border-slate-300 rounded bg-white hover:bg-slate-50 disabled:opacity-40 font-bold cursor-pointer"
                  >
                    Berikutnya ›
                  </button>
                </div>
              </div>
            </div>
          )}
          
          {/* ==================== 4. TAGIHAN CUSTOMER ==================== */}
          {activeMenu === 'tagihan' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 space-y-2.5 flex-1 flex flex-col min-h-0">
              {/* BARIS 1: JUDUL HALAMAN & KONTROL FILTER */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="font-extrabold text-sm text-slate-800 truncate">
                    🧾 Piutang &amp; Tagihan Customer — {activeCabang}
                  </h2>
                  <span className="hidden xl:inline text-[11px] text-slate-500">
                    • Monitoring pelunasan tagihan distribusi &amp; barang kirim
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {CabangSelectorCompact}
                  <input
                    type="text"
                    value={searchTagihan}
                    onChange={(e) => setSearchTagihan(e.target.value)}
                    placeholder="Cari resi / nama customer..."
                    className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs w-44 sm:w-52"
                  />
                  <select
                    value={filterStatusTagihan}
                    onChange={(e) => setFilterStatusTagihan(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded-lg font-bold text-xs bg-white"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="BELUM LUNAS">BELUM LUNAS</option>
                    <option value="LUNAS">SUDAH LUNAS</option>
                  </select>
                  <button
                    type="button"
                    onClick={loadTagihan}
                    className="px-3 py-1 bg-blue-800 hover:bg-blue-900 text-white font-bold rounded-lg text-xs transition cursor-pointer"
                  >
                    🔄 Refresh
                  </button>
                </div>
              </div>

              {/* BARIS 2: 3 KARTU RINGKASAN MENYATU DI DALAM PANEL */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-sky-50/70 px-3 py-2 rounded-lg border border-sky-200/90 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
                      Tagihan Distribusi (Belum Lunas)
                    </p>
                    <p className="text-lg font-black text-sky-800 leading-tight mt-0.5 tabular-nums">
                      {fmtRp(tagihanData.summary.tagihanDistribusiBelumLunas)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {tagihanData.distribusiRows.filter((r) => r.status !== 'LUNAS').length} resi belum lunas
                    </p>
                  </div>
                  <span className="text-xl opacity-80">🚚</span>
                </div>

                <div className="bg-indigo-50/70 px-3 py-2 rounded-lg border border-indigo-200/90 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
                      Tagihan Barang Kirim (Belum Lunas)
                    </p>
                    <p className="text-lg font-black text-indigo-800 leading-tight mt-0.5 tabular-nums">
                      {fmtRp(tagihanData.summary.tagihanKirimBelumLunas)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {tagihanData.kirimRows.filter((r) => r.status !== 'LUNAS').length} resi belum lunas
                    </p>
                  </div>
                  <span className="text-xl opacity-80">📤</span>
                </div>

                <div className="bg-amber-50/80 px-3 py-2 rounded-lg border border-amber-300/90 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
                      Total Piutang Belum Lunas
                    </p>
                    <p className="text-lg font-black text-amber-700 leading-tight mt-0.5 tabular-nums">
                      {fmtRp(tagihanData.summary.totalTagihanBelumLunas)}
                    </p>
                    <p className="text-[10px] font-bold text-emerald-700">
                      Sudah Lunas: {fmtRp(tagihanData.summary.totalSudahLunas)}
                    </p>
                  </div>
                  <span className="text-xl opacity-80">💰</span>
                </div>
              </div>

              {/* BARIS 3: SUB-TAB SWITCHER */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTagihanSubTab('DISTRIBUSI')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition cursor-pointer ${
                      tagihanSubTab === 'DISTRIBUSI'
                        ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    🚚 Tagihan Distribusi ({filteredTagihanDistribusi.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTagihanSubTab('KIRIM')}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs border transition cursor-pointer ${
                      tagihanSubTab === 'KIRIM'
                        ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    📤 Tagihan Barang Kirim ({filteredTagihanKirim.length})
                  </button>
                </div>

                <span className="text-[11px] text-slate-500">
                  Menampilkan{' '}
                  <strong className="text-slate-800">
                    {tagihanSubTab === 'DISTRIBUSI'
                      ? filteredTagihanDistribusi.length
                      : filteredTagihanKirim.length}
                  </strong>{' '}
                  data tagihan
                </span>
              </div>

              {/* BARIS 4: TABEL UTAMA (TINGGI MAKSIMAL MENGISI LAYAR) */}
              {tagihanSubTab === 'DISTRIBUSI' && (
                <div className="overflow-auto max-h-[calc(100vh-195px)] flex-1 min-h-0 border border-slate-200 rounded-lg">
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
                          <tr key={`dist-${t.resi}`} className="hover:bg-sky-50/60">
                            <td className="py-1.5 px-2">{t.tanggal}</td>
                            <td className="py-1.5 px-2 font-bold text-blue-900">{t.resi}</td>
                            <td className="py-1.5 px-2 font-semibold">{t.customer}</td>
                            <td className="py-1.5 px-2">{t.sopir}</td>
                            <td className="py-1.5 px-2 text-right font-bold tabular-nums">
                              {fmtRp(t.nominalTagihan)}
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <span
                                className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                  t.status === 'LUNAS'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {t.status}
                              </span>
                            </td>
                            <td className="py-1.5 px-2">
                              {t.status === 'LUNAS'
                                ? `${t.tglLunas} (${t.metodeBayar} - ${fmtRp(t.nominalBayar)})`
                                : '-'}
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              {t.status !== 'LUNAS' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalLunasItem(t);
                                    setLunasNominal(String(t.nominalTagihan));
                                    setLunasMetode('TRANSFER');
                                    setLunasKet('');
                                  }}
                                  className="px-2.5 py-0.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded text-[10px] cursor-pointer"
                                >
                                  ✓ Lunasi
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

              {tagihanSubTab === 'KIRIM' && (
                <div className="overflow-auto max-h-[calc(100vh-195px)] flex-1 min-h-0 border border-slate-200 rounded-lg">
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
                          <tr key={`kirim-${t.resi}`} className="hover:bg-sky-50/60">
                            <td className="py-1.5 px-2">{t.tanggal}</td>
                            <td className="py-1.5 px-2 font-bold text-blue-900">{t.resi}</td>
                            <td className="py-1.5 px-2 font-semibold">{t.customer}</td>
                            <td className="py-1.5 px-2">{t.sopir}</td>
                            <td className="py-1.5 px-2 text-right font-bold tabular-nums">
                              {fmtRp(t.nominalTagihan)}
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <span
                                className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                  t.status === 'LUNAS'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {t.status}
                              </span>
                            </td>
                            <td className="py-1.5 px-2">
                              {t.status === 'LUNAS'
                                ? `${t.tglLunas} (${t.metodeBayar} - ${fmtRp(t.nominalBayar)})`
                                : '-'}
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              {t.status !== 'LUNAS' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalLunasItem(t);
                                    setLunasNominal(String(t.nominalTagihan));
                                    setLunasMetode('TRANSFER');
                                    setLunasKet('');
                                  }}
                                  className="px-2.5 py-0.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded text-[10px] cursor-pointer"
                                >
                                  ✓ Lunasi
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
          )}

          {/* ==================== 5. KAS GUDANG & REKAP HARIAN ==================== */}
          {activeMenu === 'kas' && (() => {
            const fmtDash = (val: unknown) => {
              const n = Number(val || 0);
              return n === 0 ? '-' : n.toLocaleString('id-ID');
            };
            const rt = kasData.recapTotals || {};

            // Helper normalisasi format tanggal ke YYYY-MM-DD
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

            // Hitung pengeluaran kas keluar per tanggal dari kasData.rows
            const keluarByDate: Record<string, number> = {};
            (kasData.rows || []).forEach((k: any) => {
              if (String(k.jenis || '').toUpperCase() === 'KELUAR') {
                const isoKey = toIsoDate(k.tanggal);
                if (isoKey) {
                  keluarByDate[isoKey] = (keluarByDate[isoKey] || 0) + Number(k.nominal || 0);
                }
              }
            });

            // Hitung saldo sistem berjalan per tanggal (untuk pembanding selisih)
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

              // Cek apakah admin sudah mengisi & menyimpan saldo aktual untuk tanggal ini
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
              <div className="space-y-3">
                {/* PANEL TERPADU: STICKY HEADER RAMPING + SALDO & TABEL */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-clip">
                  {/* BARIS 1: STICKY HEADER (HANYA 1 BARIS RAMPING) */}
                  <div className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur border-b border-slate-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-extrabold text-sm text-blue-950">
                        💰 Kas Gudang &amp; Rekap Setoran Harian — {activeCabang}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CabangSelectorCompact}
                      <label className="text-[11px] font-bold text-slate-600 ml-1">Periode:</label>
                      <input
                        type="month"
                        value={kasBulan}
                        onChange={(e) => setKasBulan(e.target.value)}
                        className="px-2.5 py-1 border border-slate-300 bg-white rounded-lg text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={loadKas}
                        className="px-3 py-1 bg-blue-800 hover:bg-blue-900 text-white font-bold rounded-lg text-xs cursor-pointer"
                      >
                        🔄 Muat Ulang
                      </button>
                    </div>
                  </div>

                  {/* ISI KONTEN (IKUT TERGULUNG SAAT SCROLL) */}
                  <div className="p-3 space-y-2.5">
                    {/* 3 KARTU SALDO (SALDO CASH SISTEM, INPUT & SIMPAN SALDO AKTUAL CASH, SALDO REKENING) */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                      {/* 1. Saldo Cash Sistem */}
                      <div className="lg:col-span-4 bg-gradient-to-r from-blue-950 via-blue-900 to-sky-900 text-white px-3.5 py-2.5 rounded-lg border border-blue-800 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-extrabold tracking-wide text-sky-200 uppercase">
                            💵 Saldo Cash Sistem
                          </span>
                          <p className="text-[10px] text-blue-200/85 mt-0.5">
                            Masuk Cash − (Pengeluaran + Setor Cash)
                          </p>
                        </div>
                        <p className="text-lg font-black tracking-tight text-white tabular-nums">
                          {fmtRp(saldoSistemCash)}
                        </p>
                      </div>

                      {/* 2. Input & Simpan Saldo Aktual Cash + Badge Peringatan Fleksibel */}
                      <div
                        className={`lg:col-span-5 px-3 py-2 rounded-lg border flex flex-col justify-between gap-1.5 transition-colors ${
                          perluPeringatanMerah
                            ? 'bg-rose-950 text-white border-rose-600'
                            : 'bg-emerald-950 text-white border-emerald-600'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-[10px] font-extrabold tracking-wide text-amber-300 uppercase">
                            🧮 Input Saldo Aktual Cash (Fisik)
                          </span>

                          {hasAktualInput ? (
                            <span
                              className={`px-2 py-0.5 rounded text-[9px] font-black ${
                                selisihAktif === 0
                                  ? 'bg-emerald-500 text-emerald-950'
                                  : selisihAktif > 0
                                  ? 'bg-sky-400 text-slate-950'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              {selisihAktif === 0
                                ? '✓ KLOP DENGAN SISTEM'
                                : selisihAktif > 0
                                ? `LEBIH +${fmtRp(selisihAktif)}`
                                : `⚠️ MINUS ${fmtRp(selisihAktif)}`}
                            </span>
                          ) : !lastSavedEntry ? (
                            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black">
                              ⚠️ BELUM ADA OPNAME (−{fmtRp(saldoSistemCash)})
                            </span>
                          ) : !sudahInputHariIni ? (
                            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black">
                              ⏰ HARI INI BELUM DIINPUT (Terakhir {lastSavedEntry.tanggal}: {fmtRp(lastSavedEntry.saldoAktualTersimpan)})
                            </span>
                          ) : selisihAktif === 0 ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500 text-emerald-950 text-[9px] font-black">
                              ✓ OPNAME HARI INI KLOP ({fmtRp(nilaiAktualAcuan)})
                            </span>
                          ) : selisihAktif > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-sky-400 text-slate-950 text-[9px] font-black">
                              LEBIH +{fmtRp(selisihAktif)} ({fmtRp(nilaiAktualAcuan)})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black">
                              ⚠️ MINUS {fmtRp(selisihAktif)} (Aktual {fmtRp(nilaiAktualAcuan)})
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="date"
                            value={saldoAktualTgl}
                            onChange={(e) => setSaldoAktualTgl(e.target.value)}
                            className="px-2 py-1 rounded bg-white text-slate-950 font-bold text-[11px] border border-slate-300"
                          />
                          <div className="flex items-center gap-1 flex-1 min-w-[120px]">
                            <span className="text-[11px] font-bold text-amber-300">Rp</span>
                            <input
                              type="number"
                              value={saldoAktualCashInput}
                              onChange={(e) => setSaldoAktualCashInput(e.target.value)}
                              placeholder="Isi saldo cash fisik..."
                              className="w-full px-2 py-1 rounded bg-white text-slate-950 font-black text-xs text-right tabular-nums border border-amber-400 focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={simpanSaldoAktualHarian}
                            className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] transition cursor-pointer shrink-0"
                          >
                            💾 Simpan
                          </button>
                        </div>
                      </div>

                      {/* 3. Saldo Rekening Admin Cabang */}
                      <div className="lg:col-span-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-purple-950 text-white px-3.5 py-2.5 rounded-lg border border-indigo-800/80 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-extrabold tracking-wide text-indigo-200 uppercase">
                            🏦 Saldo Rekening
                          </span>
                          <p className="text-[10px] text-indigo-200/85 mt-0.5">
                            {activeCabang === 'PURWOKERTO'
                              ? `TF Owner: ${fmtRp(kasData.summary.transferMasukOwnerPwt || 0)}`
                              : `TF Masuk − Setor TF`}
                          </p>
                        </div>
                        <p className="text-lg font-black tracking-tight text-white tabular-nums">
                          {fmtRp(kasData.summary.saldoRekeningAdminCabang)}
                        </p>
                      </div>
                    </div>

                    {/* TABEL REKAPAN HARIAN BULANAN + KOLOM SALDO AKTUAL CASH */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-extrabold text-xs text-slate-800">
                          📊 Tabel Rekapan Harian Kas &amp; Setoran ({kasBulan})
                        </h3>
                        <span className="text-[10px] text-slate-500">
                          *Kolom <strong>SALDO AKTUAL CASH</strong> kosong sebelum admin menginput &amp; menekan tombol <strong>Simpan</strong>
                        </span>
                      </div>

                      <div className="overflow-auto max-h-[75vh] border border-slate-300 rounded-lg">
                        <table className="w-full text-[11px] border-collapse whitespace-nowrap font-mono">
                          <thead className="bg-slate-800 text-white sticky top-0 z-10 font-sans">
                            <tr>
                              <th className="py-1.5 px-2 text-center border border-slate-600">TANGGAL</th>
                              <th className="py-1.5 px-2 text-right border border-slate-600">SETORAN MSK</th>
                              <th className="py-1.5 px-2 text-right border border-slate-600">BBM</th>
                              <th className="py-1.5 px-2 text-right border border-slate-600">LB</th>
                              <th className="py-1.5 px-2 text-right border border-slate-600 bg-sky-900">
                                TOTAL SETORAN
                              </th>
                              <th className="py-1.5 px-2 text-right border border-slate-600">LOKALAN TUNAI</th>
                              <th className="py-1.5 px-2 text-right border border-slate-600">TAGIHAN MASUK</th>
                              <th className="py-1.5 px-2 text-right border border-slate-600 text-rose-300">
                                TAGIHAN DIST+KIRIM
                              </th>
                              <th className="py-1.5 px-2 text-right border border-slate-600 text-amber-300">
                                KAS KELUAR
                              </th>
                              <th className="py-1.5 px-2 text-right border border-slate-600 bg-emerald-900">
                                SETOR CASH
                              </th>
                              <th className="py-1.5 px-2 text-right border border-slate-600 bg-indigo-900">
                                SETOR TRANSFER
                              </th>
                              <th className="py-1.5 px-2 text-right border border-slate-600 bg-blue-950 text-amber-300">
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
                                    {fmtDash(d.tagihanMasuk)}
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
                          <tfoot className="bg-sky-100 font-extrabold text-slate-950 sticky bottom-0 border-t-2 border-slate-400">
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
                                {fmtDash(rt.tagihanMasuk)}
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
                    </div>
                  </div>
                </div>

                {/* FORM INPUT KAS & RINCIAN MUTASI KAS GUDANG */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  <form
                    onSubmit={simpanKas}
                    className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 space-y-2.5 text-xs"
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
                          onChange={(e) =>
                            setKasKategori(e.target.value as 'SETOR_CASH' | 'SETOR_TRANSFER')
                          }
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
                          onChange={(e) =>
                            setKasKategori(
                              e.target.value as
                                | 'OPERASIONAL'
                                | 'GAJI'
                                | 'BON_KARYAWAN'
                                | 'KAS_KELUAR_LAIN'
                            )
                          }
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

                  <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 space-y-2">
                    <h3 className="font-bold text-sm text-blue-950">
                      📒 Rincian Mutasi Kas Gudang ({kasData.rows.length})
                    </h3>
                    <div className="overflow-auto max-h-[340px] border border-slate-200 rounded-lg">
                      <table className="w-full text-[11px] border-collapse whitespace-nowrap">
                        <thead className="bg-slate-800 text-white sticky top-0">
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
                              <tr key={k.id} className="hover:bg-slate-50">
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
            );
          })()}

          {/* ==================== 6. ABSENSI & PAYROLL ==================== */}
          {activeMenu === 'hr' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-clip">
              {/* STICKY HEADER KARTU TAB (Tidak ikut ter-scroll ke atas) */}
              <div className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur border-b border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHrSubTab('gas_recap' as any)}
                    className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                      (hrSubTab as string) === 'gas_recap'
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
                {(hrSubTab as string) === 'gas_recap' && (() => {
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
                                    Belum ada kiriman rekap absensi dari GAS untuk periode {hrPeriode}.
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
                                    className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded"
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
                    {/* 1. MASTER KARYAWAN TERSINKRON DARI GAS (tb_karyawan) */}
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

                    {/* 2. INPUT & DAFTAR KARYAWAN MANUAL (LOKAL WEB) */}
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
          )}

          {/* ==================== 7. ARMADA ==================== */}
          {activeMenu === 'armada' && (() => {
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

                    {/* Navigasi Sub-Tab */}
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
                      {/* FORM INPUT / EDIT UNIT (Tampil saat tombol diklik) */}
                      {showArmadaForm && (
                        <form
                          onSubmit={simpanArmada}
                          className="bg-slate-50/70 rounded-lg border border-slate-200 p-3 grid grid-cols-2 md:grid-cols-6 gap-2.5 items-end text-[11px]"
                        >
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

                      {/* TABEL MONITORING ARMADA */}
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
                      {/* 3 Ringkasan Biaya Perawatan */}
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

                      {/* Form Input Perawatan & Sumber Dana */}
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
                            <option value="SERVIS RUTIN">SERVIS RUTIN</option>
                            <option value="GANTI OLI">GANTI OLI</option>
                            <option value="SPAREPART">SPAREPART</option>
                            <option value="BAN / VELG">BAN / VELG</option>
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
                          <label className="block font-bold mb-1">
                            Uraian Perawatan / Sparepart *
                          </label>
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

                      {/* Filter Bulan & Tabel Histori Perawatan */}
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
          })()}

          {/* ==================== 8. LAPORAN BULANAN (1 KARTU DINAMIS PENUH & STICKY HEADER) ==================== */}
          {activeMenu === 'laporan' && (() => {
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

                {/* 2. RINGKASAN OMSET & FORM INPUT PENYESUAIAN (PROPORSIONAL PAS DI LAYAR) */}
                <div className="grid grid-cols-1 xl:grid-cols-12 bg-slate-50/80 border-b border-slate-300 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 shrink-0">
                  {/* KOLOM 1 (3/12): OMSET BARANG TERIMA */}
                  <div className="xl:col-span-3 px-3 py-2 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-extrabold text-sky-900 uppercase tracking-tight">
                          📥 Omset Barang Terima
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[9.5px] font-bold">
                          {Number(volTerima.resi || 0).toLocaleString('id-ID')} Resi • {Number(volTerima.coly || 0).toLocaleString('id-ID')} Coly
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-1">
                        <span className="text-[15px] font-black text-sky-950 tabular-nums">
                          {fmtRp(totTerima)}
                        </span>
                        <span className="text-[9.5px] text-slate-500 font-semibold">
                          {Number(volTerima.kg || 0).toLocaleString('id-ID')} Kg • {Number(volTerima.m3 || 0).toLocaleString('id-ID')} M3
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

                  {/* KOLOM 2 (3/12): OMSET BARANG KIRIM */}
                  <div className="xl:col-span-3 px-3 py-2 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-extrabold text-teal-900 uppercase tracking-tight">
                          📤 Omset Barang Kirim
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 text-[9.5px] font-bold">
                          {Number(volKirim.resi || 0).toLocaleString('id-ID')} Resi • {Number(volKirim.coly || 0).toLocaleString('id-ID')} Coly
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-1">
                        <span className="text-[15px] font-black text-teal-950 tabular-nums">
                          {fmtRp(totKirim)}
                        </span>
                        <span className="text-[9.5px] text-slate-500 font-semibold">
                          {Number(volKirim.kg || 0).toLocaleString('id-ID')} Kg • {Number(volKirim.m3 || 0).toLocaleString('id-ID')} M3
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

                  {/* KOLOM 3 (3/12): TOTAL PENDAPATAN, FEE & KEWAJIBAN SETOR */}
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

                  {/* KOLOM 4 (3/12): FORM INPUT PENYESUAIAN HARIAN */}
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
                        onChange={(e) => setLapDailyAdjForm({ ...lapDailyAdjForm, keterangan: e.target.value })}
                        disabled={activeCabang === 'ALL'}
                        className="col-span-5 min-w-0 px-1.5 py-1 border border-slate-300 rounded bg-white text-[10.5px] text-slate-800"
                      />
                      <button
                        type="submit"
                        disabled={savingDailyAdj || activeCabang === 'ALL'}
                        title={activeCabang === 'ALL' ? 'Pilih cabang spesifik untuk input penyesuaian' : 'Simpan penyesuaian'}
                        className="col-span-3 px-1.5 py-1 bg-purple-800 hover:bg-purple-900 disabled:bg-slate-400 text-white font-bold rounded text-[10.5px] cursor-pointer truncate"
                      >
                        {savingDailyAdj ? '...' : '+ Simpan'}
                      </button>
                    </div>
                  </form>
                </div>

                {/* 3. SUB-HEADER TABEL HARIAN (TERKUNCI DI ATAS) */}
                <div className="bg-slate-100 px-3.5 py-1.5 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <span className="font-extrabold text-slate-800 text-[11px]">
                    📅 Rincian Harian Omset, Fee, Penyesuaian &amp; Kewajiban Setor ({lapBulan})
                  </span>
                  <span className="text-[10px] text-slate-600 font-medium">
                    Kewajiban Setor = (Tujuan Terima − Fee Terima) + (Tunai Kirim − Fee Kirim) + Penyesuaian
                  </span>
                </div>

                {/* 4. TABEL REKAP HARIAN 1 BULAN PENUH (LEBAR KOLOM PADAT & PAS DI LAYAR) */}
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
                        <th colSpan={4} className="py-1 px-1 bg-teal-900 border-r border-teal-700 text-center">
                          OMSET KIRIM
                        </th>
                        <th rowSpan={2} className="py-1.5 px-1 bg-emerald-900 border-r border-emerald-700 text-right">
                          FEE TERIMA
                        </th>
                        <th rowSpan={2} className="py-1.5 px-1 bg-emerald-800 border-r border-emerald-700 text-right">
                          FEE KIRIM
                        </th>
                        <th colSpan={2} className="py-1 px-1 bg-purple-900 border-r border-purple-700 text-center">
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
                        <th className="py-1 px-1 bg-purple-800 border-r border-purple-700 text-right">NOMINAL</th>
                        <th className="py-1 px-1.5 bg-purple-950 border-r border-purple-700 text-left">KETERANGAN</th>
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
                              className={hasAct ? 'hover:bg-sky-50/70 bg-white' : 'text-slate-400 bg-slate-50/40'}
                            >
                              <td className="sticky left-0 z-10 bg-inherit py-1.5 px-1 font-bold text-center border-r border-slate-200 text-slate-800">
                                {d.tanggal}
                              </td>
                              <td className="py-1.5 px-1 text-right truncate">{d.terimaTunai ? d.terimaTunai.toLocaleString('id-ID') : '-'}</td>
                              <td className="py-1.5 px-1 text-right truncate">{d.terimaTujuan ? d.terimaTujuan.toLocaleString('id-ID') : '-'}</td>
                              <td className="py-1.5 px-1 text-right truncate">{d.terimaVa ? d.terimaVa.toLocaleString('id-ID') : '-'}</td>
                              <td className="py-1.5 px-1.5 text-right font-bold bg-sky-50/60 border-r border-slate-200 text-sky-950 truncate">
                                {d.terimaTotal ? d.terimaTotal.toLocaleString('id-ID') : '-'}
                              </td>

                              <td className="py-1.5 px-1 text-right truncate">{d.kirimTunai ? d.kirimTunai.toLocaleString('id-ID') : '-'}</td>
                              <td className="py-1.5 px-1 text-right truncate">{d.kirimTujuan ? d.kirimTujuan.toLocaleString('id-ID') : '-'}</td>
                              <td className="py-1.5 px-1 text-right truncate">{d.kirimVa ? d.kirimVa.toLocaleString('id-ID') : '-'}</td>
                              <td className="py-1.5 px-1.5 text-right font-bold bg-teal-50/60 border-r border-slate-200 text-teal-950 truncate">
                                {d.kirimTotal ? d.kirimTotal.toLocaleString('id-ID') : '-'}
                              </td>

                              <td className="py-1.5 px-1 text-right text-emerald-700 font-semibold truncate">
                                {d.feeTerima ? Math.round(d.feeTerima).toLocaleString('id-ID') : '-'}
                              </td>
                              <td className="py-1.5 px-1 text-right text-emerald-700 font-semibold border-r border-slate-200 truncate">
                                {d.feeKirim ? Math.round(d.feeKirim).toLocaleString('id-ID') : '-'}
                              </td>

                              {/* 2 KOLOM PENYESUAIAN */}
                              <td className="py-1.5 px-1 text-right font-bold text-purple-800 bg-purple-50/40 border-r border-slate-200 truncate">
                                {d.penyesuaianNominal ? Math.round(d.penyesuaianNominal).toLocaleString('id-ID') : '-'}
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
                                        title={`Hapus: ${item.kategori} (${item.nominal.toLocaleString('id-ID')})`}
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
                                {d.kewajibanSetor ? Math.round(d.kewajibanSetor).toLocaleString('id-ID') : '-'}
                              </td>
                              <td className="py-1.5 px-1 text-right font-semibold text-amber-800 bg-amber-50/40 border-r border-slate-200 truncate">
                                {d.estimasiSetorH4 ? Math.round(d.estimasiSetorH4).toLocaleString('id-ID') : '-'}
                              </td>
                              <td className="py-1.5 px-1.5 text-right font-extrabold text-indigo-800 bg-indigo-50/40 truncate">
                                {d.setorPusatTransfer ? d.setorPusatTransfer.toLocaleString('id-ID') : '-'}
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
                          <td className="py-2 px-1 text-right truncate">{lapDailyTotals.terimaTunai.toLocaleString('id-ID')}</td>
                          <td className="py-2 px-1 text-right truncate">{lapDailyTotals.terimaTujuan.toLocaleString('id-ID')}</td>
                          <td className="py-2 px-1 text-right truncate">{lapDailyTotals.terimaVa.toLocaleString('id-ID')}</td>
                          <td className="py-2 px-1.5 text-right bg-sky-950 border-r border-slate-700 truncate">
                            {lapDailyTotals.terimaTotal.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-1 text-right truncate">{lapDailyTotals.kirimTunai.toLocaleString('id-ID')}</td>
                          <td className="py-2 px-1 text-right truncate">{lapDailyTotals.kirimTujuan.toLocaleString('id-ID')}</td>
                          <td className="py-2 px-1 text-right truncate">{lapDailyTotals.kirimVa.toLocaleString('id-ID')}</td>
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
          })()}
          
          {/* ==================== 10. KAS PENAMPUNG ==================== */}
          {activeMenu === 'penampung' && (
            <KasPenampungTab fmtRp={fmtRp} notify={notify} />
          )}

          {/* ==================== 9. PENGATURAN APLIKASI & USER ==================== */}
          {activeMenu === 'pengaturan' && (
            <div className="space-y-4">
              {/* KARTU 1: UBAH PASSWORD AKUN SENDIRI */}
              <div className="bg-white rounded-2xl border border-sky-200 shadow-sm p-4 space-y-3">
                <h2 className="font-bold text-sm text-sky-950">
                  🔐 Keamanan Akun Login ({user.nama} — {user.username})
                </h2>
                <div className="flex flex-wrap items-end gap-2.5">
                  <div className="w-64">
                    <label className="block font-bold mb-1 text-slate-600">
                      Password Baru untuk Akun Anda
                    </label>
                    <input
                      type="password"
                      value={myNewPass}
                      onChange={(e) => setMyNewPass(e.target.value)}
                      placeholder="Minimal 4 karakter"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGantiPassword(user.id, myNewPass)}
                    className="px-4 py-1.5 bg-sky-700 hover:bg-sky-800 text-white font-bold rounded-lg"
                  >
                    💾 Simpan Password Baru
                  </button>
                </div>
              </div>

              {/* KARTU 2: MANAJEMEN USER CABANG & PUSAT */}
              <div className="bg-white rounded-2xl border border-sky-200 shadow-sm p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-bold text-sm text-sky-950">
                      👥 Manajemen Akun User (6 Cabang &amp; Pusat)
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Kelola hak akses login admin cabang maupun akun monitoring pusat.
                    </p>
                  </div>
                  <button
                    onClick={loadUsers}
                    className="px-3 py-1.5 bg-sky-700 text-white font-bold rounded-lg"
                  >
                    🔄 Muat Ulang
                  </button>
                </div>

                {user.role === 'PUSAT' && (
                  <form
                    onSubmit={handleTambahUser}
                    className="p-3 bg-sky-50/80 border border-sky-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
                  >
                    <div>
                      <label className="block font-bold mb-1">Username *</label>
                      <input
                        type="text"
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        placeholder="misal: bms2"
                        className="w-full px-2.5 py-1.5 border rounded-lg bg-white lowercase"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Nama Lengkap *</label>
                      <input
                        type="text"
                        value={newNama}
                        onChange={(e) => setNewNama(e.target.value)}
                        placeholder="Admin Banyumas Selatan"
                        className="w-full px-2.5 py-1.5 border rounded-lg bg-white"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Hak Akses</label>
                      <select
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as 'CABANG' | 'PUSAT')}
                        className="w-full px-2.5 py-1.5 border rounded-lg bg-white font-bold"
                      >
                        <option value="CABANG">CABANG</option>
                        <option value="PUSAT">PUSAT (SEMUA CABANG)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Cabang</label>
                      <select
                        value={newUserCabang}
                        disabled={newRole === 'PUSAT'}
                        onChange={(e) => setNewUserCabang(e.target.value)}
                        className="w-full px-2.5 py-1.5 border rounded-lg bg-white disabled:opacity-50"
                      >
                        {CABANG_LIST.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Password Awal *</label>
                      <input
                        type="text"
                        value={newUserPass}
                        onChange={(e) => setNewUserPass(e.target.value)}
                        className="w-full px-2.5 py-1.5 border rounded-lg bg-white"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg"
                    >
                      ➕ Tambah Akun
                    </button>
                  </form>
                )}

                <div className="overflow-auto border border-slate-200 rounded-xl">
                  <table className="w-full border-collapse whitespace-nowrap">
                    <thead className="bg-sky-800 text-white">
                      <tr>
                        <th className="p-2 text-left">Username</th>
                        <th className="p-2 text-left">Nama Lengkap</th>
                        <th className="p-2 text-center">Role</th>
                        <th className="p-2 text-left">Cabang</th>
                        <th className="p-2 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {loadingUsers ? (
                        <tr>
                          <td colSpan={5} className="p-4 text-center text-slate-500">
                            Memuat daftar user...
                          </td>
                        </tr>
                      ) : (
                        userList.map((u) => (
                          <tr key={u.id} className="hover:bg-sky-50/50">
                            <td className="p-2 font-bold text-sky-900">{u.username}</td>
                            <td className="p-2 font-semibold">{u.nama}</td>
                            <td className="p-2 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  u.role === 'PUSAT'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                {u.role}
                              </span>
                            </td>
                            <td className="p-2 font-bold">{u.cabang}</td>
                            <td className="p-2 text-center space-x-1.5">
                              {user.role === 'PUSAT' && (
                                <>
                                  <button
                                    onClick={() => handleGantiPassword(u.id, 'baraka123')}
                                    className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-bold"
                                  >
                                    Reset ke baraka123
                                  </button>
                                  {u.id !== user.id && (
                                    <button
                                      onClick={() => handleHapusUser(u.id, u.username)}
                                      className="px-2 py-0.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded font-bold"
                                    >
                                      Hapus
                                    </button>
                                  )}
                                </>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* KARTU 3: RINGKASAN PARAMETER ATURAN BISNIS AKTIF */}
              <div className="bg-white rounded-2xl border border-sky-200 shadow-sm p-4 space-y-2.5">
                <h2 className="font-bold text-sm text-sky-950">
                  ⚖️ Parameter Aturan Bisnis &amp; Tarif Operasional (Aktif)
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                    <p className="font-bold text-sky-900">Tarif Dasar Fee Terima</p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      • Resi Awalan <strong>&quot;K&quot;</strong>: <strong>Rp 1.700 / Kg Eq</strong>
                      <br />• Resi Reguler: <strong>Rp 2.350 / Kg Eq</strong>
                      <br />• Konversi Kubikasi: <strong>1 M3 = 250 Kg</strong>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                    <p className="font-bold text-sky-900">Skema Persentase Lead Time</p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      • 1–2 Hari: <strong>100%</strong> • 3 Hari: <strong>50%</strong>
                      <br />• 4 Hari: <strong>0%</strong> • 5 Hari: <strong>-25%</strong>
                      <br />• 6 Hari: <strong>-50%</strong> • &ge;7 Hari: <strong>-100%</strong>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                    <p className="font-bold text-sky-900">Cakupan Operasional (6 Cabang)</p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Purwokerto, Cilacap, Purbalingga, Banjarnegara, Kebumen, dan Banyumas Selatan.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODAL AMBIL GUDANG (AG) */}
      {openModalAg && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={simpanAg}
            className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-sm text-red-800">
                🏢 Input Ambil Gudang (AG) — {activeCabang}
              </h3>
              <button
                type="button"
                onClick={() => setOpenModalAg(false)}
                className="font-bold text-slate-500"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Tanggal Ambil</label>
                <input
                  type="date"
                  value={agTgl}
                  onChange={(e) => setAgTgl(e.target.value)}
                  className="w-full px-2.5 py-1.5 border rounded"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">No. Resi *</label>
                <input
                  type="text"
                  value={agResi}
                  onChange={(e) => setAgResi(e.target.value)}
                  className="w-full px-2.5 py-1.5 border rounded uppercase"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Nama Pengambil / Penerima Aktual *</label>
              <input
                type="text"
                value={agPenerima}
                onChange={(e) => setAgPenerima(e.target.value)}
                className="w-full px-2.5 py-1.5 border rounded uppercase"
                required
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-bold mb-1">Nominal Tujuan</label>
                <input
                  type="number"
                  value={agTujuanNom}
                  onChange={(e) => setAgTujuanNom(e.target.value)}
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Status Bayar</label>
                <select
                  value={agBayar}
                  onChange={(e) => setAgBayar(e.target.value)}
                  className="w-full px-2 py-1.5 border rounded"
                >
                  <option value="LUNAS">LUNAS</option>
                  <option value="TAGIHAN">TAGIHAN</option>
                  <option value="TRANSFER">TRANSFER</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">(+/-) Lain2</label>
                <input
                  type="number"
                  value={agLain}
                  onChange={(e) => setAgLain(e.target.value)}
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Keterangan</label>
              <input
                type="text"
                value={agKet}
                onChange={(e) => setAgKet(e.target.value)}
                placeholder="Diambil sendiri di gudang"
                className="w-full px-2.5 py-1.5 border rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOpenModalAg(false)}
                className="px-3 py-1.5 bg-slate-200 rounded font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-red-700 text-white rounded font-bold"
              >
                Simpan Ambil Gudang
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL PELUNASAN TAGIHAN */}
      {modalLunasItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={simpanPelunasanTagihan}
            className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-sm text-emerald-800">
                ✓ Pelunasan Tagihan [{modalLunasItem.sumber}] — {modalLunasItem.resi}
              </h3>
              <button
                type="button"
                onClick={() => setModalLunasItem(null)}
                className="font-bold text-slate-500"
              >
                ✕
              </button>
            </div>
            <p className="text-[11px] text-slate-600">
              Customer: <strong>{modalLunasItem.customer}</strong> • Tagihan:{' '}
              <strong>{fmtRp(modalLunasItem.nominalTagihan)}</strong>
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Tanggal Lunas</label>
                <input
                  type="date"
                  value={lunasTgl}
                  onChange={(e) => setLunasTgl(e.target.value)}
                  className="w-full px-2.5 py-1.5 border rounded"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Metode Pelunasan</label>
                <select
                  value={lunasMetode}
                  onChange={(e) => setLunasMetode(e.target.value)}
                  className="w-full px-2.5 py-1.5 border rounded font-bold"
                >
                  <option value="TRANSFER">TRANSFER</option>
                  <option value="TUNAI">TUNAI (CASH)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Nominal Diterima</label>
              <input
                type="number"
                value={lunasNominal}
                onChange={(e) => setLunasNominal(e.target.value)}
                className="w-full px-2.5 py-1.5 border rounded font-bold"
                required
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Keterangan / Bukti Transfer</label>
              <input
                type="text"
                value={lunasKet}
                onChange={(e) => setLunasKet(e.target.value)}
                placeholder="Transfer BCA / Tunai di kantor"
                className="w-full px-2.5 py-1.5 border rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalLunasItem(null)}
                className="px-3 py-1.5 bg-slate-200 rounded font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-emerald-700 text-white rounded font-bold"
              >
                Simpan Pelunasan &amp; Masuk Kas
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL EDIT RESI BARANG TERIMA */}
      {editManifesItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={simpanEditManifes}
            className="bg-white rounded-xl shadow-xl w-full max-w-lg p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-sm text-blue-950">
                ✏️ Edit Data Resi Barang Terima
              </h3>
              <button
                type="button"
                onClick={() => setEditManifesItem(null)}
                className="font-bold text-slate-500"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Tanggal Masuk *</label>
                <input
                  type="date"
                  value={editManifesItem.tglMasukISO || ''}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, tglMasukISO: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">No. Resi *</label>
                <input
                  type="text"
                  value={editManifesItem.resi}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, resi: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded uppercase font-bold"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Pengirim *</label>
                <input
                  type="text"
                  value={editManifesItem.pengirim}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, pengirim: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded uppercase"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Penerima *</label>
                <input
                  type="text"
                  value={editManifesItem.penerima}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, penerima: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded uppercase"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="block font-bold mb-1">Tujuan</label>
                <input
                  type="text"
                  value={editManifesItem.tuj}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, tuj: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border rounded uppercase"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Coly</label>
                <input
                  type="number"
                  value={editManifesItem.coly}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, coly: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Kg</label>
                <input
                  type="number"
                  step="any"
                  value={editManifesItem.kg}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, kg: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">M3</label>
                <input
                  type="number"
                  step="any"
                  value={editManifesItem.m3}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, m3: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-bold mb-1">Tunai</label>
                <input
                  type="number"
                  value={editManifesItem.tunai}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, tunai: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Tujuan (COD)</label>
                <input
                  type="number"
                  value={editManifesItem.tujuan}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, tujuan: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border rounded font-bold"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">VA</label>
                <input
                  type="number"
                  value={editManifesItem.va}
                  onChange={(e) =>
                    setEditManifesItem({ ...editManifesItem, va: e.target.value })
                  }
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Keterangan / Catatan Problem</label>
              <input
                type="text"
                value={editManifesItem.ket || ''}
                onChange={(e) =>
                  setEditManifesItem({ ...editManifesItem, ket: e.target.value })
                }
                placeholder="Isi jika ada selisih koli, barang rusak, alamat kurang jelas, dll."
                className="w-full px-2.5 py-1.5 border rounded"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditManifesItem(null)}
                className="px-3 py-1.5 bg-slate-200 rounded font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-blue-800 hover:bg-blue-900 text-white rounded font-bold"
              >
                💾 Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL EDIT DATA DISTRIBUSI & SURAT JALAN */}
      {editDistItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={simpanEditDist}
            className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-sm text-sky-950">
                ✏️ Edit Distribusi Resi {editDistItem.resi}
              </h3>
              <button
                type="button"
                onClick={() => setEditDistItem(null)}
                className="font-bold text-slate-500"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Tanggal Kirim *</label>
                <input
                  type="date"
                  value={editDistItem.tanggalISO ?? ''}
                  onChange={(e) =>
                    setEditDistItem({ ...editDistItem, tanggalISO: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Sopir / AG *</label>
                <input
                  type="text"
                  value={editDistItem.sopir ?? ''}
                  onChange={(e) =>
                    setEditDistItem({ ...editDistItem, sopir: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg uppercase font-bold"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Penerima Aktual *</label>
              <input
                type="text"
                value={editDistItem.penerimaAktual ?? ''}
                onChange={(e) =>
                  setEditDistItem({ ...editDistItem, penerimaAktual: e.target.value })
                }
                className="w-full px-2.5 py-1.5 border rounded-lg uppercase"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-bold mb-1">Nominal Tujuan</label>
                <input
                  type="number"
                  value={editDistItem.tujuanNominal ?? 0}
                  onChange={(e) =>
                    setEditDistItem({ ...editDistItem, tujuanNominal: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg font-bold"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Metode Bayar *</label>
                <select
                  value={editDistItem.bayar ?? 'LUNAS'}
                  onChange={(e) =>
                    setEditDistItem({ ...editDistItem, bayar: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg font-extrabold"
                >
                  <option value="LUNAS">LUNAS</option>
                  <option value="TAGIHAN">TAGIHAN</option>
                  <option value="TRANSFER">TRANSFER</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">(+/-) Lain2</label>
                <input
                  type="number"
                  value={editDistItem.lainLain ?? 0}
                  onChange={(e) =>
                    setEditDistItem({ ...editDistItem, lainLain: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">(-) BBM Baris Ini</label>
                <input
                  type="number"
                  value={editDistItem.bbm ?? 0}
                  onChange={(e) =>
                    setEditDistItem({ ...editDistItem, bbm: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">(+) LB Baris Ini</label>
                <input
                  type="number"
                  value={editDistItem.lb ?? 0}
                  onChange={(e) =>
                    setEditDistItem({ ...editDistItem, lb: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Keterangan</label>
              <input
                type="text"
                value={editDistItem.ketDist ?? ''}
                onChange={(e) =>
                  setEditDistItem({ ...editDistItem, ketDist: e.target.value })
                }
                className="w-full px-2.5 py-1.5 border rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDistItem(null)}
                className="px-3 py-1.5 bg-slate-200 rounded-lg font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-sky-800 hover:bg-sky-900 text-white rounded-lg font-bold"
              >
                💾 Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL EDIT RESI BARANG KIRIM */}
      {editKirimItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-2xl overflow-hidden">
            <div className="px-4 py-3 bg-blue-950 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">✏️ Edit Resi Barang Kirim — {editKirimItem.resi}</h3>
              <button
                type="button"
                onClick={() => setEditKirimItem(null)}
                className="text-slate-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={simpanEditKirim} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tgl Barang *</label>
                  <input
                    type="date"
                    value={editKirimItem.tglBarangISO || ''}
                    onChange={(e) =>
                      setEditKirimItem({ ...editKirimItem, tglBarangISO: e.target.value })
                    }
                    className="w-full p-1.5 border border-slate-300 rounded"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tgl Berangkat</label>
                  <input
                    type="date"
                    value={editKirimItem.tglBerangkatISO || ''}
                    onChange={(e) =>
                      setEditKirimItem({ ...editKirimItem, tglBerangkatISO: e.target.value })
                    }
                    className="w-full p-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">No. Resi *</label>
                  <input
                    type="text"
                    value={editKirimItem.resi || ''}
                    onChange={(e) =>
                      setEditKirimItem({ ...editKirimItem, resi: e.target.value.toUpperCase() })
                    }
                    className="w-full p-1.5 border border-slate-300 rounded font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Pengirim *</label>
                  <input
                    type="text"
                    value={editKirimItem.pengirim || ''}
                    onChange={(e) =>
                      setEditKirimItem({ ...editKirimItem, pengirim: e.target.value.toUpperCase() })
                    }
                    className="w-full p-1.5 border border-slate-300 rounded"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Penerima *</label>
                  <input
                    type="text"
                    value={editKirimItem.penerima || ''}
                    onChange={(e) =>
                      setEditKirimItem({ ...editKirimItem, penerima: e.target.value.toUpperCase() })
                    }
                    className="w-full p-1.5 border border-slate-300 rounded"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tujuan *</label>
                  <input
                    type="text"
                    value={editKirimItem.tujuan || ''}
                    onChange={(e) =>
                      setEditKirimItem({ ...editKirimItem, tujuan: e.target.value.toUpperCase() })
                    }
                    className="w-full p-1.5 border border-slate-300 rounded"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Partai / Coly</label>
                  <input
                    type="number"
                    value={editKirimItem.coly ?? 0}
                    onChange={(e) => setEditKirimItem({ ...editKirimItem, coly: e.target.value })}
                    className="w-full p-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Berat (Kg)</label>
                  <input
                    type="text"
                    value={editKirimItem.kg ?? 0}
                    onChange={(e) => setEditKirimItem({ ...editKirimItem, kg: e.target.value })}
                    className="w-full p-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kubikasi (M3)</label>
                  <input
                    type="text"
                    value={editKirimItem.m3 ?? 0}
                    onChange={(e) => setEditKirimItem({ ...editKirimItem, m3: e.target.value })}
                    className="w-full p-1.5 border border-slate-300 rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tunai</label>
                  <input
                    type="number"
                    value={editKirimItem.tunai ?? 0}
                    onChange={(e) => setEditKirimItem({ ...editKirimItem, tunai: e.target.value })}
                    className="w-full p-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tujuan (COD)</label>
                  <input
                    type="number"
                    value={editKirimItem.tujuanNom ?? 0}
                    onChange={(e) =>
                      setEditKirimItem({ ...editKirimItem, tujuanNom: e.target.value })
                    }
                    className="w-full p-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">VA</label>
                  <input
                    type="number"
                    value={editKirimItem.va ?? 0}
                    onChange={(e) => setEditKirimItem({ ...editKirimItem, va: e.target.value })}
                    className="w-full p-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bayar (Wajib Tunai)</label>
                  <select
                    value={editKirimItem.bayar || ''}
                    onChange={(e) => setEditKirimItem({ ...editKirimItem, bayar: e.target.value })}
                    className="w-full p-1.5 border border-slate-300 rounded font-bold bg-white"
                  >
                    <option value="">-</option>
                    <option value="LUNAS">LUNAS</option>
                    <option value="TAGIHAN">TAGIHAN</option>
                    <option value="TRANSFER">TRANSFER</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Keterangan</label>
                <input
                  type="text"
                  value={editKirimItem.keterangan || ''}
                  onChange={(e) =>
                    setEditKirimItem({ ...editKirimItem, keterangan: e.target.value })
                  }
                  placeholder="Catatan tambahan..."
                  className="w-full p-1.5 border border-slate-300 rounded"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditKirimItem(null)}
                  className="px-3 py-1.5 rounded border border-slate-300 font-bold text-slate-700 hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={loadingKirim}
                  className="px-4 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold"
                >
                  {loadingKirim ? 'Menyimpan...' : '💾 Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CEPAT LENGKAPI RESI LOSCHECK SAAT INPUT / PASTE DISTRIBUSI */}
      {loscheckModalItems.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-3">
          <form
            onSubmit={submitLoscheckAndDistribusi}
            className="bg-white rounded-xl border border-amber-300 shadow-2xl w-full max-w-3xl overflow-hidden text-xs"
          >
            <div className="bg-amber-600 text-white px-4 py-2.5 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-sm">
                  ⚠️ Lengkapi Data Barang Terima (Loscheck) — {loscheckModalItems.length} Resi
                </h3>
                <p className="text-[11px] text-amber-100">
                  Resi berikut belum ada di Barang Terima. Isi Tgl Masuk, Kg/M3, dan Nominal Bayar agar Fee Terima terhitung akurat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLoscheckModalItems([]);
                  setPendingDistPayload(null);
                }}
                className="px-2 py-1 bg-amber-700 hover:bg-amber-800 rounded font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-3 overflow-auto max-h-[65vh]">
              <table className="w-full border-collapse text-[11px]">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    <th className="p-2 text-left">No. Resi</th>
                    <th className="p-2 text-left">Tgl Masuk *</th>
                    <th className="p-2 text-right w-24">Kg *</th>
                    <th className="p-2 text-right w-24">M3 *</th>
                    <th className="p-2 text-right w-36">Nominal Bayar (Rp) *</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loscheckModalItems.map((lc, idx) => (
                    <tr key={lc.resi} className="bg-amber-50/30">
                      <td className="p-2 font-extrabold text-blue-950">{lc.resi}</td>
                      <td className="p-2">
                        <input
                          type="date"
                          value={lc.tglMasuk}
                          onChange={(e) => {
                            const next = [...loscheckModalItems];
                            next[idx] = { ...next[idx], tglMasuk: e.target.value };
                            setLoscheckModalItems(next);
                          }}
                          className="px-2 py-1 border border-slate-300 rounded font-semibold"
                          required
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={lc.kg}
                          onChange={(e) => {
                            const next = [...loscheckModalItems];
                            next[idx] = { ...next[idx], kg: e.target.value };
                            setLoscheckModalItems(next);
                          }}
                          placeholder="0"
                          className="w-full px-2 py-1 border border-slate-300 rounded text-right font-bold"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={lc.m3}
                          onChange={(e) => {
                            const next = [...loscheckModalItems];
                            next[idx] = { ...next[idx], m3: e.target.value };
                            setLoscheckModalItems(next);
                          }}
                          placeholder="0"
                          className="w-full px-2 py-1 border border-slate-300 rounded text-right font-bold"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          value={lc.tujuanNom}
                          onChange={(e) => {
                            const next = [...loscheckModalItems];
                            next[idx] = { ...next[idx], tujuanNom: e.target.value };
                            setLoscheckModalItems(next);
                          }}
                          placeholder="Wajib (0 jika non-COD)"
                          className="w-full px-2 py-1 border border-amber-400 rounded text-right font-bold bg-white"
                          required
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-50 px-4 py-2.5 border-t flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoscheckModalItems([]);
                  setPendingDistPayload(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingLoscheck}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold"
              >
                {savingLoscheck ? 'Menyimpan...' : '💾 Simpan Loscheck & Lanjutkan Distribusi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}