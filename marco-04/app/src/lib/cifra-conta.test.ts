/**
 * Conta criada pelo app: o resumo cifrado aqui tem de abrir no servidor
 * (servidor/seguranca.py abrir_resumo). Roda o Python de verdade, se houver.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cifrarResumo } from './cifra-conta.ts';

const aleatorio = (n: number) => new Uint8Array(randomBytes(n));
const SERVIDOR = fileURLToPath(new URL('../../../servidor', import.meta.url));

const PY = `
import sys, json, os
sys.path.insert(0, os.getcwd())
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import seguranca as seg
k = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(sys.argv[1]))
if sys.argv[2] == "pub":
    print(seg.publica_hex(k))
else:
    c = json.loads(sys.argv[3])
    try: print(seg.abrir_resumo(k, c["efemera"], c["cifra"], c["etiqueta"]))
    except seg.Recusa: print("RECUSADO")
`;

function python(...args: string[]) {
  return execFileSync('python', ['-c', PY, ...args], { cwd: SERVIDOR, encoding: 'utf8' }).trim();
}

let temPython = true;
try { python('00'.repeat(32), 'pub'); } catch { temPython = false; }

test('cifra muda a cada vez (chave efêmera nova) e tem o formato do contrato', () => {
  const pub = 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a';
  const a = cifrarResumo('11'.repeat(32), pub, aleatorio);
  const b = cifrarResumo('11'.repeat(32), pub, aleatorio);
  for (const x of [a.efemera, a.cifra, a.etiqueta]) assert.match(x, /^[0-9a-f]{64}$/);
  assert.notEqual(a.cifra, b.cifra);
  assert.throws(() => cifrarResumo('11', pub, aleatorio));
});

test('o servidor abre o resumo e recusa se alterarem no caminho', { skip: !temPython && 'sem python' }, () => {
  const semente = randomBytes(32).toString('hex');
  const pub = python(semente, 'pub');
  const resumo = randomBytes(32).toString('hex');
  const c = cifrarResumo(resumo, pub, aleatorio);
  assert.equal(python(semente, 'abrir', JSON.stringify(c)), resumo);
  const alterado = { ...c, cifra: (c.cifra[0] === '0' ? '1' : '0') + c.cifra.slice(1) };
  assert.equal(python(semente, 'abrir', JSON.stringify(alterado)), 'RECUSADO');
});
