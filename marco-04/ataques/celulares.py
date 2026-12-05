#!/usr/bin/env python3
"""
Projeto Presenca - Marco 4
CELULARES SIMULADOS: o fluxo completo, ponta a ponta, pelo broker de verdade.

Cada celular simulado tem a PROPRIA chave Ed25519 e faz o que o app faz:
  - manda o cadastro (presenca.cadastro.v2: nome e matricula SELADOS para a
    chave do servidor) uma vez, RETIDO no broker (o servidor recebe mesmo se so
    ligar depois)
  - a cada 1 s manda o heartbeat v3 (com o token atual da ancora) e, a cada 5 s,
    o resumo dos sensores, tudo assinado
  - escuta o estado e os avisos do servidor (confere a assinatura)
  - escuta os COMANDOS do atuador, executa (imprime) e CONFIRMA assinado

Roteiro de cada celular, na noite comprimida (escala 50: aula de 228 s, intervalo
de 108 s a 120 s; fora da sala, escala 12: tolerancia de 75 s, avisos aos 50 s e
65 s fora, margem de volta de 25 s):
  celular 1: sai aos 105 s (3 s antes do intervalo) e volta aos 124 s, dentro da
             margem de volta                              -> presente, sem gastar tolerancia
  celular 2: fora de 20 s a 100 s (80 s > 75 s de tolerancia), celular parado
                                                          -> o tempo fora para de contar;
             aparece "celular parado" no relatorio
  celular 3: sai aos 20 s e nao volta                     -> falta
  celular 4+: sempre na sala

Uso (o servidor rodando em outro terminal):
    python celulares.py 2 --ws              # 2 celulares, a noite comprimida (228 s)
    python celulares.py 3 --turma ABC234 --ws
    python celulares.py 1 --bateria-acaba 40 --ws   # bateria "acaba" aos 40 s
    python celulares.py --limpar --ws       # apaga do broker cadastros simulados que sobraram
                                            # (os pseudonimos ficam em ataques/simulados.txt)

Junto com um celular de verdade: use --turma com o CODIGO da turma do app. Se o
professor ja tocou em "Iniciar aula agora", o simulado entra NA MESMA AULA (le a
turma retida no broker) e fica ate ela acabar; os dois saem juntos no relatorio.
    python celulares.py 1 --turma ABC234 --ws

No fim, cada celular simulado apaga o proprio cadastro retido (senao o
"Aluno Simulado" reapareceria toda vez que o servidor ligasse).
"""

import argparse
import json
import math
import os
import random
import sys
import threading
import time

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
sys.path.insert(0, os.path.join(RAIZ, "servidor"))
sys.path.insert(0, AQUI)
from seguranca import (  # noqa: E402
    abrir_envelope, chave_do_servidor, envelopar, identidade_da_chave, janela, publica_hex, selar,
    token_da_ancora,
)
from ataques import BASE, SALA, cloud, conectar, escutar, seg  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

INTERVALO_S = 1            # heartbeat a cada 1 s (como o app)
SENSOR_A_CADA = 5          # o resumo dos sensores sai a cada 5 heartbeats
# Posição das âncoras e modelo de propagação (os mesmos de servidor/config.exemplo.json):
# o RSSI sai de um trajeto, então o mapa ao vivo do painel mostra cada um andando.
ANCORAS = {"anc-pc-1": (0.0, 0.0), "anc-pc-2": (3.0, 0.0)}
RSSI_1M, EXPOENTE, LIMIAR_DENTRO_M = -60.0, 2.2, 1.0
PORTA = (6.0, 0.0)          # para onde quem sai da sala anda
VERDE, AMARELO, CIANO, MAGENTA, CINZA, RESET = "\033[32m", "\033[33m", "\033[36m", "\033[35m", "\033[90m", "\033[0m"
T = {n: f"{BASE}/{SALA}/{n}" for n in ("heartbeat", "sensor", "estado", "aviso", "comando", "comando-ack")}
T_CADASTRO = f"{BASE}/cadastro"
# O nome vai selado (so o servidor le): para limpar o que sobrou no broker, cada
# simulado anota o proprio pseudonimo aqui (fora do git).
SIMULADOS = os.path.join(AQUI, "simulados.txt")


# Pressão e campo da sala: os colegas simulados estão na MESMA sala que o celular real.
AMBIENTE = {"hpa": 925.0, "ut": 45.0}

class Celular:
    def __init__(self, n, turma, aula, segredos, bateria_acaba=None):
        self.n = n
        self.chave = Ed25519PrivateKey.generate()
        self.aluno, self.device = identidade_da_chave(publica_hex(self.chave))
        self.boot = f"{(n * 4099) & 0xffff:04x}"
        self.turma, self.aula, self.segredos = turma, aula, segredos
        self.seq = 0
        self.bateria_acaba = bateria_acaba

    def na_sala(self, t):
        # Na noite comprimida: aula de 228 s, intervalo de 108 s a 120 s,
        # tolerância de 75 s e margem de volta de 25 s (config.exemplo.json).
        if self.n == 1:
            return not (105 <= t < 124)    # sai 3 s antes do intervalo, volta dentro da margem
        if self.n == 2:
            return not (20 <= t < 100)     # 80 s fora: passa da tolerância (75 s)
        if self.n == 3:
            return t < 20
        return True

    def lugar(self, t):
        """Onde o celular está (m): perto da sua carteira quando na sala, a caminho da
        porta quando fora. A carteira fica a até 0,8 m de uma das âncoras."""
        ax, ay = list(ANCORAS.values())[(self.n - 1) % len(ANCORAS)]
        mesa = (ax + 0.5 * math.cos(self.n * 2.1), ay + 0.5 * math.sin(self.n * 2.1))
        x = mesa[0] + 0.15 * math.sin(t / 3 + self.n)
        y = mesa[1] + 0.15 * math.cos(t / 4 + self.n)
        if not self.na_sala(t):
            # anda até a porta em ~4 s e fica por lá
            saiu = t
            while saiu > 0 and not self.na_sala(saiu - 1):
                saiu -= 1
            f = min(1.0, (t - saiu) / 4)
            x, y = x + (PORTA[0] - x) * f, y + (PORTA[1] + 0.5 * self.n - y) * f
        return x, y

    def assinar(self, topico, dado):
        return envelopar(self.chave, self.aluno, topico, dado)

    def heartbeat(self, t):
        self.seq += 1
        dentro = self.na_sala(t)
        x, y = self.lugar(t)
        ancoras = []
        for aid, (ax, ay) in ANCORAS.items():
            d = max(0.2, math.hypot(x - ax, y - ay))
            r = round(RSSI_1M - 10 * EXPOENTE * math.log10(d) + random.gauss(0, 1.0), 1)
            segredo = self.segredos.get(aid)
            ouvida = r > -95 and segredo is not None
            ancoras.append({"id": aid, "rssi": r if ouvida else None,
                            "token": token_da_ancora(segredo, aid, janela()) if ouvida else None})
        ouvidas = [a["rssi"] for a in ancoras if a["rssi"] is not None]
        rssi = max(ouvidas) if ouvidas else None
        return {
            "eventType": "presenca.heartbeat.v3", "eventId": f"{self.device}#{self.boot}#{self.seq}",
            "deviceId": self.device, "entityId": SALA, "aluno": self.aluno, "turma": self.turma,
            "aulaId": self.aula, "bootId": self.boot, "eventTimeMs": int(t * 1000),
            "medidoEmMs": int(time.time() * 1000), "sequence": self.seq,
            "value": rssi, "unit": "dBm", "state": "DENTRO_ALCANCE" if dentro else "FORA_ALCANCE",
            "ancoras": ancoras,
            "amostrasInvalidas": 0, "bufferizado": False, "anomaliaInjetada": "nenhuma",
        }

    def sensor(self, t):
        parado = self.n == 2
        nivel = max(0.02, 0.81 - t / 400)
        if self.bateria_acaba and t >= self.bateria_acaba - 10:
            nivel = 0.03
        return {
            "eventType": "presenca.sensor.v1", "sensorId": f"{self.device}#{self.boot}#{self.seq}",
            "aluno": self.aluno, "deviceId": self.device, "turma": self.turma,
            "medidoEmMs": int(time.time() * 1000),
            "acelerometro": {"movimento": 0.002 if parado else 0.06, "amostras": 50, "parado": parado},
            "bateria": {"nivel": round(nivel, 2), "carregando": False},
            # Simulados: giroscopio acompanha o acelerometro; todos no mesmo andar
            # (pressao perto de 925 hPa, a de Goiania); luz de sala iluminada.
            "giroscopio": {"rotacao": 0.004 if parado else round(random.uniform(0.2, 0.6), 3), "amostras": 50},
            "barometro": {"hPa": round(AMBIENTE["hpa"] + random.uniform(-0.05, 0.05), 2), "amostras": 5},
            "luz": {"lux": round(random.uniform(250, 420)), "amostras": 5},
            # Passos só quando entra ou sai (andou ~10 passos nos 5 s); fora da sala o
            # campo magnético é outro (~62 µT contra ~45 µT na sala).
            "passos": (lambda p: {"passos": p, "porMinuto": p * 12})(
                random.randint(8, 12) if self.na_sala(t) != self.na_sala(max(t - 5, 0)) else 0),
            "magnetometro": {"uT": round((AMBIENTE["ut"] if self.na_sala(t) else AMBIENTE["ut"] + 17) + random.uniform(-1, 1), 1), "amostras": 10},
        }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("n", type=int, nargs="?", default=2)
    ap.add_argument("--turma", default="SIM234")
    ap.add_argument("--tempo", type=int, default=238, help="segundos (a noite de demonstração tem 228)")
    ap.add_argument("--bateria-acaba", type=int, default=None, help="o celular 1 para de mandar neste segundo")
    ap.add_argument("--ws", action="store_true")
    ap.add_argument("--hpa", type=float, default=925.0, help="pressão da sala (a do celular real, se houver)")
    ap.add_argument("--ut", type=float, default=45.0, help="campo magnético da sala (µT)")
    ap.add_argument("--limpar", action="store_true", help="só apaga cadastros simulados retidos")
    a = ap.parse_args()
    AMBIENTE.update(hpa=a.hpa, ut=a.ut)
    if a.limpar:
        return limpar()

    s = seg()
    segredos = s["ancoras"]
    chave_srv = publica_hex(chave_do_servidor(os.path.join(RAIZ, "servidor", "chave-servidor.pem")))
    cli = cloud("app")
    trava = threading.Lock()
    ok, motivo = conectar(cli)
    if not ok:
        raise SystemExit(f"Não conectou: {motivo}")

    # A aula que o professor iniciou no app (turma retida), se houver: entra nela.
    aula, tempo = f"demo-{int(time.time() * 1000)}", a.tempo
    for _, texto, _ in escutar(cli, f"{BASE}/turma/{a.turma}", 3, parar_em=lambda m: True):
        try:
            agora_aula = abrir_envelope(f"{BASE}/turma/{a.turma}", texto)[2].get("aulaAgora")
        except Exception:  # noqa: BLE001
            agora_aula = None
        if agora_aula:
            fim_ms = agora_aula["inicioMs"] + agora_aula["duracaoS"] * 1000
            if fim_ms > time.time() * 1000:
                aula = f"demo-{agora_aula['inicioMs']}"
                tempo = min(a.tempo, int(fim_ms / 1000 - time.time()) + 10)
                print(f"{CIANO}Entrando na aula que o professor iniciou: {aula} (faltam {tempo - 10} s){RESET}")
    cels = [Celular(i + 1, a.turma, aula, segredos, a.bateria_acaba if i == 0 else None) for i in range(a.n)]
    por_aluno = {c.aluno: c for c in cels}

    def ao_receber(_c, _u, msg):
        try:
            de, chave, dado = abrir_envelope(msg.topic, msg.payload.decode())
        except Exception:  # noqa: BLE001
            return
        aluno = msg.topic.rsplit("/", 1)[-1]
        c = por_aluno.get(aluno)
        if c is None or chave != chave_srv and "/comando/" not in msg.topic:
            return
        with trava:
            if "/estado/" in msg.topic:
                print(f"{CINZA}  celular {c.n} ← estado: {dado['estado']}, {dado['percentual']} %{RESET}")
            elif "/aviso/" in msg.topic:
                print(f"{AMARELO}  celular {c.n} ← AVISO: {dado['texto']}{RESET}")
            elif "/comando/" in msg.topic:
                quem = "servidor" if chave == chave_srv else "professor (admin)"
                print(f"{MAGENTA}  celular {c.n} ← COMANDO de {quem}: {dado['tipo']} — \"{dado['texto']}\" "
                      f"→ vibrou{RESET}")
                ack_t = f"{T['comando-ack']}/{c.aluno}"
                ack = {"eventType": "presenca.comando.ack.v1", "comandoId": dado["comandoId"], "aluno": c.aluno,
                       "resultado": "executado", "emMs": int(time.time() * 1000), "detalhe": "simulado: vibrou"}
                cli.publish(ack_t, c.assinar(ack_t, ack), qos=1)
                if dado["tipo"] == "chamar":
                    def responder():
                        time.sleep(2)
                        r = {**ack, "resultado": "respondido", "detalhe": "simulado: tocou em Estou aqui",
                             "emMs": int(time.time() * 1000)}
                        cli.publish(ack_t, c.assinar(ack_t, r), qos=1)
                        print(f"{MAGENTA}  celular {c.n} → \"Estou aqui\"{RESET}")
                    threading.Thread(target=responder, daemon=True).start()

    cli.on_message = ao_receber
    for c in cels:
        for nome in ("estado", "aviso", "comando"):
            cli.subscribe(f"{T[nome]}/{c.aluno}", qos=1)
    cli.loop_start()
    time.sleep(1)

    print(f"{CIANO}══ {a.n} celular(es) simulado(s) · turma {a.turma} · aula {aula} ══{RESET}")
    with open(SIMULADOS, "a", encoding="utf-8") as f:
        f.writelines(c.aluno + "\n" for c in cels)
    for c in cels:
        nome = f"Aluno Simulado {c.n}"
        pessoal = json.dumps({"nome": nome, "matricula": f"20260{c.n:04d}"}).encode("utf-8")
        cad = {"eventType": "presenca.cadastro.v2", "aluno": c.aluno, "turma": a.turma,
               "pessoal": selar(chave_srv, pessoal), "emMs": int(time.time() * 1000)}
        t_cad = f"{T_CADASTRO}/{c.aluno}"
        cli.publish(t_cad, c.assinar(t_cad, cad), qos=1, retain=True)
        print(f"  celular {c.n} = {c.aluno} ({nome})")

    inicio, volta = time.time(), 0
    while (t := time.time() - inicio) < tempo:
        volta += 1
        for c in cels:
            if c.bateria_acaba and t >= c.bateria_acaba:
                continue                                   # bateria acabou: silêncio
            hb = c.heartbeat(t)
            cli.publish(T["heartbeat"], c.assinar(T["heartbeat"], hb), qos=0)
            if volta % SENSOR_A_CADA == 1:
                sn = c.sensor(t)
                cli.publish(T["sensor"], c.assinar(T["sensor"], sn), qos=0)
        if volta % SENSOR_A_CADA != 1:
            time.sleep(max(0, INTERVALO_S - ((time.time() - inicio) % INTERVALO_S)))
            continue
        with trava:
            print(f"{VERDE}  {t:5.0f} s  →  " + "  ".join(
                f"cel {c.n}: {'na sala' if c.na_sala(t) else 'fora'}" for c in cels) + RESET)
        time.sleep(max(0, INTERVALO_S - ((time.time() - inicio) % INTERVALO_S)))
    for c in cels:                                         # nao deixa lixo retido no broker
        cli.publish(f"{T_CADASTRO}/{c.aluno}", b"", qos=1, retain=True)
    time.sleep(1)
    cli.loop_stop()
    cli.disconnect()
    print(f"{CIANO}Fim. Relatório: http://127.0.0.1:8090/api/turmas/{a.turma}/relatorio.csv{RESET}")


def limpar():
    """Apaga do broker os cadastros retidos dos celulares simulados (os pseudonimos
    anotados em simulados.txt). Os de alunos de verdade ficam."""
    if not os.path.exists(SIMULADOS):
        print(f"{CIANO}Nenhum celular simulado anotado em {SIMULADOS}.{RESET}")
        return
    with open(SIMULADOS, encoding="utf-8") as f:
        alunos = sorted({l.strip() for l in f if l.strip().startswith("tok-")})
    cli = cloud("app")
    ok, motivo = conectar(cli)
    if not ok:
        raise SystemExit(f"Não conectou: {motivo}")
    for aluno in alunos:
        cli.publish(f"{T_CADASTRO}/{aluno}", b"", qos=1, retain=True)
        print(f"  apagado: {aluno}")
    time.sleep(1)
    cli.loop_stop()
    cli.disconnect()
    os.remove(SIMULADOS)
    print(f"{CIANO}{len(alunos)} cadastro(s) simulado(s) apagado(s) do broker.{RESET}")

if __name__ == "__main__":
    main()
