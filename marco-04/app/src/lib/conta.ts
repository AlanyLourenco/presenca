/**
 * Rede da conta de professor e do pedido de eliminação (entrega final).
 *
 * Login do professor no app, com a MESMA conta do painel web, sem a senha
 * passar pelo broker (ver conta-cripto.ts e servidor/contas.py):
 *   pedido {email} -> desafio {sal, nonce} -> prova HMAC(scrypt(senha, sal), nonce) -> resultado
 * Tudo assinado: o app assina com a chave do aparelho e só aceita a resposta
 * assinada pela chave do servidor fixada no app.
 *
 * Eliminação (LGPD art. 18, VI): o estudante pede pelo app; o pedido sai
 * assinado com a chave dele, então só o dono do pseudônimo consegue pedir.
 */
import * as Crypto from 'expo-crypto';
import { abrirDe, envelopar } from './assinatura';
import { cifrarResumo } from './cifra-conta';
import { CHAVE_PUBLICA_SERVIDOR, topicos } from './config';
import { emailValido, novoPedidoId, normalizarEmail, provaDe, resumoSenha, SCRYPT_PADRAO, SENHA_MINIMA } from './conta-cripto';
import { minhaIdentidade } from './identidade';
import { mensagemCadastro, type Perfil } from './perfil';
import { mqtt } from './mqtt';

export interface ContaProfessor { nome: string; email: string; admin: boolean }

const ESPERA_MS = 15_000;

/** Espera UMA mensagem assinada pelo servidor num tópico (ou desiste no prazo). */
function esperar(topico: string, ms = ESPERA_MS) {
  return new Promise<Record<string, unknown> | null>((resolve) => {
    let fim: () => void = () => {};
    const t = setTimeout(() => { fim(); resolve(null); }, ms);
    fim = mqtt.assinar(topico, (top, texto) => {
      const a = abrirDe(top, texto, CHAVE_PUBLICA_SERVIDOR);
      if (!a.ok) return;
      clearTimeout(t);
      fim();
      resolve(a.carga as Record<string, unknown>);
    });
  });
}

export async function entrarComConta(email: string, senha: string):
  Promise<{ conta: ContaProfessor } | { erro: string }> {
  if (!mqtt.conectado) return { erro: 'Sem conexão com o servidor. Confira a internet.' };
  const eu = await minhaIdentidade();
  const pedidoId = novoPedidoId(Crypto.getRandomBytes);
  const resposta = topicos.contaResposta(pedidoId);

  // 1) pedido -> desafio
  const desafio = esperar(resposta);
  const pedido = { eventType: 'presenca.conta.pedido.v1', aluno: eu.aluno, pedidoId,
                   email: normalizarEmail(email), emMs: Date.now() };
  mqtt.publicar(topicos.contaPedido, envelopar(eu.privada, eu.aluno, topicos.contaPedido, pedido), { qos: 1 });
  const d = await desafio;
  if (!d) return { erro: 'O servidor não respondeu. Ele está ligado?' };
  if (d.eventType !== 'presenca.conta.desafio.v1') return { erro: String(d.motivo ?? 'Não deu para entrar.') };

  // 2) prova -> resultado (o scrypt demora um pouco de propósito)
  const resumo = await resumoSenha(senha, String(d.sal), { ...SCRYPT_PADRAO, ...(d.scrypt as object) });
  const resultado = esperar(resposta);
  const prova = { eventType: 'presenca.conta.prova.v1', aluno: eu.aluno, pedidoId,
                  prova: provaDe(resumo, String(d.nonce)), emMs: Date.now() };
  mqtt.publicar(topicos.contaProva, envelopar(eu.privada, eu.aluno, topicos.contaProva, prova), { qos: 1 });
  const r = await resultado;
  if (!r) return { erro: 'O servidor não respondeu. Tente de novo.' };
  if (!r.ok) {
    const m = String(r.motivo ?? '');
    return { erro: m.includes('conferem') ? 'E-mail ou senha não conferem.' : m || 'Não deu para entrar.' };
  }
  return { conta: { nome: String(r.nome), email: String(r.email), admin: Boolean(r.admin) } };
}

/**
 * Cria a conta de professor PELO APP e já entra com ela. A senha não sai do
 * celular: o app sorteia o sal, calcula scrypt(senha, sal) e manda o resumo
 * CIFRADO para a chave do servidor (cifra-conta.ts). Depois, a mesma conta
 * entra no painel web com a senha.
 */
export async function criarConta(nome: string, email: string, senha: string):
  Promise<{ conta: ContaProfessor } | { erro: string }> {
  const n = nome.trim().replace(/\s+/g, ' ');
  if (n.length < 2) return { erro: 'Escreva o seu nome.' };
  if (!emailValido(email)) return { erro: 'Esse e-mail não parece certo.' };
  if (senha.length < SENHA_MINIMA) return { erro: `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.` };
  if (!mqtt.conectado) return { erro: 'Sem conexão com o servidor. Confira a internet.' };
  const eu = await minhaIdentidade();
  const pedidoId = novoPedidoId(Crypto.getRandomBytes);
  const sal = Array.from(Crypto.getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  const resumo = await resumoSenha(senha, sal);
  const cifrado = cifrarResumo(resumo, CHAVE_PUBLICA_SERVIDOR, Crypto.getRandomBytes);
  const resultado = esperar(topicos.contaResposta(pedidoId));
  const msg = { eventType: 'presenca.conta.criar.v1', aluno: eu.aluno, pedidoId, nome: n.slice(0, 80),
                email: normalizarEmail(email), sal, ...cifrado, emMs: Date.now() };
  mqtt.publicar(topicos.contaCriar, envelopar(eu.privada, eu.aluno, topicos.contaCriar, msg), { qos: 1 });
  const r = await resultado;
  if (!r) return { erro: 'O servidor não respondeu. Ele está ligado?' };
  if (!r.ok) return { erro: String(r.motivo ?? 'Não deu para criar a conta.') };
  return { conta: { nome: String(r.nome), email: String(r.email), admin: Boolean(r.admin) } };
}

/** Pede ao servidor que apague tudo deste estudante. Devolve null se deu certo, ou o motivo. */
export async function pedirApagamento(): Promise<string | null> {
  if (!mqtt.conectado) return 'Sem conexão com o servidor. Tente quando a internet voltar.';
  const eu = await minhaIdentidade();
  const feito = esperar(topicos.lgpdFeito(eu.aluno), 30_000);
  const topico = topicos.lgpd(eu.aluno);
  const msg = { eventType: 'presenca.apagar.v1', aluno: eu.aluno, emMs: Date.now() };
  mqtt.publicar(topico, envelopar(eu.privada, eu.aluno, topico, msg), { qos: 1 });
  const r = await feito;
  if (!r) return 'O servidor não confirmou. Tente de novo mais tarde.';
  return r.ok ? null : String(r.motivo ?? 'O servidor não conseguiu apagar agora.');
}

/** Manda o cadastro (nome, matrícula, e-mail do perfil, selados para o servidor) para
 *  uma turma. Retido no broker: o servidor recebe mesmo se estava fora. Devolve false
 *  sem conexão. */
export async function publicarCadastro(perfil: Perfil, turma: string) {
  const eu = await minhaIdentidade();
  const topico = topicos.cadastro(eu.aluno);
  const msg = mensagemCadastro(perfil, eu.aluno, turma, Date.now(), CHAVE_PUBLICA_SERVIDOR,
                              (n) => Crypto.getRandomBytes(n));
  return mqtt.publicar(topico, envelopar(eu.privada, eu.aluno, topico, msg), { qos: 1, retido: true });
}
