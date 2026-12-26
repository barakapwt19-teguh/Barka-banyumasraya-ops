'use client';

import React, { useCallback, useEffect, useState } from 'react';

export type UserRole = 'PUSAT' | 'ADMIN_CABANG' | 'STAF_CABANG';

interface PengaturanTabProps {
  user: {
    id: any;
    username: string;
    nama: string;
    role: string;
    cabang?: string;
    email?: string;
  };
  CABANG_LIST: readonly string[];
  userList: any[];
  loadingUsers: boolean;
  loadUsers: () => void;
  handleGantiPassword: (userId: any, newPass: string) => void;
  handleTambahUser: (e: React.FormEvent) => void;
  handleHapusUser: (userId: any, username: string) => void;
  newUsername: string;
  setNewUsername: (val: string) => void;
  newNama: string;
  setNewNama: (val: string) => void;
  newRole: UserRole;
  setNewRole: (val: UserRole) => void;
  newUserCabang: string;
  setNewUserCabang: (val: string) => void;
  newUserPass: string;
  setNewUserPass: (val: string) => void;
  newEmail?: string;
  setNewEmail?: (val: string) => void;
}

export default function PengaturanTab({
  user,
  CABANG_LIST,
  userList,
  loadingUsers,
  loadUsers,
  handleGantiPassword,
  handleTambahUser,
  handleHapusUser,
  newUsername,
  setNewUsername,
  newNama,
  setNewNama,
  newRole,
  setNewRole,
  newUserCabang,
  setNewUserCabang,
  newUserPass,
  setNewUserPass,
  newEmail = '',
  setNewEmail,
}: PengaturanTabProps) {
  const [subTab, setSubTab] = useState<'akun' | 'audit'>('akun');
  const [myNewPass, setMyNewPass] = useState('');
  const [myConfirmPass, setMyConfirmPass] = useState('');
  const [passError, setPassError] = useState('');

  // State Audit Log (Khusus PUSAT)
  const [auditRows, setAuditRows] = useState<any[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditBulan, setAuditBulan] = useState(() =>
    new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7)
  );
  const [auditCabang, setAuditCabang] = useState('ALL');
  const [auditModul, setAuditModul] = useState('ALL');
  const [auditAksi, setAuditAksi] = useState('ALL');
  const [auditQ, setAuditQ] = useState('');
  const [expandedAuditId, setExpandedAuditId] = useState<number | null>(null);

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAuditLogs = useCallback(async () => {
    if (user.role !== 'PUSAT') return;
    setLoadingAudit(true);
    try {
      const params = new URLSearchParams({
        bulan: auditBulan,
        cabang: auditCabang,
        modul: auditModul,
        aksi: auditAksi,
        limit: '250',
      });
      if (auditQ.trim()) params.set('q', auditQ.trim());
      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      const data = await res.json();
      if (data.ok) setAuditRows(data.rows || []);
    } finally {
      setLoadingAudit(false);
    }
  }, [user.role, auditBulan, auditCabang, auditModul, auditAksi, auditQ]);

  useEffect(() => {
    if (subTab === 'audit' && user.role === 'PUSAT') {
      loadAuditLogs();
    }
  }, [subTab, user.role, loadAuditLogs]);

  async function bersihkanLogLama() {
    if (!confirm('Hapus semua log aktivitas yang lebih lama dari 180 hari (6 bulan)?')) return;
    const res = await fetch('/api/audit-logs?olderThanDays=180', { method: 'DELETE' });
    const data = await res.json();
    if (data.ok) {
      alert(`${data.message} (${data.deleted} baris dihapus)`);
      loadAuditLogs();
    }
  }

  const isStrong = (pwd: string) =>
    pwd.length >= 8 && /[a-z]/.test(pwd) && /[A-Z]/.test(pwd) && /[0-9]/.test(pwd);

  const onSaveMyPassword = () => {
    if (!isStrong(myNewPass)) {
      setPassError('Minimal 8 karakter, wajib kombinasi huruf besar, huruf kecil, dan angka.');
      return;
    }
    if (myNewPass !== myConfirmPass) {
      setPassError('Konfirmasi password tidak cocok.');
      return;
    }
    setPassError('');
    handleGantiPassword(user.id, myNewPass);
    setMyNewPass('');
    setMyConfirmPass('');
  };

  const roleBadge = (role: string) => {
    if (role === 'PUSAT') return 'bg-amber-100 text-amber-800';
    if (role === 'ADMIN_CABANG') return 'bg-sky-100 text-sky-800';
    return 'bg-slate-100 text-slate-700';
  };

  const aksiBadge = (aksi: string) => {
    const a = String(aksi || '').toUpperCase();
    if (a === 'TAMBAH') return 'bg-emerald-100 text-emerald-800';
    if (a === 'EDIT') return 'bg-amber-100 text-amber-900';
    if (a === 'HAPUS') return 'bg-rose-100 text-rose-800';
    if (a === 'LOGIN' || a === 'LOGOUT') return 'bg-sky-100 text-sky-800';
    return 'bg-slate-100 text-slate-700';
  };

  const formatJsonPretty = (raw: any) => {
    if (!raw) return '-';
    try {
      return JSON.stringify(typeof raw === 'string' ? JSON.parse(raw) : raw, null, 2);
    } catch {
      return String(raw);
    }
  };

  return (
    <div className="bg-sky-100 h-full w-full flex flex-col overflow-hidden text-xs">
      {/* 1. HEADER UTAMA (TERKUNCI DIAM DI ATAS) */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-extrabold text-sm text-white tracking-tight truncate">
            ⚙️ Pengaturan &amp; Kontrol Akun —{' '}
            <span className="text-amber-300">{user.nama}</span>{' '}
            <span className="text-sky-200 font-bold text-xs">({user.username})</span>
          </h2>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <span
            className={`px-2 py-1 rounded-lg font-extrabold text-[10.5px] ${roleBadge(user.role)}`}
          >
            {user.role}
          </span>
          <button
            type="button"
            onClick={() => (subTab === 'audit' ? loadAuditLogs() : loadUsers())}
            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-[11px] shadow-xs cursor-pointer transition"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* 2. STRIP SUB-TAB (BIRU MUDA, TERKUNCI DIAM) */}
      <div className="bg-sky-100 border-b border-sky-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setSubTab('akun')}
            className={`px-3 py-1 rounded-lg font-extrabold border transition cursor-pointer ${
              subTab === 'akun'
                ? 'bg-sky-800 text-white border-sky-800 shadow-2xs'
                : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-50'
            }`}
          >
            👥 Akun &amp; Password ({userList.length})
          </button>
          {user.role === 'PUSAT' && (
            <button
              type="button"
              onClick={() => setSubTab('audit')}
              className={`px-3 py-1 rounded-lg font-extrabold border transition cursor-pointer ${
                subTab === 'audit'
                  ? 'bg-indigo-900 text-white border-indigo-900 shadow-2xs'
                  : 'bg-white border-indigo-300 text-indigo-950 hover:bg-indigo-50'
              }`}
            >
              📋 Log Aktivitas User ({auditRows.length})
            </button>
          )}
        </div>

        {/* Form Ubah Password Cepat saat di sub-tab akun */}
        {subTab === 'akun' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-extrabold text-sky-950 hidden md:inline">🔐 Password Baru:</span>
            <input
              type="password"
              value={myNewPass}
              onChange={(e) => setMyNewPass(e.target.value)}
              placeholder="Min 8 char (A-Z, a-z, 0-9)"
              className="w-44 px-2 py-1 border border-sky-300 rounded-lg bg-white text-[11px]"
            />
            <input
              type="password"
              value={myConfirmPass}
              onChange={(e) => setMyConfirmPass(e.target.value)}
              placeholder="Ulangi password"
              className="w-36 px-2 py-1 border border-sky-300 rounded-lg bg-white text-[11px]"
            />
            <button
              type="button"
              onClick={onSaveMyPassword}
              className="px-2.5 py-1 bg-sky-800 hover:bg-sky-900 text-white font-bold rounded-lg text-[11px] cursor-pointer"
            >
              💾 Simpan
            </button>
          </div>
        )}

        {/* Tombol Bersihkan Log Lama saat di sub-tab audit */}
        {subTab === 'audit' && user.role === 'PUSAT' && (
          <button
            type="button"
            onClick={bersihkanLogLama}
            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-bold rounded-lg text-[11px] cursor-pointer"
          >
            🧹 Bersihkan Log &gt; 6 Bln
          </button>
        )}
      </div>

      {passError && subTab === 'akun' && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-1 text-[11px] font-bold text-rose-700 shrink-0">
          ⚠️ {passError}
        </div>
      )}

      {/* 3. KONTEN UTAMA */}
      {subTab === 'akun' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-auto bg-white divide-y divide-sky-200">
          {/* FORM TAMBAH USER (KHUSUS PUSAT) */}
          {user.role === 'PUSAT' && (
            <form
              onSubmit={handleTambahUser}
              className="px-4 py-2.5 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 items-end text-[11px] shrink-0"
            >
              <div>
                <label className="block font-bold mb-0.5 text-slate-700">Username *</label>
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="misal: bms2"
                  className="w-full px-2.5 py-1 border border-slate-300 rounded bg-white lowercase"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-0.5 text-slate-700">Nama Lengkap *</label>
                <input
                  type="text"
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  placeholder="Admin Banyumas Selatan"
                  className="w-full px-2.5 py-1 border border-slate-300 rounded bg-white"
                  required
                />
              </div>
              {setNewEmail && (
                <div>
                  <label className="block font-bold mb-0.5 text-slate-700">Email (OTP &amp; Log)</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="admin@baraka.co.id"
                    className="w-full px-2.5 py-1 border border-slate-300 rounded bg-white lowercase"
                  />
                </div>
              )}
              <div>
                <label className="block font-bold mb-0.5 text-slate-700">Hak Akses</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-2.5 py-1 border border-slate-300 rounded bg-white font-bold"
                >
                  <option value="ADMIN_CABANG">ADMIN_CABANG</option>
                  <option value="STAF_CABANG">STAF_CABANG</option>
                  <option value="PUSAT">PUSAT (SEMUA CABANG)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-0.5 text-slate-700">Cabang</label>
                <select
                  value={newUserCabang}
                  disabled={newRole === 'PUSAT'}
                  onChange={(e) => setNewUserCabang(e.target.value)}
                  className="w-full px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-50"
                >
                  {CABANG_LIST.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-0.5 text-slate-700">Password Awal *</label>
                <input
                  type="text"
                  value={newUserPass}
                  onChange={(e) => setNewUserPass(e.target.value)}
                  placeholder="Min 8 char"
                  className="w-full px-2.5 py-1 border border-slate-300 rounded bg-white"
                  required
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded cursor-pointer"
              >
                ➕ Tambah Akun
              </button>
            </form>
          )}

          {/* TABEL MANAJEMEN USER */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-4 py-1.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="font-extrabold text-[11px] text-sky-950">
                👥 Daftar Akun User (6 Cabang &amp; Pusat)
              </span>
              <span className="text-[10.5px] text-slate-500">
                <strong>PUSAT</strong>: semua cabang • <strong>ADMIN_CABANG</strong>: akses penuh cabang •{' '}
                <strong>STAF_CABANG</strong>: operasional harian
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full border-collapse whitespace-nowrap text-[11px]">
                <thead className="bg-sky-800 text-white sticky top-0 z-10">
                  <tr>
                    <th className="p-2 text-left">Username</th>
                    <th className="p-2 text-left">Nama Lengkap</th>
                    <th className="p-2 text-left">Email</th>
                    <th className="p-2 text-center">Role</th>
                    <th className="p-2 text-left">Cabang</th>
                    <th className="p-2 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500">
                        Memuat daftar user...
                      </td>
                    </tr>
                  ) : (
                    userList.map((u) => (
                      <tr key={u.id} className="hover:bg-sky-50/60">
                        <td className="p-2 font-bold text-sky-900">{u.username}</td>
                        <td className="p-2 font-semibold">{u.nama}</td>
                        <td className="p-2 text-slate-600">{u.email || '-'}</td>
                        <td className="p-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${roleBadge(
                              u.role
                            )}`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="p-2 font-bold">{u.cabang}</td>
                        <td className="p-2 text-center space-x-1.5">
                          {user.role === 'PUSAT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleGantiPassword(u.id, 'Baraka2026')}
                                className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-bold cursor-pointer"
                              >
                                Reset ke Baraka2026
                              </button>
                              {u.id !== user.id && (
                                <button
                                  type="button"
                                  onClick={() => handleHapusUser(u.id, u.username)}
                                  className="px-2 py-0.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded font-bold cursor-pointer"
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

          {/* STRIP RINGKASAN PARAMETER ATURAN BISNIS AKTIF */}
          <div className="bg-sky-50/70 px-4 py-2.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] shrink-0">
            <div>
              <p className="font-extrabold text-sky-950">⚖️ Tarif Dasar Fee Terima</p>
              <p className="text-[10.5px] text-slate-600 mt-0.5">
                Awalan <strong>&quot;K&quot;</strong>: <strong>Rp 1.700/Kg</strong> • Reguler:{' '}
                <strong>Rp 2.350/Kg</strong> • Konversi: <strong>1 M3 = 250 Kg</strong>
              </p>
            </div>
            <div>
              <p className="font-extrabold text-sky-950">⏱️ Persentase Lead Time</p>
              <p className="text-[10.5px] text-slate-600 mt-0.5">
                1–2 Hr: <strong>100%</strong> • 3 Hr: <strong>50%</strong> • 4 Hr: <strong>0%</strong> • 5 Hr:{' '}
                <strong>-25%</strong> • 6 Hr: <strong>-50%</strong> • &ge;7 Hr: <strong>-100%</strong>
              </p>
            </div>
            <div>
              <p className="font-extrabold text-sky-950">🏢 Cakupan Operasional (6 Cabang)</p>
              <p className="text-[10.5px] text-slate-600 mt-0.5">
                Purwokerto, Cilacap, Purbalingga, Banjarnegara, Kebumen, dan Banyumas Selatan.
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* SUB-TAB AUDIT LOG (KHUSUS PUSAT) */
        <div className="flex-1 min-h-0 flex flex-col bg-white">
          {/* Bar Filter Audit Log */}
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 text-[11px] shrink-0">
            <input
              type="month"
              value={auditBulan}
              onChange={(e) => setAuditBulan(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded bg-white font-bold"
            />
            <select
              value={auditCabang}
              onChange={(e) => setAuditCabang(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded bg-white font-bold"
            >
              <option value="ALL">SEMUA CABANG</option>
              {CABANG_LIST.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={auditModul}
              onChange={(e) => setAuditModul(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded bg-white font-bold"
            >
              <option value="ALL">SEMUA MODUL</option>
              <option value="TERIMA">TERIMA</option>
              <option value="KIRIM">KIRIM</option>
              <option value="KAS_GUDANG">KAS_GUDANG</option>
              <option value="PENAMPUNG">PENAMPUNG</option>
              <option value="ARMADA">ARMADA</option>
              <option value="LAPORAN">LAPORAN</option>
              <option value="HR">HR</option>
              <option value="USERS">USERS</option>
            </select>
            <select
              value={auditAksi}
              onChange={(e) => setAuditAksi(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded bg-white font-bold"
            >
              <option value="ALL">SEMUA AKSI</option>
              <option value="TAMBAH">TAMBAH</option>
              <option value="EDIT">EDIT</option>
              <option value="HAPUS">HAPUS</option>
              <option value="LOGIN">LOGIN</option>
              <option value="RESET_PASSWORD">RESET_PASSWORD</option>
              <option value="GANTI_PASSWORD">GANTI_PASSWORD</option>
            </select>
            <input
              type="text"
              value={auditQ}
              onChange={(e) => setAuditQ(e.target.value)}
              placeholder="Cari user / email / resi / ringkasan..."
              className="flex-1 min-w-[180px] px-2.5 py-1 border border-slate-300 rounded bg-white"
            />
            <button
              type="button"
              onClick={loadAuditLogs}
              className="px-3 py-1 bg-indigo-900 hover:bg-indigo-950 text-white font-bold rounded cursor-pointer"
            >
              🔍 Filter
            </button>
          </div>

          {/* Tabel Audit Log */}
          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full border-collapse whitespace-nowrap text-[11px]">
              <thead className="bg-indigo-900 text-white sticky top-0 z-10">
                <tr>
                  <th className="p-2 text-left">Waktu (WIB)</th>
                  <th className="p-2 text-left">User &amp; Email</th>
                  <th className="p-2 text-left">Cabang</th>
                  <th className="p-2 text-center">Modul</th>
                  <th className="p-2 text-center">Aksi</th>
                  <th className="p-2 text-left">Ringkasan Aktivitas</th>
                  <th className="p-2 text-center">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingAudit ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      Memuat log aktivitas user...
                    </td>
                  </tr>
                ) : auditRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      Belum ada log aktivitas untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  auditRows.map((row) => {
                    const hasDetail = Boolean(row.data_lama || row.data_baru);
                    const isOpen = expandedAuditId === row.id;
                    return (
                      <React.Fragment key={row.id}>
                        <tr className="hover:bg-indigo-50/40">
                          <td className="p-1.5 font-mono text-[10.5px] text-slate-700">
                            {row.created_at}
                          </td>
                          <td className="p-1.5">
                            <span className="font-bold text-slate-900">{row.user_nama || row.username}</span>
                            <span className="block text-[10px] text-slate-500">
                              {row.username}
                              {row.user_email ? ` • ${row.user_email}` : ''}
                            </span>
                          </td>
                          <td className="p-1.5 font-bold text-blue-950">{row.cabang || '-'}</td>
                          <td className="p-1.5 text-center">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-[10px]">
                              {row.modul}
                            </span>
                          </td>
                          <td className="p-1.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded font-extrabold text-[10px] ${aksiBadge(
                                row.aksi
                              )}`}
                            >
                              {row.aksi}
                            </span>
                          </td>
                          <td className="p-1.5 text-slate-800 max-w-md truncate" title={row.ringkasan}>
                            {row.ringkasan}
                            {row.target_id && (
                              <span className="ml-1 text-[10px] text-slate-400 font-mono">
                                [#{row.target_id}]
                              </span>
                            )}
                          </td>
                          <td className="p-1.5 text-center">
                            {hasDetail ? (
                              <button
                                type="button"
                                onClick={() => setExpandedAuditId(isOpen ? null : row.id)}
                                className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-bold text-[10px] cursor-pointer"
                              >
                                {isOpen ? '▲ Tutup' : '▼ Lihat'}
                              </button>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={7} className="bg-slate-50 p-3">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div className="bg-white border border-rose-200 rounded p-2">
                                  <div className="text-[10px] font-extrabold text-rose-800 mb-1">
                                    Data Sebelumnya (Lama):
                                  </div>
                                  <pre className="text-[10px] text-slate-700 overflow-auto max-h-48 whitespace-pre-wrap">
                                    {formatJsonPretty(row.data_lama)}
                                  </pre>
                                </div>
                                <div className="bg-white border border-emerald-200 rounded p-2">
                                  <div className="text-[10px] font-extrabold text-emerald-800 mb-1">
                                    Data Sesudahnya (Baru):
                                  </div>
                                  <pre className="text-[10px] text-slate-700 overflow-auto max-h-48 whitespace-pre-wrap">
                                    {formatJsonPretty(row.data_baru)}
                                  </pre>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}