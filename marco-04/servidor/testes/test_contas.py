"""
Contas de professor (contas.py), login do app por desafio e eliminacao pedida
pelo proprio aluno. Tudo em memoria, sem broker.

Confere que:
  - a senha nunca e guardada (so scrypt com sal) e o e-mail e unico;
  - o login do app por desafio aceita a prova certa, recusa a errada, nao
    deixa reusar o desafio e nao revela se o e-mail existe;
  - cada professor ve so as proprias turmas no painel; o administrador ve todas;
  - o aluno apaga os proprios dados pelo app, e ninguem apaga os de outro;
  - pedido assinado que muda algo (intervalo, eliminacao) so vale recente e uma vez;
  - o login do professor no app sobrevive ao reinicio do servidor.
"""

import http.client
import io
import json
import threading
import time
from contextlib import redirect_stdout
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer
from urllib.parse import urlencode

import pytest

import api
import contas as ct
import seguranca as seg
from test_marco4 import (ALUNO_A, ALUNO_B, CHAVE_A, CHAVE_B, CHAVES, TURMA, BancoMemoria,  # noqa: F401
                         enviar, hb, novo_servidor)

SENHA = "senha-forte-123"
ADMIN = {"usuario": "professor", "senha": "senha-do-admin-1"}


@pytest.fixture
def contas():
    return ct.Contas(BancoMemoria(lambda *_: None), ADMIN)


# -- contas.py ------------------------------------------------------------------
def test_criar_conta_guarda_so_o_resumo_e_email_e_unico(contas):
    conta, erro = contas.criar("Ana Souza", "Ana@UFG.br", SENHA)
    assert erro is None and conta == {"email": "ana@ufg.br", "nome": "Ana Souza", "admin": False}
    reg = contas.banco.professores["ana@ufg.br"]
    assert SENHA not in json.dumps(reg) and reg["hash"] == ct.resumo(SENHA, reg["sal"])
    assert contas.criar("Outra", "ana@ufg.br", SENHA) == (None, "Já existe uma conta com esse e-mail.")
    assert contas.criar("Bia", "bia@ufg.br", "curta")[0] is None
    assert contas.criar("Bia", "nao-e-email", SENHA)[0] is None


def test_entrar_com_senha(contas):
    contas.criar("Ana", "ana@ufg.br", SENHA)
    assert contas.conferir("ANA@ufg.br", SENHA)["email"] == "ana@ufg.br"
    assert contas.conferir("ana@ufg.br", "errada") is None
    assert contas.conferir("ninguem@ufg.br", SENHA) is None
    assert contas.conferir("professor", ADMIN["senha"])["admin"] is True


def test_trocar_senha(contas):
    conta, _ = contas.criar("Ana", "ana@ufg.br", SENHA)
    assert contas.trocar_senha(conta, "errada", "nova-senha-1") == "A senha atual não confere."
    assert contas.trocar_senha(conta, SENHA, "nova-senha-1") is None
    assert contas.conferir("ana@ufg.br", "nova-senha-1") and not contas.conferir("ana@ufg.br", SENHA)


def test_desafio_prova_certa_entra_e_nao_pode_ser_reusada(contas):
    contas.criar("Ana", "ana@ufg.br", SENHA)
    d = contas.desafio("ab" * 8, "ana@ufg.br", ALUNO_A)
    p = ct.prova(ct.resumo(SENHA, d["sal"]), d["nonce"])
    conta, motivo = contas.conferir_prova("ab" * 8, ALUNO_A, p)
    assert motivo is None and conta["nome"] == "Ana"
    assert contas.conferir_prova("ab" * 8, ALUNO_A, p) == (None, "pedido vencido; tente de novo")


def test_desafio_recusa_senha_errada_e_outro_aparelho(contas):
    contas.criar("Ana", "ana@ufg.br", SENHA)
    d = contas.desafio("cd" * 8, "ana@ufg.br", ALUNO_A)
    errada = ct.prova(ct.resumo("chute-chute", d["sal"]), d["nonce"])
    assert contas.conferir_prova("cd" * 8, ALUNO_A, errada)[0] is None
    d = contas.desafio("ef" * 8, "ana@ufg.br", ALUNO_A)
    certa = ct.prova(ct.resumo(SENHA, d["sal"]), d["nonce"])
    assert contas.conferir_prova("ef" * 8, ALUNO_B, certa) == (None, "prova de outro aparelho")


def test_desafio_nao_revela_se_o_email_existe(contas):
    a = contas.desafio("01" * 8, "ninguem@ufg.br", ALUNO_A)
    b = contas.desafio("02" * 8, "ninguem@ufg.br", ALUNO_A)
    assert a["sal"] == b["sal"] and len(a["sal"]) == 32       # sal falso, mas estavel
    assert contas.conferir_prova("01" * 8, ALUNO_A, "0" * 64)[1] == "e-mail ou senha não conferem"


def test_cinco_erros_fazem_esperar(contas):
    contas.criar("Ana", "ana@ufg.br", SENHA)
    for _ in range(5):
        contas.conferir("ana@ufg.br", "errada")
    assert contas.conferir("ana@ufg.br", SENHA) is None


def test_cada_professor_ve_so_as_suas_turmas(contas):
    ana, _ = contas.criar("Ana", "ana@ufg.br", SENHA)
    contas.vincular(ana, "K7QM2P")
    assert contas.pode_ver(ana, "K7QM2P") and not contas.pode_ver(ana, "B4DX9Q")
    assert contas.turmas({"admin": True}) is None                # administrador ve todas
    contas.desvincular(ana, "K7QM2P")
    assert contas.turmas(ana) == []


# -- servidor: login do app pelo broker -------------------------------------------
def _agora_ms():
    return int(time.time() * 1000)


def _mandar(s, metodo, nome_topico, dado, chave=CHAVE_A):
    topico = s.topico(nome_topico[0]) + nome_topico[1]
    de = seg.identidade_da_chave(seg.publica_hex(chave))[0]
    carga = seg.envelopar(chave, de, topico, dado).encode()
    with redirect_stdout(io.StringIO()):
        getattr(s, metodo)(carga, datetime.now(timezone.utc), topico)


def test_app_entra_com_a_conta_sem_a_senha_passar_pelo_broker(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    s.contas.criar("Ana", "ana@ufg.br", SENHA)
    pid = "1a2b3c4d5e6f7a8b"
    _mandar(s, "_processar_conta", ("conta", "/pedido"),
            {"eventType": "presenca.conta.pedido.v1", "aluno": ALUNO_A, "pedidoId": pid,
             "email": "ana@ufg.br", "emMs": 1})
    topico, desafio, _ = s.cliente.publicados[-1]
    assert topico.endswith(f"/conta/resposta/{pid}") and desafio["eventType"] == "presenca.conta.desafio.v1"
    p = ct.prova(ct.resumo(SENHA, desafio["sal"]), desafio["nonce"])
    _mandar(s, "_processar_conta", ("conta", "/prova"),
            {"eventType": "presenca.conta.prova.v1", "aluno": ALUNO_A, "pedidoId": pid, "prova": p, "emMs": 2})
    _, resultado, _ = s.cliente.publicados[-1]
    assert resultado["ok"] is True and resultado["nome"] == "Ana"
    assert not any(SENHA in json.dumps(d) for _, d, _ in s.cliente.publicados if d)


def test_pedido_de_conta_fora_do_contrato_e_recusado(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    _mandar(s, "_processar_conta", ("conta", "/pedido"),
            {"eventType": "presenca.conta.pedido.v1", "aluno": ALUNO_A, "pedidoId": "curto", "email": "x"})
    assert s.recusas.get("FORA DO CONTRATO") == 1 and not s.cliente.publicados


# -- servidor: conta criada pelo APP (resumo cifrado para o servidor) ----------------
def _cifrar(s, resumo_hex):
    """O mesmo que app/src/lib/cifra-conta.ts, do lado X25519 (o teste cruzado com o
    TypeScript esta em app/src/lib/cifra-conta.test.ts)."""
    import hashlib
    import hmac as hm
    from cryptography.hazmat.primitives import serialization as ser
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey
    semente = s.chave.private_bytes(ser.Encoding.Raw, ser.PrivateFormat.Raw, ser.NoEncryption())
    pub_srv = X25519PrivateKey.from_private_bytes(hashlib.sha512(semente).digest()[:32]).public_key()
    e = X25519PrivateKey.generate()
    efemera = e.public_key().public_bytes(ser.Encoding.Raw, ser.PublicFormat.Raw)
    k = hashlib.sha256(b"presenca-conta-v1" + e.exchange(pub_srv) + efemera).digest()
    fluxo = hm.new(k, b"cifra", hashlib.sha256).digest()
    cifra = bytes(a ^ b for a, b in zip(bytes.fromhex(resumo_hex), fluxo))
    etiqueta = hm.new(k, b"etiqueta" + efemera + cifra, hashlib.sha256).digest()
    return {"efemera": efemera.hex(), "cifra": cifra.hex(), "etiqueta": etiqueta.hex()}


def _pedido_criar(s, email="bia@ufg.br", alterar=False):
    sal = "ab" * 16
    c = _cifrar(s, ct.resumo(SENHA, sal))
    if alterar:
        c["cifra"] = ("0" if c["cifra"][0] != "0" else "1") + c["cifra"][1:]
    return {"eventType": "presenca.conta.criar.v1", "aluno": ALUNO_A, "pedidoId": "9f8e7d6c5b4a3921",
            "nome": "Bia Lima", "email": email, "sal": sal, "emMs": 1, **c}


def test_professor_cria_a_conta_pelo_app_e_ja_entra(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    _mandar(s, "_processar_conta", ("conta", "/criar"), _pedido_criar(s))
    _, resultado, _ = s.cliente.publicados[-1]
    assert resultado["ok"] is True and resultado["email"] == "bia@ufg.br"
    assert s.professores_app[ALUNO_A]["email"] == "bia@ufg.br"
    assert s.contas.conferir("bia@ufg.br", SENHA)["nome"] == "Bia Lima"     # entra no painel com a senha
    _mandar(s, "_processar_conta", ("conta", "/criar"), _pedido_criar(s))
    assert s.cliente.publicados[-1][1]["motivo"] == "Já existe uma conta com esse e-mail."


def test_conta_com_resumo_alterado_no_caminho_e_recusada(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    _mandar(s, "_processar_conta", ("conta", "/criar"), _pedido_criar(s, alterar=True))
    assert s.cliente.publicados[-1][1]["ok"] is False
    assert s.recusas.get("CIFRA INVÁLIDA") == 1 and "bia@ufg.br" not in s.contas.banco.professores


# -- servidor: eliminacao pedida pelo aluno ------------------------------------------
def test_aluno_apaga_os_proprios_dados_pelo_app(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    for i in range(1, 4):
        enviar(s, hb(i))
    assert ALUNO_A in s.sessoes
    _mandar(s, "_processar_apagar", ("lgpd", f"/{ALUNO_A}"), {"eventType": "presenca.apagar.v1",
                                                               "aluno": ALUNO_A, "emMs": _agora_ms()})
    assert ALUNO_A not in s.sessoes and not s.banco.historico_aluno(ALUNO_A)
    topico, feito, _ = [x for x in s.cliente.publicados if x[1]][-1]
    assert topico.endswith(f"/lgpd/{ALUNO_A}/feito") and feito["ok"] is True


def test_ninguem_apaga_os_dados_de_outro_aluno(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    for i in range(1, 4):
        enviar(s, hb(i))
    # B assina um pedido dizendo ser A, no topico de A
    _mandar(s, "_processar_apagar", ("lgpd", f"/{ALUNO_A}"),
            {"eventType": "presenca.apagar.v1", "aluno": ALUNO_A, "emMs": _agora_ms()}, chave=CHAVE_B)
    assert ALUNO_A in s.sessoes and s.recusas.get("IDENTIDADE TROCADA") == 1


def test_pedido_de_apagar_antigo_ou_repetido_e_recusado(tmp_path):
    """Um pedido assinado capturado no broker nao pode ser reenviado depois:
    apagaria os dados que o aluno cadastrou de novo."""
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    for i in range(1, 4):
        enviar(s, hb(i))
    antigo = {"eventType": "presenca.apagar.v1", "aluno": ALUNO_A, "emMs": _agora_ms() - 10 * 60_000}
    _mandar(s, "_processar_apagar", ("lgpd", f"/{ALUNO_A}"), antigo)
    assert ALUNO_A in s.sessoes and s.recusas.get("PEDIDO VENCIDO") == 1
    pedido = {"eventType": "presenca.apagar.v1", "aluno": ALUNO_A, "emMs": _agora_ms()}
    _mandar(s, "_processar_apagar", ("lgpd", f"/{ALUNO_A}"), pedido)
    assert ALUNO_A not in s.sessoes
    for i in range(4, 7):                    # o aluno volta a usar o app
        enviar(s, hb(i))
    _mandar(s, "_processar_apagar", ("lgpd", f"/{ALUNO_A}"), pedido)      # o mesmo, reenviado
    assert ALUNO_A in s.sessoes and s.recusas.get("REPETIDA") == 1


# -- servidor: botao de intervalo do app do professor ------------------------------------
def _entrar_no_app(s, aluno, chave, email="ana@ufg.br"):
    pid = "5a6b7c8d9e0f1a2b"
    _mandar(s, "_processar_conta", ("conta", "/pedido"),
            {"eventType": "presenca.conta.pedido.v1", "aluno": aluno, "pedidoId": pid,
             "email": email, "emMs": _agora_ms()}, chave=chave)
    desafio = s.cliente.publicados[-1][1]
    p = ct.prova(ct.resumo(SENHA, desafio["sal"]), desafio["nonce"])
    _mandar(s, "_processar_conta", ("conta", "/prova"),
            {"eventType": "presenca.conta.prova.v1", "aluno": aluno, "pedidoId": pid, "prova": p,
             "emMs": _agora_ms()}, chave=chave)
    assert s.cliente.publicados[-1][1]["ok"] is True


def _pausa(acao, aluno=ALUNO_B, em=None):
    return {"eventType": "presenca.pausa.v1", "aluno": aluno, "turma": TURMA, "acao": acao,
            "emitidoEmMs": em if em is not None else _agora_ms()}


def test_professor_pausa_pelo_app_mesmo_depois_de_reiniciar_o_servidor(tmp_path):
    banco = BancoMemoria(lambda *_: None)
    s = novo_servidor(tmp_path, banco)
    ana, _ = s.contas.criar("Ana", "ana@ufg.br", SENHA)
    s.contas.vincular(ana, TURMA)
    _entrar_no_app(s, ALUNO_B, CHAVE_B)              # o celular do professor (chave B)
    s2 = novo_servidor(tmp_path, banco)              # o servidor reiniciou: memoria vazia
    for i in range(1, 4):
        enviar(s2, hb(i))                            # um aluno em aula
    _mandar(s2, "_processar_pausa_do_app", ("pausa", f"/{TURMA}"), _pausa("iniciar"), chave=CHAVE_B)
    assert s2.situacao_pausa(TURMA)["emPausa"] is True and not s2.recusas


def test_pausa_repetida_antiga_ou_de_quem_nao_e_professor_e_recusada(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    ana, _ = s.contas.criar("Ana", "ana@ufg.br", SENHA)
    s.contas.vincular(ana, TURMA)
    _entrar_no_app(s, ALUNO_B, CHAVE_B)
    for i in range(1, 4):
        enviar(s, hb(i))
    _mandar(s, "_processar_pausa_do_app", ("pausa", f"/{TURMA}"),
            _pausa("iniciar", em=_agora_ms() - 10 * 60_000), chave=CHAVE_B)
    assert s.recusas.get("PEDIDO VENCIDO") == 1 and s.situacao_pausa(TURMA)["emPausa"] is False
    iniciar = _pausa("iniciar")
    _mandar(s, "_processar_pausa_do_app", ("pausa", f"/{TURMA}"), iniciar, chave=CHAVE_B)
    _mandar(s, "_processar_pausa_do_app", ("pausa", f"/{TURMA}"), _pausa("retomar", em=iniciar["emitidoEmMs"] + 1),
            chave=CHAVE_B)
    assert s.situacao_pausa(TURMA)["emPausa"] is False
    _mandar(s, "_processar_pausa_do_app", ("pausa", f"/{TURMA}"), iniciar, chave=CHAVE_B)   # reenviado
    assert s.recusas.get("REPETIDA") == 1 and s.situacao_pausa(TURMA)["emPausa"] is False
    _mandar(s, "_processar_pausa_do_app", ("pausa", f"/{TURMA}"), _pausa("iniciar", aluno=ALUNO_A))  # o aluno
    assert s.recusas.get("SEM PERMISSÃO") == 1 and s.situacao_pausa(TURMA)["emPausa"] is False


# -- turma criada no app: quem cria vira o dono ------------------------------------------
def _turma(codigo=TURMA):
    return {"eventType": "presenca.turma.v1", "codigo": codigo, "nome": "Sistemas Ubíquos", "sala": "sala-pc",
            "periodos": [], "aulaAgora": None, "publicadoEmMs": _agora_ms()}


def test_turma_criada_no_app_vai_para_a_conta_de_quem_criou_e_ninguem_toma(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    ana, _ = s.contas.criar("Ana", "ana@ufg.br", SENHA)
    bia, _ = s.contas.criar("Bia", "bia@ufg.br", SENHA)
    _mandar(s, "_processar_turma", ("turma", f"/{TURMA}"), _turma())             # celular A sem conta
    assert s.contas.turmas(ana) == [] and s.contas.turmas(bia) == []
    _entrar_no_app(s, ALUNO_B, CHAVE_B, "bia@ufg.br")
    _mandar(s, "_processar_turma", ("turma", f"/{TURMA}"), _turma(), chave=CHAVE_B)
    assert s.contas.turmas(bia) == [TURMA]
    # o codigo e publico (os alunos recebem por QR): saber o codigo nao da a turma
    assert s.contas.vincular(ana, TURMA) == "Esta turma já está na conta de outro professor. Peça ao administrador."
    assert not s.contas.pode_ver(ana, TURMA)


def test_turma_com_codigo_trocado_e_recusada(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    _mandar(s, "_processar_turma", ("turma", "/B4DX9Q"), _turma())
    assert s.recusas.get("TÓPICO TROCADO") == 1


# -- painel: criar conta e ver so as suas turmas ---------------------------------------
@pytest.fixture
def painel(tmp_path):
    s = novo_servidor(tmp_path, BancoMemoria(lambda *_: None))
    for i in range(1, 4):
        enviar(s, hb(i))
    acesso = api.Acesso(ADMIN)
    http_srv = ThreadingHTTPServer(("127.0.0.1", 0), api.criar_manipulador(s, acesso))
    threading.Thread(target=http_srv.serve_forever, daemon=True).start()
    yield s, http_srv.server_address[1]
    http_srv.shutdown()


def pedir(porta, metodo, caminho, corpo=None, cabecalhos=None):
    c = http.client.HTTPConnection("127.0.0.1", porta, timeout=20)
    c.request(metodo, caminho, body=corpo, headers=cabecalhos or {})
    r = c.getresponse()
    return r.status, dict(r.getheaders()), r.read()


FORM = {"Content-Type": "application/x-www-form-urlencoded"}


def test_criar_conta_no_painel_abre_sessao_e_comeca_sem_turmas(painel):
    _, porta = painel
    assert pedir(porta, "GET", "/criar-conta")[0] == 200
    st, cab, _ = pedir(porta, "POST", "/criar-conta",
                       urlencode({"nome": "Ana", "email": "ana@ufg.br", "senha": SENHA, "confirma": SENHA}), FORM)
    assert st == 303 and cab["Location"] == "/"
    cookie = {"Cookie": cab["Set-Cookie"].split(";")[0]}
    st, _, dados = pedir(porta, "GET", "/api/eu", cabecalhos=cookie)
    assert st == 200 and json.loads(dados)["nome"] == "Ana"
    assert json.loads(pedir(porta, "GET", "/api/turmas", cabecalhos=cookie)[2]) == []
    assert pedir(porta, "GET", f"/api/turmas/{TURMA}/relatorio", cabecalhos=cookie)[0] == 403
    assert pedir(porta, "POST", f"/api/alunos/{ALUNO_A}/comando", json.dumps({"tipo": "vibrar"}),
                 {"Content-Type": "application/json", **cookie})[0] == 403
    # vincula a turma: agora ve
    st, _, _ = pedir(porta, "POST", "/api/conta/turmas", urlencode({"turma": TURMA}), {**FORM, **cookie})
    assert st == 200
    assert pedir(porta, "GET", f"/api/turmas/{TURMA}/relatorio", cabecalhos=cookie)[0] == 200


def test_seguranca_no_painel_professor_ve_so_os_comandos_das_turmas_dele(painel):
    s, porta = painel
    s.banco.recusa(datetime.now(timezone.utc), "ufg/x/heartbeat", "ASSINATURA INVÁLIDA", f"{ALUNO_A} forjado")
    s.banco.comandos["c1"] = {"comando_id": "c1", "aluno": ALUNO_A, "turma": TURMA, "tipo": "vibrar"}
    s.banco.comandos["c2"] = {"comando_id": "c2", "aluno": ALUNO_B, "turma": "B4DX9Q", "tipo": "chamar"}
    st, cab, _ = pedir(porta, "POST", "/criar-conta",
                       urlencode({"nome": "Ana", "email": "ana@ufg.br", "senha": SENHA, "confirma": SENHA}), FORM)
    cookie = {"Cookie": cab["Set-Cookie"].split(";")[0]}
    pedir(porta, "POST", "/api/conta/turmas", urlencode({"turma": TURMA}), {**FORM, **cookie})
    d = json.loads(pedir(porta, "GET", "/api/seguranca", cabecalhos=cookie)[2])
    # recusas: o professor vê quando e o motivo; o tópico e o detalhe (citam o aluno) só o administrador
    assert [r["motivo"] for r in d["recusas"]] == ["ASSINATURA INVÁLIDA"]
    assert all(r["detalhe"] == "" and "topico" not in r for r in d["recusas"])
    assert [c["comando_id"] for c in d["comandos"]] == ["c1"]   # nada da turma de outro professor


def test_criar_conta_com_senhas_diferentes_volta_com_erro(painel):
    _, porta = painel
    st, cab, _ = pedir(porta, "POST", "/criar-conta",
                       urlencode({"nome": "Ana", "email": "ana@ufg.br", "senha": SENHA, "confirma": "outra-senha"}),
                       FORM)
    assert st == 303 and cab["Location"].startswith("/criar-conta?erro=") and "Set-Cookie" not in cab
