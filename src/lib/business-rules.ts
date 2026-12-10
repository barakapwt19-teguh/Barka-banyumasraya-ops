export function parseNum(val: unknown): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const s = String(val ?? '').trim();
  if (!s || s === '-') return 0;
  // Format ribuan Indonesia (titik pemisah ribuan, koma desimal)
  const cleaned = s.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

// Konversi DD/MM/YYYY atau ISO ke format standar YYYY-MM-DD agar mudah di-index & diurutkan di SQL
export function normalizeDateISO(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (!m) return s;
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${yyyy}-${mm}-${dd}`;
}

export function formatDateID(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate || '-';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Hari yang sama = 1 hari, selebihnya selisih + 1
export function hitungLeadTimeHari(tglMasuk: string, tglKirim: string): number {
  const iso1 = normalizeDateISO(tglMasuk);
  const iso2 = normalizeDateISO(tglKirim);
  if (!iso1 || !iso2) return 1;
  const d1 = new Date(`${iso1}T12:00:00Z`);
  const d2 = new Date(`${iso2}T12:00:00Z`);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 1;
  const diffDays = Math.round((d2.getTime() - d1.getTime()) / 86400000);
  return diffDays <= 0 ? 1 : diffDays + 1;
}

// 1 hr: 22%, 2 hr: 18%, 3 hr: 15%, 4 hr: 11%, 5 hr: 6%, 6 hr: 0%, >=7 hr: -1% per hari
export function getPersenFeeLeadTime(leadTimeHari: number): number {
  const lt = Math.max(1, Math.round(leadTimeHari || 1));
  if (lt === 1) return 0.22;
  if (lt === 2) return 0.18;
  if (lt === 3) return 0.15;
  if (lt === 4) return 0.11;
  if (lt === 5) return 0.06;
  if (lt === 6) return 0.0;
  return -0.01 * (lt - 6);
}

// Tarif Rp 1.700 untuk awalan resi "K", Rp 2.350 untuk lainnya
export function hitungFeeBarangTerima(kg: number, m3: number, leadTimeHari: number, resi: string): number {
  const beratTotal = (Number(kg) || 0) + (Number(m3) || 0) * 250;
  const pct = getPersenFeeLeadTime(leadTimeHari);
  const isResiK = String(resi || '').trim().toUpperCase().startsWith('K');
  const tarifPerKg = isResiK ? 1700 : 2350;
  return Math.round(beratTotal * tarifPerKg * pct);
}

// Fee Barang Kirim: (Kg + (M3 * 250)) * 2.350 * 15%
export function hitungFeeBarangKirim(kg: number, m3: number): number {
  const beratTotal = (Number(kg) || 0) + (Number(m3) || 0) * 250;
  return Math.round(beratTotal * 2350 * 0.15);
}