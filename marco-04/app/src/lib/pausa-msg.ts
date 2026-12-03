/** presenca.pausa.v1: o botão de intervalo do app do professor (sem rede: testável no node). */
export function montarPausa(aluno: string, turma: string, acao: 'iniciar' | 'retomar', agoraMs: number) {
  return { eventType: 'presenca.pausa.v1', aluno, turma, acao, emitidoEmMs: agoraMs };
}
