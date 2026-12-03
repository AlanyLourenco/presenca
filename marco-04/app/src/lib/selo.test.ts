/**
 * Selo (dado pessoal cifrado para uma chave): o app e o servidor têm de se
 * entender nos DOIS sentidos — cadastro app → servidor e relatório servidor → app.
 * Roda o Python de verdade (servidor/seguranca.py), se houver.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { publicaDe } from './assinatura.ts';
import { abrirSelo, abrirSeloJson, selar, selarJson } from './selo.ts';

const aleatorio = (n: number) => new Uint8Array(randomBytes(n));
const SERVIDOR = fileURLToPath(new URL('../../../servidor', import.meta.url));

const PY = `
import sys, json, os
sys.path.insert(0, os.getcwd())
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import seguranca as seg
modo = sys.argv[1]
if modo == "pub":
    print(seg.publica_hex(Ed25519PrivateKey.from_private_bytes(bytes.fromhex(sys.argv[2]))))
elif modo == "abrir":
    k = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(sys.argv[2]))
    try: print(seg.abrir_selo(k, json.loads(sys.argv[3])).decode("utf-8"))
    except seg.Recusa: print("RECUSADO")
else:
    print(json.dumps(seg.selar(sys.argv[2], sys.argv[3].encode("utf-8"))))
`;

function python(...args: string[]) {
  return execFileSync('python', ['-c', PY, ...args], { cwd: SERVIDOR, encoding: 'utf8' }).trim();
}

let temPython = true;
try { python('pub', '00'.repeat(32)); } catch { temPython = false; }

test('selo abre só com a chave certa e muda a cada vez', () => {
  const minha = randomBytes(32).toString('hex');
  const outra = randomBytes(32).toString('hex');
  const dado = { nome: 'Ana Souza', matricula: '202105018', texto: 'ç'.repeat(100) };
  const a = selarJson(dado, publicaDe(minha), aleatorio);
  const b = selarJson(dado, publicaDe(minha), aleatorio);
  assert.notEqual(a.cifra, b.cifra);
  assert.deepEqual(abrirSeloJson(a, minha), dado);
  assert.equal(abrirSelo(a, outra), null);
  const alterado = { ...a, cifra: (a.cifra[0] === '0' ? '1' : '0') + a.cifra.slice(1) };
  assert.equal(abrirSelo(alterado, minha), null);
});

test('cadastro: o servidor abre o que o app selou', { skip: !temPython && 'sem python' }, () => {
  const semente = randomBytes(32).toString('hex');
  const pub = python('pub', semente);
  const texto = JSON.stringify({ nome: 'Ana Souza', matricula: '202105018', email: 'ana@ufg.br' });
  const s = selar(new TextEncoder().encode(texto), pub, aleatorio);
  assert.equal(python('abrir', semente, JSON.stringify(s)), texto);
  const alterado = { ...s, etiqueta: (s.etiqueta[0] === '0' ? '1' : '0') + s.etiqueta.slice(1) };
  assert.equal(python('abrir', semente, JSON.stringify(alterado)), 'RECUSADO');
});

test('relatório: o app abre o que o servidor selou para ele, e só ele', { skip: !temPython && 'sem python' }, () => {
  const minha = randomBytes(32).toString('hex');
  const texto = JSON.stringify({ eventType: 'presenca.relatorio.v1', turma: 'K7QM2P', aulas: [], longo: 'x'.repeat(3000) });
  const s = JSON.parse(python('selar', publicaDe(minha), texto));
  assert.equal(new TextDecoder().decode(abrirSelo(s, minha)!), texto);
  assert.equal(abrirSelo(s, randomBytes(32).toString('hex')), null);
});
