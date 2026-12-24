'use client';

import React, { useEffect, useState } from 'react';

export type UserRole = 'PUSAT' | 'ADMIN_CABANG' | 'STAF_CABANG';

interface PengaturanTabProps {
  user: {
    id: any;
    username: string;
    nama: string;
    role: string;
    cabang?: string;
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
}: PengaturanTabProps) {
  const [myNewPass, setMyNewPass] = useState('');
  const [myConfirmPass, setMyConfirmPass] = useState('');
  const [passError, setPassError] = useState('');

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  return (
    <div className="bg-sky-100 h-full w-full flex flex-col overflow-hidden text-xs">
      {/* 1. HEADER UTAMA (TERKUNCI DIAM DI ATAS) */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-sky-900 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-extrabold text-sm text-white tracking-tight truncate">
            ⚙️ Pengaturan &amp; Manajemen Akun —{' '}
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
            onClick={loadUsers}
            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-[11px] shadow-xs cursor-pointer transition"
          >
            🔄 Muat Ulang
          </button>
        </div>
      </div>

      {/* 2. STRIP UBAH PASSWORD AKUN SENDIRI (BIRU MUDA, TERKUNCI DIAM) */}
      <div className="bg-sky-100 border-b border-sky-200 px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-extrabold text-sky-950">🔐 Ubah Password:</span>
          <input
            type="password"
            value={myNewPass}
            onChange={(e) => setMyNewPass(e.target.value)}
            placeholder="Password baru (min 8 char: A-Z, a-z, 0-9)"
            className="w-60 px-2.5 py-1 border border-sky-300 rounded-lg bg-white text-[11px]"
          />
          <input
            type="password"
            value={myConfirmPass}
            onChange={(e) => setMyConfirmPass(e.target.value)}
            placeholder="Ulangi password baru"
            className="w-48 px-2.5 py-1 border border-sky-300 rounded-lg bg-white text-[11px]"
          />
          <button
            type="button"
            onClick={onSaveMyPassword}
            className="px-3 py-1 bg-sky-800 hover:bg-sky-900 text-white font-bold rounded-lg text-[11px] cursor-pointer"
          >
            💾 Simpan Password
          </button>
        </div>
        {passError && (
          <p className="text-[11px] font-bold text-rose-700">{passError}</p>
        )}
      </div>

      {/* 3. KONTEN UTAMA (EDGE-TO-EDGE, SCROLL DI DALAM) */}
      <div className="flex-1 min-h-0 flex flex-col overflow-auto bg-white divide-y divide-sky-200">
        {/* FORM TAMBAH USER (KHUSUS PUSAT) */}
        {user.role === 'PUSAT' && (
          <form
            onSubmit={handleTambahUser}
            className="px-4 py-2.5 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end text-[11px] shrink-0"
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
                placeholder="Min 8 char (A-Z, a-z, 0-9)"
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
                  <th className="p-2 text-center">Role</th>
                  <th className="p-2 text-left">Cabang</th>
                  <th className="p-2 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingUsers ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-500">
                      Memuat daftar user...
                    </td>
                  </tr>
                ) : (
                  userList.map((u) => (
                    <tr key={u.id} className="hover:bg-sky-50/60">
                      <td className="p-2 font-bold text-sky-900">{u.username}</td>
                      <td className="p-2 font-semibold">{u.nama}</td>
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
    </div>
  );
}