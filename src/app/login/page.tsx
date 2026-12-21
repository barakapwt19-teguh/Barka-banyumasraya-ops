'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [captchaQuestion, setCaptchaQuestion] = useState('Memuat...');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fetchedRef = useRef(false);

  const loadCaptcha = useCallback(async () => {
    setCaptchaAnswer('');
    try {
      const res = await fetch(`/api/auth/captcha?t=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json();
      if (data.ok) setCaptchaQuestion(data.question);
    } catch {
      setCaptchaQuestion('Gagal memuat');
    }
  }, []);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    loadCaptcha();
  }, [loadCaptcha]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password, captchaAnswer }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || 'Login gagal');
        loadCaptcha(); // acak ulang CAPTCHA setiap kali gagal
      } else {
        router.push('/');
        router.refresh();
      }
    } catch {
      setError('Gagal terhubung ke server.');
      loadCaptcha();
    } finally {
      setLoading(false);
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
            BARAKA Express &amp; Rekap Kas Gudang &amp; Operasional
          </h1>
          <p className="text-xs text-slate-500 mt-1">Masuk menggunakan akun cabang atau pusat</p>
        </div>

        {error && (
          <div className="mb-4 p-2.5 rounded bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Username Cabang</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Contoh: pwt, clp, pbg, bnr, kbm, bms, admin"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Verifikasi Keamanan
            </label>
            <div className="flex items-center gap-2">
              <div className="px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg text-sm font-black text-slate-800 tracking-wider select-none shrink-0">
                {captchaQuestion}
              </div>
              <input
                type="number"
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                placeholder="Jawaban"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                required
              />
              <button
                type="button"
                onClick={loadCaptcha}
                title="Ganti pertanyaan"
                className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg text-sm cursor-pointer"
              >
                ↻
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-800 hover:bg-blue-900 text-white font-bold text-sm rounded-lg transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Memproses...' : 'Masuk ke Sistem'}
          </button>
        </form>
      </div>
    </div>
  );
}