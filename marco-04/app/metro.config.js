// Metro padrão do Expo + "vitrine": no NAVEGADOR (expo start --web), os módulos
// que dependem de hardware (Bluetooth, SQLite nativo, chave no cofre, MQTT real,
// segundo plano) são trocados por versões com dados de demonstração em vitrine/.
// Serve só para ver e revisar as telas. O APK (Android) não passa por aqui.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const VITRINE = path.join(__dirname, 'vitrine');
const TROCAS = {
  'expo-sqlite': 'expo-sqlite.tsx',
  '@/lib/db': 'db.ts',
  '@/lib/identidade': 'identidade.ts',
  '@/lib/mqtt': 'mqtt.ts',
  '@/lib/rede-turma': 'rede-turma.ts',
  '@/lib/notificacoes': 'notificacoes.ts',
  '@/lib/segundo-plano': 'segundo-plano.ts',
  '@/lib/usar-aparelho': 'usar-aparelho.ts',
  '@/lib/usar-comandos': 'usar-comandos.ts',
  '@/lib/usar-ancora': 'usar-ancora.ts',
  '@/lib/relatorio': 'relatorio.ts',
  '@/lib/conta': 'conta.ts',
};

const anterior = config.resolver.resolveRequest;
config.resolver.resolveRequest = (contexto, nome, plataforma) => {
  if (plataforma === 'web' && TROCAS[nome] && !contexto.originModulePath.startsWith(VITRINE)) {
    return { type: 'sourceFile', filePath: path.join(VITRINE, TROCAS[nome]) };
  }
  return (anterior ?? contexto.resolveRequest)(contexto, nome, plataforma);
};

module.exports = config;
