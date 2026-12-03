"""Intervalo do professor (PAUSA_PROGRAMADA) e margem de volta.

Escala 30 (config_marco2.json): aula de 100 s, tolerancia 30 s, persistencia
1 s, margem de volta 5 min -> 10 s. Intervalo de 40 s a 50 s da aula.
"""
from test_permanencia import P, trajeto

from permanencia import (AUSENCIA_TOLERADA, DENTRO, FORA, FORA_DA_SALA, PAUSA, PRESENTE,
                         Parametros, calcular)

INTERVALO = [(40, 50)]


def test_quem_fica_a_noite_toda_tem_100_por_cento_sem_contar_o_intervalo():
    r = calcular(trajeto((100, DENTRO)), P, inicio=0, pausas=INTERVALO)
    assert r.tempo_aula_s == 90
    assert abs(r.presenca_s - 90) < 0.6 and r.percentual(P) > 99
    assert r.aprovado(P)


def test_sair_no_intervalo_e_voltar_a_tempo_nao_gasta_tolerancia():
    log = trajeto((40, DENTRO), (8, FORA_DA_SALA), (52, DENTRO))     # volta em 48, antes do fim
    r = calcular(log, P, inicio=0, pausas=INTERVALO)
    assert r.ausencia_usada_s == 0 and not r.avisos[:-1]
    assert r.percentual(P) > 99
    assert [t[2] for t in r.transicoes] == [PRESENTE, PAUSA, PRESENTE]


def test_voltar_dentro_da_margem_nao_gasta_tolerancia():
    log = trajeto((40, DENTRO), (16, FORA_DA_SALA), (44, DENTRO))   # volta em 56 (margem ate 60)
    r = calcular(log, P, inicio=0, pausas=INTERVALO)
    assert r.ausencia_usada_s == 0
    assert abs(r.presenca_s - (40 + 44)) < 0.6        # os 6 s da margem nao contam presenca


def test_passou_da_margem_gasta_so_o_que_passou():
    log = trajeto((40, DENTRO), (30, FORA_DA_SALA), (30, DENTRO))   # volta em 70: 10 s depois da margem
    r = calcular(log, P, inicio=0, pausas=INTERVALO)
    assert abs(r.ausencia_usada_s - 10) < 0.6
    assert r.estado == PRESENTE


def test_no_meio_da_margem_o_estado_e_tolerancia_sem_gastar():
    log = trajeto((40, DENTRO), (15, FORA_DA_SALA))                  # agora = 54,5
    r = calcular(log, P, inicio=0, pausas=INTERVALO)
    assert r.estado == AUSENCIA_TOLERADA
    assert r.ausencia_usada_s == 0 and 5 < r.margem_restante_s <= 6


def test_quem_estava_no_banheiro_quando_o_intervalo_comecou():
    log = trajeto((35, DENTRO), (25, FORA_DA_SALA), (40, DENTRO))   # saiu em 35, volta em 60
    r = calcular(log, P, inicio=0, pausas=INTERVALO)
    assert abs(r.ausencia_usada_s - 5) < 0.6          # so os 5 s antes do intervalo


def test_intervalo_aberto_pelo_botao_congela_ate_o_professor_retomar():
    r = calcular(trajeto((45, DENTRO)), P, inicio=0, pausas=[(30, None)])
    assert r.estado == PAUSA
    assert abs(r.presenca_s - 30) < 0.6


def test_quem_nunca_entrou_continua_fora_depois_do_intervalo():
    r = calcular(trajeto((70, FORA_DA_SALA)), P, inicio=0, pausas=INTERVALO)
    assert r.estado == FORA and r.ausencia_usada_s == 0


def test_agenda_da_noite_comprimida():
    noite = Parametros(escala=50, duracao_aula_s=190 * 60, intervalo_inicio_s=90 * 60, intervalo_s=10 * 60)
    assert noite.duracao_aula == 228                   # 18:50 -> 22:00 em 3 min 48 s
    assert noite.pausas_da_agenda() == [(108, 120)]    # 20:20 -> 20:30
    assert noite.margem_volta == 6


def test_sem_intervalo_na_agenda_nada_muda():
    log = trajeto((100, DENTRO))
    assert calcular(log, P, inicio=0).presenca_s == calcular(log, P, inicio=0, pausas=[]).presenca_s


def test_botao_entre_dois_heartbeats_ja_vale_no_recalculo():
    r = calcular(trajeto((30, DENTRO)), P, inicio=0, pausas=[(30.2, None)], ate=30.4)
    assert r.estado == PAUSA and abs(r.presenca_s - 30.2) < 0.01
