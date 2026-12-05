#!/usr/bin/env python3
"""
Projeto Presenca - Marco 4 (fluxo completo, persistencia e recuperacao)
SERVIDOR DE PERMANENCIA

Recebe do celular do estudante, por MQTT sobre TLS, tudo assinado (Ed25519):
  - heartbeat (presenca.heartbeat.v3, a cada 1 s): RSSI das ancoras + token
  - sensor    (presenca.sensor.v1, a cada 5 s): acelerometro, giroscopio, passos,
                barometro, magnetometro, luz e bateria do celular
  - cadastro  (presenca.cadastro.v2): nome e matricula SELADOS para a chave do
                servidor, uma vez por turma (o v1, em texto claro, e legado)
  - confirmacao do atuador (presenca.comando.ack.v1)
e:
  0. SEGURANCA (Marco 3): abre o envelope, confere quem mandou e o token
  1. valida contra o contrato versionado em contrato/v1/
  2. deduplica, detecta repeticao, fora de ordem e salto
  3. decide dentro/fora e refaz a permanencia da sessao sobre o log
  4. devolve ao celular o estado e os avisos, assinados
  5. PERSISTE (Marco 4) tudo no PostgreSQL/TimescaleDB (banco.py); com o
     banco fora, guarda numa fila e grava quando ele voltar
  6. RECUPERA (Marco 4) a aula em andamento quando reinicia: rele os eventos
     da sessao aberta e refaz o estado - o acumulador e derivado do log
  7. ATUA (Marco 4): manda comandos ao celular (vibrar, chamar, lanterna) e
     registra a confirmacao
  8. publica o RELATORIO da turma para o app do professor e serve a API HTTP
  9. torna visivel o silencio de cada aparelho (com o motivo provavel, pela
     bateria) e a ancora que parou de ser ouvida por todos

Uso:
    docker compose up -d banco  # uma vez (na pasta marco-04)
    python servidor.py          # MQTT sobre WebSocket com TLS (porta 8084)
    python servidor.py --tls    # MQTT sobre TLS (porta 8883)
    python servidor.py --sem-banco   # sem PostgreSQL: guarda em memoria
    python servidor.py --quieto      # teste de carga

Durante a execucao (sempre com Enter):
    p                       resumo da aula
    r                       relatorio de cada turma
    c <aluno|todos> <tipo> [texto]   ATUADOR: tipo = vibrar, chamar ou lanterna
    b                       banco: fila, tamanho e compressao
    n                       aula nova (esquece as sessoes abertas)
    q                       encerra
"""

import json
import os
import re
import secrets
import sys
import threading
import time
from collections import deque
from datetime import datetime, timezone

import paho.mqtt.client as mqtt

import mapa
import relatorio
from banco import abrir_banco
from contas import Contas
from permanencia import (
    PAUSA, DENTRO, FIM_DA_AULA, Parametros, Sala, calcular, classificar, texto_aviso,
)
from seguranca import (
    ATRASO_FILA_JANELAS, JANELAS_AO_VIVO, Recusa, abrir_envelope, abrir_resumo, abrir_selo,
    carregar_segredos, chave_do_servidor, envelopar, identidade_da_chave, publica_hex, selar, token_valido,
)

try:
    from jsonschema import Draft202012Validator
except ImportError:
    Draft202012Validator = None

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)

VERDE, AMARELO, VERMELHO, CIANO, MAGENTA, CINZA, NEGRITO, RESET = (
    "\033[32m", "\033[33m", "\033[31m", "\033[36m", "\033[35m", "\033[90m",
    "\033[1m", "\033[0m",
)
COR_ESTADO = {"PRESENTE": VERDE, "AUSENCIA_TOLERADA": AMARELO, "FORA": VERMELHO}

MUDANCA = {
    "sinal na sala sustentado": "entrou na sala",
    "sinal fora da sala sustentado": "saiu da sala → começou a usar a tolerância",
    "retornou dentro do orcamento": "voltou a tempo → nada foi descontado",
    "orcamento de ausencia esgotado": "a tolerância acabou → o tempo fora não conta",
    "saiu sem orcamento restante": "saiu, e a tolerância já tinha acabado",
}
ONDE = {"dentro": "na sala", "fora": "fora da sala", "neutro": "incerto"}
HEARTBEATS = ("presenca.heartbeat.v2", "presenca.heartbeat.v3")
TIPOS_COMANDO = ("vibrar", "chamar", "lanterna")
# Pedidos assinados do app que MUDAM algo (intervalo, eliminacao LGPD): so valem perto
# do instante em que foram emitidos, e uma vez so. Sem isso, um pedido capturado no
# broker podia ser reenviado depois (a assinatura continua valida).
VALIDADE_PEDIDO_S = 120
SESSAO_APP_H = 12          # o login do professor no app vale 12 h, mesmo com o servidor reiniciado
TEXTO_COMANDO = {
    "vibrar": "O professor pediu sua atenção.",
    "chamar": "Chamada: toque em \"Estou aqui\".",
    "lanterna": "Mostre que está na sala: a lanterna do celular vai piscar.",
}


def num(x, casas=1):
    """12.3 -> '12,3' (numero em portugues)."""
    return f"{x:.{casas}f}".replace(".", ",")


def carregar_config():
    for nome in ("config.json", "config.exemplo.json"):
        caminho = os.path.join(AQUI, nome)
        if os.path.exists(caminho):
            with open(caminho, encoding="utf-8") as f:
                cfg = json.load(f)
            if os.environ.get("PRESENCA_DSN"):
                cfg.setdefault("banco", {})["dsn"] = os.environ["PRESENCA_DSN"]
            return cfg
    raise SystemExit("Nenhum config.json ou config.exemplo.json encontrado.")


def usar_websocket(cfg):
    """--ws na linha de comando, ou "transporte": "websockets" no config."""
    if "--tls" in sys.argv:
        return False
    return "--ws" in sys.argv or cfg.get("transporte") == "websockets"


def descrever_transporte(cfg):
    return "MQTT sobre WebSocket com TLS" if usar_websocket(cfg) else "MQTT sobre TLS"


def criar_cliente(segredos, papel, client_id, websocket):
    """Cliente MQTT do papel ("servidor", "app") no EMQX Cloud: so TLS, com senha."""
    transporte = "websockets" if websocket else "tcp"
    try:                                    # paho-mqtt 2.x
        cliente = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,
                              client_id=client_id, transport=transporte)
    except (AttributeError, TypeError):     # paho-mqtt 1.x
        cliente = mqtt.Client(client_id=client_id, transport=transporte)
    cliente.tls_set()
    cred = segredos[papel]
    cliente.username_pw_set(cred["usuario"], cred["senha"])
    # Fila de saida limitada e reconexao com espera crescente (broker fora)
    cliente.max_queued_messages_set(2000)
    cliente.reconnect_delay_set(min_delay=1, max_delay=30)
    if websocket:
        cliente.ws_set_options(path=segredos.get("caminho_ws", "/mqtt"))
        return cliente, segredos.get("porta_wss", 8084)
    return cliente, segredos.get("porta_tls", 8883)


def carregar_validadores():
    """Um validador por eventType, a partir de contrato/v1/*.schema.json."""
    pasta = os.path.join(RAIZ, "contrato", "v1")
    v = {}
    for nome in HEARTBEATS + ("presenca.sensor.v1", "presenca.cadastro.v1", "presenca.cadastro.v2",
                              "presenca.turma.v1",
                              "presenca.comando.v1", "presenca.comando.ack.v1",
                              "presenca.conta.pedido.v1", "presenca.conta.prova.v1", "presenca.conta.criar.v1",
                              "presenca.apagar.v1",
                              "presenca.pausa.v1"):
        with open(os.path.join(pasta, f"{nome}.schema.json"), encoding="utf-8") as f:
            schema = json.load(f)
        v[nome] = (schema, Draft202012Validator(schema) if Draft202012Validator else None)
    if Draft202012Validator is None:
        print(f"{AMARELO}jsonschema ausente: validação reduzida. pip install jsonschema{RESET}")
    return v


def inicio_da_aula_ms(aula_id):
    """Horario de inicio contido no id da aula (ver app/src/lib/turma.ts)."""
    if not aula_id:
        return None
    m = re.fullmatch(r"demo-(\d{12,14})", aula_id)
    if m:
        return int(m.group(1))
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})", aula_id)
    if m:
        try:
            return int(datetime(*map(int, m.groups())).timestamp() * 1000)
        except ValueError:
            return None
    return None


def agora_ms():
    return int(time.time() * 1000)


# ---------------------------------------------------------------------------
class Sessao:
    """A aula de UM aluno. O log e a unica fonte de verdade; todo o resto e derivado."""

    def __init__(self, aluno=None, turma=None, aula_id=None, id=None):
        self.id = id or "s" + secrets.token_hex(4)
        self.aluno = aluno            # pseudonimo; None ate o primeiro heartbeat
        self.turma = turma            # codigo da turma (heartbeat v3)
        self.aula_id = aula_id        # qual aula da turma
        self.log = []                 # heartbeats aceitos: dicts com t e classe
        self.vistos = set()           # eventIds ja processados
        self.maior_seq = {}           # bootId -> maior sequencia vista
        self.lacunas = {}             # bootId -> sequencias que faltam
        self.deslocamento = {}        # bootId -> segundos somados a eventTimeMs
        self.inicio = None
        self.offset_parede = None     # relogio de parede - linha do tempo (s)
        self.avisos_enviados = set()
        self.encerrada = False
        self.recuperada = False
        self.contagem = dict(aceitos=0, duplicados=0, fora_de_ordem=0, saltos=0,
                             perdidos=0, atrasados=0, invalidos=0, recusados=0)
        self.ingenuo_s = 0.0          # contador "ao vivo", sem dedup - so para comparar
        self.ultimo_resultado = None

    def linha_do_tempo(self, boot, event_time_ms):
        """Posicao do heartbeat na linha do tempo da sessao, em segundos.

        O relogio do aparelho recomeca a cada boot: e usado so como DIFERENCA
        dentro de um mesmo boot. Um boot novo e encaixado logo depois do ultimo
        instante conhecido.
        """
        t_local = event_time_ms / 1000.0
        if boot not in self.deslocamento:
            if not self.log:
                self.deslocamento[boot] = 0.0
            else:
                ultimo = max(e["t"] for e in self.log)
                self.deslocamento[boot] = ultimo + 0.5 - t_local
        return t_local + self.deslocamento[boot]

    def para_banco(self, sala, p):
        """A linha de `sessoes`: o resultado e o que precisa para recuperar."""
        d = {"id": self.id, "aluno": self.aluno, "turma": self.turma, "aula_id": self.aula_id,
             "sala": sala, "inicio_t": self.inicio, "avisos": sorted(self.avisos_enviados),
             "contagem": dict(self.contagem)}
        r = self.ultimo_resultado
        if r is not None:
            d.update(estado=r.estado, acumulado_s=r.acumulado_s, presenca_s=r.presenca_s,
                     ausencia_creditada_s=r.ausencia_creditada_s, tempo_aula_s=r.agora,
                     percentual=min(100.0, r.percentual(p)))
            if self.encerrada:
                d["encerrada_em"] = datetime.now(timezone.utc)
                d["aprovado"] = r.aprovado(p)
        return d


def reconstruir(linha, eventos, p):
    """Refaz uma Sessao a partir do banco (recuperacao depois de reiniciar).

    Nao precisa de nenhum estado "ao vivo" salvo: o resultado sai de novo do
    log, como a cada heartbeat (decisao 7 do projeto). Sobra restaurar o que
    impede contar duas vezes: os eventIds vistos, a maior sequencia e o
    encaixe de cada boot na linha do tempo.
    """
    s = Sessao(linha["aluno"], linha.get("turma"), linha.get("aula_id"), id=linha["id"])
    s.inicio = linha.get("inicio_t")
    s.avisos_enviados = set(linha.get("avisos") or [])
    s.contagem.update(linha.get("contagem") or {})
    s.recuperada = True
    for e in eventos:
        s.vistos.add(e["event_id"])
        if e["classificacao"] == "duplicado" or e.get("t_linha") is None:
            continue
        carga = e["carga"] if isinstance(e["carga"], dict) else json.loads(e["carga"])
        boot = e["boot_id"]
        s.maior_seq[boot] = max(s.maior_seq.get(boot, 0), e["sequencia"])
        s.deslocamento[boot] = e["t_linha"] - carga["eventTimeMs"] / 1000.0
        s.log.append({"t": e["t_linha"], "classe": e["classe"]})
        if e.get("recebido_em") is not None and e["classificacao"] != "atrasado":
            off = e["recebido_em"].timestamp() - e["t_linha"]
            s.offset_parede = off if s.offset_parede is None else min(s.offset_parede, off)
    if not s.log:
        return None
    if s.inicio is None:
        s.inicio = min(x["t"] for x in s.log)
    s.ultimo_resultado = calcular([(x["t"], x["classe"]) for x in s.log], p, inicio=s.inicio)
    s.encerrada = s.ultimo_resultado.encerrada
    return s


class Servidor:
    def __init__(self, cfg, segredos=None, chave=None, banco=None, conectar_mqtt=True):
        self.cfg = cfg
        self.quieto = "--quieto" in sys.argv
        if segredos is None:
            segredos = carregar_segredos(os.path.join(RAIZ, "segredos.json"))
        self.segredos = segredos
        self.chave = chave or chave_do_servidor(os.path.join(AQUI, "chave-servidor.pem"))
        self.chaves_vistas = {}       # aluno -> chave publica
        self.recusas = {}             # motivo -> quantas
        self.p = Parametros.de_config(cfg)
        self.sala = Sala.de_config(cfg)
        self.validadores = carregar_validadores()
        self.banco = banco or abrir_banco(cfg, self._aviso_banco, "--sem-banco" in sys.argv)
        # Contas de professor (painel web e area do professor do app). A credencial
        # de segredos.json -> painel continua valendo como administrador.
        self.contas = Contas(self.banco, segredos.get("painel"))
        self.sessoes = {}             # aluno -> Sessao
        self.sessao = Sessao()
        self.seq_estado = 0
        # Silencio por aparelho (Marco 4): cada celular tem o seu relogio de contato
        self.ultimo_contato = {}      # aluno -> time.time()
        self.silenciosos = set()
        self.bateria = {}             # aluno -> (nivel, carregando)
        self.sensores_vistos = deque(maxlen=5000)
        self.ancora_ouvida = {}       # ancora -> time.time() em que alguem a ouviu
        self.ancoras_mudas = set()
        # Mapa ao vivo (painel, aba "Ao vivo"): a ultima leitura de cada celular e o
        # nome do cadastro. So para ver; quem decide e a sessao (permanencia.py).
        self.ao_vivo = {}             # aluno -> {em, rssi, regiao, turma}
        self.nomes = {}               # aluno -> nome do cadastro
        # Intervalo do professor: (turma, aulaId) -> [[inicio, fim ou None], ...] em
        # relogio de parede. Sem entrada, vale o intervalo da agenda (config).
        self.pausas = {}
        self.professores_app = {}     # pseudonimo do aparelho -> conta que entrou no app (e no banco)
        self.pedidos_vistos = deque(maxlen=5000)   # (aluno, emitido em ms) ja atendidos
        self.chaves_professores = {}  # pseudonimo do aparelho do professor -> chave publica (selo do relatorio)
        self.relatorio_claro_limpo = set()   # turmas cujo relatorio antigo, em texto claro, ja saiu do broker
        self.comandos = {}            # comandoId -> dict (enviados por este servidor)
        self.turmas_sujas = set()     # relatorio a republicar
        self.painel_a_cada = 0 if self.quieto else cfg.get("painel_a_cada", 12)
        self.trava = threading.RLock()
        self.parar = threading.Event()
        self.log = open(os.path.join(AQUI, "recebidos.log"), "a", encoding="utf-8")
        self.recuperar()

        self.cliente = None
        if conectar_mqtt:
            self.cliente, self.porta = criar_cliente(
                segredos, "servidor", cfg.get("client_id", "presenca-servidor"), usar_websocket(cfg))
            self.cliente.on_connect = self._ao_conectar
            self.cliente.on_disconnect = self._ao_desconectar
            self.cliente.on_subscribe = self._ao_assinar
            self.cliente.on_message = self._ao_receber

    def topico(self, nome):
        # Topicos novos (conta, lgpd) tem padrao: ao lado do de cadastro.
        return self.cfg.get(f"topico_{nome}") or self.cfg["topico_cadastro"].rsplit("/", 1)[0] + f"/{nome}"

    # -- recuperacao ---------------------------------------------------------
    def recuperar(self):
        """Volta a aula que estava em andamento quando o servidor caiu, e os celulares
        de professor que tinham entrado (para o intervalo e o relatorio selado)."""
        for l in self.banco.aparelhos_professores(SESSAO_APP_H) or []:
            conta = self.contas.conta(l["email"])
            if conta is not None:
                self.professores_app[l["aluno"]] = conta
                self.chaves_professores[l["aluno"]] = l["chave_publica"]
        linhas = self.banco.sessoes_abertas(self.cfg.get("recuperar_horas", 3))
        for l in linhas:
            s = reconstruir(l, self.banco.eventos_da_sessao(l["id"]), self.p)
            if s is None:
                continue
            self.sessoes[s.aluno] = s
            self.sessao = s
            r = s.ultimo_resultado
            self._aviso_linha(CIANO, "↺ RECUPERADA",
                              f"aula {s.id} de {s.aluno}: {len(s.log)} mensagens relidas do banco, "
                              f"{r.estado}, {num(r.percentual(self.p), 0)} %"
                              + (" (já tinha terminado)" if s.encerrada else ""))
            if s.turma:
                self.turmas_sujas.add(s.turma)

    # -- MQTT ----------------------------------------------------------------
    def _ao_conectar(self, cliente, userdata, flags, rc, properties=None):
        if rc != 0:
            print(f"{VERMELHO}{NEGRITO}O broker RECUSOU a conexão: {rc}. "
                  f"Confira usuário e senha em segredos.json.{RESET}")
            return
        # O EMQX Serverless gratuito aceita no MAXIMO 10 assinaturas por conexao (a 11a volta
        # "Unspecified error" no SUBACK): por isso as de conta vao num filtro so. Hoje: 9.
        self._assinaturas = {}
        def assinar(filtro):
            _, mid = cliente.subscribe(filtro, qos=1)
            self._assinaturas[mid] = filtro
        for nome in ("heartbeat", "sensor"):
            assinar(self.topico(nome))
        # Cadastro RETIDO, um topico por aluno: ao (re)conectar o broker reentrega
        # todos. Assim o nome nao se perde se o servidor estava fora quando o
        # aluno se cadastrou.
        assinar(self.topico("cadastro") + "/+")
        assinar(self.topico("comando") + "/+")
        assinar(self.topico("comando_ack") + "/+")
        # Login do professor no app (desafio) e eliminacao pedida pelo aluno.
        assinar(self.topico("conta") + "/+")          # pedido, prova e criar (resposta/<id> nao casa)
        assinar(self.topico("lgpd") + "/+")
        assinar(self.topico("pausa") + "/+")          # botao de intervalo do app
        # Turmas publicadas pelo app do professor (retidas): quem cria a turma vira o dono dela.
        assinar(self.topico("turma") + "/+")
        print(f"{VERDE}Conectado ao {self.segredos['broker']}, porta {self.porta} "
              f"({descrever_transporte(self.cfg)}, usuário {self.segredos['servidor']['usuario']}).{RESET}")
        print(f"{CINZA}Chave pública do servidor (o app confere estado, avisos, comandos e relatório):\n"
              f"  {publica_hex(self.chave)}{RESET}")
        banco = "PostgreSQL/TimescaleDB" if type(self.banco).__name__ == "Banco" else "MEMÓRIA (sem banco)"
        print(f"{CINZA}Gravando em: {banco}. Heartbeat esperado a cada "
              f"{self.cfg.get('intervalo_heartbeat_s', 5)} s.{RESET}")
        self._cabecalho_sessao()

    def _ao_assinar(self, cliente, userdata, mid, codigos, properties=None):
        """Assinatura recusada pelo broker = mensagens que nunca chegam: avisa alto."""
        for rc in codigos if isinstance(codigos, (list, tuple)) else [codigos]:
            falhou = getattr(rc, "is_failure", None)
            if falhou if falhou is not None else (isinstance(rc, int) and rc >= 0x80):
                print(f"{VERMELHO}{NEGRITO}O broker RECUSOU a assinatura de "
                      f"{getattr(self, '_assinaturas', {}).get(mid, mid)} ({rc}). "
                      f"O EMQX Serverless aceita até 10 por conexão.{RESET}")

    def _ao_desconectar(self, cliente, userdata, *args):
        self._aviso_linha(MAGENTA, "… BROKER", "conexão com o broker caiu; tentando de novo sozinho")

    def _ao_receber(self, cliente, userdata, msg):
        recebido_em = datetime.now(timezone.utc)      # carimbo do servidor
        topico = msg.topic
        # Contas e LGPD: fora da trava, numa thread (scrypt e banco podem demorar).
        if topico in (self.topico("conta") + "/pedido", self.topico("conta") + "/prova",
                      self.topico("conta") + "/criar"):
            threading.Thread(target=self._processar_conta, args=(msg.payload, recebido_em, topico), daemon=True).start()
            return
        if topico.startswith(self.topico("lgpd") + "/"):
            threading.Thread(target=self._processar_apagar, args=(msg.payload, recebido_em, topico), daemon=True).start()
            return
        if topico.startswith(self.topico("pausa") + "/") and topico.count("/") == self.topico("pausa").count("/") + 1:
            # a conta do aparelho pode ter de vir do banco: fora da trava
            threading.Thread(target=self._processar_pausa_do_app, args=(msg.payload, recebido_em, topico),
                             daemon=True).start()
            return
        if topico.startswith(self.topico("turma") + "/") and topico.count("/") == self.topico("turma").count("/") + 1:
            threading.Thread(target=self._processar_turma, args=(msg.payload, recebido_em, topico),
                             daemon=True).start()
            return
        with self.trava:
            if topico == self.topico("heartbeat"):
                self._processar(msg.payload, recebido_em, topico)
            elif topico == self.topico("sensor"):
                self._processar_sensor(msg.payload, recebido_em, topico)
            elif topico.startswith(self.topico("cadastro") + "/"):
                self._processar_cadastro(msg.payload, recebido_em, topico,
                                         retido=bool(getattr(msg, "retain", False)))
            elif topico.startswith(self.topico("comando_ack") + "/"):
                self._processar_confirmacao(msg.payload, recebido_em, topico)
            elif topico.startswith(self.topico("comando") + "/"):
                self._registrar_comando_do_admin(msg.payload, topico)

    # -- validacao e seguranca -----------------------------------------------
    def _validar(self, dado, tipos):
        if not isinstance(dado, dict):
            return "payload nao e um objeto JSON"
        tipo = dado.get("eventType")
        if tipo not in tipos:
            return f"eventType inesperado: {tipo!r}"
        schema, validador = self.validadores[tipo]
        if validador is not None:
            erros = sorted(validador.iter_errors(dado), key=lambda e: list(e.path))
            if erros:
                campo = ".".join(str(x) for x in erros[0].path) or "(raiz)"
                return f"{campo}: {erros[0].message}"
        else:
            faltando = [c for c in schema["required"] if c not in dado]
            if faltando:
                return f"campos ausentes: {faltando}"
        return None

    def _abrir_do_aluno(self, topico, payload, tipos, contato=True):
        """Envelope + contrato + "a chave e mesmo deste aluno". Devolve (dado, chave).

        contato=False: mensagem retida reentregue pelo broker; nao e sinal de vida."""
        try:
            texto = payload.decode("utf-8")
        except UnicodeDecodeError:
            raise Recusa("não é texto")
        de, chave, dado = abrir_envelope(topico, texto)
        motivo = self._validar(dado, tipos)
        if motivo:
            raise Recusa("FORA DO CONTRATO", motivo)
        aluno, device = identidade_da_chave(chave)
        if dado["aluno"] != aluno or dado.get("deviceId", device) != device or de != aluno:
            raise Recusa("IDENTIDADE TROCADA",
                         f"assinou com a chave de {aluno}, mas diz ser {dado['aluno']}")
        if aluno not in self.chaves_vistas:
            self.chaves_vistas[aluno] = chave
            self.banco.aluno_visto(aluno, chave, device)
            self._aviso_linha(CIANO, "+ APARELHO", f"{aluno} se identificou (chave {chave[:16]}…)")
        if contato:
            self._contato(aluno)
        return dado, chave

    def _conferir(self, topico, payload):
        """Heartbeat: identidade e, depois, se ouviu a ancora AGORA (token)."""
        dado, _ = self._abrir_do_aluno(topico or self.topico("heartbeat"), payload, HEARTBEATS)
        atras = ATRASO_FILA_JANELAS if dado.get("bufferizado") else JANELAS_AO_VIVO
        for a in dado["ancoras"]:
            if a["rssi"] is None:
                continue                       # nao ouviu: nao ha o que provar
            segredo = self.segredos.get("ancoras", {}).get(a["id"])
            if segredo is None or a["id"] not in self.sala.ancoras:
                raise Recusa("ÂNCORA DESCONHECIDA", f"{a['id']} não é desta sala")
            if not token_valido(segredo, a["id"], a.get("token"), atras=atras):
                raise Recusa("TOKEN VENCIDO",
                             f"o token {a.get('token')} não é o que a {a['id']} anuncia agora "
                             f"(heartbeat inventado ou requentado)")
        return dado

    def _recusar(self, recusa, topico, recebido_em):
        self.sessao.contagem["recusados"] += 1
        self.recusas[recusa.motivo] = self.recusas.get(recusa.motivo, 0) + 1
        detalhe = f" — {recusa.detalhe}" if recusa.detalhe else ""
        self._aviso_linha(VERMELHO, "x RECUSADA", f"{recusa.motivo}{detalhe}")
        self.banco.recusa(recebido_em, topico, recusa.motivo, recusa.detalhe)

    def _contato(self, aluno):
        self.ultimo_contato[aluno] = time.time()
        if aluno in self.silenciosos:
            self.silenciosos.discard(aluno)
            self._aviso_linha(CIANO, "+ VOLTOU", f"{aluno}: as mensagens voltaram a chegar")

    # -- heartbeat -----------------------------------------------------------
    def _processar(self, payload, recebido_em, topico=None):
        try:
            dado = self._conferir(topico, payload)
        except Recusa as r:
            self._recusar(r, topico, recebido_em)
            return

        for a in dado["ancoras"]:
            if a["rssi"] is not None:
                self.ancora_ouvida[a["id"]] = time.time()
                if a["id"] in self.ancoras_mudas:
                    self.ancoras_mudas.discard(a["id"])
                    self._aviso_linha(CIANO, "+ ÂNCORA", f"{a['id']} voltou a ser ouvida")

        if not dado.get("bufferizado"):
            self.ao_vivo[dado["aluno"]] = {
                "em": time.time(), "regiao": dado.get("state"), "turma": dado.get("turma"),
                "rssi": {a["id"]: a["rssi"] for a in dado["ancoras"]}}

        eid, seq, boot = dado["eventId"], dado["sequence"], dado["bootId"]
        s = self._sessao_do_aluno(dado["aluno"], boot, dado.get("turma"), dado.get("aulaId"))

        classe_ingenua, _ = classificar(dado, self.sala)
        if classe_ingenua == DENTRO:
            s.ingenuo_s += self.cfg.get("intervalo_heartbeat_s", 0.5)   # segundos de relogio

        if s.encerrada:
            return

        # 1. DUPLICATA - mesma identidade ja processada
        if eid in s.vistos:
            s.contagem["duplicados"] += 1
            self._aviso_linha(AMARELO, "! REPETIDA", f"a nº {seq} já tinha chegado; ignorada")
            self._gravar(dado, recebido_em, "duplicado", None, s)
            return

        maior = s.maior_seq.get(boot, 0)
        lacunas = s.lacunas.setdefault(boot, set())
        classificacao = "aceito"

        # 2. FORA DE ORDEM - aceito e inserido na posicao certa da linha do tempo
        if seq < maior:
            s.contagem["fora_de_ordem"] += 1
            classificacao = "fora-de-ordem"
            extra = ""
            if seq in lacunas:
                lacunas.discard(seq)
                s.contagem["perdidos"] -= 1
                extra = " (não estava perdida)"
            self._aviso_linha(AMARELO, "! FORA DE ORDEM",
                              f"a nº {seq} chegou depois da nº {maior}; posta no lugar certo{extra}")

        # 3. SALTO - lacuna na sequencia
        elif maior and seq > maior + 1:
            faltam = seq - maior - 1
            lacunas.update(range(maior + 1, seq))
            s.contagem["saltos"] += 1
            s.contagem["perdidos"] += faltam
            self._aviso_linha(VERMELHO, "! SALTO",
                              f"esperava a nº {maior + 1}, veio a nº {seq}: {faltam} perdida(s)")

        if dado.get("bufferizado"):
            s.contagem["atrasados"] += 1
            classificacao = "atrasado"
            self._aviso_linha(CIANO, "~ ATRASADA",
                              f"a nº {seq} ficou guardada no celular sem rede; entrou no passado")

        s.vistos.add(eid)
        s.maior_seq[boot] = max(maior, seq)
        s.contagem["aceitos"] += 1

        t = s.linha_do_tempo(boot, dado["eventTimeMs"])
        if not dado.get("bufferizado"):
            off = time.time() - t
            s.offset_parede = off if s.offset_parede is None else min(s.offset_parede, off)
        if s.inicio is None:
            s.inicio = self._inicio_da_aula(s.aula_id, t, s.offset_parede)
        classe, pos = classificar(dado, self.sala)
        s.log.append({"t": t, "classe": classe})

        r = calcular([(e["t"], e["classe"]) for e in s.log], self.p, inicio=s.inicio,
                     pausas=self._pausas_da_sessao(s))
        mudou = s.ultimo_resultado is None or r.estado != s.ultimo_resultado.estado
        s.ultimo_resultado = r
        if r.encerrada:
            s.encerrada = True

        dentro_pol = None if pos is None else self.sala.contem(pos)
        self._mostrar(dado, t - s.inicio, classe, pos, r, mudou, s)
        self._publicar_estado(dado["aluno"], r, classe, pos, dentro_pol, self._fim_da_pausa_ms(s))
        self._publicar_avisos(dado["aluno"], r, s)
        self._gravar(dado, recebido_em, classificacao,
                     {"t": round(t - s.inicio, 3), "t_linha": t, "classe": classe,
                      "posicao": None if pos is None else [round(pos[0], 2), round(pos[1], 2)],
                      "estado": r.estado}, s)
        self.banco.salvar_sessao(s.para_banco(self.cfg.get("entity_id"), self.p))
        if s.turma:
            self.turmas_sujas.add(s.turma)

        if s.encerrada:
            self.painel(final=True, s=s)
        elif self.painel_a_cada and s.contagem["aceitos"] % self.painel_a_cada == 0:
            self.painel(s=s)

    def _sessao_do_aluno(self, aluno, boot, turma=None, aula_id=None):
        """A sessao deste aluno nesta aula. Aula nova (aulaId diferente, ou boot
        novo depois da aula ter terminado) abre uma sessao nova."""
        s = self.sessoes.get(aluno)
        nova_aula = s is not None and aula_id is not None and s.aula_id not in (None, aula_id)
        if s is None and self.sessao.aluno is None and not self.sessao.log:
            s = self.sessao                      # a sessao aberta ao conectar
            s.aluno, s.turma, s.aula_id = aluno, turma, aula_id
        elif s is None or nova_aula or (s.encerrada and boot not in s.deslocamento):
            if s is not None and not s.encerrada:
                self._fechar_sessao(s, "começou outra aula")
            s = Sessao(aluno, turma, aula_id)
            self.sessao = s
            self._cabecalho_sessao()
        if s.turma is None and turma:
            s.turma, s.aula_id = turma, aula_id
        self.sessoes[aluno] = s
        self.sessao = s
        return s

    # -- sensores do celular (Marco 4) ---------------------------------------
    def _processar_sensor(self, payload, recebido_em, topico):
        try:
            dado, _ = self._abrir_do_aluno(topico, payload, ("presenca.sensor.v1",))
        except Recusa as r:
            self._recusar(r, topico, recebido_em)
            return
        if dado["sensorId"] in self.sensores_vistos:
            return
        self.sensores_vistos.append(dado["sensorId"])
        ac, bat = dado.get("acelerometro"), dado.get("bateria")
        if bat:
            self.bateria[dado["aluno"]] = (bat["nivel"], bat["carregando"])
        gi, ba, luz = dado.get("giroscopio"), dado.get("barometro"), dado.get("luz")
        pa, mg = dado.get("passos"), dado.get("magnetometro")
        self.banco.sensor({
            "recebido_em": recebido_em, "aluno": dado["aluno"], "turma": dado["turma"],
            "sensor_id": dado["sensorId"],
            "movimento": ac["movimento"] if ac else None, "parado": ac["parado"] if ac else None,
            "bateria": bat["nivel"] if bat else None, "carregando": bat["carregando"] if bat else None,
            "rotacao": gi["rotacao"] if gi else None,
            "pressao_hpa": ba["hPa"] if ba else None,
            "luz_lux": luz["lux"] if luz else None,
            "passos": pa["passos"] if pa else None,
            "cadencia": pa["porMinuto"] if pa else None,
            "campo_ut": mg["uT"] if mg else None,
            "carga": dado,
        })
        if not self.quieto and self.cfg.get("mostrar_sensores", True):
            mov = "sem acelerômetro" if not ac else (
                "parado" if ac["parado"] else f"mexendo ({num(ac['movimento'], 3)} g)")
            b = "" if not bat else f" · bateria {round(bat['nivel'] * 100)} %" + (" carregando" if bat["carregando"] else "")
            g = "" if not gi else f" · giro {num(gi['rotacao'], 2)} rad/s"
            pr = "" if not ba else f" · {num(ba['hPa'], 1)} hPa"
            lx = "" if not luz else f" · luz {num(luz['lux'], 0)} lx"
            ps = "" if not pa else (f" · {pa['passos']} passos ({pa['porMinuto']}/min)" if pa["passos"] else " · 0 passos")
            mt = "" if not mg else f" · {num(mg['uT'], 0)} µT"
            print(f"{CINZA}  sensor   {dado['aluno']}: {mov}{g}{ps}{b}{pr}{mt}{lx}{RESET}")

    # -- cadastro (nome e matricula, LGPD) -----------------------------------
    def _processar_cadastro(self, payload, recebido_em, topico, retido=False):
        if not payload:
            return                                 # retido apagado (aluno eliminado)
        try:
            dado, chave = self._abrir_do_aluno(topico, payload, ("presenca.cadastro.v1", "presenca.cadastro.v2"),
                                               contato=not retido)
            if topico.rsplit("/", 1)[-1] != dado["aluno"]:
                raise Recusa("IDENTIDADE TROCADA", f"cadastro de {dado['aluno']} no tópico de outro aluno")
            legado = dado["eventType"] == "presenca.cadastro.v1"
            pessoal = dado if legado else self._abrir_pessoal(dado["pessoal"])
        except Recusa as r:
            self._recusar(r, topico, recebido_em)
            return
        _, device = identidade_da_chave(chave)
        nome = pessoal["nome"].strip()
        self.banco.identificacao(dado["aluno"], chave, device, dado["turma"],
                                 nome, (pessoal.get("matricula") or "").strip() or None,
                                 (pessoal.get("email") or "").strip().lower() or None)
        self.turmas_sujas.add(dado["turma"])
        self.nomes[dado["aluno"]] = nome
        if legado and self.cliente is not None:
            # APK antigo: o nome estava em texto claro, retido no broker. Ja esta gravado
            # aqui; tira a copia de la (LGPD).
            self.cliente.publish(topico, b"", qos=1, retain=True)
        self._aviso_linha(CIANO, "+ CADASTRO", f"{dado['aluno']} = {nome} (turma {dado['turma']})"
                          + (" (retido no broker)" if retido else "")
                          + (" — formato antigo, em texto claro: apagado do broker" if legado else ""))

    def _abrir_pessoal(self, selo):
        """Os dados pessoais do cadastro v2, selados para a chave do servidor."""
        try:
            p = json.loads(abrir_selo(self.chave, selo).decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise Recusa("FORA DO CONTRATO", "dados pessoais selados não são JSON")
        ok = (isinstance(p, dict) and set(p) <= {"nome", "matricula", "email"}
              and isinstance(p.get("nome"), str) and 1 <= len(p["nome"].strip()) <= 80
              and isinstance(p.get("matricula", ""), str) and len(p.get("matricula", "")) <= 20
              and isinstance(p.get("email", ""), str) and len(p.get("email", "")) <= 254)
        if not ok:
            raise Recusa("FORA DO CONTRATO", "dados pessoais selados fora do contrato (nome, matrícula, e-mail)")
        return p

    # -- contas de professor: login do APP por desafio (contas.py) ----------------
    def _processar_conta(self, payload, recebido_em, topico):
        """Roda numa thread propria (sem a trava): o scrypt e o banco podem demorar."""
        with self.trava:
            try:
                dado, chave_aparelho = self._abrir_do_aluno(
                    topico, payload, ("presenca.conta.pedido.v1", "presenca.conta.prova.v1",
                                      "presenca.conta.criar.v1"), contato=False)
            except Recusa as r:
                self._recusar(r, topico, recebido_em)
                return
        pid, aluno = dado["pedidoId"], dado["aluno"]
        resposta = f"{self.topico('conta')}/resposta/{pid}"
        if dado["eventType"] == "presenca.conta.criar.v1":
            try:
                r = abrir_resumo(self.chave, dado["efemera"], dado["cifra"], dado["etiqueta"])
                conta, motivo = self.contas.criar_com_resumo(dado["nome"], dado["email"], dado["sal"], r)
            except Recusa as e:
                conta, motivo = None, "O pedido chegou alterado. Tente de novo."
                with self.trava:
                    self._recusar(e, topico, recebido_em)
            msg = {"eventType": "presenca.conta.resultado.v1", "pedidoId": pid, "ok": conta is not None}
            msg.update({"nome": conta["nome"], "email": conta["email"], "admin": conta["admin"]} if conta
                       else {"motivo": motivo})
            if conta:                          # registra ANTES de responder: o app publica logo depois
                self._professor_entrou(aluno, chave_aparelho, conta)
            self._publicar(resposta, msg, qos=1)
            with self.trava:
                if conta:
                    self._aviso_linha(VERDE, "+ PROFESSOR", f"{conta['email']} criou a conta pelo app ({aluno})")
                else:
                    self._aviso_linha(AMARELO, "! CONTA", f"{aluno}: {motivo}")
            return
        if dado["eventType"] == "presenca.conta.pedido.v1":
            d = self.contas.desafio(pid, dado["email"], aluno)
            if d is None:
                self._publicar(resposta, {"eventType": "presenca.conta.resultado.v1", "pedidoId": pid, "ok": False,
                                          "motivo": "banco fora do ar"}, qos=1)
                return
            self._publicar(resposta, {"eventType": "presenca.conta.desafio.v1", "pedidoId": pid, **d}, qos=1)
            return
        conta, motivo = self.contas.conferir_prova(pid, aluno, dado["prova"])
        msg = {"eventType": "presenca.conta.resultado.v1", "pedidoId": pid, "ok": conta is not None}
        msg.update({"nome": conta["nome"], "email": conta["email"], "admin": conta["admin"]} if conta else {"motivo": motivo})
        if conta:                              # registra ANTES de responder: o app publica logo depois
            self._professor_entrou(aluno, chave_aparelho, conta)
        self._publicar(resposta, msg, qos=1)
        with self.trava:
            if conta:
                self._aviso_linha(VERDE, "+ PROFESSOR", f"{conta['email']} entrou no app ({aluno})")
            else:
                self._aviso_linha(AMARELO, "! LOGIN", f"{aluno}: {motivo}")

    def _professor_entrou(self, aparelho, chave, conta):
        """Login do app aceito: guarda o aparelho (memoria e banco) e manda a ele, selado,
        o relatorio de cada turma da conta. Sem a trava: le o banco. Chamar ANTES de
        responder ao app, senao a turma que ele publica logo depois chega primeiro."""
        with self.trava:
            self.professores_app[aparelho] = conta
            self.chaves_professores[aparelho] = chave
        self.banco.lembrar_aparelho_professor(aparelho, conta["email"], chave)
        minhas = self.contas.turmas(conta)
        if minhas is None:                                  # administrador: todas
            minhas = [t["turma"] for t in (self.banco.turmas() or [])]
        with self.trava:
            self.turmas_sujas.update(minhas)

    # -- turma publicada pelo app do professor: quem cria vira o dono ------------------
    def _processar_turma(self, payload, recebido_em, topico):
        """Turma retida (presenca.turma.v1) assinada pelo celular que a criou. Se ele
        entrou com uma conta de professor e a turma ainda nao tem dono, ela vai para
        essa conta: so o dono (e o administrador) ve nomes e manda comandos. Thread propria."""
        if not payload:
            return                                       # turma apagada do broker
        codigo = topico.rsplit("/", 1)[-1]
        try:
            with self.trava:
                try:
                    _, chave, dado = abrir_envelope(topico, payload.decode("utf-8"))
                except UnicodeDecodeError:
                    raise Recusa("não é texto")
                motivo = self._validar(dado, ("presenca.turma.v1",))
                if motivo:
                    raise Recusa("FORA DO CONTRATO", motivo)
                if dado["codigo"] != codigo:
                    raise Recusa("TÓPICO TROCADO", f"turma {dado['codigo']} no tópico de {codigo}")
        except Recusa as r:
            with self.trava:
                self._recusar(r, topico, recebido_em)
            return
        aparelho = identidade_da_chave(chave)[0]
        conta = self._conta_do_aparelho(aparelho)
        if conta is None or conta.get("admin"):
            return                    # quem nao entrou com conta nao vira dono (o administrador ve todas)
        donos = self.banco.professores_da_turma(codigo)
        if donos is None:
            with self.trava:
                self._aviso_linha(AMARELO, "! TURMA", f"{codigo}: banco fora; vai para a conta na próxima publicação")
            return
        if donos == [] and self.contas.vincular(conta, codigo) is None:
            with self.trava:
                self.turmas_sujas.add(codigo)
                self._aviso_linha(VERDE, "+ TURMA", f"{codigo} ({dado['nome']}) agora é da conta {conta['email']}")

    # -- eliminacao pedida pelo PROPRIO aluno (LGPD art. 18, VI) ------------------
    def _processar_apagar(self, payload, recebido_em, topico):
        """Roda numa thread propria: esquecer_aluno pega a trava sozinho."""
        with self.trava:
            try:
                dado, _ = self._abrir_do_aluno(topico, payload, ("presenca.apagar.v1",), contato=False)
                if topico.rsplit("/", 1)[-1] != dado["aluno"]:
                    raise Recusa("IDENTIDADE TROCADA", f"pedido de {dado['aluno']} no tópico de outro aluno")
                self._conferir_frescor(dado["aluno"], dado["emMs"])
            except Recusa as r:
                self._recusar(r, topico, recebido_em)
                return
        aluno = dado["aluno"]
        n = self.esquecer_aluno(aluno)
        msg = {"eventType": "presenca.apagar.feito.v1", "aluno": aluno, "ok": n is not None}
        msg.update({"linhas": n} if n is not None else {"motivo": "banco fora do ar; peça de novo em instantes"})
        self._publicar(f"{self.topico('lgpd')}/{aluno}/feito", msg, qos=1)
        with self.trava:
            self._aviso_linha(MAGENTA, "- LGPD", f"{aluno} pediu e teve os dados apagados" if n is not None
                              else f"{aluno} pediu a eliminação, mas o banco está fora")

    def esquecer_aluno(self, aluno):
        """LGPD art. 18, VI: apaga o aluno de TODO lugar onde o servidor o guarda:
        banco (uma transacao so), memoria, recebidos.log, e os retidos no broker
        (cadastro e estado); o relatorio das turmas dele e republicado sem ele.
        Le/apaga no banco SEM a trava (pode demorar). Devolve as linhas apagadas ou None."""
        turmas = self.banco.turmas_do_aluno(aluno) or []
        n = self.banco.apagar_aluno(aluno)
        if n is None:
            return None
        with self.trava:
            s = self.sessoes.pop(aluno, None)
            if s is not None and s.turma:
                turmas.append(s.turma)
            self.ultimo_contato.pop(aluno, None)
            self.chaves_vistas.pop(aluno, None)
            self.silenciosos.discard(aluno)
            self.bateria.pop(aluno, None)
            self.ao_vivo.pop(aluno, None)
            self.nomes.pop(aluno, None)
            self.turmas_sujas.update(t for t in turmas if t)
            n["recebidos.log"] = self._apagar_do_log(aluno)
        if self.cliente is not None:
            for nome in ("cadastro", "estado"):
                self.cliente.publish(f"{self.topico(nome)}/{aluno}", b"", qos=1, retain=True)
        return n

    # -- intervalo do professor (PAUSA_PROGRAMADA) ----------------------------------
    def _agenda_parede(self, s):
        """O intervalo da agenda desta sessao, em relogio de parede."""
        if s.inicio is None or s.offset_parede is None:
            return []
        return [[s.inicio + a + s.offset_parede, s.inicio + b + s.offset_parede]
                for a, b in self.p.pausas_da_agenda()]

    def _pausas_parede(self, s):
        manual = self.pausas.get((s.turma, s.aula_id))
        return self._agenda_parede(s) if manual is None else manual

    def _pausas_da_sessao(self, s):
        """As pausas para calcular(): segundos desde o inicio da aula. None = agenda."""
        manual = self.pausas.get((s.turma, s.aula_id))
        if manual is None or s.inicio is None or s.offset_parede is None:
            return None
        base = s.inicio + s.offset_parede
        return [(a - base, None if b is None else b - base) for a, b in manual]

    def _fim_da_pausa_ms(self, s, agora=None):
        agora = agora or time.time()
        for a, b in self._pausas_parede(s):
            if a <= agora and (b is None or agora < b):
                return None if b is None else int(b * 1000)
        return None

    def _abertas_da_turma(self, turma):
        return [s for s in self.sessoes.values() if s.turma == turma and not s.encerrada
                and s.inicio is not None and s.offset_parede is not None]

    def situacao_pausa(self, turma):
        """Para o painel e o app: ha aula aberta? esta em intervalo? quando e o da agenda?"""
        with self.trava:
            abertas = self._abertas_da_turma(turma)
            if not abertas:
                return {"turma": turma, "aulaAberta": False, "emPausa": False}
            s, agora = abertas[0], time.time()
            pausas = self._pausas_parede(s)
            aberta = next((p for p in pausas if p[0] <= agora and (p[1] is None or agora < p[1])), None)
            agenda = self._agenda_parede(s)
            return {"turma": turma, "aulaAberta": True, "emPausa": aberta is not None,
                    "pausaDesdeMs": None if aberta is None else int(aberta[0] * 1000),
                    "pausaAteMs": None if aberta is None or aberta[1] is None else int(aberta[1] * 1000),
                    "manual": (s.turma, s.aula_id) in self.pausas,
                    "agenda": [[int(a * 1000), int(b * 1000)] for a, b in agenda],
                    "margemVoltaS": self.p.margem_volta, "alunos": len(abertas)}

    def pausar(self, turma, iniciar, quem="professor"):
        """Botao do professor: iniciar=True abre um intervalo agora; False retoma a
        aula. A primeira vez que o professor mexe, a agenda daquela aula vira
        manual: o que da agenda ja comecou fica, o que ainda nao comecou sai
        (o professor adiantou o intervalo). Devolve a situacao ou None (sem aula)."""
        with self.trava:
            abertas = self._abertas_da_turma(turma)
            if not abertas:
                return None
            agora = time.time()
            for aula_id in {s.aula_id for s in abertas}:
                chave = (turma, aula_id)
                if chave not in self.pausas:
                    ref = next(s for s in abertas if s.aula_id == aula_id)
                    self.pausas[chave] = [[a, None if b > agora else b]
                                          for a, b in self._agenda_parede(ref) if a <= agora]
                lista = self.pausas[chave]
                aberta = bool(lista) and lista[-1][1] is None
                if iniciar and not aberta:
                    lista.append([agora, None])
                elif not iniciar and aberta:
                    lista[-1][1] = agora
            for s in abertas:
                self._recalcular(s)
            self._aviso_linha(CIANO, "‖ INTERVALO" if iniciar else "▶ AULA",
                              f"turma {turma}: {quem} {'iniciou o intervalo' if iniciar else 'retomou a aula'}")
        sit = self.situacao_pausa(turma)
        # retido: o app do professor ve na hora se a turma esta em intervalo
        self._publicar(f"{self.topico('pausa')}/{turma}/estado", sit, qos=1, retain=True)
        return sit

    def _recalcular(self, s):
        """Refaz a sessao sem heartbeat novo (o professor mexeu no intervalo) e avisa o celular."""
        if not s.log:
            return
        r = calcular([(e["t"], e["classe"]) for e in s.log], self.p, inicio=s.inicio,
                     pausas=self._pausas_da_sessao(s),
                     ate=time.time() - s.offset_parede - s.inicio)
        s.ultimo_resultado = r
        self._publicar_estado(s.aluno, r, None, None, None, self._fim_da_pausa_ms(s))
        self.banco.salvar_sessao(s.para_banco(self.cfg.get("entity_id"), self.p))
        if s.turma:
            self.turmas_sujas.add(s.turma)

    def _conferir_frescor(self, aluno, emitido_ms):
        """Pedido que muda algo: recente (VALIDADE_PEDIDO_S) e atendido uma vez so.
        Chamar com a trava."""
        idade = abs(agora_ms() - int(emitido_ms)) / 1000
        if idade > VALIDADE_PEDIDO_S:
            raise Recusa("PEDIDO VENCIDO", f"emitido há {idade:.0f} s (limite {VALIDADE_PEDIDO_S} s): "
                                           f"repetição de um pedido antigo ou relógio do celular errado")
        if (aluno, emitido_ms) in self.pedidos_vistos:
            raise Recusa("REPETIDA", "este pedido assinado já foi atendido")
        self.pedidos_vistos.append((aluno, emitido_ms))

    def _conta_do_aparelho(self, aluno):
        """A conta de professor que entrou neste aparelho: da memoria ou, depois de
        reiniciar o servidor, do banco (SESSAO_APP_H). Sem a trava: le o banco."""
        with self.trava:
            conta = self.professores_app.get(aluno)
        if conta is not None:
            return conta
        linha = self.banco.aparelho_professor(aluno, SESSAO_APP_H)
        conta = self.contas.conta(linha["email"]) if linha else None
        if conta is not None:
            with self.trava:
                self.professores_app[aluno] = conta
                self.chaves_professores[aluno] = linha["chave_publica"]
        return conta

    def _processar_pausa_do_app(self, payload, recebido_em, topico):
        """O botao do app do professor: assinado pelo aparelho que entrou com a conta.
        Roda numa thread propria (a conta e as turmas dela podem vir do banco)."""
        try:
            with self.trava:
                dado, _ = self._abrir_do_aluno(topico, payload, ("presenca.pausa.v1",), contato=False)
                turma = topico.rsplit("/", 1)[-1]
                if dado["turma"] != turma:
                    raise Recusa("TÓPICO TROCADO", f"pausa da turma {dado['turma']} no tópico de {turma}")
                self._conferir_frescor(dado["aluno"], dado["emitidoEmMs"])
            conta = self._conta_do_aparelho(dado["aluno"])
            if conta is None or not self.contas.pode_ver(conta, turma):
                raise Recusa("SEM PERMISSÃO", f"{dado['aluno']} não é professor da turma {turma}")
        except Recusa as r:
            with self.trava:
                self._recusar(r, topico, recebido_em)
            return
        self.pausar(turma, dado["acao"] == "iniciar", conta["email"])

    def mapa_ao_vivo(self, turmas=None):
        """Retrato para o mapa do painel: a sala, as ancoras e cada celular ouvido
        nos ultimos `mapa_some_s` segundos. turmas=None (administrador) = todos."""
        agora = time.time()
        some = self.cfg.get("mapa_some_s", 60)
        silencio = self.cfg.get("silencio_s", 6)
        with self.trava:
            ancoras = [{"id": i, "x": x, "y": y, "muda": i in self.ancoras_mudas,
                        "ouvidaHaS": None if i not in self.ancora_ouvida
                        else round(agora - self.ancora_ouvida[i], 1)}
                       for i, (x, y) in self.sala.ancoras.items()]
            alunos = []
            for aluno, v in self.ao_vivo.items():
                ha = agora - v["em"]
                if ha > some or (turmas is not None and v["turma"] not in turmas):
                    continue
                s = self.sessoes.get(aluno)
                r = s.ultimo_resultado if s is not None else None
                pos, metodo = mapa.estimar(self.sala, v["rssi"], aluno)
                alunos.append({
                    "aluno": aluno, "nome": self.nomes.get(aluno), "turma": v["turma"],
                    "regiao": v["regiao"], "rssi": v["rssi"],
                    "distancias": {i: round(mapa.distancia(self.sala, x), 2)
                                   for i, x in v["rssi"].items() if x is not None},
                    "pos": None if pos is None else [round(pos[0], 2), round(pos[1], 2)],
                    "metodo": metodo, "haS": round(ha, 1), "silencioso": ha > silencio,
                    "estado": None if r is None or s.encerrada else r.estado,
                    "percentual": None if r is None else round(min(100.0, r.percentual(self.p)), 1),
                })
        alunos.sort(key=lambda a: (a["nome"] or a["aluno"]).lower())
        return {"agoraMs": int(agora * 1000), "intervaloHeartbeatS": self.cfg.get("intervalo_heartbeat_s", 1),
                "sala": {"id": self.cfg.get("entity_id"), "poligono": self.sala.poligono,
                         "raioDentroM": self.cfg["sala"].get("raio_dentro_m", 1.0),
                         "rssi1m": self.sala.rssi_1m, "expoente": self.sala.expoente},
                "ancoras": ancoras, "alunos": alunos}

    def _apagar_do_log(self, aluno):
        """Reescreve recebidos.log sem as linhas do aluno. Devolve quantas saíram."""
        caminho = self.log.name
        self.log.close()
        try:
            with open(caminho, encoding="utf-8") as f:
                linhas = f.readlines()
            ficam = [l for l in linhas if aluno not in l]
            with open(caminho, "w", encoding="utf-8") as f:
                f.writelines(ficam)
            return len(linhas) - len(ficam)
        finally:
            self.log = open(caminho, "a", encoding="utf-8")

    # -- atuador (Marco 4) ---------------------------------------------------
    def enviar_comando(self, aluno, tipo, texto=None, validade_s=60):
        """Manda uma operacao ao celular. Devolve o comandoId ou None."""
        s = self.sessoes.get(aluno)
        if s is None or not s.turma:
            self._aviso_linha(AMARELO, "! COMANDO", f"{aluno} não está em nenhuma aula agora")
            return None
        msg = {"eventType": "presenca.comando.v1", "comandoId": "srv-" + secrets.token_hex(4),
               "aluno": aluno, "turma": s.turma, "tipo": tipo,
               "texto": (texto or TEXTO_COMANDO[tipo])[:200], "emitidoEmMs": agora_ms(),
               "validadeS": validade_s}
        topico = f"{self.topico('comando')}/{aluno}"
        self.cliente.publish(topico, envelopar(self.chave, "servidor", topico, msg), qos=1)
        self.comandos[msg["comandoId"]] = {**msg, "enviadoEm": time.time()}
        self.banco.comando({**msg, "de": "servidor"})
        self._aviso_linha(MAGENTA, "→ COMANDO", f"{tipo} para {aluno}: \"{msg['texto']}\" ({msg['comandoId']})")
        return msg["comandoId"]

    def _registrar_comando_do_admin(self, payload, topico):
        """O professor tambem manda comandos, direto do app. Aqui so se registra."""
        try:
            de, chave, dado = abrir_envelope(topico, payload.decode("utf-8"))
        except (Recusa, UnicodeDecodeError):
            return
        if chave == publica_hex(self.chave) or self._validar(dado, ("presenca.comando.v1",)):
            return                                  # o proprio servidor, ou lixo
        self.banco.comando({**dado, "de": "admin"})
        self._aviso_linha(MAGENTA, "→ COMANDO", f"o professor mandou {dado['tipo']} para {dado['aluno']}")

    def _processar_confirmacao(self, payload, recebido_em, topico):
        try:
            dado, _ = self._abrir_do_aluno(topico, payload, ("presenca.comando.ack.v1",))
        except Recusa as r:
            self._recusar(r, topico, recebido_em)
            return
        self.banco.confirmacao(dado["comandoId"], dado["resultado"])
        c = self.comandos.get(dado["comandoId"])
        demora = f" em {num(time.time() - c['enviadoEm'])} s" if c else ""
        cor = VERDE if dado["resultado"] in ("executado", "respondido") else VERMELHO
        self._aviso_linha(cor, "✓ CONFIRMOU" if cor == VERDE else "x NÃO EXECUTOU",
                          f"{dado['aluno']}: {dado['resultado']}{demora}"
                          + (f" — {dado['detalhe']}" if dado.get("detalhe") else ""))

    # -- retorno ao aparelho -------------------------------------------------
    def _publicar(self, topico, msg, qos=0, retain=False):
        if self.cliente is not None:
            self.cliente.publish(topico, envelopar(self.chave, "servidor", topico, msg), qos=qos, retain=retain)

    def _publicar_estado(self, aluno, r, classe, pos, dentro_pol, fim_pausa_ms=None):
        self.seq_estado += 1
        msg = {
            "eventType": "presenca.estado.v1",
            "estadoId": f"srv-204#{self.seq_estado}",
            "aluno": aluno,
            "entityId": self.cfg.get("entity_id", "sala-204"),
            "estado": r.estado,
            "acumuladoS": round(r.acumulado_s, 1),
            "provisorioS": round(r.provisorio_s, 1),
            "percentual": round(min(100.0, r.percentual(self.p)), 1),
            "orcamentoRestanteS": round(r.orcamento_restante_s, 1),
            "tempoAulaS": round(r.agora, 1),
            "classe": classe,
            "posicao": None if pos is None else [round(pos[0], 1), round(pos[1], 1)],
            "dentroPoligono": dentro_pol,
            "encerrada": r.encerrada,
            "emitidoEmMs": agora_ms(),
        }
        if classe is None:
            del msg["classe"]
        if r.margem_restante_s:
            msg["margemRestanteS"] = round(r.margem_restante_s, 1)
        if r.estado == PAUSA and fim_pausa_ms is not None:
            msg["pausaAteMs"] = fim_pausa_ms
        self._publicar(f"{self.topico('estado')}/{aluno}", msg, qos=0, retain=True)

    def _publicar_avisos(self, aluno, r, s):
        for aviso in r.avisos:
            if aviso.tipo in s.avisos_enviados:
                continue
            s.avisos_enviados.add(aviso.tipo)
            texto = texto_aviso(aviso, r, self.p)
            msg = {
                "eventType": "presenca.aviso.v1",
                "avisoId": f"{s.id}#{aviso.tipo}",
                "aluno": aluno,
                "tipo": aviso.tipo,
                "texto": texto,
                "percentual": round(min(100.0, r.percentual(self.p)), 1),
                "emitidoEmMs": agora_ms(),
            }
            self._publicar(f"{self.topico('aviso')}/{aluno}", msg, qos=1)
            cor = VERMELHO if aviso.tipo != FIM_DA_AULA else CIANO
            print(f"\n{cor}{NEGRITO}  ┌─ AVISO ENVIADO A {aluno}, aos {num(aviso.em)} s ─────────")
            print(f"  │ {texto}")
            print(f"  └──────────────────────────────────────────────────{RESET}\n")

    # -- relatorio -----------------------------------------------------------
    def montar_relatorio(self, turma):
        linhas = self.banco.sessoes_da_turma(turma)
        if linhas is None:                         # banco fora: tenta depois
            return None
        sensores = self.banco.resumo_sensores([l["id"] for l in linhas])
        return relatorio.montar(turma, linhas, sensores, agora_ms())

    def _publicar_relatorios(self):
        """Le o banco: NUNCA chamar segurando self.trava (banco lento = mensagens paradas)."""
        with self.trava:
            turmas, self.turmas_sujas = self.turmas_sujas, set()
            aparelhos = [(a, c, self.chaves_professores.get(a)) for a, c in self.professores_app.items()]
        for turma in turmas:
            rel = self.montar_relatorio(turma)
            if rel is None:                        # banco fora: tenta no proximo ciclo
                with self.trava:
                    self.turmas_sujas.add(turma)
                continue
            if turma not in self.relatorio_claro_limpo and self.cliente is not None:
                # versoes anteriores publicavam o relatorio (com nomes) em texto claro aqui
                self.cliente.publish(f"{self.topico('relatorio')}/{turma}", b"", qos=1, retain=True)
                self.relatorio_claro_limpo.add(turma)
            # Com nomes e matriculas: vai SELADO, um por celular de professor dono da turma.
            texto = json.dumps(rel, ensure_ascii=False, default=str).encode("utf-8")
            for aparelho, conta, chave in aparelhos:
                if not chave or not self.contas.pode_ver(conta, turma):
                    continue
                self._publicar(f"{self.topico('relatorio')}/{turma}/{aparelho}", {
                    "eventType": "presenca.relatorio.selado.v1", "turma": turma, "aparelho": aparelho,
                    "emitidoEmMs": agora_ms(), "selo": selar(chave, texto)}, qos=1, retain=True)

    # -- vigia: silencio, ancora muda, banco, relatorio ----------------------
    def _inicio_da_aula(self, aula_id, t, offset):
        """Inicio da AULA na linha do tempo da sessao. O id da aula traz o
        horario de inicio ("demo-<ms>" ou "AAAA-MM-DD-HHMM"); quem chega
        atrasado comeca a contar dali, FORA. Sem relogio de parede (primeira
        mensagem veio da fila) ou com id sem horario: o primeiro heartbeat."""
        ms = inicio_da_aula_ms(aula_id)
        if ms is None or offset is None:
            return t
        ini = ms / 1000.0 - offset
        return ini if t - self.p.duracao_aula <= ini <= t else t

    def _fechar_sessao(self, s, motivo):
        """Fecha no fim da aula a sessao de quem parou de mandar (app fechado,
        bateria, rede): o resultado vira presente/falta em vez de ficar
        'em andamento' para sempre."""
        if s.encerrada or not s.log or s.inicio is None:
            return
        r = calcular([(e["t"], e["classe"]) for e in s.log], self.p, inicio=s.inicio,
                     fechar_em=s.inicio + self.p.duracao_aula,
                     silencio_s=self.cfg.get("validade_heartbeat_s", 10),
                     pausas=self._pausas_da_sessao(s))
        s.ultimo_resultado, s.encerrada = r, True
        self.banco.salvar_sessao(s.para_banco(self.cfg.get("entity_id"), self.p))
        if s.turma:
            self.turmas_sujas.add(s.turma)
        self._aviso_linha(CIANO, "■ AULA FECHADA",
                          f"{s.aluno}: {motivo}; fechada no fim da aula com "
                          f"{r.percentual(self.p):.0f} % ({'presente' if r.aprovado(self.p) else 'falta'})")

    def _fechar_vencidas(self, agora):
        folga = self.cfg.get("fechar_apos_s", 10)
        for s in list(self.sessoes.values()):
            if s.encerrada or s.inicio is None or s.offset_parede is None:
                continue
            if agora - s.offset_parede > s.inicio + self.p.duracao_aula + folga:
                self._fechar_sessao(s, "a aula acabou e o celular não mandou o fim")

    def _vigiar(self):
        limite = self.cfg.get("silencio_s", 15)
        ultimo_relatorio = 0.0
        while not self.parar.wait(1):
            with self.trava:
                agora = time.time()
                self._fechar_vencidas(agora)
                for aluno, t in self.ultimo_contato.items():
                    s = self.sessoes.get(aluno)
                    if (aluno in self.silenciosos or s is None or s.encerrada
                            or agora - t <= limite):
                        continue
                    self.silenciosos.add(aluno)
                    nivel, carregando = self.bateria.get(aluno, (None, False))
                    if nivel is not None and nivel <= self.cfg.get("bateria_baixa", 0.05) and not carregando:
                        motivo = f"provável BATERIA (a última leitura era {round(nivel * 100)} %)"
                    else:
                        motivo = "rede, app fechado ou celular desligado (motivo desconhecido)"
                    self._aviso_linha(MAGENTA, "… SILÊNCIO",
                                      f"{aluno}: nada chega há {limite} s — {motivo}; "
                                      f"nada é decidido sem mensagem")
                # Ancora que ninguem mais ouve, enquanto os celulares seguem falando
                ativos = [a for a, t in self.ultimo_contato.items() if agora - t < 10]
                for ancora, t in self.ancora_ouvida.items():
                    if ativos and ancora not in self.ancoras_mudas and agora - t > limite:
                        self.ancoras_mudas.add(ancora)
                        self._aviso_linha(VERMELHO, "! ÂNCORA MUDA",
                                          f"{ancora}: nenhum celular a ouve há {limite} s "
                                          f"(desligada ou sem energia?). Os celulares ficam 'fora'.")
                self.banco.tentar_esvaziar()
            # Fora da trava: montar o relatorio le o banco, e o banco pode estar travado.
            if time.time() - ultimo_relatorio >= self.cfg.get("relatorio_a_cada_s", 5):
                ultimo_relatorio = time.time()
                self._publicar_relatorios()

    # -- saida ---------------------------------------------------------------
    def _aviso_banco(self, texto):
        print(f"  {AMARELO}{'! BANCO':<15}{RESET} {texto}")

    def _aviso_linha(self, cor, rotulo, texto):
        print(f"  {cor}{rotulo:<15}{RESET} {texto}")

    def _mostrar(self, dado, t, classe, pos, r, mudou, s):
        if self.quieto:
            return
        onde = ONDE.get(classe, classe)
        if dado.get("state") == "FORA_ALCANCE" and all(a["rssi"] is None for a in dado["ancoras"]):
            onde = "sem sinal"
        if r.estado == "AUSENCIA_TOLERADA":
            situacao = f"SAIU - restam {num(r.orcamento_restante_s)} s"
        elif r.estado == "FORA":
            situacao = "FORA - não conta"
        else:
            situacao = r.estado
        cor = COR_ESTADO.get(r.estado, RESET)
        if len(self.sessoes) > 1:
            print(f"{CINZA}{s.aluno}{RESET}", end=" ")
        print(f"{CINZA}{num(t) + ' s':>8}  {'nº ' + str(dado['sequence']):<10}{RESET}{onde:<14}"
              f"{cor}{situacao:<24}{RESET}{num(r.acumulado_s)} s")
        if mudou and r.transicoes:
            tt, de, para, porque = r.transicoes[-1]
            print(f"{cor}{NEGRITO}  >>> {num(tt)} s: {MUDANCA.get(porque, porque)}{RESET}")

    def _gravar(self, dado, recebido_em, classificacao, derivado, s):
        self.log.write(json.dumps({
            "recebidoEm": recebido_em.isoformat(),
            "sessao": s.id,
            "classificacao": classificacao,
            "derivado": derivado,
            "evento": dado,
        }, ensure_ascii=False) + "\n")
        self.log.flush()
        melhor = [a["rssi"] for a in dado["ancoras"] if a["rssi"] is not None]
        self.banco.evento({
            "recebido_em": recebido_em, "sessao": s.id, "aluno": dado["aluno"],
            "turma": dado.get("turma"), "event_id": dado["eventId"], "boot_id": dado["bootId"],
            "sequencia": dado["sequence"], "classificacao": classificacao,
            "t_linha": derivado["t_linha"] if derivado else None,
            "classe": derivado["classe"] if derivado else None,
            "estado": derivado["estado"] if derivado else None,
            "regiao": dado.get("state"), "rssi": max(melhor) if melhor else None,
            "bufferizado": bool(dado.get("bufferizado")), "carga": dado,
        })

    def _cabecalho_sessao(self):
        p = self.p
        quem = f" · aluno {self.sessao.aluno}" if self.sessao.aluno else ""
        print(f"\n{CIANO}{NEGRITO}── AULA {self.sessao.id}{quem} COMEÇOU ──────────────────────────────{RESET}")
        print(f"{CINZA}  dura {num(p.duracao_aula, 0)} s · pode sair por até {num(p.orcamento, 0)} s no total · "
              f"avisos aos {num(p.aviso_1, 0)} s e {num(p.aviso_2, 0)} s fora")
        if p.escala_ausencia and p.escala_ausencia != p.escala:
            print(f"  (na demonstração, 1 s = {num(p.escala, 0)} s de aula; fora da sala, 1 s = "
                  f"{num(p.escala_ausencia, 0)} s, para dar tempo de andar até a porta e voltar)")
        else:
            print(f"  (na demonstração, 1 s = {num(p.escala, 0)} s de uma aula de verdade)")
        print(f"\n{'tempo':>8}  {'mensagem':<10}{'onde':<14}{'situação':<24}tempo que contou{RESET}")

    def painel(self, final=False, s=None):
        s = s or self.sessao
        r = s.ultimo_resultado
        c = s.contagem
        p = self.p
        titulo = "RESULTADO FINAL DA AULA" if final else "RESUMO DA AULA"
        quem = f" · {s.aluno}" if s.aluno else ""
        print(f"\n{CIANO}{NEGRITO}  ══ {titulo} {s.id}{quem} ══════════════════════════{RESET}{CIANO}")
        if r:
            situacao = {"PRESENTE": "PRESENTE", "AUSENCIA_TOLERADA": "FORA, ainda na tolerância",
                        "FORA": "FORA, sem contar"}.get(r.estado, r.estado)
            print(f"  Situação:          {situacao}")
            print(f"  Tempo de aula:     {num(r.agora)} s de {num(p.duracao_aula, 0)} s")
            print(f"  Tempo que contou:  {num(r.acumulado_s)} s  = {num(r.percentual(p), 0)} % da aula")
            print(f"     dentro da sala: {num(r.presenca_s)} s")
            print(f"     saídas perdoadas: {num(r.ausencia_creditada_s)} s")
            if r.provisorio_s > 0.05:
                print(f"     ainda em aberto: {num(r.provisorio_s)} s (pode entrar ou sair da conta)")
            print(f"  Tolerância usada:  {num(r.ausencia_usada_s)} s de {num(p.orcamento, 0)} s")
            if final:
                ok = r.aprovado(p)
                print(f"  {NEGRITO}Resultado:         {'APROVADO' if ok else 'REPROVADO'} nesta aula "
                      f"(precisa de {num(p.presenca_minima * 100, 0)} %){RESET}{CIANO}")
            if r.transicoes:
                print("  O que aconteceu:")
                for tt, de, para, porque in r.transicoes:
                    print(f"     {num(tt):>5} s  {MUDANCA.get(porque, porque)}")
        print(f"  Mensagens:  recebidas: {c['aceitos']} · repetidas: {c['duplicados']} · "
              f"fora de ordem: {c['fora_de_ordem']}")
        print(f"              perdidas: {c['perdidos']} · atrasadas: {c['atrasados']} · "
              f"inválidas: {c['invalidos']}")
        print(f"  Segurança:  recusadas nesta aula: {c['recusados']}"
              + (" · desde que ligou: " + ", ".join(f"{m} {n}" for m, n in self.recusas.items())
                 if self.recusas else ""))
        fila = len(self.banco.fila)
        print(f"  Banco:      {'gravando' if self.banco.online else 'FORA DO AR'}"
              + (f" · {fila} gravação(ões) esperando" if fila else "")
              + (" · aula RECUPERADA do banco depois de reiniciar" if s.recuperada else ""))
        print(f"  ══════════════════════════════════════════════════{RESET}\n")

    def mostrar_relatorios(self):
        turmas = {s.turma for s in self.sessoes.values() if s.turma}
        if not turmas:
            print(f"{CINZA}Nenhuma turma com aula ainda.{RESET}")
        for turma in sorted(turmas):
            rel = self.montar_relatorio(turma)
            if rel is None:
                print(f"{AMARELO}Banco fora do ar: relatório indisponível.{RESET}")
                continue
            print(f"\n{CIANO}{NEGRITO}  ══ RELATÓRIO DA TURMA {turma} ══{RESET}")
            for a in rel["aulas"][:3]:
                print(f"{CIANO}  aula {a['aulaId']}{' (em andamento)' if a['emAndamento'] else ''}{RESET}")
                for x in a["alunos"]:
                    nome = x["nome"] or x["aluno"]
                    res = "…" if x["aprovado"] is None else ("presente" if x["aprovado"] else "falta")
                    parado = " · celular PARADO a aula toda" if x["celularParado"] else ""
                    print(f"    {nome:<24} {num(x['percentual'], 0):>4} %  {res}{parado}")

    # -- terminal ------------------------------------------------------------
    def _laco_teclado(self):
        for linha in sys.stdin:
            partes = linha.strip().split(maxsplit=3)
            t = partes[0].lower() if partes else ""
            if t == "q":
                self.parar.set()
                break
            with self.trava:
                if t == "p":
                    self.painel()
                elif t == "r":
                    self.mostrar_relatorios()
                elif t == "b":
                    for e in self.banco.estatisticas() or []:
                        print(f"  {e['tabela']:<10} {e['pedacos']} pedaço(s) · {e['tamanho']}")
                    print(f"  fila: {len(self.banco.fila)} · descartadas: {self.banco.descartados}")
                elif t == "c" and len(partes) >= 3 and partes[2] in TIPOS_COMANDO:
                    alvos = ([a for a, s in self.sessoes.items() if not s.encerrada]
                             if partes[1] == "todos" else [partes[1]])
                    for a in alvos:
                        self.enviar_comando(a, partes[2], partes[3] if len(partes) > 3 else None)
                elif t == "n":
                    self.sessoes = {}
                    self.sessao = Sessao()
                    self._cabecalho_sessao()
                elif t:
                    print(f"{CINZA}Teclas: p resumo · r relatório · c <aluno|todos> <vibrar|chamar|lanterna> "
                          f"[texto] · b banco · n aula nova · q sair (sempre com Enter){RESET}")

    def executar(self):
        print(f"\n{CIANO}{NEGRITO}══ Presença · Marco 4 · servidor de permanência ══{RESET}")
        print(f"{CINZA}Teclas: p resumo · r relatório · c <aluno|todos> <vibrar|chamar|lanterna> "
              f"· b banco · n aula nova · q sair (sempre com Enter){RESET}")
        if self.cfg.get("api", {}).get("ligada", True):
            from api import iniciar_api
            iniciar_api(self, self.cfg.get("api", {}))
        self.cliente.connect_async(self.segredos["broker"], self.porta, 60)
        self.cliente.loop_start()
        threading.Thread(target=self._laco_teclado, daemon=True).start()
        threading.Thread(target=self._vigiar, daemon=True).start()
        try:
            while not self.parar.wait(3600):
                pass
        except KeyboardInterrupt:
            pass
        finally:
            self.parar.set()
            self.cliente.loop_stop()
            self.cliente.disconnect()
            self.painel()
            self.log.close()


if __name__ == "__main__":
    Servidor(carregar_config()).executar()
