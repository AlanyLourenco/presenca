/**
 * Conta de professor: a parte que é só matemática (sem rede), para testar.
 *
 * O app nunca manda a senha. O servidor dá um sal e um nonce; o app calcula
 * scrypt(senha, sal) — o mesmo resumo que o servidor guardou quando a conta foi
 * criada no painel — e manda só HMAC-SHA256(resumo, nonce). Os parâmetros do
 * scrypt são os de servidor/contas.py (SCRYPT); o servidor também os envia.
 */
import { hmac } from '@noble/hashes/hmac';
import { scryptAsync } from '@noble/hashes/scrypt';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils';

export const SCRYPT_PADRAO = { n: 2 ** 14, r: 8, p: 1, dklen: 32 };
export const SENHA_MINIMA = 8;
const EMAIL = /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/;

export type ParametrosScrypt = typeof SCRYPT_PADRAO;

export function normalizarEmail(email: string) {
  return email.trim().toLowerCase();
}

export function emailValido(email: string) {
  return EMAIL.test(normalizarEmail(email));
}

/** scrypt(senha, sal) em hex — igual a contas.resumo no servidor. */
export async function resumoSenha(senha: string, salHex: string, p: ParametrosScrypt = SCRYPT_PADRAO) {
  const r = await scryptAsync(utf8ToBytes(senha), hexToBytes(salHex), { N: p.n, r: p.r, p: p.p, dkLen: p.dklen });
  return bytesToHex(r);
}

/** HMAC-SHA256(resumo, nonce) em hex — igual a contas.prova no servidor. */
export function provaDe(resumoHex: string, nonce: string) {
  return bytesToHex(hmac(sha256, hexToBytes(resumoHex), utf8ToBytes(nonce)));
}

/** 16 caracteres hex aleatórios: identifica um login (pedido, desafio, prova, resultado). */
export function novoPedidoId(aleatorio: (n: number) => Uint8Array) {
  return bytesToHex(aleatorio(8));
}
