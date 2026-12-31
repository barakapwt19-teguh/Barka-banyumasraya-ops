export function todayWibISO(): string {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

export function currentWibMonthISO(): string {
  return todayWibISO().slice(0, 7);
}

export function parseNum(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  let s = String(val ?? '').trim();
  if (!s || s === '-') return 0;

  // Dukung negatif dalam tanda kurung seperti (50.000)
  const isParenNeg = /^\(.*\)$/.test(s);
  if (isParenNeg) s = s.slice(1, -1).trim();
  const isNeg = isParenNeg || s.startsWith('-');

  // Buang simbol mata uang / spasi / huruf, sisakan angka, titik, koma
  const numPart = s.replace(/[^0-9.,]/g, '');
  if (!numPart) return 0;

  let normalized = numPart;
  const hasDot = numPart.includes('.');
  const hasComma = numPart.includes(',');

  if (hasDot && hasComma) {
    // Separator terakhir adalah pemisah desimal
    if (numPart.lastIndexOf(',') > numPart.lastIndexOf('.')) {
      // Format ID: 1.250,50
      normalized = numPart.replace(/\./g, '').replace(',', '.');
    } else {
      // Format US: 1,250.50
      normalized = numPart.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (numPart.match(/,/g) || []).length;
    if (commaCount === 1 && !/,\d{3}$/.test(numPart)) {
      normalized = numPart.replace(',', '.');
    } else if (commaCount === 1 && /^0,\d+$/.test(numPart)) {
      normalized = numPart.replace(',', '.');
    } else {
      normalized = numPart.replace(/,/g, '');
    }
  } else if (hasDot) {
    const dotCount = (numPart.match(/\./g) || []).length;
    if (dotCount > 1) {
      // Format ribuan ID: 1.000.000
      normalized = numPart.replace(/\./g, '');
    } else if (/^0\.\d+$/.test(numPart)) {
      // Desimal < 1 seperti 0.125 (m3 / kg)
      normalized = numPart;
    } else if (/\.\d{3}$/.test(numPart)) {
      // Ribuan ID tunggal seperti 1.500 / 25.000 / 100.000
      normalized = numPart.replace(/\./g, '');
    } else {
      // Desimal standar seperti 12.5 / 3.75
      normalized = numPart;
    }
  }

  const n = parseFloat(normalized);
  if (!Number.isFinite(n)) return 0;
  return isNeg ? -n : n;
}

/**
 * Khusus parsing angka desimal (M3, KG, Coly).
 * - "0,198" / "0.198" -> 0.198
 * - "1,824" / "1.824" -> 1.824 (selalu dianggap desimal, bukan ribuan)
 * - "1.250,50" -> 1250.5
 */
export function parseDecimal(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  let s = String(val ?? '').trim();
  if (!s || s === '-') return 0;

  const isNeg = s.startsWith('-');
  const numPart = s.replace(/[^0-9.,]/g, '');
  if (!numPart) return 0;

  let normalized = numPart;
  if (numPart.includes(',') && numPart.includes('.')) {
    if (numPart.lastIndexOf(',') > numPart.lastIndexOf('.')) {
      normalized = numPart.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = numPart.replace(/,/g, '');
    }
  } else if (numPart.includes(',')) {
    normalized = numPart.replace(',', '.');
  }

  const n = parseFloat(normalized);
  if (!Number.isFinite(n)) return 0;
  return isNeg ? -n : n;
}

// Konversi DD/MM/YYYY atau ISO ke format standar YYYY-MM-DD agar mudah di-index & diurutkan di SQL
export function normalizeDateISO(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const iso = s.slice(0, 10);
    const [y, mo, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() + 1 !== mo ||
      dt.getUTCDate() !== d
    ) {
      return '';
    }
    return iso;
  }
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (!m) return s;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return '';
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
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
