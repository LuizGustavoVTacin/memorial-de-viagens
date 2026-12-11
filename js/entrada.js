/* Tela de entrada: criar senha, entrar, recuperar acesso e recomeçar do zero.
   DEMONSTRAÇÃO: no primeiro acesso há a escolha entre abrir com viagens de exemplo ou começar vazio. */
import { $, el } from './util.js';
import { criarExemplos } from './exemplos.js';
import { api, definirAcesso } from './api.js';
import { estado, indiceVazio, salvarIndice } from './dados.js';
import * as cripto from './cripto.js';
import { restaurarBackup } from './backup.js';

const SENHA_MINIMA = 8;
export const SENHA_DEMO = 'viagens123';
let servidor = { existe: false, windows: false, recuperacaoWindows: false, reinicioLiberadoEm: null };
const dataHora = (epoch) => new Date(epoch * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
let aoEntrar = null;

const cartao = () => $('#entrada-cartao');

function tela(titulo, ...conteudo) {
  cartao().replaceChildren(el('h2', { text: titulo }), ...conteudo.filter(Boolean));
  const primeiro = cartao().querySelector('input:not([type=checkbox])');
  if (primeiro) primeiro.focus();
}

const campo = (rotulo, attrs) => el('label', {}, rotulo, el('input', attrs));
const erroEl = () => el('p', { class: 'erro', role: 'alert', hidden: true });
function mostrarErro(p, texto) { p.textContent = texto; p.hidden = !texto; }

/* Executa uma ação demorada com o botão travado e o texto trocado. */
async function ocupado(botao, texto, acao) {
  const original = botao.textContent;
  botao.disabled = true; botao.textContent = texto;
  try { return await acao(); } finally { botao.disabled = false; botao.textContent = original; }
}

function validarSenha(senha, repeticao, dica) {
  if (senha.length < SENHA_MINIMA) return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  if (senha !== repeticao) return 'As duas senhas não são iguais.';
  if (dica && dica.toLowerCase().includes(senha.toLowerCase())) return 'A dica não pode conter a própria senha.';
  return '';
}

async function abrir(chave) {
  definirAcesso(await cripto.chaveDeAcesso(chave));
  estado.chave = chave;
}

function concluir() {
  // Quem entrou com a senha (ou recuperou o acesso) cancela um pedido de reinício pendente.
  if (servidor.reinicioLiberadoEm) api.json('POST', 'reiniciar/cancelar', {}).catch(() => {});
  $('#entrada').hidden = true;
  cartao().replaceChildren();
  aoEntrar();
}

/* ---------- demonstração: abrir com exemplos ou começar vazio ---------- */
function telaDemo() {
  const erro = erroEl();
  const exemplos = el('button', { class: 'botao primario', type: 'button', text: 'Abrir com viagens de exemplo' });
  exemplos.addEventListener('click', async () => {
    mostrarErro(erro, '');
    try {
      await ocupado(exemplos, 'Preparando…', async () => {
        const chave = await cripto.gerarChaveInterna();
        const cofre = {
          versao: 1, dica: `A senha da demonstração é ${SENHA_DEMO}`, criadoEm: new Date().toISOString(),
          senha: await cripto.embrulhar(chave, SENHA_DEMO),
          codigo: await cripto.embrulhar(chave, cripto.gerarCodigo()),
        };
        await api.json('POST', 'cofre/criar', { cofre, verificador: '' });
        await abrir(chave);
        await criarExemplos((i, n) => { exemplos.textContent = `Desenhando as fotos de exemplo… ${Math.round(i / n * 100)}%`; });
        await salvarIndice();
      });
      concluir();
    } catch (e) { mostrarErro(erro, e.message); }
  });
  tela('Memorial de Viagens',
    el('p', { class: 'selo-demo', text: 'Demonstração' }),
    el('p', { text: 'Um mapa pessoal das suas viagens: países pintados, um alfinete em cada lugar visitado, álbuns de fotos por visita, linha do tempo e lista de desejos.' }),
    el('p', { class: 'sub', text: 'Nesta demonstração tudo fica só neste navegador; nada é enviado a lugar nenhum. As viagens de exemplo são fictícias e as fotos são ilustrações desenhadas pelo próprio app.' }),
    exemplos,
    el('button', { class: 'botao', type: 'button', text: 'Começar vazio, com a minha senha', onclick: telaCriar }),
    erro);
}

/* ---------- criar a senha (primeiro uso) ---------- */
function telaCriar() {
  const erro = erroEl();
  const senha = campo('Senha', { type: 'password', autocomplete: 'new-password', id: 'e-senha' });
  const repete = campo('Repita a senha', { type: 'password', autocomplete: 'new-password', id: 'e-repete' });
  const dica = campo('Dica de senha (opcional, fica visível na tela de entrada)', { type: 'text', autocomplete: 'off', id: 'e-dica', maxlength: 80 });
  const windows = servidor.windows && el('label', { class: 'marcar' },
    el('input', { type: 'checkbox', id: 'e-windows', checked: true }),
    el('span', { text: 'Permitir recuperar o acesso pela minha conta do Windows neste computador' }));
  const botao = el('button', { class: 'botao primario', type: 'submit', text: 'Criar senha' });

  tela('Bem-vindo ao Memorial de Viagens',
    el('p', { text: 'Suas fotos e viagens ficam só neste navegador, criptografadas. Crie a senha que vai abri-las.' }),
    el('form', {
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        const s = $('#e-senha').value, d = $('#e-dica').value.trim();
        const problema = validarSenha(s, $('#e-repete').value, d);
        mostrarErro(erro, problema);
        if (problema) return;
        try {
          const codigo = await ocupado(botao, 'Criando o cofre…', async () => {
            const chave = await cripto.gerarChaveInterna();
            const novoCodigo = cripto.gerarCodigo();
            const cofre = {
              versao: 1, dica: d, criadoEm: new Date().toISOString(),
              senha: await cripto.embrulhar(chave, s),
              codigo: await cripto.embrulhar(chave, novoCodigo),
            };
            const acesso = await cripto.chaveDeAcesso(chave);
            await api.json('POST', 'cofre/criar', { cofre, verificador: await cripto.verificadorDe(acesso) });
            await abrir(chave);
            if ($('#e-windows') && $('#e-windows').checked) {
              await api.json('POST', 'windows/guardar', { chave: cripto.paraB64(await cripto.exportarChave(chave)) });
            }
            estado.indice = indiceVazio();
            await salvarIndice();
            return novoCodigo;
          });
          telaCodigo(codigo);
        } catch (e) { mostrarErro(erro, e.message); }
      },
    }, senha, repete, dica, windows, erro, botao),
    el('div', { class: 'linha-acoes' },
      el('button', { class: 'botao discreto', type: 'button', text: '← Voltar', onclick: telaDemo }),
      el('button', { class: 'botao discreto', type: 'button', text: 'Já tenho um backup: restaurar', onclick: telaRestaurar })));
}

/* ---------- restaurar um backup (só com o app vazio) ---------- */
function telaRestaurar() {
  const erro = erroEl();
  const botao = el('button', { class: 'botao primario', type: 'submit', text: 'Restaurar' });
  const windows = servidor.windows && el('label', { class: 'marcar' },
    el('input', { type: 'checkbox', id: 'e-windows', checked: true }),
    el('span', { text: 'Permitir recuperar o acesso pela minha conta do Windows neste computador' }));
  tela('Restaurar um backup',
    el('p', { text: 'Escolha o arquivo de backup (.mbk) e digite a senha que valia quando ele foi feito. Se não lembrar, o código de recuperação daquela época também serve.' }),
    el('form', {
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        const arquivo = $('#e-arquivo').files[0];
        mostrarErro(erro, arquivo ? '' : 'Escolha o arquivo de backup.');
        if (!arquivo) return;
        try {
          const r = await ocupado(botao, 'Restaurando…', () => restaurarBackup(arquivo, $('#e-senha').value,
            (i, n) => { botao.textContent = `Restaurando… ${Math.round(i / n * 100)}%`; }));
          // A recuperação pela conta do Windows vale por computador: é refeita aqui, se o usuário quiser.
          let semWindows = false;
          if ($('#e-windows') && $('#e-windows').checked) {
            await api.json('POST', 'windows/guardar', { chave: cripto.paraB64(await cripto.exportarChave(estado.chave)) }).catch(() => { semWindows = true; });
          }
          const seguir = () => (r.usouCodigo ? telaNovaSenha(r.cofre) : concluir());
          if (!r.perdidas && !semWindows) { seguir(); return; }
          tela('Backup restaurado, com ressalvas', ...[
            r.perdidas > 0 && el('p', { text: `${r.perdidas} foto(s) do arquivo estavam danificadas ou incompletas e ficaram de fora. As outras ${r.fotos} foram restauradas, com todos os lugares e viagens.` }),
            semWindows && el('p', { text: 'Não foi possível ligar a recuperação pela conta do Windows. Você pode ligar depois, nas Configurações.' }),
            el('button', { class: 'botao primario', type: 'button', text: 'Continuar', onclick: seguir }),
          ].filter(Boolean));
        } catch (e) { mostrarErro(erro, e.message); }
      },
    },
    campo('Arquivo de backup', { type: 'file', id: 'e-arquivo', accept: '.mbk' }),
    campo('Senha ou código de recuperação do backup', { type: 'password', autocomplete: 'off', id: 'e-senha' }),
    windows, erro, botao),
    el('button', { class: 'botao discreto', type: 'button', text: '← Voltar', onclick: telaCriar }));
}

/* ---------- mostrar o código de recuperação ---------- */
function telaCodigo(codigo) {
  const grupos = cripto.formatarCodigo(codigo).split('-');
  const botao = el('button', { class: 'botao primario', type: 'submit', text: 'Já anotei, continuar', disabled: true });
  tela('Anote o seu código de recuperação',
    el('p', { text: 'Se você esquecer a senha, este código abre o app e deixa criar uma senha nova. Ele não será mostrado de novo.' }),
    el('div', { class: 'codigo', 'aria-label': 'Código de recuperação' }, ...grupos.map((g) => el('span', { text: g }))),
    el('p', { text: 'Guarde em dois lugares fora deste computador: um papel e um gerenciador de senhas, por exemplo. Quem tiver o código consegue abrir o app.' }),
    el('form', { novalidate: true, onsubmit: (ev) => { ev.preventDefault(); if (!botao.disabled) concluir(); } },
      campo('Para confirmar que anotou, digite o 3º grupo', {
        type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: 8, id: 'e-grupo',
        oninput: (ev) => { botao.disabled = cripto.normalizarCodigo(ev.target.value) !== grupos[2]; },
      }),
      botao));
}

/* ---------- entrar ---------- */
function telaEntrar(cofre) {
  const erro = erroEl();
  const botao = el('button', { class: 'botao primario', type: 'submit', text: 'Entrar' });
  const dica = cofre.dica && el('details', { class: 'dica' }, el('summary', { text: 'Mostrar dica de senha' }), el('p', { text: cofre.dica }));
  const pedido = servidor.reinicioLiberadoEm && el('p', { class: 'erro', role: 'alert',
    text: `Atenção: alguém pediu "Recomeçar do zero" nesta tela. O apagamento fica liberado em ${dataHora(servidor.reinicioLiberadoEm)}. Entrar com a senha cancela o pedido.` });
  tela('Memorial de Viagens', pedido,
    el('p', { class: 'sub', text: `Demonstração: se você abriu com as viagens de exemplo, a senha é ${SENHA_DEMO}. Para ver tudo de novo do começo, use "Esqueci minha senha" e depois "recomeçar do zero".` }),
    el('form', {
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        mostrarErro(erro, '');
        try {
          const chave = await ocupado(botao, 'Abrindo…', () => cripto.desembrulhar(cofre.senha, $('#e-senha').value));
          await abrir(chave);
          concluir();
        } catch (e) {
          mostrarErro(erro, e.status === undefined ? 'Senha incorreta.' : e.message);
          $('#e-senha').select();
        }
      },
    }, campo('Senha', { type: 'password', autocomplete: 'current-password', id: 'e-senha' }), dica, erro, botao),
    el('button', { class: 'botao discreto', type: 'button', text: 'Esqueci minha senha', onclick: () => telaEsqueci(cofre) }));
}

/* ---------- esqueci a senha ---------- */
function telaEsqueci(cofre) {
  const erro = erroEl();
  const usarCodigo = el('button', { class: 'botao primario', type: 'submit', text: 'Usar o código' });
  const pelaConta = servidor.recuperacaoWindows && el('button', {
    class: 'botao', type: 'button', text: 'Recuperar pela conta do Windows',
    onclick: async (ev) => {
      mostrarErro(erro, '');
      try {
        const chave = await ocupado(ev.currentTarget, 'Consultando o Windows…', async () => {
          const r = await api.json('POST', 'windows/recuperar', {});
          return cripto.importarChave(cripto.deB64(r.chave));
        });
        await abrir(chave);
        telaNovaSenha(cofre);
      } catch (e) { mostrarErro(erro, e.message); }
    },
  });
  tela('Recuperar o acesso',
    el('p', { text: 'Digite o código de recuperação que você anotou ao criar a senha.' }),
    el('form', {
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        mostrarErro(erro, '');
        try {
          const codigo = cripto.normalizarCodigo($('#e-codigo').value);
          const chave = await ocupado(usarCodigo, 'Conferindo…', () => cripto.desembrulhar(cofre.codigo, codigo));
          await abrir(chave);
          telaNovaSenha(cofre);
        } catch (e) { mostrarErro(erro, e.status === undefined ? 'Código incorreto.' : e.message); }
      },
    }, campo('Código de recuperação', { type: 'text', autocomplete: 'off', spellcheck: 'false', id: 'e-codigo', placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX' }), erro, usarCodigo),
    pelaConta,
    el('div', { class: 'linha-acoes' },
      el('button', { class: 'botao discreto', type: 'button', text: '← Voltar', onclick: () => telaEntrar(cofre) }),
      el('button', { class: 'botao discreto perigo', type: 'button', text: 'Não tenho senha nem código: recomeçar do zero', onclick: () => abrirReiniciar() })));
}

/* ---------- nova senha (depois de recuperar) ---------- */
function telaNovaSenha(cofre) {
  const erro = erroEl();
  const botao = el('button', { class: 'botao primario', type: 'submit', text: 'Salvar nova senha' });
  tela('Crie uma senha nova',
    el('p', { text: 'Acesso recuperado. Nenhuma foto ou viagem foi perdida. Ao salvar, você também recebe um código de recuperação novo; o antigo deixa de valer.' }),
    el('form', {
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        const s = $('#e-senha').value, d = $('#e-dica').value.trim();
        const problema = validarSenha(s, $('#e-repete').value, d);
        mostrarErro(erro, problema);
        if (problema) return;
        try {
          const codigo = await ocupado(botao, 'Salvando…', async () => {
            const novoCodigo = cripto.gerarCodigo();
            await api.json('PUT', 'cofre', {
              ...cofre, dica: d,
              senha: await cripto.embrulhar(estado.chave, s),
              codigo: await cripto.embrulhar(estado.chave, novoCodigo),
            });
            return novoCodigo;
          });
          telaCodigo(codigo);
        } catch (e) { mostrarErro(erro, e.message); }
      },
    },
    campo('Nova senha', { type: 'password', autocomplete: 'new-password', id: 'e-senha' }),
    campo('Repita a nova senha', { type: 'password', autocomplete: 'new-password', id: 'e-repete' }),
    campo('Dica de senha (opcional)', { type: 'text', autocomplete: 'off', id: 'e-dica', maxlength: 80 }),
    erro, botao));
}

/* ---------- recomeçar do zero (também usado dentro do app) ---------- */
export function abrirReiniciar(resumo = '') {
  $('#reiniciar-resumo').textContent = resumo || 'Todas as viagens, lugares e fotos guardados neste app serão apagados, junto com a senha atual.';
  $('#reiniciar-texto').value = '';
  $('#reiniciar-confirmar').disabled = true;
  $('#reiniciar-erro').hidden = true;
  $('#reiniciar').hidden = false;
  $('#reiniciar-texto').focus();
}
export const fecharReiniciar = () => { $('#reiniciar').hidden = true; };

function ligarReiniciar() {
  $('#reiniciar-texto').addEventListener('input', (ev) => { $('#reiniciar-confirmar').disabled = ev.target.value.trim() !== 'APAGAR'; });
  $('#reiniciar-cancelar').addEventListener('click', fecharReiniciar);
  $('#reiniciar').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) fecharReiniciar(); });
  $('#reiniciar form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#reiniciar-texto').value.trim() !== 'APAGAR') return;
    try {
      const r = await api.json('POST', 'reiniciar', { confirmacao: 'APAGAR' });
      if (r.aguardar) {
        servidor.reinicioLiberadoEm = r.liberadoEm;
        mostrarErro($('#reiniciar-erro'), `A espera de 24 horas está ligada. O pedido ficou registrado: volte depois de ${dataHora(r.liberadoEm)} e repita para apagar. Entrar com a senha cancela o pedido.`);
        return;
      }
      location.reload();
    } catch (e) { mostrarErro($('#reiniciar-erro'), e.message); }
  });
}

/* Mostra a tela de entrada e resolve quando o cofre estiver aberto. */
export async function entrar() {
  ligarReiniciar();
  if (!window.isSecureContext || !crypto.subtle) {
    tela('Não foi possível abrir', el('p', { text: 'A criptografia do navegador só funciona em páginas https:// ou em http://localhost. Abra a demonstração por um desses endereços (veja o README).' }));
    return new Promise(() => {});
  }
  try {
    servidor = await api.json('GET', 'estado');
    if (servidor.existe) telaEntrar(await api.json('GET', 'cofre')); else telaDemo();
  } catch (e) {
    tela('Não foi possível abrir', el('p', { text: e.message }));
    return new Promise(() => {});
  }
  return new Promise((ok) => { aoEntrar = ok; });
}
