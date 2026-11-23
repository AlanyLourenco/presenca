"""
Projeto Presenca - Marco 4
RELATORIO DE PRESENCA DA TURMA (para o professor).

Modulo puro: recebe as linhas de `sessoes` (com nome e matricula quando o
estudante se identificou) e o resumo dos sensores, e devolve:
  - montar()  o presenca.relatorio.v1, que o servidor publica RETIDO e
              ASSINADO em .../relatorio/<turma> e o app do professor mostra
  - csv()     a lista da turma para exportar (planilha), separada por ";"
              e com virgula decimal, que e o que o Excel em portugues abre
"""

import csv as _csv
import io

COLUNAS_CSV = ["aula", "inicio", "aluno", "nome", "matricula", "situacao", "percentual",
               "resultado", "dentro_s", "perdoado_s", "mensagens", "celular_parado", "bateria",
               "giroscopio_rad_s", "pressao_hpa", "andar_diferente", "luz_lux", "no_escuro",
               "passos", "cadencia_max", "andou", "campo_ut", "campo_diferente"]

# Barometro: 0,35 hPa ~ 3 m de altura, um andar. A comparacao e com a MEDIANA
# da turma na mesma aula (todos na mesma sala tem quase a mesma pressao), o
# que dispensa calibrar cada celular contra uma referencia absoluta.
LIMIAR_ANDAR_HPA = 0.35
# Luz: sala iluminada fica em centenas de lux; bolso ou mochila, perto de 0.
LIMIAR_ESCURO_LUX = 5.0
# Passos: quem fica sentado dá 0; 20 passos (uns 15 m) no meio da aula é ter andado.
LIMIAR_ANDOU_PASSOS = 20
# Magnetômetro: dentro da mesma sala o campo varia poucos µT; outra sala ou outro
# andar (vigas, fiação) costuma mudar mais de 10 µT. Comparado com a MEDIANA da turma.
LIMIAR_CAMPO_UT = 10.0

NOME_ESTADO = {"PRESENTE": "presente", "AUSENCIA_TOLERADA": "fora (tolerância)",
               "FORA": "fora"}


def _ms(dt):
    return int(dt.timestamp() * 1000) if dt is not None else 0


def _mediana(v):
    v = sorted(v)
    n = len(v)
    return None if n == 0 else (v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2)


def _arred(x, casas):
    return None if x is None else round(float(x), casas)


def montar(turma, linhas, sensores, gerado_em_ms):
    """linhas: sessoes da turma (dicts), ja ordenadas da aula mais nova para a mais velha."""
    aulas = {}
    ordem = []
    for l in linhas:
        a = l.get("aula_id") or "sem-aula"
        if a not in aulas:
            aulas[a] = {"aulaId": a, "inicioMs": _ms(l.get("aula_inicio") or l.get("aberta_em")),
                        "emAndamento": False, "alunos": []}
            ordem.append(a)
        x = sensores.get(l["id"], {})
        aberta = l.get("encerrada_em") is None
        aulas[a]["emAndamento"] = aulas[a]["emAndamento"] or aberta
        contagem = l.get("contagem") or {}
        aulas[a]["alunos"].append({
            "aluno": l["aluno"],
            "nome": l.get("nome"),
            "matricula": l.get("matricula"),
            "estado": l.get("estado") or "FORA",
            "percentual": round(float(l.get("percentual") or 0), 1),
            "aprovado": None if aberta else bool(l.get("aprovado")),
            "dentroS": round(float(l.get("presenca_s") or 0), 1),
            "perdoadoS": round(float(l.get("ausencia_creditada_s") or 0), 1),
            "mensagens": int(contagem.get("aceitos", 0)),
            # So vale como indicio se houve leituras suficientes (>= 6 = 30 s)
            "celularParado": bool(x["sempre_parado"]) if x.get("n", 0) >= 6 else None,
            "bateria": None if x.get("bateria") is None else round(float(x["bateria"]), 2),
            "rotacao": _arred(x.get("rotacao"), 3),
            "pressaoHpa": _arred(x.get("pressao_hpa"), 2),
            "andarDiferente": None,
            "luzLux": _arred(x.get("luz_lux"), 0),
            "noEscuro": None if x.get("luz_lux") is None else float(x["luz_lux"]) < LIMIAR_ESCURO_LUX,
            "passos": None if x.get("passos") is None else int(x["passos"]),
            "cadenciaMax": None if x.get("cadencia_max") is None else int(x["cadencia_max"]),
            "andou": None if x.get("passos") is None else int(x["passos"]) >= LIMIAR_ANDOU_PASSOS,
            "campoUt": _arred(x.get("campo_ut"), 1),
            "campoDiferente": None,
            "ultimoContatoMs": _ms(l.get("atualizada_em")),
        })
    for a in aulas.values():
        pressoes = [x["pressaoHpa"] for x in a["alunos"] if x["pressaoHpa"] is not None]
        if len(pressoes) >= 2:
            med = _mediana(pressoes)
            for x in a["alunos"]:
                if x["pressaoHpa"] is not None:
                    x["andarDiferente"] = abs(x["pressaoHpa"] - med) > LIMIAR_ANDAR_HPA
        campos = [x["campoUt"] for x in a["alunos"] if x["campoUt"] is not None]
        if len(campos) >= 2:
            med = _mediana(campos)
            for x in a["alunos"]:
                if x["campoUt"] is not None:
                    x["campoDiferente"] = abs(x["campoUt"] - med) > LIMIAR_CAMPO_UT
    return {"eventType": "presenca.relatorio.v1", "turma": turma, "geradoEmMs": gerado_em_ms,
            "aulas": [aulas[a] for a in ordem][:20]}


def _num(x, casas=1):
    return "" if x is None else f"{x:.{casas}f}".replace(".", ",")


def csv(rel):
    """O relatorio como planilha (uma linha por aluno por aula)."""
    from datetime import datetime
    saida = io.StringIO()
    w = _csv.writer(saida, delimiter=";", lineterminator="\n")
    w.writerow(COLUNAS_CSV)
    for a in rel["aulas"]:
        inicio = datetime.fromtimestamp(a["inicioMs"] / 1000).strftime("%d/%m/%Y %H:%M") if a["inicioMs"] else ""
        for x in a["alunos"]:
            resultado = ("em andamento" if x["aprovado"] is None
                         else "presente" if x["aprovado"] else "falta")
            w.writerow([a["aulaId"], inicio, x["aluno"], x["nome"] or "", x["matricula"] or "",
                        NOME_ESTADO.get(x["estado"], x["estado"]), _num(x["percentual"]),
                        resultado, _num(x["dentroS"]), _num(x["perdoadoS"]), x["mensagens"],
                        "" if x["celularParado"] is None else ("sim" if x["celularParado"] else "não"),
                        "" if x["bateria"] is None else f"{round(x['bateria'] * 100)} %",
                        _num(x.get("rotacao"), 3), _num(x.get("pressaoHpa"), 2),
                        "" if x.get("andarDiferente") is None else ("sim" if x["andarDiferente"] else "não"),
                        _num(x.get("luzLux"), 0),
                        "" if x.get("noEscuro") is None else ("sim" if x["noEscuro"] else "não"),
                        "" if x.get("passos") is None else x["passos"],
                        "" if x.get("cadenciaMax") is None else x["cadenciaMax"],
                        "" if x.get("andou") is None else ("sim" if x["andou"] else "não"),
                        _num(x.get("campoUt"), 1),
                        "" if x.get("campoDiferente") is None else ("sim" if x["campoDiferente"] else "não")])
    return saida.getvalue()
