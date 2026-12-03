// Vitrine web: nenhum comando do professor na tela.
export type { ComandoNaTela } from '../src/lib/usar-comandos';

export function useComandos(_: { eu: unknown; sala: string; turma: string }) {
  return {
    naTela: null as null | import('../src/lib/usar-comandos').ComandoNaTela,
    lanterna: false,
    lanternaAtiva: false,
    cameraPronta() {},
    cameraErro(_msg: string) {},
    recusados: { total: 0, motivo: '' },
    executados: 2,
    responder() {},
    fechar() {},
  };
}
