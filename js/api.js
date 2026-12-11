/* DEMONSTRAÇÃO: em vez do servidor local (servidor.py) da versão completa, os dados ficam no próprio
   navegador (IndexedDB). As rotas são as mesmas que o servidor atende, para o resto do app não mudar.
   Tudo o que chega aqui como "blob" já vem criptografado; nada sai do navegador. */

const BANCO = 'memorial-de-viagens-demo';
const LOJA = 'arquivos';

let banco = null;
function abrirBanco() {
  if (!banco) {
    banco = new Promise((ok, falha) => {
      const pedido = indexedDB.open(BANCO, 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA);
      pedido.onsuccess = () => ok(pedido.result);
      pedido.onerror = () => falha(new Error('O navegador não deixou guardar dados (modo anônimo ou armazenamento bloqueado?).'));
    });
  }
  return banco;
}

async function operar(modo, acao) {
  const db = await abrirBanco();
  return new Promise((ok, falha) => {
    const transacao = db.transaction(LOJA, modo);
    const pedido = acao(transacao.objectStore(LOJA));
    transacao.oncomplete = () => ok(pedido?.result);
    transacao.onerror = () => falha(new Error('Falha ao guardar no navegador. O espaço pode ter acabado.'));
  });
}
const ler = (chave) => operar('readonly', (loja) => loja.get(chave));
const gravar = (chave, valor) => operar('readwrite', (loja) => loja.put(valor, chave));
const apagar = (chave) => operar('readwrite', (loja) => loja.delete(chave));
const limparTudo = () => operar('readwrite', (loja) => loja.clear());

const erro = (status, mensagem) => Object.assign(new Error(mensagem), { status });

/* Mantida pela compatibilidade com o resto do app; aqui não há servidor para conferir a chave. */
export function definirAcesso() {}

export const api = {
  async json(metodo, rota, objeto) {
    const pedido = `${metodo} ${rota}`;
    if (pedido === 'GET estado') {
      return { existe: !!(await ler('cofre')), windows: false, recuperacaoWindows: false, reinicioLiberadoEm: null };
    }
    if (pedido === 'GET cofre') {
      const cofre = await ler('cofre');
      if (!cofre) throw erro(404, 'Cofre não criado.');
      return JSON.parse(cofre);
    }
    if (pedido === 'POST cofre/criar') {
      if (await ler('cofre')) throw erro(409, 'O cofre já existe.');
      await gravar('cofre', JSON.stringify(objeto.cofre));
      return { ok: true };
    }
    if (pedido === 'PUT cofre') { await gravar('cofre', JSON.stringify(objeto)); return { ok: true }; }
    if (pedido === 'POST reiniciar') { await limparTudo(); return { ok: true }; }
    if (pedido === 'POST reiniciar/cancelar') return { ok: true };
    throw erro(404, 'Função disponível só na versão completa, que roda no computador.');
  },
  /* Devolve os bytes do blob, ou null se ele não existe. */
  async lerBlob(id) {
    const bytes = await ler('blob/' + id);
    return bytes ? new Uint8Array(bytes) : null;
  },
  async gravarBlob(id, bytes) { await gravar('blob/' + id, new Uint8Array(bytes)); },
  async apagarBlob(id) { await apagar('blob/' + id); },
};
