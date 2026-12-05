# Presença

**Registro automático e proporcional de frequência em sala de aula.**

O sistema detecta a permanência física do estudante na sala durante a janela da aula e
**devolve ao professor a lista de presença já preenchida**, sem que ninguém execute a
chamada. Ao estudante, avisa em tempo hábil quando uma ausência em curso está prestes a
lhe custar presença.

---

Projeto da disciplina **Software para Sistemas Ubíquos**
Instituto de Informática — Universidade Federal de Goiás
Prof. Dr. Otávio Calaça Xavier

## Integrantes

| Nome | Matrícula |
|---|---|
| Alany Gabrielly | 202105018 |

## Para rodar o sistema

O sistema completo e atual está em **[`marco-04/`](marco-04/README.md)**:

| O quê | Onde |
|---|---|
| Visão geral e entregas do Marco 4 | [`marco-04/README.md`](marco-04/README.md) |
| Instalação passo a passo (dependências, banco, credenciais de teste, ordem de execução) | [`marco-04/INSTALACAO.md`](marco-04/INSTALACAO.md) |
| APK do aplicativo | [`marco-04/presenca-m4.apk`](marco-04/presenca-m4.apk) |
| Manual técnico | [`marco-04/MANUAL-TECNICO.md`](marco-04/MANUAL-TECNICO.md) |
| Testes automatizados (197: 143 no servidor, 54 no app) | [`marco-04/documentacao/testes.md`](marco-04/documentacao/testes.md) |
| Relatório técnico (artigo ABNT) | [`marco-04/documentacao/artigo-presenca.pdf`](marco-04/documentacao/artigo-presenca.pdf) |
| Vídeos | [Marco 4](https://www.youtube.com/watch?v=FvDceDr6_oA) · [Marco 3](https://www.youtube.com/watch?v=J0_DrS0_eNI) |

As pastas dos marcos anteriores ficam como registro do processo.

## A ideia em uma frase

A chamada consome de 3 a 5 horas-aula por semestre, mede um instante arbitrário em vez
da aula inteira e é trivialmente fraudável. Este sistema troca **presença** (binária,
medida num instante) por **permanência** (contínua, acumulada ao longo da aula).

## Como funciona (o projeto)

Esta seção descreve o **projeto completo** (Atividade 01). O que foi construído e testado está em
[O que foi implementado](#o-que-foi-implementado-e-o-que-ficou-como-projeto), mais abaixo.

1. **Três âncoras ESP32** ficam fixas na sala, transmitindo um sinal identificado e um
   token que se renova a cada 10–15 segundos. Elas formam uma malha ESP-NOW entre si e
   elegem uma líder, que é a única a falar com o gateway.
2. **O aplicativo do estudante** ouve as três âncoras, mede a intensidade de sinal de
   cada uma e envia ao servidor um pacote assinado. As âncoras nunca sabem quem está na
   sala — a identidade trafega apenas entre aparelho e servidor, cifrada.
3. **O servidor** trilatera a posição, testa se ela está dentro do polígono da sala e
   alimenta uma máquina de estados que acumula o tempo de permanência.
4. **Quando uma ausência passa da metade do limite**, o sistema notifica o estudante —
   *"você está fora há 10 minutos, seu limite é 15"*. É a notificação que fecha o laço:
   o estudante retorna e altera a própria posição, que é a grandeza medida.
5. **Ao fim da aula**, o professor recebe a lista preenchida e uma fila curta de
   exceções para revisar.

## Decisões de projeto

| Decisão | Motivo |
|---|---|
| **Permanência, não presença** | O erro do sistema passa a ser proporcional à falha: três minutos de sensor ruim custam três minutos, não a aula inteira |
| **Âncora só transmite, nunca escuta** | A infraestrutura da sala não guarda nenhum dado pessoal. Arrancada da parede, não revela nada |
| **Trilateração com três âncoras** | Rádio não respeita parede. Um raio é um círculo; uma sala é um polígono. Três âncoras permitem testar pertinência ao polígono, não distância a um ponto |
| **QR lido uma única vez** | Pareia pessoa e chave criptográfica no início do semestre. Depois disso, cerca de vinte aulas sem nenhuma ação do estudante |
| **Identidade por chave, não por hardware** | MAC é randomizado por rede, IMEI é inacessível, ID de anúncio é zerável. A chave nasce no cofre de hardware do aparelho e só muda quando o aparelho muda |
| **Orçamento de ausência por sessão** | 15 minutos de tolerância no total da aula, não por evento — senão basta sair repetidamente por pouco tempo |
| **Avisar antes de punir** | Notificação após a falta consolidada é informação. Antes, é atuação |
| **Malha ESP-NOW entre âncoras** | Reduz a carga no ponto de acesso a um terço e permite reorganização automática quando um nó falha |

## Classificação

| Categoria | Situação |
|---|---|
| **Aplicação ubíqua** | ✅ principal — interação implícita, ciência de contexto, infraestrutura invisível |
| **Internet das Coisas** | ✅ dispositivos conectados, MQTT, processamento remoto |
| **Rede de sensores** | ✅ medição cooperativa, localização por âncoras, nó móvel, multi-salto |
| **Sistema ciber-físico** | ✅ com humano no laço — a notificação atua sobre a posição medida |

Justificativas completas em [`atividade-01.md`](atividade-01.md), item 8.

## Risco principal

**Privacidade.** Não pelo volume de dado, que é pequeno, mas por um subproduto que o
sistema obtém de graça sem precisar: o **grafo de colocalização** — quem senta perto de
quem ao longo do semestre. Ele nunca é materializado nem persistido.

O compromisso de fundo, registrado no documento: *neste domínio, ubiquidade e privacidade
são grandezas inversas*. As versões mais invisíveis do sistema — câmera com
reconhecimento facial, sensor de pressão no piso — dispensariam aplicativo, bateria e
cooperação. Ubiquidade máxima, consentimento zero. O grupo optou deliberadamente por não
maximizar a ubiquidade.

## Stack

| Peça | Tecnologia |
|---|---|
| Âncora | Bluetooth Low Energy — notebook (Python + API do Windows) e firmware ESP32 (`.ino`) |
| App do estudante e painel do professor | React Native / Expo (APK com leitura de RSSI real), TypeScript |
| Servidor de permanência | Python — máquina de estados, orçamento de ausência, validação por JSON Schema |
| Comunicação | MQTT 3.1.1 no EMQX Cloud, com TLS (8883 / wss 8084) e usuário por papel |
| Segurança | Envelope assinado com Ed25519 em toda mensagem; token HMAC da âncora renovado a cada 12 s |
| Testes | pytest no servidor (incluindo os cenários de ataque) e testes do app em TypeScript |

## Estrutura

| Pasta / arquivo | Conteúdo |
|---|---|
| [`atividade-01.md`](atividade-01.md) | Análise inicial — os 9 itens da Atividade em Grupo 01 |
| [`atividade-02.md`](atividade-02.md) | Processamento e distribuição — contratos de evento, janelas, semântica temporal, eventos atrasados e distribuição dispositivo–borda–nuvem |
| [`marco-02/`](marco-02/README.md) | Marco 2 — fronteira âncora ↔ gateway por MQTT: produtor ESP32, consumidor Python, contrato versionado, condições de falha e evidências em placa |
| [`app/`](app/) | App do estudante no Expo Go, com três âncoras simuladas e trilateração no servidor |
| [`prototipo-1/`](prototipo-1/README.md) | Primeiro protótipo com rádio de verdade: notebook anunciando por BLE e celular medindo RSSI |
| [`marco-03/`](marco-03/README.md) | Marco 3 — Segurança: TLS, autenticação MQTT, assinatura por dispositivo, atuação autenticada, ataques testados e carga com até 200 celulares simulados |
| [`marco-04/`](marco-04/README.md) | **Marco 4 — Sistema completo (versão atual)**: app com 7 sensores e atuador, painel web do professor, PostgreSQL + TimescaleDB, relatório, LGPD, testes de falha, instalação e artigo |

## Estado atual

Concluído até o Marco 4, que é o sistema oficial:

- [x] Análise e projeto (Atividades 01 e 02)
- [x] Fronteira âncora ↔ gateway por MQTT com contrato versionado (Marco 2)
- [x] Servidor de permanência: máquina de estados, tolerância, avisos e porcentagem da aula
- [x] Âncora BLE real com token rotativo assinado (HMAC) e firmware ESP32
- [x] Segurança de ponta a ponta: TLS, usuário por papel, Ed25519 em toda mensagem (Marco 3)
- [x] App com sensores do celular e atuador, painel web do professor, banco temporal, relatório e LGPD (Marco 4)
- [x] 197 testes automatizados e testes de falha com o sistema rodando (Marco 4)
- [x] Nome e matrícula cifrados no broker (cadastro para o servidor, relatório para o professor da turma)

### O que foi implementado e o que ficou como projeto

| Projeto (Atividade 01) | Implementado (Marco 4) |
|---|---|
| 3 âncoras ESP32 em malha ESP-NOW com líder | **2 âncoras**: o notebook (`anc-pc-1`) e uma ESP32 (`anc-pc-2`), que só anunciam por Bluetooth (o celular leva o token delas ao servidor); sem malha nem gateway |
| trilateração + pertinência ao polígono da sala | com 2 âncoras, **região**: dentro se perto (limiar calibrado a 1 m) de alguma delas |
| token da âncora a cada 10–15 s | a cada 12 s (HMAC do segredo da âncora com a janela de tempo) |
| heartbeat de 60–90 s | 1 s, na aula comprimida da demonstração (escala 50: a noite 18:50–22:00 dura 228 s) |
| chave no cofre de hardware | chave Ed25519 no armazenamento seguro do Android (cifrado pelo Keystore), não dentro do chip |
| orçamento de 15 min, avisos aos 10 e 13 min, 75 % da aula | igual, nos tempos comprimidos, com intervalo e margem de volta |
