import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lerAjuste, listarTurmas, type TurmaLocal } from '@/lib/db';
import { minhaIdentidade } from '@/lib/identidade';
import { CHAVE_PERFIL, lerPerfil, primeiroNome } from '@/lib/perfil';
import { aulaEmAndamento, DIAS, proximaAula } from '@/lib/turma';
import {
  Botao, Cartao, Etiqueta, Hero, Icone, IconeRedondo, IndicadorConexao, Linha, Painel, Tela, Texto,
} from '@/ui/componentes';
import { espaco, useCores } from '@/ui/tema';

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia,' : h < 18 ? 'Boa tarde,' : 'Boa noite,';
}

export default function Inicio() {
  const db = useSQLiteContext();
  const c = useCores();
  const { top } = useSafeAreaInsets();
  const [turmas, setTurmas] = useState<TurmaLocal[]>([]);
  const [aluno, setAluno] = useState('');
  const [nome, setNome] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    listarTurmas(db, 'aluno').then(setTurmas);
    // Primeira vez: o perfil (nome, matrícula, e-mail) vem antes de tudo.
    lerAjuste(db, CHAVE_PERFIL).then((t) => {
      const p = lerPerfil(t);
      if (!p) router.replace('/boas-vindas');
      else if (p.papel === 'docente') router.replace('/admin');   // só dá aula: a casa é a área do professor
      else setNome(primeiroNome(p));
    });
  }, [db]));
  useEffect(() => { minhaIdentidade().then((e) => setAluno(e.aluno)); }, []);

  return (
    <Tela barra>
      {/* barra do topo: ícone · conexão · sino */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: top }}>
        <IconeRedondo nome="pessoa" fundo={c.vidro} rotulo="Perfil" onPress={() => router.navigate('/perfil')} />
        <IndicadorConexao />
        <IconeRedondo nome="sino" fundo={c.vidro} />
      </View>

      <Hero antes={`${saudacao()} `} destaque={nome || 'estudante'}
            apoio={<Texto suave>Sua frequência é registrada sozinha enquanto você está na sala.</Texto>} />

      {turmas.length === 0 ? (
        <Cartao>
          <Painel estilo={{ alignItems: 'flex-start', paddingVertical: espaco.xl }}>
            <IconeRedondo nome="qr" fundo={c.cartao} />
            <Text style={{ color: c.texto, fontSize: 20, fontWeight: '500', letterSpacing: -0.4 }}>Nenhuma turma ainda</Text>
            <Texto suave>Entre uma vez com o código ou o QR que o professor mostrar.</Texto>
          </Painel>
          <Botao titulo="Entrar numa turma" tipo="destaque" onPress={() => router.push('/entrar')} />
        </Cartao>
      ) : (
        turmas.map((t) => <CartaoTurma key={t.codigo} t={t} />)
      )}

      {turmas.length > 0 && (
        <Botao titulo="Entrar em outra turma" tipo="secundario" icone="mais" onPress={() => router.push('/entrar')} />
      )}

      {aluno !== '' && (
        <Texto suave tamanho={12}>
          Este aparelho aparece para o servidor como {aluno}: um pseudônimo, sem nome nem número do aparelho.
        </Texto>
      )}
    </Tela>
  );
}

function CartaoTurma({ t }: { t: TurmaLocal }) {
  const c = useCores();
  const agora = new Date();
  const aula = aulaEmAndamento(t, agora);
  const prox = proximaAula(t.periodos, agora);
  const dias = [...new Set(t.periodos.map((p) => p.dia))].sort().map((d) => DIAS[d]);
  const horario = t.periodos[0] ? `${t.periodos[0].inicio}–${t.periodos[0].fim}` : '';
  const abrir = () => router.push({ pathname: '/turma/[codigo]', params: { codigo: t.codigo } });
  return (
    <Pressable accessibilityRole="button" onPress={abrir}>
      {({ pressed }) => (
        <Cartao estilo={{ transform: [{ scale: pressed ? 0.99 : 1 }], gap: espaco.m }}>
          {/* Cabeçalho: nome, horário e sala numa leitura só (sem chips espalhados). */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m }}>
            <IconeRedondo nome="turma" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: c.texto, fontSize: 17, fontWeight: '600', letterSpacing: -0.3 }} numberOfLines={2}>
                {t.nome}
              </Text>
              <Text style={{ color: c.suave, fontSize: 13 }} numberOfLines={1}>
                {[dias.join(', '), horario, t.sala].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
          {/* Faixa da aula: situação à esquerda, ação à direita, sem espaço sobrando. */}
          <Painel estilo={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m,
                            paddingVertical: espaco.m, paddingHorizontal: espaco.l }}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {aula && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.pontoPresente }} />}
                <Text style={{ color: c.suave, fontSize: 12, fontWeight: '500' }}>{aula ? 'Ao vivo agora' : 'Próxima aula'}</Text>
              </View>
              <Text style={{ color: c.texto, fontSize: 18, fontWeight: '600', letterSpacing: -0.4 }} numberOfLines={1}>
                {aula ? 'Aula acontecendo'
                  : prox ? `${DIAS[prox.getDay()]}, ${prox.toTimeString().slice(0, 5)}`
                  : 'Sem aulas na grade'}
              </Text>
            </View>
            {/* O cartão inteiro é o botão: a pílula é só a indicação visual. Aula agora = índigo cheio. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6,
                           backgroundColor: aula ? c.tinta : c.acento, borderRadius: 999,
                           paddingHorizontal: espaco.l, minHeight: 40 }}>
              <Text style={{ color: aula ? c.tintaTexto : c.acentoTexto, fontSize: 14, fontWeight: '600' }}>
                {aula ? 'Acompanhar' : 'Detalhes'}
              </Text>
              <Icone nome="seta" cor={aula ? c.tintaTexto : c.acentoTexto} tamanho={16} />
            </View>
          </Painel>
        </Cartao>
      )}
    </Pressable>
  );
}
