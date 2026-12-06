# Marco 4 — Sistema completo

O Presença mede a **permanência** do estudante na sala (tempo acumulado ao longo da aula, não
presença num instante) com âncoras Bluetooth, o celular do aluno e um servidor. O Marco 3 deixou
o caminho seguro (TLS, senha por papel, toda mensagem assinada). O Marco 4 fecha o sistema:
**a âncora do notebook, o celular de verdade junto com celulares simulados, sensores do celular,
atuador, banco temporal, relatório para o professor, testes de falha e documentação para
reproduzir tudo do zero.**

## Entregas do Marco 4 — onde está cada uma

| Entrega (Orientações do Marco 4) | Onde |
|---|---|
| **Aplicativo móvel** — APK instalável, integrado, com sensores do celular | APK pronto: [`presenca-m4.apk`](presenca-m4.apk) · código: [`app/`](app/) · como gerar: [`INSTALACAO.md` §4](INSTALACAO.md#4-app-do-celular-gerar-o-apk-a-partir-do-código) |
| **Persistência de dados** — temporal, preservada após reiniciar | [`banco/schema.sql`](banco/schema.sql) (PostgreSQL 16 + TimescaleDB 2.17) · [§3](#3-persistência-eventos-e-dados-processados) |
| **Testes automatizados** — comandos, módulos cobertos, resultados | [§5](#5-testes-falhas-e-recuperação) · [`documentacao/testes.md`](documentacao/testes.md) (teste → módulo → requisito, com a saída) |
| **Documentação técnica de implantação** | [`INSTALACAO.md`](INSTALACAO.md) (dependências, versões, compilação, credenciais de teste, banco, ordem de execução) · [`MANUAL-TECNICO.md`](MANUAL-TECNICO.md) |
| **Relatório técnico** — artigo ABNT de 10 a 15 páginas | [`documentacao/artigo-presenca.pdf`](documentacao/artigo-presenca.pdf) |
| Painel web do professor (administração fora do app) | `http://127.0.0.1:8090/` · [§3 Painel](#painel-web-do-professor) |
| Diagrama, contratos | diagrama abaixo e no artigo · [`contrato/v1/`](contrato/v1/) (JSON Schema de cada mensagem) |
| Atendimento ao feedback do Marco 3 | [tabela abaixo](#atendimento-ao-feedback-do-marco-3) |
| Contribuições individuais, limitações, uso de IA | [`USO-DE-IA.md`](USO-DE-IA.md) · [Limites declarados](#limites-declarados) |
| Vídeo do Marco 4 (até 15 min) | [youtube.com/watch?v=FvDceDr6_oA](https://www.youtube.com/watch?v=FvDceDr6_oA) (14 min 31 s) · Marco 3: [youtube.com/watch?v=J0_DrS0_eNI](https://www.youtube.com/watch?v=J0_DrS0_eNI) |
| Correções da auditoria final (03/12) | [tabela abaixo](#auditoria-final-antes-da-entrega) |

Segurança (Marco 3) em [`../marco-03/README.md`](../marco-03/README.md).

```
  âncoras anc-pc-1 (notebook) ─┐  Bluetooth: token HMAC a cada 12 s
     e anc-pc-2 (ESP32)       │
                              ▼
  celular do aluno (app Presença M4) ── heartbeat v3 a cada 1 s + sensor a cada 5 s, assinados ──┐
    · mede o sinal da âncora; lê 7 sensores (IMU, passos, barômetro, magnetômetro...)  │
    · roda em segundo plano, com a tela apagada                                        ▼
    · executa comandos (vibrar, chamar, lanterna) e confirma        broker EMQX Cloud (TLS + senha)
                                                                                       │
  celular do professor (mesmo app, área do administrador)                              ▼
    · publica a turma, calibra a 1 m, inicia a aula           servidor de permanência (Python)
                                                              · decide PRESENTE / tolerância / FORA
  navegador do professor ── login ──► PAINEL WEB  ◄────────── · grava tudo no PostgreSQL + TimescaleDB
    · relatório, histórico, CSV/PDF, comandos, LGPD           · painel web + API (porta 8090)
```

**Dois produtores, decisão e resposta:** a âncora (token) e o celular (sinal + sensores)
produzem; o servidor decide (regra com estado e tempo: persistência de 30 s, orçamento de
ausência de 15 min, requalificação) e responde ao celular (estado, avisos, comandos) e ao
professor (painel). **Mudança de contexto:** o aluno sai da sala → o estado passa a
"fora (tolerância)", o celular recebe o aviso, o painel mostra; volta → requalifica.

## O que o professor pediu, e onde está

Respostas do professor às perguntas do grupo, organizadas pelos seis eixos do Marco 4:

| Eixo | Pedido | Onde está | Situação |
|---|---|---|---|
| 1 · Fluxo completo | âncora → celular → broker → servidor → banco → relatório, de ponta a ponta | [§1](#1-fluxo-completo-e-integração) | feito e testado (celulares simulados pelo broker real; no vídeo, um celular de verdade junto com um simulado) |
| 1 · Fluxo completo | **2 âncoras**, testar com **2 celulares**, demo de **2 min** | [§1](#1-fluxo-completo-e-integração) | **2 âncoras**: o notebook (`anc-pc-1`) e uma ESP32 (`anc-pc-2`), cada uma com o seu limiar calibrado a 1 m. **2 celulares**: o de verdade + um simulado na mesma aula. Demo de 2 min: feito |
| 1 · Fluxo completo | **heartbeat a cada 5 s** | voltou a **1 s** na entrega final (decisão nossa, para o mapa ao vivo e para a saída ser percebida a tempo na aula comprimida): `INTERVALO_HEARTBEAT_MS = 1000` (app) · `intervalo_heartbeat_s: 1` (servidor); o sensor segue a cada 5 s | alterado |
| 2 · App móvel | app lê **sensores** do celular e o dado vai ao broker | [§2](#2-o-app-móvel-e-a-contribuição-dele) | **acelerômetro, giroscópio, contador de passos, barômetro, magnetômetro, luz ambiente e bateria**, contrato `presenca.sensor.v1` |
| 2 · App móvel | **atuador** = operação enviada ao celular | [§2](#2-o-app-móvel-e-a-contribuição-dele) | vibrar, chamar ("Estou aqui"), lanterna; com confirmação assinada |
| 2 · App móvel | funcionar em **segundo plano**, tela apagada | [§2](#2-o-app-móvel-e-a-contribuição-dele) | serviço em primeiro plano do Android |
| 2 · App móvel | admin **separado, web** | [painel web](#painel-web-do-professor) com login; no app fica só o que precisa do celular na sala (publicar a turma, calibrar a 1 m, iniciar a aula) | feito |
| 3 · Persistência | banco **temporal e normal — PostgreSQL**; guardar **todos** os eventos e comprimir | [§3](#3-persistência-eventos-e-dados-processados) | PostgreSQL 16 + TimescaleDB 2.17 |
| 3 · Persistência | **LGPD** | [§3](#lgpd) | nome à parte, pseudônimo nos eventos, direito de eliminação |
| 3 · Persistência | **API de consulta** ("é bom") | [§3](#api-de-consulta) | API HTTP + página de relatório |
| 3 · Persistência | **relatório de presença** para o professor, com exportação | [§3](#relatório-do-professor) | painel web (CSV e impressão em PDF) e no app (CSV compartilhável) |
| 4 · Arquitetura | mudanças desde o Marco 3 | [§4](#4-o-que-mudou-na-arquitetura-desde-o-marco-3) | — |
| 5 · Testes e falhas | testes **unitários e de funcionalidade**; tratamento de falhas e recuperação | [§5](#5-testes-falhas-e-recuperação) | 143 testes no servidor, 54 no app, teste ao vivo de falhas |
| 6 · Documentação | **instalação + manual técnico**; gerar o app a partir do código | [`INSTALACAO.md`](INSTALACAO.md) · [`MANUAL-TECNICO.md`](MANUAL-TECNICO.md) | feito |
| 6 · Documentação | **Docker** ("é bom") | [`docker-compose.yml`](docker-compose.yml) | opcional: há também o banco portátil, sem Docker |
| — | credenciais para o professor testar | usuário próprio no broker, enviado pelo e-mail institucional; a senha do painel web é gerada pelo `configurar.py` | — |

### Atendimento ao feedback do Marco 3

Registro pedido nas Orientações: apontamento → alteração → evidência → situação.

| Apontamento (feedback do Marco 3) | Alteração | Evidência | Situação |
|---|---|---|---|
| heartbeat de 5 s (era 0,5 s); na entrega final, 1 s | app e servidor a cada 1 s, também com a tela apagada | `app/src/lib/config.ts` (`INTERVALO_HEARTBEAT_MS`), `servidor/config.exemplo.json` | atendido |
| app acessar sensor do celular e o dado ir ao broker | 7 sensores no `presenca.sensor.v1`, gravados na hypertable `sensores` e usados no relatório | `test_giroscopio_barometro_e_luz_sao_gravados`, `test_passos_e_magnetometro_sao_gravados`, `test_relatorio_marca_quem_andou...`; testes do app | atendido |
| atuador = operação enviada ao celular | vibrar, chamar, lanterna, com confirmação assinada | `test_comando_sai_assinado_e_dentro_do_contrato`, `test_confirmacao_do_celular_fecha_o_laco`; painel → botões por aluno | atendido |
| app em segundo plano, tela apagada | serviço em primeiro plano do Android | teste com o celular real (vídeo) | atendido (verificação manual) |
| admin separado, web | painel web com login; credencial no servidor, fora do APK | `servidor/painel/`, `testes/test_painel.py` | atendido |
| banco temporal + normal, PostgreSQL; guardar todos os eventos e comprimir | PostgreSQL + TimescaleDB, compressão após 7 dias | `banco/schema.sql`, `test_pg_*` | atendido |
| validar LGPD | pseudônimo, nome à parte, eliminação completa (banco, log, broker), retenção 180 dias | `test_apagar_aluno_remove_tudo_dele_e_so_dele` | atendido |
| dados consultáveis por tela/API | painel web + API HTTP | `testes/test_painel.py` | atendido |
| relatório da turma com exportação | painel (CSV, PDF pela impressão) e app (CSV) | `test_csv_abre_no_excel_em_portugues` | atendido |
| testar com 2 celulares | o celular de verdade + um simulado na mesma aula | cena 4 do vídeo | atendido |
| 2 âncoras | notebook (`anc-pc-1`) + ESP32 (`anc-pc-2`) na mesma sala, limiar por âncora | `test_duas_ancoras_perto_de_qualquer_uma_e_dentro`; serial da ESP32 (token a cada 12 s) | atendido (com 2 âncoras ainda não há trilateração: vale a região) |
| testes unitários e de funcionalidade | 143 + 54 testes automatizados | `documentacao/testes.md` | atendido |
| instalação + manual técnico; gerar o app do código; Docker | `INSTALACAO.md`, `MANUAL-TECNICO.md`, `gerar-apk.ps1`, `docker-compose.yml` | — | atendido |
| relatório do projeto | artigo ABNT | `documentacao/artigo-presenca.pdf` | atendido |

### Auditoria final antes da entrega

Revisão do sistema inteiro em 03/12 (servidor, app, painel, contratos, documentação), no mesmo
formato: apontamento → alteração → evidência → situação. Todos os itens foram achados por nós,
lendo o código ou rodando o sistema pelo broker real.

| Apontamento | Alteração | Evidência | Situação |
|---|---|---|---|
| nome e matrícula iam **em texto claro**, retidos no broker (qualquer um com a senha do app lia) | cadastro `presenca.cadastro.v2`: dados pessoais cifrados para a chave do servidor (X25519 + HMAC-SHA256, `selo`); o servidor apaga do broker os cadastros v1 antigos | `test_cadastro_v2_chega_selado_e_o_v1_antigo_sai_do_broker`, `selo.test.ts` (Python ↔ app nos dois sentidos); ao vivo: um "intruso" com a senha do app não viu nome nenhum | corrigido |
| o **relatório** com os nomes ia em claro em `relatorio/<turma>` | `presenca.relatorio.selado.v1`, cifrado para o celular de cada professor dono da turma, em `relatorio/<turma>/<aparelho>` | `test_relatorio_vai_selado_so_para_o_celular_do_professor_dono_da_turma`; ao vivo: o professor simulado abriu o relatório, o intruso não | corrigido |
| quem soubesse o **código da turma** (público, vai no QR) podia pô-la na própria conta | uma turma tem um dono só; a turma publicada pelo app vai para a conta de quem a criou | `test_turma_criada_no_app_vai_para_a_conta_de_quem_criou_e_ninguem_toma` | corrigido |
| pedido assinado de **intervalo** e de **apagar dados** podia ser reenviado depois (replay) | validade de 2 min e memória de pedidos já vistos | `test_pedido_de_apagar_antigo_ou_repetido_e_recusado`, `test_pausa_repetida_antiga_ou_de_quem_nao_e_professor_e_recusada` | corrigido |
| o login do professor no app se perdia quando o servidor reiniciava | aparelhos de professor guardados no banco (`professor_aparelhos`) | `test_professor_pausa_pelo_app_mesmo_depois_de_reiniciar_o_servidor` | corrigido |
| a eliminação LGPD deixava linhas em `recusas` | `apagar_aluno` apaga também as recusas com o pseudônimo | `test_apagar_aluno_remove_tudo_dele_e_so_dele` | corrigido |
| a turma publicada pelo app **nunca chegava** ao servidor: o EMQX gratuito recusa a 11ª assinatura da conexão, e era essa | assinaturas de conta num filtro só (9 no total); aviso em vermelho se o broker recusar alguma | teste ao vivo pelo broker real (SUBACK "Unspecified error" na 11ª) | corrigido |
| a turma ia à rede com campos locais (`papel`, `publicada`) e o servidor a recusava pelo contrato | `mensagemTurma()` monta só os campos do contrato | teste do app contra o JSON Schema (`marco4.test.ts`) | corrigido |
| `/api/seguranca` mostrava recusas e comandos de todas as turmas a qualquer professor | professor vê só os comandos das turmas dele; das recusas, só quando e o motivo (tópico e detalhe ficam com o administrador) | `test_seguranca_no_painel_professor_ve_so_os_comandos_das_turmas_dele` | corrigido |
| o Windows (Controle Inteligente de Aplicativos) passou a bloquear a DLL do `psycopg[binary]`: servidor sem banco | o servidor usa a `libpq` do PostgreSQL portátil e o psycopg em Python puro | os 143 testes passam com o banco | corrigido |
| interface: chips de tema, link "Cadastre-se" e "Remover" horário abaixo de 44 px; interruptores sem nome acessível; "aluno(s)"; nomes cobertos pelos pontos no mapa ao vivo | alvos de 44 px, `accessibilityLabel`, plural de verdade, rótulos do mapa desenhados por último com contorno | revisão visual das telas (app e painel, claro e escuro) | corrigido |
| documentação com números antigos (97/41 testes, heartbeat de 5 s, fila de 72, silêncio de 15 s) | README, instalação, manual, testes, uso de IA e artigo atualizados | este README, `documentacao/testes.md` | corrigido |

---

## 1. Fluxo completo e integração

Uma aula, do começo ao fim:

1. O **professor** abre a área do administrador no app, publica a turma (assinada com a chave dele),
   calibra cada âncora a 1 m e toca em **Iniciar aula agora**. Na demonstração, a noite de 18:50 às
   22:00 dura **228 s** (escala 50: 1 s da demo = 50 s de aula), com o intervalo das 20:20 entre
   108 s e 120 s. O professor pode adiantar ou estender o intervalo pelo botão (painel ou app).
2. Cada **âncora** anuncia por Bluetooth um token que muda a cada 12 s (HMAC do segredo dela com a
   janela de tempo). Ela só transmite: nunca escuta nem conhece aparelho nenhum.
3. O **celular do aluno** ouve as âncoras, decide se está perto de alguma (limiar calibrado por
   âncora) e, a cada **1 s**, publica um **heartbeat v3** com o RSSI e o token de cada âncora, mais
   a cada 5 s um **sensor** (acelerômetro, giroscópio, passos, barômetro, magnetômetro, luz e bateria).
   Tudo assinado com a chave Ed25519 do celular. O nome e a matrícula vão **uma vez**, cifrados para
   a chave do servidor (`presenca.cadastro.v2`).
4. O **servidor** confere assinatura, contrato e token; calcula a permanência **retroativamente
   sobre o log** (nunca soma ao vivo); manda ao celular o estado e os avisos (assinados);
   grava cada mensagem, aceita ou recusada, no banco.
5. O **relatório** da turma é refeito a cada 5 s e mostrado no **painel web**
   (`http://127.0.0.1:8090/`). No broker ele vai assinado e **cifrado para o celular de cada
   professor dono da turma** (`presenca.relatorio.selado.v1`, em `relatorio/<turma>/<aparelho>`):
   quem só tem a senha do app não lê nome nenhum.
6. Quem **chega atrasado** conta a partir do início da aula (o id da aula traz o horário em que o
   professor a iniciou), e quem **some** (app fechado, bateria, rede) tem a aula fechada pelo
   servidor no fim, com presente/falta, em vez de ficar "em andamento" para sempre.

**Duas âncoras: o notebook e uma ESP32.** A sala tem `anc-pc-1`, o notebook
([`ancora/ancora.py`](ancora/ancora.py)), e `anc-pc-2`, uma placa ESP32 de tomada
([`esp32-ancora/`](esp32-ancora/)) que anuncia o mesmo tipo de token sem precisar de computador.
Cada uma tem o seu limiar calibrado a 1 m, e o aluno está "dentro" se estiver perto de
**qualquer** uma (com teste). Com menos de 3 âncoras não há trilateração: vale a região decidida
no celular.

**Celulares simulados:** [`ataques/celulares.py`](ataques/celulares.py) simula N celulares,
cada um com a própria chave, pelo broker de verdade, com um roteiro (um fica, um sai e volta com
o celular parado, um sai e não volta). Com `--turma <código>`, ele entra **na mesma aula** que o
professor iniciou no app (lê a turma retida no broker): assim o celular de verdade e um simulado
formam os dois celulares da demonstração e aparecem juntos no relatório.

## 2. O app móvel e a contribuição dele

App **Presença M4** (React Native/Expo, Android), em [`app/`](app/). O celular não é só um
"leitor": ele é o sensor principal do sistema.

| O que o celular faz | Como |
|---|---|
| mede o sinal da âncora e decide "perto / longe" | Bluetooth (BLE), limiar calibrado a 1 m (um por âncora, se houver mais) |
| **lê sensores** e manda ao broker | `presenca.sensor.v1` a cada 5 s, assinado: **acelerômetro** e **giroscópio** (o celular se mexe ou ficou largado?), **barômetro** (pressão do ar: está no mesmo andar que a turma?), **contador de passos** (andou no meio da aula?), **magnetômetro** (mesmo lugar que a turma?), **luz ambiente** (guardado no bolso/mochila ou sobre a mesa) e **bateria** (explica um silêncio) |
| **atua** quando o professor manda | `presenca.comando.v1`: **vibrar**, **chamar** (notificação com "Estou aqui"), **lanterna** (pisca 6 vezes). Responde com `presenca.comando.ack.v1` assinado: *executado*, *respondido*, *recusado* ou *vencido* |
| roda em **segundo plano**, com a tela apagada | serviço em primeiro plano do Android, que mantém o relógio do heartbeat. Ele usa o serviço de localização só porque o Android exige isso para um serviço desse tipo; **a localização é descartada** (GPS foi rejeitado no projeto). Com o app em segundo plano, a busca Bluetooth usa filtro do fabricante (`0xFFFF` + `PRS1`), que o Android permite |
| guarda o que não conseguiu enviar | fila local de 360 heartbeats (6 min) reenviada quando a rede volta, marcada `bufferizado` |
| informa nome e matrícula **uma vez** | `presenca.cadastro.v2`, com nome e matrícula **cifrados para a chave do servidor** (X25519 + HMAC-SHA256), publicado **retido** no broker: chega ao servidor mesmo se ele estiver fora do ar na hora, e quem lê o broker vê só o pseudônimo |
| (professor) o que precisa do celular na sala | publicar a turma (assinada), **calibrar a 1 m** (só o celular mede o sinal), iniciar a aula. O app também mostra o relatório e exporta CSV; a administração completa fica no painel web |

Por que cada sensor:

| Sensor | Pergunta que ajuda a responder | Como aparece no painel |
|---|---|---|
| acelerômetro + giroscópio | o celular está com alguém ou largado sobre a mesa? (empréstimo de aparelho é um limite do projeto) | "celular parado a aula toda" · "giro 0,4 rad/s" |
| barômetro | o celular está no mesmo andar que a turma? (o token repassado para quem está em outra sala do prédio) | "mesmo andar da turma" / **"outro andar"** (pressão > 0,35 hPa ≈ 3 m longe da mediana da turma na aula) |
| contador de passos | o aluno andou no meio da aula (saiu ou chegou)? A cadência, em passos por minuto, é a "velocidade" que dá para medir sem GPS | "não andou" / **"64 passos · até 110/min"** (20 passos ou mais = andou) |
| magnetômetro | o celular está no mesmo lugar que a turma? Cada sala tem uma "assinatura" magnética (vigas de aço, fiação) | "mesmo campo da turma" / **"outro lugar"** (mais de 10 µT da mediana da turma na aula) |
| luz ambiente | o celular está guardado (bolso, mochila) ou exposto na mesa? | "celular guardado (escuro)" / "320 lx" |
| bateria | um silêncio é bateria ou saída? | "bateria 12 %" · `SILÊNCIO … provável BATERIA` no servidor |

Os sensores são **indícios para a revisão do professor**: não mudam o resultado sozinhos (a
regra de presença é o sinal da âncora + o token). Celular sem algum sensor manda `null` nele.

## 3. Persistência: eventos e dados processados

**PostgreSQL 16 + TimescaleDB 2.17**, um banco só com as duas naturezas que o professor pediu
([`banco/schema.sql`](banco/schema.sql)):

| Tipo | Tabelas | Para quê |
|---|---|---|
| **temporal** (hypertables) | `eventos` (todo heartbeat, cru, com a classificação do servidor) · `sensores` · `recusas` | auditoria completa; recalcular uma aula a partir do log |
| **normal** (relacional) | `alunos` (pseudônimo + chave pública) · `identificacao` (nome e matrícula) · `sessoes` (a aula de um aluno: resultado e estado) · `comandos` (o que o atuador mandou e a confirmação) | relatório, recuperação, LGPD |

- **Todos os eventos ficam**, inclusive duplicados e recusados (com a classificação).
- **Compressão:** depois de 7 dias, os pedaços de `eventos` e `sensores` são comprimidos,
  agrupados por aluno (`segmentby = aluno`): heartbeats do mesmo aluno são muito parecidos e
  comprimem bem.
- **Retenção:** 180 dias (um semestre e pouco), depois disso o TimescaleDB apaga sozinho.
- **Fila de gravação:** o servidor grava numa thread própria. Se o banco cai ou trava, as
  gravações esperam em memória e entram na ordem quando ele volta; a presença continua sendo
  decidida o tempo todo.
- **Sem Docker:** [`banco/banco.ps1`](banco/banco.ps1) liga um PostgreSQL portátil (uma pasta,
  sem instalador, ~40 MB de RAM). Com Docker: `docker compose up -d banco`. Os dois usam a
  mesma porta (55432).

### LGPD

| Princípio | Como |
|---|---|
| minimização | os eventos guardam só o **pseudônimo** (`tok-` + hash da chave pública); nunca MAC, IMEI ou localização |
| separação | nome e matrícula ficam na tabela `identificacao`, à parte do histórico; no broker só circulam cifrados (cadastro para o servidor, relatório para o professor da turma) |
| direito de eliminação (art. 18, VI) | botão **Apagar dados (LGPD)** no painel (ou `DELETE /api/alunos/<aluno>`): apaga tudo daquele pseudônimo — eventos, sensores, sessões, comandos e identificação **numa transação só**, as linhas dele no `recebidos.log`, o cadastro e o estado retidos no broker — e republica o relatório da turma sem ele |
| retenção limitada | 180 dias |
| segurança | TLS, senha por papel, toda mensagem assinada (Marco 3); o banco só escuta em `localhost` |

### Painel web do professor

`http://127.0.0.1:8090/` ([`servidor/painel/`](servidor/painel/) + [`servidor/api.py`](servidor/api.py)).
A administração fica **separada do aplicativo**. Cada professor **cria a conta** no painel (nome,
e-mail, senha; o servidor guarda só `scrypt(senha, sal)`) e adiciona as suas turmas pelo código; a
mesma conta entra na área do professor do app, sem a senha passar pelo broker (login por desafio,
[`servidor/contas.py`](servidor/contas.py)). A credencial de `segredos.json → painel` continua como
**administrador** (vê todas as turmas) e nunca vai para o APK.

| Tela | O que tem |
|---|---|
| Entrar · Criar conta | e-mail e senha; sessão por cookie `HttpOnly`/`SameSite=Strict` de 8 h; 5 erros seguidos = 1 min de espera |
| Visão geral | banco, broker, fila de gravação, âncora, celulares em silêncio; as turmas |
| Ao vivo | **mapa em tempo real** (atualiza a cada 1 s): a sala, as âncoras emitindo as ondas Bluetooth, o círculo de 1 m de cada uma (= "na sala") e cada celular como um ponto colorido pelo estado, deslizando com rastro; ao lado, o RSSI e a distância estimada de cada âncora. Posição só para ver ([`servidor/mapa.py`](servidor/mapa.py)): com 3 âncoras, trilateração; com 2, interseção dos dois círculos (o lado fica fixo por aluno); com 1, a distância. Quem decide a presença continua sendo a região que o celular mandou |
| Turma | **Iniciar intervalo / Retomar aula** (com o horário do intervalo da agenda); cada aula (a ao vivo atualiza a cada 5 s): percentual em anel, situação, resultado, sensores, botões **Vibrar / Chamar / Lanterna**, **Histórico**, **Apagar dados (LGPD)**; **Exportar CSV** e **Imprimir / salvar em PDF** |
| Histórico do aluno | todas as aulas daquele pseudônimo |
| Segurança | mensagens recusadas (motivo e detalhe), comandos enviados e a confirmação de cada um, tamanho das hypertables |
| Conta | nome e e-mail, turmas da conta (adicionar pelo código, tirar), trocar senha, tema claro/escuro/sistema |

Sem login, a API responde **401** e nenhuma operação acontece (comando, apagamento); turma ou aluno
de outro professor, **403**: é a "rejeição de operação fora da permissão" pedida nas verificações
(`testes/test_painel.py`, `testes/test_contas.py`).

### Aplicativo: perfil do estudante

Na primeira abertura, **boas-vindas**, a pergunta **"Você é… discente, docente ou os dois"** (um
doutorando que também dá aula) e o perfil. A barra segue o papel: discente vê Início, Entrar e Perfil;
docente vê Professor e Perfil (e o app abre direto na área do professor); os dois veem tudo. Dá para
trocar em Perfil. Docente ou os dois ganham mais um passo no cadastro: a **conta de professor com
senha** ("Criar conta e entrar", com o link "Já tem conta? Entrar"; dá para "Fazer depois", e a área
do professor pede de novo). O estudante não tem senha. O docente **cria a conta no próprio app**: a senha
não sai do celular, vai só o resumo scrypt cifrado para a chave do servidor, e a mesma conta entra no
painel web. Perfil: nome, matrícula e e-mail institucional (opcional),
**sem senha**: quem identifica o estudante continua sendo a chave do aparelho (decisão 5). O
cadastro sai sozinho, assinado, em cada turma em que ele entra. A aba **Perfil** tem os dados
(editáveis), as **métricas** do semestre (média, presenças, faltas, horas na sala, sequência, gráfico
das últimas aulas, frequência por turma), **configurações** (tema claro/escuro/sistema, atalhos para
notificações e Bluetooth), **privacidade** (*Apagar meus dados*: pedido assinado; o servidor apaga
tudo do pseudônimo, como o botão LGPD do painel) e **sobre** (versão, pseudônimo, aparelho). Trocou
de celular: o professor libera o aparelho novo.

### API de consulta

Mesma porta. Com login (cookie) ou, para scripts, `Authorization: Bearer <senha do painel>`:

| Método e caminho | Devolve |
|---|---|
| `GET /api/saude` (público) | banco online?, fila de gravação, broker conectado, aulas abertas, celulares em silêncio, âncoras mudas |
| `GET /api/turmas` | turmas com aulas registradas |
| `GET /api/seguranca` · `GET /api/banco` | recusas e comandos recentes · hypertables e tamanho |
| `GET /api/turmas/<TURMA>/relatorio` | relatório da turma (`presenca.relatorio.v1`) |
| `GET /api/turmas/<TURMA>/relatorio.csv` | o mesmo em CSV (abre direto no Excel em português) |
| `GET /api/alunos/<aluno>/historico` | as aulas daquele aluno |
| `POST /api/alunos/<aluno>/comando` `{"tipo": "vibrar"\|"chamar"\|"lanterna"}` | manda o atuador; devolve o `comandoId` |
| `DELETE /api/alunos/<aluno>` | eliminação (LGPD) |

### Relatório do professor

Por aula e por aluno: nome, matrícula, situação, percentual, resultado (presente / falta / em
andamento), tempo dentro, saídas perdoadas, número de mensagens, **celular parado**, última
bateria, rotação média, pressão e **outro andar**, luz e **guardado no escuro**. No painel web
(CSV e PDF) e no app (CSV).

## 4. O que mudou na arquitetura desde o Marco 3

| Antes (Marco 3) | Agora (Marco 4) | Por quê |
|---|---|---|
| 1 âncora, limiar único | 2 âncoras (notebook + ESP32); a turma leva **um limiar por âncora** e a regra aceita várias | segunda âncora pedida pelo professor, sem mudar o protocolo |
| heartbeat a cada 0,5 s, só com a tela ligada | **5 s**, também em segundo plano | pedido do professor; bateria |
| heartbeat v2 | **v3**: traz turma e `aulaId` (aula nova = sessão nova) | relatório por turma e por aula |
| log em arquivo | **PostgreSQL + TimescaleDB**, com fila de gravação | persistência pedida; aguentar banco fora |
| estado só em memória | aula **recuperada do banco** quando o servidor reinicia | o acumulador é derivado do log: recuperar = reler o log |
| atuação = aviso/vibração automáticos | + **comandos do professor** (vibrar, chamar, lanterna) com **confirmação assinada** | pedido do professor (atuador) |
| — | sensores do celular (acelerômetro, giroscópio, passos, barômetro, magnetômetro, luz, bateria) | pedido do professor |
| admin só no app (PIN local) | **painel web** com login; credencial no servidor | feedback do Marco 3: "separado web admin"; credenciais administrativas fora do aplicativo |
| sessão começava no 1º heartbeat e só fechava com heartbeat depois do fim | começa no **início da aula** (atrasado conta como fora) e o servidor **fecha** a aula de quem sumiu | resultado certo para quem chega tarde ou fecha o app |
| token de qualquer âncora com segredo | só de âncora **da sala** | âncora fora da sala não prova presença nela |
| — | silêncio do celular: o servidor diz se é **provável bateria** (última leitura ≤ 5 % e sem carregar) | distinguir bateria de saída sem adivinhar pelo sinal |
| — | **âncora muda**: os celulares falam, mas ninguém ouve a âncora há 15 s | âncora desligada ou sem energia |
| — | cadastro (nome) e relatório (retidos no broker), API HTTP | relatório para o professor |
| tolerância de tokens só ao vivo | heartbeat **bufferizado** aceita token de até 6 min atrás (= fila do app) | não recusar o que ficou preso sem rede |

## 5. Testes, falhas e recuperação

```powershell
cd servidor ; python -m pytest testes -q     # 143 passed (com o banco ligado; sem ele, os 5 de PostgreSQL são pulados)
cd ..\app ; npm test                          # 54 pass
```

**Unitários:** regra de permanência, contratos (JSON Schema), assinatura, token,
relatório, CSV, sensores, comandos, turma.
Teste por teste, com o módulo e o requisito que cobre: [`documentacao/testes.md`](documentacao/testes.md).

**De funcionalidade:** aula inteira com 2 alunos; aula nova = sessão nova; quem chega atrasado
conta desde o início da aula; quem some tem a aula fechada no fim; painel web (sem login = 401,
senha errada, bloqueio após 5 erros, comando com login); reinício do
servidor no meio da aula (o resultado é **igual** ao de não ter reiniciado); repetida continua
repetida depois de reiniciar; aviso não é reenviado; comando assinado, confirmação e
confirmação forjada recusada; cadastro em nome de outro recusado; eliminação LGPD; e, contra
o PostgreSQL de verdade, grava/recupera/apaga, banco fora (fila), banco travado (a gravação
não atrasa as mensagens) e leitura travada (desiste em 3 s).

**Teste ao vivo de falhas**, pelo broker real, com 2 celulares simulados (na época, aula de 2 min e heartbeat de 5 s):

| Falha provocada | O que o sistema fez |
|---|---|
| servidor morto aos 35 s, religado aos 47 s | `↺ RECUPERADA … mensagens relidas do banco`; a aula continuou de onde estava; os nomes voltaram pelos cadastros retidos |
| banco **congelado** por 20 s ([`ataques/travar_banco.py`](ataques/travar_banco.py)) | gravações na fila, nenhuma mensagem recusada, nenhum alarme falso; tudo gravado quando ele voltou |
| celular que para de mandar | `SILÊNCIO` depois de 15 s (hoje 6 s, com o heartbeat de 1 s) ("provável BATERIA" se a última leitura era ≤ 5 %); nada é decidido sem mensagem |
| âncora desligada (com o celular de verdade; o simulado não depende da âncora) | `ÂNCORA MUDA` depois de 15 s (hoje 6 s); teste automatizado `test_ancora_que_ninguem_ouve_e_avisada`. Com um celular **simulado** rodando o aviso não aparece, porque o simulado calcula o token direto do segredo |
| sem rede no celular | fila local de 6 min, reenviada e aceita como `bufferizado` |
| ataques (Marco 3) | [`ataques/ataques.py`](ataques/ataques.py): sem senha, sem assinatura, identidade trocada, token vencido, repetição, estado e turma falsos — todos recusados |

Dois defeitos foram **achados pelo teste ao vivo** e corrigidos (com teste novo para cada um):
com o banco travado, (1) a gravação e (2) a montagem do relatório seguravam o processamento,
as mensagens chegavam atrasadas e o token vencia. Agora a gravação tem thread própria e
nenhuma leitura do banco é feita segurando a trava do servidor.

## 6. Documentação e reprodução

- [`INSTALACAO.md`](INSTALACAO.md): do computador vazio até a aula rodando, incluindo
  **gerar o APK a partir do código**.
- [`MANUAL-TECNICO.md`](MANUAL-TECNICO.md): componentes, contratos, tópicos, banco, regra de
  permanência, segurança, falhas.
- [`contrato/v1/`](contrato/v1/): JSON Schema de cada mensagem.

## Estrutura

```
marco-04/
├── subir.ps1        liga banco + servidor + âncora (sem Docker)
├── desligar.ps1     desliga tudo o que o subir.ps1 ligou
├── zerar.ps1        começa do zero: banco do Docker vazio (com cópia), broker sem retidas
├── banco/           schema.sql (PostgreSQL + TimescaleDB) · banco.ps1 (banco portátil)
├── servidor/        servidor.py · permanencia.py · seguranca.py · banco.py · api.py · relatorio.py · painel/ · testes/
├── documentacao/    artigo-presenca.pdf (artigo ABNT) · testes.md
├── presenca-m4.apk  o aplicativo pronto para instalar
├── ancora/          ancora.py (âncora anc-pc-1 no notebook) · escutar.py (medição)
├── esp32-ancora/    a segunda âncora, numa ESP32 (anc-pc-2)
├── app/             app "Presença M4" (React Native/Expo)
├── contrato/v1/     JSON Schemas de todas as mensagens
├── ataques/         celulares.py (celulares simulados) · travar_banco.py · ataques.py · carga.py · limpar_broker.py
├── medicoes/        distância × RSSI
├── docker-compose.yml   alternativa com Docker (banco; servidor com --profile tudo)
├── configurar.py    gera os segredos locais
└── gerar-apk.ps1    gera o APK
```

## Limites declarados

- **ACL por tópico** no broker ainda não está ligada: a
  senha do app está no APK; quem a extrai publica mensagens (recusadas pela assinatura) e vê
  pseudônimos, horários e sinais. Nomes e matrículas não: vão cifrados (cadastro para o servidor,
  relatório para o celular do professor).
- O EMQX gratuito aceita **no máximo 10 assinaturas por conexão** (a 11ª é recusada no SUBACK).
  O servidor usa 9 e avisa em vermelho se o broker recusar alguma.
- **Relay** do token (alguém na sala retransmitindo ao vivo para quem está em casa) continua
  possível; é um limite aceito do projeto.
- A chave do celular fica no armazenamento seguro do Android (cifrado pelo Keystore), **não
  dentro do chip**: um celular com root a extrai.
- Empréstimo de aparelho é **mitigado** (celular parado no relatório), não resolvido.
- Duas âncoras: ainda não há trilateração (a pertinência ao polígono só vale com 3 ou mais). Se
  uma delas desligar, a outra continua contando quem está perto dela (o servidor avisa
  `ÂNCORA MUDA`).
- O servidor e as âncoras precisam de relógio certo (a ESP32 acerta o dela por NTP, num Wi-Fi de
  2,4 GHz).
- **Servidor fora do ar:** o app publica com QoS 0 e o servidor usa sessão limpa; os heartbeats
  publicados enquanto o servidor está parado (com o celular conectado ao broker) **se perdem**. A
  aula é recuperada do banco quando ele volta, mas esse intervalo conta como sem mensagem.
- **Fila do celular:** um heartbeat marcado `bufferizado` aceita token de até 6 min atrás (o
  tamanho da fila). Quem anotou tokens na sala poderia reenviá-los de fora por até 6 min —
  troca consciente para não recusar o que ficou preso sem rede.
- **Celular simulado:** calcula o token a partir do segredo da âncora (não ouve o Bluetooth); serve
  para carga e para o segundo celular da demonstração, não para provar o rádio.
- **Sensores:** o celular não tem termômetro de ar (a única temperatura é a da bateria, que mede o próprio aparelho) nem velocidade sem GPS (rejeitado no projeto): a cadência de passos faz esse papel. O contador de passos do celular só começa a contar depois de uns 10 passos seguidos (filtro do próprio Android contra balanço da mão): no teste real, uma saída de 5 m não gerou passos, e foi a perda do sinal da âncora que mostrou a saída. São indícios, não prova; o barômetro compara celulares diferentes (cada um com seu
  erro, ~0,1–1 hPa), por isso a comparação é com a mediana da turma, e só com 2 ou mais celulares.
- **Energia:** heartbeat de 1 s + varredura Bluetooth contínua gastam bateria do celular (não
  medido em aula inteira); a âncora do notebook depende da tomada/bateria do notebook.
- **Painel web:** escuta só em `127.0.0.1` (sem HTTPS, que só faria sentido exposto na rede).
