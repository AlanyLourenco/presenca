/** "1 aula" / "3 aulas": concordância de verdade na tela, em vez de "aula(s)". */
export function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}
