# Testes automatizados — teste, módulo, requisito e resultado

Gerado a partir da saída real dos comandos abaixo (Windows 11, Python 3.10, Node 24,
PostgreSQL 16.6 + TimescaleDB 2.17.2 ligado).

```powershell
cd servidor ; python -m pytest testes -v     # servidor: unitários e de funcionalidade
cd ..\app ; npm test                         # app: unitários (node --test)
```

**Servidor:** 97 passed. **App:** 41 de 41 passaram.

Unitários: regra pura, sem rede (`test_permanencia.py`, testes do app). De funcionalidade /
integração: o servidor inteiro recebendo mensagens assinadas como chegariam do broker
(`test_servidor.py`, `test_uma_ancora.py`, `test_marco4.py`), o painel web por HTTP de verdade
(`test_painel.py`) e o PostgreSQL/TimescaleDB real (`test_pg_*`).

## Resumo por requisito

| Requisito | Testes |
|---|---|
| Regra de permanência (estado e tempo) | 24 |
| Segurança: token da âncora e repetição | 10 |
| Segurança: identidade e assinatura | 10 |
| Sessão da aula (início, fim, aula nova) | 8 |
| Segurança: autenticação e autorização do painel | 7 |
| Anomalias de entrega (duplicata, ordem, perda) | 6 |
| Sensores do celular | 5 |
| Persistência (PostgreSQL real) e falhas do banco | 5 |
| Contratos (JSON Schema) | 4 |
| Região dentro/fora e sessões por aparelho | 4 |
| Atuador (comando ao celular) | 3 |
| Relatório do professor e exportação | 3 |
| Persistência | 2 |
| Recuperação após reinício | 2 |
| Vigia: âncora muda / silêncio | 2 |
| Cadastro (nome e matrícula) | 1 |
| LGPD: eliminação | 1 |

## Servidor

| Arquivo | Teste | Módulo | Requisito | Resultado |
|---|---|---|---|---|
| `test_marco4.py` | `test_mensagens_de_exemplo_respeitam_os_contratos` | servidor/servidor.py, banco.py, relatorio.py | Contratos (JSON Schema) | passou |
| `test_marco4.py` | `test_heartbeat_v3_abre_sessao_da_turma_e_da_aula` | servidor/servidor.py, banco.py, relatorio.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_marco4.py` | `test_aula_nova_abre_sessao_nova` | servidor/servidor.py, banco.py, relatorio.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_marco4.py` | `test_todo_heartbeat_vai_para_o_banco_inclusive_duplicata` | servidor/servidor.py, banco.py, relatorio.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_marco4.py` | `test_recusa_vai_para_o_banco` | servidor/servidor.py, banco.py, relatorio.py | Persistência | passou |
| `test_marco4.py` | `test_servidor_reiniciado_recupera_a_aula_e_continua_igual` | servidor/servidor.py, banco.py, relatorio.py | Recuperação após reinício | passou |
| `test_marco4.py` | `test_depois_de_reiniciar_repetida_continua_sendo_repetida` | servidor/servidor.py, banco.py, relatorio.py | Segurança: token da âncora e repetição | passou |
| `test_marco4.py` | `test_aviso_ja_enviado_nao_e_reenviado_depois_de_reiniciar` | servidor/servidor.py, banco.py, relatorio.py | Recuperação após reinício | passou |
| `test_marco4.py` | `test_sensor_do_celular_e_aceito_e_gravado` | servidor/servidor.py, banco.py, relatorio.py | Sensores do celular | passou |
| `test_marco4.py` | `test_sensor_repetido_nao_e_gravado_duas_vezes` | servidor/servidor.py, banco.py, relatorio.py | Segurança: token da âncora e repetição | passou |
| `test_marco4.py` | `test_sensor_em_nome_de_outro_e_recusado` | servidor/servidor.py, banco.py, relatorio.py | Segurança: identidade e assinatura | passou |
| `test_marco4.py` | `test_silencio_com_bateria_baixa_diz_que_e_bateria` | servidor/servidor.py, banco.py, relatorio.py | Sensores do celular | passou |
| `test_marco4.py` | `test_ancora_que_ninguem_ouve_e_avisada` | servidor/servidor.py, banco.py, relatorio.py | Vigia: âncora muda / silêncio | passou |
| `test_marco4.py` | `test_comando_sai_assinado_e_dentro_do_contrato` | servidor/servidor.py, banco.py, relatorio.py | Atuador (comando ao celular) | passou |
| `test_marco4.py` | `test_comando_para_aluno_sem_aula_nao_sai` | servidor/servidor.py, banco.py, relatorio.py | Atuador (comando ao celular) | passou |
| `test_marco4.py` | `test_confirmacao_do_celular_fecha_o_laco` | servidor/servidor.py, banco.py, relatorio.py | Atuador (comando ao celular) | passou |
| `test_marco4.py` | `test_confirmacao_forjada_por_outro_aluno_e_recusada` | servidor/servidor.py, banco.py, relatorio.py | Segurança: identidade e assinatura | passou |
| `test_marco4.py` | `test_relatorio_tem_nome_do_cadastro_e_respeita_o_contrato` | servidor/servidor.py, banco.py, relatorio.py | Segurança: identidade e assinatura | passou |
| `test_marco4.py` | `test_relatorio_e_publicado_retido_e_assinado` | servidor/servidor.py, banco.py, relatorio.py | Relatório do professor e exportação | passou |
| `test_marco4.py` | `test_csv_abre_no_excel_em_portugues` | servidor/servidor.py, banco.py, relatorio.py | Relatório do professor e exportação | passou |
| `test_marco4.py` | `test_duas_ancoras_perto_de_qualquer_uma_e_dentro` | servidor/servidor.py, banco.py, relatorio.py | Vigia: âncora muda / silêncio | passou |
| `test_marco4.py` | `test_heartbeat_ouvindo_o_esp32_e_aceito_com_o_token_dele` | servidor/servidor.py, banco.py, relatorio.py | Segurança: token da âncora e repetição | passou |
| `test_marco4.py` | `test_token_de_ancora_que_nao_e_da_sala_e_recusado` | servidor/servidor.py, banco.py, relatorio.py | Segurança: token da âncora e repetição | passou |
| `test_marco4.py` | `test_quem_chega_atrasado_conta_desde_o_inicio_da_aula` | servidor/servidor.py, banco.py, relatorio.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_marco4.py` | `test_quem_chega_no_inicio_comeca_no_primeiro_heartbeat` | servidor/servidor.py, banco.py, relatorio.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_marco4.py` | `test_celular_que_para_de_mandar_tem_a_aula_fechada_no_fim` | servidor/servidor.py, banco.py, relatorio.py | Sensores do celular | passou |
| `test_marco4.py` | `test_aula_nova_fecha_a_anterior` | servidor/servidor.py, banco.py, relatorio.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_marco4.py` | `test_giroscopio_barometro_e_luz_sao_gravados` | servidor/servidor.py, banco.py, relatorio.py | Sensores do celular | passou |
| `test_marco4.py` | `test_relatorio_marca_outro_andar_pelo_barometro_e_celular_no_escuro` | servidor/servidor.py, banco.py, relatorio.py | Sensores do celular | passou |
| `test_marco4.py` | `test_passos_e_magnetometro_sao_gravados` | servidor/servidor.py, banco.py, relatorio.py | Persistência | passou |
| `test_marco4.py` | `test_relatorio_marca_quem_andou_e_campo_magnetico_diferente` | servidor/servidor.py, banco.py, relatorio.py | Relatório do professor e exportação | passou |
| `test_marco4.py` | `test_cadastro_no_topico_de_outro_aluno_e_recusado` | servidor/servidor.py, banco.py, relatorio.py | Segurança: identidade e assinatura | passou |
| `test_marco4.py` | `test_cadastro_retido_reentregue_nao_conta_como_sinal_de_vida` | servidor/servidor.py, banco.py, relatorio.py | Cadastro (nome e matrícula) | passou |
| `test_marco4.py` | `test_apagar_aluno_remove_tudo_dele_e_so_dele` | servidor/servidor.py, banco.py, relatorio.py | LGPD: eliminação | passou |
| `test_marco4.py` | `test_pg_grava_recupera_e_apaga` | servidor/servidor.py, banco.py, relatorio.py | Persistência (PostgreSQL real) e falhas do banco | passou |
| `test_marco4.py` | `test_pg_banco_fora_guarda_na_fila_e_grava_quando_volta` | servidor/servidor.py, banco.py, relatorio.py | Persistência (PostgreSQL real) e falhas do banco | passou |
| `test_marco4.py` | `test_pg_banco_travado_nao_atrasa_as_mensagens` | servidor/servidor.py, banco.py, relatorio.py | Persistência (PostgreSQL real) e falhas do banco | passou |
| `test_marco4.py` | `test_pg_leitura_travada_desiste_no_tempo_limite` | servidor/servidor.py, banco.py, relatorio.py | Persistência (PostgreSQL real) e falhas do banco | passou |
| `test_marco4.py` | `test_pg_relatorio_lento_nao_segura_as_mensagens` | servidor/servidor.py, banco.py, relatorio.py | Persistência (PostgreSQL real) e falhas do banco | passou |
| `test_painel.py` | `test_sem_login_a_api_recusa_e_a_pagina_manda_entrar` | servidor/api.py (painel web) | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_operacao_fora_da_permissao_e_recusada` | servidor/api.py (painel web) | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_senha_errada_nao_abre_sessao` | servidor/api.py (painel web) | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_cinco_erros_seguidos_bloqueiam_por_um_minuto` | servidor/api.py (painel web) | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_com_login_le_o_relatorio_e_manda_o_comando` | servidor/api.py (painel web) | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_sair_encerra_a_sessao` | servidor/api.py (painel web) | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_script_entra_com_a_senha_no_cabecalho` | servidor/api.py (painel web) | Segurança: autenticação e autorização do painel | passou |
| `test_permanencia.py` | `test_escala_comprime_todos_os_tempos_juntos` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_trilateracao_recupera_o_ponto[ponto0]` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_trilateracao_recupera_o_ponto[ponto1]` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_trilateracao_recupera_o_ponto[ponto2]` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_trilateracao_recupera_o_ponto[ponto3]` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_sinal_forte_na_sala_vizinha_nao_conta` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_dentro_da_sala_e_dentro_do_alcance` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_fora_do_alcance_decide_sem_posicao` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_ancora_nao_ouvida_deixa_neutro` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_entrada_exige_persistencia_e_conta_desde_o_inicio_real` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_oscilacao_curta_nao_derruba_a_presenca` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_neutro_interrompe_a_condicao` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_ausencia_curta_e_creditada_apos_requalificar` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_ausencia_fica_provisoria_ate_requalificar` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_voltar_por_instantes_nao_reabre_credito` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_avisos_chegam_antes_do_limite_e_uma_vez_so` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_orcamento_esgotado_estorna_a_ausencia_inteira` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_orcamento_e_por_sessao_nao_por_evento` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_acumulador_e_monotonico_nunca_zera_ao_sair` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_quem_sai_no_fim_soma_o_que_assistiu` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_saida_nao_confirmada_no_fim_nao_anula_a_ausencia_tolerada` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_retorno_a_tempo_nao_e_punido_pela_demora_da_confirmacao` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_ordem_de_chegada_nao_altera_o_resultado` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_permanencia.py` | `test_lote_atrasado_corrige_o_passado` | servidor/permanencia.py | Regra de permanência (estado e tempo) | passou |
| `test_servidor.py` | `test_heartbeat_de_exemplo_respeita_o_contrato` | servidor/servidor.py + seguranca.py | Contratos (JSON Schema) | passou |
| `test_servidor.py` | `test_respostas_respeitam_os_contratos` | servidor/servidor.py + seguranca.py | Contratos (JSON Schema) | passou |
| `test_servidor.py` | `test_estado_e_retido_e_por_aluno` | servidor/servidor.py + seguranca.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_campo_desconhecido_e_rejeitado_pelo_contrato` | servidor/servidor.py + seguranca.py | Contratos (JSON Schema) | passou |
| `test_servidor.py` | `test_mensagem_sem_assinatura_e_recusada` | servidor/servidor.py + seguranca.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_carga_alterada_depois_de_assinada_e_recusada` | servidor/servidor.py + seguranca.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_assinatura_de_outro_topico_e_recusada` | servidor/servidor.py + seguranca.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_falar_em_nome_de_outro_aluno_e_recusado` | servidor/servidor.py + seguranca.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_token_de_outra_janela_e_recusado` | servidor/servidor.py + seguranca.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_token_inventado_e_recusado` | servidor/servidor.py + seguranca.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_heartbeat_da_fila_aceita_token_de_ate_6_min` | servidor/servidor.py + seguranca.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_heartbeat_da_fila_com_token_mais_velho_que_a_fila_e_recusado` | servidor/servidor.py + seguranca.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_token_antigo_so_vale_se_vier_marcado_da_fila` | servidor/servidor.py + seguranca.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_ancora_nao_ouvida_nao_precisa_de_token` | servidor/servidor.py + seguranca.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_respostas_saem_assinadas_pelo_servidor` | servidor/servidor.py + seguranca.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_duplicata_nao_entra_no_log` | servidor/servidor.py + seguranca.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_fora_de_ordem_e_aceito_na_posicao_original` | servidor/servidor.py + seguranca.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_atrasado_que_preenche_lacuna_nao_fica_como_perdido` | servidor/servidor.py + seguranca.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_servidor.py` | `test_salto_conta_os_perdidos` | servidor/servidor.py + seguranca.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_reboot_nao_vira_duplicata` | servidor/servidor.py + seguranca.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_lote_atrasado_recalcula_o_passado` | servidor/servidor.py + seguranca.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_servidor.py` | `test_contador_ingenuo_infla_com_duplicatas` | servidor/servidor.py + seguranca.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_dois_aparelhos_tem_sessoes_separadas` | servidor/servidor.py + seguranca.py | Região dentro/fora e sessões por aparelho | passou |
| `test_servidor.py` | `test_aula_seguinte_abre_sessao_nova_para_o_aluno` | servidor/servidor.py + seguranca.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_uma_ancora.py` | `test_perto_do_notebook_e_dentro` | servidor/servidor.py (sala de 1 âncora) | Região dentro/fora e sessões por aparelho | passou |
| `test_uma_ancora.py` | `test_longe_ou_sem_sinal_e_fora` | servidor/servidor.py (sala de 1 âncora) | Região dentro/fora e sessões por aparelho | passou |
| `test_uma_ancora.py` | `test_sem_calibracao_ainda_e_neutro` | servidor/servidor.py (sala de 1 âncora) | Região dentro/fora e sessões por aparelho | passou |

## App (`app/src/lib`)

| Arquivo | Teste | Cobre | Resultado |
|---|---|---|---|
| `aparelho.test.ts` | região fica indeterminada até a janela encher e então entra | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | histerese: na faixa morta mantém, abaixo de −85 sai | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | abaixo de −100 a âncora vira não ouvida e nenhuma ouvida é fora | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | heartbeat segue o contrato do ESP32 | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | anomalias: duplicata reenvia igual, fora de ordem troca, salto pula 5 | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | sem rede retém, entrega bufferizado e descarta o mais antigo no teto | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | BLE: acima do limiar de 1 m entra; na histerese mantém; abaixo dela sai | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | BLE: um pacote isolado não muda a região (mediana) | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | BLE: âncora calada vira não ouvida e fora do alcance | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | BLE: calibração é a mediana e a distância a 1 m sai 1 m | medidor BLE, fila sem rede, heartbeat | passou |
| `aparelho.test.ts` | BLE: sem calibração não decide dentro nem fora | medidor BLE, fila sem rede, heartbeat | passou |
| `assinatura.test.ts` | o pseudônimo é o mesmo que o servidor calcula para a mesma chave | assinatura Ed25519, pseudônimo, envelope | passou |
| `assinatura.test.ts` | envelope assinado abre e devolve a carga | assinatura Ed25519, pseudônimo, envelope | passou |
| `assinatura.test.ts` | carga alterada, outro tópico ou mensagem crua são recusados | assinatura Ed25519, pseudônimo, envelope | passou |
| `assinatura.test.ts` | estado assinado por outra chave que não a do servidor é recusado | assinatura Ed25519, pseudônimo, envelope | passou |
| `assinatura.test.ts` | heartbeat v2 leva o token ouvido; âncora calada vai sem token | assinatura Ed25519, pseudônimo, envelope | passou |
| `marco4.test.ts` | 2 âncoras: perto do ESP32 (e longe do notebook) é dentro | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | 2 âncoras: só sai quando está longe das duas | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | 2 âncoras: ESP32 sem calibração não decide sozinho | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | 2 âncoras: anúncio de âncora de outra sala é ignorado | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | turma do Marco 3 (só limiar1mDbm) continua valendo para o notebook | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | heartbeat v3 leva turma e aula; a cada 5 s com a mesma sequência | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | id da aula: demonstração pelo início; grade pela data e hora | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | acelerômetro: celular parado tem desvio quase zero; na mão, não | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | sensor: monta presenca.sensor.v1 com id deduplicável | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | comando do servidor e do professor são executados | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | comando de estranho (mesmo com a senha do broker) é recusado | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | comando repetido, vencido ou de outro aluno não é executado | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | comando com tópico trocado (copiado de outro aluno) falha na assinatura | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | confirmação respeita o contrato | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | relatório só vale assinado pelo servidor e da turma certa | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | CSV: ";" e vírgula decimal, e nome com ";" vai entre aspas | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | giroscópio, barômetro e luz: média da janela e campos no presenca.sensor.v1 | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | sem os sensores novos, os campos vão null (contrato aceita) | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | passos: conta só os da janela e calcula a cadência; magnetômetro vai em µT | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `turma.test.ts` | código: gera no alfabeto e aceita as formas digitadas e do QR | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | aula em andamento pela grade, com fim no horário do período | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | aula de demonstração vale só na janela dela | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | próxima aula é a da semana seguinte quando a de hoje já passou | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | turma recebida da rede é conferida | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | o limiar de 1 m viaja com a turma; valor absurdo vira "não calibrado" | turma, grade de aulas, calibração | passou |

## Testes manuais (vídeo do Marco 4)

O que depende do rádio e do Android real não tem teste automatizado e é mostrado no vídeo
(gravado com o celular real): Bluetooth do celular ouvindo a âncora do notebook,
segundo plano com a tela apagada, vibração, lanterna, notificação "Estou aqui" e queda
real do servidor e do banco no meio da aula (`ataques/travar_banco.py`).
