// Vitrine web: as duas âncoras "ouvidas" com um sinal que oscila um pouco.
import { useEffect, useState } from 'react';
import type { Leitura } from '../src/lib/usar-ancora';

export type { Leitura, LeituraAncora } from '../src/lib/usar-ancora';

export function leituraDemo(): Leitura {
  const r1 = -58 + Math.round(Math.random() * 4 - 2);
  const r2 = -66 + Math.round(Math.random() * 4 - 2);
  return {
    rssi: r1, regiao: 'DENTRO_ALCANCE', distancia: 0.8, token: '3fa2c917', porSegundo: 9.6, qualquerPorSegundo: 31.2,
    ancoras: [
      { id: 'anc-pc-1', rssi: r1, distancia: 0.8, token: '3fa2c917', porSegundo: 9.6 },
      { id: 'anc-pc-2', rssi: r2, distancia: 2.4, token: '81d04b6e', porSegundo: 7.1 },
    ],
  };
}

export function useAncora(_limiares: Record<string, number | null>, _ancoras: readonly string[]) {
  const [leitura, setLeitura] = useState<Leitura>(leituraDemo);
  const [calibrando, setCalibrando] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(() => setLeitura(leituraDemo()), 1500);
    return () => clearInterval(t);
  }, []);
  return {
    medidor: null,
    estadoBle: 'escutando' as const,
    leitura,
    calibrando,
    async calibrar(ancora: string): Promise<number | null> {
      setCalibrando(ancora);
      await new Promise((ok) => setTimeout(ok, 1500));
      setCalibrando(null);
      return ancora === 'anc-pc-1' ? -60 : -57;
    },
  };
}
