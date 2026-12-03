"""Mapa ao vivo (mapa.py): posicao estimada so para o painel ver."""
import math

import mapa
from permanencia import Sala

SALA = Sala(poligono=[[-1, -1], [4, -1], [4, 1], [-1, 1]],
            ancoras={"anc-pc-1": [0, 0], "anc-pc-2": [3, 0]}, rssi_1m=-60.0, expoente=2.2)


def rssi_a(d):
    return SALA.rssi_1m - 10 * SALA.expoente * math.log10(d)


def leituras(x, y):
    return {a: rssi_a(math.hypot(x - ax, y - ay)) for a, (ax, ay) in SALA.ancoras.items()}


def test_duas_ancoras_acha_o_ponto_ou_o_espelho():
    pos, metodo = mapa.estimar(SALA, leituras(1.0, 0.8), "tok-00000001")
    assert metodo == "duas-ancoras"
    assert abs(pos[0] - 1.0) < 1e-6 and abs(abs(pos[1]) - 0.8) < 1e-6


def test_o_lado_do_espelho_e_fixo_por_aluno():
    a = [mapa.estimar(SALA, leituras(1.5, 0.5), "tok-abcdef12")[0][1] for _ in range(3)]
    assert len({round(y, 6) for y in a}) == 1


def test_perto_de_uma_e_longe_da_outra_fica_depois_da_ancora():
    # circulo da anc-pc-2 inteiro dentro do da anc-pc-1 (ruido): ponto alem da anc-pc-2
    pos, _ = mapa.estimar(SALA, {"anc-pc-1": rssi_a(4.5), "anc-pc-2": rssi_a(0.5)}, "tok-00000001")
    assert pos[0] > 3 and pos[1] == 0


def test_uma_ancora_poe_o_ponto_na_distancia_certa():
    pos, metodo = mapa.estimar(SALA, {"anc-pc-1": rssi_a(2.0), "anc-pc-2": None}, "tok-00000002")
    assert metodo == "uma-ancora"
    assert abs(math.hypot(*pos) - 2.0) < 1e-6


def test_sem_sinal_nao_tem_posicao():
    assert mapa.estimar(SALA, {"anc-pc-1": None, "anc-pc-2": None}, "tok-1") == (None, "sem-sinal")


def test_sinal_fraquissimo_e_cortado_no_limite_do_mapa():
    assert mapa.distancia(SALA, -110) == mapa.DISTANCIA_MAX_M
