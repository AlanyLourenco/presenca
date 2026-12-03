/**
 * Perfil do estudante (entrega final): preenchido UMA vez, na primeira abertura.
 *
 * Sem senha: quem identifica o estudante continua sendo o par de chaves do
 * aparelho (decisão 5). O perfil só dá nome ao pseudônimo; o app manda o
 * cadastro (presenca.cadastro.v2) sozinho em cada turma que o estudante entra,
 * com nome, matrícula e e-mail SELADOS para a chave do servidor (selo.ts): o
 * broker é compartilhado, e dado pessoal não passa por ele em texto claro.
 * Trocou de celular? O professor libera o aparelho novo (o pseudônimo muda).
 *
 * Fica no aparelho (tabela `ajustes`, chave `perfil`); o servidor guarda nome,
 * matrícula e e-mail numa tabela à parte, que pode ser apagada (LGPD).
 */
import { emailValido, normalizarEmail } from './conta-cripto.ts';
import type { Papel } from './papel.ts';
import { selarJson } from './selo.ts';

export const CHAVE_PERFIL = 'perfil';
export const NOME_MAXIMO = 80;
export const MATRICULA_MAXIMA = 20;

export interface Perfil {
  nome: string;
  matricula: string;
  email: string;
  /** discente, docente ou os dois (perguntado nas boas-vindas). */
  papel: Papel;
}

const PAPEIS_VALIDOS: Papel[] = ['discente', 'docente', 'ambos'];

/** Confere e limpa. Devolve o perfil pronto ou a primeira mensagem de erro. */
export function validarPerfil(p: Perfil): { perfil: Perfil } | { erro: string; campo: keyof Perfil } {
  if (!PAPEIS_VALIDOS.includes(p.papel)) return { erro: 'Diga se você é discente, docente ou os dois.', campo: 'papel' };
  const nome = p.nome.trim().replace(/\s+/g, ' ');
  const matricula = p.matricula.replace(/\D/g, '');
  const email = normalizarEmail(p.email);
  if (nome.length < 2 || !nome.includes(' ')) {
    return { erro: 'Escreva o nome e o sobrenome, como estão na chamada.', campo: 'nome' };
  }
  if (nome.length > NOME_MAXIMO) return { erro: `O nome tem no máximo ${NOME_MAXIMO} letras.`, campo: 'nome' };
  if (matricula.length > MATRICULA_MAXIMA) return { erro: 'Matrícula comprida demais.', campo: 'matricula' };
  if (email && !emailValido(email)) return { erro: 'Esse e-mail não parece certo.', campo: 'email' };
  return { perfil: { nome, matricula, email, papel: p.papel } };
}

export function lerPerfil(texto: string | null): Perfil | null {
  if (!texto) return null;
  try {
    const p = JSON.parse(texto);
    if (typeof p?.nome !== 'string') return null;
    // Perfil de antes da pergunta: discente. A área do professor só aparece para quem
    // escolheu docente ou os dois no cadastro (dá para refazer em Perfil > Sair).
    const papel: Papel = PAPEIS_VALIDOS.includes(p.papel) ? p.papel : 'discente';
    return { nome: p.nome, matricula: p.matricula ?? '', email: p.email ?? '', papel };
  } catch {
    return null;
  }
}

export const primeiroNome = (p: Perfil | null) => p?.nome.split(' ')[0] ?? '';

/** O que vai selado no cadastro (só o servidor abre). */
export function dadosPessoais(p: Perfil) {
  return { nome: p.nome.slice(0, NOME_MAXIMO), matricula: p.matricula.slice(0, MATRICULA_MAXIMA),
           ...(p.email ? { email: p.email } : {}) };
}

/** Mensagem de cadastro de uma turma (presenca.cadastro.v2), a partir do perfil. */
export function mensagemCadastro(p: Perfil, aluno: string, turma: string, emMs: number,
                                 chaveServidor: string, aleatorio: (n: number) => Uint8Array) {
  return { eventType: 'presenca.cadastro.v2', aluno, turma,
           pessoal: selarJson(dadosPessoais(p), chaveServidor, aleatorio), emMs };
}

// ---- métricas (aba Perfil) -----------------------------------------------------
export interface AulaRegistrada { codigo: string; percentual: number; acumulado_s: number; encerrada_em: number }

export const PRESENCA_MINIMA = 75;     // % — o mesmo do servidor

/** Resumo do semestre a partir das aulas guardadas no aparelho. */
export function metricas(aulas: AulaRegistrada[]) {
  const presencas = aulas.filter((a) => a.percentual >= PRESENCA_MINIMA).length;
  const media = aulas.length ? aulas.reduce((s, a) => s + a.percentual, 0) / aulas.length : 0;
  const minutos = Math.round(aulas.reduce((s, a) => s + a.acumulado_s, 0) / 60);
  const porTurma = new Map<string, { aulas: number; presencas: number; media: number }>();
  for (const a of aulas) {
    const t = porTurma.get(a.codigo) ?? { aulas: 0, presencas: 0, media: 0 };
    t.media = (t.media * t.aulas + a.percentual) / (t.aulas + 1);
    t.aulas += 1;
    t.presencas += a.percentual >= PRESENCA_MINIMA ? 1 : 0;
    porTurma.set(a.codigo, t);
  }
  // Sequência atual de presenças (da aula mais recente para trás)
  let sequencia = 0;
  for (const a of [...aulas].sort((x, y) => y.encerrada_em - x.encerrada_em)) {
    if (a.percentual < PRESENCA_MINIMA) break;
    sequencia += 1;
  }
  return { aulas: aulas.length, presencas, faltas: aulas.length - presencas, media, minutos, sequencia, porTurma };
}
