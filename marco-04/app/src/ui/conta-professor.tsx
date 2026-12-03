/**
 * Formulário da conta de professor: ENTRAR (o padrão: a pessoa já tem conta) ou
 * CRIAR, com o link destacado embaixo ("Não tem conta? Cadastre-se" / "Já tem conta? Entrar").
 * Usado nas boas-vindas (docente ou os dois) e na área do professor.
 *
 * Só o professor tem senha: ela protege as turmas e o painel web. O estudante
 * não tem, quem o identifica é a chave do aparelho (decisão 5). A senha não sai
 * do celular (lib/conta.ts e lib/cifra-conta.ts).
 */
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, type TextInput, View } from 'react-native';
import { criarConta, entrarComConta, type ContaProfessor } from '@/lib/conta';
import { emailValido, SENHA_MINIMA } from '@/lib/conta-cripto';
import { lerAjuste } from '@/lib/db';
import { CHAVE_PERFIL, lerPerfil } from '@/lib/perfil';
import { Botao, Campo, Cartao, Icone, Linha, Texto } from '@/ui/componentes';
import { espaco, useCores } from '@/ui/tema';

export type ModoConta = 'entrar' | 'criar';

export function FormContaProfessor({ modoInicial = 'entrar', aoEntrar, aoTrocarModo }: {
  modoInicial?: ModoConta;
  aoEntrar: (conta: ContaProfessor) => void;
  aoTrocarModo?: (m: ModoConta) => void;
}) {
  const db = useSQLiteContext();
  const c = useCores();
  const [modo, setModo] = useState<ModoConta>(modoInicial);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirma, setConfirma] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const campoSenha = useRef<TextInput>(null);
  const campoConfirma = useRef<TextInput>(null);
  const criando = modo === 'criar';

  // Nome e e-mail já vêm do perfil das boas-vindas.
  useEffect(() => {
    lerAjuste(db, CHAVE_PERFIL).then((t) => {
      const p = lerPerfil(t);
      if (p) { setNome((n) => n || p.nome); setEmail((e) => e || p.email); }
    });
  }, [db]);

  // Nas boas-vindas, aoTrocarModo também troca o PASSO (cadastre-se vai para os dados).
  function trocar(m: ModoConta) {
    setModo(m); setErro(''); setSenha(''); setConfirma('');
    aoTrocarModo?.(m);
  }

  async function enviar() {
    if (criando && nome.trim().length < 2) return setErro('Escreva o seu nome.');
    if (!emailValido(email)) return setErro(criando ? 'Esse e-mail não parece certo.' : 'Escreva o e-mail da sua conta.');
    if (senha.length < SENHA_MINIMA) return setErro(`A senha ${criando ? 'precisa de' : 'tem'} pelo menos ${SENHA_MINIMA} caracteres.`);
    if (criando && senha !== confirma) return setErro('As duas senhas não são iguais.');
    setErro('');
    setEnviando(true);
    const r = criando ? await criarConta(nome, email, senha) : await entrarComConta(email, senha);
    setEnviando(false);
    if ('erro' in r) { setErro(r.erro); if (!criando) setSenha(''); return; }
    aoEntrar(r.conta);
  }

  return (
    <>
      <Cartao vidro estilo={{ gap: espaco.l, paddingVertical: espaco.xl }}>
        {criando && (
          <Campo rotulo="Nome completo" value={nome} onChangeText={(t) => { setNome(t); setErro(''); }}
                 autoCapitalize="words" autoComplete="name" />
        )}
        <Campo rotulo="E-mail" value={email} onChangeText={(t) => { setEmail(t); setErro(''); }}
               keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username"
               placeholder="voce@ufg.br" returnKeyType="next" onSubmitEditing={() => campoSenha.current?.focus()} />
        <Campo ref={campoSenha} rotulo={criando ? `Crie uma senha (mín. ${SENHA_MINIMA})` : 'Senha'} value={senha}
               onChangeText={(t) => { setSenha(t); setErro(''); }}
               secureTextEntry autoComplete={criando ? 'new-password' : 'current-password'}
               textContentType={criando ? 'newPassword' : 'password'}
               returnKeyType={criando ? 'next' : 'go'}
               onSubmitEditing={criando ? () => campoConfirma.current?.focus() : enviar} />
        {criando && (
          <Campo ref={campoConfirma} rotulo="Repita a senha" value={confirma}
                 onChangeText={(t) => { setConfirma(t); setErro(''); }}
                 secureTextEntry autoComplete="new-password" returnKeyType="go" onSubmitEditing={enviar} />
        )}
        {erro !== '' && <Text style={{ color: c.fora }}>{erro}</Text>}
        <Botao titulo={enviando ? (criando ? 'Criando…' : 'Conferindo…') : (criando ? 'Criar conta e entrar' : 'Entrar')}
               carregando={enviando} onPress={enviar} />
        <Pressable accessibilityRole="link" onPress={() => trocar(criando ? 'entrar' : 'criar')} hitSlop={12}
                   style={({ pressed }) => ({ alignSelf: 'center', opacity: pressed ? 0.6 : 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: espaco.s })}>
          <Text style={{ color: c.suave, fontSize: 15, textAlign: 'center' }}>
            {criando ? 'Já tem conta? ' : 'Não tem conta? '}
            <Text style={{ color: c.tinta, fontWeight: '600', textDecorationLine: 'underline' }}>
              {criando ? 'Entrar' : 'Cadastre-se'}
            </Text>
          </Text>
        </Pressable>
      </Cartao>
      <Linha gap={espaco.s}>
        <Icone nome="escudo" cor={c.suave} tamanho={16} />
        <View style={{ flex: 1 }}>
          <Texto suave tamanho={13}>
            A senha não sai do celular: para entrar, ele prova que a conhece; para criar, manda só um resumo dela,
            cifrado para o servidor. A mesma conta entra no painel web.
          </Texto>
        </View>
      </Linha>
    </>
  );
}
