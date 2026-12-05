# Manual técnico — Presença, Marco 4

Para quem vai manter, estender ou auditar o sistema. Como instalar: [`INSTALACAO.md`](INSTALACAO.md).
Visão geral e entrega: [`README.md`](README.md).

## 1. Componentes

| Componente | Onde | Linguagem | Papel |
|---|---|---|---|
| Âncora anc-pc-1 | `ancora/ancora.py` | Python (WinRT Bluetooth) | farol BLE no notebook |
| Âncora anc-pc-2 | `esp32-ancora/esp32-ancora.ino` | C++ (Arduino, ESP32) | o mesmo farol numa placa de tomada (ESP32 DOIT DevKit V1) |
| App | `app/` | TypeScript (React Native / Expo SDK 57) | aluno: mede, sente, atua; professor: turma, calibração, relatório, comandos |
| Broker | EMQX Cloud Serverless | — | MQTT com TLS (8883) e WebSocket com TLS (8084), senha por papel |
| Servidor | `servidor/` | Python 3.10+ | confere, decide a permanência, grava, publica relatório, API |
| Banco | `banco/schema.sql` | PostgreSQL 16 + TimescaleDB 2.17 | eventos temporais + dados relacionais |
| Contratos | `contrato/v1/*.schema.json` | JSON Schema 2020-12 | formato de cada mensagem |

### Módulos do servidor

| Arquivo | Responsabilidade |
|---|---|
| `permanencia.py` | **regra pura** (sem rede, sem relógio): classificação de cada heartbeat e máquina de estados, refeita sobre o log inteiro a cada mensagem |
| `seguranca.py` | envelope assinado (Ed25519), token da âncora (HMAC), identidade a partir da chave |
| `servidor.py` | MQTT, validação, sessões, avisos, comandos, vigia (silêncio, âncora muda), recuperação, painel no terminal |
| `banco.py` | `Banco` (PostgreSQL, fila de gravação, leitura com tempo limite) e `BancoMemoria` (mesma interface, testes e `--sem-banco`) |
| `relatorio.py` | monta `presenca.relatorio.v1` e o CSV, funções puras |
| `api.py` | **painel web do professor** + API HTTP em `127.0.0.1:8090`; login (`Acesso`) por **conta de professor** (e-mail e senha) ou pela credencial de administrador (`segredos.json → painel`, vê todas as turmas); sessão por cookie `HttpOnly`/`SameSite=Strict` (8 h) ligada à conta, 5 erros = 1 min de espera, `Bearer <senha do admin>` para scripts; cada professor só vê, comanda e apaga alunos das **suas** turmas (403 nas outras) |
| `contas.py` | contas de professor: senha guardada só como `scrypt(senha, sal)` (N=2¹⁴, r=8, p=1), e-mail único, turmas vinculadas por código; **login do app por desafio** (o app prova que conhece a senha com `HMAC(scrypt(senha, sal), nonce)`; a senha não passa pelo broker; e-mail inexistente recebe um sal falso estável) |
| `painel/` | `entrar.html`, `criar-conta.html` e `index.html` (página única em JavaScript puro, sem dependências): visão geral, turma, histórico do aluno, segurança, **conta** (turmas da conta, trocar senha, tema claro/escuro/sistema) |

### Módulos do app (`app/src/lib`)

| Arquivo | Responsabilidade |
|---|---|
| `ble.ts`, `usar-ancora.ts` | busca BLE (com filtro do fabricante em segundo plano), leitura e calibração por âncora |
| `aparelho.ts` | medidor de RSSI multiâncora (média móvel + histerese), montagem do heartbeat v3, fila sem rede |
| `usar-aparelho.ts` | o relógio de 1 s (`bater()`): heartbeat a cada 1 s e sensor a cada 5 s, chamado pela tela **e** pela tarefa de segundo plano; a fila sem rede sai aos poucos (8 por batida) |
| `segundo-plano.ts` | tarefa `presenca-batida-em-segundo-plano` (serviço em primeiro plano do Android) |
| `sensores.ts`, `usar-sensores.ts` | acelerômetro (variância a 10 Hz), giroscópio (rotação média a 10 Hz), barômetro (hPa, 1 Hz), magnetômetro (µT, 2 Hz), contador de passos (passos e cadência), luz ambiente (lx, 1 Hz, só Android) e bateria → `presenca.sensor.v1` |
| `comandos.ts`, `usar-comandos.ts` | confere o comando, executa (vibrar, notificação, lanterna) e confirma |
| `relatorio.ts` | abre e confere o relatório, gera o CSV |
| `assinatura.ts`, `identidade.ts` | chave Ed25519 do aparelho (armazenamento seguro) e envelope |
| `turma.ts`, `rede-turma.ts`, `db.ts` | turma assinada pelo professor, grade, SQLite local |
| `perfil.ts` | perfil do estudante (nome, matrícula, e-mail; **sem senha**, a identidade continua sendo a chave), cadastro automático por turma, métricas da aba Perfil |
| `conta-cripto.ts`, `conta.ts`, `sessao-admin.ts` | login do professor com a conta do painel (desafio), pedido de eliminação dos dados pelo próprio estudante (LGPD) |

## 2. Broker MQTT (EMQX Cloud)

O broker é o intermediário de publicar/assinar entre os celulares, o servidor e o app do professor:
quem publica não conecta direto em quem lê. Assim celulares no 4G/Wi-Fi e o servidor no notebook se
falam saindo só para a internet. O projeto **não usa RabbitMQ**: usa MQTT num broker gerenciado.

| Item | Valor |
|---|---|
| serviço | **EMQX Cloud Serverless** (região eu-central-1, Frankfurt), plano gratuito com limite de gasto US$ 0 |
| endereço | `<deployment>.eu-central-1.emqxsl.com` (em `segredos.json → broker`, fora do Git) |
| portas | **8883** MQTT sobre TLS · **8084** MQTT sobre WebSocket com TLS, caminho `/mqtt` (passa na rede da faculdade, que bloqueia 1883) |
| autenticação | usuário e senha por papel, cadastrados no console (*Access Control → Authentication*): `presenca-servidor`, `presenca-app` e um usuário do professor |
| clientes | servidor: `paho-mqtt` (Python); app: `paho-mqtt` (JavaScript, WSS); monitores e simulados: `paho-mqtt` (Python) |
| QoS | 0 na telemetria (heartbeat, sensor); 1 em estado, aviso, comando, turma, cadastro, relatório, contas, pausa e LGPD |
| retidas | `turma/<codigo>`, `cadastro/<aluno>`, `relatorio/<turma>/<aparelho>` (quem conecta depois recebe na hora) |
| limites medidos no plano grátis | **10 assinaturas por conexão** (a 11ª volta "Unspecified error"; o servidor usa 9) e **~11 mensagens/s por conexão** (sonda `ataques/sonda.py`) |
| console | `https://cloud-intl.emqx.com/console/` → deployment → *Overview* (conexões, msg/s), *Clients* (quem está conectado e com qual usuário), *Access Control* |

**Por que MQTT/EMQX.** MQTT foi feito para IoT: cabeçalho mínimo, conexão persistente, QoS,
mensagens retidas e bibliotecas prontas para ESP32 (`PubSubClient`), Python e JavaScript. RabbitMQ
é um broker de filas AMQP voltado a servidores; falaria MQTT só por plugin e exigiria hospedar e expor
o serviço com TLS por conta própria. O broker público usado no Marco 2 não tinha senha; o HiveMQ Cloud
deixou de ter plano gratuito; o EMQX Cloud oferece TLS, senha por usuário e WebSocket sem custo.

**O broker não é confiável por projeto.** Toda carga vai assinada (Ed25519, §5) e os dados pessoais
vão selados (X25519): quem tiver a senha do papel `app` vê o tráfego, mas não lê nomes nem forja
mensagens. Para ver o tráfego cru: `apresentacao/final/monitores/broker_vivo.py` (só local) ou
`ancora/escutar.py` para os anúncios BLE. Limpar as retidas: `python ataques/limpar_broker.py`.

## 2.1 Tópicos MQTT

Base: `ufg/ssu/presenca/alany/m4`. `<sala>` = `sala-pc`.

| Tópico | Quem publica → quem lê | Contrato | QoS / retido |
|---|---|---|---|
| `<base>/<sala>/heartbeat` | celular → servidor | `presenca.heartbeat.v3` | 0 |
| `<base>/<sala>/sensor` | celular → servidor | `presenca.sensor.v1` | 0 |
| `<base>/<sala>/estado/<aluno>` | servidor → celular | `presenca.estado.v1` | 1 |
| `<base>/<sala>/aviso/<aluno>` | servidor → celular | `presenca.aviso.v1` | 1 |
| `<base>/<sala>/comando/<aluno>` | servidor ou professor → celular | `presenca.comando.v1` | 1 |
| `<base>/<sala>/comando-ack/<aluno>` | celular → servidor e professor | `presenca.comando.ack.v1` | 1 |
| `<base>/cadastro/<aluno>` | celular → servidor | `presenca.cadastro.v2` (nome e matrícula **cifrados para a chave do servidor**; o v1 em texto claro ainda é aceito e apagado do broker) | 1, **retido** |
| `<base>/relatorio/<turma>/<aparelho>` | servidor → celular de cada professor dono da turma | `presenca.relatorio.selado.v1` (o relatório **cifrado para a chave daquele celular**) | 1, **retido** |
| `<base>/pausa/<turma>` · `<base>/pausa/<turma>/estado` | app do professor → servidor · servidor → apps | `presenca.pausa.v1` (com validade de 2 min e id único) · estado do intervalo | 1 |
| `<base>/turma/<codigo>` | professor → celulares | `presenca.turma.v1` | 1, **retido** |
| `<base>/conta/pedido`, `<base>/conta/prova` | app do professor → servidor | `presenca.conta.pedido.v1`, `presenca.conta.prova.v1` | 1 |
| `<base>/conta/criar` | app do professor → servidor (criar a conta pelo app) | `presenca.conta.criar.v1`: nome, e-mail, sal e o resumo `scrypt(senha, sal)` **cifrado para a chave do servidor** (ECDH X25519 a partir da chave Ed25519 fixada no app + HMAC-SHA256 como fluxo e etiqueta; `app/src/lib/cifra-conta.ts` ↔ `servidor/seguranca.py abrir_resumo`). A senha não sai do celular; resposta `presenca.conta.resultado.v1` e o aparelho já fica logado | 1 |
| `<base>/conta/resposta/<pedidoId>` | servidor → app do professor | `presenca.conta.desafio.v1`, `presenca.conta.resultado.v1` | 1 |
| `<base>/lgpd/<aluno>` | celular → servidor | `presenca.apagar.v1` | 1 |
| `<base>/lgpd/<aluno>/feito` | servidor → celular | `presenca.apagar.feito.v1` | 1 |

Toda carga vai dentro de um `seguranca.envelope.v1` (§5). O tópico entra na assinatura: uma
mensagem copiada para outro tópico não confere.

## 3. Contratos (`contrato/v1`)

| Contrato | Campos principais |
|---|---|
| `presenca.heartbeat.v3` | `eventId` (`device#boot#seq`), `aluno`, `turma`, `aulaId`, `bootId`, `sequence`, `eventTimeMs`, `state` (`DENTRO_ALCANCE`/`FORA_ALCANCE`), `ancoras[] {id, rssi, token}`, `bufferizado` |
| `presenca.sensor.v1` | `sensorId`, `aluno`, `turma`, `acelerometro {movimento, amostras, parado}`, `bateria {nivel 0–1, carregando}`, e opcionais (podem vir `null`): `giroscopio {rotacao, amostras}`, `barometro {hPa, amostras}`, `luz {lux, amostras}`, `passos {passos, porMinuto}`, `magnetometro {uT, amostras}` |
| `presenca.comando.v1` | `comandoId`, `aluno`, `turma`, `tipo` (`vibrar`\|`chamar`\|`lanterna`), `texto`, `emitidoEmMs`, `validadeS` (5–600) |
| `presenca.comando.ack.v1` | `comandoId`, `aluno`, `resultado` (`executado`\|`respondido`\|`recusado`\|`vencido`), `emMs`, `detalhe` |
| `presenca.cadastro.v2` | `aluno`, `turma`, `emMs`, `pessoal` (selo: `{nome, matricula}` cifrado para o servidor) — o v1 (legado) levava `nome` e `matricula` em claro |
| `presenca.relatorio.selado.v1` | `turma`, `aparelho`, `emitidoEmMs`, `selo` (o `presenca.relatorio.v1` cifrado para o celular do professor) |
| `presenca.relatorio.v1` | `turma`, `geradoEmMs`, `aulas[] {aulaId, inicioMs, emAndamento, alunos[] {aluno, nome, matricula, estado, percentual, aprovado, dentroS, perdoadoS, mensagens, celularParado, bateria, ultimoContatoMs}}` |
| `presenca.turma.v1` | grade, sala, âncoras, `limiares` por âncora (calibração), aula de demonstração |

O servidor aceita heartbeat **v2** (Marco 3) e **v3**. Os exemplos em `contrato/v1/exemplos`
são validados pelos testes.

## 4. Regra de permanência

Parâmetros em valores **reais**, divididos por `escala` (padrão 50). A "aula" da demonstração é a
**noite inteira**, como na faculdade: 18:50 às 22:00, com intervalo de 10 min às 20:20.
Os tempos de quem está **fora** da sala (tolerância, avisos, margem de volta) usam
`escala_ausencia` (padrão 12) em vez de `escala`: andar até a porta e voltar leva o mesmo tempo em
qualquer escala, e com ÷50 a tolerância virava 18 s, sem tempo de voltar depois do aviso.

| Parâmetro | Valor real | Na demo (÷50) |
|---|---|---|
| duração (`duracao_aula_s`) | 190 min (18:50 → 22:00) | 228 s |
| intervalo da agenda (`intervalo_inicio_s`, `intervalo_s`) | 20:20 → 20:30 | 108 s → 120 s |
| margem de volta depois do intervalo (`margem_volta_s`) | 5 min | 25 s (escala de ausência) |
| persistência para entrar/sair | 30 s | 0,6 s (na prática, 1 heartbeat) |
| orçamento de ausência por sessão (banheiro, telefonema…) | 15 min | 75 s (escala de ausência) |
| avisos | 10 e 13 min fora | 50 s e 65 s (escala de ausência) |
| requalificação no retorno | `min(30 min, restante)` | 36 s |
| presença mínima | 75 % do tempo **sem** os intervalos | 75 % |
| heartbeat | 1 s (app e `intervalo_heartbeat_s`) | — |

Estados: `FORA` · `PRESENTE` · `AUSENCIA_TOLERADA` · `PAUSA_PROGRAMADA`.

**Banheiro** = automático: a saída gasta o orçamento de 15 min da sessão, com avisos aos 10 e 13 min;
o aluno não faz nada. **Intervalo** (`PAUSA_PROGRAMADA`) = congela a turma inteira: ninguém soma
presença nem gasta tolerância, e o tempo do intervalo sai do denominador. Entra sozinho pela agenda
e o professor também tem o botão **Iniciar intervalo / Retomar aula** (painel: tela da turma; app:
área do professor, mensagem `presenca.pausa.v1` assinada pelo aparelho que entrou com a conta). Na
primeira vez que o professor mexe numa aula, a agenda dela vira manual: o intervalo da agenda que já
começou fica, o que ainda não começou sai (ele adiantou). No fim do intervalo, quem está na sala volta
a `PRESENTE`; quem está fora fica em `AUSENCIA_TOLERADA` com **margem** (`margemRestanteS` no estado):
só depois dela a tolerância volta a correr. Quem estava no banheiro quando o intervalo começou gasta
só o tempo antes dele. Limite: os intervalos apertados no botão ficam na memória do servidor; se ele
for reiniciado no meio da aula, volta a valer a agenda. A cada heartbeat aceito, o servidor
**refaz a linha do tempo inteira** a partir do log da sessão (`permanencia.py`). Duplicado,
atrasado ou fora de ordem entra na posição certa e o resultado é o mesmo; por isso recuperar
depois de reiniciar é só reler os eventos do banco.

**Dentro ou fora**, com menos de 3 âncoras: vale a região decidida no celular. O celular faz a
média móvel do RSSI de cada âncora (5 amostras) e compara com o limiar **daquela âncora**,
calibrado a 1 m: **dentro** se qualquer âncora está acima do seu limiar; **fora** se todas as
ouvidas estão 5 dB abaixo (ou nenhuma é ouvida); entre os dois, mantém a anterior. Sem
calibração nenhuma, a região é indeterminada e o servidor trata como neutra. Com 3 ou mais, o
servidor faz trilateração e testa se o ponto está no polígono da sala (`sala.poligono`).

**Sessão** = (aluno, `aulaId`). Um `aulaId` novo abre sessão nova (e fecha a anterior, se ela
ainda estava aberta).

**Início da aula.** O `aulaId` traz o horário em que a aula começou (`demo-<ms>` ou
`AAAA-MM-DD-HHMM`). O servidor converte para a linha do tempo da sessão com o relógio de parede
(`offset = agora − t` do heartbeat ao vivo de menor atraso) e usa esse instante como `inicio`:
quem chega atrasado conta como **fora** desde o início. Sem relógio de parede (primeira mensagem
veio da fila) ou com horário fora da aula, vale o primeiro heartbeat.

**Fim da aula de quem sumiu.** Se a aula já acabou (`inicio + duração + 10 s`) e a sessão não
foi encerrada por um heartbeat, o vigia a fecha: `calcular(..., fechar_em=fim)` considera o aluno
**fora** a partir de 10 s depois da última mensagem (sem mensagem não há prova de presença) e o
resultado vira presente/falta.

**Indícios dos sensores** (só no relatório, não mudam o resultado): *celular parado* (todas as
leituras com movimento < 0,01 g, e pelo menos 6); *outro andar* (pressão média a mais de
0,35 hPa da **mediana** da turma na mesma aula, com 2 ou mais celulares com barômetro); *no
escuro* (luz média < 5 lx); *andou* (20 passos ou mais na aula; o contador do Android só registra caminhadas de uns 10 passos seguidos ou mais); *outro lugar* (campo magnético médio a mais de 10 µT da mediana da turma, com 2 ou mais celulares).

## 5. Segurança (herdada do Marco 3)

| Camada | Como |
|---|---|
| canal | TLS obrigatório (8883 ou 8084/WSS); o broker não atende sem TLS |
| quem conecta | usuário e senha por papel no EMQX (`presenca-servidor`, `presenca-app`) |
| quem escreveu | `seguranca.envelope.v1`: carga + tópico + `de` + chave pública, assinados com **Ed25519**. O aluno é `tok-` + 8 hex do SHA-256 da chave: ninguém assina em nome de outro |
| esteve na sala agora | token da âncora = 4 bytes de `HMAC-SHA256(segredo, "<âncora>\|<janela de 12 s>")`. Ao vivo aceita a janela anterior, a atual e a seguinte; heartbeat `bufferizado` aceita até **31 janelas atrás** (6,2 min, a fila do app é 6 min) |
| quem manda no celular | o app só executa estado, aviso e comando assinados pela chave do **servidor** (embutida no APK) ou do **professor** (vinda na turma); comando tem validade e não repete |
| repetição | `eventId` já visto na sessão = `REPETIDA`, gravada mas não conta. Pedidos que **mudam** algo (intervalo, apagar dados) valem 2 min e são lembrados: o mesmo pedido de novo = `REPETIDA`, antigo = `PEDIDO VENCIDO` |
| quem lê os dados pessoais | **selo** (`seguranca.py selar/abrir_selo` ↔ `app/src/lib/selo.ts`): chave efêmera X25519, segredo `X25519(e, chave do destino)`, `k = SHA-256("presenca-selo-v1" ‖ segredo ‖ E)`, fluxo e etiqueta por HMAC-SHA256. O destino é a chave Ed25519 dele, convertida para X25519 (`u = (1+y)/(1−y) mod p`). Cadastro: selado para o servidor. Relatório: selado para o celular de cada professor dono da turma |
| de quem é a turma | uma turma tem um dono só; a publicada pelo app vai para a conta de quem entrou naquele celular (`professor_aparelhos`), e ninguém a toma depois sabendo o código |

Recusas (`SEM ASSINATURA`, `ASSINATURA FALSA`, `ENVELOPE MALFORMADO`, `IDENTIDADE TROCADA`,
`TOKEN VENCIDO`, `ÂNCORA DESCONHECIDA`, `FORA DO CONTRATO`) vão para a tabela `recusas`.

## 6. Banco de dados

Esquema em `banco/schema.sql`, idempotente (pode rodar de novo; só cria o que falta).

| Tabela | Tipo | Chave / partição | Conteúdo |
|---|---|---|---|
| `eventos` | hypertable | `recebido_em` | todo heartbeat (cru em `carga jsonb`) + classificação, `t_linha`, estado derivado |
| `sensores` | hypertable | `recebido_em` | movimento, parado, bateria, carregando |
| `recusas` | hypertable | `recebido_em` | tópico, motivo, detalhe |
| `alunos` | normal | `aluno` | chave pública, device, primeira/última vez visto |
| `identificacao` | normal | (`aluno`, `turma`) | nome, matrícula — dado pessoal, à parte |
| `sessoes` | normal | `id` | turma, `aula_id`, estado, acumulado, percentual, aprovado, avisos enviados, contagem |
| `comandos` | normal | `comando_id` | tipo, texto, de quem, confirmação e resultado |
| `professor_aparelhos` | normal | `aluno` (pseudônimo do celular) | e-mail da conta e chave pública do celular em que o professor entrou (para cifrar o relatório e sobreviver ao reinício) |

Compressão (`segmentby = aluno`, `orderby = recebido_em`) depois de 7 dias em `eventos` e
`sensores`; retenção de 180 dias nas três hypertables.

### Gravação e leitura no servidor

- **Gravação:** quem processa a mensagem só **enfileira** (`_gravar`) e segue. Uma thread
  própria (`banco-escritor`) esvazia a fila com uma conexão só dela. Banco fora: as gravações
  esperam (até 50 000) e entram na ordem quando ele volta; reconexão a cada 5 s.
- **Leitura:** cada consulta roda numa thread com **tempo limite de 3 s**. Banco travado: a
  leitura devolve "banco fora" e a conexão presa é abandonada.
- **Travas:** `srv.trava` protege o estado das sessões; **nenhuma leitura do banco é feita
  segurando ela** (relatório, API, eliminação). `banco.trava_fila` protege só a fila.
- **Recuperação:** ao ligar, `sessoes_abertas(3 h)` + `eventos_da_sessao` → `reconstruir()`
  refaz cada sessão com o mesmo log (inclusive os `eventId` já vistos e os avisos já mandados).

Conexão: `PRESENCA_DSN` ou `config.json → banco.dsn`
(padrão `postgresql://presenca:presenca@127.0.0.1:55432/presenca`).

## 7. Vigia e falhas

O vigia roda a cada 1 s:

| Situação | Detecção | Saída |
|---|---|---|
| celular em silêncio | nada dele há `silencio_s` (6 s) com aula aberta | `… SILÊNCIO`; "provável BATERIA" se a última leitura era ≤ `bateria_baixa` (5 %) e sem carregar. Nada é decidido sem mensagem |
| âncora muda | há celulares falando, mas ninguém a ouve há 6 s | `! ÂNCORA MUDA` |
| aula vencida | sessão aberta depois de `inicio + duração + fechar_apos_s` (10 s) | `■ AULA FECHADA` com presente/falta |
| banco | fila com pendências | acorda o escritor |
| relatório | turma com novidade | republica `relatorio/<turma>/<aparelho>` (retido, assinado, cifrado para cada professor dono da turma) a cada 5 s (pelo relógio, sem pular ciclo), **fora** da trava |

| Falha | Comportamento | Teste |
|---|---|---|
| servidor reinicia | sessão recuperada do banco, resultado igual | `test_servidor_reiniciado_recupera_a_aula_e_continua_igual` |
| banco cai | fila em memória | `test_pg_banco_fora_guarda_na_fila_e_grava_quando_volta` |
| banco trava (gravação) | processamento não espera | `test_pg_banco_travado_nao_atrasa_as_mensagens` |
| banco trava (leitura) | desiste em 3 s | `test_pg_leitura_travada_desiste_no_tempo_limite`, `test_pg_relatorio_lento_nao_segura_as_mensagens` |
| servidor fora quando o aluno se cadastra | cadastro retido reentregue | `test_cadastro_retido_reentregue_nao_conta_como_sinal_de_vida` |
| celular sem rede | fila de 360 heartbeats (6 min), reenviados `bufferizado` | testes do app (`aparelho.test.ts`) |
| celular some (app fechado, bateria) | aula fechada no fim com presente/falta | `test_celular_que_para_de_mandar_tem_a_aula_fechada_no_fim` |
| aluno chega atrasado | conta fora desde o início da aula | `test_quem_chega_atrasado_conta_desde_o_inicio_da_aula` |

Ferramentas: `ataques/travar_banco.py` (congela o PostgreSQL), `ataques/celulares.py`
(N celulares simulados), `ataques/ataques.py` (ataques do Marco 3), `ataques/carga.py` (carga).

## 8. API HTTP

Ver as tabelas em [`README.md` §3](README.md#painel-web-do-professor). Só escuta em `127.0.0.1`
(`config.json → api.host`). Respostas em JSON; o CSV usa `;` e vírgula decimal (Excel em
português) e começa com BOM.

**Autorização.** Público: `/entrar`, `/criar-conta` e `/api/saude`. Todo o resto exige a sessão de uma
conta (cookie) ou `Authorization: Bearer <senha do admin>`; um professor só acessa as turmas da conta
(`/api/eu`, `/api/conta/turmas`, `/api/conta/senha`); fora delas, **403**; sem isso a API responde **401** e não executa nada
(comando ao celular, apagamento LGPD). Cabeçalhos: `Cache-Control: no-store`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. A senha é comparada em tempo
constante (`hmac.compare_digest`).

## 9. Configuração (`servidor/config.exemplo.json`)

| Chave | Padrão | Significado |
|---|---|---|
| `transporte` | `websockets` | `websockets` (8084) ou `tls` (8883); `--ws`/`--tls` na linha de comando |
| `topico_*` | `ufg/ssu/presenca/alany/m4/…` | tópicos (§2) |
| `intervalo_heartbeat_s` | 1 | o que o servidor espera do celular |
| `parametros.escala` | 50 | compressão do tempo da demo |
| `parametros.escala_ausencia` | 12 | compressão do relógio de quem está fora (tolerância, avisos, margem de volta); 0 = igual a `escala` |
| `sala.ancoras` | anc-pc-1 [0,0], anc-pc-2 [3,0] | âncoras da sala e posição (m) para a trilateração: o notebook e a ESP32 |
| `sala.poligono` | retângulo −1…4 × −1…1 (em volta das duas âncoras) | planta da sala |
| `banco.dsn` | 127.0.0.1:55432 | conexão |
| `api` | ligada, 127.0.0.1:8090 | API e página |
| `recuperar_horas` | 3 | até quanto tempo atrás uma sessão aberta é recuperada |
| `silencio_s`, `bateria_baixa` | 15, 0,05 | vigia |
| `relatorio_a_cada_s` | 5 | republicação do relatório |
| `fechar_apos_s`, `validade_heartbeat_s` | 10, 10 | folga para fechar a aula de quem sumiu; depois de quanto tempo sem mensagem o aluno conta como fora no fechamento |

Teclas do servidor (com Enter): `p` resumo · `r` relatório · `c <aluno|todos> <vibrar|chamar|lanterna> [texto]`
· `b` banco · `n` aula nova · `q` sair. Opções: `--sem-banco`, `--quieto`, `--ws`, `--tls`.

## 10. Segredos

Gerados por `configurar.py`, **fora do git**: `segredos.json` (broker, senhas, segredo de cada
âncora, Wi-Fi da ESP32, **usuário e senha do painel web**), `servidor/chave-servidor.pem` (chave privada Ed25519 do servidor),
`app/src/lib/segredos.ts` (broker, senha do papel app, chave **pública** do servidor),
`esp32-ancora/segredos.h`. Trocar o segredo de uma âncora exige regravar a ESP32 (ou reiniciar
`ancora.py`) e reiniciar o servidor.

## 11. Testes

| Onde | Quantos | Cobre |
|---|---|---|
| `servidor/testes/test_permanencia.py` | 24 | regra de permanência pura (estados, orçamento, avisos, atraso, fora de ordem) |
| `servidor/testes/test_servidor.py` | 24 | servidor com a segurança do Marco 3: assinatura, identidade, token, repetição, janela do token (ao vivo e da fila de 6 min), ataques |
| `servidor/testes/test_uma_ancora.py` | 3 | sala com uma âncora |
| `servidor/testes/test_marco4.py` | 46 | contratos v3/sensor/comando/cadastro/relatório, sessões por aula, início e fim da aula, persistência, recuperação, sensores (inclusive giroscópio, passos, barômetro, magnetômetro, luz), atuador, relatório cifrado para o professor e CSV, cadastro cifrado (v2), duas âncoras, âncora fora da sala, mapa ao vivo, LGPD, PostgreSQL real (5, pulados sem banco) |
| `servidor/testes/test_painel.py` | 7 | painel web: sem login = 401 e redireciona, operação fora da permissão recusada, senha errada, bloqueio após 5 erros, login + relatório + comando, sair, Bearer |
| `servidor/testes/test_contas.py` | 22 | contas: senha só como resumo, e-mail único, troca de senha, login do app por desafio (prova certa, errada, de outro aparelho, reuso, e-mail inexistente), cada professor só vê as suas turmas e os comandos delas, turma criada no app fica com quem criou, pedidos de intervalo e de apagar vencidos ou repetidos recusados, login do app sobrevive ao reinício, aluno apaga os próprios dados e ninguém apaga os de outro |
| `servidor/testes/test_pausa.py` | 11 | intervalo da aula e margem de volta (noite comprimida, botão do professor) |
| `servidor/testes/test_mapa.py` | 6 | posição estimada no mapa ao vivo (uma e duas âncoras) |
| total do servidor | **143** | `cd servidor ; python -m pytest testes -q` |
| `app/src/lib/*.test.ts` | **54** | medidor BLE, assinatura, turma (e a mensagem só com os campos do contrato), sensores (os 7), comandos, relatório cifrado, selo (Python ↔ app), fila sem rede, conta (mesma prova que o servidor), cadastro cifrado, perfil e métricas — `cd app ; npm test` |

Cada teste, com o módulo e o requisito que cobre: [`documentacao/testes.md`](documentacao/testes.md).
