import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SALA_PADRAO } from '@/lib/config';
import { listarTurmas, salvarTurma, type TurmaLocal } from '@/lib/db';
import { publicarTurma } from '@/lib/rede-turma';
import type { ContaProfessor } from '@/lib/conta';
import { aoMudarConta, contaAtual, entrarComo, sairDaConta } from '@/lib/sessao-admin';
import { gerarCodigo } from '@/lib/turma';
import { Botao, Cartao, Etiqueta, Hero, IconeRedondo, Linha, Tela, Texto } from '@/ui/componentes';
import { FormContaProfessor, type ModoConta } from '@/ui/conta-professor';
import { espaco, useCores } from '@/ui/tema';
import { plural } from '@/lib/plural';

export default function Admin() {
  const [conta, setConta] = useState<ContaProfessor | null>(contaAtual());
  useEffect(() => aoMudarConta(() => setConta(contaAtual())), []);
  return conta ? <ListaTurmas conta={conta} /> : <Portao />;
}

/** Sem conta neste aparelho: entrar ou criar (ui/conta-professor.tsx). */
function Portao() {
  const [modo, setModo] = useState<ModoConta>('entrar');
  return (
    <Tela barra topo>
      <Hero antes={'Área do '} destaque="professor"
            apoio={<Texto suave>{modo === 'criar'
              ? 'Crie a sua conta de professor. Ela vale também no painel web, com o mesmo e-mail e senha.'
              : 'Entre com a sua conta de professor (a mesma do painel web).'}</Texto>} />
      <FormContaProfessor aoEntrar={entrarComo} aoTrocarModo={(m) => setModo(m)} />
    </Tela>
  );
}

function ListaTurmas({ conta }: { conta: ContaProfessor }) {
  const db = useSQLiteContext();
  const c = useCores();
  const [turmas, setTurmas] = useState<TurmaLocal[]>([]);

  useFocusEffect(useCallback(() => { listarTurmas(db, 'admin').then(setTurmas); }, [db]));

  // Ao entrar, republica as turmas já publicadas deste celular: o servidor passa cada uma
  // para a conta de quem a criou (só o dono vê nomes e recebe o relatório).
  useEffect(() => {
    listarTurmas(db, 'admin').then((ts) => ts.filter((t) => t.publicada).forEach(async (t) => {
      const quando = await publicarTurma(t);
      if (quando !== null) await salvarTurma(db, t, 'admin', quando);
    }));
  }, [db, conta.email]);

  async function nova() {
    const codigo = gerarCodigo();
    await salvarTurma(db, { codigo, nome: 'Nova turma', sala: SALA_PADRAO, periodos: [], aulaAgora: null, limiar1mDbm: null },
                      'admin', null);
    router.push({ pathname: '/admin/[codigo]', params: { codigo } });
  }

  return (
    <Tela barra topo>
      <Cartao estilo={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m, paddingVertical: espaco.m }}>
        <IconeRedondo nome="pessoa" fundo={c.painel} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.texto, fontSize: 16, fontWeight: '500' }}>{conta.nome}</Text>
          <Text style={{ color: c.suave, fontSize: 13 }}>{conta.email}</Text>
        </View>
        <IconeRedondo nome="sair" rotulo="Sair da conta" fundo={c.painel} onPress={sairDaConta} />
      </Cartao>
      <Hero antes={'Suas '} destaque="turmas"
            apoio={<Texto suave>O estudante entra com o código ou o QR e passa a seguir a grade que você publicar.</Texto>} />
      {turmas.length === 0 && <Cartao><Texto suave>Nenhuma turma criada neste celular.</Texto></Cartao>}
      {turmas.map((t) => (
        <Pressable
          key={t.codigo}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/admin/[codigo]', params: { codigo: t.codigo } })}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.99 : 1 }] })}
        >
          <Cartao>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m }}>
              <IconeRedondo nome="turma" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.texto, fontSize: 18, fontWeight: '500', letterSpacing: -0.3 }}>{t.nome}</Text>
                <Text style={{ color: c.suave, fontSize: 13 }}>{t.sala} · código {t.codigo}</Text>
              </View>
            </View>
            <Linha gap={6}>
              <Etiqueta texto={plural(t.periodos.length, 'horário', 'horários')} />
              <Etiqueta texto={t.publicada ? 'publicada' : 'não publicada'}
                        ponto={t.publicada ? c.pontoPresente : c.pontoTolerancia} />
            </Linha>
          </Cartao>
        </Pressable>
      ))}
      <Botao titulo="Nova turma" icone="mais" onPress={nova} />
      {!conta.admin && (
        <Texto suave tamanho={13}>As turmas que você publica daqui ficam na sua conta: só você vê os nomes, aqui e no painel web.</Texto>
      )}
    </Tela>
  );
}
