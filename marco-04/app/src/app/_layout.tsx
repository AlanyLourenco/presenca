import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { lerAjuste, migrar } from '@/lib/db';
import { definirPapel } from '@/lib/papel';
import { CHAVE_PERFIL, lerPerfil } from '@/lib/perfil';
// Marco 4: a tarefa do segundo plano precisa ser definida ao carregar o app.
import '@/lib/segundo-plano';
import { IconeRedondo } from '@/ui/componentes';
import { CHAVE_TEMA, definirPreferenciaTema, useCores, useEscuro } from '@/ui/tema';

/** Lê a preferência de tema guardada (Perfil > Aparência) ao abrir o app. */
function CarregarPreferencias() {
  const db = useSQLiteContext();
  useEffect(() => {
    lerAjuste(db, CHAVE_TEMA).then(definirPreferenciaTema);
    lerAjuste(db, CHAVE_PERFIL).then((t) => { const p = lerPerfil(t); if (p) definirPapel(p.papel); });
  }, [db]);
  return null;
}

/** Voltar do cabeçalho: lê as cores na hora (o cabeçalho não pode ficar com o tema antigo). */
function BotaoVoltar() {
  const c = useCores();
  if (!router.canGoBack()) return null;
  return <IconeRedondo nome="voltar" rotulo="Voltar" fundo={c.cartao} onPress={() => router.back()} />;
}

export default function Layout() {
  const c = useCores();
  const escuro = useEscuro();
  // O cabeçalho da navegação segue o TEMA DA NAVEGAÇÃO (contexto), que muda junto com
  // o nosso. Só screenOptions não bastava: no Android o cabeçalho ficava claro no
  // modo escuro (fundo #EEF2FF e a seta de voltar sumindo).
  const base = escuro ? DarkTheme : DefaultTheme;
  const temaNavegacao = { ...base, dark: escuro,
    colors: { ...base.colors, background: c.fundo, card: c.fundoTopo, text: c.texto, border: c.borda, primary: c.tinta } };
  return (
    <ThemeProvider value={temaNavegacao}>
    <SQLiteProvider databaseName="presenca.db" onInit={migrar}>
      <CarregarPreferencias />
      <StatusBar style={escuro ? 'light' : 'dark'} />
      {/* No navegador (vitrine), a tela tem a largura de um celular. */}
      <View style={{ flex: 1, backgroundColor: Platform.OS === 'web' ? (escuro ? '#05070F' : '#DDE2F5') : c.fundo }}>
      <View style={Platform.OS === 'web'
        ? { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center', overflow: 'hidden' }
        : { flex: 1 }}>
      <Stack
        screenOptions={{
          // Cores do cabeçalho e do fundo: do tema da navegação (acima), não daqui.
          headerShadowVisible: false,
          headerTitleAlign: 'center',
          headerTitleStyle: { fontSize: 16, fontWeight: '500' },
          headerBackVisible: false,
          headerLeft: () => <BotaoVoltar />,
          animation: 'fade_from_bottom',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false, title: 'Presença' }} />
        <Stack.Screen name="boas-vindas" options={{ headerShown: false, title: 'Boas-vindas' }} />
        <Stack.Screen name="perfil" options={{ headerShown: false, title: 'Perfil' }} />
        {/* Telas com título grande próprio (Hero): sem o título repetido no cabeçalho.
            As abas da barra (Entrar, Professor) nem têm cabeçalho; as de dentro ficam só com o voltar. */}
        <Stack.Screen name="entrar" options={{ headerShown: false, title: 'Entrar numa turma' }} />
        <Stack.Screen name="ler-qr" options={{ title: 'Ler QR da turma' }} />
        <Stack.Screen name="turma/[codigo]" options={{ title: 'Aula', headerShown: false }} />
        <Stack.Screen name="admin/index" options={{ headerShown: false, title: 'Professor' }} />
        <Stack.Screen name="admin/[codigo]" options={{ title: 'Turma', headerShown: false }} />
        <Stack.Screen name="admin/relatorio/[codigo]" options={{ title: 'Relatório de presença' }} />
      </Stack>
      </View>
      </View>
    </SQLiteProvider>
    </ThemeProvider>
  );
}
