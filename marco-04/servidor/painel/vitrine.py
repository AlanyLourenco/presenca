"""Vitrine do painel web: serve index.html e entrar.html com DADOS DE EXEMPLO.

Serve só para ver e revisar o visual, sem broker, sem banco e sem senha:

    python servidor/painel/vitrine.py        ->  http://127.0.0.1:8091/  (e /entrar)

O painel de verdade é o do servidor (api.py, porta 8090).
"""
import json
import math
import os
import random
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
PORTA = 8091
AGORA = int(time.time() * 1000)
ISO = time.strftime("%Y-%m-%dT%H:%M:%S")


def aluno(tok, nome, mat, estado, pct, aprovado, **extra):
    base = {"aluno": tok, "nome": nome, "matricula": mat, "estado": estado, "percentual": pct, "aprovado": aprovado,
            "dentroS": round(pct * 1.2), "mensagens": 24, "celularParado": False, "rotacao": 0.04, "bateria": 0.82,
            "pressaoHpa": 912.4, "andarDiferente": False, "passos": 0, "andou": False, "cadenciaMax": None,
            "campoUt": 41.7, "campoDiferente": False, "luzLux": 214, "noEscuro": False}
    base.update(extra)
    return base


DADOS = {
    "/api/saude": {"banco": "online", "broker": True, "filaBanco": 0, "ancoras": ["anc-pc-1", "anc-pc-2"],
                   "ancorasMudas": [], "silenciosos": [], "sessoesAbertas": 2},
    "/api/turmas": [{"turma": "K7QM2P", "aulas": 6, "alunos": 2, "ultima": ISO},
                    {"turma": "B4DX9Q", "aulas": 3, "alunos": 1, "ultima": ISO}],
    "/api/turmas/K7QM2P/relatorio": {"aulas": [
        {"aulaId": f"demo-{AGORA - 60000}", "inicioMs": AGORA - 60000, "emAndamento": True, "alunos": [
            aluno("tok-10ba682c", "Alany Gabrielly", "202105018", "PRESENTE", 86, None),
            aluno("tok-5e21c0d4", "Celular simulado", None, "AUSENCIA_TOLERADA", 61, None, celularParado=True,
                  bateria=0.12, passos=38, andou=True, cadenciaMax=96, noEscuro=True, luzLux=2),
        ]},
        {"aulaId": f"demo-{AGORA - 172800000}", "inicioMs": AGORA - 172800000, "emAndamento": False, "alunos": [
            aluno("tok-10ba682c", "Alany Gabrielly", "202105018", "PRESENTE", 96, True),
            aluno("tok-5e21c0d4", "Celular simulado", None, "FORA", 58, False, andarDiferente=True, pressaoHpa=911.9),
        ]},
    ]},
    "/api/turmas/B4DX9Q/relatorio": {"aulas": [
        {"aulaId": f"demo-{AGORA - 86400000}", "inicioMs": AGORA - 86400000, "emAndamento": False, "alunos": [
            aluno("tok-10ba682c", "Alany Gabrielly", "202105018", "PRESENTE", 100, True)]}]},
    "/api/alunos/tok-10ba682c/historico": [
        {"turma": "K7QM2P", "aula_id": f"demo-{AGORA}", "aberta_em": ISO, "estado": "PRESENTE", "percentual": 86, "aprovado": None},
        {"turma": "K7QM2P", "aula_id": f"demo-{AGORA - 172800000}", "aberta_em": ISO, "estado": "PRESENTE", "percentual": 96, "aprovado": True},
    ],
    "/api/seguranca": {
        "recusasDesdeQueLigou": {"assinatura inválida": 3, "token vencido": 1},
        "recusas": [{"recebido_em": ISO, "motivo": "assinatura inválida", "detalhe": "heartbeat com chave de outro aparelho"},
                    {"recebido_em": ISO, "motivo": "token vencido", "detalhe": "anc-pc-1, janela 149675200 (replay)"}],
        "comandos": [{"enviado_em": ISO, "aluno": "tok-10ba682c", "tipo": "vibrar", "de": "professor", "resultado": "executado"},
                     {"enviado_em": ISO, "aluno": "tok-5e21c0d4", "tipo": "chamar", "de": "professor", "resultado": None}],
    },
    "/api/eu": {"nome": "Marcos Andrade", "email": "marcos@ufg.br", "admin": False, "turmas": ["B4DX9Q", "K7QM2P"]},
    "/api/banco": [{"tabela": "eventos", "pedacos": 4, "tamanho": "1,2 MB"},
                   {"tabela": "sensores", "pedacos": 4, "tamanho": "860 kB"}],
}


# --- Mapa ao vivo: tres celulares andando, RSSI tirado do modelo de perda de percurso
sys.path.insert(0, os.path.dirname(AQUI))
import mapa                                            # noqa: E402
from permanencia import Sala                           # noqa: E402

with open(os.path.join(os.path.dirname(AQUI), "config.exemplo.json"), encoding="utf-8") as _f:
    _CFG = json.load(_f)
SALA = Sala.de_config(_CFG)
CAMINHOS = [   # (pseudonimo, nome, estado, funcao t -> (x, y) em metros)
    ("tok-10ba682c", "Alany Gabrielly", "PRESENTE", lambda t: (0.3 + 0.4 * math.cos(t / 6), 0.35 * math.sin(t / 6))),
    ("tok-5e21c0d4", "Celular simulado", "PRESENTE", lambda t: (1.5 + 1.6 * math.sin(t / 9), 0.4 + 0.2 * math.cos(t / 4))),
    ("tok-77aa01f3", "Bruno Lima", "AUSENCIA_TOLERADA", lambda t: (3.3 + 2.4 * (0.5 + 0.5 * math.sin(t / 11)), -0.6)),
]


PAUSA = {"em": None}    # vitrine: o botao de intervalo so liga e desliga


def situacao_pausa(turma):
    agora = int(time.time() * 1000)
    if turma != "K7QM2P":
        return {"turma": turma, "aulaAberta": False, "emPausa": False}
    return {"turma": turma, "aulaAberta": True, "emPausa": PAUSA["em"] is not None, "pausaDesdeMs": PAUSA["em"],
            "pausaAteMs": None, "manual": PAUSA["em"] is not None, "agenda": [[agora + 40000, agora + 52000]],
            "margemVoltaS": 6.0, "alunos": 2}


def ao_vivo():
    agora = time.time()
    alunos = []
    for tok, nome, estado, caminho in CAMINHOS:
        x, y = caminho(agora)
        rssi = {}
        for a, (ax, ay) in SALA.ancoras.items():
            d = max(0.2, math.hypot(x - ax, y - ay))
            r = SALA.rssi_1m - 10 * SALA.expoente * math.log10(d) + random.gauss(0, 1.2)
            rssi[a] = None if r < -100 else round(r)
        pos, metodo = mapa.estimar(SALA, rssi, tok)
        alunos.append({"aluno": tok, "nome": nome, "turma": "K7QM2P", "regiao": "DENTRO_ALCANCE", "rssi": rssi,
                       "distancias": {a: round(mapa.distancia(SALA, r), 2) for a, r in rssi.items() if r is not None},
                       "pos": None if pos is None else [round(pos[0], 2), round(pos[1], 2)], "metodo": metodo,
                       "haS": 0.4, "silencioso": False, "estado": estado, "percentual": 72.0})
    return {"agoraMs": int(agora * 1000), "intervaloHeartbeatS": 1,
            "sala": {"id": "sala-pc", "poligono": SALA.poligono, "raioDentroM": 1.0,
                     "rssi1m": SALA.rssi_1m, "expoente": SALA.expoente},
            "ancoras": [{"id": a, "x": x, "y": y, "muda": False, "ouvidaHaS": 0.5} for a, (x, y) in SALA.ancoras.items()],
            "alunos": alunos}


class Manipulador(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _enviar(self, codigo, corpo, tipo):
        dados = corpo if isinstance(corpo, bytes) else corpo.encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(dados)))
        self.send_header("Cache-Control", "no-store")      # mudou o HTML, aparece no recarregar
        self.end_headers()
        self.wfile.write(dados)

    def _pagina(self, nome):
        with open(os.path.join(AQUI, nome), "rb") as f:
            self._enviar(200, f.read(), "text/html; charset=utf-8")

    def do_GET(self):
        caminho = self.path.split("?")[0]
        if caminho in ("/", "/index.html"):
            return self._pagina("index.html")
        if caminho == "/entrar":
            return self._pagina("entrar.html")
        if caminho == "/criar-conta":
            return self._pagina("criar-conta.html")
        if caminho.endswith("/pausa"):
            return self._enviar(200, json.dumps(situacao_pausa(caminho.split("/")[3])), "application/json")
        if caminho == "/api/ao-vivo":
            return self._enviar(200, json.dumps(ao_vivo(), ensure_ascii=False), "application/json; charset=utf-8")
        if caminho in DADOS:
            return self._enviar(200, json.dumps(DADOS[caminho], ensure_ascii=False), "application/json; charset=utf-8")
        if caminho.endswith("/historico"):
            return self._enviar(200, "[]", "application/json")
        self._enviar(404, json.dumps({"erro": "não existe na vitrine"}), "application/json")

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0) or 0)
        corpo = self.rfile.read(n).decode() if n else ""
        if self.path.startswith("/api/conta/turmas"):
            from urllib.parse import parse_qs
            c = (parse_qs(corpo).get("turma", [""])[0]).upper()
            if c and c not in DADOS["/api/eu"]["turmas"]:
                DADOS["/api/eu"]["turmas"].append(c)
            return self._enviar(200, json.dumps({"turmas": DADOS["/api/eu"]["turmas"]}), "application/json")
        if self.path.endswith("/pausa"):
            PAUSA["em"] = int(time.time() * 1000) if '"iniciar"' in corpo else None
            return self._enviar(200, json.dumps(situacao_pausa(self.path.split("/")[3])), "application/json")
        if self.path.startswith("/api/conta/senha"):
            return self._enviar(200, json.dumps({"ok": True}), "application/json")
        if self.path.startswith(("/entrar", "/sair", "/criar-conta")):
            self.send_response(303)
            self.send_header("Location", "/entrar" if self.path.startswith("/sair") else "/")
            self.end_headers()
            return
        self._enviar(200, json.dumps({"comandoId": "cmd-vitrine"}), "application/json")

    def do_DELETE(self):
        if self.path.startswith("/api/conta/turmas/"):
            c = self.path.rsplit("/", 1)[-1]
            if c in DADOS["/api/eu"]["turmas"]:
                DADOS["/api/eu"]["turmas"].remove(c)
            return self._enviar(200, json.dumps({"turmas": DADOS["/api/eu"]["turmas"]}), "application/json")
        self._enviar(200, json.dumps({"linhas": {"eventos": 12, "sensores": 9}}), "application/json")


if __name__ == "__main__":
    print(f"Vitrine do painel: http://127.0.0.1:{PORTA}/  (entrada: /entrar)")
    ThreadingHTTPServer(("127.0.0.1", PORTA), Manipulador).serve_forever()
