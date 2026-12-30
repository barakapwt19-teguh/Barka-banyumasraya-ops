export const CABANG_LIST = [
  'PURWOKERTO',
  'CILACAP',
  'PURBALINGGA',
  'BANJARNEGARA',
  'KEBUMEN',
  'BANYUMAS SELATAN',
] as const;

export type CabangName = (typeof CABANG_LIST)[number];
