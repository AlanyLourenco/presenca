"""
Painel web do professor (api.py): autenticacao e autorizacao.

Sobe o servidor HTTP de verdade numa porta livre, com o servidor de presenca
em memoria, e confere que:
  - sem login, a API recusa (401) e a pagina manda para /entrar;
  - senha errada nao abre sessao;
  - com login, o professor le o relatorio e manda o comando ao celular;
  - a senha (Bearer) tambem vale para scripts.
"""

import http.client
import json
import threading
from http.server import ThreadingHTTPServer
from urllib.parse import urlencode

import pytest

import api
from test_marco4 import ALUNO_A, TURMA, BancoMemoria, enviar, hb, novo_servidor  # noqa: F401

SENHA = "senha-de-teste-123"


@pytest.fixture
def painel(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    for i in range(1, 4):
        enviar(s, hb(i))
    acesso = api.Acesso({"usuario": "professor", "senha": SENHA})
    http_srv = ThreadingHTTPServer(("127.0.0.1", 0), api.criar_manipulador(s, acesso))
    threading.Thread(target=http_srv.serve_forever, daemon=True).start()
    yield s, http_srv.server_address[1]
    http_srv.shutdown()


def pedir(porta, metodo, caminho, corpo=None, cabecalhos=None):
    c = http.client.HTTPConnection("127.0.0.1", porta, timeout=20)   # folga: cada senha errada espera de propósito, e o PC pode estar ocupado
    c.request(metodo, caminho, body=corpo, headers=cabecalhos or {})
    r = c.getresponse()
    dados = r.read()
    return r.status, dict(r.getheaders()), dados


def entrar(porta, senha=SENHA):
    st, cab, _ = pedir(porta, "POST", "/entrar", urlencode({"usuario": "professor", "senha": senha}),
                       {"Content-Type": "application/x-www-form-urlencoded"})
    cookie = cab.get("Set-Cookie", "").split(";")[0]
    return st, cab.get("Location"), cookie


def test_sem_login_a_api_recusa_e_a_pagina_manda_entrar(painel):
    _, porta = painel
    assert pedir(porta, "GET", f"/api/turmas/{TURMA}/relatorio")[0] == 401
    st, cab, _ = pedir(porta, "GET", "/")
    assert st == 303 and cab["Location"] == "/entrar"
    assert pedir(porta, "GET", "/entrar")[0] == 200
    assert pedir(porta, "GET", "/api/saude")[0] == 200          # saude e publica


def test_operacao_fora_da_permissao_e_recusada(painel):
    """Comando ao celular e apagamento LGPD exigem o professor autenticado."""
    s, porta = painel
    corpo = json.dumps({"tipo": "vibrar"})
    assert pedir(porta, "POST", f"/api/alunos/{ALUNO_A}/comando", corpo,
                 {"Content-Type": "application/json"})[0] == 401
    assert pedir(porta, "DELETE", f"/api/alunos/{ALUNO_A}")[0] == 401
    assert ALUNO_A in s.sessoes                                  # nada foi apagado
    assert not any("/comando/" in t for t, _, _ in s.cliente.publicados)


def test_senha_errada_nao_abre_sessao(painel):
    _, porta = painel
    st, destino, cookie = entrar(porta, "errada")
    assert st == 303 and destino.startswith("/entrar?erro") and not cookie


def test_cinco_erros_seguidos_bloqueiam_por_um_minuto(painel):
    _, porta = painel
    for _ in range(5):
        entrar(porta, "errada")
    _, destino, cookie = entrar(porta)                           # ate a senha certa espera
    assert destino == "/entrar?erro=espera" and not cookie


def test_com_login_le_o_relatorio_e_manda_o_comando(painel):
    s, porta = painel
    st, destino, cookie = entrar(porta)
    assert st == 303 and destino == "/" and cookie.startswith(api.COOKIE + "=")
    st, _, dados = pedir(porta, "GET", f"/api/turmas/{TURMA}/relatorio", cabecalhos={"Cookie": cookie})
    assert st == 200 and json.loads(dados)["turma"] == TURMA
    st, _, dados = pedir(porta, "GET", "/", cabecalhos={"Cookie": cookie})
    assert st == 200 and b"painel do professor" in dados
    st, _, dados = pedir(porta, "POST", f"/api/alunos/{ALUNO_A}/comando", json.dumps({"tipo": "chamar"}),
                         {"Content-Type": "application/json", "Cookie": cookie})
    assert st == 202 and json.loads(dados)["comandoId"]
    assert any(t.endswith(f"/comando/{ALUNO_A}") for t, _, _ in s.cliente.publicados)


def test_sair_encerra_a_sessao(painel):
    _, porta = painel
    _, _, cookie = entrar(porta)
    pedir(porta, "POST", "/sair", cabecalhos={"Cookie": cookie})
    assert pedir(porta, "GET", "/api/turmas", cabecalhos={"Cookie": cookie})[0] == 401


def test_script_entra_com_a_senha_no_cabecalho(painel):
    _, porta = painel
    assert pedir(porta, "GET", "/api/turmas", cabecalhos={"Authorization": f"Bearer {SENHA}"})[0] == 200
    assert pedir(porta, "GET", "/api/turmas", cabecalhos={"Authorization": "Bearer chute"})[0] == 401
