/**
 * SELO: dado pessoal cifrado para UMA chave (entrega final, LGPD).
 *
 * O broker é compartilhado: quem tiver a senha do papel "app" (ela vai no APK)
 * lê o que passa por ele. Então o que tem NOME vai selado:
 *   - o cadastro (nome, matrícula, e-mail) sai daqui para a chave do SERVIDOR;
 *   - o relatório da turma chega do servidor para a chave DESTE celular
 *     (só quando ele entrou com uma conta de professor dona da turma).
 *
 *   E = chave efêmera; segredo = coordenada u de e·A (A = chave do destino);
 *   k = SHA-256("presenca-selo-v1" || segredo || E);
 *   cifra = dados XOR HMAC(k, "cifra" || i), i = 0, 1, 2… em 4 bytes;
 *   etiqueta = HMAC(k, "etiqueta" || E || cifra).
 *
 * É o mesmo cálculo de servidor/seguranca.py (selar / abrir_selo), conferido
 * nos dois sentidos por selo.test.ts. Módulo puro (sem rede).
 */
import * as ed from '@noble/ed25519';
import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils';
import './assinatura.ts';   // configura o sha512 síncrono do ed25519
import { escalarDe, uDe } from './cifra-conta.ts';

export interface Selo { efemera: string; cifra: string; etiqueta: string }

const P = ed.CURVE.p;
const DOMINIO = utf8ToBytes('presenca-selo-v1');

function chaveDe(segredo: Uint8Array, efemera: Uint8Array) {
  return sha256(concatBytes(DOMINIO, segredo, efemera));
}

function fluxo(k: Uint8Array, n: number) {
  const saida = new Uint8Array(Math.ceil(n / 32) * 32);
  for (let i = 0; i * 32 < n; i++) {
    const contador = new Uint8Array([(i >>> 24) & 255, (i >>> 16) & 255, (i >>> 8) & 255, i & 255]);
    saida.set(hmac(sha256, k, concatBytes(utf8ToBytes('cifra'), contador)), i * 32);
  }
  return saida.subarray(0, n);
}

const xor = (a: Uint8Array, b: Uint8Array) => a.map((x, i) => x ^ b[i]);

/** Sela `dados` para a chave pública Ed25519 do destino (hex). */
export function selar(dados: Uint8Array, chaveDestinoHex: string, aleatorio: (n: number) => Uint8Array): Selo {
  const e = escalarDe(aleatorio(64));
  const efemera = uDe(ed.ExtendedPoint.BASE.multiply(e));
  const segredo = uDe(ed.ExtendedPoint.fromHex(chaveDestinoHex).multiply(e));
  const k = chaveDe(segredo, efemera);
  const cifra = xor(dados, fluxo(k, dados.length));
  const etiqueta = hmac(sha256, k, concatBytes(utf8ToBytes('etiqueta'), efemera, cifra));
  return { efemera: bytesToHex(efemera), cifra: bytesToHex(cifra), etiqueta: bytesToHex(etiqueta) };
}

/** Ponto de Edwards com a coordenada u dada (o sinal de x não importa: u(−P) = u(P)). */
function pontoDeU(uBytes: Uint8Array) {
  let u = 0n;
  for (let i = uBytes.length - 1; i >= 0; i--) u = (u << 8n) | BigInt(uBytes[i]);
  if (u >= P || u === P - 1n) return null;
  const y = ed.etc.mod((u - 1n) * ed.etc.invert(ed.etc.mod(u + 1n, P), P), P);
  const b = new Uint8Array(32);
  let v = y;
  for (let i = 0; i < 32; i++) { b[i] = Number(v & 0xffn); v >>= 8n; }
  try { return ed.ExtendedPoint.fromHex(b); } catch { return null; }   // fora da curva
}

/** Abre um selo feito para a chave deste aparelho. null se não for para ela ou se foi alterado. */
export function abrirSelo(selo: Selo, minhaPrivadaHex: string): Uint8Array | null {
  try {
    const efemera = hexToBytes(selo.efemera);
    const cifra = hexToBytes(selo.cifra);
    const etiqueta = hexToBytes(selo.etiqueta);
    if (efemera.length !== 32 || etiqueta.length !== 32) return null;
    const E = pontoDeU(efemera);
    if (!E) return null;
    const { scalar } = ed.utils.getExtendedPublicKey(hexToBytes(minhaPrivadaHex));
    const segredo = uDe(E.multiply(scalar));
    const k = chaveDe(segredo, efemera);
    const esperada = hmac(sha256, k, concatBytes(utf8ToBytes('etiqueta'), efemera, cifra));
    let diferenca = 0;
    for (let i = 0; i < 32; i++) diferenca |= esperada[i] ^ etiqueta[i];
    if (diferenca !== 0) return null;
    return xor(cifra, fluxo(k, cifra.length));
  } catch {
    return null;
  }
}

export const selarJson = (obj: unknown, chaveDestinoHex: string, aleatorio: (n: number) => Uint8Array) =>
  selar(utf8ToBytes(JSON.stringify(obj)), chaveDestinoHex, aleatorio);

export function abrirSeloJson<T = unknown>(selo: Selo, minhaPrivadaHex: string): T | null {
  const bytes = abrirSelo(selo, minhaPrivadaHex);
  if (!bytes) return null;
  try { return JSON.parse(new TextDecoder().decode(bytes)) as T; } catch { return null; }
}
