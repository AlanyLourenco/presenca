// Vitrine web: identidade fixa de demonstração (sem cofre de chaves no navegador).
import type { Eu } from '../src/lib/identidade';

export type { Eu } from '../src/lib/identidade';

const EU: Eu = {
  aluno: 'tok-10ba682c', deviceId: 'cel-8ad1',
  chavePublica: 'd04ab232742bb4ab5f1e0c9d8e7f6a5b4c3d2e1f00112233445566778899aabb',
  privada: '11'.repeat(32),
};
export async function minhaIdentidade() { return EU; }
