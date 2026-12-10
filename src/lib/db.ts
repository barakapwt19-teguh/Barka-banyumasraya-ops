import { createClient, Client } from '@libsql/client';

export const CABANG_LIST = [
  'PURWOKERTO',
  'CILACAP',
  'PURBALINGGA',
  'BANJARNEGARA',
  'KEBUMEN',
  'BANYUMAS SELATAN',
] as const;

export type CabangName = (typeof CABANG_LIST)[number];

let _client: Client | null = null;

export function getDb(): Client {
  if (!_client) {
    const url = process.env.TURSO_DATABASE_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN;
    if (!url) {
      throw new Error('TURSO_DATABASE_URL belum terbaca dari .env.local');
    }
    _client = createClient({ url, authToken });
  }
  return _client;
}

export const db = new Proxy({} as Client, {
  get(_target, prop) {
    const client = getDb();
    const val = (client as unknown as Record<string | symbol, unknown>)[prop];
    return typeof val === 'function' ? val.bind(client) : val;
  },
});