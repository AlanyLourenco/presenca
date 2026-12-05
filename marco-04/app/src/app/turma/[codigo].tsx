import { CameraView } from 'expo-camera';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Switch, Text, Vibration, View } from 'react-native';
import { envelopar } from '@/lib/assinatura';
import { DISTANCIA_LIMITE_M, HISTERESE_DB, MQTT_USUARIO, SALA_PADRAO, topicos } from '@/lib/config';
import {
  apagarTurma, gravarAjuste, historico, lerAjuste, obterTurma, registrarAula, registrarAviso, salvarTurma,
  ultimosAvisos,
  type TurmaLocal,
} from '@/lib/db';
import { publicarCadastro } from '@/lib/conta';
import { minhaIdentidade, type Eu } from '@/lib/identidade';
import { CHAVE_PERFIL, lerPerfil } from '@/lib/perfil';
import { mqtt } from '@/lib/mqtt';
import { notificar, prepararNotificacoes } from '@/lib/notificacoes';
import { desligarSegundoPlano, ligarSegundoPlano, segundoPlanoPermitido, type EstadoSegundoPlano } from '@/lib/segundo-plano';
import { acompanharTurma } from '@/lib/rede-turma';
import { aulaEmAndamento, DIAS, idDaAula, limiaresDa, proximaAula } from '@/lib/turma';
import { useComandos } from '@/lib/usar-comandos';
import { useAparelho, type AvisoServidor, type EstadoServidor } from '@/lib/usar-aparelho';
import {
  Botao, Campo, Cartao, Etiqueta, Hero, IconeRedondo, IndicadorConexao, Linha, Painel, Secao, Tela, Texto, Titulo,
  estilos,
} from '@/ui/componentes';
import { espaco, useCores, type Cores } from '@/ui/tema';
import { plural } from '@/lib/plural';

const PRESENCA_MINIMA = 75;   // % — o mesmo do servidor
const NOME_REGIAO = {
  DENTRO_ALCANCE: `perto (até ${DISTANCIA_LIMITE_M} m) — na sala`,
  FORA_ALCANCE: `longe (mais de ${DISTANCIA_LIMITE_M} m) — fora da sala`,
  INDETERMINADA: 'medindo…',
};
const SEM_CALIBRAR = 'o administrador ainda não calibrou a âncora — sem isso o app não sabe o que é perto';
const NOME_BLE = {
  'iniciando': 'ligando o Bluetooth…',
  'sem-permissao': 'sem permissão para usar o Bluetooth — libere em Configurações > Apps > Presença M4',
  'desligado': 'o Bluetooth do celular está desligado',
  'escutando': 'escutando a âncora',
  'erro': 'não foi possível iniciar a varredura Bluetooth',
};
const NOME_ANOMALIA = { 'duplicata': 'repetida', 'fora-de-ordem': 'fora de ordem', 'salto': 'salto', 'nenhuma': '' };

const num = (x: number, casas = 0) => x.toFixed(casas).replace('.', ',');

export default function AulaDoEstudante() {
  const { codigo } = useLocalSearchParams<{ codigo: string }>();
  const db = useSQLiteContext();
  const c = useCores();
  const [turma, setTurma] = useState<TurmaLocal | null>(null);
  const [eu, setEu] = useState<Eu | null>(null);
  const [relogio, setRelogio] = useState(new Date());
  const [avisos, setAvisos] = useState<{ aviso_id: string; texto: string; recebido_em: number }[]>([]);
  const [aulas, setAulas] = useState<{ id: number; encerrada_em: number; percentual: number }[]>([]);
  const [avisoNaTela, setAvisoNaTela] = useState<string | null>(null);
  const [turmaRecusada, setTurmaRecusada] = useState('');
  // Marco 4
  const [segundoPlano, setSegundoPlano] = useState<EstadoSegundoPlano>('desligado');

  const recarregar = useCallback(async () => {
    setTurma(await obterTurma(db, codigo, 'aluno'));
    setAvisos(await ultimosAvisos(db, codigo));
    setAulas(await historico(db, codigo));
    // Entrega final: o cadastro (nome, matrícula, e-mail) sai sozinho do perfil,
    // uma vez por turma; sem conexão, tenta de novo na próxima vez que abrir.
    const perfil = lerPerfil(await lerAjuste(db, CHAVE_PERFIL));
    if (perfil && !(await lerAjuste(db, `cadastro.${codigo}`)) && await publicarCadastro(perfil, codigo)) {
      await gravarAjuste(db, `cadastro.${codigo}`, perfil.nome);
    }
  }, [db, codigo]);

  useEffect(() => {
    recarregar();
    minhaIdentidade().then(setEu);
    prepararNotificacoes();
    const t = setInterval(() => setRelogio(new Date()), 1000);
    // O admin pode mudar a grade ou iniciar uma aula agora: grava e mostra.
    const parar = acompanharTurma(codigo, async (nova) => {
      await salvarTurma(db, nova, 'aluno', nova.publicadoEmMs);
      setTurma(await obterTurma(db, codigo, 'aluno'));
    }, setTurmaRecusada);
    return () => { clearInterval(t); parar(); };
  }, [codigo, db, recarregar]);

  const aula = turma ? aulaEmAndamento(turma, relogio) : null;
  const ativo = !!aula;
  const aulaId = aula ? idDaAula(aula, relogio) : null;

  // Segundo plano: o serviço só fica ligado durante a aula, e LIGA SOZINHO quando ela
  // começa se as permissões já foram dadas (o aluno não precisa lembrar do interruptor
  // nem deixar a tela acesa). Se ele desligar nesta aula, fica desligado.
  const desligadoPeloAluno = useRef(false);
  useEffect(() => {
    if (!ativo) {
      desligadoPeloAluno.current = false;
      if (segundoPlano === 'ligado') { desligarSegundoPlano(); setSegundoPlano('desligado'); }
      return;
    }
    if (segundoPlano !== 'desligado' || desligadoPeloAluno.current) return;
    let vivo = true;
    segundoPlanoPermitido().then(async (ok) => {
      if (ok && vivo) setSegundoPlano(await ligarSegundoPlano());
    });
    return () => { vivo = false; };
  }, [ativo, segundoPlano]);

  // Sem o serviço, a tela fica acesa durante a aula (em segundo plano o JavaScript pausa).
  // Com ele ligado, o aluno pode bloquear o celular.
  useEffect(() => {
    if (!ativo || segundoPlano === 'ligado') return;
    activateKeepAwakeAsync('aula');
    return () => { deactivateKeepAwake('aula'); };
  }, [ativo, segundoPlano]);

  const aoAviso = useCallback(async (a: AvisoServidor) => {
    if (!(await registrarAviso(db, codigo, a))) return;      // já mostrado: não toca de novo
    setAvisoNaTela(a.texto);
    Vibration.vibrate([0, 400, 200, 400]);
    notificar(a.tipo === 'FIM_DA_AULA' ? 'Fim da aula' : 'Presença', a.texto);
    setAvisos(await ultimosAvisos(db, codigo));
  }, [db, codigo]);

  const aoEncerrar = useCallback(async (e: EstadoServidor) => {
    await registrarAula(db, codigo, e);
    setAulas(await historico(db, codigo));
  }, [db, codigo]);

  // O limiar de 1 m vem da turma, calibrado pelo administrador. O estudante
  // não calibra: se pudesse, bastaria calibrar de longe para ficar "perto".
  const limiares = turma ? limiaresDa(turma) : {};
  const calibrada = Object.values(limiares).some((v) => v !== null);
  const sala = turma?.sala ?? SALA_PADRAO;
  const ap = useAparelho({ eu, sala, turma: codigo, aulaId, ativo, limiares, aoAviso, aoEncerrar });
  const cmd = useComandos({ eu, sala, turma: codigo });

  if (!turma) return null;

  const prox = proximaAula(turma.periodos, relogio);

  async function alternarSegundoPlano(v: boolean) {
    if (!v) { desligadoPeloAluno.current = true; await desligarSegundoPlano(); return setSegundoPlano('desligado'); }
    desligadoPeloAluno.current = false;
    setSegundoPlano(await ligarSegundoPlano());
  }

  function sair() {
    Alert.alert('Sair da turma?', 'Para voltar, será preciso o código ou o QR de novo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => {
        await apagarTurma(db, codigo, 'aluno');
        router.back();
      } },
    ]);
  }

  const palavras = turma.nome.trim().split(/\s+/);
  const ultima = palavras.length > 1 ? palavras.pop()! : '';
  const nomeAncora = (id: string) => (id === 'anc-pc-1' ? 'notebook' : id === 'anc-pc-2' ? 'ESP32' : id);
  const resumoAncoras = ap.leitura.ancoras.length
    ? ap.leitura.ancoras.map((a) => `${nomeAncora(a.id)} ${a.rssi === null ? 'não ouvida' : `${num(a.rssi)} dBm`}`).join(' · ')
    : NOME_BLE[ap.estadoBle];

  // Sem cabeçalho: a seta fica ao lado do título (Hero).
  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Tela topo>
      <Stack.Screen options={{ title: 'Aula', headerShown: false }} />
      <Hero antes={palavras.join(' ') + (ultima ? ' ' : '')} destaque={ultima || undefined} aoVoltar={voltar}
            apoio={(
              <Linha gap={6}>
                <Etiqueta texto={turma.sala} />
                <Etiqueta texto={`código ${turma.codigo}`} />
                <IndicadorConexao />
              </Linha>
            )} />

      {/* ---------------- situação ---------------- */}
      <Situacao c={c} ativo={ativo} ap={ap} aula={aula} prox={prox} />

      {avisoNaTela && (
        <Cartao estilo={{ backgroundColor: c.aviso }}>
          <Linha gap={espaco.m}><IconeRedondo nome="sino" fundo={c.vidro} /><Titulo>Aviso</Titulo></Linha>
          <Texto>{avisoNaTela}</Texto>
          <Botao titulo="Entendi" onPress={() => setAvisoNaTela(null)} />
        </Cartao>
      )}

      {/* ---------------- atuador: comando do professor (Marco 4) ---------------- */}
      {cmd.naTela && (
        <Cartao estilo={{ backgroundColor: c.aviso }}>
          <Linha gap={espaco.m}>
            <IconeRedondo nome="pessoa" fundo={c.vidro} />
            <Titulo>{cmd.naTela.de === 'professor' ? 'O professor chamou' : 'Comando do servidor'}</Titulo>
          </Linha>
          <Texto>{cmd.naTela.comando.texto}</Texto>
          {cmd.lanternaAtiva && <Texto suave>A lanterna está piscando…</Texto>}
          {cmd.naTela.comando.tipo === 'chamar' && !cmd.naTela.respondido && (
            <Botao titulo="Estou aqui" onPress={cmd.responder} />
          )}
          {cmd.naTela.respondido && <Text style={{ color: c.presente, fontWeight: '600' }}>Resposta enviada ao professor ✓</Text>}
          <Botao titulo="Fechar" tipo="secundario" onPress={cmd.fechar} />
        </Cartao>
      )}
      {/* A lanterna é o flash da câmera: precisa de uma câmera montada (1 px). */}
      {cmd.lanternaAtiva && (
        <CameraView style={{ width: 1, height: 1, opacity: 0 }} enableTorch={cmd.lanterna} facing="back"
          onCameraReady={cmd.cameraPronta} onMountError={(e) => cmd.cameraErro(e.message)} />
      )}

      {/* ---------------- segundo plano (Marco 4) ---------------- */}
      {ativo && (
        <Cartao>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m }}>
            <IconeRedondo nome="lua" />
            <View style={{ flex: 1 }}>
              <Titulo>Tela apagada</Titulo>
              <Texto suave tamanho={13}>Continuar contando com a tela apagada</Texto>
            </View>
            <Switch value={segundoPlano === 'ligado'} onValueChange={alternarSegundoPlano}
                    accessibilityLabel="Continuar contando com a tela apagada" hitSlop={12}
                    trackColor={{ true: c.tinta, false: c.painel }} thumbColor={c.cartao} />
          </View>
          <Texto suave tamanho={12}>
            {segundoPlano === 'sem-permissao'
              ? 'Sem permissão. Em Configurações > Apps > Presença M4 > Permissões > Local, escolha "Permitir o tempo todo". O Android exige isso para o app seguir com a tela apagada; a localização não é usada nem enviada.'
              : segundoPlano === 'erro' ? 'O sistema não deixou ligar o serviço em segundo plano.'
              : segundoPlano === 'ligado' ? 'Pode bloquear o celular: a notificação "Aula em andamento" mantém o app medindo pelo Bluetooth.'
              : 'Ligue para poder bloquear o celular. Liga uma notificação fixa "Aula em andamento"; com ela, o Android não pausa o app.'}
          </Texto>
        </Cartao>
      )}

      {/* ---------------- sinal ---------------- */}
      <Secao titulo={ap.leitura.ancoras.length > 1 ? 'Âncoras' : 'Âncora'} icone="ancora" resumo={resumoAncoras}>
        <Texto suave tamanho={13}>{NOME_BLE[ap.estadoBle]}</Texto>
        {ap.leitura.rssi === null ? (
          <>
            <Text style={{ color: c.fora, fontSize: 16, fontWeight: '600' }}>Âncora não ouvida</Text>
            {ap.estadoBle === 'escutando' && (
              <Texto tamanho={14}>
                {ap.leitura.qualquerPorSegundo > 0
                  ? `O Bluetooth do celular está funcionando (vê ${num(ap.leitura.qualquerPorSegundo)} anúncios/s de outros aparelhos), mas nenhum é a âncora. Confira se o ancora.py mostra TRANSMITINDO.`
                  : 'O celular não está vendo nenhum aparelho Bluetooth. Ligue a LOCALIZAÇÃO do celular e confira as permissões do app.'}
              </Texto>
            )}
          </>
        ) : (
          <Painel>
            <Text style={[estilos.numeroGrande, { color: c.texto, fontSize: 44, lineHeight: 48 }]}>{num(ap.leitura.rssi)} dBm</Text>
            {ap.leitura.distancia !== null && (
              <Texto>Distância estimada: <Text style={{ fontWeight: '600' }}>{num(ap.leitura.distancia, 1)} m</Text></Texto>
            )}
          </Painel>
        )}
        <Text style={{ color: ap.leitura.regiao === 'DENTRO_ALCANCE' ? c.presente : ap.leitura.regiao === 'FORA_ALCANCE' ? c.fora : c.tolerancia,
                       fontWeight: '600', fontSize: 15 }}>
          {!calibrada && ap.leitura.rssi !== null ? SEM_CALIBRAR : NOME_REGIAO[ap.leitura.regiao]}
        </Text>
        {ap.leitura.ancoras.map((a) => (
          <View key={a.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6,
                                    borderTopWidth: 1, borderTopColor: c.borda }}>
            <Texto tamanho={14}>{nomeAncora(a.id)} <Text style={{ color: c.suave }}>({a.id})</Text></Texto>
            <Texto tamanho={14}>
              <Text style={{ fontWeight: '600' }}>
                {a.rssi === null ? 'não ouvida' : `${num(a.rssi)} dBm`}
                {a.distancia !== null ? ` · ~${num(a.distancia, 1)} m` : ''}
              </Text>
              {a.rssi !== null && limiares[a.id] == null ? ' · sem calibração' : ''}
            </Texto>
          </View>
        ))}
        <Texto suave tamanho={12}>
          âncora: {num(ap.leitura.porSegundo)} anúncios/s · todos os aparelhos: {num(ap.leitura.qualquerPorSegundo)}/s
          {ap.leitura.token ? ` · token ${ap.leitura.token}` : ''}
          {!calibrada ? ' · sem calibração' : ` · limiar de cada âncora definido pelo admin; sai ${HISTERESE_DB} dB abaixo`}
        </Texto>
      </Secao>

      {/* ---------------- sensores do celular → broker (Marco 4) ---------------- */}
      {ativo && (
        <Secao titulo="Sensores do celular" icone="pulso"
               resumo={`${ap.envio.sensores} leituras enviadas ao broker`}>
          <Texto suave tamanho={13}>
            A cada 5 s, junto com um heartbeat, vai assinado para o broker: movimento (acelerômetro e giroscópio),
            passos, pressão do ar (mesmo andar da turma?), campo magnético (mesma sala?), luz ambiente e bateria.
          </Texto>
          {ap.sensores.disponivel === false && <Texto>Este celular não tem acelerômetro.</Texto>}
          <Linha gap={8}>
            {ap.sensores.enviado?.acelerometro && (
              <Medida rotulo="Movimento" valor={`${num(ap.sensores.enviado.acelerometro.movimento, 3)} g`}
                      nota={ap.sensores.enviado.acelerometro.parado ? 'parado' : 'em movimento'} />
            )}
            {ap.sensores.enviado?.bateria && (
              <Medida rotulo="Bateria" valor={`${Math.round(ap.sensores.enviado.bateria.nivel * 100)} %`}
                      nota={ap.sensores.enviado.bateria.carregando ? 'carregando' : undefined} />
            )}
            {ap.sensores.enviado?.giroscopio && (
              <Medida rotulo="Giroscópio" valor={`${num(ap.sensores.enviado.giroscopio.rotacao, 2)} rad/s`} />
            )}
            {ap.sensores.enviado?.barometro && (
              <Medida rotulo="Barômetro" valor={`${num(ap.sensores.enviado.barometro.hPa, 1)} hPa`} />
            )}
            {ap.sensores.enviado?.luz && (
              <Medida rotulo="Luz" valor={`${num(ap.sensores.enviado.luz.lux, 0)} lx`}
                      nota={ap.sensores.enviado.luz.lux < 5 ? 'no escuro' : undefined} />
            )}
            {ap.sensores.enviado?.passos && (
              <Medida rotulo="Passos" valor={`${ap.sensores.enviado.passos.passos}`}
                      nota={ap.sensores.enviado.passos.passos > 0 ? `${ap.sensores.enviado.passos.porMinuto}/min` : 'parado'} />
            )}
            {ap.sensores.enviado?.magnetometro && (
              <Medida rotulo="Campo magnético" valor={`${num(ap.sensores.enviado.magnetometro.uT, 1)} µT`} />
            )}
          </Linha>
          {ap.sensores.ultimo && (
            <Texto suave tamanho={12}>
              agora: x {num(ap.sensores.ultimo.x, 2)} · y {num(ap.sensores.ultimo.y, 2)} · z {num(ap.sensores.ultimo.z, 2)} g
            </Texto>
          )}
          <Texto suave tamanho={12}>
            sensores neste celular: acelerômetro{ap.sensores.outros.giroscopio ? ', giroscópio' : ''}
            {ap.sensores.outros.passos ? ', passos' : ''}{ap.sensores.outros.barometro ? ', barômetro' : ''}
            {ap.sensores.outros.magnetometro ? ', magnetômetro' : ''}{ap.sensores.outros.luz ? ', luz' : ''}, bateria
          </Texto>
        </Secao>
      )}

      {/* ---------------- segurança (Marco 3) ---------------- */}
      <Secao titulo="Segurança" icone="escudo"
             resumo={ap.recusadas.total || turmaRecusada ? plural(ap.recusadas.total, 'mensagem falsa recusada', 'mensagens falsas recusadas') : 'Nenhuma mensagem falsa recebida'}>
        <Texto tamanho={14}>
          Canal: TLS (wss) com usuário <Text style={{ fontWeight: '600' }}>{MQTT_USUARIO}</Text>
        </Texto>
        {eu && (
          <Texto tamanho={14}>
            Eu sou <Text style={{ fontWeight: '600' }}>{eu.aluno}</Text> · chave {eu.chavePublica.slice(0, 12)}…
          </Texto>
        )}
        <Texto suave tamanho={12}>
          Cada mensagem sai assinada com a chave deste celular e leva o token que a âncora anuncia agora.
          Só aceito estado e avisos assinados pelo servidor.
        </Texto>
        <Text style={{ color: ap.recusadas.total || turmaRecusada ? c.fora : c.presente, fontWeight: '600', fontSize: 14 }}>
          {ap.recusadas.total
            ? `Recusei ${plural(ap.recusadas.total, 'mensagem falsa', 'mensagens falsas')} — última: ${ap.recusadas.motivo}`
            : 'Nenhuma mensagem falsa recebida'}
        </Text>
        <Texto tamanho={14}>
          Comandos do professor executados: {cmd.executados}
          {cmd.recusados.total ? ` · recusados: ${cmd.recusados.total} (${cmd.recusados.motivo})` : ''}
        </Texto>
        {!!turmaRecusada && (
          <Text style={{ color: c.fora, fontWeight: '600', fontSize: 14 }}>Turma recusada: {turmaRecusada}</Text>
        )}
      </Secao>

      {/* ---------------- testes de falha ---------------- */}
      {ativo && (
        <Secao titulo="Testes de falha" icone="raio"
               resumo={`enviadas ${ap.envio.sequencia} · guardadas sem rede ${ap.envio.fila}`}>
          <Texto suave tamanho={13}>
            Enviadas: {ap.envio.sequencia} · guardadas sem rede: {ap.envio.fila}
            {ap.envio.descartados ? ` · descartadas: ${ap.envio.descartados}` : ''}
          </Texto>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Texto>Simular queda de rede</Texto>
            <Switch value={ap.redeCaida} onValueChange={ap.alternarRede}
                    accessibilityLabel="Simular queda de rede" hitSlop={12}
                    trackColor={{ true: c.tinta, false: c.painel }} thumbColor={c.cartao} />
          </View>
          <Botao
            titulo={`Enviar mensagem ${NOME_ANOMALIA[ap.proximaAnomalia]}`}
            tipo="secundario"
            onPress={() => ap.armarAnomalia()}
          />
        </Secao>
      )}

      {/* ---------------- avisos e histórico ---------------- */}
      {(avisos.length > 0 || aulas.length > 0) && (
        <Secao titulo="Histórico" icone="relogio"
               resumo={`${plural(aulas.length, 'aula', 'aulas')} neste aparelho · ${plural(avisos.length, 'aviso', 'avisos')}`}>
          {aulas.map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                                      paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.borda }}>
              <Texto tamanho={14}>
                {new Date(a.encerrada_em).toLocaleDateString('pt-BR')} {new Date(a.encerrada_em).toTimeString().slice(0, 5)}
              </Texto>
              <Etiqueta texto={`${num(a.percentual)} %`}
                        ponto={a.percentual >= PRESENCA_MINIMA ? c.pontoPresente : c.pontoFora} />
            </View>
          ))}
          {avisos.map((a) => (
            <Texto key={a.aviso_id} tamanho={14}>
              <Text style={{ color: c.suave }}>{new Date(a.recebido_em).toTimeString().slice(0, 5)}  </Text>
              {a.texto}
            </Texto>
          ))}
        </Secao>
      )}

      <Botao titulo="Sair da turma" tipo="perigo" onPress={sair} />
    </Tela>
  );
}

function Medida({ rotulo, valor, nota }: { rotulo: string; valor: string; nota?: string }) {
  const c = useCores();
  return (
    <View style={{ backgroundColor: c.painel, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, minWidth: 132, gap: 2 }}>
      <Text style={{ color: c.suave, fontSize: 12 }}>{rotulo}</Text>
      <Text style={{ color: c.texto, fontSize: 17, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{valor}</Text>
      {nota && <Text style={{ color: c.suave, fontSize: 12 }}>{nota}</Text>}
    </View>
  );
}

function Situacao({ c, ativo, ap, aula, prox }: {
  c: Cores; ativo: boolean; ap: ReturnType<typeof useAparelho>;
  aula: ReturnType<typeof aulaEmAndamento>; prox: Date | null;
}) {
  if (!ativo) {
    const e = ap.estado;
    return (
      <Cartao>
        <Painel estilo={{ paddingVertical: espaco.xl }}>
          <Text style={{ color: c.suave, fontSize: 13 }}>Sem aula agora</Text>
          <Text style={{ color: c.texto, fontSize: 30, lineHeight: 34, fontWeight: '500', letterSpacing: -1 }}>
            {prox ? `${DIAS[prox.getDay()]}, ${prox.toTimeString().slice(0, 5)}` : 'Sem horário na grade'}
          </Text>
          {prox && <Texto suave>{prox.toLocaleDateString('pt-BR')}</Texto>}
        </Painel>
        {e?.encerrada && (
          <Linha gap={6}>
            <Etiqueta texto={`Última aula: ${num(e.percentual)} %`}
                      ponto={e.percentual >= PRESENCA_MINIMA ? c.pontoPresente : c.pontoFora} />
            <Etiqueta texto={e.percentual >= PRESENCA_MINIMA ? 'presença registrada' : `abaixo de ${PRESENCA_MINIMA} %`} />
          </Linha>
        )}
        <Texto suave tamanho={13}>O app começa a contar sozinho quando a aula começar. Deixe-o aberto.</Texto>
      </Cartao>
    );
  }

  const restante = aula ? Math.max(0, Math.round((aula.fimMs - ap.agora) / 1000)) : 0;
  const rodape = aula?.tipo === 'demonstracao'
    ? `Demonstração · termina em ${restante} s`
    : `Aula até ${aula && new Date(aula.fimMs).toTimeString().slice(0, 5)}`;

  if (!ap.estadoValido || !ap.estado) {
    return (
      <Cartao>
        <Painel estilo={{ paddingVertical: espaco.xl }}>
          <Text style={{ color: c.texto, fontSize: 26, fontWeight: '500', letterSpacing: -0.8 }}>
            {ap.redeCaida ? 'Sem rede' : 'Esperando o servidor…'}
          </Text>
          <Texto suave>
            {ap.redeCaida
              ? `As medições ficam guardadas (${ap.envio.fila}) e seguem quando a rede voltar.`
              : 'As medições estão sendo enviadas. Se nada aparecer, confira se o servidor está rodando.'}
          </Texto>
        </Painel>
        <Linha><Etiqueta texto={rodape} /></Linha>
      </Cartao>
    );
  }

  const e = ap.estado;
  const pausa = e.estado === 'PAUSA_PROGRAMADA';
  const ponto = e.estado === 'PRESENTE' ? c.pontoPresente : e.estado === 'AUSENCIA_TOLERADA' || pausa ? c.pontoTolerancia : c.pontoFora;
  const titulo = e.encerrada ? 'Aula encerrada'
    : pausa ? (e.pausaAteMs ? `Intervalo até ${new Date(e.pausaAteMs).toLocaleTimeString('pt-BR')}` : 'Intervalo')
    : e.estado === 'PRESENTE' ? 'Na sala, contando'
    : e.estado === 'AUSENCIA_TOLERADA' && e.margemRestanteS ? `Volte para a sala: ${num(e.margemRestanteS, 0)} s de margem`
    : e.estado === 'AUSENCIA_TOLERADA' ? 'Fora da sala, usando a tolerância'
    : e.acumuladoS > 0 ? 'Fora: este tempo não conta' : 'Ainda não entrou na sala';
  return (
    <Cartao>
      <Linha gap={6}>
        <Etiqueta texto={titulo} ponto={ponto} />
        <Etiqueta texto={rodape} />
      </Linha>
      <Painel estilo={{ gap: espaco.m, paddingVertical: espaco.l }}>
        <Text style={{ color: c.suave, fontSize: 13 }}>Presença nesta aula</Text>
        <Text style={[estilos.numeroGrande, { color: c.texto }]}>{num(e.percentual)} %</Text>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: c.cartao, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, e.percentual)}%`, height: '100%', backgroundColor: c.tinta, borderRadius: 4 }} />
          <View style={{ position: 'absolute', left: `${PRESENCA_MINIMA}%`, top: 0, bottom: 0, width: 2, backgroundColor: ponto }} />
        </View>
        <Texto suave tamanho={13}>
          Contou {num(e.acumuladoS, 1)} s de {num(e.tempoAulaS, 1)} s · precisa de {PRESENCA_MINIMA} %
        </Texto>
        {pausa && (
          <Texto suave tamanho={13}>
            O professor liberou a turma: no intervalo o tempo fica parado para todos, sem gastar a tolerância.
          </Texto>
        )}
      </Painel>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Texto suave tamanho={14}>Tolerância restante</Texto>
        <Text style={{ color: c.texto, fontSize: 17, fontWeight: '500' }}>{num(e.orcamentoRestanteS, 1)} s</Text>
      </View>
    </Cartao>
  );
}
