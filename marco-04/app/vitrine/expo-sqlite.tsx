// Vitrine web: sem SQLite no navegador; o "banco" é a lista de vitrine/dados.ts.
import type { ReactNode } from 'react';

export type SQLiteDatabase = object;
const BANCO = {};

export function SQLiteProvider({ children }: { children: ReactNode; databaseName?: string; onInit?: unknown }) {
  return <>{children}</>;
}

export function useSQLiteContext(): SQLiteDatabase {
  return BANCO;
}
