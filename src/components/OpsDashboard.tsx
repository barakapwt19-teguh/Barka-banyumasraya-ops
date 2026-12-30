'use client';

import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CABANG_LIST } from '@/lib/constants';
import { UserSession } from '@/lib/auth';
import { parseNum } from '@/lib/business-rules';
import DashboardTab from './tabs/DashboardTab';
import KasPenampungTab from './tabs/KasPenampungTab';
import ArmadaTab from './tabs/ArmadaTab';
import KasGudangTab from './tabs/KasGudangTab';
import HrTab from './tabs/HrTab';
import LaporanTab from './tabs/LaporanTab';
import TerimaTab from './tabs/TerimaTab';
import DistribusiTab from './tabs/DistribusiTab';
import KirimTab from './tabs/KirimTab';
import TagihanTab from './tabs/TagihanTab';
import PengaturanTab from './tabs/PengaturanTab';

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

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  // ================= 0. DASHBOARD UTAMA =================
  
 
  // ================= 2. DISTRIBUSI & SETORAN =================
  
  const [editDistItem, setEditDistItem] = useState<any | null>(null);
  const [loscheckModalItems, setLoscheckModalItems] = useState<any[]>([]);
  const [pendingDistPayload, setPendingDistPayload] = useState<any>(null);
  const [savingLoscheck, setSavingLoscheck] = useState(false);
  const [distReloadTrigger, setDistReloadTrigger] = useState(0);

  // Modal Ambil Gudang (AG)
  const [openModalAg, setOpenModalAg] = useState(false);
  const [agTgl, setAgTgl] = useState(() => todayWibISO());
  const [agResi, setAgResi] = useState('');
  const [agPenerima, setAgPenerima] = useState('');
  const [agLeadTime, setAgLeadTime] = useState('');
  const [agTujuanNom, setAgTujuanNom] = useState('0');
  const [agBayar, setAgBayar] = useState('LUNAS');
  const [agLain, setAgLain] = useState('0');
  const [agKet, setAgKet] = useState(''); 
  const [agItems, setAgItems] = useState<any[]>([]);

  function tambahResiAg() {
    if (!agResiNorm) return notify('No. Resi wajib diisi.', 'err');
    if (agItems.some((it) => it.resi === agResiNorm)) {
      return notify(`Resi ${agResiNorm} sudah ada di daftar.`, 'err');
    }
    if (!agPenerima.trim()) {
      return notify('Nama Pengambil / Penerima Aktual wajib diisi.', 'err');
    }
    if (
      agLeadTime.trim() === '' ||
      isNaN(Number(agLeadTime)) ||
      Number(agLeadTime) < 0
    ) {
      return notify('Lead Time wajib diisi (minimal 0).', 'err');
    }

    setAgItems((prev) => [
      ...prev,
      {
        tanggal: agTgl,
        resi: agResiNorm,
        penerimaAktual: agPenerima.trim().toUpperCase(),
        leadTimeSheet: agLeadTime.trim(),
        tujuanNom: agTujuanNom || '0',
        bayar: agBayar,
        lainLain: agLain || '0',
        ketDist: agKet || 'Ambil Gudang',
        pengirim: agManifesMatch?.pengirim || 'LOSCHECK',
        penerima: agManifesMatch?.penerima || agPenerima.trim().toUpperCase(),
        tujuan: agManifesMatch?.tuj || activeCabang,
        koli: agManifesMatch?.coly || 1,
        tglMasuk: agManifesMatch?.tglMasuk || '',
        kg: agManifesMatch?.kg || 0,
        m3: agManifesMatch?.m3 || 0,
        isReady: Boolean(agManifesMatch),
      },
    ]);

    // Kosongkan field resi saja (Tanggal & Pengambil tetap agar input cepat)
    setAgResi('');
    setAgTujuanNom('0');
    setAgLain('0');
    setAgKet('');
  }

  function hapusResiAg(resi: string) {
    setAgItems((prev) => prev.filter((it) => it.resi !== resi));
  }

  // ================= 3. BARANG KIRIM =================
  
  const [editKirimItem, setEditKirimItem] = useState<any | null>(null);
  const [kirimReloadTrigger, setKirimReloadTrigger] = useState(0);

  // ================= 4. TAGIHAN / PIUTANG =================
  
  const [modalLunasItem, setModalLunasItem] = useState<any | null>(null);
  const [tagihanReloadTrigger, setTagihanReloadTrigger] = useState(0);
  const [lunasTgl, setLunasTgl] = useState(() => todayWibISO());
  const [lunasNominal, setLunasNominal] = useState('');
  const [lunasMetode, setLunasMetode] = useState('TRANSFER');
  const [lunasKet, setLunasKet] = useState('');

  // ================= 5. KAS GUDANG =================  
  const [saldoAktualCashInput, setSaldoAktualCashInput] = useState('');
  const [saldoAktualTgl, setSaldoAktualTgl] = useState(() => todayWibISO());
  const [savedSaldoAktualMap, setSavedSaldoAktualMap] = useState<Record<string, number>>({});  

  // ================= 9. PENGATURAN & USER =================
  const [userList, setUserList] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newRole, setNewRole] = useState<'PUSAT' | 'ADMIN_CABANG' | 'STAF_CABANG'>('ADMIN_CABANG');
  const [newUserCabang, setNewUserCabang] = useState('PURWOKERTO');
  const [newUserPass, setNewUserPass] = useState('Baraka2026');
  const [myNewPass, setMyNewPass] = useState('');
  const [newEmail, setNewEmail] = useState('');
  
  // ================= LOADERS =================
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

  const agResiNorm = agResi.trim().toUpperCase();
  const agManifesMatch = useMemo(() => {
    if (!agResiNorm) return null;
    return (
      manifesRows.find(
        (m: any) => String(m.resi || '').trim().toUpperCase() === agResiNorm
      ) || null
    );
  }, [agResiNorm, manifesRows]);

  useEffect(() => {
    if (agManifesMatch && Number(agManifesMatch.tujuan || 0) > 0) {
      setAgTujuanNom(String(agManifesMatch.tujuan));
    }
  }, [agManifesMatch]);

  // ================= SUBMIT HANDLERS =================
  async function submitLoscheckAndDistribusi(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingDistPayload) return;

    for (const lc of loscheckModalItems) {
      const berat = (Number(lc.kg) || 0) + (Number(lc.m3) || 0);
      if (!lc.tglMasuk || berat <= 0) {
        notify(
          `Resi ${lc.resi}: Tgl Masuk dan Kg/M3 (> 0) wajib diisi!`,
          'err'
        );
        return;
      }
      const totalNom =
        (Number(lc.tunai) || 0) +
        (Number(lc.tujuanNom) || 0) +
        (Number(lc.va) || 0);
      if (totalNom <= 0) {
        notify(
          `Resi ${lc.resi}: Salah satu nominal (Tunai / Tujuan / VA) wajib > 0!`,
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

    let listToSave = [...agItems];

    // Jika user langsung klik Simpan tanpa klik "+ Tambah" untuk resi yang sedang diketik
    if (agResiNorm && !listToSave.some((it) => it.resi === agResiNorm)) {
      if (!agPenerima.trim()) {
        return notify('Nama Pengambil / Penerima Aktual wajib diisi.', 'err');
      }
      if (
        agLeadTime.trim() === '' ||
        isNaN(Number(agLeadTime)) ||
        Number(agLeadTime) < 0
      ) {
        return notify('Lead Time wajib diisi (minimal 0).', 'err');
      }
      listToSave.push({
        tanggal: agTgl,
        resi: agResiNorm,
        penerimaAktual: agPenerima.trim().toUpperCase(),
        leadTimeSheet: agLeadTime.trim(),
        tujuanNom: agTujuanNom || '0',
        bayar: agBayar,
        lainLain: agLain || '0',
        ketDist: agKet || 'Ambil Gudang',
        pengirim: agManifesMatch?.pengirim || 'LOSCHECK',
        penerima: agManifesMatch?.penerima || agPenerima.trim().toUpperCase(),
        tujuan: agManifesMatch?.tuj || activeCabang,
        koli: agManifesMatch?.coly || 1,
      });
    }

    if (listToSave.length === 0) {
      return notify('Tambahkan minimal 1 resi AG terlebih dahulu.', 'err');
    }

    const payload = {
      cabang: activeCabang,
      sopir: 'AMBIL GUDANG (AG)',
      kenek: '-',
      bbm: 0,
      lb: 0,
      items: listToSave,
    };

    const res = await fetch('/api/distribusi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (data.needLoscheck && Array.isArray(data.missingResis)) {
      setOpenModalAg(false);
      setPendingDistPayload(payload);
      setLoscheckModalItems(data.missingResis);
      notify(data.message, 'err');
      return;
    }

    if (data.ok) {
      notify(data.message);
      setAgItems([]);
      setAgResi('');
      setAgPenerima('');
      setAgLeadTime('');
      setAgTujuanNom('0');
      setAgLain('0');
      setAgKet('');
      setOpenModalAg(false);
      setDistReloadTrigger((n) => n + 1);
      loadManifes();
    } else {
      notify(data.error || data.message || 'Gagal simpan AG', 'err');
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

  async function simpanEditKirim(e: React.FormEvent) {
    e.preventDefault();
    if (!editKirimItem) return;
    setKirimReloadTrigger((n) => n + 1);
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
        setKirimReloadTrigger((n) => n + 1);
      } else {
        notify(data.error || 'Gagal mengedit barang kirim', 'err');
      }
    } catch {
      notify('Terjadi kesalahan jaringan saat mengedit barang kirim.', 'err');
    } finally {
      setKirimReloadTrigger((n) => n + 1);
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
      setTagihanReloadTrigger((n) => n + 1);
    } else {
      notify(data.error || 'Gagal melunasi tagihan', 'err');
    }
  }  
  
  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  // Penanganan global 401 Unauthorized agar otomatis kembali ke /login saat sesi habis
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    let redirecting = false;

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);
      if (response.status === 401 && !redirecting) {
        const rawUrl =
          typeof input === 'string'
            ? input
            : input instanceof URL
            ? input.pathname + input.search
            : input.url;
        const isSameOriginApi =
          rawUrl.startsWith('/api/') ||
          rawUrl.startsWith(window.location.origin + '/api/');
        const isAuthEndpoint =
          rawUrl.includes('/api/auth/') && !rawUrl.includes('/api/auth/me');

        if (isSameOriginApi && !isAuthEndpoint) {
          redirecting = true;
          notify('Sesi Anda telah berakhir. Mengalihkan ke halaman login...', 'err');
          window.setTimeout(() => {
            window.location.replace('/login');
          }, 400);
        }
      }
      return response;
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, [notify]);

  // Auto Logout jika tidak ada aktivitas selama 10 menit
  useEffect(() => {
    const IDLE_LIMIT_MS = 10 * 60 * 1000; // 10 menit
    const WARN_BEFORE_MS = 60 * 1000; // peringatan 1 menit sebelum logout
    let logoutTimer: ReturnType<typeof setTimeout>;
    let warnTimer: ReturnType<typeof setTimeout>;

    const resetTimers = () => {
      clearTimeout(logoutTimer);
      clearTimeout(warnTimer);
      warnTimer = setTimeout(() => {
        notify('Sesi Anda akan berakhir dalam 1 menit karena tidak ada aktivitas.', 'err');
      }, IDLE_LIMIT_MS - WARN_BEFORE_MS);
      logoutTimer = setTimeout(() => {
        handleLogout();
      }, IDLE_LIMIT_MS);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimers, { passive: true }));
    resetTimers();

    return () => {
      clearTimeout(logoutTimer);
      clearTimeout(warnTimer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimers));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleTambahUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ADD_USER',
        username: newUsername,
        nama: newNama,
        email: newEmail, // <-- tambahkan ini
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
      setNewEmail(''); // <-- tambahkan ini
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
    <div className="h-screen overflow-hidden flex bg-sky-100 text-slate-800 text-xs">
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
        className={`fixed top-0 left-0 z-40 h-screen bg-gradient-to-b from-sky-800 via-sky-700 to-blue-800 text-white flex flex-col justify-between transition-all duration-200 ease-out shadow-2xl shrink-0 ${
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
              <img
                src="/icon.png"
                alt="Logo BST Purwokerto"
                className="w-9 h-9 object-contain rounded-xl bg-white p-0.5 shrink-0 shadow-sm"
              />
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
            {menuItems
              .filter((item) => {
                if (item.key === 'penampung' && user?.role !== 'PUSAT') return false;
                if (item.key === 'laporan' && user?.role === 'STAF_CABANG') return false;
                return true;
              })
              .map((item) => {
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
                {user?.role === 'PUSAT'
                  ? 'Akses Pusat (6 Cabang)'
                  : `${user?.role === 'STAF_CABANG' ? 'Staf' : 'Admin'} Cabang ${user?.cabang || '-'}`}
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
      <div
        className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden transition-all duration-200 ${
          sidebarPinned ? 'md:pl-60' : 'md:pl-[68px]'
        }`}
      >
        {/* TOPBAR MOBILE SAJA (DESKTOP LANGSUNG GUNAKAN HEADER MASING-MASING HALAMAN) */}
        <div className="md:hidden bg-blue-950 text-white px-3 py-1.5 flex items-center justify-between sticky top-0 z-20 shrink-0">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="px-2 py-1 rounded bg-sky-700 font-bold text-xs"
          >
            ☰ Menu
          </button>
          {CabangSelectorCompact}
        </div>

        {/* ISI HALAMAN SESUAI MENU SIDEBAR */}
        <main className="flex-1 flex flex-col min-h-0 overflow-hidden bg-sky-100">
          {/* ==================== 0. DASHBOARD UTAMA ==================== */}
          {activeMenu === 'dashboard' && (
            <DashboardTab
              user={user}
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              todayWibISO={todayWibISO}
            />
          )}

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

          {/* ==================== 3. BARANG KIRIM ==================== */}
          {activeMenu === 'kirim' && (
            <KirimTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              fmtRp={fmtRp}
              parseNum={parseNum}
              notify={notify}
              setEditKirimItem={setEditKirimItem}
              reloadTrigger={kirimReloadTrigger}
            />
          )}
          
          {/* ==================== 4. TAGIHAN CUSTOMER ==================== */}
          {activeMenu === 'tagihan' && (
            <TagihanTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              fmtRp={fmtRp}
              onOpenLunas={(t) => {
                setModalLunasItem(t);
                setLunasNominal(String(t.nominalTagihanDefault ?? t.sisaTagihan ?? t.nominalTagihan));
                setLunasMetode('TRANSFER');
                setLunasKet('');
              }}
              reloadTrigger={tagihanReloadTrigger}
            />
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
              userRole={user?.role}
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
          {activeMenu === 'laporan' && user?.role !== 'STAF_CABANG' && (
            <LaporanTab
              activeCabang={activeCabang}
              CabangSelectorCompact={CabangSelectorCompact}
              fmtRp={fmtRp}
              todayWibISO={todayWibISO}
              notify={notify}
            />
          )}
          
          {/* ==================== 10. KAS PENAMPUNG ==================== */}
          {activeMenu === 'penampung' && user?.role === 'PUSAT' && (
            <KasPenampungTab fmtRp={fmtRp} notify={notify} />
          )}

          {/* ==================== 9. PENGATURAN APLIKASI & USER ==================== */}
          {activeMenu === 'pengaturan' && (
            <PengaturanTab
              user={user}
              CABANG_LIST={CABANG_LIST}
              userList={userList}
              loadingUsers={loadingUsers}
              loadUsers={loadUsers}
              handleGantiPassword={handleGantiPassword}
              handleTambahUser={handleTambahUser}
              handleHapusUser={handleHapusUser}
              newUsername={newUsername}
              setNewUsername={setNewUsername}
              newNama={newNama}
              setNewNama={setNewNama}
              newRole={newRole}
              setNewRole={setNewRole}
              newUserCabang={newUserCabang}
              setNewUserCabang={setNewUserCabang}
              newUserPass={newUserPass}
              setNewUserPass={setNewUserPass}
              newEmail={newEmail}
              setNewEmail={setNewEmail}
            />
          )}
        </main>
      </div>

      {/* MODAL AMBIL GUDANG (AG) */}
      {openModalAg && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={simpanAg}
            noValidate
            className="bg-white rounded-xl shadow-xl w-full max-w-2xl p-5 space-y-3"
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
            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="block font-bold mb-1">
                  Nama Pengambil / Penerima Aktual *
                </label>
                <input
                  type="text"
                  value={agPenerima}
                  onChange={(e) => setAgPenerima(e.target.value)}
                  className="w-full px-2.5 py-1.5 border rounded uppercase"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Lead Time (Hr) *</label>
                <input
                  type="number"
                  min={0}
                  value={agLeadTime}
                  onChange={(e) => setAgLeadTime(e.target.value)}
                  placeholder="0, 1, 2..."
                  className="w-full px-2.5 py-1.5 border rounded"
                  required
                />
              </div>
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
            {agResiNorm && (
              <div className="rounded-lg border border-slate-200 overflow-x-auto text-xs">
                <table className="w-full">
                  <thead className="bg-slate-800 text-white">
                    <tr>
                      <th className="p-1.5 text-left">Status Validasi</th>
                      <th className="p-1.5 text-left">Tgl Masuk</th>
                      <th className="p-1.5 text-left">Penerima Resi</th>
                      <th className="p-1.5 text-center">Koli</th>
                      <th className="p-1.5 text-right">Kg / M3</th>
                      <th className="p-1.5 text-right">Tujuan (COD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agManifesMatch ? (
                      <tr className="bg-emerald-50 text-emerald-950">
                        <td className="p-1.5 font-bold text-emerald-700 whitespace-nowrap">
                          ✅ SIAP
                        </td>
                        <td className="p-1.5 whitespace-nowrap">
                          {agManifesMatch.tglMasuk || '-'}
                        </td>
                        <td
                          className="p-1.5 max-w-[160px] truncate font-medium"
                          title={agManifesMatch.penerima || '-'}
                        >
                          {agManifesMatch.penerima || '-'}
                        </td>
                        <td className="p-1.5 text-center font-bold">
                          {agManifesMatch.coly ?? 0}
                        </td>
                        <td className="p-1.5 text-right whitespace-nowrap">
                          {agManifesMatch.kg ?? 0} / {agManifesMatch.m3 ?? 0}
                        </td>
                        <td className="p-1.5 text-right font-bold whitespace-nowrap">
                          Rp {Number(agManifesMatch.tujuan || 0).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ) : (
                      <tr className="bg-rose-50 text-rose-900">
                        <td colSpan={6} className="p-2 font-bold">
                          ❌ LOSCHECK — Resi{' '}
                          <span className="underline">{agResiNorm}</span> belum ada
                          di Barang Terima (Manifes). Saat disimpan akan otomatis
                          membuka form lengkapi Loscheck.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={tambahResiAg}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-xs"
              >
                + Tambah Resi ke Daftar
              </button>
            </div>

            {agItems.length > 0 && (
              <div className="rounded-lg border border-slate-300 overflow-x-auto text-xs">
                <div className="bg-slate-100 px-2 py-1 font-bold text-slate-700 border-b">
                  Daftar Resi AG ({agItems.length} Resi)
                </div>
                <table className="w-full">
                  <thead className="bg-slate-700 text-white">
                    <tr>
                      <th className="p-1.5 text-left">Resi</th>
                      <th className="p-1.5 text-left">Status</th>
                      <th className="p-1.5 text-left">Pengambil</th>
                      <th className="p-1.5 text-right">Tujuan</th>
                      <th className="p-1.5 text-center">Bayar</th>
                      <th className="p-1.5 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agItems.map((it) => (
                      <tr key={it.resi} className="border-t bg-white">
                        <td className="p-1.5 font-bold whitespace-nowrap">
                          {it.resi}
                        </td>
                        <td className="p-1.5 whitespace-nowrap">
                          {it.isReady ? (
                            <span className="text-emerald-700 font-bold">✅ SIAP</span>
                          ) : (
                            <span className="text-rose-700 font-bold">❌ LOSCHECK</span>
                          )}
                        </td>
                        <td className="p-1.5 truncate max-w-[120px]">
                          {it.penerimaAktual}
                        </td>
                        <td className="p-1.5 text-right font-bold whitespace-nowrap">
                          Rp {Number(it.tujuanNom || 0).toLocaleString('id-ID')}
                        </td>
                        <td className="p-1.5 text-center">{it.bayar}</td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => hapusResiAg(it.resi)}
                            className="text-rose-600 font-bold hover:underline"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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
                  className="px-4 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold ..."
                >
                  💾 Simpan Perubahan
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
                    <th className="p-2 text-right w-20">Kg *</th>
                    <th className="p-2 text-right w-20">M3 *</th>
                    <th className="p-2 text-right w-28">Tunai (Rp)</th>
                    <th className="p-2 text-right w-28">Tujuan/COD (Rp)</th>
                    <th className="p-2 text-right w-28">VA (Rp)</th>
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
                          value={lc.tunai ?? ''}
                          onChange={(e) => {
                            const next = [...loscheckModalItems];
                            next[idx] = { ...next[idx], tunai: e.target.value };
                            setLoscheckModalItems(next);
                          }}
                          placeholder="0"
                          className="w-full px-2 py-1 border border-slate-300 rounded text-right font-bold bg-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          value={lc.tujuanNom ?? ''}
                          onChange={(e) => {
                            const next = [...loscheckModalItems];
                            next[idx] = { ...next[idx], tujuanNom: e.target.value };
                            setLoscheckModalItems(next);
                          }}
                          placeholder="0"
                          className="w-full px-2 py-1 border border-amber-400 rounded text-right font-bold bg-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          value={lc.va ?? ''}
                          onChange={(e) => {
                            const next = [...loscheckModalItems];
                            next[idx] = { ...next[idx], va: e.target.value };
                            setLoscheckModalItems(next);
                          }}
                          placeholder="0"
                          className="w-full px-2 py-1 border border-slate-300 rounded text-right font-bold bg-white"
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