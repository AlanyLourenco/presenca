// Vitrine web: um aluno "na sala", com a presença subindo e sensores de exemplo.
import { useEffect, useState } from 'react';
import type { AvisoServidor, EstadoServidor } from '../src/lib/usar-aparelho';
import { leituraDemo } from './usar-ancora';

export type { AvisoServidor, EstadoServidor } from '../src/lib/usar-aparelho';

export function useAparelho(_: {
  eu: unknown; sala: string; turma: string; aulaId: string | null; ativo: boolean;
  limiares: Record<string, number | null>; aoAviso: (a: AvisoServidor) => void; aoEncerrar: (e: EstadoServidor) => void;
}) {
  const [agora, setAgora] = useState(Date.now());
  const [inicio] = useState(Date.now());
  const [leitura, setLeitura] = useState(leituraDemo);
  const [redeCaida, setRedeCaida] = useState(false);
  useEffect(() => {
    const t = setInterval(() => { setAgora(Date.now()); setLeitura(leituraDemo()); }, 1000);
    return () => clearInterval(t);
  }, []);
  const passou = (agora - inicio) / 1000;
  const tempoAulaS = 50 + passou;
  const acumuladoS = 41 + passou;
  const estado: EstadoServidor = {
    estado: 'PRESENTE', acumuladoS, provisorioS: 0, percentual: (acumuladoS / tempoAulaS) * 100,
    orcamentoRestanteS: 36, tempoAulaS, classe: 'dentro', dentroPoligono: null, encerrada: false, emitidoEmMs: agora,
  };
  const sensores = {
    disponivel: true,
    outros: { giroscopio: true, barometro: true, luz: true, magnetometro: true, passos: true },
    ultimo: { x: 0.01, y: -0.02, z: 0.99 },
    agora: {},
    enviado: {
      acelerometro: { movimento: 0.004, parado: true },
      bateria: { nivel: 0.82, carregando: false },
      giroscopio: { rotacao: 0.02 },
      barometro: { hPa: 912.4 },
      luz: { lux: 214 },
      passos: { passos: 0, porMinuto: 0 },
      magnetometro: { uT: 41.7 },
    } as any,
  };
  return {
    estadoBle: 'escutando' as const,
    leitura,
    sensores,
    envio: { sequencia: 14 + Math.floor(passou / 5), fila: 0, descartados: 0, sensores: 12 + Math.floor(passou / 5) },
    redeCaida,
    proximaAnomalia: 'duplicata' as const,
    estado,
    estadoValido: true,
    agora,
    recusadas: { total: 0, motivo: '' },
    armarAnomalia() { return null; },
    alternarRede() { setRedeCaida(!redeCaida); },
  };
}
