import { useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';

// Paleta (revista em 2026-12-01, 2ª vez, a pedido dela): sem amarelo e sem o brilho
// no fundo. Fundo liso, cartões em superfície própria, ação em ÍNDIGO. O modo escuro
// tem a SUA tabela (não é o claro invertido): fundo, cartão e bloco interno em três
// degraus diferentes, cartão com contorno, índigo mais claro para ler no escuro.
// Contraste conferido: texto e texto suave ≥ 4,5:1 sobre fundo, cartão e bloco.
// Tabela completa em marco-04/CLAUDE.md.
const claro = {
  fundo: '#EEF2FF',             // índigo bem claro, liso
  fundoTopo: '#EEF2FF',         // cabeçalho = fundo (sem degradê)
  cartao: '#FFFFFF',            // superfície
  contorno: 'transparent',      // borda do cartão (no claro, a sombra já separa)
  vidro: '#FFFFFF',             // superfícies pequenas sobre o fundo (ícones redondos, chips)
  painel: '#EEF1FB',            // bloco dentro do cartão
  elevado: '#FFFFFF',           // barra de navegação
  texto: '#1E1B4B',             // 15:1 no branco
  suave: '#4B5470',             // 7:1 no branco, 6,3:1 no fundo
  borda: '#D9DEF0',
  tinta: '#4F46E5',             // AÇÃO: botão principal, chip e aba ativos, barras
  tintaTexto: '#FFFFFF',        // 6,3:1 sobre o índigo
  acento: '#E0E7FF',            // ação secundária (fundo índigo suave)
  acentoTexto: '#3730A3',       // 8:1 sobre o índigo suave
  aviso: '#FFEDD5',             // fundo dos cartões de aviso (laranja suave)
  presente: '#15803D',
  tolerancia: '#B45309',
  fora: '#DC2626',
  neutro: '#8A90A8',            // placeholder, linha do campo
  pontoPresente: '#22C55E',
  pontoTolerancia: '#F59E0B',
  pontoFora: '#EF4444',
};

const escuro: typeof claro = {
  fundo: '#0B0E1A',             // quase preto azulado
  fundoTopo: '#0B0E1A',
  cartao: '#151A2D',            // 1º degrau acima do fundo
  contorno: '#232A47',          // no escuro sombra não aparece: contorno fino
  vidro: '#1C2238',
  painel: '#1F2640',            // 2º degrau (bloco dentro do cartão)
  elevado: '#1C2238',
  texto: '#E7E9F7',             // 14:1 no cartão
  suave: '#A4ABC8',             // 7,6:1 no cartão, 6,4:1 no bloco
  borda: '#2C3455',
  tinta: '#8B93FF',             // índigo claro: legível e com contraste no escuro
  tintaTexto: '#0B0E1A',        // 7:1 sobre o índigo claro
  acento: '#262D57',
  acentoTexto: '#C7CCFF',       // 8:1 sobre o acento
  aviso: '#3A2614',             // âmbar bem escuro, texto claro por cima
  presente: '#4ADE80',
  tolerancia: '#FBBF24',
  fora: '#F87171',
  neutro: '#6E7594',
  pontoPresente: '#4ADE80',
  pontoTolerancia: '#FBBF24',
  pontoFora: '#F87171',
};

export type Cores = typeof claro;

// ---- preferência de tema (Perfil > Aparência) ------------------------------------
// Claro por padrão, como as referências visuais; o estudante pode escolher escuro
// ou seguir o sistema. Guardada na tabela `ajustes` (chave `tema`): o _layout lê
// ao abrir e chama definirPreferenciaTema.
export type PreferenciaTema = 'claro' | 'escuro' | 'sistema';
export const CHAVE_TEMA = 'tema';
export const PREFERENCIA_PADRAO: PreferenciaTema = 'claro';

let preferencia: PreferenciaTema = PREFERENCIA_PADRAO;
const ouvintes = new Set<() => void>();

export function definirPreferenciaTema(p: string | null) {
  const nova: PreferenciaTema = p === 'escuro' || p === 'sistema' ? p : 'claro';
  if (nova === preferencia) return;
  preferencia = nova;
  ouvintes.forEach((o) => o());
}

function assinarTema(o: () => void) {
  ouvintes.add(o);
  return () => { ouvintes.delete(o); };
}

export function usePreferenciaTema() {
  return useSyncExternalStore(assinarTema, () => preferencia, () => preferencia);
}

/** true quando o tema efetivo é o escuro. */
export function useEscuro() {
  const p = usePreferenciaTema();
  const sistema = useColorScheme();
  return p === 'escuro' || (p === 'sistema' && sistema === 'dark');
}

export function useCores(): Cores {
  return useEscuro() ? escuro : claro;
}

export const espaco = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
export const raio = 28;           // cartões
export const raioInterno = 22;    // blocos dentro dos cartões
/** Fonte do sistema: títulos em sans com tracking apertado (a palavra em destaque vai em itálico). */
export const fonteTitulo = undefined;
