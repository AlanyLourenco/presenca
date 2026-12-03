// Dados de demonstração da vitrine web (só no navegador; ver metro.config.js).
import type { TurmaLocal } from '../src/lib/db';
import { DURACAO_AULA_DEMO_S } from '../src/lib/config';

const agora = Date.now();

export const TURMAS: TurmaLocal[] = [
  {
    eventType: 'presenca.turma.v1', papel: 'aluno', publicada: true, publicadoEmMs: agora,
    codigo: 'K7QM2P', nome: 'Software para Sistemas Ubíquos', sala: 'sala-pc',
    periodos: [{ dia: 2, inicio: '08:00', fim: '09:40' }, { dia: 4, inicio: '08:00', fim: '09:40' }],
    // Aula de demonstração já começada: a tela da aula mostra a contagem ao vivo.
    aulaAgora: { inicioMs: agora - 50_000, duracaoS: DURACAO_AULA_DEMO_S },
    limiar1mDbm: -60, limiares: { 'anc-pc-1': -60, 'anc-pc-2': -57 },
  },
  {
    eventType: 'presenca.turma.v1', papel: 'aluno', publicada: true, publicadoEmMs: agora,
    codigo: 'B4DX9Q', nome: 'Banco de Dados', sala: 'sala-pc',
    periodos: [{ dia: 3, inicio: '10:00', fim: '11:40' }],
    aulaAgora: null, limiar1mDbm: -60, limiares: { 'anc-pc-1': -60 },
  },
];

export const TURMAS_ADMIN: TurmaLocal[] = [
  { ...TURMAS[0], papel: 'admin' },
  { ...TURMAS[1], papel: 'admin', publicada: false },
];
