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
    <div className="space-y-4">
      {/* KARTU 1: UBAH PASSWORD AKUN SENDIRI */}
      <div className="bg-white rounded-2xl border border-sky-200 shadow-sm p-4 space-y-3">
        <h2 className="font-bold text-sm text-sky-950">
          🔐 Keamanan Akun Login ({user.nama} — {user.username})
        </h2>
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="w-64">
            <label className="block font-bold mb-1 text-slate-600 text-xs">
              Password Baru
            </label>
            <input
              type="password"
              value={myNewPass}
              onChange={(e) => setMyNewPass(e.target.value)}
              placeholder="Min 8 char (A-Z, a-z, 0-9)"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div className="w-64">
            <label className="block font-bold mb-1 text-slate-600 text-xs">
              Ulangi Password Baru
            </label>
            <input
              type="password"
              value={myConfirmPass}
              onChange={(e) => setMyConfirmPass(e.target.value)}
              placeholder="Ketik ulang password baru"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <button
            type="button"
            onClick={onSaveMyPassword}
            className="px-4 py-1.5 bg-sky-700 hover:bg-sky-800 text-white font-bold rounded-lg text-xs cursor-pointer"
          >
            💾 Simpan Password Baru
          </button>
        </div>
        {passError && (
          <p className="text-[11px] font-bold text-rose-600">{passError}</p>
        )}
      </div>

      {/* KARTU 2: MANAJEMEN USER CABANG & PUSAT */}
      <div className="bg-white rounded-2xl border border-sky-200 shadow-sm p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm text-sky-950">
              👥 Manajemen Akun User (6 Cabang &amp; Pusat)
            </h2>
            <p className="text-[11px] text-slate-500">
              Role: <strong>PUSAT</strong> (semua cabang), <strong>ADMIN_CABANG</strong> (akses penuh cabang termasuk HR &amp; Laporan),{' '}
              <strong>STAF_CABANG</strong> (operasional harian).
            </p>
          </div>
          <button
            type="button"
            onClick={loadUsers}
            className="px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white font-bold rounded-lg text-xs cursor-pointer"
          >
            🔄 Muat Ulang
          </button>
        </div>

        {user.role === 'PUSAT' && (
          <form
            onSubmit={handleTambahUser}
            className="p-3 bg-sky-50/80 border border-sky-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end text-xs"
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
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full px-2.5 py-1.5 border rounded-lg bg-white font-bold"
              >
                <option value="ADMIN_CABANG">ADMIN_CABANG</option>
                <option value="STAF_CABANG">STAF_CABANG</option>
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
                placeholder="Min 8 char (A-Z, a-z, 0-9)"
                className="w-full px-2.5 py-1.5 border rounded-lg bg-white"
                required
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg cursor-pointer"
            >
              ➕ Tambah Akun
            </button>
          </form>
        )}

        <div className="overflow-auto border border-slate-200 rounded-xl">
          <table className="w-full border-collapse whitespace-nowrap text-xs">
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
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${roleBadge(u.role)}`}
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

      {/* KARTU 3: RINGKASAN PARAMETER ATURAN BISNIS AKTIF */}
      <div className="bg-white rounded-2xl border border-sky-200 shadow-sm p-4 space-y-2.5">
        <h2 className="font-bold text-sm text-sky-950">
          ⚖️ Parameter Aturan Bisnis &amp; Tarif Operasional (Aktif)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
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
  );
}