import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailValido, novoPedidoId, provaDe, resumoSenha } from './conta-cripto.ts';
import { randomBytes } from 'node:crypto';
import { publicaDe } from './assinatura.ts';
import { lerPerfil, mensagemCadastro, metricas, validarPerfil } from './perfil.ts';
import { abrirSeloJson } from './selo.ts';

test('conta: resumo e prova iguais aos do servidor (contas.py)', async () => {
  // Vetor tirado de servidor/contas.py: resumo('senha-forte-123', sal) e prova(resumo, nonce)
  const r = await resumoSenha('senha-forte-123', '00112233445566778899aabbccddeeff');
  assert.equal(r, '05be0bd908f31677afb9a6de1c5c9fd9cdce8b9edfc33c2ec4c78da162b2e30f');
  assert.equal(provaDe(r, 'ffeeddccbbaa99887766554433221100'),
    'feeec0b43405c5af0c9135ce5f91e42aca4bce3f8d2049703695c90ff71043d7');
});

test('conta: e-mail e pedido', () => {
  assert.ok(emailValido(' Ana@UFG.br '));
  assert.ok(!emailValido('ana@ufg'));
  assert.match(novoPedidoId((n) => new Uint8Array(n).fill(171)), /^[0-9a-f]{16}$/);
});

test('perfil: exige nome e sobrenome, limpa matrícula e e-mail', () => {
  assert.ok('erro' in validarPerfil({ nome: 'Ana', matricula: '', email: '', papel: 'discente' }));
  const r = validarPerfil({ nome: '  Ana   Souza ', matricula: '2024-1001', email: ' ANA@ufg.br', papel: 'ambos' });
  assert.deepEqual(r, { perfil: { nome: 'Ana Souza', matricula: '20241001', email: 'ana@ufg.br', papel: 'ambos' } });
  assert.ok('erro' in validarPerfil({ nome: 'Ana Souza', matricula: '', email: 'nao-e-email', papel: 'discente' }));
  // perfil de antes da pergunta do papel: discente (professor só para quem escolher no cadastro)
  assert.deepEqual(lerPerfil('{"nome":"Ana Souza"}'), { nome: 'Ana Souza', matricula: '', email: '', papel: 'discente' });
  assert.equal(lerPerfil('{"nome":"Ana","papel":"docente"}')?.papel, 'docente');
  assert.ok('erro' in validarPerfil({ nome: 'Ana Souza', matricula: '', email: '', papel: 'x' as never }));
  assert.equal(lerPerfil('lixo'), null);
});

test('perfil: cadastro da turma sai do perfil, com o nome selado para o servidor', () => {
  const servidor = randomBytes(32).toString('hex');
  const m = mensagemCadastro({ nome: 'Ana Souza', matricula: '1', email: '', papel: 'discente' }, 'tok-0000abcd',
                             'K7QM2P', 5, publicaDe(servidor), (n) => new Uint8Array(randomBytes(n)));
  assert.deepEqual(Object.keys(m).sort(), ['aluno', 'emMs', 'eventType', 'pessoal', 'turma']);
  assert.equal(m.eventType, 'presenca.cadastro.v2');
  assert.ok(!JSON.stringify(m).includes('Ana'));                       // nada em texto claro no broker
  assert.deepEqual(abrirSeloJson(m.pessoal, servidor), { nome: 'Ana Souza', matricula: '1' });   // sem e-mail vazio
});

test('métricas: média, faltas, sequência e por turma', () => {
  const m = metricas([
    { codigo: 'A', percentual: 100, acumulado_s: 3000, encerrada_em: 3 },
    { codigo: 'A', percentual: 80, acumulado_s: 2400, encerrada_em: 2 },
    { codigo: 'B', percentual: 50, acumulado_s: 1500, encerrada_em: 1 },
  ]);
  assert.equal(m.aulas, 3);
  assert.equal(m.faltas, 1);
  assert.equal(m.sequencia, 2);
  assert.equal(m.minutos, 115);
  assert.equal(Math.round(m.media), 77);
  assert.deepEqual(m.porTurma.get('A'), { aulas: 2, presencas: 2, media: 90 });
});
