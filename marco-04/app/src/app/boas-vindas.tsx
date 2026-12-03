/**
 * Primeira abertura do app (entrega final): a pessoa se apresenta UMA vez.
 * Primeiro diz se é discente, docente ou os dois (um doutorando que dá aula):
 * a área do professor só aparece para docente ou os dois.
 *
 * Docente ou os dois: o padrão é que a pessoa JÁ TEM conta de professor, então
 * depois do papel vem ENTRAR (e-mail e senha), com "Não tem conta? Cadastre-se":
 *   entrar  -> pronto (nome e e-mail vêm da conta; a matrícula, se quiser, em Perfil)
 *   cadastre-se -> dados -> criar a senha
 * Dá para "Fazer depois"; a área do professor pede de novo.
 *
 * Estudante: sem senha e sem conta, quem o identifica é a chave do aparelho (decisão 5).
 * O nome, a matrícula e o e-mail institucional ficam no aparelho e vão ao
 * servidor sozinhos, assinados, em cada turma que ele entrar (presenca.cadastro.v1).
 */
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, Text, type TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gravarAjuste } from '@/lib/db';
import { definirPapel, ehDocente, PAPEIS, type Papel } from '@/lib/papel';
import { entrarComo } from '@/lib/sessao-admin';
import { CHAVE_PERFIL, validarPerfil, type Perfil } from '@/lib/perfil';
import { Botao, Campo, Cartao, Hero, Icone, Linha, Tela, Texto } from '@/ui/componentes';
import type { ContaProfessor } from '@/lib/conta';
import { FormContaProfessor } from '@/ui/conta-professor';
import { espaco, useCores } from '@/ui/tema';

const PASSOS = [
  { icone: 'qr', texto: 'Entre na turma uma vez, com o código ou o QR do professor.' },
  { icone: 'sinal', texto: 'Na sala, o celular ouve as âncoras e conta o seu tempo sozinho.' },
  { icone: 'escudo', texto: 'Nada de GPS: o servidor só vê um pseudônimo, não quem você é.' },
] as const;

type Etapa = 'apresentacao' | 'papel' | 'entrar' | 'dados' | 'criar';

export default function BoasVindas() {
  const db = useSQLiteContext();
  const c = useCores();
  const { top } = useSafeAreaInsets();
  const [etapa, setEtapa] = useState<Etapa>('apresentacao');
  const [p, setP] = useState<Perfil>({ nome: '', matricula: '', email: '', papel: 'discente' });
  const [logado, setLogado] = useState(false);     // entrou com a conta de professor neste cadastro
  const anterior: Etapa | null = {
    apresentacao: null, papel: 'apresentacao', entrar: 'papel', criar: 'dados',
    dados: ehDocente(p.papel) ? 'entrar' : 'papel',
  }[etapa] as Etapa | null;

  // O voltar do Android também volta UM passo (escolheu o papel errado sem querer, por exemplo).
  useEffect(() => {
    if (!anterior) return;
    const s = BackHandler.addEventListener('hardwareBackPress', () => { setEtapa(anterior); return true; });
    return () => s.remove();
  }, [anterior]);

  // Seta de voltar na linha do título (menos no primeiro passo).
  const voltar = anterior ? () => setEtapa(anterior) : undefined;
  const topo = <View style={{ marginTop: top + espaco.s }} />;
  const [erro, setErro] = useState<{ campo: keyof Perfil; texto: string } | null>(null);
  const matricula = useRef<TextInput>(null);
  const email = useRef<TextInput>(null);

  const mudar = (campo: keyof Perfil) => (v: string) => { setP({ ...p, [campo]: v }); setErro(null); };

  async function concluir() {
    const r = validarPerfil(p);
    if ('erro' in r) return setErro({ campo: r.campo, texto: r.erro });
    await gravarAjuste(db, CHAVE_PERFIL, JSON.stringify(r.perfil));
    definirPapel(r.perfil.papel);
    if (ehDocente(r.perfil.papel) && !logado) setEtapa('criar');   // cadastrando: falta a senha
    else seguir();
  }

  // Só docente: a casa dele é a área do professor.
  const seguir = () => router.replace(p.papel === 'docente' ? '/admin' : '/');

  // Entrou com a conta: o nome e o e-mail vêm dela.
  async function entrou(conta: ContaProfessor) {
    entrarComo(conta);
    setLogado(true);
    const comConta = { ...p, nome: conta.nome, email: conta.email };
    setP(comConta);
    const r = validarPerfil(comConta);
    // Entrou: já sabemos quem é (nome e e-mail da conta), então NÃO pergunta de novo.
    // A matrícula de aluno (os dois) fica para Perfil. Só volta aos dados se o nome
    // da conta não servir para a chamada (sem sobrenome, por exemplo).
    if ('erro' in r) { setErro({ campo: r.campo, texto: r.erro }); setEtapa('dados'); return; }
    await gravarAjuste(db, CHAVE_PERFIL, JSON.stringify(r.perfil));
    definirPapel(r.perfil.papel);
    seguir();
  }

  if (etapa === 'entrar' || etapa === 'criar') {
    const criando = etapa === 'criar';
    return (
      <Tela>
        {topo}
        <Hero antes={criando ? 'Crie sua ' : 'Entre na sua '} destaque="conta" aoVoltar={voltar}
              apoio={<Texto suave>{criando
                ? 'A conta de professor protege as suas turmas. Vale no app e no painel web.'
                : 'Com a sua conta de professor, a mesma do painel web.'}</Texto>} />
        <FormContaProfessor key={etapa} modoInicial={criando ? 'criar' : 'entrar'} aoEntrar={entrou}
                            aoTrocarModo={(m) => setEtapa(m === 'criar' ? 'dados' : 'entrar')} />
        <Botao titulo="Fazer depois" tipo="secundario"
               onPress={criando ? seguir : () => setEtapa('dados')} />
      </Tela>
    );
  }

  if (etapa === 'apresentacao') {
    return (
      <Tela>
        {topo}
        <Hero antes={'Presença '} destaque="sem chamada"
              apoio={<Texto suave>Sua frequência é registrada sozinha, pelo tempo que você passa na sala.</Texto>} />
        <Cartao estilo={{ gap: espaco.l }}>
          {PASSOS.map((x) => (
            <Linha key={x.icone} gap={espaco.m}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.painel,
                             alignItems: 'center', justifyContent: 'center' }}>
                <Icone nome={x.icone} cor={c.texto} tamanho={20} />
              </View>
              <View style={{ flex: 1 }}><Texto>{x.texto}</Texto></View>
            </Linha>
          ))}
        </Cartao>
        <Botao titulo="Começar" tipo="destaque" onPress={() => setEtapa('papel')} />
      </Tela>
    );
  }

  if (etapa === 'papel') {
    // Quem dá aula: o padrão é já ter conta, então primeiro ENTRAR.
    const escolher = (papel: Papel) => { setP({ ...p, papel }); setLogado(false); setEtapa(ehDocente(papel) ? 'entrar' : 'dados'); };
    return (
      <Tela>
        {topo}
        <Hero antes={'Você '} aoVoltar={voltar} destaque="é…"
              apoio={<Texto suave>Quem dá aula tem a área do professor; quem estuda, a da presença. Dá para mudar em Perfil.</Texto>} />
        {PAPEIS.map((x) => (
          <Pressable key={x.valor} accessibilityRole="button" accessibilityLabel={`${x.titulo}. ${x.apoio}`}
                     onPress={() => escolher(x.valor)}
                     style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.99 : 1 }] })}>
            <Cartao estilo={{ flexDirection: 'row', alignItems: 'center', gap: espaco.m }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.painel,
                             alignItems: 'center', justifyContent: 'center' }}>
                <Icone nome={x.valor === 'discente' ? 'pessoa' : x.valor === 'docente' ? 'turma' : 'pessoas'}
                       cor={c.texto} tamanho={20} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.texto, fontSize: 18, fontWeight: '500', letterSpacing: -0.3 }}>{x.titulo}</Text>
                <Texto suave tamanho={14}>{x.apoio}</Texto>
              </View>
              <Icone nome="seta" cor={c.suave} tamanho={20} />
            </Cartao>
          </Pressable>
        ))}
      </Tela>
    );
  }

  const docente = p.papel === 'docente';

  return (
    <Tela>
      {topo}
      <Hero antes={'Quem é '} aoVoltar={voltar} destaque="você?"
            apoio={<Texto suave>Só uma vez. O professor vê o seu nome na chamada; o resto do sistema, só um pseudônimo.</Texto>} />
      <Cartao vidro estilo={{ gap: espaco.l, paddingVertical: espaco.xl }}>
        <Campo rotulo="Nome completo (como na chamada)" value={p.nome} onChangeText={mudar('nome')}
               autoCapitalize="words" autoComplete="name" textContentType="name" returnKeyType="next" autoFocus
               onSubmitEditing={() => matricula.current?.focus()} />
        {erro?.campo === 'nome' && <Text style={{ color: c.fora }}>{erro.texto}</Text>}
        <Campo ref={matricula} rotulo={docente ? 'Matrícula ou SIAPE (opcional)' : 'Matrícula'} value={p.matricula} onChangeText={mudar('matricula')}
               keyboardType="number-pad" returnKeyType="next" onSubmitEditing={() => email.current?.focus()} />
        {erro?.campo === 'matricula' && <Text style={{ color: c.fora }}>{erro.texto}</Text>}
        <Campo ref={email} rotulo="E-mail institucional (opcional)" value={p.email} onChangeText={mudar('email')}
               keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress"
               placeholder={docente ? 'voce@ufg.br' : 'voce@discente.ufg.br'} returnKeyType="done" onSubmitEditing={concluir} />
        {erro?.campo === 'email' && <Text style={{ color: c.fora }}>{erro.texto}</Text>}
      </Cartao>
      <Botao titulo="Pronto" onPress={concluir} />
      <Texto suave tamanho={13}>
        Dá para mudar depois em Perfil. Trocou de celular? Peça ao professor para liberar o aparelho novo.
      </Texto>
    </Tela>
  );
}
