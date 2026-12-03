/**
 * Intervalo do professor (entrega final).
 *
 * O intervalo da agenda entra sozinho no servidor. O professor também pode
 * adiantar, estender ou dar uma pausa fora da agenda pelo botão: o pedido sai
 * assinado com a chave deste aparelho, e o servidor só aceita se este aparelho
 * entrou com uma conta de professor que tem a turma. A resposta (a situação da
 * turma) volta retida e assinada pelo servidor.
 */
import { useEffect, useState } from 'react';
import { abrirDe, envelopar } from './assinatura';
import { CHAVE_PUBLICA_SERVIDOR, topicos } from './config';
import { minhaIdentidade } from './identidade';
import { mqtt } from './mqtt';
import { montarPausa } from './pausa-msg';

export { montarPausa };

export interface SituacaoPausa {
  turma: string;
  aulaAberta: boolean;
  emPausa: boolean;
  pausaDesdeMs?: number | null;
  pausaAteMs?: number | null;
  margemVoltaS?: number;
}

/** Devolve false sem conexão. */
export async function pedirPausa(turma: string, acao: 'iniciar' | 'retomar') {
  const eu = await minhaIdentidade();
  const topico = topicos.pausa(turma);
  return mqtt.publicar(topico, envelopar(eu.privada, eu.aluno, topico, montarPausa(eu.aluno, turma, acao, Date.now())),
                       { qos: 1 });
}

/** A última situação publicada pelo servidor (retida). */
export function useSituacaoPausa(turma: string | null) {
  const [s, setS] = useState<SituacaoPausa | null>(null);
  useEffect(() => {
    if (!turma) return;
    return mqtt.assinar(topicos.pausaEstado(turma), (top, texto) => {
      const a = abrirDe(top, texto, CHAVE_PUBLICA_SERVIDOR);
      if (a.ok) setS(a.carga as SituacaoPausa);
    });
  }, [turma]);
  return s;
}
