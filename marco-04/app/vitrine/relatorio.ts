// Vitrine web: o relatório "assinado pelo servidor" é um exemplo fixo; o resto é o módulo de verdade.
import type { Relatorio } from '../src/lib/relatorio';

export * from '../src/lib/relatorio';

const agora = Date.now();
const DEMO: Relatorio = {
  eventType: 'presenca.relatorio.v1', turma: 'K7QM2P', geradoEmMs: agora,
  aulas: [
    {
      aulaId: `demo-${agora - 60_000}`, inicioMs: agora - 60_000, emAndamento: true,
      alunos: [
        { aluno: 'tok-10ba682c', nome: 'Alany Gabrielly', matricula: '202105018', estado: 'PRESENTE', percentual: 86,
          aprovado: null, dentroS: 52, perdoadoS: 0, mensagens: 13, celularParado: false, bateria: 0.82, ultimoContatoMs: agora },
        { aluno: 'tok-5e21c0d4', nome: 'Celular simulado', matricula: null, estado: 'AUSENCIA_TOLERADA', percentual: 61,
          aprovado: null, dentroS: 37, perdoadoS: 9, mensagens: 12, celularParado: true, bateria: 0.4, ultimoContatoMs: agora },
      ],
    },
    {
      aulaId: `demo-${agora - 2 * 86_400_000}`, inicioMs: agora - 2 * 86_400_000, emAndamento: false,
      alunos: [
        { aluno: 'tok-10ba682c', nome: 'Alany Gabrielly', matricula: '202105018', estado: 'PRESENTE', percentual: 96,
          aprovado: true, dentroS: 115, perdoadoS: 0, mensagens: 24, celularParado: false, bateria: 0.9, ultimoContatoMs: agora },
        { aluno: 'tok-5e21c0d4', nome: 'Celular simulado', matricula: null, estado: 'FORA', percentual: 58,
          aprovado: false, dentroS: 70, perdoadoS: 15, mensagens: 22, celularParado: true, bateria: 0.35, ultimoContatoMs: agora },
      ],
    },
  ],
};

export function abrirRelatorioSelado(_topico: string, _texto: string, _chave: string, turma: string,
  _aparelho: string, _minhaPrivada: string):
  { ok: true; relatorio: Relatorio } | { ok: false; motivo: string } {
  return { ok: true, relatorio: { ...DEMO, turma } };
}
