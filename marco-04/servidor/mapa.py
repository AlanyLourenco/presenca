"""
Projeto Presenca - entrega final
MAPA AO VIVO: onde cada celular esta em relacao as ancoras.

So para VER (painel web, aba "Ao vivo"). Nada aqui decide frequencia: quem
decide e permanencia.py, com a regiao que o celular mandou. O mapa e uma
estimativa visual a partir do RSSI de cada ancora:

  - 3 ou mais ancoras ouvidas: trilateracao (a mesma de permanencia.py);
  - 2 ancoras: interseccao dos dois circulos (distancia estimada de cada uma).
    Dois circulos se cruzam em DOIS pontos espelhados pela reta entre as
    ancoras; sem uma terceira nao ha como saber o lado, entao cada aluno fica
    sempre do mesmo lado (sorteado pelo pseudonimo) - os pontos nao pulam;
  - 1 ancora: um ponto no circulo daquela distancia, num angulo fixo por aluno;
  - nenhuma: sem posicao (o aluno aparece so na lista).

Modulo puro, sem rede e sem relogio, como permanencia.py.
"""

import hashlib
import math

DISTANCIA_MAX_M = 8.0      # RSSI muito fraco daria dezenas de metros; o mapa corta aqui


def semente(aluno):
    """Numero fixo em [0, 1) para cada pseudonimo (lado e angulo estaveis)."""
    return int(hashlib.sha256(aluno.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


def distancia(sala, rssi):
    return min(DISTANCIA_MAX_M, sala.distancia(rssi))


def estimar(sala, leituras, aluno):
    """leituras: {ancora: rssi ou None}. Devolve ((x, y), metodo) ou (None, 'sem-sinal')."""
    ouvidas = [(i, leituras[i]) for i in sala.ancoras if leituras.get(i) is not None]
    if len(ouvidas) >= 3:
        pos = sala.trilaterar(dict(ouvidas))
        if pos is not None:
            return (pos[0], pos[1]), "trilateracao"
    if len(ouvidas) >= 2:
        # as duas mais fortes
        (a, ra), (b, rb) = sorted(ouvidas, key=lambda x: -x[1])[:2]
        return _dois_circulos(sala.ancoras[a], distancia(sala, ra),
                              sala.ancoras[b], distancia(sala, rb), semente(aluno)), "duas-ancoras"
    if len(ouvidas) == 1:
        a, r = ouvidas[0]
        d = distancia(sala, r)
        ang = semente(aluno) * 2 * math.pi
        x, y = sala.ancoras[a]
        return (x + d * math.cos(ang), y + d * math.sin(ang)), "uma-ancora"
    return None, "sem-sinal"


def _dois_circulos(p1, r1, p2, r2, s):
    """Interseccao de dois circulos. Sem interseccao (RSSI ruidoso), o ponto da
    reta entre as ancoras que melhor respeita a razao das distancias."""
    (x1, y1), (x2, y2) = p1, p2
    dx, dy = x2 - x1, y2 - y1
    d = math.hypot(dx, dy)
    if d < 1e-9:
        return (x1 + r1, y1)
    ux, uy = dx / d, dy / d                 # da ancora 1 para a 2
    nx, ny = -uy, ux                        # perpendicular
    a = (r1 ** 2 - r2 ** 2 + d ** 2) / (2 * d)
    h2 = r1 ** 2 - a ** 2
    if h2 < 0:
        # Sem interseccao (RSSI ruidoso): o ponto da reta das ancoras que erra
        # menos as duas distancias.
        if r1 + r2 <= d:                    # separados: entre as duas, na proporcao
            a = d * r1 / (r1 + r2)
        elif r1 > r2:                       # o circulo 2 dentro do 1: depois da ancora 2
            a = (r1 + d + r2) / 2
        else:                               # o 1 dentro do 2: antes da ancora 1
            a = (d - r1 - r2) / 2
        h = 0.0
    else:
        h = math.sqrt(h2)
    lado = 1 if s >= 0.5 else -1
    return (x1 + a * ux + lado * h * nx, y1 + a * uy + lado * h * ny)
