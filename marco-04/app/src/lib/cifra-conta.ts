/**
 * Criar conta de professor PELO APP (entrega final), sem expor o resumo da senha.
 *
 * O servidor guarda scrypt(senha, sal) e o login prova que o app conhece esse
 * resumo (conta-cripto.ts). Então o resumo vale como a senha e não pode passar
 * aberto pelo broker, que outros celulares conseguem assinar. Ele vai CIFRADO
 * para a chave do servidor:
 *
 *   - o app sorteia um escalar efêmero e; manda E = e·B (coordenada u de Montgomery);
 *   - o segredo comum é a coordenada u de e·A, onde A é a chave Ed25519 do
 *     servidor (fixada no app). O servidor chega ao MESMO número com X25519,
 *     usando a sua chave Ed25519 convertida (sha512(semente)[:32]);
 *   - k = SHA-256("presenca-conta-v1" || segredo || E); cifra = resumo XOR
 *     HMAC(k, "cifra"); etiqueta = HMAC(k, "etiqueta" || E || cifra).
 *
 * Chave efêmera nova a cada conta: só quem tem a chave privada do servidor abre.
 * Módulo puro (sem rede): testado com `npm test` contra o servidor.
 */
import * as ed from '@noble/ed25519';
import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils';
import './assinatura.ts';   // configura o sha512 síncrono do ed25519

const P = ed.CURVE.p;
const N = ed.CURVE.n;

/** Coordenada u de Montgomery (Curve25519) de um ponto de Edwards, em 32 bytes little-endian. */
export function uDe(ponto: InstanceType<typeof ed.ExtendedPoint>) {
  const { y } = ponto.toAffine();
  const u = ed.etc.mod((1n + y) * ed.etc.invert(ed.etc.mod(1n - y, P), P), P);
  const b = new Uint8Array(32);
  let v = u;
  for (let i = 0; i < 32; i++) { b[i] = Number(v & 0xffn); v >>= 8n; }
  return b;
}

export function escalarDe(bytes: Uint8Array) {
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]);
  return ed.etc.mod(v, N - 1n) + 1n;          // 1 <= e < n
}

function chaveDe(segredo: Uint8Array, efemera: Uint8Array) {
  return sha256(concatBytes(utf8ToBytes('presenca-conta-v1'), segredo, efemera));
}

/** Cifra o resumo (32 bytes em hex) para a chave pública Ed25519 do servidor. */
export function cifrarResumo(resumoHex: string, chaveServidorHex: string, aleatorio: (n: number) => Uint8Array) {
  const resumo = hexToBytes(resumoHex);
  if (resumo.length !== 32) throw new Error('resumo deve ter 32 bytes');
  const e = escalarDe(aleatorio(64));
  const efemera = uDe(ed.ExtendedPoint.BASE.multiply(e));
  const segredo = uDe(ed.ExtendedPoint.fromHex(chaveServidorHex).multiply(e));
  const k = chaveDe(segredo, efemera);
  const fluxo = hmac(sha256, k, utf8ToBytes('cifra'));
  const cifra = resumo.map((x, i) => x ^ fluxo[i]);
  const etiqueta = hmac(sha256, k, concatBytes(utf8ToBytes('etiqueta'), efemera, cifra));
  return { efemera: bytesToHex(efemera), cifra: bytesToHex(cifra), etiqueta: bytesToHex(etiqueta) };
}
