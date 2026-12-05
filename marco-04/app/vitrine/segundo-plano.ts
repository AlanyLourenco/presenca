// Vitrine web: sem serviço em segundo plano no navegador.
export type EstadoSegundoPlano = 'desligado' | 'ligado' | 'sem-permissao' | 'erro';
export function aoBater(_f: (() => void) | null) {}
export async function ligarSegundoPlano(): Promise<EstadoSegundoPlano> { return 'ligado'; }
export async function desligarSegundoPlano() {}
export async function segundoPlanoPermitido() { return true; }
