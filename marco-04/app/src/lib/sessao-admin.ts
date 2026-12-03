/**
 * A conta de professor que entrou neste aparelho. Vale até o app ser fechado
 * ou até "Sair da conta" (a senha nunca fica guardada no celular).
 */
import type { ContaProfessor } from './conta';

let conta: ContaProfessor | null = null;
const ouvintes = new Set<() => void>();

export const contaAtual = () => conta;
export const adminLiberado = () => conta !== null;

export function entrarComo(c: ContaProfessor) {
  conta = c;
  ouvintes.forEach((o) => o());
}

export function sairDaConta() {
  conta = null;
  ouvintes.forEach((o) => o());
}

export function aoMudarConta(o: () => void) {
  ouvintes.add(o);
  return () => { ouvintes.delete(o); };
}
