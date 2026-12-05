# Contribuições individuais e declaração de uso de IA

## Contribuições individuais

O projeto foi feito **individualmente**: o grupo tem uma integrante.

| Integrante | Matrícula | Responsabilidades |
|---|---|---|
| Alany Gabrielly | 202105018 | todas: cenário e decisões de projeto (Atividades 01 e 02), aparelho simulado e servidor (Marco 2), segurança (Marco 3), sistema completo (Marco 4: app, âncora, servidor, banco, painel web, testes, documentação, artigo e vídeo); testes com o celular real e as gravações |

## Declaração de uso de inteligência artificial

Exigida pelas Orientações do Marco 4. O artigo traz a mesma declaração (seção 8).

| Item | Declaração |
|---|---|
| **Ferramenta** | Claude (Anthropic), pelo Claude Code, assistente de programação no terminal |
| **Finalidade** | analisar as demandas e o retorno do professor (Orientações de cada marco), montar um plano de construção do aplicativo e do sistema, revisar trechos de código e ajudar a resolver impedimentos técnicos (por exemplo, o bloqueio de varredura Bluetooth do Android e o banco travado atrasando mensagens) |
| **O que veio da autora** | o cenário, a ideia de medir **permanência** em vez de presença, as decisões fechadas do projeto (âncora que só transmite, identidade por par de chaves, acumulador retroativo, orçamento de ausência por sessão), as escolhas de escopo de cada marco (por exemplo, 1 âncora no Marco 4), as perguntas ao professor e a interpretação das respostas, a identidade visual, os testes com o celular real e a narração do vídeo |
| **Sugestões aproveitadas** | entre outras: a fila de gravação do banco em thread própria (depois de o teste ao vivo mostrar que o banco travado atrasava as mensagens); usar o barômetro e o magnetômetro comparados à mediana da turma como indício de "outro andar"/"outro lugar", e o contador de passos no lugar de uma "velocidade" (sem GPS); fechar no fim da aula a sessão de quem parou de mandar; contar o atrasado desde o início da aula; o painel web separado do app, com login |
| **Sugestões descartadas** | entre outras: adivinhar bateria pelo formato da queda do sinal (já rejeitado no projeto); colocar a credencial do professor dentro do app |
| **Validação** | nada entrou sem rodar: 143 testes automatizados no servidor e 54 no app (`documentacao/testes.md`), testes ao vivo pelo broker real com o celular de verdade e celulares simulados, testes de falha provocada (servidor derrubado, banco congelado, celular sem rede) e revisão humana de cada documento. Dois defeitos achados no teste ao vivo foram corrigidos com teste novo para cada um |
| **Responsabilidade** | a autora revisou e responde por todo o conteúdo entregue |
