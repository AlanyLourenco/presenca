/**
 * Perfil do estudante (entrega final): seus dados, suas métricas, configurações,
 * privacidade (apagar tudo, LGPD art. 18, VI) e sobre o app.
 */
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pedirApagamento, publicarCadastro } from '@/lib/conta';
import { apagarDadosDoEstudante, gravarAjuste, lerAjuste, listarTurmas, todasAulas, type TurmaLocal } from '@/lib/db';
import { minhaIdentidade, type Eu } from '@/lib/identidade';
import { definirPapel, PAPEIS } from '@/lib/papel';
import { sairDaConta } from '@/lib/sessao-admin';
import {
  CHAVE_PERFIL, lerPerfil, metricas, PRESENCA_MINIMA, validarPerfil, type AulaRegistrada, type Perfil,
} from '@/lib/perfil';
import {
  Botao, Campo, Cartao, Chip, Etiqueta, Hero, Icone, IconeRedondo, Linha, Painel, Tela, Texto, Titulo,
} from '@/ui/componentes';
import type { NomeIcone } from '@/ui/icones';
import {
  CHAVE_TEMA, definirPreferenciaTema, espaco, usePreferenciaTema, useCores, type PreferenciaTema,
} from '@/ui/tema';
import { plural } from '@/lib/plural';

const ULTIMAS_NO_GRAFICO = 8;
const ALTURA_GRAFICO = 120;

export default function PerfilTela() {
  const db = useSQLiteContext();
  const c = useCores();
  const { top } = useSafeAreaInsets();
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [aulas, setAulas] = useState<AulaRegistrada[]>([]);
  const [turmas, setTurmas] = useState<TurmaLocal[]>([]);
  const [eu, setEu] = useState<Eu | null>(null);

  const recarregar = useCallback(async () => {
    setPerfil(lerPerfil(await lerAjuste(db, CHAVE_PERFIL)));
    setAulas(await todasAulas(db));
    setTurmas(await listarTurmas(db, 'aluno'));
  }, [db]);
  useFocusEffect(useCallback(() => { recarregar(); }, [recarregar]));
  useEffect(() => { minhaIdentidade().then(setEu); }, []);

  return (
    <Tela barra>
      {/* Título e pseudônimo na mesma linha (o Início já está na barra de baixo). */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: top,
                     gap: espaco.m }}>
        <Hero antes={'Seu '} destaque="perfil" />
        <Etiqueta texto={eu ? eu.aluno : '…'} ponto={c.pontoPresente} />
      </View>

      <SeusDados perfil={perfil} turmas={turmas} aoSalvar={recarregar} />
      <Metricas aulas={aulas} turmas={turmas} />
      <Configuracoes />
      <Sair />
      <Privacidade aoApagar={() => router.replace('/boas-vindas')} />
      <Sobre eu={eu} />
    </Tela>
  );
}

// ---------------------------------------------------------------- seus dados
function SeusDados({ perfil, turmas, aoSalvar }: { perfil: Perfil | null; turmas: TurmaLocal[]; aoSalvar: () => void }) {
  const db = useSQLiteContext();
  const c = useCores();
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState<Perfil>({ nome: '', matricula: '', email: '', papel: 'discente' });
  const [msg, setMsg] = useState('');
  if (!perfil) return null;
  const iniciais = perfil.nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');

  async function salvar() {
    const r = validarPerfil(rascunho);
    if ('erro' in r) return setMsg(r.erro);
    await gravarAjuste(db, CHAVE_PERFIL, JSON.stringify(r.perfil));
    definirPapel(r.perfil.papel);
    // O professor vê o nome novo: o cadastro sai de novo em cada turma.
    const enviados = await Promise.all(turmas.map((t) => publicarCadastro(r.perfil, t.codigo)));
    setMsg(enviados.every(Boolean) ? '' : 'Salvo. Sem conexão agora: o professor recebe quando a internet voltar.');
    setEditando(false);
    aoSalvar();
  }

  return (
    <Cartao estilo={{ gap: espaco.l }}>
      <Linha gap={espaco.m}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.acento,
                       alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.acentoTexto, fontSize: 22, fontWeight: '500' }}>{iniciais}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.texto, fontSize: 20, fontWeight: '500', letterSpacing: -0.4 }}>{perfil.nome}</Text>
          <Text style={{ color: c.suave, fontSize: 14 }}>
            {PAPEIS.find((x) => x.valor === perfil.papel)?.titulo}
            {perfil.matricula ? ` · matrícula ${perfil.matricula}` : ''}
          </Text>
          {perfil.email !== '' && <Text style={{ color: c.suave, fontSize: 14 }}>{perfil.email}</Text>}
        </View>
        {!editando && (
          <IconeRedondo nome="lapis" rotulo="Editar seus dados" fundo={c.painel}
                        onPress={() => { setRascunho(perfil); setMsg(''); setEditando(true); }} />
        )}
      </Linha>
      {editando && (
        <View style={{ gap: espaco.l }}>
          <Campo rotulo="Nome completo" value={rascunho.nome} autoCapitalize="words"
                 onChangeText={(v) => setRascunho({ ...rascunho, nome: v })} />
          <Campo rotulo="Matrícula" value={rascunho.matricula} keyboardType="number-pad"
                 onChangeText={(v) => setRascunho({ ...rascunho, matricula: v })} />
          <Campo rotulo="E-mail institucional (opcional)" value={rascunho.email} keyboardType="email-address"
                 autoCapitalize="none" onChangeText={(v) => setRascunho({ ...rascunho, email: v })} />
          <View style={{ gap: espaco.s }}>
            <Text style={{ color: c.suave, fontSize: 13, fontWeight: '500' }}>Você é</Text>
            <Linha gap={espaco.s}>
              {PAPEIS.map((x) => (
                <Chip key={x.valor} texto={x.titulo} ativo={rascunho.papel === x.valor}
                      onPress={() => setRascunho({ ...rascunho, papel: x.valor })} />
              ))}
            </Linha>
          </View>
          <Linha>
            <View style={{ flex: 1 }}><Botao titulo="Cancelar" tipo="secundario" onPress={() => setEditando(false)} /></View>
            <View style={{ flex: 1 }}><Botao titulo="Salvar" onPress={salvar} /></View>
          </Linha>
        </View>
      )}
      {msg !== '' && <Text style={{ color: editando ? c.fora : c.suave }}>{msg}</Text>}
    </Cartao>
  );
}

// ---------------------------------------------------------------- métricas
function Metricas({ aulas, turmas }: { aulas: AulaRegistrada[]; turmas: TurmaLocal[] }) {
  const c = useCores();
  const m = metricas(aulas);
  const nomeDa = (codigo: string) => turmas.find((t) => t.codigo === codigo)?.nome ?? codigo;
  const ultimas = aulas.slice(0, ULTIMAS_NO_GRAFICO).reverse();

  if (m.aulas === 0) {
    return (
      <Cartao>
        <Linha gap={espaco.m}><IconeRedondo nome="grafico" fundo={c.painel} /><Titulo>Suas métricas</Titulo></Linha>
        <Texto suave>Depois da primeira aula, aparecem aqui a sua média, as faltas e a frequência de cada turma.</Texto>
      </Cartao>
    );
  }

  return (
    <Cartao estilo={{ gap: espaco.l }}>
      <Linha gap={espaco.m}><IconeRedondo nome="grafico" fundo={c.painel} /><Titulo>Suas métricas</Titulo></Linha>
      <Painel estilo={{ gap: espaco.m }}>
        <Text style={{ color: c.suave, fontSize: 13, fontWeight: '500' }}>Média de permanência</Text>
        <Text style={{ color: c.texto, fontSize: 56, lineHeight: 60, fontWeight: '500', letterSpacing: -2 }}>
          {Math.round(m.media)}<Text style={{ fontSize: 28, fontWeight: '400' }}>%</Text>
        </Text>
        <Grafico ultimas={ultimas} />
      </Painel>
      <Linha gap={espaco.s}>
        <Numero valor={m.aulas} rotulo="aulas" />
        <Numero valor={m.presencas} rotulo="presenças" cor={c.presente} />
        <Numero valor={m.faltas} rotulo="faltas" cor={m.faltas ? c.fora : undefined} />
      </Linha>
      <Linha gap={6}>
        <Etiqueta texto={`${Math.floor(m.minutos / 60)} h ${m.minutos % 60} min na sala`} />
        <Etiqueta texto={m.sequencia ? plural(m.sequencia, 'presença seguida', 'presenças seguidas') : 'Sequência zerada'}
                  ponto={m.sequencia ? c.pontoPresente : c.pontoTolerancia} />
      </Linha>
      {[...m.porTurma].map(([codigo, t]) => (
        <View key={codigo} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: c.texto, fontSize: 15, fontWeight: '500', flex: 1 }} numberOfLines={1}>{nomeDa(codigo)}</Text>
            <Text style={{ color: c.suave, fontSize: 14 }}>{t.presencas}/{t.aulas} · {Math.round(t.media)}%</Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: c.painel, overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(100, t.media)}%`, height: 8, borderRadius: 4,
                           backgroundColor: t.media >= PRESENCA_MINIMA ? c.tinta : c.pontoFora }} />
          </View>
        </View>
      ))}
    </Cartao>
  );
}

function Grafico({ ultimas }: { ultimas: AulaRegistrada[] }) {
  const c = useCores();
  const linha = ALTURA_GRAFICO * (1 - PRESENCA_MINIMA / 100);
  return (
    <View accessibilityLabel={`Últimas ${ultimas.length} aulas: ${ultimas.map((a) => `${Math.round(a.percentual)}%`).join(', ')}`}>
      <View style={{ height: ALTURA_GRAFICO, flexDirection: 'row', alignItems: 'flex-end', gap: espaco.s }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: linha, borderTopWidth: 1,
                                            borderStyle: 'dashed', borderColor: c.neutro }} />
        {ultimas.map((a, i) => (
          <View key={i} style={{ flex: 1, height: Math.max(6, (ALTURA_GRAFICO * a.percentual) / 100), borderRadius: 8,
                                 backgroundColor: a.percentual >= PRESENCA_MINIMA ? c.tinta : c.pontoFora }} />
        ))}
      </View>
      <Text style={{ color: c.suave, fontSize: 12, marginTop: 6 }}>
        Últimas {ultimas.length} aulas · tracejado = mínimo de {PRESENCA_MINIMA}%
      </Text>
    </View>
  );
}

function Numero({ valor, rotulo, cor }: { valor: number; rotulo: string; cor?: string }) {
  const c = useCores();
  return (
    <View style={{ flex: 1, minWidth: 90, backgroundColor: c.painel, borderRadius: 18, padding: espaco.m }}>
      <Text style={{ color: cor ?? c.texto, fontSize: 26, fontWeight: '500', letterSpacing: -0.6 }}>{valor}</Text>
      <Text style={{ color: c.suave, fontSize: 13 }}>{rotulo}</Text>
    </View>
  );
}

// ---------------------------------------------------------------- configurações
const TEMAS: { valor: PreferenciaTema; titulo: string; icone: NomeIcone }[] = [
  { valor: 'claro', titulo: 'Claro', icone: 'sol' },
  { valor: 'escuro', titulo: 'Escuro', icone: 'lua' },
  { valor: 'sistema', titulo: 'Sistema', icone: 'engrenagem' },
];

function Configuracoes() {
  const db = useSQLiteContext();
  const c = useCores();
  const tema = usePreferenciaTema();

  async function escolher(t: PreferenciaTema) {
    definirPreferenciaTema(t);
    await gravarAjuste(db, CHAVE_TEMA, t);
  }

  return (
    <Cartao estilo={{ gap: espaco.l }}>
      <Linha gap={espaco.m}><IconeRedondo nome="engrenagem" fundo={c.painel} /><Titulo>Configurações</Titulo></Linha>
      <View style={{ gap: espaco.s }}>
        <Text style={{ color: c.suave, fontSize: 13, fontWeight: '500' }}>Aparência</Text>
        <Linha gap={espaco.s}>
          {TEMAS.map((t) => (
            <Chip key={t.valor} texto={t.titulo} icone={t.icone} ativo={tema === t.valor} onPress={() => escolher(t.valor)} />
          ))}
        </Linha>
      </View>
      <ItemConfig icone="sino" titulo="Avisos e notificações"
                  apoio="Os avisos de 10 e 13 min fora da sala. Ligue no sistema para não perder."
                  onPress={() => Linking.openSettings()} />
      <ItemConfig icone="sinal" titulo="Bluetooth e permissões"
                  apoio="O app precisa do Bluetooth para ouvir as âncoras da sala."
                  onPress={() => Linking.openSettings()} />
    </Cartao>
  );
}

function ItemConfig({ icone, titulo, apoio, onPress }: { icone: NomeIcone; titulo: string; apoio: string; onPress: () => void }) {
  const c = useCores();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={Platform.OS === 'web'}
               style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: espaco.m, opacity: pressed ? 0.7 : 1 })}>
      <Icone nome={icone} cor={c.texto} tamanho={20} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.texto, fontSize: 15, fontWeight: '500' }}>{titulo}</Text>
        <Text style={{ color: c.suave, fontSize: 13 }}>{apoio}</Text>
      </View>
      <Icone nome="seta" cor={c.suave} tamanho={18} />
    </Pressable>
  );
}

// ---------------------------------------------------------------- sair
/**
 * Sai deste perfil NO CELULAR e volta ao cadastro do começo (discente, docente
 * ou os dois). Não apaga nada no servidor nem as turmas: a chave do aparelho
 * continua a mesma. Para apagar tudo, é o "Apagar meus dados" logo abaixo.
 */
function Sair() {
  const db = useSQLiteContext();
  const c = useCores();
  async function sair() {
    sairDaConta();                       // a conta de professor, se tinha entrado
    await gravarAjuste(db, CHAVE_PERFIL, '');
    definirPapel('discente');
    router.replace('/boas-vindas');
  }
  return (
    <Cartao estilo={{ gap: espaco.l }}>
      <Linha gap={espaco.m}><IconeRedondo nome="sair" fundo={c.painel} /><Titulo>Sair</Titulo></Linha>
      <Texto suave>
        Volta para o cadastro do começo, onde você diz se é discente, docente ou os dois. Suas turmas e a sua
        presença continuam guardadas.
      </Texto>
      <Botao titulo="Sair e refazer o cadastro" tipo="secundario" icone="sair" onPress={sair} />
    </Cartao>
  );
}

// ---------------------------------------------------------------- privacidade
function Privacidade({ aoApagar }: { aoApagar: () => void }) {
  const db = useSQLiteContext();
  const c = useCores();
  const [confirmar, setConfirmar] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState('');

  async function apagar() {
    setApagando(true);
    setErro('');
    const motivo = await pedirApagamento();
    setApagando(false);
    if (motivo) return setErro(motivo);
    await apagarDadosDoEstudante(db);
    aoApagar();
  }

  return (
    <Cartao estilo={{ gap: espaco.l }}>
      <Linha gap={espaco.m}><IconeRedondo nome="escudo" fundo={c.painel} /><Titulo>Privacidade</Titulo></Linha>
      <Texto suave>
        Seu nome e sua matrícula saem do celular cifrados para o servidor, que os guarda numa tabela separada
        das medições (essas só usam o pseudônimo). Só o professor da turma vê o nome. Nada de localização:
        só a força do sinal das âncoras da sala.
      </Texto>
      {!confirmar ? (
        <Botao titulo="Apagar meus dados" tipo="perigo" icone="lixeira" onPress={() => setConfirmar(true)} />
      ) : (
        <Painel estilo={{ gap: espaco.m }}>
          <Text style={{ color: c.texto, fontSize: 16, fontWeight: '500' }}>Apagar tudo, de verdade?</Text>
          <Texto suave>
            O servidor apaga o seu nome, as presenças e as medições de todas as turmas, e este celular esquece o
            perfil e as turmas. Não dá para desfazer; o professor deixa de ver o seu histórico.
          </Texto>
          <Linha>
            <View style={{ flex: 1 }}><Botao titulo="Cancelar" tipo="secundario" onPress={() => setConfirmar(false)} /></View>
            <View style={{ flex: 1 }}><Botao titulo="Apagar" tipo="perigo" carregando={apagando} onPress={apagar} /></View>
          </Linha>
          {erro !== '' && <Text style={{ color: c.fora }}>{erro}</Text>}
        </Painel>
      )}
    </Cartao>
  );
}

// ---------------------------------------------------------------- sobre
function Sobre({ eu }: { eu: Eu | null }) {
  const c = useCores();
  const versao = Constants.expoConfig?.version ?? '—';
  const linhas: [string, string][] = [
    ['Versão', versao],
    ['Pseudônimo', eu?.aluno ?? '…'],
    ['Aparelho', eu?.deviceId ?? '…'],
  ];
  return (
    <Cartao estilo={{ gap: espaco.m }}>
      <Linha gap={espaco.m}><IconeRedondo nome="info" fundo={c.painel} /><Titulo>Sobre</Titulo></Linha>
      {linhas.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: c.suave, fontSize: 14 }}>{k}</Text>
          <Text style={{ color: c.texto, fontSize: 14, fontWeight: '500' }}>{v}</Text>
        </View>
      ))}
      <Texto suave tamanho={13}>
        Presença · Software para Sistemas Ubíquos, UFG. Trocou de celular? O professor libera o aparelho novo.
      </Texto>
    </Cartao>
  );
}
