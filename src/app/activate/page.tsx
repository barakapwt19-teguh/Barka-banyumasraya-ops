'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

function ActivateForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [resending, setResending] = useState(false);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak sama.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/activate-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp, newPassword }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || 'Gagal mengaktifkan akun');
      } else {
        setSuccess(data.message || 'Akun aktif! Mengalihkan ke halaman login...');
        setTimeout(() => router.push('/login'), 1500);
      }
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    if (!email.trim()) {
        setError('Isi kolom Email Terdaftar terlebih dahulu.');
        return;
    }
    setResending(true);
    setError('');
    setSuccess('');
    try {
        const res = await fetch('/api/auth/resend-activation-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!data.ok) {
        setError(data.error || 'Gagal mengirim ulang OTP');
        } else {
        setOtp('');
        setSuccess(data.message || 'Kode OTP baru telah dikirim ke email Anda.');
        }
    } catch {
        setError('Gagal terhubung ke server.');
    } finally {
        setResending(false);
    }
 }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 px-4">
      <div className="w-full max-w-sm bg-white rounded-xl shadow-xl p-6 border border-slate-200">
        <div className="text-center mb-6">
          <div className="inline-block bg-blue-900 text-white text-xs font-bold px-3 py-1 rounded-full mb-2">
            BARAKA EXPRESS BANYUMAS RAYA
          </div>
          <h1 className="text-xl font-extrabold text-slate-800">
            Aktivasi Akun &amp; Buat Password
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Masukkan kode OTP dari email dan buat password Anda sendiri
          </p>
        </div>

        {error && (
          <div className="mb-4 p-2.5 rounded bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
            {success}
          </div>
        )}

        <form onSubmit={handleActivate} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Email Terdaftar</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Kode OTP (6 Digit)</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className="w-full px-3 py-2 text-center tracking-[0.4em] font-bold text-base border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Password Baru</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 karakter (huruf besar, kecil, angka)"
                className="w-full px-3 py-2 pr-12 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                required
              />
              <button
                type="button"
                onClick={() => setShowPass((p) => !p)}
                className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showPass ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Konfirmasi Password
            </label>
            <input
              type={showPass ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password baru"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-lg transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Memproses...' : 'Verifikasi & Aktifkan Akun'}
          </button>

          <div className="flex items-center justify-between text-xs pt-1">
            <button
                type="button"
                onClick={handleResendOtp}
                disabled={resending}
                className="font-semibold text-blue-700 hover:underline disabled:opacity-50 cursor-pointer"
            >
                {resending ? 'Mengirim ulang...' : 'Kirim ulang OTP'}
            </button>
            <Link
                href="/login"
                className="font-semibold text-slate-600 hover:text-slate-900"
            >
                ← Kembali ke Login
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-900" />}>
      <ActivateForm />
    </Suspense>
  );
}