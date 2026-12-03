import { router, usePathname } from 'expo-router';
import { type ReactNode, type Ref, useEffect, useState } from 'react';
import {
  ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, type TextInputProps, View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { mqtt } from '@/lib/mqtt';
import { ehDiscente, ehDocente, usePapel, type Papel } from '@/lib/papel';
import { Icone, type NomeIcone } from './icones';
import { espaco, raio, raioInterno, useCores } from './tema';

export { Icone } from './icones';

const ALTURA_BARRA = 64;

/** Fundo da tela: cor lisa (sem brilho). Com `barra`, mostra a
 *  navegação flutuante em pílula (Início · Entrar · Perfil · Professor). */
/** `topo`: a tela não tem cabeçalho de navegação, então desce abaixo da barra de status. */
export function Tela({ children, barra, topo }: { children: ReactNode; barra?: boolean; topo?: boolean }) {
  const c = useCores();
  const { bottom, top } = useSafeAreaInsets();
  const folgaBarra = barra ? ALTURA_BARRA + espaco.xl : 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.fundo }}>
      <ScrollView
        style={{ backgroundColor: 'transparent' }}
        contentContainerStyle={{ padding: espaco.l, paddingTop: espaco.l + (topo ? top + espaco.m : 0), paddingBottom: bottom + espaco.xl + folgaBarra, gap: espaco.l }}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {barra && <BarraInferior />}
    </View>
  );
}

// `para`: quem vê o item (discente, docente ou os dois; ver lib/papel.ts).
const ITENS_BARRA: { rota: string; titulo: string; icone: NomeIcone; ativoEm: (p: string) => boolean;
                     para: (p: Papel) => boolean }[] = [
  { rota: '/', titulo: 'Início', icone: 'casa', ativoEm: (p) => p === '/', para: ehDiscente },
  { rota: '/entrar', titulo: 'Entrar', icone: 'mais', ativoEm: (p) => p.startsWith('/entrar') || p.startsWith('/ler-qr'),
    para: ehDiscente },
  { rota: '/admin', titulo: 'Professor', icone: 'turma', ativoEm: (p) => p.startsWith('/admin'), para: ehDocente },
  { rota: '/perfil', titulo: 'Perfil', icone: 'pessoa', ativoEm: (p) => p.startsWith('/perfil'), para: () => true },
];

export function BarraInferior() {
  const c = useCores();
  const { bottom } = useSafeAreaInsets();
  const caminho = usePathname();
  const papel = usePapel();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: espaco.l, right: espaco.l, bottom: bottom + espaco.m }}>
      <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: ALTURA_BARRA,
                      backgroundColor: c.elevado, borderRadius: 999, paddingHorizontal: espaco.s,
                      borderWidth: 1, borderColor: c.contorno }, sombra]}>
        {ITENS_BARRA.filter((it) => it.para(papel)).map((it) => {
          const ativo = it.ativoEm(caminho);
          return (
            <Pressable key={it.rota} accessibilityRole="tab" accessibilityState={{ selected: ativo }}
              accessibilityLabel={it.titulo}
              onPress={() => { if (!ativo) router.navigate(it.rota as never); }}
              style={{ flex: ativo ? 1.6 : 1, height: 48, borderRadius: 999, flexDirection: 'row', alignItems: 'center',
                       justifyContent: 'center', gap: espaco.s, backgroundColor: ativo ? c.acento : 'transparent' }}>
              <Icone nome={it.icone} cor={ativo ? c.acentoTexto : c.suave} tamanho={22} cheio={ativo} />
              {ativo && <Text style={{ color: c.acentoTexto, fontSize: 15, fontWeight: '600' }}>{it.titulo}</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const sombra: ViewStyle = Platform.select({
  web: { boxShadow: '0 12px 40px rgba(20,20,24,0.12)' } as ViewStyle,
  default: { elevation: 8, shadowColor: '#141418', shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
})!;

/** Título grande: a parte em `destaque` sai em itálico ("Olá,\n_estudante_"). */
/**
 * Título grande da tela. Com `aoVoltar`, a seta de voltar fica NA MESMA LINHA do
 * título (pedido dela: usar melhor o espaço; nada de seta sozinha numa faixa).
 */
export function Hero({ antes, destaque, depois, apoio, aoVoltar }: {
  antes?: string; destaque?: string; depois?: string; apoio?: ReactNode; aoVoltar?: () => void;
}) {
  const c = useCores();
  const titulo = (
    // Título numa linha só (pedido dela): nada de uma palavra embaixo da outra. Nome de
    // turma comprido (dado, não texto nosso) pode ir a 2 linhas ao lado da seta.
    <Text accessibilityRole="header" numberOfLines={aoVoltar ? 2 : undefined} adjustsFontSizeToFit={!!aoVoltar}
          minimumFontScale={0.75}
          style={{ flex: aoVoltar ? 1 : undefined, color: c.texto, fontSize: 28, lineHeight: 34, fontWeight: '600',
                   letterSpacing: -0.8 }}>
      {antes}
      {destaque ? <Text style={{ fontStyle: 'italic', fontWeight: '400', color: c.tinta }}>{destaque}</Text> : null}
      {depois}
    </Text>
  );
  return (
    <View style={{ gap: espaco.xs, marginTop: espaco.xs }}>
      {aoVoltar ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m }}>
          <IconeRedondo nome="voltar" rotulo="Voltar" fundo={c.vidro} onPress={aoVoltar} />
          {titulo}
        </View>
      ) : titulo}
      {apoio}
    </View>
  );
}

export function Cartao({ children, estilo, vidro }: { children: ReactNode; estilo?: ViewStyle; vidro?: boolean }) {
  const c = useCores();
  return (
    <View style={[{ backgroundColor: vidro ? c.vidro : c.cartao, borderRadius: raio, padding: espaco.l + 2,
                    gap: espaco.m, borderWidth: 1, borderColor: c.contorno }, estilo]}>
      {children}
    </View>
  );
}

/** Bloco cinza-índigo claro dentro de um cartão (o lugar da "foto" na referência). */
export function Painel({ children, estilo }: { children: ReactNode; estilo?: ViewStyle }) {
  const c = useCores();
  return (
    <View style={[{ backgroundColor: c.painel, borderRadius: raioInterno, padding: espaco.l, gap: espaco.s }, estilo]}>
      {children}
    </View>
  );
}

/** Cartão que abre e fecha (detalhes técnicos ficam fechados por padrão). */
export function Secao({ titulo, icone, resumo, aberta: inicial = false, children }: {
  titulo: string; icone?: NomeIcone; resumo?: string; aberta?: boolean; children: ReactNode;
}) {
  const c = useCores();
  const [aberta, setAberta] = useState(inicial);
  return (
    <Cartao estilo={{ gap: aberta ? espaco.m : 0 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: aberta }} onPress={() => setAberta(!aberta)}
                 style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m }}>
        {icone && <IconeRedondo nome={icone} />}
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.texto, fontSize: 17, fontWeight: '500', letterSpacing: -0.3 }}>{titulo}</Text>
          {resumo ? <Text style={{ color: c.suave, fontSize: 13, marginTop: 2 }}>{resumo}</Text> : null}
        </View>
        <Icone nome={aberta ? 'cima' : 'baixo'} cor={c.suave} tamanho={20} />
      </Pressable>
      {aberta && children}
    </Cartao>
  );
}

export function IconeRedondo({ nome, onPress, rotulo, fundo }: {
  nome: NomeIcone; onPress?: () => void; rotulo?: string; fundo?: string;
}) {
  const c = useCores();
  const conteudo = (
    <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
                   backgroundColor: fundo ?? c.painel }}>
      <Icone nome={nome} cor={c.texto} tamanho={20} />
    </View>
  );
  if (!onPress) return conteudo;
  return <Pressable accessibilityRole="button" accessibilityLabel={rotulo} hitSlop={6} onPress={onPress}>{conteudo}</Pressable>;
}

export function Titulo({ children }: { children: ReactNode }) {
  const c = useCores();
  return <Text style={{ color: c.texto, fontSize: 19, fontWeight: '500', letterSpacing: -0.4 }}>{children}</Text>;
}

export function Texto({ children, suave, tamanho = 15 }: { children: ReactNode; suave?: boolean; tamanho?: number }) {
  const c = useCores();
  return <Text style={{ color: suave ? c.suave : c.texto, fontSize: tamanho, lineHeight: tamanho * 1.45 }}>{children}</Text>;
}

type TipoBotao = 'primario' | 'secundario' | 'destaque' | 'perigo';

/** primario = pílula índigo · secundario = índigo suave · destaque = índigo com seta no fim ·
 *  perigo = contorno com texto vermelho. Sem amarelo e sem círculo preto (pedido dela). */
export function Botao({ titulo, onPress, tipo = 'primario', desativado, carregando, icone }: {
  titulo: string; onPress: () => void; tipo?: TipoBotao; desativado?: boolean; carregando?: boolean; icone?: NomeIcone;
}) {
  const c = useCores();
  const fundo = { primario: c.tinta, secundario: c.acento, destaque: c.tinta, perigo: 'transparent' }[tipo];
  const cor = { primario: c.tintaTexto, secundario: c.acentoTexto, destaque: c.tintaTexto, perigo: c.fora }[tipo];
  const seta = tipo === 'destaque';
  return (
    <Pressable
      onPress={onPress}
      disabled={desativado || carregando}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(desativado || carregando) }}
      style={({ pressed }) => ({
        backgroundColor: fundo, borderRadius: 999, minHeight: 52, paddingHorizontal: espaco.xl,
        alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: espaco.s,
        borderWidth: tipo === 'perigo' ? 1 : 0, borderColor: c.fora,
        opacity: desativado ? 0.4 : pressed ? 0.85 : 1,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      {carregando && <ActivityIndicator color={cor} />}
      {icone && !carregando && <Icone nome={icone} cor={cor} tamanho={18} />}
      <Text style={{ color: cor, fontSize: 16, fontWeight: '600' }}>{titulo}</Text>
      {seta && !carregando && <Icone nome="seta" cor={cor} tamanho={18} />}
    </Pressable>
  );
}

/** Campo sublinhado, como na tela de login da referência. */
export function Campo(props: TextInputProps & { rotulo: string; ref?: Ref<TextInput> }) {
  const c = useCores();
  const { rotulo, style, ref, ...resto } = props;
  const [foco, setFoco] = useState(false);
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: c.suave, fontSize: 13, fontWeight: '500' }}>{rotulo}</Text>
      <TextInput
        ref={ref}
        placeholderTextColor={c.neutro}
        accessibilityLabel={rotulo}
        {...resto}
        onFocus={(e) => { setFoco(true); resto.onFocus?.(e); }}
        onBlur={(e) => { setFoco(false); resto.onBlur?.(e); }}
        style={[{ color: c.texto, borderBottomWidth: foco ? 2 : 1, borderBottomColor: foco ? c.tinta : c.neutro,
                  paddingVertical: espaco.s, minHeight: 48, fontSize: 17 },
                Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null, style]}
      />
    </View>
  );
}

export function Chip({ texto, ativo, onPress, icone }: { texto: string; ativo?: boolean; onPress?: () => void; icone?: NomeIcone }) {
  const c = useCores();
  const conteudo = (
    <View style={{ paddingHorizontal: 16, minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6,
                   borderRadius: 999, borderWidth: 1, borderColor: ativo ? c.tinta : c.borda,
                   backgroundColor: ativo ? c.tinta : c.vidro }}>
      {icone && <Icone nome={icone} cor={ativo ? c.tintaTexto : c.texto} tamanho={15} />}
      <Text style={{ color: ativo ? c.tintaTexto : c.texto, fontSize: 14 }}>{texto}</Text>
    </View>
  );
  if (!onPress) return conteudo;
  return (
    // Alvo de toque de 44 px (o chip desenhado tem 38): 3 px a mais em cima e embaixo.
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!ativo }}
      style={{ paddingVertical: 3 }}>{conteudo}</Pressable>
  );
}

/** Etiqueta pequena, como "3 Beds" na referência: borda fina, sem ação. */
export function Etiqueta({ texto, ponto }: { texto: string; ponto?: string }) {
  const c = useCores();
  return (
    <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: c.borda,
                   flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {ponto && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ponto }} />}
      <Text style={{ color: c.texto, fontSize: 13 }}>{texto}</Text>
    </View>
  );
}

export function Linha({ children, gap = espaco.s }: { children: ReactNode; gap?: number }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap }}>{children}</View>;
}

/** Ponto + texto com o estado da conexão com o broker. */
export function IndicadorConexao() {
  const c = useCores();
  const [on, setOn] = useState(mqtt.conectado);
  useEffect(() => mqtt.aoMudarConexao(setOn), []);
  return <Etiqueta texto={on ? 'conectado ao servidor' : 'sem conexão'} ponto={on ? c.pontoPresente : c.pontoFora} />;
}

export const estilos = StyleSheet.create({
  numeroGrande: { fontSize: 56, lineHeight: 60, fontWeight: '500', letterSpacing: -2, fontVariant: ['tabular-nums'] },
});
