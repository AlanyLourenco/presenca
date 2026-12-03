"""
Projeto Presenca - Marco 3
SEGURANCA: quem fala, e se a mensagem e de quem diz ser.

Tres camadas, de fora para dentro:

  1. Canal cifrado (TLS) e autenticacao MQTT (usuario e senha por papel) -
     ficam no broker (EMQX Cloud); aqui so se le a credencial (segredos.json).
  2. Identidade do dispositivo - cada aparelho tem um par de chaves Ed25519.
     Toda mensagem vai num envelope assinado (seguranca.envelope.v1). O
     pseudonimo do aluno e DERIVADO da chave publica: ninguem consegue falar
     em nome de tok-1234abcd sem ter a chave privada que gerou esse nome.
  3. Prova de proximidade - o token que a ancora anuncia por Bluetooth e um
     HMAC do relogio com um segredo que so a ancora e o servidor conhecem.
     O celular repassa o token que ouviu; o servidor confere se e o da janela
     atual. Heartbeat inventado em casa nao tem o token certo.

Nada aqui fala com a rede: e tudo funcao pura, testada em testes/.
"""

import hashlib
import hmac
import json
import os
import secrets
import time

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey, Ed25519PublicKey,
)

TIPO_ENVELOPE = "seguranca.envelope.v1"
TOKEN_S = 12                 # a ancora troca o token a cada 12 s (projeto: 10 a 15 s)
TOKEN_BYTES = 4              # cabe no anuncio Bluetooth junto com "PRS1" e o numero
# Ao vivo: a janela atual, a anterior (atraso de rede) e a seguinte (relogio
# do notebook um pouco adiantado). Heartbeat que ficou na fila sem rede chega
# atrasado de verdade: para ele se aceita voltar ATRASO_FILA_JANELAS janelas.
JANELAS_AO_VIVO = 1
ATRASO_FILA_JANELAS = 31      # 31 x 12 s = 6,2 min > 6 min de fila no app (360 heartbeats x 1 s)


# ---------------------------------------------------------------------------
# Segredos locais (nunca vao para o git)
# ---------------------------------------------------------------------------
def carregar_segredos(caminho):
    """Le segredos.json. Sem ele, o servidor nao sobe: nao ha modo inseguro."""
    if not os.path.exists(caminho):
        raise SystemExit(
            f"Falta {caminho}.\n"
            "Copie segredos.exemplo.json para segredos.json e preencha com o "
            "endereço e as senhas do HiveMQ Cloud (ver README do marco-03).")
    with open(caminho, encoding="utf-8") as f:
        return json.load(f)


def chave_do_servidor(caminho):
    """Carrega a chave privada do servidor; cria na primeira vez."""
    if os.path.exists(caminho):
        with open(caminho, "rb") as f:
            return serialization.load_pem_private_key(f.read(), password=None)
    chave = Ed25519PrivateKey.generate()
    with open(caminho, "wb") as f:
        f.write(chave.private_bytes(serialization.Encoding.PEM,
                                    serialization.PrivateFormat.PKCS8,
                                    serialization.NoEncryption()))
    return chave


def publica_hex(chave_privada):
    return chave_privada.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw).hex()


# ---------------------------------------------------------------------------
# Identidade derivada da chave
# ---------------------------------------------------------------------------
def identidade_da_chave(chave_publica_hex):
    """(aluno, deviceId) que pertencem a esta chave publica.

    O mesmo calculo roda no celular (app/src/lib/identidade.ts). Como o nome
    sai do hash da chave, nao precisa de cadastro previo para provar que
    "tok-1234abcd" e dono desta chave - so de conferir a assinatura.
    """
    h = hashlib.sha256(bytes.fromhex(chave_publica_hex)).hexdigest()
    return f"tok-{h[:8]}", f"cel-{h[8:12]}"


# ---------------------------------------------------------------------------
# Envelope assinado
# ---------------------------------------------------------------------------
def _mensagem_assinada(topico, carga):
    # O topico entra na assinatura: uma mensagem valida para o aluno A nao
    # pode ser recolocada no topico do aluno B.
    return (topico + "\n" + carga).encode("utf-8")


def envelopar(chave_privada, de, topico, carga_dict):
    carga = json.dumps(carga_dict, separators=(",", ":"), ensure_ascii=False)
    assinatura = chave_privada.sign(_mensagem_assinada(topico, carga))
    return json.dumps({
        "eventType": TIPO_ENVELOPE,
        "de": de,
        "chavePublica": publica_hex(chave_privada),
        "carga": carga,
        "assinatura": assinatura.hex(),
    }, separators=(",", ":"), ensure_ascii=False)


class Recusa(Exception):
    """Mensagem recusada por seguranca. `motivo` e curto, para a tela."""

    def __init__(self, motivo, detalhe=""):
        super().__init__(motivo)
        self.motivo = motivo
        self.detalhe = detalhe


def abrir_envelope(topico, texto):
    """Confere o envelope e devolve (de, chave_publica_hex, carga_dict).

    Levanta Recusa quando: nao e envelope, a assinatura nao confere, ou a
    carga nao e JSON. Quem a chave e (e se ela pode falar ali) e decidido por
    quem chamou.
    """
    try:
        env = json.loads(texto)
    except (TypeError, ValueError):
        raise Recusa("não é JSON")
    if not isinstance(env, dict) or env.get("eventType") != TIPO_ENVELOPE:
        raise Recusa("SEM ASSINATURA", "mensagem fora do envelope assinado")
    try:
        chave = Ed25519PublicKey.from_public_bytes(bytes.fromhex(env["chavePublica"]))
        assinatura = bytes.fromhex(env["assinatura"])
        carga = env["carga"]
        de = env["de"]
    except (KeyError, ValueError, TypeError):
        raise Recusa("ENVELOPE MALFORMADO")
    try:
        chave.verify(assinatura, _mensagem_assinada(topico, carga))
    except InvalidSignature:
        raise Recusa("ASSINATURA FALSA", "a assinatura não confere com a chave e o tópico")
    try:
        dado = json.loads(carga)
    except ValueError:
        raise Recusa("carga não é JSON")
    return de, env["chavePublica"], dado


# ---------------------------------------------------------------------------
# Token da ancora
# ---------------------------------------------------------------------------
def janela(agora_s=None, periodo=TOKEN_S):
    return int((time.time() if agora_s is None else agora_s) // periodo)


def token_da_ancora(segredo_hex, ancora, num_janela):
    """4 bytes de HMAC-SHA256(segredo, "<ancora>|<janela>"), em hex (ex.: "anc-pc-2|149595431").

    E o que ancora.py anuncia por Bluetooth naquela janela de 12 s.
    """
    msg = f"{ancora}|{num_janela}".encode("utf-8")
    return hmac.new(bytes.fromhex(segredo_hex), msg, hashlib.sha256).digest()[:TOKEN_BYTES].hex()


def token_valido(segredo_hex, ancora, token, agora_s=None, atras=JANELAS_AO_VIVO):
    """O token e de uma janela entre `atras` janelas atras e a proxima?"""
    if not isinstance(token, str):
        return False
    j = janela(agora_s)
    return any(hmac.compare_digest(token_da_ancora(segredo_hex, ancora, j + d), token)
               for d in range(-atras, 2))


def novo_segredo():
    return secrets.token_hex(32)


# ---------------------------------------------------------------------------
# Conta de professor criada pelo APP: o resumo da senha chega cifrado para a
# chave do servidor (app/src/lib/cifra-conta.ts). A chave Ed25519 do servidor
# vira X25519 (sha512(semente)[:32]) e o segredo comum e o mesmo que o app
# calculou sobre a curva de Edwards.
# ---------------------------------------------------------------------------
def abrir_resumo(chave_privada, efemera_hex, cifra_hex, etiqueta_hex):
    """Devolve o resumo (hex) ou levanta Recusa se a etiqueta nao confere."""
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
    try:
        efemera, cifra, etiqueta = (bytes.fromhex(x) for x in (efemera_hex, cifra_hex, etiqueta_hex))
    except (ValueError, TypeError):
        raise Recusa("CIFRA INVÁLIDA", "campos que não são hex")
    if len(efemera) != 32 or len(cifra) != 32 or len(etiqueta) != 32:
        raise Recusa("CIFRA INVÁLIDA", "tamanhos errados")
    semente = chave_privada.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw,
                                          serialization.NoEncryption())
    x = X25519PrivateKey.from_private_bytes(hashlib.sha512(semente).digest()[:32])
    try:
        segredo = x.exchange(X25519PublicKey.from_public_bytes(efemera))
    except ValueError:
        raise Recusa("CIFRA INVÁLIDA", "chave efêmera fraca")
    k = hashlib.sha256(b"presenca-conta-v1" + segredo + efemera).digest()
    esperada = hmac.new(k, b"etiqueta" + efemera + cifra, hashlib.sha256).digest()
    if not hmac.compare_digest(esperada, etiqueta):
        raise Recusa("CIFRA INVÁLIDA", "etiqueta não confere (alterado no caminho?)")
    fluxo = hmac.new(k, b"cifra", hashlib.sha256).digest()
    return bytes(a ^ b for a, b in zip(cifra, fluxo)).hex()


# ---------------------------------------------------------------------------
# SELO: dado pessoal cifrado para UMA chave (entrega final, LGPD)
# ---------------------------------------------------------------------------
# O broker e compartilhado: quem tiver a senha do papel "app" (ela vai no APK)
# le o que passa por ele. Por isso o que tem NOME vai selado:
#   - o cadastro (nome, matricula, e-mail) para a chave do SERVIDOR;
#   - o relatorio da turma para a chave do CELULAR do professor que entrou.
# Selo = caixa selada com chave efemera:
#   E = X25519 efemera;  segredo = X25519(e, chave do destino convertida);
#   k = SHA-256("presenca-selo-v1" || segredo || E)
#   cifra = dados XOR HMAC(k, "cifra" || i)  (i = 0, 1, 2... em 4 bytes)
#   etiqueta = HMAC(k, "etiqueta" || E || cifra)
# A chave Ed25519 do destino vira X25519 pela coordenada u = (1 + y) / (1 - y).
# O mesmo calculo, do lado do app, esta em app/src/lib/selo.ts (teste cruzado).
P25519 = 2 ** 255 - 19
SELO_DOMINIO = b"presenca-selo-v1"


def u_da_chave_publica(publica_hex_):
    """Chave publica Ed25519 (hex) -> chave publica X25519 (32 bytes)."""
    b = bytearray(bytes.fromhex(publica_hex_))
    if len(b) != 32:
        raise Recusa("CIFRA INVÁLIDA", "chave pública com tamanho errado")
    b[31] &= 0x7F                                   # tira o bit de sinal de x
    y = int.from_bytes(b, "little")
    if y >= P25519 or y == 1:
        raise Recusa("CIFRA INVÁLIDA", "chave pública inválida")
    u = (1 + y) * pow(1 - y, P25519 - 2, P25519) % P25519
    return u.to_bytes(32, "little")


def _x25519_do_servidor(chave_privada):
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey
    semente = chave_privada.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw,
                                          serialization.NoEncryption())
    return X25519PrivateKey.from_private_bytes(hashlib.sha512(semente).digest()[:32])


def _fluxo(k, n):
    blocos = (hmac.new(k, b"cifra" + i.to_bytes(4, "big"), hashlib.sha256).digest()
              for i in range((n + 31) // 32))
    return b"".join(blocos)[:n]


def selar(publica_destino_hex, dados):
    """Cifra `dados` (bytes) para a chave Ed25519 do destino. Devolve o selo (dict hex)."""
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
    e = X25519PrivateKey.generate()
    efemera = e.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    segredo = e.exchange(X25519PublicKey.from_public_bytes(u_da_chave_publica(publica_destino_hex)))
    k = hashlib.sha256(SELO_DOMINIO + segredo + efemera).digest()
    cifra = bytes(a ^ b for a, b in zip(dados, _fluxo(k, len(dados))))
    etiqueta = hmac.new(k, b"etiqueta" + efemera + cifra, hashlib.sha256).digest()
    return {"efemera": efemera.hex(), "cifra": cifra.hex(), "etiqueta": etiqueta.hex()}


def abrir_selo(chave_privada, selo):
    """Abre um selo feito para a chave do servidor. Devolve bytes ou levanta Recusa."""
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PublicKey
    try:
        efemera, cifra, etiqueta = (bytes.fromhex(selo[c]) for c in ("efemera", "cifra", "etiqueta"))
    except (ValueError, TypeError, KeyError):
        raise Recusa("CIFRA INVÁLIDA", "selo malformado")
    if len(efemera) != 32 or len(etiqueta) != 32:
        raise Recusa("CIFRA INVÁLIDA", "tamanhos errados")
    try:
        segredo = _x25519_do_servidor(chave_privada).exchange(X25519PublicKey.from_public_bytes(efemera))
    except ValueError:
        raise Recusa("CIFRA INVÁLIDA", "chave efêmera fraca")
    k = hashlib.sha256(SELO_DOMINIO + segredo + efemera).digest()
    esperada = hmac.new(k, b"etiqueta" + efemera + cifra, hashlib.sha256).digest()
    if not hmac.compare_digest(esperada, etiqueta):
        raise Recusa("CIFRA INVÁLIDA", "etiqueta não confere (alterado no caminho?)")
    return bytes(a ^ b for a, b in zip(cifra, _fluxo(k, len(cifra))))

