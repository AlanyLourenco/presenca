"""
Projeto Presenca - Marco 4
PAINEL WEB DO PROFESSOR + API HTTP.

Sobe junto com o servidor, em http://127.0.0.1:8090 (so na propria maquina).
A administracao fica AQUI, separada do aplicativo do aluno: a credencial do
professor ("painel" em segredos.json) mora no servidor e nunca vai para o APK.

Sem login (publico):
    GET    /entrar                             tela de login
    POST   /entrar                             usuario + senha -> cookie de sessao (8 h)
    GET    /api/saude                          banco, broker, fila, sessoes abertas
Com login (cookie de sessao; scripts podem mandar "Authorization: Bearer <senha>"):
    GET    /                                   painel (pagina unica em painel/index.html)
    POST   /sair
    GET    /api/turmas                         turmas com aulas registradas
    GET    /api/turmas/<turma>/relatorio       presenca.relatorio.v1 (JSON)
    GET    /api/turmas/<turma>/relatorio.csv   lista da turma para planilha
    GET    /api/alunos/<aluno>/historico       todas as aulas de um pseudonimo
    GET    /api/seguranca                      recusas e comandos recentes
    GET    /api/banco                          hypertables, pedacos e tamanho
    GET    /api/ao-vivo                        mapa: ancoras, sala e posicao estimada de cada celular
    POST   /api/alunos/<aluno>/comando         {"tipo": "vibrar", "texto": "..."}  (ATUADOR)
    GET    /api/turmas/<turma>/pausa           a aula esta em intervalo? (agenda e botao)
    POST   /api/turmas/<turma>/pausa           {"acao": "iniciar" | "retomar"}  intervalo do professor
    DELETE /api/alunos/<aluno>                 direito de eliminacao (LGPD art. 18)

Sem login, a API responde 401 e as paginas vao para /entrar: operacao fora
da permissao de quem nao se autenticou e recusada (ha teste para isso).
"""

import hmac
import json
import os
import re
import secrets
import threading
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote

import relatorio
from banco import json_seguro
from contas import Contas

TURMA = r"([A-Z0-9]{6})"
ALUNO = r"(tok-[0-9a-f]{8})"
AQUI = os.path.dirname(os.path.abspath(__file__))
PASTA_PAINEL = os.path.join(AQUI, "painel")
SESSAO_S = 8 * 3600
COOKIE = "presenca_painel"


class Acesso:
    """Quem pode usar o painel: as contas de professor (contas.py) e a credencial
    de administrador (segredos.json -> painel). Sessao = token aleatorio no
    cookie HttpOnly, ligado a conta que entrou."""

    def __init__(self, credencial, contas=None):
        self.credencial = credencial or {}
        self.usuario = self.credencial.get("usuario", "professor")
        self.senha = self.credencial.get("senha") or ""
        self.contas = contas            # criar_manipulador completa com as do servidor
        self.sessoes = {}               # token -> (expira, conta)
        self.trava = threading.Lock()
        self.falhas = {}                # ip -> (quantas, desde)

    @property
    def configurado(self):
        return bool(self.senha) and "COLE-AQUI" not in self.senha

    def conferir(self, usuario, senha):
        """Devolve a conta (dict) ou None."""
        return self.contas.conferir(usuario, senha) if self.contas else None

    def bloqueado(self, ip):
        n, desde = self.falhas.get(ip, (0, 0))
        return n >= 5 and time.time() - desde < 60     # 5 erros: 1 minuto de espera

    def errou(self, ip):
        n, desde = self.falhas.get(ip, (0, time.time()))
        self.falhas[ip] = (n + 1, desde if n else time.time())

    def abrir(self, conta, ip=None):
        if ip:
            self.falhas.pop(ip, None)
        token = secrets.token_urlsafe(24)
        with self.trava:
            self.sessoes[token] = (time.time() + SESSAO_S, conta)
        return token

    def fechar(self, token):
        with self.trava:
            self.sessoes.pop(token, None)

    def conta(self, token=None, bearer=None):
        """A conta da sessao (ou da senha Bearer do administrador), ou None."""
        if bearer is not None:
            if self.configurado and hmac.compare_digest(bearer.encode(), self.senha.encode()):
                return {"email": self.usuario, "nome": "Administrador", "admin": True}
            return None
        with self.trava:
            s = self.sessoes.get(token or "")
            if s is None:
                return None
            if s[0] < time.time():
                self.sessoes.pop(token, None)
                return None
            return s[1]

    def valido(self, token=None, bearer=None):
        return self.conta(token, bearer) is not None


def _arquivo(nome):
    with open(os.path.join(PASTA_PAINEL, nome), "rb") as f:
        return f.read()


def criar_manipulador(srv, acesso):
    if acesso.contas is None:
        acesso.contas = Contas(srv.banco, acesso.credencial)   # o servidor passa as dele (iniciar_api)
    contas = acesso.contas

    class Manipulador(BaseHTTPRequestHandler):
        def log_message(self, *args):          # sem poluir o terminal do servidor
            pass

        # -- respostas ---------------------------------------------------------
        def _responder(self, codigo, corpo, tipo="application/json; charset=utf-8", extra=None):
            dados = corpo if isinstance(corpo, bytes) else (
                corpo if isinstance(corpo, str) else json.dumps(json_seguro(corpo), ensure_ascii=False)
            ).encode("utf-8")
            self.send_response(codigo)
            self.send_header("Content-Type", tipo)
            self.send_header("Content-Length", str(len(dados)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(dados)

        def _ir_para(self, destino, extra=None):
            self.send_response(303)
            self.send_header("Location", destino)
            self.send_header("Content-Length", "0")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()

        # -- sessao ------------------------------------------------------------
        def _token(self):
            c = SimpleCookie(self.headers.get("Cookie", ""))
            return c[COOKIE].value if COOKIE in c else None

        def _conta(self):
            auth = self.headers.get("Authorization", "")
            if auth.startswith("Bearer "):
                return acesso.conta(bearer=auth[7:])
            return acesso.conta(token=self._token())

        def _logado(self):
            return self._conta() is not None

        def _formulario(self):
            bruto = self._corpo().decode("utf-8", "replace")
            if self.headers.get("Content-Type", "").startswith("application/json"):
                try:
                    return json.loads(bruto or "{}")
                except ValueError:
                    return {}
            return {k: v[0] for k, v in parse_qs(bruto).items()}

        def _abrir_sessao(self, conta, ip=None):
            token = acesso.abrir(conta, ip)
            return self._ir_para("/", {"Set-Cookie": f"{COOKIE}={token}; HttpOnly; SameSite=Strict; "
                                                     f"Path=/; Max-Age={SESSAO_S}"})

        def _pode_aluno(self, conta, aluno):
            """O aluno tem aula numa turma desta conta? None = banco fora."""
            visiveis = contas.turmas(conta)
            if visiveis is None:
                return True
            dele = srv.banco.turmas_do_aluno(aluno)
            return None if dele is None else bool(set(dele) & set(visiveis))

        def _exigir(self, pagina=False):
            if self._logado():
                return True
            self._corpo()        # le o corpo antes de recusar: senao o Windows aborta a conexao
            if pagina:
                self._ir_para("/entrar")
            else:
                self._responder(401, {"erro": "entre no painel primeiro (sem permissão)"})
            return False

        # -- GET ---------------------------------------------------------------
        def do_GET(self):
            # Leituras do banco SEM a trava do servidor: banco lento nao segura as mensagens.
            caminho = self.path.split("?")[0]
            if caminho == "/entrar":
                return self._responder(200, _arquivo("entrar.html"), "text/html; charset=utf-8")
            if caminho == "/criar-conta":
                return self._responder(200, _arquivo("criar-conta.html"), "text/html; charset=utf-8")
            if caminho == "/api/saude":
                with srv.trava:
                    saude = {
                        "banco": "online" if srv.banco.online else "fora",
                        "filaBanco": len(srv.banco.fila),
                        "broker": bool(srv.cliente and srv.cliente.is_connected()),
                        "sessoesAbertas": sum(not s.encerrada for s in srv.sessoes.values()),
                        "silenciosos": sorted(srv.silenciosos),
                        "ancorasMudas": sorted(srv.ancoras_mudas),
                        "ancoras": sorted(srv.sala.ancoras),
                    }
                return self._responder(200, saude)
            if caminho in ("/", "/index.html"):
                if not self._exigir(pagina=True):
                    return
                return self._responder(200, _arquivo("index.html"), "text/html; charset=utf-8")
            if not self._exigir():
                return
            conta = self._conta()
            if caminho == "/api/eu":
                return self._responder(200, {**conta, "turmas": contas.turmas(conta)})
            if caminho == "/api/turmas":
                t = srv.banco.turmas()
                if t is None:
                    return self._responder(503, {"erro": "banco fora"})
                minhas = contas.turmas(conta)
                if minhas is not None:      # professor: so as dele, inclusive as ainda sem aula
                    com_aula = {x["turma"] for x in t}
                    t = [x for x in t if x["turma"] in minhas] + [
                        {"turma": m, "aulas": 0, "alunos": 0, "ultima": None} for m in minhas if m not in com_aula]
                return self._responder(200, t)
            m = re.fullmatch(rf"/api/turmas/{TURMA}/pausa", caminho)
            if m:
                if not contas.pode_ver(conta, m.group(1)):
                    return self._responder(403, {"erro": "esta turma não está na sua conta"})
                return self._responder(200, srv.situacao_pausa(m.group(1)))
            m = re.fullmatch(rf"/api/turmas/{TURMA}/relatorio(\.csv)?", caminho)
            if m and not contas.pode_ver(conta, m.group(1)):
                return self._responder(403, {"erro": "esta turma não está na sua conta"})
            if m:
                rel = srv.montar_relatorio(m.group(1))
                if rel is None:
                    return self._responder(503, {"erro": "banco fora do ar"})
                if m.group(2):
                    return self._responder(
                        200, ("﻿" + relatorio.csv(rel)).encode("utf-8"), "text/csv; charset=utf-8",
                        {"Content-Disposition": f"attachment; filename=presenca-{m.group(1)}.csv"})
                return self._responder(200, rel)
            m = re.fullmatch(rf"/api/alunos/{ALUNO}/historico", caminho)
            if m:
                pode = self._pode_aluno(conta, m.group(1))
                if not pode:
                    return self._responder(503 if pode is None else 403,
                                           {"erro": "banco fora" if pode is None else "aluno de outra turma"})
                h = srv.banco.historico_aluno(m.group(1))
                minhas = contas.turmas(conta)
                if h and minhas is not None:
                    h = [x for x in h if x.get("turma") in minhas]
                return self._responder(200 if h is not None else 503, h if h is not None else {"erro": "banco fora"})
            if caminho == "/api/seguranca":
                rec, com = srv.banco.recusas_recentes(), srv.banco.comandos_recentes()
                minhas = contas.turmas(conta)
                if minhas is not None:
                    # professor: só os comandos das turmas dele; das recusas vê quando e o motivo,
                    # mas o tópico e o detalhe (podem citar alunos de qualquer turma) ficam com o administrador.
                    rec = [{"recebido_em": r.get("recebido_em"), "motivo": r.get("motivo"), "detalhe": ""}
                           for r in (rec or [])]
                    com = [c for c in (com or []) if c.get("turma") in minhas]
                with srv.trava:
                    contagem = dict(srv.recusas)
                return self._responder(200, {"recusas": rec or [], "comandos": com or [],
                                             "recusasDesdeQueLigou": contagem})
            if caminho == "/api/ao-vivo":
                return self._responder(200, srv.mapa_ao_vivo(contas.turmas(conta)))
            if caminho == "/api/banco":
                return self._responder(200, srv.banco.estatisticas() or [])
            self._responder(404, {"erro": "não encontrado"})

        # -- POST --------------------------------------------------------------
        def _corpo(self):
            n = int(self.headers.get("Content-Length", 0) or 0)
            return self.rfile.read(min(n, 64 * 1024)) if n else b""

        def do_POST(self):
            caminho = self.path.split("?")[0]
            if caminho == "/entrar":
                ip = self.client_address[0]
                dados = self._formulario()      # le o corpo sempre (antes de qualquer resposta)
                if acesso.bloqueado(ip):
                    return self._ir_para("/entrar?erro=espera")
                conta = acesso.conferir(dados.get("usuario", ""), dados.get("senha", ""))
                if conta is None:
                    acesso.errou(ip)
                    return self._ir_para("/entrar?erro=1")
                return self._abrir_sessao(conta, ip)
            if caminho == "/criar-conta":
                dados = self._formulario()
                if dados.get("senha", "") != dados.get("confirma", dados.get("senha", "")):
                    return self._ir_para("/criar-conta?erro=" + quote("As duas senhas não são iguais."))
                conta, motivo = contas.criar(dados.get("nome", ""), dados.get("email", ""), dados.get("senha", ""))
                if conta is None:
                    return self._ir_para("/criar-conta?erro=" + quote(motivo))
                return self._abrir_sessao(conta)
            if caminho == "/sair":
                acesso.fechar(self._token())
                return self._ir_para("/entrar", {"Set-Cookie": f"{COOKIE}=; Path=/; Max-Age=0"})
            if not self._exigir():
                return
            conta = self._conta()
            if caminho == "/api/conta/senha":
                d = self._formulario()
                erro = contas.trocar_senha(conta, d.get("atual", ""), d.get("nova", ""))
                return self._responder(400 if erro else 200, {"erro": erro} if erro else {"ok": True})
            if caminho == "/api/conta/turmas":
                turma = str(self._formulario().get("turma", "")).strip().upper()
                if not re.fullmatch(TURMA, turma):
                    return self._responder(400, {"erro": "O código da turma tem 6 letras e números, como K7QM2P."})
                erro = contas.vincular(conta, turma)
                return self._responder(400 if erro else 200, {"erro": erro} if erro else {"turmas": contas.turmas(conta)})
            m = re.fullmatch(rf"/api/turmas/{TURMA}/pausa", caminho)
            if m:
                acao = str(self._formulario().get("acao", ""))
                if not contas.pode_ver(conta, m.group(1)):
                    return self._responder(403, {"erro": "esta turma não está na sua conta"})
                if acao not in ("iniciar", "retomar"):
                    return self._responder(400, {"erro": "acao deve ser iniciar ou retomar"})
                sit = srv.pausar(m.group(1), acao == "iniciar", conta.get("email", "professor"))
                if sit is None:
                    return self._responder(409, {"erro": "nenhuma aula em andamento nesta turma"})
                return self._responder(200, sit)
            m = re.fullmatch(rf"/api/alunos/{ALUNO}/comando", caminho)
            if not m:
                return self._responder(404, {"erro": "não encontrado"})
            try:
                pedido = json.loads(self._corpo() or b"{}")     # le o corpo antes de qualquer resposta
            except ValueError:
                return self._responder(400, {"erro": "JSON inválido"})
            pode = self._pode_aluno(conta, m.group(1))
            if not pode:
                return self._responder(503 if pode is None else 403,
                                       {"erro": "banco fora" if pode is None else "aluno de outra turma"})
            tipo = pedido.get("tipo", "vibrar")
            if tipo not in ("vibrar", "chamar", "lanterna"):
                return self._responder(400, {"erro": "tipo deve ser vibrar, chamar ou lanterna"})
            with srv.trava:
                cid = srv.enviar_comando(m.group(1), tipo, pedido.get("texto"))
            if cid is None:
                return self._responder(409, {"erro": "aluno sem aula em andamento"})
            self._responder(202, {"comandoId": cid})

        def do_DELETE(self):
            if not self._exigir():
                return
            conta = self._conta()
            m = re.fullmatch(rf"/api/conta/turmas/{TURMA}", self.path)
            if m:
                erro = contas.desvincular(conta, m.group(1))
                return self._responder(400 if erro else 200, {"erro": erro} if erro else {"turmas": contas.turmas(conta)})
            m = re.fullmatch(rf"/api/alunos/{ALUNO}", self.path)
            if not m:
                return self._responder(404, {"erro": "não encontrado"})
            pode = self._pode_aluno(conta, m.group(1))
            if not pode:
                return self._responder(503 if pode is None else 403,
                                       {"erro": "banco fora" if pode is None else "aluno de outra turma"})
            n = srv.esquecer_aluno(m.group(1))
            if n is None:
                return self._responder(503, {"erro": "banco fora do ar"})
            self._responder(200, {"apagado": m.group(1), "linhas": n})

    return Manipulador


def iniciar_api(srv, cfg):
    host = os.environ.get("PRESENCA_API_HOST", cfg.get("host", "127.0.0.1"))
    porta = cfg.get("porta", 8090)
    acesso = Acesso(srv.segredos.get("painel"), getattr(srv, "contas", None))
    try:
        http = ThreadingHTTPServer((host, porta), criar_manipulador(srv, acesso))
    except OSError as e:
        print(f"  API HTTP não subiu na porta {porta}: {e}")
        return None
    threading.Thread(target=http.serve_forever, daemon=True).start()
    endereco = f"http://{'127.0.0.1' if host == '0.0.0.0' else host}:{porta}/"
    print(f"\033[90mPainel do professor e API: {endereco}\033[0m")
    if not acesso.configurado:
        print("\033[33m  ! painel sem senha: rode  python configurar.py  (cria \"painel\" em segredos.json)\033[0m")
    return http
