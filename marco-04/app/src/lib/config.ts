/**
 * Constantes de configuração do aplicativo — MARCO 4 (fluxo completo).
 *
 * Heartbeat a cada 1 s (o professor pediu 5 s no Marco 4; voltou a 1 s na entrega
 * final, para o mapa ao vivo e para a saída ser percebida a tempo na aula
 * comprimida); resumo dos 7 sensores a cada 5 s; comandos do atuador; relatório
 * da turma; modo segundo plano. Duas âncoras na sala (notebook e ESP32).
 *
 * O broker é o EMQX Cloud: só TLS, com usuário e senha. O endereço, a senha do
 * papel "app" e a chave pública do servidor ficam em segredos.ts, gerado por
 * marco-04/configurar.py e fora do git.
 *
 * O formato do heartbeat descende do ESP32 do Marco 2 (marco-02/aparelho): o
 * celular entrou no lugar dele sem mudar a regra do servidor.
 */

// Broker: MQTT dentro de WebSocket com TLS (wss://…:8084), usuário e senha.
export { BROKER_URL, CHAVE_PUBLICA_SERVIDOR, MQTT_SENHA, MQTT_USUARIO } from './segredos.ts';

export const TOPICO_BASE = 'ufg/ssu/presenca/alany/m4';

export const topicos = {
  heartbeat: (sala: string) => `${TOPICO_BASE}/${sala}/heartbeat`,
  estado: (sala: string, aluno: string) => `${TOPICO_BASE}/${sala}/estado/${aluno}`,
  aviso: (sala: string, aluno: string) => `${TOPICO_BASE}/${sala}/aviso/${aluno}`,
  turma: (codigo: string) => `${TOPICO_BASE}/turma/${codigo}`,
  // Marco 4
  sensor: (sala: string) => `${TOPICO_BASE}/${sala}/sensor`,
  comando: (sala: string, aluno: string) => `${TOPICO_BASE}/${sala}/comando/${aluno}`,
  comandoAck: (sala: string, aluno: string) => `${TOPICO_BASE}/${sala}/comando-ack/${aluno}`,
  comandoAckTodos: (sala: string) => `${TOPICO_BASE}/${sala}/comando-ack/+`,
  /** Retido, um por aluno: o servidor recebe mesmo se estava fora na hora. */
  cadastro: (aluno: string) => `${TOPICO_BASE}/cadastro/${aluno}`,
  /** Retido, selado para a chave do celular do professor dono da turma (só ele abre). */
  relatorio: (codigo: string, aparelho: string) => `${TOPICO_BASE}/relatorio/${codigo}/${aparelho}`,
  // Entrega final: login do professor (desafio, a senha não passa pelo broker) e
  // eliminação dos dados pedida pelo próprio estudante (LGPD).
  contaPedido: `${TOPICO_BASE}/conta/pedido`,
  contaProva: `${TOPICO_BASE}/conta/prova`,
  contaResposta: (pedidoId: string) => `${TOPICO_BASE}/conta/resposta/${pedidoId}`,
  contaCriar: `${TOPICO_BASE}/conta/criar`,
  lgpd: (aluno: string) => `${TOPICO_BASE}/lgpd/${aluno}`,
  lgpdFeito: (aluno: string) => `${TOPICO_BASE}/lgpd/${aluno}/feito`,
  // Intervalo do professor: o botão do app (assinado) e a situação (retida, do servidor)
  pausa: (turma: string) => `${TOPICO_BASE}/pausa/${turma}`,
  pausaEstado: (turma: string) => `${TOPICO_BASE}/pausa/${turma}/estado`,
};

// Salas que o servidor conhece (polígono e posição das âncoras ficam lá).
export const SALAS: Record<string, { ancoras: string[] }> = {
  // Duas âncoras: o notebook (anc-pc-1) e a ESP32 (anc-pc-2). A mesma lista está na sala
  // do servidor (config.exemplo.json). Âncora não ouvida vai como null.
  'sala-pc': { ancoras: ['anc-pc-1', 'anc-pc-2'] },
};
export const SALA_PADRAO = 'sala-pc';

// Âncora Bluetooth — o mesmo formato que ancora.py anuncia
export const BLE_EMPRESA = 0xffff;                     // código reservado para testes
export const BLE_PREFIXO = [0x50, 0x52, 0x53, 0x31];   // "PRS1"
export const BLE_JANELA_MS = 2000;      // mediana do RSSI nos últimos 2 s
export const BLE_SUMIU_MS = 4000;       // sem anúncio por 4 s: âncora não ouvida
export const BLE_MINIMO_AMOSTRAS = 3;   // abaixo disso a região fica indeterminada

// Distância-limite: perto do notebook é "na sala". O limiar é o RSSI medido a
// 1 m na calibração; a histerese evita oscilar na borda.
export const DISTANCIA_LIMITE_M = 1;
export const HISTERESE_DB = 5;          // entra acima do limiar, sai 5 dB abaixo
export const CALIBRACAO_MS = 8000;
export const EXPOENTE_PERDA = 2.2;      // para estimar a distância na tela

// Aparelho — mesmos valores do sketch.ino
export const RSSI_MIN = -105;            // faixa do controle de sinal
export const RSSI_MAX = -35;
export const RSSI_NAO_OUVIDA = -100;     // abaixo disso: âncora não ouvida
export const LIMIAR_ENTRADA = -70;       // histerese: entra DENTRO_ALCANCE
export const LIMIAR_SAIDA = -85;         // histerese: volta a FORA_ALCANCE
export const JANELA_MEDIA = 5;           // média móvel por âncora
export const INTERVALO_AMOSTRA_MS = 100;
export const INTERVALO_HEARTBEAT_MS = 1000;  // 1 s (o professor pediu 5 s no M4; ela voltou para 1 s em 02/12)
export const INTERVALO_SENSOR_MS = 5000;     // o resumo dos sensores segue a cada 5 s (janela maior, menos mensagens)
export const INTERVALO_TELA_MS = 500;        // a tela e a mediana do RSSI seguem a cada 0,5 s
export const VALIDADE_ESTADO_MS = 6000;      // resposta do servidor expira (vários heartbeats sem resposta)
export const MAX_FILA = 360;                 // 6 min de heartbeats retidos sem rede (1 por segundo)
export const MAX_DRENO_POR_BATIDA = 8;       // ao voltar a rede, a fila sai aos poucos (o broker limita ~11 msg/s)

// Posições de demonstração — as mesmas receitas dos potenciômetros no README do Marco 2
export const POSICOES: { nome: string; rssi: [number, number, number] }[] = [
  { nome: 'Dentro da sala', rssi: [-56, -56, -56] },
  { nome: 'Corredor', rssi: [-70, -49, -56] },
  { nome: 'Fora do prédio', rssi: [-105, -105, -105] },
];

// Turma
export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I/L
export const TAMANHO_CODIGO = 6;
export const ESPERA_TURMA_MS = 8000;        // quanto esperar a configuração publicada
// A demonstração simula a NOITE: 18:50 às 22:00 (190 min) com intervalo de 10 min às 20:20,
// na escala 50 do servidor: 228 s, intervalo de 108 s a 120 s (config.exemplo.json).
export const DURACAO_AULA_DEMO_S = 228;
export const INTERVALO_DEMO_S: [number, number] = [108, 120];

// Sensores do celular (Marco 4)
export const ACELEROMETRO_INTERVALO_MS = 100;   // 10 leituras por segundo
export const GIROSCOPIO_INTERVALO_MS = 100;     // 10 leituras por segundo
export const BAROMETRO_INTERVALO_MS = 1000;     // a pressão muda devagar
export const LUZ_INTERVALO_MS = 1000;
export const MAGNETOMETRO_INTERVALO_MS = 500;
export const MOVIMENTO_PARADO_G = 0.01;          // desvio-padrão abaixo disso = sobre a mesa

// Atuador (Marco 4)
export const PISCADAS_LANTERNA = 6;
export const PISCADA_MS = 350;
