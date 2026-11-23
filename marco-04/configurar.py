#!/usr/bin/env python3
"""
Prepara os segredos do Marco 4. Rode uma vez (e de novo se trocar uma senha).

    python configurar.py

1. Cria segredos.json a partir do exemplo, se ainda nao existir.
2. Sorteia o segredo de cada ancora (HMAC do token), se faltar.
3. Cria a chave Ed25519 do servidor (servidor/chave-servidor.pem), se faltar.
5. Escreve esp32-ancora/segredos.h: o segredo da anc-pc-2 (o ESP32) e o Wi-Fi
   (preencha "wifi" em segredos.json: {"nome": "...", "senha": "..."}).
4. Escreve app/src/lib/segredos.ts: o endereco do broker, a senha do papel
   "app" e a chave PUBLICA do servidor, que o celular usa para conferir que o
   estado e os avisos vieram mesmo do servidor.

Nenhum desses arquivos vai para o git (.gitignore).
"""

import json
import os
import secrets
import shutil
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, "servidor"))
from seguranca import chave_do_servidor, novo_segredo, publica_hex  # noqa: E402

ANCORAS = ["anc-pc-1", "anc-pc-2"]   # notebook e ESP32

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


def main():
    caminho = os.path.join(AQUI, "segredos.json")
    if not os.path.exists(caminho):
        shutil.copy(os.path.join(AQUI, "segredos.exemplo.json"), caminho)
        print("Criei segredos.json. Preencha o endereço e as senhas do EMQX Cloud e rode de novo.")
    with open(caminho, encoding="utf-8") as f:
        seg = json.load(f)

    ancoras = seg.setdefault("ancoras", {})
    for a in ANCORAS:
        if not ancoras.get(a):
            ancoras[a] = novo_segredo()
            print(f"Segredo novo para a âncora {a}.")
    # Credencial do PAINEL WEB do professor: fica no servidor, nunca no aplicativo
    # (requisito do Marco 4: "credenciais administrativas, fora do aplicativo").
    painel = seg.setdefault("painel", {})
    painel.setdefault("usuario", "professor")
    if not painel.get("senha") or "COLE-AQUI" in painel["senha"]:
        painel["senha"] = secrets.token_urlsafe(9)
        print(f"Senha nova do painel web (usuário {painel['usuario']}): {painel['senha']}")
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(seg, f, indent=2, ensure_ascii=False)
        f.write("\n")

    chave = chave_do_servidor(os.path.join(AQUI, "servidor", "chave-servidor.pem"))
    pub = publica_hex(chave)

    faltando = [n for n, v in (("broker", seg["broker"]), ("senha do servidor", seg["servidor"]["senha"]),
                               ("senha do app", seg["app"]["senha"])) if "COLE-AQUI" in v]

    ts = f"""// GERADO por configurar.py — não edite e não versione (.gitignore).
// Credencial MQTT do papel "app" e chave pública do servidor (Ed25519).
export const BROKER_URL = 'wss://{seg["broker"]}:{seg["porta_wss"]}{seg["caminho_ws"]}';
export const MQTT_USUARIO = {json.dumps(seg["app"]["usuario"])};
export const MQTT_SENHA = {json.dumps(seg["app"]["senha"])};
export const CHAVE_PUBLICA_SERVIDOR = '{pub}';
"""
    with open(os.path.join(AQUI, "app", "src", "lib", "segredos.ts"), "w", encoding="utf-8") as f:
        f.write(ts)

    wifi = seg.get("wifi", {})
    h = f"""// GERADO por configurar.py — não edite e não versione (.gitignore).
// Segredo da âncora anc-pc-2 (ESP32) e o Wi-Fi para pegar a hora certa (NTP).
#pragma once
#define WIFI_NOME_CFG   {json.dumps(wifi.get("nome", "COLE-AQUI"))}
#define WIFI_SENHA_CFG  {json.dumps(wifi.get("senha", "COLE-AQUI"))}
#define SEGREDO_HEX_CFG {json.dumps(ancoras["anc-pc-2"])}
"""
    with open(os.path.join(AQUI, "esp32-ancora", "segredos.h"), "w", encoding="utf-8") as f:
        f.write(h)
    if "COLE-AQUI" in h:
        print("esp32-ancora/segredos.h escrito, mas falta o Wi-Fi: preencha \"wifi\" em segredos.json.")
    else:
        print("esp32-ancora/segredos.h escrito.")

    print(f"Chave pública do servidor: {pub}")
    print("app/src/lib/segredos.ts escrito.")
    if faltando:
        print(f"ATENÇÃO: ainda falta preencher em segredos.json: {', '.join(faltando)}.")
    else:
        print("Tudo pronto. Se o app mudou (ou a chave/senha), gere o APK de novo.")


if __name__ == "__main__":
    main()
