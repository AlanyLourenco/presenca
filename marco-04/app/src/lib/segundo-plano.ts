/**
 * Modo SEGUNDO PLANO — Marco 4 ("o app precisa funcionar com a tela apagada").
 *
 * No Android, quando a tela apaga, os relógios do JavaScript (setInterval)
 * param. O que mantém o app vivo é um SERVIÇO EM PRIMEIRO PLANO: uma
 * notificação fixa "Aula em andamento" que o sistema não pode matar.
 *
 * Usamos o serviço do expo-location porque é o módulo oficial do Expo. A
 * LOCALIZAÇÃO É DESCARTADA: o callback só serve de relógio (um a cada ~1 s)
 * para medir e mandar o heartbeat. Nenhuma coordenada é lida, guardada ou
 * enviada — GPS continua fora do projeto (CLAUDE.md, "não propor de novo").
 *
 * O Bluetooth com a tela apagada é tratado em ble.ts (varredura com filtro).
 */
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { aoOuvirAncora, garantirVarredura } from './ble';
import { INTERVALO_HEARTBEAT_MS } from './config';
import { mqtt } from './mqtt';

const TAREFA = 'presenca-batida-em-segundo-plano';
let batida: (() => void) | null = null;

// Precisa ser definida no carregamento do módulo (importado em _layout.tsx).
TaskManager.defineTask(TAREFA, async () => {
  // Com a tela apagada os timers do JavaScript param: esta batida é o único relógio.
  // Ela também religa a varredura Bluetooth, que o Android pode ter parado.
  try { garantirVarredura(); } catch { /* sem Bluetooth: a batida segue */ }
  try { mqtt.garantir(); } catch { /* sem rede: a fila guarda */ }
  try { batida?.(); } catch { /* a próxima batida tenta de novo */ }
});

// Com a tela apagada, o Android (testado num Galaxy S23) só entrega a localização a
// cada ~30 s: sozinho, esse relógio deixaria o servidor 30 s sem notícia. Mas a
// varredura Bluetooth COM FILTRO continua entregando os anúncios das âncoras (~10/s)
// ao JavaScript. Então cada anúncio ouvido também bate; `bater` só manda 1 por segundo.
// Longe das âncoras não há anúncio: aí vale o relógio da localização.
let ultimaPorAnuncio = 0;
aoOuvirAncora(() => {
  const t = Date.now();
  if (t - ultimaPorAnuncio < 250) return;
  ultimaPorAnuncio = t;
  batida?.();
});

/** A aula registra aqui o que fazer a cada batida (medir e mandar). */
export function aoBater(f: (() => void) | null) {
  batida = f;
}

export type EstadoSegundoPlano = 'desligado' | 'ligado' | 'sem-permissao' | 'erro';

/**
 * Liga o serviço. Pede a localização "o tempo todo" (Android exige para o
 * serviço continuar com a tela apagada); o estudante escolhe na tela do sistema.
 */
export async function ligarSegundoPlano(): Promise<EstadoSegundoPlano> {
  try {
    const frente = await Location.requestForegroundPermissionsAsync();
    if (frente.status !== 'granted') return 'sem-permissao';
    const fundo = await Location.requestBackgroundPermissionsAsync();
    if (fundo.status !== 'granted') return 'sem-permissao';
    if (await Location.hasStartedLocationUpdatesAsync(TAREFA)) return 'ligado';
    await Location.startLocationUpdatesAsync(TAREFA, {
      // Não queremos a posição, só o relógio. Lowest = PRIORITY_PASSIVE no Android, que só
      // entrega quando OUTRO app pede localização (o relógio pararia). Low = baixo consumo
      // (rede/Wi-Fi), mas ativo: entrega no ritmo pedido.
      accuracy: Location.Accuracy.Low,
      timeInterval: INTERVALO_HEARTBEAT_MS,
      distanceInterval: 0,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: 'Presença: aula em andamento',
        notificationBody: 'Medindo a sua permanência na sala pelo Bluetooth. A localização não é usada.',
        killServiceOnDestroy: true,
      },
    });
    return 'ligado';
  } catch {
    return 'erro';
  }
}

/** Já tem as permissões? (para ligar sozinho quando a aula começa, sem perguntar de novo) */
export async function segundoPlanoPermitido() {
  try {
    const f = await Location.getForegroundPermissionsAsync();
    const b = await Location.getBackgroundPermissionsAsync();
    return f.status === 'granted' && b.status === 'granted';
  } catch { return false; }
}

export async function desligarSegundoPlano() {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TAREFA)) await Location.stopLocationUpdatesAsync(TAREFA);
  } catch { /* já estava desligado */ }
}
