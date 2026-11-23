import { type ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, type TextInputProps, View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { mqtt } from '@/lib/mqtt';
import { espaco, fonteTitulo, raio, useCores } from './tema';

export function Tela({ children }: { children: ReactNode }) {
  const c = useCores();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.fundo }}>
      <Esfera />
      <ScrollView
        style={{ backgroundColor: 'transparent' }}
        contentContainerStyle={{ padding: espaco.l, paddingBottom: bottom + espaco.xl, gap: espaco.l }}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </View>
  );
}

/** A esfera lilás desfocada da identidade visual: anéis concêntricos translúcidos
 *  (o React Native não tem blur de verdade em todas as versões do Android). */
function Esfera() {
  const c = useCores();
  const camadas = [
    { d: 360, cor: c.pessego, o: 0.55, top: 420, left: -170 },
    { d: 300, cor: c.lilas, o: 0.10, top: -40, left: 40 },
    { d: 240, cor: c.lilas, o: 0.14, top: -10, left: 70 },
    { d: 180, cor: c.lilas, o: 0.18, top: 20, left: 100 },
    { d: 120, cor: '#E8D9FA', o: 0.30, top: 50, left: 130 },
  ];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {camadas.map((x, i) => (
        <View key={i} style={{ position: 'absolute', width: x.d, height: x.d, borderRadius: x.d / 2,
                               backgroundColor: x.cor, opacity: x.o, top: x.top, left: x.left }} />
      ))}
    </View>
  );
}

export function Cartao({ children, estilo }: { children: ReactNode; estilo?: ViewStyle }) {
  const c = useCores();
  return (
    <View style={[{ backgroundColor: c.cartao, borderColor: c.borda, borderWidth: 1, borderRadius: raio,
                    padding: espaco.l, gap: espaco.m }, estilo]}>
      {children}
    </View>
  );
}

export function Titulo({ children }: { children: ReactNode }) {
  const c = useCores();
  return <Text style={{ color: c.texto, fontSize: 21, fontFamily: fonteTitulo, fontWeight: '400' }}>{children}</Text>;
}

export function Texto({ children, suave, tamanho = 15 }: { children: ReactNode; suave?: boolean; tamanho?: number }) {
  const c = useCores();
  return <Text style={{ color: suave ? c.suave : c.texto, fontSize: tamanho, lineHeight: tamanho * 1.4 }}>{children}</Text>;
}

type TipoBotao = 'primario' | 'secundario' | 'perigo';

export function Botao({ titulo, onPress, tipo = 'primario', desativado, carregando }: {
  titulo: string; onPress: () => void; tipo?: TipoBotao; desativado?: boolean; carregando?: boolean;
}) {
  const c = useCores();
  const fundo = tipo === 'primario' ? c.lilasClaro : c.cartao;
  const cor = tipo === 'primario' ? c.primariaTexto : tipo === 'perigo' ? c.fora : c.primaria;
  const borda = tipo === 'perigo' ? c.fora : c.lilas;
  return (
    <Pressable
      onPress={onPress}
      disabled={desativado || carregando}
      accessibilityRole="button"
      style={({ pressed }) => ({
        backgroundColor: fundo, borderRadius: 999, minHeight: 48, paddingHorizontal: espaco.xl,
        alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: espaco.s,
        borderWidth: 1, borderColor: borda,
        opacity: desativado ? 0.4 : pressed ? 0.75 : 1,
      })}
    >
      {carregando && <ActivityIndicator color={cor} />}
      <Text style={{ color: cor, fontSize: 16, fontWeight: '500' }}>{titulo}</Text>
    </Pressable>
  );
}

export function Campo(props: TextInputProps & { rotulo: string }) {
  const c = useCores();
  const { rotulo, style, ...resto } = props;
  return (
    <View style={{ gap: espaco.xs }}>
      <Text style={{ color: c.suave, fontSize: 13, fontWeight: '600' }}>{rotulo}</Text>
      <TextInput
        placeholderTextColor={c.neutro}
        {...resto}
        style={[{ backgroundColor: c.campo, color: c.texto, borderColor: c.lilas, borderWidth: 1,
                  borderRadius: 999, paddingHorizontal: espaco.l, minHeight: 48, fontSize: 16 }, style]}
      />
    </View>
  );
}

export function Chip({ texto, ativo, onPress }: { texto: string; ativo?: boolean; onPress: () => void }) {
  const c = useCores();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!ativo }}
      style={{ paddingHorizontal: espaco.m, minHeight: 40, justifyContent: 'center', borderRadius: 999,
               borderWidth: 1, borderColor: ativo ? c.lilas : c.borda,
               backgroundColor: ativo ? c.lilasClaro : c.cartao }}
    >
      <Text style={{ color: c.texto, fontWeight: ativo ? '600' : '400' }}>{texto}</Text>
    </Pressable>
  );
}

export function Linha({ children, gap = espaco.s }: { children: ReactNode; gap?: number }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap }}>{children}</View>;
}

/** Bolinha + texto com o estado da conexão com o broker. */
export function IndicadorConexao() {
  const c = useCores();
  const [on, setOn] = useState(mqtt.conectado);
  useEffect(() => mqtt.aoMudarConexao(setOn), []);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? c.pontoPresente : c.pontoFora }} />
      <Text style={{ color: c.suave, fontSize: 13 }}>{on ? 'conectado ao servidor' : 'sem conexão'}</Text>
    </View>
  );
}

export const estilos = StyleSheet.create({
  numeroGrande: { fontSize: 44, fontFamily: fonteTitulo, fontWeight: '400', fontVariant: ['tabular-nums'] },
});
