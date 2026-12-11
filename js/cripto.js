/* Criptografia do cofre, toda feita no navegador com a Web Crypto (padrão, sem bibliotecas).

   - Os dados são cifrados com uma chave interna aleatória (AES-256-GCM).
   - Essa chave fica guardada "embrulhada" duas vezes: uma pela senha, outra pelo código
     de recuperação. Senha e código passam por PBKDF2-SHA256 (lento de propósito).
   - A senha nunca é guardada nem enviada ao servidor. */

const enc = new TextEncoder();
export const ITERACOES = 600000;
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 símbolos, sem I, O, 0 e 1

export const paraB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const deB64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

export function gerarChaveInterna() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export const exportarChave = async (chave) => new Uint8Array(await crypto.subtle.exportKey('raw', chave));
export const importarChave = (bytes) => crypto.subtle.importKey('raw', bytes, 'AES-GCM', true, ['encrypt', 'decrypt']);

async function derivar(segredo, sal, iteracoes) {
  const base = await crypto.subtle.importKey('raw', enc.encode(segredo), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes },
    base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

/* Guarda a chave interna trancada por um segredo (senha ou código). */
export async function embrulhar(chave, segredo) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const kek = await derivar(segredo, sal, ITERACOES);
  const embrulhada = await crypto.subtle.wrapKey('raw', chave, kek, { name: 'AES-GCM', iv });
  return { sal: paraB64(sal), iv: paraB64(iv), chave: paraB64(embrulhada), iteracoes: ITERACOES };
}

/* Devolve a chave interna, ou lança erro se o segredo estiver errado. */
export async function desembrulhar(registro, segredo) {
  const kek = await derivar(segredo, deB64(registro.sal), registro.iteracoes);
  return crypto.subtle.unwrapKey('raw', deB64(registro.chave), kek, { name: 'AES-GCM', iv: deB64(registro.iv) },
    'AES-GCM', true, ['encrypt', 'decrypt']);
}

/* Chave de acesso ao servidor: só quem tem a chave interna consegue calculá-la. */
export async function chaveDeAcesso(chave) {
  const bruta = await exportarChave(chave);
  const prefixo = enc.encode('memorial-acesso-v1');
  const junto = new Uint8Array(prefixo.length + bruta.length);
  junto.set(prefixo); junto.set(bruta, prefixo.length);
  return hex(await crypto.subtle.digest('SHA-256', junto));
}
export const verificadorDe = async (acesso) => hex(await crypto.subtle.digest('SHA-256', enc.encode(acesso)));

/* Cifra bytes: o resultado é IV (12 bytes) + texto cifrado autenticado. */
export async function cifrar(chave, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, bytes));
  const saida = new Uint8Array(12 + cifrado.length);
  saida.set(iv); saida.set(cifrado, 12);
  return saida;
}

export async function decifrar(chave, bytes) {
  const dados = new Uint8Array(bytes);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dados.subarray(0, 12) }, chave, dados.subarray(12)));
}

/* Código de recuperação: 24 símbolos aleatórios (120 bits), mostrado em 6 grupos de 4. */
export function gerarCodigo() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => ALFABETO[b & 31]).join('');
}
export const normalizarCodigo = (texto) => texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const formatarCodigo = (codigo) => codigo.match(/.{1,4}/g).join('-');
