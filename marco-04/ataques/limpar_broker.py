#!/usr/bin/env python3
"""
Projeto Presenca - Marco 4
LIMPAR O BROKER: apaga TODAS as mensagens retidas do projeto (turmas, cadastros,
relatórios, contas), para a demonstração começar do zero.

    python limpar_broker.py --ws        # mostra e apaga
    python limpar_broker.py --ws --ver  # só mostra o que está retido

Use com o servidor DESLIGADO (senão ele republica o que tem em memória).
Os celulares guardam a turma e o perfil no próprio app: limpe também
Configurações → Apps → Presença M4 → Armazenamento → Limpar dados.
"""
import sys
import time

from ataques import BASE, cloud, conectar, escutar

CIANO, VERDE, RESET = "\033[36m", "\033[32m", "\033[0m"


def main():
    so_ver = "--ver" in sys.argv
    cli = cloud("servidor")
    ok, motivo = conectar(cli)
    if not ok:
        raise SystemExit(f"Não conectou: {motivo}")
    # Um filtro só (o EMQX gratuito aceita no máximo 10 assinaturas por conexão).
    vistos = escutar(cli, f"{BASE}/#", 6)
    retidos = sorted({t for t, carga, retido in vistos if retido and carga})
    print(f"{CIANO}{len(retidos)} mensagem(ns) retida(s) em {BASE}/#{RESET}")
    for t in retidos:
        print(f"  {t[len(BASE) + 1:]}")
        if not so_ver:
            cli.publish(t, b"", qos=1, retain=True)
    time.sleep(2)
    if not so_ver and retidos:
        # confere: depois de apagar, nada pode voltar retido
        sobrou = {t for t, carga, retido in escutar(cli, f"{BASE}/#", 4) if retido and carga}
        if sobrou:
            print(f"Ainda retidas: {sorted(sobrou)}")
        else:
            print(f"{VERDE}Broker limpo: nenhuma mensagem retida do projeto.{RESET}")
    cli.loop_stop()
    cli.disconnect()


if __name__ == "__main__":
    main()
