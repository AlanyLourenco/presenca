# Testes automatizados — teste, módulo, requisito e resultado

Gerado por `python documentacao/gerar_testes.py` a partir da saída real dos comandos abaixo
(Windows 10, Python 3.10.11, Node v24.18.0, PostgreSQL 16 +
TimescaleDB ligado).

```powershell
cd servidor ; python -m pytest testes -v     # servidor: unitários e de funcionalidade
cd ..\app ; npm test                         # app: unitários (node --test)
```

**Servidor:** 143 de 143 passaram.
**App:** 54 de 54 passaram.

Unitários: regra pura, sem rede (`test_permanencia.py`, testes do app). De funcionalidade /
integração: o servidor inteiro recebendo mensagens assinadas como chegariam do broker
(`test_servidor.py`, `test_uma_ancora.py`, `test_marco4.py`, `test_contas.py`), o painel web por
HTTP de verdade (`test_painel.py`, `test_contas.py`) e o PostgreSQL/TimescaleDB real (`test_pg_*`).

## Resumo por requisito (servidor)

| Requisito | Testes |
|---|---|
| Regra de permanência (estado e tempo) | 25 |
| Contas de professor e autorização | 20 |
| Intervalo da aula | 13 |
| Segurança: identidade e assinatura | 11 |
| Segurança: token da âncora e repetição | 10 |
| Mapa ao vivo (posição estimada) | 8 |
| Sessão da aula (início, fim, aula nova) | 8 |
| Segurança: autenticação e autorização do painel | 7 |
| Anomalias de entrega (duplicata, ordem, perda) | 6 |
| Persistência (PostgreSQL real) e falhas do banco | 5 |
| Sensores do celular | 5 |
| Contratos (JSON Schema) | 4 |
| Região dentro/fora e sessões por aparelho | 4 |
| Atuador (comando ao celular) | 3 |
| LGPD: eliminação | 3 |
| Persistência | 2 |
| Privacidade: dados pessoais cifrados no broker | 2 |
| Recuperação após reinício | 2 |
| Relatório do professor e exportação | 2 |
| Vigia: âncora muda / silêncio | 2 |
| Cadastro (nome e matrícula) | 1 |

## Servidor

| Arquivo | Teste | Módulo | Requisito | Resultado |
|---|---|---|---|---|
| `test_contas.py` | `test_criar_conta_guarda_so_o_resumo_e_email_e_unico` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_entrar_com_senha` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_trocar_senha` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_desafio_prova_certa_entra_e_nao_pode_ser_reusada` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_desafio_recusa_senha_errada_e_outro_aparelho` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_desafio_nao_revela_se_o_email_existe` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_cinco_erros_fazem_esperar` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_cada_professor_ve_so_as_suas_turmas` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_app_entra_com_a_conta_sem_a_senha_passar_pelo_broker` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_pedido_de_conta_fora_do_contrato_e_recusado` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_professor_cria_a_conta_pelo_app_e_ja_entra` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_conta_com_resumo_alterado_no_caminho_e_recusada` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_aluno_apaga_os_proprios_dados_pelo_app` | servidor/contas.py, servidor.py, api.py, seguranca.py | LGPD: eliminação | passou |
| `test_contas.py` | `test_ninguem_apaga_os_dados_de_outro_aluno` | servidor/contas.py, servidor.py, api.py, seguranca.py | Segurança: identidade e assinatura | passou |
| `test_contas.py` | `test_pedido_de_apagar_antigo_ou_repetido_e_recusado` | servidor/contas.py, servidor.py, api.py, seguranca.py | LGPD: eliminação | passou |
| `test_contas.py` | `test_professor_pausa_pelo_app_mesmo_depois_de_reiniciar_o_servidor` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_pausa_repetida_antiga_ou_de_quem_nao_e_professor_e_recusada` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_turma_criada_no_app_vai_para_a_conta_de_quem_criou_e_ninguem_toma` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_turma_com_codigo_trocado_e_recusada` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_criar_conta_no_painel_abre_sessao_e_comeca_sem_turmas` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_seguranca_no_painel_professor_ve_so_os_comandos_das_turmas_dele` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_contas.py` | `test_criar_conta_com_senhas_diferentes_volta_com_erro` | servidor/contas.py, servidor.py, api.py, seguranca.py | Contas de professor e autorização | passou |
| `test_mapa.py` | `test_duas_ancoras_acha_o_ponto_ou_o_espelho` | servidor/mapa.py | Mapa ao vivo (posição estimada) | passou |
| `test_mapa.py` | `test_o_lado_do_espelho_e_fixo_por_aluno` | servidor/mapa.py | Mapa ao vivo (posição estimada) | passou |
| `test_mapa.py` | `test_perto_de_uma_e_longe_da_outra_fica_depois_da_ancora` | servidor/mapa.py | Mapa ao vivo (posição estimada) | passou |
| `test_mapa.py` | `test_uma_ancora_poe_o_ponto_na_distancia_certa` | servidor/mapa.py | Mapa ao vivo (posição estimada) | passou |
| `test_mapa.py` | `test_sem_sinal_nao_tem_posicao` | servidor/mapa.py | Mapa ao vivo (posição estimada) | passou |
| `test_mapa.py` | `test_sinal_fraquissimo_e_cortado_no_limite_do_mapa` | servidor/mapa.py | Mapa ao vivo (posição estimada) | passou |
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
| `test_marco4.py` | `test_relatorio_vai_selado_so_para_o_celular_do_professor_dono_da_turma` | servidor/servidor.py, banco.py, relatorio.py | Privacidade: dados pessoais cifrados no broker | passou |
| `test_marco4.py` | `test_cadastro_v2_chega_selado_e_o_v1_antigo_sai_do_broker` | servidor/servidor.py, banco.py, relatorio.py | Privacidade: dados pessoais cifrados no broker | passou |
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
| `test_marco4.py` | `test_mapa_ao_vivo_mostra_o_celular_so_para_o_dono_da_turma` | servidor/servidor.py, banco.py, relatorio.py | Mapa ao vivo (posição estimada) | passou |
| `test_marco4.py` | `test_mapa_ao_vivo_esquece_o_aluno_eliminado` | servidor/servidor.py, banco.py, relatorio.py | Mapa ao vivo (posição estimada) | passou |
| `test_marco4.py` | `test_botao_de_intervalo_congela_a_turma_e_avisa_o_celular` | servidor/servidor.py, banco.py, relatorio.py | Intervalo da aula | passou |
| `test_marco4.py` | `test_intervalo_sem_aula_aberta_nao_faz_nada` | servidor/servidor.py, banco.py, relatorio.py | Intervalo da aula | passou |
| `test_marco4.py` | `test_pausa_pelo_app_so_de_professor_da_turma` | servidor/servidor.py, banco.py, relatorio.py | Contas de professor e autorização | passou |
| `test_marco4.py` | `test_relogio_de_quem_esta_fora_tem_escala_propria` | servidor/servidor.py, banco.py, relatorio.py | Regra de permanência (estado e tempo) | passou |
| `test_painel.py` | `test_sem_login_a_api_recusa_e_a_pagina_manda_entrar` | servidor/api.py, painel/ | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_operacao_fora_da_permissao_e_recusada` | servidor/api.py, painel/ | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_senha_errada_nao_abre_sessao` | servidor/api.py, painel/ | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_cinco_erros_seguidos_bloqueiam_por_um_minuto` | servidor/api.py, painel/ | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_com_login_le_o_relatorio_e_manda_o_comando` | servidor/api.py, painel/ | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_sair_encerra_a_sessao` | servidor/api.py, painel/ | Segurança: autenticação e autorização do painel | passou |
| `test_painel.py` | `test_script_entra_com_a_senha_no_cabecalho` | servidor/api.py, painel/ | Segurança: autenticação e autorização do painel | passou |
| `test_pausa.py` | `test_quem_fica_a_noite_toda_tem_100_por_cento_sem_contar_o_intervalo` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_sair_no_intervalo_e_voltar_a_tempo_nao_gasta_tolerancia` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_voltar_dentro_da_margem_nao_gasta_tolerancia` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_passou_da_margem_gasta_so_o_que_passou` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_no_meio_da_margem_o_estado_e_tolerancia_sem_gastar` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_quem_estava_no_banheiro_quando_o_intervalo_comecou` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_intervalo_aberto_pelo_botao_congela_ate_o_professor_retomar` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_quem_nunca_entrou_continua_fora_depois_do_intervalo` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_agenda_da_noite_comprimida` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_sem_intervalo_na_agenda_nada_muda` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
| `test_pausa.py` | `test_botao_entre_dois_heartbeats_ja_vale_no_recalculo` | servidor/permanencia.py (intervalo e margem de volta) | Intervalo da aula | passou |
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
| `test_servidor.py` | `test_heartbeat_de_exemplo_respeita_o_contrato` | servidor/servidor.py | Contratos (JSON Schema) | passou |
| `test_servidor.py` | `test_respostas_respeitam_os_contratos` | servidor/servidor.py | Contratos (JSON Schema) | passou |
| `test_servidor.py` | `test_estado_e_retido_e_por_aluno` | servidor/servidor.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_campo_desconhecido_e_rejeitado_pelo_contrato` | servidor/servidor.py | Contratos (JSON Schema) | passou |
| `test_servidor.py` | `test_mensagem_sem_assinatura_e_recusada` | servidor/servidor.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_carga_alterada_depois_de_assinada_e_recusada` | servidor/servidor.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_assinatura_de_outro_topico_e_recusada` | servidor/servidor.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_falar_em_nome_de_outro_aluno_e_recusado` | servidor/servidor.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_token_de_outra_janela_e_recusado` | servidor/servidor.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_token_inventado_e_recusado` | servidor/servidor.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_heartbeat_da_fila_aceita_token_de_ate_6_min` | servidor/servidor.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_heartbeat_da_fila_com_token_mais_velho_que_a_fila_e_recusado` | servidor/servidor.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_token_antigo_so_vale_se_vier_marcado_da_fila` | servidor/servidor.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_ancora_nao_ouvida_nao_precisa_de_token` | servidor/servidor.py | Segurança: token da âncora e repetição | passou |
| `test_servidor.py` | `test_respostas_saem_assinadas_pelo_servidor` | servidor/servidor.py | Segurança: identidade e assinatura | passou |
| `test_servidor.py` | `test_duplicata_nao_entra_no_log` | servidor/servidor.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_fora_de_ordem_e_aceito_na_posicao_original` | servidor/servidor.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_atrasado_que_preenche_lacuna_nao_fica_como_perdido` | servidor/servidor.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_servidor.py` | `test_salto_conta_os_perdidos` | servidor/servidor.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_reboot_nao_vira_duplicata` | servidor/servidor.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_lote_atrasado_recalcula_o_passado` | servidor/servidor.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_servidor.py` | `test_contador_ingenuo_infla_com_duplicatas` | servidor/servidor.py | Anomalias de entrega (duplicata, ordem, perda) | passou |
| `test_servidor.py` | `test_dois_aparelhos_tem_sessoes_separadas` | servidor/servidor.py | Região dentro/fora e sessões por aparelho | passou |
| `test_servidor.py` | `test_aula_seguinte_abre_sessao_nova_para_o_aluno` | servidor/servidor.py | Sessão da aula (início, fim, aula nova) | passou |
| `test_uma_ancora.py` | `test_perto_do_notebook_e_dentro` | servidor/servidor.py, permanencia.py | Região dentro/fora e sessões por aparelho | passou |
| `test_uma_ancora.py` | `test_longe_ou_sem_sinal_e_fora` | servidor/servidor.py, permanencia.py | Região dentro/fora e sessões por aparelho | passou |
| `test_uma_ancora.py` | `test_sem_calibracao_ainda_e_neutro` | servidor/servidor.py, permanencia.py | Região dentro/fora e sessões por aparelho | passou |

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
| `assinatura.test.ts` | o pseudônimo é o mesmo que o servidor calcula para a mesma chave | assinatura Ed25519 e identidade | passou |
| `assinatura.test.ts` | envelope assinado abre e devolve a carga | assinatura Ed25519 e identidade | passou |
| `assinatura.test.ts` | carga alterada, outro tópico ou mensagem crua são recusados | assinatura Ed25519 e identidade | passou |
| `assinatura.test.ts` | estado assinado por outra chave que não a do servidor é recusado | assinatura Ed25519 e identidade | passou |
| `assinatura.test.ts` | heartbeat v2 leva o token ouvido; âncora calada vai sem token | assinatura Ed25519 e identidade | passou |
| `cifra-conta.test.ts` | cifra muda a cada vez (chave efêmera nova) e tem o formato do contrato | cifra do resumo da senha na conta | passou |
| `cifra-conta.test.ts` | o servidor abre o resumo e recusa se alterarem no caminho | cifra do resumo da senha na conta | passou |
| `conta.test.ts` | conta: resumo e prova iguais aos do servidor (contas.py) | conta do professor, cadastro cifrado, LGPD | passou |
| `conta.test.ts` | conta: e-mail e pedido | conta do professor, cadastro cifrado, LGPD | passou |
| `conta.test.ts` | perfil: exige nome e sobrenome, limpa matrícula e e-mail | conta do professor, cadastro cifrado, LGPD | passou |
| `conta.test.ts` | perfil: cadastro da turma sai do perfil, com o nome selado para o servidor | conta do professor, cadastro cifrado, LGPD | passou |
| `conta.test.ts` | métricas: média, faltas, sequência e por turma | conta do professor, cadastro cifrado, LGPD | passou |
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
| `marco4.test.ts` | relatório: só abre assinado pelo servidor, da turma certa e selado para ESTE celular | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | CSV: ";" e vírgula decimal, e nome com ";" vai entre aspas | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | giroscópio, barômetro e luz: média da janela e campos no presenca.sensor.v1 | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | sem os sensores novos, os campos vão null (contrato aceita) | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | passos: conta só os da janela e calcula a cadência; magnetômetro vai em µT | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | pedido de intervalo segue o contrato presenca.pausa.v1 | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `marco4.test.ts` | turma publicada segue o contrato: os campos locais (papel, publicada) não vão para a rede | heartbeat v3, sensores, comandos, relatório, CSV | passou |
| `selo.test.ts` | selo abre só com a chave certa e muda a cada vez | selo (dados cifrados para uma chave pública) | passou |
| `selo.test.ts` | cadastro: o servidor abre o que o app selou | selo (dados cifrados para uma chave pública) | passou |
| `selo.test.ts` | relatório: o app abre o que o servidor selou para ele, e só ele | selo (dados cifrados para uma chave pública) | passou |
| `turma.test.ts` | código: gera no alfabeto e aceita as formas digitadas e do QR | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | aula em andamento pela grade, com fim no horário do período | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | aula de demonstração vale só na janela dela | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | próxima aula é a da semana seguinte quando a de hoje já passou | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | turma recebida da rede é conferida | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | o limiar de 1 m viaja com a turma; valor absurdo vira "não calibrado" | turma, grade de aulas, calibração | passou |
| `turma.test.ts` | plural concorda com o número | turma, grade de aulas, calibração | passou |

## Testes manuais e ao vivo

O que depende do rádio e do Android real não tem teste automatizado e é mostrado no vídeo
(gravado com o celular real): Bluetooth do celular ouvindo as âncoras, segundo plano com a
tela apagada, vibração, lanterna, notificação "Estou aqui" e queda real do servidor e do banco
no meio da aula (`ataques/travar_banco.py`).

Na auditoria final (03/12), pelo broker real: servidor + professor simulado (conta, login por
desafio, turma publicada) + 2 celulares simulados (`ataques/celulares.py`, cadastro cifrado).
O professor abriu o relatório cifrado para o celular dele, com os 2 nomes; um cliente só com a
senha do app, escutando `cadastro/+` e `relatorio/<turma>`, não viu nome nenhum.
