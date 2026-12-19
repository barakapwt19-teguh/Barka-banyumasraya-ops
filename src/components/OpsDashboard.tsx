'use client';

import React, { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CABANG_LIST } from '@/lib/db';
import { UserSession } from '@/lib/auth';
import { parseNum } from '@/lib/business-rules';
import KasPenampungTab from './tabs/KasPenampungTab';
import ArmadaTab from './tabs/ArmadaTab';
import KasGudangTab from './tabs/KasGudangTab';
import HrTab from './tabs/HrTab';
import LaporanTab from './tabs/LaporanTab';
import TerimaTab from './tabs/TerimaTab';
import DistribusiTab from './tabs/DistribusiTab';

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
 
  // ================= 2. DISTRIBUSI & SETORAN =================
  
  const [editDistItem, setEditDistItem] = useState<any | null>(null);
  const [loscheckModalItems, setLoscheckModalItems] = useState<any[]>([]);
  const [pendingDistPayload, setPendingDistPayload] = useState<any>(null);
  const [savingLoscheck, setSavingLoscheck] = useState(false);
  const [distReloadTrigger, setDistReloadTrigger] = useState(0);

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
  const [saldoAktualCashInput, setSaldoAktualCashInput] = useState('');
  const [saldoAktualTgl, setSaldoAktualTgl] = useState(() => todayWibISO());
  const [savedSaldoAktualMap, setSavedSaldoAktualMap] = useState<Record<string, number>>({});  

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
    else if (activeMenu === 'kirim') loadKirim();
    else if (activeMenu === 'tagihan') loadTagihan();    
    else if (activeMenu === 'pengaturan') loadUsers();    
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMenu, activeCabang]);  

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

  const [manifesRows, setManifesRows] = useState<any[]>([]);
  const [editManifesItem, setEditManifesItem] = useState<any | null>(null);
  const loadManifes = useCallback(async () => {
    const res = await fetch(`/api/manifes?cabang=${encodeURIComponent(activeCabang)}`);
    const data = await res.json();
    if (data.ok) {
      setManifesRows(data.rows || []);
    }
  }, [activeCabang]);

  // ================= PARSER SMART PASTE =================  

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
        setDistReloadTrigger((n) => n + 1);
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
      setDistReloadTrigger((n) => n + 1);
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
      setDistReloadTrigger((n) => n + 1);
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
            <TerimaTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              CABANG_LIST={CABANG_LIST}
              parseNum={parseNum}
              fmtRp={fmtRp}
              notify={notify}
              setEditManifesItem={setEditManifesItem}
            />
          )}

          {/* ==================== 2. DISTRIBUSI & AMBIL GUDANG ==================== */}
          {activeMenu === 'distribusi' && (
            <DistribusiTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              fmtRp={fmtRp}
              parseNum={parseNum}
              todayWibISO={todayWibISO}
              notify={notify}
              manifesRows={manifesRows}
              loadManifes={loadManifes}
              setEditDistItem={setEditDistItem}
              setOpenModalAg={setOpenModalAg}
              setLoscheckModalItems={setLoscheckModalItems}
              setPendingDistPayload={setPendingDistPayload}
              reloadTrigger={distReloadTrigger}
            />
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
          {activeMenu === 'kas' && (
            <KasGudangTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              fmtRp={fmtRp}
              todayWibISO={todayWibISO}
              notify={notify}
              simpanSaldoAktualHarian={simpanSaldoAktualHarian}
              saldoAktualCashInput={saldoAktualCashInput}
              setSaldoAktualCashInput={setSaldoAktualCashInput}
              saldoAktualTgl={saldoAktualTgl}
              setSaldoAktualTgl={setSaldoAktualTgl}
              savedSaldoAktualMap={savedSaldoAktualMap}
              setSavedSaldoAktualMap={setSavedSaldoAktualMap}
            />
          )}

          {/* ==================== 6. ABSENSI & PAYROLL ==================== */}
          {activeMenu === 'hr' && (
            <HrTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              fmtRp={fmtRp}
              notify={notify}
            />
          )}

          {/* ==================== 7. ARMADA ==================== */}
          {activeMenu === 'armada' && (
            <ArmadaTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              badgeSisaHari={badgeSisaHari}
              fmtRp={fmtRp}
              notify={notify}
            />
          )}

          {/* ==================== 8. LAPORAN BULANAN ==================== */}
          {activeMenu === 'laporan' && (
            <LaporanTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              fmtRp={fmtRp}
              todayWibISO={todayWibISO}
              notify={notify}
            />
          )}
          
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