import { useColorScheme } from 'react-native';

// Identidade visual do Marco 4 (ver marco-04/CLAUDE.md): papel creme quente,
// esfera lilás desfocada, cartões claros translúcidos, títulos com serifa,
// botões e campos em pílula com borda lilás, status em tons pastel.
const claro = {
  fundo: '#FBF4EC',
  pessego: '#F9E6D8',
  cartao: 'rgba(255,255,255,0.66)',
  texto: '#1E1B18',
  suave: '#6F665F',
  borda: 'rgba(60,40,30,0.09)',
  lilas: '#C9B8F0',
  lilasClaro: '#EDE4FB',
  primaria: '#5B4796',          // tinta lilás escura: texto de botão secundário e links
  primariaTexto: '#1E1B18',     // texto sobre o botão principal (fundo lilás claro)
  presente: '#2F7D47',          // em texto; os pontos usam os tons pastel abaixo
  tolerancia: '#A86412',
  fora: '#B9473A',
  neutro: '#8A817A',
  campo: 'rgba(255,255,255,0.7)',
  pontoPresente: '#8FD19E',
  pontoTolerancia: '#F2A65A',
  pontoFora: '#F07C6C',
};

const escuro: typeof claro = {
  fundo: '#1A1715',
  pessego: '#2A211C',
  cartao: 'rgba(255,255,255,0.06)',
  texto: '#F3ECE6',
  suave: '#B5ABA3',
  borda: 'rgba(255,255,255,0.09)',
  lilas: '#8E7BC8',
  lilasClaro: '#2E2640',
  primaria: '#C9B8F0',
  primariaTexto: '#F3ECE6',
  presente: '#8FD19E',
  tolerancia: '#F2B571',
  fora: '#F29486',
  neutro: '#8F8B83',
  campo: 'rgba(255,255,255,0.05)',
  pontoPresente: '#8FD19E',
  pontoTolerancia: '#F2A65A',
  pontoFora: '#F07C6C',
};

export type Cores = typeof claro;

export function useCores(): Cores {
  return useColorScheme() === 'dark' ? escuro : claro;
}

export const espaco = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };
export const raio = 20;
export const fonteTitulo = 'serif';
