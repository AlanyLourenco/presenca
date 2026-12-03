import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { CALIBRACAO_MS, DISTANCIA_LIMITE_M, DURACAO_AULA_DEMO_S, INTERVALO_DEMO_S, SALAS, topicos } from '@/lib/config';
import { pedirPausa, useSituacaoPausa } from '@/lib/pausa';
import { apagarTurma, obterTurma, salvarTurma, type TurmaLocal } from '@/lib/db';
import { mqtt } from '@/lib/mqtt';
import { publicarTurma } from '@/lib/rede-turma';
import { adminLiberado } from '@/lib/sessao-admin';
import { useAncora } from '@/lib/usar-ancora';
import {
  aulaEmAndamento, conteudoQr, DIAS, horaValida, limiaresDa, novaAulaAgora, periodoValido, type Periodo,
} from '@/lib/turma';
import { Botao, Campo, Cartao, Chip, estilos, Hero, IndicadorConexao, Linha, Tela, Texto, Titulo } from '@/ui/componentes';
import { espaco, useCores } from '@/ui/tema';

/** "1930" → "19:30" enquanto digita. */
function mascaraHora(t: string) {
  const d = t.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

const ordenar = (ps: Periodo[]) =>
  [...ps].sort((a, b) => a.dia - b.dia || a.inicio.localeCompare(b.inicio));

export default function EditarTurma() {
  const { codigo } = useLocalSearchParams<{ codigo: string }>();
  const db = useSQLiteContext();
  const c = useCores();
  const [t, setT] = useState<TurmaLocal | null>(null);
  const [dia, setDia] = useState(new Date().getDay());
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [agora, setAgora] = useState(Date.now());
  const [msgCalibracao, setMsgCalibracao] = useState('');
  // Marco 4: duas âncoras; o admin escolhe qual calibrar.
  const ancorasDaSala = SALAS[t?.sala ?? 'sala-pc']?.ancoras ?? ['anc-pc-1'];
  const [qual, setQual] = useState('anc-pc-1');
  // O admin também escuta as âncoras: é ele quem define o que é 1 m de cada uma.
  const ancora = useAncora(t ? limiaresDa(t) : {}, ancorasDaSala);
  const pausa = useSituacaoPausa(codigo ?? null);
  const [msgPausa, setMsgPausa] = useState('');
  const [acaoPausa, setAcaoPausa] = useState<{ acao: 'iniciar' | 'retomar'; em: number } | null>(null);

  useEffect(() => {
    obterTurma(db, codigo, 'admin').then(setT);
    const r = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(r);
  }, [db, codigo]);

  if (!adminLiberado()) return <Redirect href="/admin" />;
  if (!t) return null;

  /** Toda alteração fica salva no celular e marcada como não publicada. */
  async function alterar(mudanca: Partial<TurmaLocal>) {
    const nova = { ...t!, ...mudanca, publicada: false };
    setT(nova);
    setMensagem('');
    await salvarTurma(db, nova, 'admin', null);
  }

  async function publicar(turma = t!) {
    const quando = await publicarTurma(turma);
    if (quando === null) {
      setMensagem('Sem conexão com o servidor. A turma ficou salva neste celular; publique quando a internet voltar.');
      return false;
    }
    await salvarTurma(db, turma, 'admin', quando);
    setT({ ...turma, publicada: true, publicadoEmMs: quando });
    setMensagem('Publicada. Os estudantes já recebem esta versão.');
    return true;
  }

  function adicionarPeriodo() {
    const p = { dia, inicio, fim };
    if (!horaValida(inicio) || !horaValida(fim)) return setErro('Use horas no formato 19:00.');
    if (!periodoValido(p)) return setErro('O fim tem de ser depois do início.');
    setErro('');
    setInicio('');
    setFim('');
    alterar({ periodos: ordenar([...t!.periodos, p]) });
  }

  const demo = t.aulaAgora && aulaEmAndamento({ periodos: [], aulaAgora: t.aulaAgora }, new Date(agora));
  const restante = demo ? Math.ceil((demo.fimMs - agora) / 1000) : 0;
  // Intervalo: vale a agenda até o professor apertar o botão nesta aula; depois, o botão
  // manda (como no servidor). A situação retida do servidor confirma.
  const decorrido = demo && t.aulaAgora ? (agora - t.aulaAgora.inicioMs) / 1000 : 0;
  const naAgenda = decorrido >= INTERVALO_DEMO_S[0] && decorrido < INTERVALO_DEMO_S[1];
  const botaoNestaAula = acaoPausa && t.aulaAgora && acaoPausa.em >= t.aulaAgora.inicioMs;
  const emPausa = botaoNestaAula ? acaoPausa!.acao === 'iniciar' : naAgenda;
  const confirmado = !!botaoNestaAula && !!pausa && pausa.emPausa === emPausa;

  async function intervalo(acao: 'iniciar' | 'retomar') {
    if (await pedirPausa(codigo, acao)) {
      setAcaoPausa({ acao, em: Date.now() });
      setMsgPausa('');
    } else {
      setMsgPausa('Sem conexão com o servidor: o pedido não saiu.');
    }
  }

  async function iniciarDemo() {
    const nova = { ...t!, aulaAgora: novaAulaAgora(Date.now()) };
    await salvarTurma(db, nova, 'admin', null);
    await publicar(nova);
  }

  async function encerrarDemo() {
    const nova = { ...t!, aulaAgora: null };
    await salvarTurma(db, nova, 'admin', null);
    await publicar(nova);
  }

  async function calibrar() {
    setMsgCalibracao('');
    const novo = await ancora.calibrar(qual);
    if (novo === null) {
      setMsgCalibracao(qual === 'anc-pc-1'
        ? 'Quase nenhum sinal do notebook chegou. Confira se o ancora.py mostra TRANSMITINDO.'
        : 'Quase nenhum sinal do ESP32 chegou. Confira se ele está ligado e se o Serial mostra os tokens.');
      return;
    }
    // A anc-pc-1 também fica em limiar1mDbm: celulares com o app do Marco 3 continuam entendendo.
    const nova = { ...t!, limiares: { ...(t!.limiares ?? {}), [qual]: novo },
                   ...(qual === 'anc-pc-1' ? { limiar1mDbm: novo } : {}) };
    await salvarTurma(db, nova, 'admin', null);
    const ok = await publicar(nova);
    setMsgCalibracao(`${qual}: a ${DISTANCIA_LIMITE_M} m o sinal é ${novo} dBm. `
      + (ok ? 'Publicado: os estudantes já usam este valor.' : 'Salvo; publique quando a internet voltar.'));
  }

  function apagar() {
    Alert.alert('Apagar a turma?', 'Os estudantes deixam de receber a grade. O código não poderá ser usado de novo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: async () => {
        // Mensagem retida vazia apaga a turma do broker.
        mqtt.publicar(topicos.turma(codigo), '', { retido: true, qos: 1 });
        await apagarTurma(db, codigo, 'admin');
        router.back();
      } },
    ]);
  }

  // Sem cabeçalho: a seta fica ao lado do título (Hero).
  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/admin'));

  return (
    <Tela topo>
      <Stack.Screen options={{ title: 'Turma', headerShown: false }} />
      <Hero antes={t.nome} aoVoltar={voltar} apoio={<Linha><IndicadorConexao /></Linha>} />

      {/* ---------------- código e QR ---------------- */}
      <Cartao estilo={{ alignItems: 'center' }}>
        <Texto suave>Código da turma</Texto>
        <Text selectable style={{ color: c.texto, fontSize: 40, fontWeight: '500', letterSpacing: 10 }}>{t.codigo}</Text>
        <View style={{ padding: espaco.l, backgroundColor: c.painel, borderRadius: 22 }}>
          <QRCode value={conteudoQr(t.codigo)} size={200} />
        </View>
        <Texto suave tamanho={13}>Mostre este QR na primeira aula. O estudante lê uma vez só.</Texto>
      </Cartao>

      {/* ---------------- dados ---------------- */}
      <Cartao>
        <Campo rotulo="Nome da turma" value={t.nome} onChangeText={(nome) => alterar({ nome })} />
        <Texto suave tamanho={13}>Sala (o servidor conhece a planta e as âncoras destas salas)</Texto>
        <Linha>
          {Object.keys(SALAS).map((s) => (
            <Chip key={s} texto={s} ativo={t.sala === s} onPress={() => alterar({ sala: s })} />
          ))}
        </Linha>
      </Cartao>

      {/* ---------------- grade ---------------- */}
      <Cartao>
        <Titulo>Horários das aulas</Titulo>
        {t.periodos.length === 0 && <Texto suave>Nenhum horário ainda.</Texto>}
        {t.periodos.map((p, i) => (
          <View key={`${p.dia}-${p.inicio}-${i}`}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                         borderBottomWidth: 1, borderBottomColor: c.borda }}>
            <Text style={{ color: c.texto, fontSize: 16 }}>
              <Text style={{ fontWeight: '700' }}>{DIAS[p.dia]}</Text>  {p.inicio} – {p.fim}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remover o horário de ${DIAS[p.dia]}, ${p.inicio}`}
                       style={{ minHeight: 44, justifyContent: 'center', paddingLeft: espaco.l }}
                       onPress={() => alterar({ periodos: t.periodos.filter((_, j) => j !== i) })}>
              <Text style={{ color: c.fora, fontWeight: '600' }}>Remover</Text>
            </Pressable>
          </View>
        ))}

        <Texto suave tamanho={13}>Novo horário</Texto>
        <Linha gap={6}>
          {DIAS.map((d, i) => <Chip key={d} texto={d} ativo={dia === i} onPress={() => setDia(i)} />)}
        </Linha>
        <View style={{ flexDirection: 'row', gap: espaco.m }}>
          <View style={{ flex: 1 }}>
            <Campo rotulo="Início" value={inicio} placeholder="19:00" keyboardType="number-pad"
                   onChangeText={(v) => { setInicio(mascaraHora(v)); setErro(''); }} maxLength={5} />
          </View>
          <View style={{ flex: 1 }}>
            <Campo rotulo="Fim" value={fim} placeholder="20:40" keyboardType="number-pad"
                   onChangeText={(v) => { setFim(mascaraHora(v)); setErro(''); }} maxLength={5} />
          </View>
        </View>
        {erro !== '' && <Text style={{ color: c.fora }}>{erro}</Text>}
        <Botao titulo="Adicionar horário" tipo="secundario" onPress={adicionarPeriodo} />
      </Cartao>

      <Botao titulo={t.publicada ? 'Publicada ✓' : 'Publicar para os estudantes'} onPress={() => publicar()}
             desativado={t.publicada} />
      {mensagem !== '' && <Texto suave>{mensagem}</Texto>}

      {/* ---------------- relatório e atuador (Marco 4) ---------------- */}
      <Botao titulo="Relatório de presença e chamada" tipo="destaque"
             onPress={() => router.push({ pathname: '/admin/relatorio/[codigo]', params: { codigo: t.codigo } })} />

      {/* ---------------- calibração da âncora ---------------- */}
      <Cartao>
        <Titulo>Âncoras: calibrar a {DISTANCIA_LIMITE_M} m</Titulo>
        <Texto suave tamanho={13}>
          Só o administrador calibra, uma âncora por vez. Fique a {DISTANCIA_LIMITE_M} m da âncora escolhida, parado,
          segurando o celular como o estudante segura, e toque em calibrar ({CALIBRACAO_MS / 1000} s). O valor vai
          junto com a turma; o celular do estudante não tem como mudar.
        </Texto>
        <Linha>
          {ancorasDaSala.map((a) => (
            <Chip key={a} texto={a === 'anc-pc-1' ? 'notebook (anc-pc-1)' : a === 'anc-pc-2' ? 'ESP32 (anc-pc-2)' : a}
                  ativo={qual === a} onPress={() => setQual(a)} />
          ))}
        </Linha>
        {(() => {
          const l = ancora.leitura.ancoras.find((x) => x.id === qual);
          const atual = limiaresDa(t)[qual];
          return (
            <>
              <Text style={[estilos.numeroGrande, { color: c.texto, fontSize: 32 }]}>
                {!l || l.rssi === null ? 'âncora não ouvida' : `${Math.round(l.rssi)} dBm`}
              </Text>
              <Texto suave tamanho={13}>
                {atual == null ? 'Ainda não calibrada: perto desta âncora ninguém é contado.'
                  : `Calibrada: ${atual} dBm a ${DISTANCIA_LIMITE_M} m.`}
              </Texto>
              <Botao titulo={ancora.calibrando ? 'Medindo…' : atual == null ? 'Calibrar' : 'Calibrar de novo'}
                     onPress={calibrar} carregando={ancora.calibrando !== null}
                     desativado={ancora.estadoBle !== 'escutando'} />
            </>
          );
        })()}
        {msgCalibracao !== '' && <Texto tamanho={14}>{msgCalibracao}</Texto>}
      </Cartao>

      {/* ---------------- demonstração ---------------- */}
      <Cartao>
        <Titulo>Aula de demonstração</Titulo>
        <Texto suave tamanho={13}>
          Começa uma aula agora, fora da grade, com {DURACAO_AULA_DEMO_S} s: a noite de 18:50 às 22:00 no tempo
          comprimido do servidor (1 s = 50 s), com o intervalo das 20:20 entre {INTERVALO_DEMO_S[0]} s e {INTERVALO_DEMO_S[1]} s.
        </Texto>
        {demo ? (
          <>
            <Text style={{ color: emPausa ? c.tolerancia : c.presente, fontWeight: '700', fontSize: 16 }}>
              {emPausa ? 'Intervalo' : 'Em andamento'} · {Math.floor(decorrido)} s · termina em {restante} s
            </Text>
            <Texto suave tamanho={13}>
              No intervalo ninguém soma presença nem gasta tolerância. Depois dele, quem está fora tem uma margem
              para voltar. O botão adianta, estende ou dá uma pausa fora da agenda.
            </Texto>
            <Botao titulo={emPausa ? 'Retomar aula' : 'Iniciar intervalo'} tipo={emPausa ? undefined : 'secundario'}
                   onPress={() => intervalo(emPausa ? 'retomar' : 'iniciar')} />
            {msgPausa !== '' && <Texto tamanho={14}>{msgPausa}</Texto>}
            {botaoNestaAula && (
              <Texto suave tamanho={13}>
                {confirmado ? 'O servidor confirmou.' : 'Esperando o servidor confirmar…'}
              </Texto>
            )}
            <Botao titulo="Encerrar agora" tipo="perigo" onPress={encerrarDemo} />
          </>
        ) : (
          <Botao titulo="Iniciar aula agora" onPress={iniciarDemo} />
        )}
      </Cartao>

      <Botao titulo="Apagar turma" tipo="perigo" onPress={apagar} />
    </Tela>
  );
}
