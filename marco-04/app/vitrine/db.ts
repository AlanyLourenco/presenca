// Vitrine web: as mesmas funções de src/lib/db.ts, em memória, com dados de demonstração.
import type { Papel, TurmaLocal } from '../src/lib/db';
import { TURMAS, TURMAS_ADMIN } from './dados';

export type { Papel, TurmaLocal } from '../src/lib/db';

const turmas: TurmaLocal[] = [...TURMAS, ...TURMAS_ADMIN];
// Sem perfil: a vitrine abre na tela de boas-vindas (como na primeira vez no celular).
// Para pular, abra http://localhost:8088/?perfil=1
const comPerfil = typeof location !== 'undefined' && location.search.includes('perfil=1');
const ajustes = new Map<string, string>(comPerfil
  ? [['perfil', JSON.stringify({ nome: 'Alany Gabriely', matricula: '202403318', email: 'alany@discente.ufg.br' })]]
  : []);
const agora = Date.now();
const DIA = 86_400_000;

export async function migrar() {}
export async function lerAjuste(_db: unknown, chave: string) { return ajustes.get(chave) ?? null; }
export async function gravarAjuste(_db: unknown, chave: string, valor: string) { ajustes.set(chave, valor); }
export async function listarTurmas(_db: unknown, papel: Papel) { return turmas.filter((t) => t.papel === papel); }
export async function obterTurma(_db: unknown, codigo: string, papel: Papel) {
  return turmas.find((t) => t.codigo === codigo && t.papel === papel) ?? null;
}
export async function salvarTurma(_db: unknown, t: Omit<TurmaLocal, 'papel' | 'publicada' | 'eventType' | 'publicadoEmMs'>,
                                  papel: Papel, publicadoEmMs: number | null) {
  const nova: TurmaLocal = { ...(t as TurmaLocal), eventType: 'presenca.turma.v1', papel,
                             publicada: publicadoEmMs !== null, publicadoEmMs: publicadoEmMs ?? 0 };
  const i = turmas.findIndex((x) => x.codigo === t.codigo && x.papel === papel);
  if (i >= 0) turmas[i] = nova; else turmas.unshift(nova);
}
export async function apagarTurma(_db: unknown, codigo: string, papel: Papel) {
  const i = turmas.findIndex((x) => x.codigo === codigo && x.papel === papel);
  if (i >= 0) turmas.splice(i, 1);
}
export interface Aviso { avisoId: string; tipo: string; texto: string }
export async function registrarAviso() { return true; }
export async function ultimosAvisos() {
  return [{ aviso_id: 'a1', texto: 'Você está fora da sala há 10 min. Volte para não perder a presença.', recebido_em: agora - 2 * DIA }];
}
export async function registrarAula() {}
export async function historico() {
  return [
    { id: 1, encerrada_em: agora - 2 * DIA, percentual: 96 },
    { id: 2, encerrada_em: agora - 7 * DIA, percentual: 71 },
    { id: 3, encerrada_em: agora - 9 * DIA, percentual: 100 },
  ];
}

export async function todasAulas() {
  return [
    { codigo: 'K7QM2P', encerrada_em: agora - 2 * DIA, acumulado_s: 2880, percentual: 96 },
    { codigo: 'B4DX9Q', encerrada_em: agora - 4 * DIA, acumulado_s: 3000, percentual: 100 },
    { codigo: 'K7QM2P', encerrada_em: agora - 7 * DIA, acumulado_s: 2130, percentual: 71 },
    { codigo: 'B4DX9Q', encerrada_em: agora - 8 * DIA, acumulado_s: 2700, percentual: 90 },
    { codigo: 'K7QM2P', encerrada_em: agora - 9 * DIA, acumulado_s: 3000, percentual: 100 },
    { codigo: 'K7QM2P', encerrada_em: agora - 14 * DIA, acumulado_s: 2760, percentual: 92 },
  ];
}
export async function apagarDadosDoEstudante() {
  for (const k of [...ajustes.keys()]) if (k !== 'tema') ajustes.delete(k);
  for (let i = turmas.length - 1; i >= 0; i--) if (turmas[i].papel === 'aluno') turmas.splice(i, 1);
}
