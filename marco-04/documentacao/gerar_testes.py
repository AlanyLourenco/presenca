#!/usr/bin/env python3
"""
Gera documentacao/testes.md a partir da SAIDA REAL dos testes (servidor e app).

    python documentacao/gerar_testes.py

Roda `pytest` (com relatorio JUnit) e `node --test` (relatorio TAP), e escreve uma
linha por teste: arquivo, teste, modulo, requisito e resultado. O requisito de cada
teste ja classificado e mantido do testes.md anterior; teste novo e classificado
pelas palavras do nome (REGRAS abaixo). Rode com o banco ligado (banco/banco.ps1),
senao os 5 testes de PostgreSQL aparecem como "pulado".
"""

import os
import platform
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
SAIDA = os.path.join(AQUI, "testes.md")

MODULO_SERVIDOR = {
    "test_permanencia.py": "servidor/permanencia.py",
    "test_servidor.py": "servidor/servidor.py",
    "test_uma_ancora.py": "servidor/servidor.py, permanencia.py",
    "test_marco4.py": "servidor/servidor.py, banco.py, relatorio.py",
    "test_painel.py": "servidor/api.py, painel/",
    "test_contas.py": "servidor/contas.py, servidor.py, api.py, seguranca.py",
    "test_mapa.py": "servidor/mapa.py",
    "test_pausa.py": "servidor/permanencia.py (intervalo e margem de volta)",
}
POR_ARQUIVO = {"test_mapa.py": "Mapa ao vivo (posição estimada)", "test_pausa.py": "Intervalo da aula",
               "test_permanencia.py": "Regra de permanência (estado e tempo)"}
PADRAO = "Regra de permanência (estado e tempo)"
COBRE_APP = {
    "aparelho.test.ts": "medidor BLE, fila sem rede, heartbeat",
    "assinatura.test.ts": "assinatura Ed25519 e identidade",
    "cifra-conta.test.ts": "cifra do resumo da senha na conta",
    "conta.test.ts": "conta do professor, cadastro cifrado, LGPD",
    "marco4.test.ts": "heartbeat v3, sensores, comandos, relatório, CSV",
    "selo.test.ts": "selo (dados cifrados para uma chave pública)",
    "turma.test.ts": "turma, grade de aulas, calibração",
}
# (palavras no nome do teste, requisito): a primeira que casar vale
REGRAS = [
    (("selad", "selo", "cadastro_v2", "cifr"), "Privacidade: dados pessoais cifrados no broker"),
    (("mapa",), "Mapa ao vivo (posição estimada)"),
    (("apaga", "lgpd", "esquecer"), "LGPD: eliminação"),
    (("conta", "senha", "erros_fazem_esperar", "login", "desafio", "professor", "turma_criada", "codigo_trocado", "seguranca_no_painel"),
     "Contas de professor e autorização"),
    (("pausa", "intervalo"), "Intervalo da aula"),
    (("repetid", "antig", "token", "replay"), "Segurança: token da âncora e repetição"),
    (("assinatura", "forjad", "outro", "identidade"), "Segurança: identidade e assinatura"),
    (("painel", "api", "401", "bloqueio"), "Segurança: autenticação e autorização do painel"),
    (("sensor", "giroscopio", "passos", "barometro", "magnetometro", "bateria"), "Sensores do celular"),
    (("comando", "confirmacao"), "Atuador (comando ao celular)"),
    (("relatorio", "csv"), "Relatório do professor e exportação"),
    (("pg_", "banco"), "Persistência (PostgreSQL real) e falhas do banco"),
    (("reinic", "recuper"), "Recuperação após reinício"),
    (("aula", "sessao"), "Sessão da aula (início, fim, aula nova)"),
]


def anterior():
    """Requisito de cada teste no testes.md atual (para nao reclassificar a mao)."""
    if not os.path.exists(SAIDA):
        return {}
    req = {}
    for linha in open(SAIDA, encoding="utf-8"):
        m = re.match(r"\| `([^`]+)` \| `([^`]+)` \| [^|]+ \| ([^|]+) \| ", linha)
        if m:
            req[m.group(2)] = m.group(3).strip()
    return req


def classificar(arquivo, nome, antes):
    if arquivo in POR_ARQUIVO:
        return POR_ARQUIVO[arquivo]
    if antes.get(nome) not in (None, PADRAO):
        return antes[nome]
    n = nome.lower()
    for palavras, requisito in REGRAS:
        if any(p in n for p in palavras):
            return requisito
    return PADRAO


def rodar_servidor():
    xml = os.path.join(tempfile.mkdtemp(), "junit.xml")
    subprocess.run([sys.executable, "-m", "pytest", "testes", "-q", "-p", "no:cacheprovider",
                    f"--junitxml={xml}"], cwd=os.path.join(RAIZ, "servidor"), check=False)
    casos = []
    for tc in ET.parse(xml).getroot().iter("testcase"):
        arquivo = tc.get("classname", "").split(".")[-1] + ".py"
        if tc.find("skipped") is not None:
            res = "pulado"
        elif tc.find("failure") is not None or tc.find("error") is not None:
            res = "**falhou**"
        else:
            res = "passou"
        casos.append((arquivo, tc.get("name"), res))
    return casos


def rodar_app():
    app = os.path.join(RAIZ, "app")
    arquivos = sorted(f for f in os.listdir(os.path.join(app, "src", "lib")) if f.endswith(".test.ts"))
    casos = []
    for f in arquivos:
        r = subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--test",
                            "--experimental-strip-types", "--test-reporter=tap", f"src/lib/{f}"],
                           cwd=app, capture_output=True, text=True, encoding="utf-8")
        for linha in r.stdout.splitlines():
            m = re.match(r"^(not ok|ok) \d+ - (.+?)(?: # .*)?$", linha)
            if m:
                casos.append((f, m.group(2).strip(), "passou" if m.group(1) == "ok" else "**falhou**"))
    return casos


def main():
    antes = anterior()
    srv, app = rodar_servidor(), rodar_app()
    ok_srv = sum(r == "passou" for *_, r in srv)
    pulados = sum(r == "pulado" for *_, r in srv)
    ok_app = sum(r == "passou" for *_, r in app)
    por_req = {}
    linhas_srv = []
    for arquivo, nome, res in srv:
        req = classificar(arquivo, nome, antes)
        por_req[req] = por_req.get(req, 0) + 1
        linhas_srv.append(f"| `{arquivo}` | `{nome}` | {MODULO_SERVIDOR.get(arquivo, 'servidor/')} | {req} | {res} |")
    linhas_app = [f"| `{f}` | {nome} | {COBRE_APP.get(f, 'app/src/lib')} | {res} |" for f, nome, res in app]

    node = subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip()
    texto = f"""# Testes automatizados — teste, módulo, requisito e resultado

Gerado por `python documentacao/gerar_testes.py` a partir da saída real dos comandos abaixo
(Windows {platform.release()}, Python {platform.python_version()}, Node {node}, PostgreSQL 16 +
TimescaleDB ligado).

```powershell
cd servidor ; python -m pytest testes -v     # servidor: unitários e de funcionalidade
cd ..\\app ; npm test                         # app: unitários (node --test)
```

**Servidor:** {ok_srv} de {len(srv)} passaram{f' ({pulados} pulados: banco desligado)' if pulados else ''}.
**App:** {ok_app} de {len(app)} passaram.

Unitários: regra pura, sem rede (`test_permanencia.py`, testes do app). De funcionalidade /
integração: o servidor inteiro recebendo mensagens assinadas como chegariam do broker
(`test_servidor.py`, `test_uma_ancora.py`, `test_marco4.py`, `test_contas.py`), o painel web por
HTTP de verdade (`test_painel.py`, `test_contas.py`) e o PostgreSQL/TimescaleDB real (`test_pg_*`).

## Resumo por requisito (servidor)

| Requisito | Testes |
|---|---|
""" + "\n".join(f"| {r} | {n} |" for r, n in sorted(por_req.items(), key=lambda x: (-x[1], x[0]))) + """

## Servidor

| Arquivo | Teste | Módulo | Requisito | Resultado |
|---|---|---|---|---|
""" + "\n".join(linhas_srv) + """

## App (`app/src/lib`)

| Arquivo | Teste | Cobre | Resultado |
|---|---|---|---|
""" + "\n".join(linhas_app) + """

## Testes manuais e ao vivo

O que depende do rádio e do Android real não tem teste automatizado e é mostrado no vídeo
(gravado com o celular real): Bluetooth do celular ouvindo as âncoras, segundo plano com a
tela apagada, vibração, lanterna, notificação "Estou aqui" e queda real do servidor e do banco
no meio da aula (`ataques/travar_banco.py`).

Na auditoria final (03/12), pelo broker real: servidor + professor simulado (conta, login por
desafio, turma publicada) + 2 celulares simulados (`ataques/celulares.py`, cadastro cifrado).
O professor abriu o relatório cifrado para o celular dele, com os 2 nomes; um cliente só com a
senha do app, escutando `cadastro/+` e `relatorio/<turma>`, não viu nome nenhum.
"""
    with open(SAIDA, "w", encoding="utf-8") as f:
        f.write(texto)
    print(f"servidor {ok_srv}/{len(srv)} · app {ok_app}/{len(app)} -> {SAIDA}")


if __name__ == "__main__":
    main()
