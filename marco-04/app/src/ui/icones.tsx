import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Ícones de traço fino (24×24, traço 1,6). `cheio` preenche os de forma fechada (aba ativa). */
const DESENHOS = {
  casa: (cor: string, cheio: boolean) => (
    <Path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"
          fill={cheio ? cor : 'none'} stroke={cor} strokeLinejoin="round" />
  ),
  mais: (cor: string) => <Path d="M12 5v14M5 12h14" stroke={cor} strokeLinecap="round" />,
  // duas pessoas: "os dois" (estuda e dá aula)
  pessoas: (cor: string) => (
    <>
      <Circle cx={9} cy={8.5} r={3.2} fill="none" stroke={cor} />
      <Path d="M3 19.5c.7-3.2 3.1-5 6-5s5.3 1.8 6 5" fill="none" stroke={cor} strokeLinecap="round" />
      <Path d="M15 5.6a3.2 3.2 0 1 1 0 5.8M17.5 14.7c1.8.6 3 2.3 3.5 4.8" fill="none" stroke={cor} strokeLinecap="round" />
    </>
  ),
  pessoa: (cor: string, cheio: boolean) => (
    <>
      <Circle cx={12} cy={8} r={3.6} fill={cheio ? cor : 'none'} stroke={cor} />
      <Path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6" fill={cheio ? cor : 'none'} stroke={cor} strokeLinecap="round" />
    </>
  ),
  seta: (cor: string) => <Path d="M5 12h13M13 6.5 18.5 12 13 17.5" stroke={cor} strokeLinecap="round" strokeLinejoin="round" />,
  voltar: (cor: string) => <Path d="M19 12H6M11 6.5 5.5 12l5.5 5.5" stroke={cor} strokeLinecap="round" strokeLinejoin="round" />,
  baixo: (cor: string) => <Path d="m6 9.5 6 6 6-6" stroke={cor} strokeLinecap="round" strokeLinejoin="round" />,
  cima: (cor: string) => <Path d="m6 14.5 6-6 6 6" stroke={cor} strokeLinecap="round" strokeLinejoin="round" />,
  sino: (cor: string) => (
    <Path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.5h4" stroke={cor} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  ),
  sinal: (cor: string) => (
    <Path d="M4.5 9.5a10.6 10.6 0 0 1 15 0M7.3 12.6a6.6 6.6 0 0 1 9.4 0M10.1 15.6a2.6 2.6 0 0 1 3.8 0M12 19h0"
          stroke={cor} fill="none" strokeLinecap="round" />
  ),
  escudo: (cor: string) => (
    <Path d="M12 3.5 5.5 6v5.3c0 4.2 2.8 7.3 6.5 9.2 3.7-1.9 6.5-5 6.5-9.2V6zM9.2 12l2 2 3.8-4"
          stroke={cor} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  ),
  pulso: (cor: string) => <Path d="M3 12h3.5l2.5-6 4 12 2.5-6H21" stroke={cor} fill="none" strokeLinecap="round" strokeLinejoin="round" />,
  sol: (cor: string) => (
    <>
      <Circle cx={12} cy={12} r={4} stroke={cor} fill="none" />
      <Path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
            stroke={cor} strokeLinecap="round" />
    </>
  ),
  grafico: (cor: string) => <Path d="M4 20h16M7 16.5v-5M12 16.5V7M17 16.5v-8" stroke={cor} strokeLinecap="round" />,
  engrenagem: (cor: string) => (
    <>
      <Circle cx={12} cy={12} r={3} stroke={cor} fill="none" />
      <Path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"
            stroke={cor} strokeLinecap="round" />
    </>
  ),
  lixeira: (cor: string) => (
    <Path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.5 7M10 11v5M14 11v5"
          stroke={cor} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  ),
  info: (cor: string) => (
    <>
      <Circle cx={12} cy={12} r={8.5} stroke={cor} fill="none" />
      <Path d="M12 11v5.5M12 7.8h0" stroke={cor} strokeLinecap="round" />
    </>
  ),
  lapis: (cor: string) => (
    <Path d="M14.5 5.5l4 4M4.5 19.5l1-4.5L16 4.5a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L9 18.5z"
          stroke={cor} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  ),
  lua: (cor: string) => <Path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" stroke={cor} fill="none" strokeLinejoin="round" />,
  raio: (cor: string) => <Path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12z" stroke={cor} fill="none" strokeLinejoin="round" />,
  relogio: (cor: string) => (
    <>
      <Circle cx={12} cy={12} r={8.5} stroke={cor} fill="none" />
      <Path d="M12 7.5V12l3 2" stroke={cor} fill="none" strokeLinecap="round" />
    </>
  ),
  qr: (cor: string) => (
    <>
      <Rect x={4} y={4} width={6} height={6} rx={1.2} stroke={cor} fill="none" />
      <Rect x={14} y={4} width={6} height={6} rx={1.2} stroke={cor} fill="none" />
      <Rect x={4} y={14} width={6} height={6} rx={1.2} stroke={cor} fill="none" />
      <Path d="M14 14h2.5v2.5M20 14v6h-3.5M14 18.5V20" stroke={cor} fill="none" strokeLinecap="round" />
    </>
  ),
  turma: (cor: string) => (
    <>
      <Path d="M4 6.5h16M4 12h9M4 17.5h6" stroke={cor} strokeLinecap="round" />
      <Circle cx={17.5} cy={16} r={3} stroke={cor} fill="none" />
    </>
  ),
  lista: (cor: string) => <Path d="M8.5 7h11M8.5 12h11M8.5 17h11M4.5 7h0M4.5 12h0M4.5 17h0" stroke={cor} strokeLinecap="round" />,
  ancora: (cor: string) => (
    <>
      <Circle cx={12} cy={12} r={2.2} stroke={cor} fill="none" />
      <Path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"
            stroke={cor} fill="none" strokeLinecap="round" />
    </>
  ),
  sair: (cor: string) => (
    <Path d="M14 4.5h4.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H14M10 16.5 14.5 12 10 7.5M14.5 12H4"
          stroke={cor} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  ),
};

export type NomeIcone = keyof typeof DESENHOS;

export function Icone({ nome, cor, tamanho = 22, cheio = false }: { nome: NomeIcone; cor: string; tamanho?: number; cheio?: boolean }) {
  return (
    <Svg width={tamanho} height={tamanho} viewBox="0 0 24 24" strokeWidth={1.6} fill="none">
      {DESENHOS[nome](cor, cheio)}
    </Svg>
  );
}
