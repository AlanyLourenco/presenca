// Vitrine web: a turma "publicada" e "encontrada" sem broker.
import type { Turma } from '../src/lib/turma';
import { TURMAS } from './dados';

export async function publicarTurma(_t: Omit<Turma, 'eventType' | 'publicadoEmMs'>) { return Date.now(); }
export function buscarTurma(codigo: string): Promise<Turma | null> {
  return new Promise((ok) => setTimeout(() => ok(TURMAS.find((t) => t.codigo === codigo) ?? { ...TURMAS[0], codigo }), 600));
}
export function acompanharTurma(_codigo: string, _aoMudar: (t: Turma) => void, _aoRecusar?: (m: string) => void) {
  return () => {};
}
export function chaveAdminDa(_codigo: string) { return null; }
