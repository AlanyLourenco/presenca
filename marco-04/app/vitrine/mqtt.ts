// Vitrine web: "conectado" de mentira; nada sai para o broker de verdade.
type Ouvinte = (topico: string, texto: string) => void;

class ConexaoVitrine {
  conectado = true;
  aoMudarConexao(o: (on: boolean) => void) { o(true); return () => {}; }
  assinar(topico: string, o: Ouvinte) {
    // O relatório "chega" logo: vitrine/relatorio.ts devolve os dados de demonstração.
    const t = setTimeout(() => o(topico, '{}'), 300);
    return () => clearTimeout(t);
  }
  publicar(_topico: string, _texto: string, _opcoes: { retido?: boolean; qos?: 0 | 1 } = {}) { return true; }
}

export const mqtt = new ConexaoVitrine();
