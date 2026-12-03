// Vitrine web: login de professor e eliminação de mentira (nada sai para o broker).
// Qualquer e-mail com senha de 8+ caracteres entra; "errada" mostra o erro.
export type { ContaProfessor } from '../src/lib/conta';

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function entrarComConta(email: string, senha: string) {
  await espera(900);
  if (senha.length < 8 || senha === 'errada1234') return { erro: 'E-mail ou senha não conferem.' } as const;
  return { conta: { nome: 'Marcos Andrade', email: email.trim().toLowerCase(), admin: false } } as const;
}

export async function pedirApagamento(): Promise<string | null> {
  await espera(1200);
  return null;
}

export async function publicarCadastro() { return true; }

export async function criarConta(nome: string, email: string, senha: string) {
  await espera(1100);
  if (senha.length < 8) return { erro: 'A senha precisa de pelo menos 8 caracteres.' } as const;
  if (email.trim().toLowerCase() === 'ja@ufg.br') return { erro: 'Já existe uma conta com esse e-mail.' } as const;
  return { conta: { nome: nome.trim(), email: email.trim().toLowerCase(), admin: false } } as const;
}
