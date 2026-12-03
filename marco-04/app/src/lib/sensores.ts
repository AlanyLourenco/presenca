/**
 * Sensores do celular — Marco 4 ("o app acessa pelo menos 1 sensor e esse dado
 * vai para o broker").
 *
 * ACELERÔMETRO (a IMU do celular): o que interessa não é a aceleração em si, e
 * sim se o celular se MEXE. Um celular que ficou parado sobre a mesa a aula
 * inteira, sem nenhum movimento de quem o carrega, é indício de aparelho
 * emprestado ou deixado na sala — a mitigação de "empréstimo de aparelho" que
 * o projeto previa (variância da IMU + revisão do professor). O app manda o
 * desvio-padrão do módulo da aceleração na janela de cada envio de sensor (5 s).
 *
 * BATERIA: quando o celular some, o servidor consegue dizer "provavelmente
 * bateria" pela última leitura, em vez de adivinhar pelo formato do RSSI
 * (que o projeto rejeitou).
 *
 * GIROSCÓPIO (a outra metade da IMU): rotação média em rad/s. Junto com o
 * acelerômetro, separa "celular na mão/no bolso de quem anda" de "largado".
 *
 * BARÔMETRO: pressão do ar média (hPa). Todos na mesma sala têm quase a mesma
 * pressão; o servidor compara com a MEDIANA da turma na aula e marca quem está
 * ~0,35 hPa longe (≈ 3 m, outro andar) — indício do token repassado para quem
 * está em outra sala do prédio.
 *
 * LUZ AMBIENTE (só Android): lux médio. Bolso ou mochila ≈ 0 lx; sobre a mesa
 * da sala, centenas. Ajuda o professor a ler o "celular parado".
 *
 * PASSOS (contador de passos do celular): quantos passos entre dois heartbeats
 * e a cadência (passos por minuto, a "velocidade" que dá para medir sem GPS).
 * Aluno sentado: 0. Quem anda dezenas de passos no meio da aula saiu ou chegou.
 *
 * MAGNETÔMETRO: módulo do campo magnético (µT). Cada sala tem uma "assinatura"
 * (vigas de aço, fiação, mesas de metal); o servidor compara com a mediana da
 * turma, como faz com o barômetro.
 *
 * Módulo puro: a leitura do hardware fica em usar-sensores.ts.
 */
import { MOVIMENTO_PARADO_G } from './config.ts';

/** Acumula as leituras do acelerômetro entre dois heartbeats. */
export class ResumoMovimento {
  private n = 0;
  private soma = 0;
  private somaQuadrados = 0;

  /** Uma leitura do acelerômetro, em g (x, y, z). */
  leitura(x: number, y: number, z: number) {
    if (![x, y, z].every(Number.isFinite)) return;
    const modulo = Math.sqrt(x * x + y * y + z * z);
    this.n++;
    this.soma += modulo;
    this.somaQuadrados += modulo * modulo;
  }

  /** Fecha a janela: devolve o resumo e recomeça. null se não houve leitura. */
  fechar(): { movimento: number; amostras: number; parado: boolean } | null {
    if (this.n === 0) return null;
    const media = this.soma / this.n;
    const variancia = Math.max(0, this.somaQuadrados / this.n - media * media);
    const movimento = Math.round(Math.sqrt(variancia) * 10000) / 10000;
    const r = { movimento, amostras: this.n, parado: movimento < MOVIMENTO_PARADO_G };
    this.n = 0;
    this.soma = 0;
    this.somaQuadrados = 0;
    return r;
  }
}

/** Média de um sensor escalar entre dois heartbeats (giroscópio, barômetro, luz). */
export class ResumoEscalar {
  private n = 0;
  private soma = 0;

  leitura(v: number) {
    if (!Number.isFinite(v) || v < 0) return;
    this.n++;
    this.soma += v;
  }

  /** Para o giroscópio: o módulo da velocidade angular (rad/s). */
  vetor(x: number, y: number, z: number) {
    if (![x, y, z].every(Number.isFinite)) return;
    this.leitura(Math.sqrt(x * x + y * y + z * z));
  }

  fechar(casas = 3): { media: number; amostras: number } | null {
    if (this.n === 0) return null;
    const f = 10 ** casas;
    const r = { media: Math.round((this.soma / this.n) * f) / f, amostras: this.n };
    this.n = 0;
    this.soma = 0;
    return r;
  }
}

/** Passos dados entre dois heartbeats, a partir do contador acumulado do celular. */
export class ResumoPassos {
  private base: number | null = null;
  private ultimo = 0;
  private inicioMs = Date.now();

  /** total = passos desde que o contador começou a ser ouvido (cresce sempre). */
  leitura(total: number) {
    if (!Number.isFinite(total) || total < 0) return;
    if (this.base === null || total < this.base) this.base = total;
    this.ultimo = total;
  }

  fechar(agoraMs = Date.now()): { passos: number; porMinuto: number } | null {
    if (this.base === null) return null;
    const passos = Math.max(0, this.ultimo - this.base);
    const minutos = Math.max((agoraMs - this.inicioMs) / 60000, 1 / 60);
    const r = { passos, porMinuto: Math.round(passos / minutos) };
    this.base = this.ultimo;
    this.inicioMs = agoraMs;
    return r;
  }
}

export interface Bateria { nivel: number; carregando: boolean }

export interface Extras {
  giroscopio?: { media: number; amostras: number } | null;
  barometro?: { media: number; amostras: number } | null;
  luz?: { media: number; amostras: number } | null;
  passos?: { passos: number; porMinuto: number } | null;
  magnetometro?: { media: number; amostras: number } | null;
}

/** presenca.sensor.v1 */
export function montarSensor(id: { aluno: string; deviceId: string; turma: string }, bootId: string,
                             n: number, agoraMs: number,
                             acelerometro: ReturnType<ResumoMovimento['fechar']>,
                             bateria: Bateria | null, extras: Extras = {}) {
  return {
    eventType: 'presenca.sensor.v1' as const,
    sensorId: `${id.deviceId}#${bootId}#${n}`,
    aluno: id.aluno,
    deviceId: id.deviceId,
    turma: id.turma,
    medidoEmMs: Math.round(agoraMs),
    acelerometro,
    bateria: bateria && Number.isFinite(bateria.nivel) && bateria.nivel >= 0
      ? { nivel: Math.round(bateria.nivel * 100) / 100, carregando: bateria.carregando }
      : null,
    giroscopio: extras.giroscopio ? { rotacao: extras.giroscopio.media, amostras: extras.giroscopio.amostras } : null,
    barometro: extras.barometro && extras.barometro.media > 0 && extras.barometro.media <= 1200
      ? { hPa: extras.barometro.media, amostras: extras.barometro.amostras } : null,
    luz: extras.luz ? { lux: extras.luz.media, amostras: extras.luz.amostras } : null,
    passos: extras.passos ? { passos: extras.passos.passos, porMinuto: extras.passos.porMinuto } : null,
    magnetometro: extras.magnetometro && extras.magnetometro.media <= 2000
      ? { uT: extras.magnetometro.media, amostras: extras.magnetometro.amostras } : null,
  };
}
