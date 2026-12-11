/* Backup do memorial num único arquivo.

   O arquivo leva os dados do jeito que estão no disco: já criptografados. Ele abre com a senha
   (ou o código de recuperação) que valiam no momento em que o backup foi feito.

   Formato: "MEMBKP1\n" + tamanho do cabeçalho (4 bytes) + cabeçalho JSON + blobs em sequência.
   Cabeçalho: { formato, criadoEm, cofre, itens: [[id, tamanho], ...] } */
import { api, definirAcesso } from './api.js';
import { estado } from './dados.js';
import * as cripto from './cripto.js';

const MARCA = new TextEncoder().encode('MEMBKP1\n');
const ID_VALIDO = /^[a-z0-9-]{1,64}$/;
const LIMITE_ITEM = 25 * 1024 * 1024;

/* Monta o arquivo de backup. Devolve { arquivo: Blob, fotos, faltando }. */
export async function montarBackup(indice, progresso = () => {}) {
  const ids = ['indice', ...indice.fotos.flatMap((f) => [`f-${f.id}-g`, `f-${f.id}-m`])];
  const itens = [], partes = [];
  let faltando = 0;
  for (let i = 0; i < ids.length; i++) {
    progresso(i, ids.length);
    const bytes = await api.lerBlob(ids[i]);
    if (!bytes) { faltando++; continue; }
    itens.push([ids[i], bytes.length]);
    partes.push(bytes);
  }
  if (itens[0]?.[0] !== 'indice') throw new Error('Os dados ainda não foram gravados. Tente de novo em instantes.');
  const cofre = await api.json('GET', 'cofre');
  const cabecalho = new TextEncoder().encode(JSON.stringify({ formato: 1, criadoEm: new Date().toISOString(), cofre, itens }));
  const tamanho = new Uint8Array(4);
  new DataView(tamanho.buffer).setUint32(0, cabecalho.length);
  return { arquivo: new Blob([MARCA, tamanho, cabecalho, ...partes], { type: 'application/octet-stream' }), fotos: indice.fotos.length, faltando };
}

async function lerCabecalho(arquivo) {
  const invalido = new Error('Este arquivo não é um backup do Memorial de Viagens.');
  const inicio = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
  if (inicio.length < 12 || MARCA.some((b, i) => inicio[i] !== b)) throw invalido;
  const tamanho = new DataView(inicio.buffer).getUint32(8);
  if (tamanho > 20 * 1024 * 1024 || 12 + tamanho > arquivo.size) throw invalido;
  let cabecalho;
  try { cabecalho = JSON.parse(await arquivo.slice(12, 12 + tamanho).text()); } catch (e) { throw invalido; }
  const { cofre, itens } = cabecalho;
  if (cabecalho.formato !== 1 || !cofre?.senha || !cofre?.codigo || !Array.isArray(itens)) throw invalido;
  let posicao = 12 + tamanho;
  const lista = itens.map(([id, tam]) => {
    if (!ID_VALIDO.test(id) || !Number.isInteger(tam) || tam < 13 || tam > LIMITE_ITEM) throw invalido;
    const item = { id, inicio: posicao, fim: posicao + tam };
    posicao += tam;
    return item;
  });
  if (posicao !== arquivo.size || lista[0]?.id !== 'indice') throw new Error('O arquivo de backup está incompleto ou danificado.');
  return { cofre, lista, criadoEm: cabecalho.criadoEm };
}

/* Restaura um backup num app vazio. `segredo` é a senha ou o código de recuperação da época do backup.
   Devolve { cofre, usouCodigo, fotos, perdidas }. Se algo falhar no meio, desfaz o que foi gravado. */
export async function restaurarBackup(arquivo, segredo, progresso = () => {}) {
  const { cofre, lista } = await lerCabecalho(arquivo);
  let chave, usouCodigo = false;
  try { chave = await cripto.desembrulhar(cofre.senha, segredo); } catch (e) {
    try { chave = await cripto.desembrulhar(cofre.codigo, cripto.normalizarCodigo(segredo)); usouCodigo = true; } catch (e2) {
      throw new Error('Senha ou código incorretos para este backup.');
    }
  }
  const pedaco = async (item) => new Uint8Array(await arquivo.slice(item.inicio, item.fim).arrayBuffer());
  // Antes de gravar qualquer coisa, confere que a chave abre mesmo os dados do arquivo.
  let indice;
  try { indice = JSON.parse(new TextDecoder().decode(await cripto.decifrar(chave, await pedaco(lista[0])))); } catch (e) {
    throw new Error('O arquivo de backup está danificado.');
  }
  // Confere também cada foto. As que estiverem danificadas ou faltando ficam de fora (e saem do índice),
  // em vez de entrarem no app como fotos que não abrem.
  const inteiros = new Set();
  for (let i = 1; i < lista.length; i++) {
    progresso(i, lista.length * 2);
    try { await cripto.decifrar(chave, await pedaco(lista[i])); inteiros.add(lista[i].id); } catch (e) { /* danificado */ }
  }
  const fotos = Array.isArray(indice.fotos) ? indice.fotos : [];
  const perdidas = new Set(fotos.filter((f) => !inteiros.has(`f-${f.id}-g`) || !inteiros.has(`f-${f.id}-m`)).map((f) => f.id));
  const gravar = lista.filter((item, i) => i > 0 && inteiros.has(item.id) && !perdidas.has(item.id.slice(2, -2)));
  let indiceBytes = await pedaco(lista[0]);
  if (perdidas.size) {
    indice.fotos = fotos.filter((f) => !perdidas.has(f.id));
    for (const l of indice.lugares || []) if (perdidas.has(l.capa)) delete l.capa;
    indiceBytes = await cripto.cifrar(chave, new TextEncoder().encode(JSON.stringify(indice)));
  }
  const acesso = await cripto.chaveDeAcesso(chave);
  const limpo = { ...cofre };
  delete limpo.verificador;
  await api.json('POST', 'cofre/criar', { cofre: limpo, verificador: await cripto.verificadorDe(acesso) });
  definirAcesso(acesso);
  try {
    for (let i = 0; i < gravar.length; i++) {
      progresso(lista.length + i, lista.length * 2);
      await api.gravarBlob(gravar[i].id, await pedaco(gravar[i]));
    }
    await api.gravarBlob('indice', indiceBytes); // por último: só existe índice se as fotos entraram
  } catch (e) {
    await api.json('POST', 'reiniciar', { confirmacao: 'APAGAR' }).catch(() => {});
    definirAcesso('');
    throw new Error(`A restauração falhou e foi desfeita: ${e.message}`);
  }
  estado.chave = chave;
  return { cofre: limpo, usouCodigo, fotos: fotos.length - perdidas.size, perdidas: perdidas.size };
}

/* Lista simples das viagens, em CSV (abre no Excel). Sem fotos e SEM criptografia. */
export function montarCsv(indice, nomePais) {
  const lugar = new Map(indice.lugares.map((l) => [l.id, l]));
  const tipo = new Map(indice.tipos.map((t) => [t.id, t.nome]));
  const viagem = new Map(indice.viagens.map((v) => [v.id, v.nome]));
  const fotos = new Map();
  for (const f of indice.fotos) fotos.set(f.visita, (fotos.get(f.visita) || 0) + 1);
  // Aspas duplicadas; texto que começa com = + - @ ganha apóstrofo para a planilha não tratar como fórmula.
  const celula = (v) => { const t = String(v ?? ''); return `"${(/^[=+\-@]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const linhas = [['Lugar', 'Tipo', 'País', 'Latitude', 'Longitude', 'Viagem', 'Título da visita', 'Chegada', 'Partida', 'Anotação', 'Fotos']];
  const visitados = new Set();
  for (const v of [...indice.visitas].sort((a, b) => a.chegada.localeCompare(b.chegada))) {
    const l = lugar.get(v.lugar);
    if (!l) continue;
    visitados.add(l.id);
    linhas.push([l.nome, tipo.get(l.tipo) || '', nomePais(l.pais), l.lat.toFixed(5), l.lng.toFixed(5), viagem.get(v.viagem) || '', v.titulo || '', v.chegada, v.partida, v.nota || '', fotos.get(v.id) || 0]);
  }
  for (const l of indice.lugares) {
    if (!visitados.has(l.id)) linhas.push([l.nome, tipo.get(l.tipo) || '', nomePais(l.pais), l.lat.toFixed(5), l.lng.toFixed(5), '', '', '', '', '(lista de desejos)', 0]);
  }
  return new Blob(['﻿' + linhas.map((c) => c.map(celula).join(';')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
}

export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
