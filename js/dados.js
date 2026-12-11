/* Dados do memorial em memória, e a gravação criptografada deles no servidor.

   Estrutura do índice (um único arquivo cifrado):
     tipos    [{ id, nome, emoji, cor, fixo }]
     lugares  [{ id, nome, tipo, pais, lat, lng }]            um alfinete
     viagens  [{ id, nome }]                                  agrupa visitas ("Europa 2023")
     visitas  [{ id, lugar, viagem|null, chegada, partida, titulo?, nota }]
     fotos    [{ id, visita, legenda }]                       os bytes ficam em blobs f-<id>-g / f-<id>-m
*/
import { api } from './api.js';
import { cifrar, decifrar } from './cripto.js';

const enc = new TextEncoder();
const dec = new TextDecoder();

export const estado = { chave: null, indice: null };

const TIPOS_PADRAO = [
  { id: 'cidade', nome: 'Cidade', emoji: '🏙️', cor: '#334155', fixo: true },
  { id: 'monumento', nome: 'Monumento', emoji: '🏛️', cor: '#7e5a9b', fixo: true },
  { id: 'ponto', nome: 'Ponto turístico', emoji: '📸', cor: '#0369a1', fixo: true },
  { id: 'natureza', nome: 'Natureza', emoji: '🌿', cor: '#2f7d4f', fixo: true },
];

export function indiceVazio() {
  return {
    versao: 1,
    preferencias: { corPaises: '#ea580c' },
    tipos: structuredClone(TIPOS_PADRAO),
    lugares: [], viagens: [], visitas: [], fotos: [],
  };
}

export async function carregarIndice() {
  const bytes = await api.lerBlob('indice');
  estado.indice = bytes ? JSON.parse(dec.decode(await decifrar(estado.chave, bytes))) : indiceVazio();
}

/* As gravações entram numa fila, para nunca se atropelarem. */
let fila = Promise.resolve();
export function salvarIndice() {
  const texto = JSON.stringify(estado.indice);
  const gravacao = fila.then(async () => api.gravarBlob('indice', await cifrar(estado.chave, enc.encode(texto))));
  fila = gravacao.catch(() => {});
  return gravacao;
}

/* ---------- fotos ---------- */
const urls = new Map(); // "id-tamanho" -> Promise<URL de objeto>

/* tamanho: 'g' (grande) ou 'm' (miniatura). */
export function urlDaFoto(id, tamanho) {
  const chave = `${id}-${tamanho}`;
  if (!urls.has(chave)) {
    urls.set(chave, (async () => {
      const bytes = await api.lerBlob(`f-${id}-${tamanho}`);
      if (!bytes) throw new Error('Foto não encontrada.');
      return URL.createObjectURL(new Blob([await decifrar(estado.chave, bytes)], { type: 'image/jpeg' }));
    })());
    urls.get(chave).catch(() => urls.delete(chave));
  }
  return urls.get(chave);
}

export async function gravarFoto(id, grande, miniatura) {
  await api.gravarBlob(`f-${id}-g`, await cifrar(estado.chave, grande));
  await api.gravarBlob(`f-${id}-m`, await cifrar(estado.chave, miniatura));
}

export async function apagarFoto(id) {
  for (const t of ['g', 'm']) {
    const chave = `${id}-${t}`;
    if (urls.has(chave)) { urls.get(chave).then((u) => URL.revokeObjectURL(u)).catch(() => {}); urls.delete(chave); }
    await api.apagarBlob(`f-${id}-${t}`);
  }
}
