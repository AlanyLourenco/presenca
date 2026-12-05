/**
 * Escuta a âncora por Bluetooth Low Energy.
 *
 * O celular só ESCUTA: varre os anúncios, separa os que têm o código de
 * empresa 0xFFFF e o prefixo "PRS1" (formato de prototipo-1/ancora/ancora.py)
 * e entrega o RSSI de cada um. Não conecta em nada e não transmite nada.
 *
 * Precisa de build nativo (APK): o Expo Go não traz módulo de Bluetooth.
 *
 * Marco 4: com a TELA APAGADA o Android pausa varredura sem filtro. Quando o
 * app vai para o segundo plano, a varredura recomeça COM filtro (empresa
 * 0xFFFF e prefixo "PRS1", feito no chip Bluetooth). Na frente, sem filtro,
 * porque em alguns celulares o filtro no chip descarta anúncios válidos.
 */
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import BleManager, { BleScanCallbackType, BleScanMatchMode, BleScanMode } from 'react-native-ble-manager';
import { BLE_EMPRESA, BLE_PREFIXO } from './config';

export interface Anuncio {
  ancora: string;     // anc-pc-<n>
  token: string;      // muda a cada 10–15 s na âncora
  rssi: number;
}

export type EstadoBle = 'iniciando' | 'sem-permissao' | 'desligado' | 'escutando' | 'erro';

const CHAVE_EMPRESA = BLE_EMPRESA.toString(16).padStart(4, '0');   // "ffff"

async function pedirPermissoes() {
  if (Platform.OS !== 'android') return true;
  // Localização também no Android 12+: sem a marca neverForLocation (ver
  // plugins/ble-sem-never-for-location.js) o sistema exige as duas.
  const pedidas = Number(Platform.Version) >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
       PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const r = await PermissionsAndroid.requestMultiple(pedidas);
  return pedidas.every((p) => r[p] === PermissionsAndroid.RESULTS.GRANTED);
}

function lerAnuncio(bytes: number[] | undefined, rssi: number): Anuncio | null {
  if (!bytes || bytes.length < BLE_PREFIXO.length + 5) return null;
  if (!BLE_PREFIXO.every((b, i) => bytes[i] === b)) return null;
  const n = bytes[BLE_PREFIXO.length];
  const token = bytes.slice(BLE_PREFIXO.length + 1, BLE_PREFIXO.length + 5)
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  return { ancora: `anc-pc-${n}`, token, rssi };
}

/*
 * UMA varredura só, compartilhada por todas as telas que escutam a âncora.
 * O Android bloqueia por 30 s o app que começa mais de 5 varreduras em 30 s
 * ("scanning too frequently") e, bloqueado, o celular não ouve nada. Antes cada
 * tela tinha a sua varredura e o evento "parou" (global) fazia todas
 * recomeçarem juntas. Agora: um único dono, e no mínimo 8 s entre dois inícios.
 */
type Ouvinte = { anuncio: (a: Anuncio) => void; estado: (e: EstadoBle) => void; qualquer: () => void };
const ouvintes = new Set<Ouvinte>();
let ultimoEstado: EstadoBle = 'iniciando';
let preparado: Promise<void> | null = null;
let varrendo = false;
// Inícios de varredura nos últimos 30 s: o Android bloqueia (por 30 s, em silêncio) o
// app que começa mais de 5 varreduras em 30 s. Guardamos no máximo 4.
let inicios: number[] = [];
const JANELA_INICIOS_MS = 30_000;
const MAX_INICIOS = 4;
// Cada anúncio de âncora ouvido também serve de relógio (ver segundo-plano.ts).
let aoAnuncioAncora: (() => void) | null = null;
export function aoOuvirAncora(f: (() => void) | null) { aoAnuncioAncora = f; }
let agendado: ReturnType<typeof setTimeout> | null = null;
let comFiltro = AppState.currentState !== 'active';
const INTERVALO_MIN_MS = 8000;   // espera para tentar de novo depois de um erro

/** Quanto falta para poder começar outra varredura sem o Android bloquear (0 = já pode). */
function esperaParaIniciar(agora = Date.now()) {
  inicios = inicios.filter((t) => agora - t < JANELA_INICIOS_MS);
  return inicios.length < MAX_INICIOS ? 0 : inicios[0] + JANELA_INICIOS_MS - agora;
}

function avisar(e: EstadoBle) {
  ultimoEstado = e;
  ouvintes.forEach((o) => o.estado(e));
}

function agendarVarredura(atraso = 0) {
  if (agendado || ouvintes.size === 0) return;
  const espera = Math.max(atraso, esperaParaIniciar(), 0);
  agendado = setTimeout(() => { agendado = null; varrer(); }, espera);
}

async function varrer() {
  if (varrendo || ouvintes.size === 0) return;
  if (esperaParaIniciar() > 0) return agendarVarredura();
  inicios.push(Date.now());
  try {
    await BleManager.scan({
      ...(comFiltro && Platform.OS === 'android' ? {
        manufacturerData: { manufacturerId: BLE_EMPRESA, manufacturerData: BLE_PREFIXO,
                            manufacturerDataMask: BLE_PREFIXO.map(() => 0xff) },
      } : {}),
      seconds: 0,                                   // até mandar parar
      allowDuplicates: true,                        // cada anúncio é uma amostra
      scanMode: BleScanMode.LowLatency,
      matchMode: BleScanMatchMode.Aggressive,
      callbackType: BleScanCallbackType.AllMatches,
      // Na frente, sem filtro de fabricante: em alguns celulares o filtro feito
      // no chip descarta anúncios que deveriam passar. A âncora é separada aqui
      // no JavaScript, pelo prefixo PRS1.
    });
    varrendo = true;
    avisar('escutando');
  } catch {
    avisar('erro');
    agendarVarredura(INTERVALO_MIN_MS);
  }
}

function preparar() {
  if (preparado) return preparado;
  preparado = (async () => {
    avisar('iniciando');
    if (!(await pedirPermissoes())) { preparado = null; return avisar('sem-permissao'); }
    await BleManager.start({ showAlert: false });
    BleManager.onDiscoverPeripheral((p) => {
      ouvintes.forEach((o) => o.qualquer());
      const dado = p.advertising?.manufacturerData?.[CHAVE_EMPRESA];
      const a = lerAnuncio(dado?.bytes, p.rssi);
      if (a) {
        ouvintes.forEach((o) => o.anuncio(a));
        try { aoAnuncioAncora?.(); } catch { /* a próxima tenta */ }
      }
    });
    // O Android encerra varreduras longas; recomeça sozinho, sem pressa.
    BleManager.onStopScan(() => { varrendo = false; agendarVarredura(1000); });
    // Frente ↔ segundo plano: recomeça a varredura com ou sem filtro.
    // Em segundo plano o React Native CONGELA os timers do JavaScript: o recomeço não
    // pode depender de setTimeout. Para e recomeça aqui mesmo; se o Android ainda não
    // deixar (mínimo entre dois inícios), a batida do segundo plano tenta de novo.
    AppState.addEventListener('change', (s) => {
      const filtrar = s !== 'active';
      if (filtrar === comFiltro) return;
      comFiltro = filtrar;
      if (!varrendo) return garantirVarredura();
      BleManager.stopScan().catch(() => {}).then(() => { varrendo = false; garantirVarredura(); });
    });
    BleManager.onDidUpdateState(({ state }) => {
      if (state === 'on') agendarVarredura();
      else { varrendo = false; avisar('desligado'); }
    });
    const estado = await BleManager.checkState();
    if (estado === 'on') await varrer();
    else {
      avisar('desligado');
      if (Platform.OS === 'android') BleManager.enableBluetooth().catch(() => {});
    }
  })().catch(() => { preparado = null; avisar('erro'); });
  return preparado;
}

/**
 * Religa a varredura se ela parou, SEM timer: chamada pela batida do serviço em
 * segundo plano (tela apagada), quando os setTimeout do JavaScript não rodam.
 */
export function garantirVarredura() {
  if (varrendo || !preparado || ouvintes.size === 0) return;
  if (esperaParaIniciar() > 0) return;   // a próxima batida tenta
  varrer();
}

/**
 * Começa a escutar. Devolve a função que para. `aoEstado` informa se falta
 * permissão, se o Bluetooth está desligado ou se está escutando.
 */
export function escutarAncora(aoAnuncio: (a: Anuncio) => void, aoEstado: (e: EstadoBle) => void,
                              aoQualquer: () => void = () => {}) {
  const eu: Ouvinte = { anuncio: aoAnuncio, estado: aoEstado, qualquer: aoQualquer };
  ouvintes.add(eu);
  aoEstado(ultimoEstado);
  preparar().then(() => { if (!varrendo) agendarVarredura(); });
  return () => {
    ouvintes.delete(eu);
    // A varredura continua enquanto houver tela ouvindo (troca de tela não
    // para e recomeça). Sem ninguém, para depois de 3 s.
    setTimeout(() => {
      if (ouvintes.size === 0 && varrendo) { varrendo = false; BleManager.stopScan().catch(() => {}); }
    }, 3000);
  };
}
