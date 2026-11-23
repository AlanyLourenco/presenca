/**
 * Lê o hardware do celular para sensores.ts: acelerômetro, giroscópio,
 * barômetro, luz ambiente, magnetômetro e contador de passos (expo-sensors) e
 * bateria (expo-battery). Só
 * durante a aula. Sensor que o celular não tem fica de fora (vai null).
 */
import * as Battery from 'expo-battery';
import { Accelerometer, Barometer, Gyroscope, LightSensor, Magnetometer, Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  ACELEROMETRO_INTERVALO_MS, BAROMETRO_INTERVALO_MS, GIROSCOPIO_INTERVALO_MS, LUZ_INTERVALO_MS,
  MAGNETOMETRO_INTERVALO_MS,
} from './config';
import { ResumoEscalar, ResumoMovimento, ResumoPassos, type Bateria } from './sensores';

export interface Disponiveis { giroscopio: boolean; barometro: boolean; luz: boolean; magnetometro: boolean; passos: boolean }
export interface Agora { rotacao?: number; hPa?: number; lux?: number; uT?: number; passos?: number }

interface SensorExpo<T> {
  isAvailableAsync(): Promise<boolean>;
  setUpdateInterval(ms: number): void;
  addListener(f: (m: T) => void): { remove(): void };
}

export function useSensores(ativo: boolean) {
  const movimento = useRef(new ResumoMovimento());
  const giroscopio = useRef(new ResumoEscalar());
  const barometro = useRef(new ResumoEscalar());
  const luz = useRef(new ResumoEscalar());
  const magnetometro = useRef(new ResumoEscalar());
  const passos = useRef(new ResumoPassos());
  const bateria = useRef<Bateria | null>(null);
  const [disponivel, setDisponivel] = useState<boolean | null>(null);
  const [outros, setOutros] = useState<Disponiveis>({ giroscopio: false, barometro: false, luz: false, magnetometro: false, passos: false });
  const [ultimo, setUltimo] = useState<{ x: number; y: number; z: number } | null>(null);
  const [agora, setAgora] = useState<Agora>({});

  useEffect(() => {
    if (!ativo) return;
    let assinatura: { remove(): void } | null = null;
    let mostrado = 0;
    Accelerometer.isAvailableAsync().then((ok) => {
      setDisponivel(ok);
      if (!ok) return;
      Accelerometer.setUpdateInterval(ACELEROMETRO_INTERVALO_MS);
      assinatura = Accelerometer.addListener(({ x, y, z }) => {
        movimento.current.leitura(x, y, z);
        const agora = Date.now();
        if (agora - mostrado > 500) { mostrado = agora; setUltimo({ x, y, z }); }   // a tela não precisa de 10/s
      });
    }).catch(() => setDisponivel(false));

    // Giroscópio, barômetro e luz: cada um só se o celular tiver.
    const extras: { remove(): void }[] = [];
    let mostradoExtra = 0;
    const mostrar = (parte: Agora) => {
      const t = Date.now();
      if (t - mostradoExtra > 700) { mostradoExtra = t; setAgora((a) => ({ ...a, ...parte })); }
    };
    async function ligar<T>(nome: Exclude<keyof Disponiveis, 'passos'>, sensor: SensorExpo<T>, intervalo: number, ao: (m: T) => void) {
      try {
        if (!(await sensor.isAvailableAsync())) return;
        sensor.setUpdateInterval(intervalo);
        extras.push(sensor.addListener(ao));
        setOutros((o) => ({ ...o, [nome]: true }));
      } catch { /* sem o sensor */ }
    }
    ligar<{ x: number; y: number; z: number }>('giroscopio', Gyroscope, GIROSCOPIO_INTERVALO_MS, ({ x, y, z }) => {
      giroscopio.current.vetor(x, y, z);
      mostrar({ rotacao: Math.sqrt(x * x + y * y + z * z) });
    });
    ligar<{ pressure: number }>('barometro', Barometer, BAROMETRO_INTERVALO_MS, ({ pressure }) => {
      barometro.current.leitura(pressure);
      mostrar({ hPa: pressure });
    });
    ligar<{ x: number; y: number; z: number }>('magnetometro', Magnetometer, MAGNETOMETRO_INTERVALO_MS, ({ x, y, z }) => {
      magnetometro.current.vetor(x, y, z);
      mostrar({ uT: Math.sqrt(x * x + y * y + z * z) });
    });
    // Contador de passos: pede "Atividade física" uma vez; sem ela, fica de fora.
    (async () => {
      try {
        if (!(await Pedometer.isAvailableAsync())) return;
        if (!(await Pedometer.requestPermissionsAsync()).granted) return;
        extras.push(Pedometer.watchStepCount(({ steps }) => {
          passos.current.leitura(steps);
          setAgora((a) => ({ ...a, passos: steps }));
        }));
        passos.current.leitura(0);
        setOutros((o) => ({ ...o, passos: true }));
      } catch { /* sem contador de passos */ }
    })();
    if (Platform.OS === 'android') {
      ligar<{ illuminance: number }>('luz', LightSensor, LUZ_INTERVALO_MS, ({ illuminance }) => {
        luz.current.leitura(illuminance);
        mostrar({ lux: illuminance });
      });
    }

    const lerBateria = async () => {
      try {
        const [nivel, estado] = await Promise.all([Battery.getBatteryLevelAsync(), Battery.getBatteryStateAsync()]);
        bateria.current = {
          nivel,
          carregando: estado === Battery.BatteryState.CHARGING || estado === Battery.BatteryState.FULL,
        };
      } catch { bateria.current = null; }
    };
    lerBateria();
    const nivelMudou = Battery.addBatteryLevelListener(lerBateria);
    const estadoMudou = Battery.addBatteryStateListener(lerBateria);
    return () => {
      assinatura?.remove();
      extras.forEach((x) => x.remove());
      nivelMudou.remove();
      estadoMudou.remove();
    };
  }, [ativo]);

  return { movimento, giroscopio, barometro, luz, magnetometro, passos, bateria, disponivel, outros, ultimo, agora };
}
