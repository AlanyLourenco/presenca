/**
 * Quem usa o app (entrega final): discente, docente ou os dois (um doutorando
 * que também dá aula). Escolhido nas boas-vindas e mudável em Perfil.
 *
 *   discente -> Início, Entrar numa turma, Perfil
 *   docente  -> Professor, Perfil (a área do aluno some)
 *   ambos    -> tudo
 *
 * Perfil antigo, de antes da pergunta, vale como discente.
 * Fica no perfil (tabela `ajustes`); aqui só o estado em memória, para a barra
 * de navegação reagir na hora em que muda.
 */
import { useSyncExternalStore } from 'react';

export type Papel = 'discente' | 'docente' | 'ambos';
export const PAPEIS: { valor: Papel; titulo: string; apoio: string }[] = [
  { valor: 'discente', titulo: 'Discente', apoio: 'Estudo: o app conta a minha presença nas aulas.' },
  { valor: 'docente', titulo: 'Docente', apoio: 'Dou aula: crio turmas e acompanho a presença.' },
  { valor: 'ambos', titulo: 'Os dois', apoio: 'Estudo e dou aula, como um doutorando que leciona.' },
];

export const ehDiscente = (p: Papel) => p !== 'docente';
export const ehDocente = (p: Papel) => p !== 'discente';

let papel: Papel = 'discente';
const ouvintes = new Set<() => void>();

export function definirPapel(p: Papel) {
  if (p === papel) return;
  papel = p;
  ouvintes.forEach((o) => o());
}

export function usePapel() {
  return useSyncExternalStore((o) => { ouvintes.add(o); return () => { ouvintes.delete(o); }; },
                              () => papel, () => papel);
}
