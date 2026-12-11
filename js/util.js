/* Pequenos utilitários compartilhados. */

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);

/* Cria um elemento. Texto sempre entra como texto (nunca como HTML). */
export function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.filter((f) => f != null && f !== false));
  return e;
}

export function novoId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export const dataBR = (iso) => iso.split('-').reverse().join('/');
/* Data de hoje no horário do computador (toISOString daria a data em UTC: depois das 21h no Brasil já seria "amanhã"). */
export function hoje() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/* Botão que pede um segundo clique antes de agir (sem diálogos do navegador). */
export function comConfirmacao(botao, acao) {
  const original = botao.textContent;
  let timer = null;
  const desarmar = () => { clearTimeout(timer); timer = null; botao.textContent = original; botao.classList.remove('confirmar'); };
  botao.addEventListener('click', async () => {
    if (!timer) {
      botao.textContent = 'Clique de novo para confirmar';
      botao.classList.add('confirmar');
      timer = setTimeout(desarmar, 3500);
      return;
    }
    desarmar();
    await acao();
  });
  return desarmar;
}
