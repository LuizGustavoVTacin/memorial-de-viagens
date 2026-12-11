/* Tela de configurações: senha, código de recuperação, conta do Windows, bloqueio, espera e backup. */
import { $, el, dataBR, comConfirmacao, hoje } from './util.js';
import { api } from './api.js';
import { estado } from './dados.js';
import * as cripto from './cripto.js';
import { montarBackup, montarCsv, baixar } from './backup.js';

const SENHA_MINIMA = 8;
export const TEMPOS_BLOQUEIO = [5, 10, 30, 60];

/* ctx: { ind, salvar, nomePais, mudouBloqueio, fezBackup, ocupar(promessa) } */
export function iniciarConfig(ctx) {
  const { ind } = ctx;
  const caixa = $('#config-corpo');

  const secao = (titulo, ...filhos) => el('section', { class: 'config-secao' }, el('h3', { text: titulo }), ...filhos);
  const campo = (rotulo, attrs) => el('label', {}, rotulo, el('input', attrs));
  const recado = () => el('p', { class: 'recado', role: 'status', hidden: true });
  function dizer(p, texto, erro = false) { p.textContent = texto; p.hidden = !texto; p.classList.toggle('erro', erro); }
  async function ocupado(botao, texto, acao) {
    const original = botao.textContent;
    botao.disabled = true; botao.textContent = texto;
    try { return await ctx.ocupar(acao()); } finally { botao.disabled = false; botao.textContent = original; }
  }
  /* Confere a senha atual; devolve o cofre do servidor ou lança erro. */
  async function conferirSenha(senha) {
    const cofre = await api.json('GET', 'cofre');
    try { await cripto.desembrulhar(cofre.senha, senha); } catch (e) { throw new Error('Senha atual incorreta.'); }
    return cofre;
  }

  function secaoSenha() {
    const msg = recado();
    const atual = campo('Senha atual', { type: 'password', autocomplete: 'current-password' });
    const nova = campo('Nova senha', { type: 'password', autocomplete: 'new-password' });
    const repete = campo('Repita a nova senha', { type: 'password', autocomplete: 'new-password' });
    const dica = campo('Dica de senha (opcional, fica visível na tela de entrada)', { type: 'text', autocomplete: 'off', maxlength: 80 });
    const botao = el('button', { class: 'botao', type: 'submit', text: 'Trocar senha' });
    const v = (rotulo) => rotulo.querySelector('input');
    return secao('Senha', el('form', {
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        const s = v(nova).value, d = v(dica).value.trim();
        const problema = s.length < SENHA_MINIMA ? `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`
          : s !== v(repete).value ? 'As duas senhas novas não são iguais.'
          : d && d.toLowerCase().includes(s.toLowerCase()) ? 'A dica não pode conter a própria senha.' : '';
        if (problema) { dizer(msg, problema, true); return; }
        try {
          await ocupado(botao, 'Trocando…', async () => {
            const cofre = await conferirSenha(v(atual).value);
            await api.json('PUT', 'cofre', { ...cofre, dica: d, senha: await cripto.embrulhar(estado.chave, s) });
          });
          ev.target.reset();
          dizer(msg, 'Senha trocada. O código de recuperação continua o mesmo. Backups antigos continuam abrindo com a senha antiga.');
        } catch (e) { dizer(msg, e.message, true); }
      },
    }, atual, nova, repete, dica, msg, botao));
  }

  function secaoCodigo() {
    const msg = recado();
    const mostra = el('div', { hidden: true });
    const atual = campo('Senha atual', { type: 'password', autocomplete: 'current-password' });
    const botao = el('button', { class: 'botao', type: 'submit', text: 'Gerar código novo' });
    return secao('Código de recuperação',
      el('p', { text: 'Gera um código novo e invalida o anterior. Use se você perdeu o papel ou acha que alguém viu o código.' }),
      el('form', {
        novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault();
          mostra.hidden = true;
          try {
            const codigo = await ocupado(botao, 'Gerando…', async () => {
              const cofre = await conferirSenha(atual.querySelector('input').value);
              const novo = cripto.gerarCodigo();
              await api.json('PUT', 'cofre', { ...cofre, codigo: await cripto.embrulhar(estado.chave, novo) });
              return novo;
            });
            ev.target.reset();
            mostra.replaceChildren(
              el('div', { class: 'codigo', 'aria-label': 'Novo código de recuperação' }, ...cripto.formatarCodigo(codigo).split('-').map((g) => el('span', { text: g }))),
              el('p', { text: 'Anote agora, em dois lugares fora deste computador. Ele some ao fechar esta tela e o código antigo já não vale.' }));
            mostra.hidden = false;
            dizer(msg, '');
          } catch (e) { dizer(msg, e.message, true); }
        },
      }, atual, msg, botao), mostra);
  }

  function secaoWindows(servidor) {
    if (!servidor.windows) return null;
    const msg = recado();
    const caixaW = el('input', { type: 'checkbox', checked: servidor.recuperacaoWindows });
    caixaW.addEventListener('change', async () => {
      try {
        if (caixaW.checked) await api.json('POST', 'windows/guardar', { chave: cripto.paraB64(await cripto.exportarChave(estado.chave)) });
        else await api.json('DELETE', 'windows');
        dizer(msg, caixaW.checked ? 'Ligada: quem entrar na sua conta do Windows neste computador consegue redefinir a senha do app.' : 'Desligada: sem senha e sem código, não há como abrir os dados.');
      } catch (e) { caixaW.checked = !caixaW.checked; dizer(msg, e.message, true); }
    });
    return secao('Recuperação pela conta do Windows',
      el('label', { class: 'marcar' }, caixaW, el('span', { text: 'Permitir recuperar o acesso pela minha conta do Windows neste computador' })), msg);
  }

  function secaoBloqueio(cofre) {
    const msg = recado();
    const tempo = el('select', {}, ...TEMPOS_BLOQUEIO.map((m) => el('option', { value: m, text: `${m} minutos`, selected: m === (ind.preferencias.minutosBloqueio || 10) })));
    tempo.addEventListener('change', async () => {
      ind.preferencias.minutosBloqueio = Number(tempo.value);
      ctx.mudouBloqueio();
      await ctx.salvar().catch(() => {});
    });
    const espera = el('input', { type: 'checkbox', checked: !!cofre.esperaReinicio });
    espera.addEventListener('change', async () => {
      try {
        await api.json('PUT', 'cofre', { ...(await api.json('GET', 'cofre')), esperaReinicio: espera.checked });
        dizer(msg, espera.checked ? 'Ligada: na tela de entrada, "Recomeçar do zero" só apaga 24 horas depois do pedido, e entrar com a senha cancela o pedido.' : 'Desligada: "Recomeçar do zero" na tela de entrada apaga na hora.');
      } catch (e) { espera.checked = !espera.checked; dizer(msg, e.message, true); }
    });
    return secao('Bloqueio e proteção',
      el('label', {}, 'Bloquear sozinho depois de ficar sem uso por', tempo),
      // DEMONSTRAÇÃO: a espera de 24 h depende do servidor local; aqui ela não aparece.
      msg);
  }

  function secaoBackup() {
    const msg = recado();
    const ultimo = el('p', { class: 'sub' });
    const mostrarUltimo = () => { ultimo.textContent = ind.preferencias.ultimoBackup ? `Último backup: ${dataBR(ind.preferencias.ultimoBackup)}.` : 'Nenhum backup feito ainda.'; };
    mostrarUltimo();
    const exportar = el('button', {
      class: 'botao', type: 'button', text: 'Salvar backup…',
      onclick: async () => {
        try {
          const r = await ocupado(exportar, 'Preparando…', async () => {
            // A data do backup entra no próprio backup: grava antes de montar o arquivo.
            ind.preferencias.ultimoBackup = hoje();
            await ctx.salvar();
            return montarBackup(ind, (i, n) => { exportar.textContent = `Preparando… ${Math.round(i / n * 100)}%`; });
          });
          baixar(r.arquivo, `memorial-backup-${hoje()}.mbk`);
          mostrarUltimo();
          ctx.fezBackup();
          dizer(msg, `Backup com ${r.fotos} foto(s) enviado para a pasta de downloads (${(r.arquivo.size / 1048576).toFixed(1).replace('.', ',')} MB).`
            + (r.faltando ? ` Atenção: ${r.faltando} arquivo(s) de foto não foram encontrados e ficaram de fora.` : '')
            + ' Copie para um pendrive ou outro disco.', !!r.faltando);
        } catch (e) { dizer(msg, e.message, true); }
      },
    });
    const csv = el('button', { class: 'botao', type: 'button', text: 'Salvar lista sem proteção (CSV)' });
    comConfirmacao(csv, () => {
      baixar(montarCsv(ind, ctx.nomePais), `memorial-viagens-${hoje()}.csv`);
      dizer(msg, 'Lista salva na pasta de downloads. Ela NÃO é criptografada: qualquer pessoa que abrir o arquivo lê lugares, datas e anotações.');
    });
    return secao('Backup',
      el('p', { text: 'O backup é um arquivo único, criptografado, com todas as viagens e fotos. Ele abre com a senha (ou o código de recuperação) que valem hoje, mesmo que você troque a senha depois.' }),
      el('p', { class: 'sub', text: 'Para restaurar: num app vazio (instalação nova ou depois de "Recomeçar do zero"), use "Restaurar um backup" na tela de criação de senha.' }),
      ultimo,
      el('div', { class: 'linha-acoes' }, exportar, csv),
      el('p', { class: 'sub', text: 'A lista em CSV abre no Excel e traz só lugares, datas e anotações, sem fotos.' }),
      msg);
  }

  /* Ruas guardadas no computador (baixadas por baixar-ruas.bat) e a escolha de nunca pedir ruas à internet. */
  function secaoRuas() {
    const regioes = ctx.regioesDeRuas();
    const mb = (n) => `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
    const so = el('input', { type: 'checkbox', checked: !!ind.preferencias.soRuasGuardadas, disabled: !regioes.length });
    so.addEventListener('change', async () => {
      ind.preferencias.soRuasGuardadas = so.checked;
      ctx.mudouRuas();
      await ctx.salvar().catch(() => {});
    });
    // DEMONSTRAÇÃO: só a explicação; baixar regiões depende da ferramenta e do servidor da versão completa.
    void so; void mb; void regioes;
    return secao('Ruas sem internet',
      el('p', { text: 'Com as ruas ligadas, o mapa pede as imagens ao OpenStreetMap pela internet.' }),
      el('p', { class: 'sub', text: 'Na versão completa, que roda no computador, dá para baixar as ruas de uma região (dados públicos do OpenStreetMap) e usar o mapa detalhado sem internet.' }));
  }

  async function abrir() {
    caixa.replaceChildren(el('p', { class: 'vazio', text: 'Carregando…' }));
    $('#config').hidden = false;
    try {
      const [servidor, cofre] = await Promise.all([api.json('GET', 'estado'), api.json('GET', 'cofre')]);
      caixa.replaceChildren(...[secaoBackup(), secaoSenha(), secaoCodigo(), secaoWindows(servidor), secaoBloqueio(cofre), secaoRuas()].filter(Boolean));
    } catch (e) { caixa.replaceChildren(el('p', { class: 'erro', text: e.message })); }
  }
  const fechar = () => { $('#config').hidden = true; caixa.replaceChildren(); }; // apaga também o código mostrado

  $('#btn-config').addEventListener('click', abrir);
  $('#config-fechar').addEventListener('click', fechar);
  $('#config').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) fechar(); });
  return { fechar };
}
