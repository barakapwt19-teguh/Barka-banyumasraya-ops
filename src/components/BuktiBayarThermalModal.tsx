'use client';

import { useMemo, useState } from 'react';

export interface BarangTerimaItem {
  no_resi: string;
  pengirim?: string;
  penerima?: string;
  coly?: number;
  kg?: number;
  m3?: number;
  tujuan_nom?: number;
  cabang?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  cabang: string;
  items: BarangTerimaItem[]; // daftar waiting list barang terima yang sudah di-load
}

function formatRupiah(n: number) {
  return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
}

function formatBeratVol(it: BarangTerimaItem) {
  const parts: string[] = [];
  if (Number(it.kg || 0) > 0) parts.push(`${Number(it.kg)} Kg`);
  if (Number(it.m3 || 0) > 0) parts.push(`${Number(it.m3)} M3`);
  return parts.join(' / ');
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function BuktiBayarThermalModal({ isOpen, onClose, cabang, items }: Props) {
  const [inputResi, setInputResi] = useState('');
  const [selectedList, setSelectedList] = useState<BarangTerimaItem[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  // Index cepat berdasarkan no_resi uppercase
  const itemMap = useMemo(() => {
    const map = new Map<string, BarangTerimaItem>();
    items.forEach((it) => {
      if (it.no_resi) map.set(it.no_resi.trim().toUpperCase(), it);
    });
    return map;
  }, [items]);

  if (!isOpen) return null;

  function handleTambahResi(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setErrorMsg('');

    // Bisa input 1 resi atau beberapa resi dipisah koma/spasi/enter
    const tokens = inputResi
      .split(/[\s,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (tokens.length === 0) return;

    const added: BarangTerimaItem[] = [];
    const notFound: string[] = [];

    tokens.forEach((resi) => {
      if (selectedList.some((s) => s.no_resi.toUpperCase() === resi)) return;
      const found = itemMap.get(resi);
      if (found) {
        added.push(found);
      } else {
        notFound.push(resi);
      }
    });

    if (added.length > 0) {
      setSelectedList((prev) => [...prev, ...added]);
    }
    if (notFound.length > 0) {
      setErrorMsg(`No. Resi tidak ditemukan di waiting list: ${notFound.join(', ')}`);
    }
    setInputResi('');
  }

  function handleHapus(resi: string) {
    setSelectedList((prev) => prev.filter((item) => item.no_resi !== resi));
  }

  const totalKoli = selectedList.reduce((acc, it) => acc + (Number(it.coly) || 0), 0);
  const totalBayar = selectedList.reduce((acc, it) => acc + (Number(it.tujuan_nom) || 0), 0);
  const tglCetak = new Date().toLocaleString('id-ID', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  function handlePrintThermal() {
    if (selectedList.length === 0) return;

    const rowsHtml = selectedList
      .map((it) => {
        const beratVol = escapeHtml(formatBeratVol(it));
        const pengirimText = it.pengirim ? `${escapeHtml(it.pengirim)} -&gt; ` : '';
        return `
        <div class="item">
          <div class="resi">${escapeHtml(it.no_resi)}</div>
          <div class="penerima">${pengirimText}${escapeHtml(it.penerima || '-')}</div>
          <div class="row">
            <span>Koli: <b>${Number(it.coly) || 0}</b>${beratVol ? ` | ${beratVol}` : ''}</span>
            <span><b>${escapeHtml(formatRupiah(Number(it.tujuan_nom) || 0))}</b></span>
          </div>
        </div>
      `;
      })
      .join('');

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>Bukti Pembayaran</title>
        <style>
          @page {
            size: 80mm auto;
            margin: 0;
          }
          * {
            box-sizing: border-box;
          }
          body {
            width: 80mm;
            margin: 0;
            padding: 4mm 3.5mm;
            font-family: 'Courier New', monospace;
            font-size: 11px;
            color: #000;
            background: #fff;
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .title { font-size: 13px; font-weight: bold; margin-bottom: 2px; }
          .sub { font-size: 10px; margin-bottom: 4px; }
          .divider {
            border-top: 1px dashed #000;
            margin: 5px 0;
          }
          .item {
            margin-bottom: 5px;
            padding-bottom: 4px;
            border-bottom: 1px dotted #000;
          }
          .item:last-child {
            border-bottom: none;
            margin-bottom: 2px;
          }
          .resi { font-weight: bold; font-size: 11px; }
          .penerima { font-size: 11px; margin: 1px 0; }
          .row {
            display: flex;
            justify-content: space-between;
            font-size: 11px;
          }
          .total-row {
            display: flex;
            justify-content: space-between;
            font-size: 12px;
            font-weight: bold;
            margin-top: 2px;
          }
          .footer {
            text-align: center;
            font-size: 10px;
            margin-top: 6px;
          }
        </style>
      </head>
      <body>
        <div class="center title">BUKTI PEMBAYARAN</div>
        <div class="center sub">BARAKA EXPRESS - ${escapeHtml(cabang)}</div>
        <div class="center sub">${escapeHtml(tglCetak)} WIB</div>
        <div class="divider"></div>
        ${rowsHtml}
        <div class="divider"></div>
        <div class="row">
          <span>Total Resi: <b>${selectedList.length}</b></span>
          <span>Total Koli: <b>${totalKoli}</b></span>
        </div>
        <div class="total-row">
          <span>TOTAL BAYAR</span>
          <span>${formatRupiah(totalBayar)}</span>
        </div>
        <div class="divider"></div>
        <div class="footer">
          Bukan resi pengiriman.<br/>
          Hanya sebagai bukti pembayaran.<br/>
          Cek Resi & Tarif di "barakaexpress.co.id"
        </div>
        <script>
          window.onafterprint = function() { window.close(); };
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `;

    const printWin = window.open('', '_blank', 'width=360,height=600');
    if (!printWin) {
      setErrorMsg('Popup cetak diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
      return;
    }
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
          <div>
            <h2 className="text-sm font-bold">Form Bukti Pembayaran (Thermal 80mm)</h2>
            <p className="text-[11px] text-slate-300">
              Bukan resi — 1 penerima bisa lebih dari 1 resi
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-300 hover:text-white text-lg font-bold px-2 cursor-pointer"
          >
            ×
          </button>
        </div>

        {/* Form Input No. Resi */}
        <div className="p-4 space-y-3">
          <form onSubmit={handleTambahResi} className="flex gap-2">
            <input
              type="text"
              value={inputResi}
              onChange={(e) => setInputResi(e.target.value)}
              placeholder="Masukkan / scan No. Resi (bisa pisah spasi/koma)"
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              autoFocus
            />
            <button
              type="submit"
              className="px-3 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-bold rounded-lg cursor-pointer shrink-0"
            >
              + Tambah
            </button>
          </form>

          {errorMsg && (
            <div className="p-2 text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg">
              {errorMsg}
            </div>
          )}

          {/* Tabel Daftar Resi Terpilih */}
          <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="text-left px-2.5 py-2">No. Resi</th>
                  <th className="text-left px-2.5 py-2">Pengirim</th>
                  <th className="text-left px-2.5 py-2">Penerima</th>
                  <th className="text-center px-2 py-2">Koli</th>
                  <th className="text-center px-2 py-2">Kg / M3</th>
                  <th className="text-right px-2.5 py-2">Bayar (Tujuan)</th>
                  <th className="px-2 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-6 text-slate-400">
                      Belum ada resi ditambahkan
                    </td>
                  </tr>
                ) : (
                  selectedList.map((it) => (
                    <tr key={it.no_resi} className="hover:bg-slate-50">
                      <td className="px-2.5 py-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {it.no_resi}
                      </td>
                      <td className="px-2.5 py-2 text-slate-700">{it.pengirim || '-'}</td>
                      <td className="px-2.5 py-2 text-slate-700">{it.penerima || '-'}</td>
                      <td className="px-2 py-2 text-center font-semibold">
                        {Number(it.coly) || 0}
                      </td>
                      <td className="px-2 py-2 text-center whitespace-nowrap">
                        {formatBeratVol(it) || '-'}
                      </td>
                      <td className="px-2.5 py-2 text-right font-bold text-blue-900 whitespace-nowrap">
                        {formatRupiah(Number(it.tujuan_nom) || 0)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          onClick={() => handleHapus(it.no_resi)}
                          className="text-red-500 hover:text-red-700 font-bold cursor-pointer"
                          title="Hapus"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Ringkasan Total */}
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs">
            <span className="text-slate-600">
              Total: <b>{selectedList.length} Resi</b> / <b>{totalKoli} Koli</b>
            </span>
            <span className="text-sm font-extrabold text-slate-900">
              {formatRupiah(totalBayar)}
            </span>
          </div>

          {/* Tombol Aksi */}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setSelectedList([]);
                setErrorMsg('');
              }}
              className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handlePrintThermal}
              disabled={selectedList.length === 0}
              className="px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              🖨 Cetak Thermal 80mm
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}