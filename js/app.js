/* Memorial de Viagens — mapa, cadastro de viagens e álbuns. */
import { $, el, novoId, dataBR, dias, plural, comConfirmacao, hoje } from './util.js';
import { entrar, abrirReiniciar, fecharReiniciar } from './entrada.js';
import { lerExif } from './exif.js';
import { iniciarConfig } from './config.js';
import { estado, carregarIndice, salvarIndice, urlDaFoto, gravarFoto, apagarFoto } from './dados.js';
import { baixar } from './backup.js';
import { carregarRegioes, criarCamadaDeRuas } from './ruas-guardadas.js';

const REGIOES = [
  { id: 'mundo', nome: 'Mundo', limites: [[-55, -165], [75, 178]] },
  { id: 'an', nome: 'América do Norte e Central', limites: [[7, -168], [72, -52]] },
  { id: 'as', nome: 'América do Sul', limites: [[-56, -82], [13, -34]] },
  { id: 'eu', nome: 'Europa', limites: [[35, -25], [71, 45]] },
  { id: 'af', nome: 'África', limites: [[-35, -19], [38, 52]] },
  { id: 'om', nome: 'Oriente Médio', limites: [[12, 25], [42, 63]] },
  { id: 'asia', nome: 'Ásia', limites: [[-10, 60], [55, 150]] },
  { id: 'oc', nome: 'Oceania', limites: [[-48, 110], [0, 180]] },
];

const CORES_PAISES = [
  ['Laranja', '#ea580c'], ['Mostarda', '#d0a030'], ['Verde', '#4f9a6a'], ['Azul-petróleo', '#2f7f9e'],
  ['Azul', '#3b6fd4'], ['Ameixa', '#8a5aa8'], ['Vinho', '#a83a4a'],
];

const RAIO_GRUPO = 40;         // alfinetes a menos de 40 px na tela viram um grupo
const ZOOM_ROTULOS = 8;        // a partir daqui o nome aparece ao lado do alfinete
const MINUTOS_BLOQUEIO = 10;   // padrão; o usuário pode mudar nas configurações

const PAISES = window.PAISES;
const NOMES_PAIS = new Map(PAISES.features.map((f) => [f.properties.cod, f.properties.nome]));
const nomePais = (cod) => NOMES_PAIS.get(cod) || 'País não informado';
const raiz = document.documentElement;
const css = (v) => getComputedStyle(raiz).getPropertyValue(v).trim();

function avisar(texto) {
  const a = $('#aviso');
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(avisar.timer);
  avisar.timer = setTimeout(() => { a.hidden = true; }, 7000);
}

/* Grava o índice e avisa se não der certo, em vez de falhar em silêncio. */
async function salvar() {
  try { await salvarIndice(); } catch (e) { avisar(`Não foi possível salvar: ${e.message}`); throw e; }
}

function iniciarApp() {
  const ind = estado.indice;
  let ocupado = 0; // operações longas em curso (não bloquear no meio delas)

  /* Linha do tempo: quando ativa, mapa, lista e números mostram só as visitas do período. */
  const tempo = { ativo: false, ano: 0, modo: 'ate' }; // modo: 'ate' (acumulado até o ano) ou 'so' (só o ano)
  const anoDe = (iso) => Number(iso.slice(0, 4));
  const noPeriodo = (v) => !tempo.ativo
    || (tempo.modo === 'ate' ? anoDe(v.chegada) <= tempo.ano : anoDe(v.chegada) <= tempo.ano && tempo.ano <= anoDe(v.partida));

  /* ---------- consultas ao índice ---------- */
  const tipoDe = (lugar) => ind.tipos.find((t) => t.id === lugar.tipo) || ind.tipos[0];
  const visitasDe = (lugarId) => ind.visitas.filter((v) => v.lugar === lugarId).sort((a, b) => b.chegada.localeCompare(a.chegada));
  const visitasAtivas = (lugarId) => visitasDe(lugarId).filter(noPeriodo);
  const fotosDaVisita = (visitaId) => ind.fotos.filter((f) => f.visita === visitaId);
  const fotosDoLugar = (lugarId) => visitasDe(lugarId).flatMap((v) => fotosDaVisita(v.id));
  const viagemDe = (visita) => ind.viagens.find((v) => v.id === visita.viagem);
  const ultimaChegada = (lugarId) => visitasDe(lugarId)[0]?.chegada || '';
  /* Foto de capa: a escolhida pelo usuário ou, na falta dela, a primeira do lugar. */
  const capaDe = (lugar) => { const fotos = fotosDoLugar(lugar.id); return fotos.find((f) => f.id === lugar.capa) || fotos[0] || null; };
  const paisesOrdenados = [...NOMES_PAIS].sort((a, b) => a[1].localeCompare(b[1], 'pt'));

  /* Devolve o id da viagem com esse nome, criando-a se preciso (ou null se o nome vier vazio). */
  function idDaViagem(nome) {
    const limpo = nome.trim();
    if (!limpo) return null;
    let viagem = ind.viagens.find((v) => v.nome.toLowerCase() === limpo.toLowerCase());
    if (!viagem) { viagem = { id: novoId(), nome: limpo }; ind.viagens.push(viagem); }
    return viagem.id;
  }
  const limparViagens = () => { ind.viagens = ind.viagens.filter((vg) => ind.visitas.some((v) => v.viagem === vg.id)); };
  const atualizarListaViagens = () => $('#lista-viagens').replaceChildren(...ind.viagens.map((v) => el('option', { value: v.nome })));

  /* ---------- mapa ---------- */
  const mapa = L.map('mapa', {
    zoomSnap: 0.25, zoomDelta: 0.5, minZoom: 1.5, maxZoom: 14,
    maxBounds: [[-80, -230], [88, 230]], maxBoundsViscosity: 0.8,
  });
  mapa.attributionControl.setPrefix(false).addAttribution('Fronteiras: Natural Earth · Cidades: GeoNames (CC BY 4.0)');

  let visitados = new Set();
  let desejados = new Set();       // países só com lugares da lista de desejos
  // Filtro por tipo: fica guardado nas preferências (ids de tipos que já não existem são ignorados).
  const tiposOcultos = new Set((ind.preferencias.tiposOcultos || []).filter((id) => ind.tipos.some((t) => t.id === id)));
  let viagemAberta = null;
  let tinta = { terra: '', fronteira: '', fundo: '' };
  let ruas = null;                 // camada de ruas do OpenStreetMap, quando ligada
  /* Sobre as ruas, a cor do país visitado é forte de longe e quase some de perto, para não atrapalhar a leitura. */
  const opacidadeSobreRuas = () => { const z = mapa.getZoom(); return z <= 4 ? 0.38 : z >= 9 ? 0.05 : 0.38 - (z - 4) * 0.066; };
  const estiloPais = (f) => {
    const cod = f.properties.cod;
    if (ruas) { // com as ruas ligadas, os países ficam translúcidos por cima do mapa de ruas
      return visitados.has(cod) ? { fillColor: ind.preferencias.corPaises, fillOpacity: opacidadeSobreRuas(), color: ind.preferencias.corPaises, weight: 2, dashArray: null }
        : { fillOpacity: 0, color: '#77777a', weight: desejados.has(cod) ? 1.4 : 0.6, dashArray: desejados.has(cod) ? '5 4' : null };
    }
    if (visitados.has(cod)) return { fillColor: ind.preferencias.corPaises, fillOpacity: 0.9, color: tinta.fundo, weight: 1, dashArray: null };
    if (desejados.has(cod)) return { fillColor: tinta.terra, fillOpacity: 1, color: ind.preferencias.corPaises, weight: 1.6, dashArray: '5 4' };
    return { fillColor: tinta.terra, fillOpacity: 1, color: tinta.fronteira, weight: 0.7, dashArray: null };
  };

  const camadaPaises = L.geoJSON(PAISES, {
    style: estiloPais,
    onEachFeature: (f, camada) => camada.bindTooltip(f.properties.nome, { sticky: true, direction: 'top', offset: [0, -6] }),
  }).addTo(mapa);
  const camadaRota = L.layerGroup().addTo(mapa);
  const camadaAlfinetes = L.layerGroup().addTo(mapa);

  /* Rota da viagem aberta na aba Viagens: uma linha ligando os lugares na ordem das datas, com a ordem numerada. */
  function desenharRota() {
    camadaRota.clearLayers();
    if (!viagemAberta || $('#aba-viagens').hidden) return;
    const pontos = [];
    for (const v of ind.visitas.filter((x) => x.viagem === viagemAberta).sort((a, b) => a.chegada.localeCompare(b.chegada))) {
      const l = ind.lugares.find((x) => x.id === v.lugar);
      const ultimo = pontos.at(-1);
      if (l && !(ultimo && ultimo[0] === l.lat && ultimo[1] === l.lng)) pontos.push([l.lat, l.lng]);
    }
    if (pontos.length < 2) return;
    L.polyline(pontos, { color: '#ffffff', weight: 6, opacity: 0.85, interactive: false }).addTo(camadaRota);
    L.polyline(pontos, { color: css('--destaque'), weight: 3, dashArray: '8 7', interactive: false }).addTo(camadaRota);
    pontos.forEach((p, i) => L.marker(p, {
      interactive: false, keyboard: false, zIndexOffset: 500,
      icon: L.divIcon({ className: 'ordem-rota', iconSize: [18, 18], iconAnchor: [9, 9], html: el('div', { text: String(i + 1) }) }),
    }).addTo(camadaRota));
  }

  function icone(tipo, desejo = false) {
    const pino = el('div', { class: desejo ? 'alfinete desejo' : 'alfinete', style: `--c:${tipo.cor}` }, el('span', { text: tipo.emoji }));
    return L.divIcon({ className: 'alfinete-caixa', iconSize: [30, 30], iconAnchor: [15, 36], tooltipAnchor: [0, -34], html: pino });
  }

  const iconeNovo = () => L.divIcon({
    className: 'alfinete-caixa', iconSize: [30, 30], iconAnchor: [15, 36],
    html: el('div', { class: 'alfinete novo' }, el('span', { text: '📍' })),
  });
  let movendo = null; // { lugar, marcador } enquanto um alfinete está sendo reposicionado

  function irPara(regiao) {
    mapa.flyToBounds(regiao.limites, { duration: 0.9, padding: [10, 10] });
    document.querySelectorAll('#regioes button').forEach((b) => b.classList.toggle('ativo', b.dataset.id === regiao.id));
  }
  for (const r of REGIOES) {
    $('#regioes').append(el('button', { type: 'button', 'data-id': r.id, text: r.nome, onclick: () => irPara(r) }));
  }

  /* País em que um ponto cai (ray casting sobre os polígonos). */
  function paisEm(lat, lng) {
    const dentro = (anel) => {
      let d = false;
      for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
        const [xi, yi] = anel[i], [xj, yj] = anel[j];
        if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) d = !d;
      }
      return d;
    };
    const noPoligono = (p) => dentro(p[0]) && !p.slice(1).some(dentro);
    for (const f of PAISES.features) {
      const g = f.geometry;
      if ((g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(noPoligono)) return f.properties.cod;
    }
    return paisMaisProximo(lat, lng);
  }

  /* As fronteiras são simplificadas e deixam cidades do litoral "na água" (o centro de Lisboa, por exemplo).
     Para um ponto fora de todos os países, vale o país cuja costa ou fronteira esteja mais perto, até uns 30 km. */
  const TOLERANCIA_COSTA = 0.3; // em graus de latitude
  function paisMaisProximo(lat, lng) {
    const k = Math.cos(lat * Math.PI / 180), T = TOLERANCIA_COSTA;
    let melhor = '', menor = T * T;
    for (const f of PAISES.features) {
      const g = f.geometry;
      for (const poligono of (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)) {
        const anel = poligono[0];
        for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
          const ax = (anel[j][0] - lng) * k, ay = anel[j][1] - lat, bx = (anel[i][0] - lng) * k, by = anel[i][1] - lat;
          if ((ax > T && bx > T) || (ax < -T && bx < -T) || (ay > T && by > T) || (ay < -T && by < -T)) continue;
          const dx = bx - ax, dy = by - ay, c = dx * dx + dy * dy;
          const t = c ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / c)) : 0;
          const d = (ax + t * dx) ** 2 + (ay + t * dy) ** 2;
          if (d < menor) { menor = d; melhor = f.properties.cod; }
        }
      }
    }
    return melhor;
  }

  /* ---------- alfinetes, com agrupamento conforme o zoom ---------- */
  function desenharAlfinetes() {
    camadaAlfinetes.clearLayers();
    const z = mapa.getZoom();
    const grupos = [];
    for (const l of ind.lugares) {
      if (movendo && movendo.lugar === l) continue;
      if (tiposOcultos.has(tipoDe(l).id)) continue;
      if (tempo.ativo && !visitasAtivas(l.id).length) continue;
      const p = mapa.project([l.lat, l.lng], z);
      const g = grupos.find((x) => x.p.distanceTo(p) < RAIO_GRUPO);
      if (g) g.itens.push(l); else grupos.push({ p, itens: [l] });
    }
    for (const { itens } of grupos) {
      if (itens.length === 1) {
        const l = itens[0];
        // Ao passar o mouse, a dica mostra também a foto de capa do lugar.
        const dica = el('div', { class: 'dica-pino' }, el('span', { text: l.nome }));
        const marcador = L.marker([l.lat, l.lng], { icon: icone(tipoDe(l), !visitasDe(l.id).length), keyboard: true, alt: l.nome })
          .bindTooltip(dica, { direction: 'top', permanent: z >= ZOOM_ROTULOS, className: 'rotulo' })
          .on('click', () => { if (!posicionando && !movendo) abrirAlbum(l.id); })
          .on('mouseover', () => {
            const capa = capaDe(l);
            if (capa && !dica.querySelector('img')) {
              const img = el('img', { alt: '' });
              img.addEventListener('load', () => marcador.getTooltip()?.update());
              dica.prepend(img);
              urlDaFoto(capa.id, 'm').then((u) => { img.src = u; }).catch(() => img.remove());
            }
            dica.classList.add('com-capa');
            marcador.getTooltip()?.update();
          })
          .on('mouseout', () => { dica.classList.remove('com-capa'); marcador.getTooltip()?.update(); })
          .addTo(camadaAlfinetes);
        continue;
      }
      const limites = L.latLngBounds(itens.map((l) => [l.lat, l.lng]));
      const nomes = el('div', {}, ...itens.map((l) => el('div', { text: `${tipoDe(l).emoji} ${l.nome}` })));
      const grupo = L.marker(limites.getCenter(), {
        alt: `${itens.length} lugares`,
        icon: L.divIcon({ className: 'grupo-caixa', iconSize: [42, 42], html: el('div', { class: 'grupo', text: String(itens.length) }) }),
      }).bindTooltip(nomes, { direction: 'top', offset: [0, -18] }).addTo(camadaAlfinetes);
      if (z >= mapa.getMaxZoom()) {
        // No zoom máximo não dá para separar mais: o grupo vira uma lista.
        grupo.bindPopup(el('div', { class: 'lista-grupo' }, ...itens.map((l) => el('button', {
          type: 'button', text: `${tipoDe(l).emoji} ${l.nome}`, onclick: () => { mapa.closePopup(); abrirAlbum(l.id); },
        }))));
      } else {
        grupo.on('click', () => { if (!posicionando && !movendo) mapa.flyToBounds(limites, { padding: [110, 110], maxZoom: mapa.getMaxZoom(), duration: 0.9 }); });
      }
    }
  }
  mapa.on('zoomend', () => { if (ruas) camadaPaises.setStyle(estiloPais); desenharAlfinetes(); });

  /* ---------- desenho geral ---------- */
  function iconeDaLista(lugar) {
    const caixa = el('span', { class: 'icone-lista', text: tipoDe(lugar).emoji });
    const capa = capaDe(lugar);
    if (capa) urlDaFoto(capa.id, 'm').then((u) => caixa.replaceChildren(el('img', { src: u, alt: '' }))).catch(() => {});
    return caixa;
  }

  const irAoLugar = (l) => { mapa.flyTo([l.lat, l.lng], Math.max(mapa.getZoom(), 4.5), { duration: 0.7 }); abrirAlbum(l.id); };

  function itemDaLista(l, sub, direita) {
    return el('li', {}, el('button', { type: 'button', onclick: () => irAoLugar(l) },
      iconeDaLista(l),
      el('span', {}, el('div', { class: 'nome', text: l.nome }), el('div', { class: 'sub', text: sub })),
      el('span', { class: 'qtd', text: direita })));
  }

  /* Botões que ligam e desligam cada tipo de lugar no mapa e na lista. */
  function desenharFiltro() {
    $('#filtro-tipos').replaceChildren(...ind.tipos.map((t) => el('button', {
      type: 'button', class: 'chip-filtro', 'aria-pressed': String(!tiposOcultos.has(t.id)), title: `Mostrar ou esconder: ${t.nome}`,
      text: `${t.emoji} ${t.nome}`,
      onclick: () => {
        if (tiposOcultos.has(t.id)) tiposOcultos.delete(t.id); else tiposOcultos.add(t.id);
        ind.preferencias.tiposOcultos = [...tiposOcultos];
        salvar().catch(() => {});
        atualizar();
      },
    })));
  }

  function desenharViagens() {
    const caixa = $('#painel-viagens');
    caixa.replaceChildren();
    const viagens = ind.viagens.map((vg) => {
      const visitas = ind.visitas.filter((v) => v.viagem === vg.id).sort((a, b) => a.chegada.localeCompare(b.chegada));
      return { vg, visitas, inicio: visitas[0]?.chegada || '', fim: visitas.map((v) => v.partida).sort().at(-1) || '' };
    }).sort((a, b) => b.inicio.localeCompare(a.inicio));
    if (!viagens.length) {
      caixa.append(el('li', {}, el('p', { class: 'vazio', text: 'Nenhuma viagem ainda. Ao cadastrar um lugar, preencha "Faz parte da viagem" para agrupar vários lugares.' })));
    }
    for (const { vg, visitas, inicio, fim } of viagens) {
      const lugares = [...new Set(visitas.map((v) => v.lugar))].map((id) => ind.lugares.find((l) => l.id === id)).filter(Boolean);
      const nFotos = visitas.reduce((n, v) => n + fotosDaVisita(v.id).length, 0);
      const aberta = viagemAberta === vg.id;
      const item = el('li', { class: 'viagem' }, el('button', {
        type: 'button', 'aria-expanded': String(aberta),
        onclick: () => {
          viagemAberta = aberta ? null : vg.id;
          desenharViagens();
          if (!aberta && lugares.length) mapa.flyToBounds(L.latLngBounds(lugares.map((l) => [l.lat, l.lng])).pad(0.4), { maxZoom: 8, duration: 0.9 });
        },
      },
        el('span', { class: 'icone-lista', text: aberta ? '▾' : '▸' }),
        el('span', {}, el('div', { class: 'nome', text: vg.nome }),
          el('div', { class: 'sub', text: `${inicio === fim ? dataBR(inicio) : `${dataBR(inicio)} a ${dataBR(fim)}`} · ${plural(lugares.length, 'lugar', 'lugares')}` })),
        el('span', { class: 'qtd', text: plural(nFotos, 'foto', 'fotos') })));
      if (aberta) {
        const nome = el('input', { type: 'text', value: vg.nome, 'aria-label': 'Nome da viagem', maxlength: 80 });
        item.append(el('div', { class: 'viagem-detalhe' },
          el('ul', {}, ...visitas.map((v) => {
            const l = ind.lugares.find((x) => x.id === v.lugar);
            return l && el('li', {}, el('button', { type: 'button', class: 'linha-visita', onclick: () => irAoLugar(l) },
              el('span', { text: `${tipoDe(l).emoji} ${l.nome}` }), el('span', { class: 'sub', text: dataBR(v.chegada) })));
          })),
          el('form', {
            class: 'renomear', novalidate: true,
            onsubmit: async (ev) => {
              ev.preventDefault();
              const novo = nome.value.trim();
              if (!novo || novo === vg.nome) return;
              if (ind.viagens.some((o) => o !== vg && o.nome.toLowerCase() === novo.toLowerCase())) { avisar('Já existe uma viagem com esse nome.'); return; }
              vg.nome = novo;
              await salvar().catch(() => {});
              atualizar();
            },
          }, nome, el('button', { class: 'botao', type: 'submit', text: 'Renomear' })),
          nFotos > 0 && el('button', { class: 'botao apresentar', type: 'button', text: '▶ Ver as fotos da viagem', onclick: () => abrirApresentacao(visitas) }),
          acoesDaViagem(vg, visitas, nFotos)));
      }
      caixa.append(item);
    }
    desenharRota();
  }

  /* Juntar uma viagem com outra, desfazer o agrupamento ou excluir a viagem com tudo o que há nela. */
  function acoesDaViagem(vg, visitas, nFotos) {
    const outras = ind.viagens.filter((o) => o !== vg).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
    const destino = el('select', { 'aria-label': 'Juntar com outra viagem' },
      el('option', { value: '', text: 'Juntar com a viagem…' }), ...outras.map((o) => el('option', { value: o.id, text: o.nome })));
    const juntar = el('button', { class: 'botao', type: 'button', text: 'Juntar', disabled: true });
    destino.addEventListener('change', () => { juntar.disabled = !destino.value; });
    comConfirmacao(juntar, async () => {
      const alvo = ind.viagens.find((o) => o.id === destino.value);
      if (!alvo) return;
      for (const v of visitas) v.viagem = alvo.id;
      limparViagens();
      viagemAberta = alvo.id;
      await salvar().catch(() => {});
      atualizar();
    });
    const desfazer = el('button', { class: 'botao', type: 'button', text: 'Desfazer a viagem' });
    comConfirmacao(desfazer, async () => {
      for (const v of visitas) v.viagem = null;
      limparViagens();
      viagemAberta = null;
      await salvar().catch(() => {});
      atualizar();
    });
    const excluir = el('button', { class: 'botao perigo', type: 'button', text: 'Excluir a viagem com tudo' });
    comConfirmacao(excluir, async () => {
      viagemAberta = null;
      await excluirVisitas(visitas);
      // Lugares que existiam só por causa desta viagem saem do mapa (não viram lista de desejos).
      const afetados = new Set(visitas.map((v) => v.lugar));
      ind.lugares = ind.lugares.filter((l) => !afetados.has(l.id) || visitasDe(l.id).length);
      await salvar().catch(() => {});
      atualizar();
    });
    return el('div', { class: 'viagem-acoes' },
      outras.length > 0 && el('div', { class: 'renomear' }, destino, juntar),
      el('div', { class: 'linha-acoes' }, desfazer, excluir),
      el('p', { class: 'sub', text: `"Desfazer" só tira o agrupamento: lugares, visitas e fotos ficam. "Excluir com tudo" apaga ${plural(visitas.length, 'visita', 'visitas')} e ${plural(nFotos, 'foto', 'fotos')}; lugares que ficarem sem nenhuma visita saem do mapa.` }));
  }

  function atualizar() {
    desenharTempo();
    const comVisita = ind.lugares.filter((l) => visitasAtivas(l.id).length);
    const desejos = tempo.ativo ? [] : ind.lugares.filter((l) => !visitasDe(l.id).length);
    visitados = new Set(comVisita.map((l) => l.pais).filter(Boolean));
    desejados = new Set(desejos.map((l) => l.pais).filter((c) => c && !visitados.has(c)));
    tinta = { terra: css('--terra'), fronteira: css('--fronteira'), fundo: css('--fundo') };
    camadaPaises.setStyle(estiloPais);
    desenharAlfinetes();
    desenharDetalhes();

    $('#n-paises').textContent = visitados.size;
    $('#n-lugares').textContent = comVisita.length;
    $('#n-fotos').textContent = tempo.ativo ? ind.visitas.filter(noPeriodo).reduce((n, v) => n + fotosDaVisita(v.id).length, 0) : ind.fotos.length;

    const chips = $('#chips');
    chips.replaceChildren();
    if (!visitados.size) chips.append(el('p', { class: 'vazio', text: 'Nenhum país ainda.' }));
    for (const cod of [...visitados].sort((a, b) => nomePais(a).localeCompare(nomePais(b), 'pt'))) chips.append(el('span', { class: 'chip', text: nomePais(cod) }));

    desenharFiltro();
    const visivel = (l) => !tiposOcultos.has(tipoDe(l).id);

    const lista = $('#lista');
    lista.replaceChildren();
    if (!comVisita.length) lista.append(el('li', {}, el('p', { class: 'vazio', text: tempo.ativo ? 'Nenhuma viagem neste período.' : 'Cadastre sua primeira viagem.' })));
    const recentes = comVisita.filter(visivel).sort((a, b) => ultimaChegada(b.id).localeCompare(ultimaChegada(a.id)));
    if (comVisita.length && !recentes.length) lista.append(el('li', {}, el('p', { class: 'vazio', text: 'Nenhum lugar dos tipos selecionados.' })));
    for (const l of recentes) {
      const nv = visitasDe(l.id).length;
      const quando = dataBR(ultimaChegada(l.id));
      lista.append(itemDaLista(l, `${nomePais(l.pais)} · ${nv > 1 ? `${nv} visitas, última em ${quando}` : quando}`, plural(fotosDoLugar(l.id).length, 'foto', 'fotos')));
    }

    const listaDesejos = $('#lista-desejos');
    const desejosVisiveis = desejos.filter(visivel).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
    $('#titulo-desejos').hidden = !desejos.length;
    listaDesejos.replaceChildren(...desejosVisiveis.map((l) => itemDaLista(l, nomePais(l.pais), '')));

    desenharViagens();
    desenharEstatisticas();
  }

  /* ---------- linha do tempo ---------- */
  let animacao = null;
  const pararAnimacao = () => { clearInterval(animacao); animacao = null; $('#tempo-tocar').textContent = '▶'; };

  function desenharTempo() {
    const anos = ind.visitas.flatMap((v) => [anoDe(v.chegada), anoDe(v.partida)]);
    $('#linha-tempo').hidden = !anos.length;
    if (!anos.length) { tempo.ativo = false; return; }
    const min = Math.min(...anos), max = Math.max(...anos);
    if (tempo.ativo) tempo.ano = Math.min(max, Math.max(min, tempo.ano));
    const barra = $('#tempo-ano');
    barra.min = min; barra.max = max; barra.disabled = min === max;
    barra.value = tempo.ativo ? tempo.ano : max;
    $('#tempo-rotulo').textContent = !tempo.ativo ? 'Todas as viagens' : tempo.modo === 'ate' ? `Até ${tempo.ano}` : `Só ${tempo.ano}`;
    $('#tempo-tudo').hidden = !tempo.ativo;
    $('#linha-tempo').classList.toggle('ativa', tempo.ativo);
  }

  $('#tempo-ano').addEventListener('input', (ev) => { pararAnimacao(); tempo.ativo = true; tempo.ano = Number(ev.target.value); atualizar(); });
  $('#tempo-modo').addEventListener('change', (ev) => {
    tempo.modo = ev.target.value;
    if (!tempo.ativo) { tempo.ativo = true; tempo.ano = Number($('#tempo-ano').value); }
    atualizar();
  });
  $('#tempo-tudo').addEventListener('click', () => { pararAnimacao(); tempo.ativo = false; atualizar(); });
  $('#tempo-tocar').addEventListener('click', () => {
    if (animacao) { pararAnimacao(); return; }
    // Percorre os anos do primeiro ao último, acumulando os países visitados.
    const fim = Number($('#tempo-ano').max);
    Object.assign(tempo, { ativo: true, modo: 'ate', ano: Number($('#tempo-ano').min) });
    $('#tempo-modo').value = 'ate';
    $('#tempo-tocar').textContent = '⏸';
    atualizar();
    animacao = setInterval(() => {
      if (tempo.ano >= fim) { pararAnimacao(); return; }
      tempo.ano++;
      atualizar();
    }, 1100);
  });

  /* ---------- estatísticas (sempre sobre tudo, sem os filtros) ---------- */
  const CONTINENTE = new Map(PAISES.features.map((f) => [f.properties.cod, f.properties.cont]));

  /* Todos os dias (AAAA-MM-DD) cobertos por um conjunto de visitas, sem contar dia repetido. */
  function diasUnicos(visitas) {
    const conjunto = new Set();
    for (const v of visitas) {
      for (let t = Date.parse(v.chegada); t <= Date.parse(v.partida); t += 864e5) conjunto.add(new Date(t).toISOString().slice(0, 10));
    }
    return conjunto;
  }

  function desenharEstatisticas() {
    const caixa = $('#aba-estatisticas');
    caixa.replaceChildren();
    const visitas = ind.visitas;
    if (!visitas.length) { caixa.append(el('p', { class: 'vazio', text: 'As estatísticas aparecem depois da primeira viagem cadastrada.' })); return; }

    const lugarDe = new Map(ind.lugares.map((l) => [l.id, l]));
    const paises = new Set(visitas.map((v) => lugarDe.get(v.lugar)?.pais).filter(Boolean));
    const diasTotais = diasUnicos(visitas);
    const contar = (lista) => { const m = new Map(); for (const x of lista) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    const linha = (rotulo, valor) => el('div', { class: 'est-linha' }, el('span', { text: rotulo }), el('strong', { text: valor }));
    const secao = (titulo, ...linhas) => el('section', { class: 'est-secao' }, el('h2', { text: titulo }), ...linhas);

    const total = PAISES.features.length;
    const anos = contar([...diasTotais].map((d) => d.slice(0, 4))).sort((a, b) => b[0].localeCompare(a[0]));
    const anoCampeao = [...anos].sort((a, b) => b[1] - a[1])[0];
    const porPais = contar(visitas.map((v) => lugarDe.get(v.lugar)?.pais).filter(Boolean));
    const porLugar = contar(visitas.map((v) => v.lugar));
    const continentes = contar([...paises].map((c) => CONTINENTE.get(c) || 'Outros'));

    caixa.append(
      secao('Resumo',
        linha('Países e territórios visitados', `${paises.size} de ${total} (${(paises.size / total * 100).toFixed(1).replace('.', ',')}%)`),
        linha('Continentes', String(continentes.length)),
        linha('Lugares visitados', String(new Set(visitas.map((v) => v.lugar)).size)),
        linha('Viagens', String(ind.viagens.length)),
        linha('Dias viajando', String(diasTotais.size)),
        linha('Fotos guardadas', String(ind.fotos.length)),
        linha('Na lista de desejos', String(ind.lugares.filter((l) => !visitasDe(l.id).length).length))),
      secao('Destaques',
        linha('Ano mais viajado', `${anoCampeao[0]} (${plural(anoCampeao[1], 'dia', 'dias')})`),
        linha('País com mais visitas', `${nomePais(porPais[0][0])} (${porPais[0][1]})`),
        porLugar[0][1] > 1 && linha('Lugar mais revisitado', `${lugarDe.get(porLugar[0][0])?.nome || '?'} (${porLugar[0][1]})`)),
      secao('Por continente', ...continentes.map(([nome, n]) => linha(nome, plural(n, 'país', 'países')))),
      secao('Por ano', ...anos.map(([ano, n]) => {
        const doAno = visitas.filter((v) => anoDe(v.chegada) <= Number(ano) && Number(ano) <= anoDe(v.partida));
        return linha(ano, `${plural(n, 'dia', 'dias')} · ${plural(new Set(doAno.map((v) => v.lugar)).size, 'lugar', 'lugares')}`);
      })));
  }

  /* ---------- abas do painel ---------- */
  function mostrarAba(nome) {
    document.querySelectorAll('.abas button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === nome)));
    $('#aba-lugares').hidden = nome !== 'lugares';
    $('#aba-viagens').hidden = nome !== 'viagens';
    $('#aba-estatisticas').hidden = nome !== 'estatisticas';
    desenharRota();
  }
  document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => mostrarAba(b.dataset.aba)));

  /* ---------- tipos de lugar (os de fábrica e os criados pelo usuário) ---------- */
  const EMOJIS = ['🏙️', '🏛️', '📸', '🌿', '🏖️', '⛰️', '🏞️', '🌋', '🏝️', '🌊', '🥾', '⛺', '🏰', '⛪', '🕌', '🛕', '🗿', '🗼', '🌉', '🎡',
    '🖼️', '🎭', '🎵', '🏟️', '⚽', '🍽️', '☕', '🍷', '🍺', '🏨', '🛍️', '🎢', '🎿', '🤿', '🚂', '⛵', '✈️', '🚗', '🌸', '❄️', '🌅', '⭐'];

  function preencherTipos(select, valor) {
    select.replaceChildren(...ind.tipos.map((t) => el('option', { value: t.id, text: `${t.emoji} ${t.nome}` })));
    if (valor && ind.tipos.some((t) => t.id === valor)) select.value = valor;
  }

  async function mudouTipos() {
    ind.preferencias.tiposOcultos = [...tiposOcultos];
    await salvar().catch(() => {});
    desenharTipos();
    atualizar();
    if (albumId) desenharAlbum();
  }

  function desenharTipos() {
    const caixa = $('#tipos-lista');
    caixa.replaceChildren();
    for (const t of ind.tipos) {
      const emUso = ind.lugares.filter((l) => l.tipo === t.id).length;
      const grade = el('div', { class: 'grade-emojis', hidden: true }, ...EMOJIS.map((e) => el('button', {
        type: 'button', text: e, 'aria-label': `Usar ${e}`, onclick: () => { t.emoji = e; mudouTipos(); },
      })));
      const linha = el('div', { class: 'linha-tipo' },
        el('button', { class: 'botao emoji', type: 'button', text: t.emoji, title: 'Trocar ícone', 'aria-label': `Trocar ícone de ${t.nome}`, onclick: () => { grade.hidden = !grade.hidden; } }),
        el('input', {
          type: 'text', value: t.nome, maxlength: 30, 'aria-label': 'Nome do tipo',
          onchange: (ev) => { const n = ev.target.value.trim(); if (n) { t.nome = n; mudouTipos(); } else ev.target.value = t.nome; },
        }),
        el('input', { type: 'color', value: t.cor, title: 'Cor do alfinete', 'aria-label': `Cor do alfinete de ${t.nome}`, onchange: (ev) => { t.cor = ev.target.value; mudouTipos(); } }),
        el('span', { class: 'sub', text: emUso ? plural(emUso, 'lugar', 'lugares') : 'sem uso' }));
      caixa.append(linha, grade);

      if (t.fixo) { linha.append(el('span', { class: 'sub fixo', text: 'padrão' })); continue; }
      const excluir = el('button', { class: 'botao discreto perigo', type: 'button', text: 'Excluir' });
      linha.append(excluir);
      if (!emUso) {
        comConfirmacao(excluir, () => { ind.tipos.splice(ind.tipos.indexOf(t), 1); tiposOcultos.delete(t.id); return mudouTipos(); });
        continue;
      }
      // Tipo em uso: antes de excluir, o usuário escolhe para qual tipo os lugares vão.
      const destino = el('select', { 'aria-label': 'Novo tipo para os lugares' },
        ...ind.tipos.filter((o) => o !== t).map((o) => el('option', { value: o.id, text: `${o.emoji} ${o.nome}` })));
      const troca = el('div', { class: 'troca-tipo', hidden: true },
        el('span', { text: `Mover ${plural(emUso, 'lugar', 'lugares')} para` }), destino,
        el('button', {
          class: 'botao confirmar', type: 'button', text: 'Excluir tipo',
          onclick: () => {
            for (const l of ind.lugares) if (l.tipo === t.id) l.tipo = destino.value;
            ind.tipos.splice(ind.tipos.indexOf(t), 1); tiposOcultos.delete(t.id);
            mudouTipos();
          },
        }));
      excluir.addEventListener('click', () => { troca.hidden = !troca.hidden; });
      caixa.append(troca);
    }
  }

  const fecharTipos = () => { $('#tipos').hidden = true; };
  $('#btn-tipos').addEventListener('click', () => { desenharTipos(); $('#tipos').hidden = false; });
  $('#tipos-fechar').addEventListener('click', fecharTipos);
  $('#tipos').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) fecharTipos(); });
  $('#tipos-novo').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const nome = $('#tipo-nome').value.trim();
    if (!nome) return;
    ind.tipos.push({ id: novoId(), nome, emoji: '⭐', cor: '#b45309', fixo: false });
    $('#tipo-nome').value = '';
    mudouTipos();
  });

  /* ---------- fotos ---------- */
  function carregarNativa(arquivo) {
    return new Promise((ok, falha) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Formato não suportado')); };
      img.src = url;
    });
  }

  /* HEIC/HEIF (padrão do iPhone): o navegador não abre, então usamos a libheif embutida
     em vendor/libheif. Ela só é carregada na primeira foto que precisar dela. */
  let libheif = null;
  let conversor = null, semConversor = false, numeroPedido = 0;
  const pedidosHeic = new Map(); // id -> { ok, falha }

  /* Conversão em segundo plano (heic-worker.js): a tela continua respondendo enquanto a foto é convertida. */
  function converterFora(bytes) {
    if (!conversor) {
      try {
        conversor = new Worker(new URL('./heic-worker.js', import.meta.url), { type: 'module' });
      } catch (e) { // o navegador recusou criar o conversor: converte na própria tela
        semConversor = true;
        return Promise.reject(Object.assign(new Error('conversor indisponível'), { semConversor: true }));
      }
      conversor.onmessage = (ev) => {
        const pedido = pedidosHeic.get(ev.data.id);
        pedidosHeic.delete(ev.data.id);
        if (!pedido) return;
        if (ev.data.erro) pedido.falha(new Error(ev.data.erro)); else pedido.ok(ev.data);
      };
      conversor.onerror = (ev) => { // o conversor não pôde ser iniciado: volta a converter na própria tela
        ev.preventDefault();
        semConversor = true;
        for (const pedido of pedidosHeic.values()) pedido.falha(Object.assign(new Error('conversor indisponível'), { semConversor: true }));
        pedidosHeic.clear();
      };
    }
    return new Promise((ok, falha) => {
      const id = ++numeroPedido;
      pedidosHeic.set(id, { ok, falha });
      conversor.postMessage({ id, bytes }, [bytes.buffer]);
    });
  }

  async function carregarHeic(arquivo) {
    const cabecalho = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
    if (String.fromCharCode(...cabecalho.subarray(4, 8)) !== 'ftyp') throw new Error('Formato não suportado');
    if (!semConversor) {
      try {
        const { w, h, pixels } = await converterFora(new Uint8Array(await arquivo.arrayBuffer()));
        const c = el('canvas', { width: w, height: h });
        c.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0);
        return c;
      } catch (e) { if (!e.semConversor) throw e; }
    }
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    libheif = libheif || (await import('../vendor/libheif/libheif-bundle.mjs')).default();
    const imagens = new libheif.HeifDecoder().decode(bytes);
    if (!imagens.length) throw new Error('Formato não suportado');
    try {
      const im = imagens.find((i) => i.is_primary && i.is_primary()) || imagens[0];
      const w = im.get_width(), h = im.get_height();
      const pixels = await new Promise((ok, falha) => im.display(
        { data: new Uint8ClampedArray(w * h * 4), width: w, height: h },
        (d) => (d ? ok(d.data) : falha(new Error('Não foi possível decodificar a foto')))));
      const c = el('canvas', { width: w, height: h });
      c.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0);
      return c;
    } finally { imagens.forEach((i) => i.free()); }
  }

  /* Devolve uma imagem ou um canvas com a foto aberta. */
  async function carregarImagem(arquivo) {
    try { return await carregarNativa(arquivo); } catch (e) { return carregarHeic(arquivo); }
  }

  /* Redesenhar no canvas reduz o tamanho e descarta os metadados (EXIF, GPS). */
  async function reduzir(img, max, qualidade) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const k = Math.min(1, max / Math.max(w, h));
    const c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', qualidade));
    return new Uint8Array(await blob.arrayBuffer());
  }

  /* Cifra e guarda as fotos de uma visita. Devolve quantos arquivos não puderam ser lidos. */
  async function guardarFotos(visitaId, arquivos, progresso) {
    let falhas = 0;
    ocupado++;
    try {
      for (let i = 0; i < arquivos.length; i++) {
        progresso(`Guardando fotos… ${i + 1}/${arquivos.length}`);
        let img;
        try { img = await carregarImagem(arquivos[i]); } catch (e) { falhas++; continue; }
        const id = novoId();
        await gravarFoto(id, await reduzir(img, 1600, 0.85), await reduzir(img, 400, 0.8));
        ind.fotos.push({ id, visita: visitaId, legenda: '' });
      }
      if (arquivos.length > falhas) await salvar();
    } finally { ocupado--; }
    return falhas;
  }

  const avisoFalhas = (n) => (n ? `${plural(n, 'arquivo não pôde', 'arquivos não puderam')} ser lido${n > 1 ? 's' : ''} como imagem.` : '');

  /* ---------- cadastro: lugar novo ou nova visita a um lugar existente ---------- */
  let posicionando = false;
  let posicao = null;
  let marcadorNovo = null;
  let lugarDoForm = null; // quando preenchido, o formulário registra uma nova visita a este lugar

  $('#f-pais').append(el('option', { value: '', text: '— clique no mapa ou escolha —' }));
  for (const [cod, nome] of paisesOrdenados) $('#f-pais').append(el('option', { value: cod, text: nome }));

  function abrirForm(lugar = null) {
    lugarDoForm = lugar;
    $('#vista-form').reset();
    $('#f-previa').replaceChildren();
    $('#f-erro').hidden = true;
    $('#f-sugestao').hidden = true;
    posicao = null;
    $('#form-titulo').textContent = lugar ? `Nova visita a ${lugar.nome}` : 'Nova viagem';
    $('#campos-lugar').hidden = !!lugar;
    $('#campos-visita').hidden = false;
    preencherTipos($('#f-tipo'));
    $('#passo-posicao').classList.remove('ok');
    $('#posicao-texto').textContent = 'para posicionar o alfinete.';
    atualizarListaViagens();
    $('#vista-lista').hidden = true;
    $('#vista-form').hidden = false;
    posicionando = !lugar;
    $('#mapa').classList.toggle('posicionando', posicionando);
    (lugar ? $('#f-chegada') : $('#f-nome')).focus();
  }

  function fecharForm() {
    posicionando = false;
    lugarDoForm = null;
    $('#mapa').classList.remove('posicionando');
    if (marcadorNovo) { marcadorNovo.remove(); marcadorNovo = null; }
    $('#vista-form').hidden = true;
    $('#vista-lista').hidden = false;
  }

  mapa.on('click', (ev) => {
    if (movendo) { movendo.marcador.setLatLng(ev.latlng.wrap()); return; }
    if (!posicionando) return;
    definirPosicao(ev.latlng.wrap());
    $('#f-coord').value = '';
  });

  /* Coloca o alfinete do cadastro num ponto (clique no mapa, coordenadas digitadas ou GPS da foto). */
  function definirPosicao(ponto, origem = '') {
    posicao = L.latLng(ponto.lat, ponto.lng);
    if (marcadorNovo) marcadorNovo.remove();
    marcadorNovo = L.marker(posicao, { interactive: false, icon: iconeNovo() }).addTo(mapa);
    const cod = paisEm(posicao.lat, posicao.lng);
    if (cod) $('#f-pais').value = cod;
    $('#passo-posicao').classList.add('ok');
    $('#posicao-texto').textContent = `${origem}${cod ? `Alfinete em ${nomePais(cod)}.` : 'Alfinete fora de um país: escolha o país abaixo.'} Clique no mapa para ajustar.`;
    if (origem) mapa.flyTo(posicao, Math.max(mapa.getZoom(), 9), { duration: 0.8 });
  }

  /* Aceita "-23.4336, -45.0838" e também vírgula decimal ("-23,4336; -45,0838"). */
  function lerCoordenadas(textoCoord) {
    const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(textoCoord);
    if (!m) return null;
    const lat = Number(m[1].replace(',', '.')), lng = Number(m[2].replace(',', '.'));
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  }
  $('#f-coord').addEventListener('change', (ev) => {
    if (!ev.target.value.trim()) return;
    const ponto = lerCoordenadas(ev.target.value);
    $('#f-erro').textContent = ponto ? '' : 'Coordenadas inválidas. Use latitude e longitude, como em -23.4336, -45.0838.';
    $('#f-erro').hidden = !!ponto;
    if (ponto) definirPosicao(ponto, 'Posição pelas coordenadas. ');
  });

  /* Lê data e GPS das fotos escolhidas e sugere datas e posição (sem sobrescrever o que já foi preenchido). */
  async function sugerirPelasFotos(arquivos) {
    const sugestao = $('#f-sugestao');
    sugestao.hidden = true;
    const datas = [];
    let gps = null;
    for (const arquivo of arquivos.slice(0, 60)) {
      const info = lerExif(new Uint8Array(await arquivo.arrayBuffer()));
      if (info.data) datas.push(info.data);
      if (!gps && info.lat !== undefined) gps = info;
    }
    if ($('#vista-form').hidden) return; // o formulário foi fechado enquanto as fotos eram lidas
    const partes = [];
    if (datas.length && !$('#f-chegada').value && !$('#f-partida').value) {
      datas.sort();
      $('#f-chegada').value = datas[0];
      $('#f-partida').value = datas.at(-1);
      partes.push('datas preenchidas pela data das fotos');
    }
    if (gps && posicionando && !posicao) {
      definirPosicao(gps, 'Posição pelo GPS da foto. ');
      partes.push('alfinete posicionado pelo GPS da foto');
    }
    if (partes.length) {
      sugestao.textContent = `Sugestão: ${partes.join(' e ')}. Confira antes de salvar.`;
      sugestao.hidden = false;
    }
  }

  $('#f-desejo').addEventListener('change', (ev) => { $('#campos-visita').hidden = ev.target.checked; });

  $('#f-fotos').addEventListener('change', (ev) => {
    sugerirPelasFotos([...ev.target.files]).catch(() => {});
    const previa = $('#f-previa');
    previa.querySelectorAll('img').forEach((i) => URL.revokeObjectURL(i.src));
    previa.replaceChildren(...[...ev.target.files].map((a) => {
      const img = el('img', { src: URL.createObjectURL(a), alt: a.name });
      // Formatos que o navegador não mostra (HEIC) ganham uma etiqueta no lugar da prévia.
      img.addEventListener('error', () => img.replaceWith(el('span', { class: 'sem-previa', title: a.name, text: (a.name.split('.').pop() || 'foto').toUpperCase().slice(0, 5) })));
      return img;
    }));
  });

  $('#vista-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nome = $('#f-nome').value.trim();
    const chegada = $('#f-chegada').value, partida = $('#f-partida').value;
    let erro = '';
    if (!lugarDoForm) {
      if (!posicao) erro = 'Clique no mapa para posicionar o alfinete.';
      else if (!nome) erro = 'Informe o nome do lugar.';
      else if (!$('#f-pais').value) erro = 'Escolha o país.';
    }
    const desejo = !lugarDoForm && $('#f-desejo').checked;
    if (!erro && !desejo) {
      if (!chegada || !partida) erro = 'Informe as datas de chegada e de partida.';
      else if (partida < chegada) erro = 'A partida não pode ser antes da chegada.';
    }
    $('#f-erro').textContent = erro;
    $('#f-erro').hidden = !erro;
    if (erro) return;

    const botao = $('#f-salvar');
    botao.disabled = true;
    try {
      const lugar = lugarDoForm || {
        id: novoId(), nome, tipo: $('#f-tipo').value, pais: $('#f-pais').value, lat: posicao.lat, lng: posicao.lng,
      };
      if (!lugarDoForm) ind.lugares.push(lugar);
      if (desejo) {
        // Lista de desejos: o lugar entra sem visita; a primeira visita registrada o torna "visitado".
        await salvar();
        fecharForm();
        atualizar();
        abrirAlbum(lugar.id);
        return;
      }

      const visita = { id: novoId(), lugar: lugar.id, viagem: idDaViagem($('#f-viagem').value), chegada, partida, titulo: $('#f-titulo').value.trim(), nota: $('#f-nota').value.trim() };
      ind.visitas.push(visita);
      await salvar();

      const falhas = await guardarFotos(visita.id, [...$('#f-fotos').files], (t) => { botao.textContent = t; });
      fecharForm();
      atualizar();
      abrirAlbum(lugar.id, avisoFalhas(falhas));
    } catch (e) {
      $('#f-erro').textContent = `Não foi possível salvar: ${e.message}`;
      $('#f-erro').hidden = false;
    } finally {
      botao.disabled = false;
      botao.textContent = 'Salvar';
    }
  });

  $('#btn-nova').addEventListener('click', () => abrirForm());
  $('#f-cancelar').addEventListener('click', fecharForm);

  /* ---------- busca de cidades (lista do GeoNames, guardada no app; nada é consultado na internet) ---------- */
  const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let cidades = null;
  let cargaCidades = null;

  /* A lista tem cerca de 3 MB; só é carregada na primeira vez que a busca é usada. */
  function carregarCidades() {
    cargaCidades = cargaCidades || new Promise((ok, falha) => {
      const s = el('script', { src: 'dados/cidades.js' });
      s.onload = () => {
        const { estados, lista } = window.CIDADES;
        cidades = { estados, lista, chaves: lista.map((c) => semAcento(c[5] ? `${c[0]}|${c[5]}` : c[0])) };
        ok();
      };
      s.onerror = () => { cargaCidades = null; falha(new Error('A lista de cidades não pôde ser carregada.')); };
      document.head.append(s);
    });
    return cargaCidades;
  }

  /* Até 8 cidades. Ordem: nome que começa com o texto, depois outro nome da cidade ("Londres") que começa
     com o texto, depois nome que contém o texto; dentro de cada grupo, as mais populosas primeiro. */
  function buscarCidades(texto) {
    const alvo = semAcento(texto.trim());
    if (alvo.length < 2) return [];
    const grupos = [[], [], []];
    for (let i = 0; i < cidades.chaves.length && grupos[0].length < 8; i++) {
      const chave = cidades.chaves[i];
      const fimDoNome = chave.indexOf('|');
      const p = chave.indexOf(alvo);
      if (p < 0) continue;
      const item = cidades.lista[i];
      if (p === 0) grupos[0].push({ item });
      else if (fimDoNome < 0 || p < fimDoNome) { if (grupos[2].length < 8) grupos[2].push({ item }); }
      else {
        const q = chave.indexOf(`|${alvo}`);
        if (q >= 0 && grupos[1].length < 8) {
          // Entre grafias iguais, prefere a acentuada ("Florença" em vez de "Florenca").
          const iguais = item[5].split('|').filter((a) => semAcento(a).startsWith(alvo));
          const apelido = iguais.find((a) => semAcento(a) === semAcento(iguais[0]) && semAcento(a) !== a.toLowerCase()) || iguais[0];
          grupos[1].push({ item, apelido });
        }
      }
    }
    return grupos.flat().slice(0, 8);
  }

  /* Lugares do próprio usuário que combinam com o texto: pelo nome, país, viagem, título, anotação ou legenda. */
  function buscarMeusLugares(texto) {
    const alvo = semAcento(texto.trim());
    if (alvo.length < 2) return [];
    const trecho = (t) => (t.length > 60 ? `${t.slice(0, 57)}…` : t);
    const achados = [];
    for (const l of ind.lugares) {
      const visitas = visitasDe(l.id);
      const nome = semAcento(l.nome);
      let ordem = nome.startsWith(alvo) ? 0 : nome.includes(alvo) ? 1 : 2, motivo = '';
      if (ordem === 2) {
        const campos = [
          ['', nomePais(l.pais)],
          ...visitas.flatMap((v) => [['viagem', viagemDe(v)?.nome], ['visita', v.titulo], ['anotação', v.nota]]),
          ...fotosDoLugar(l.id).map((f) => ['legenda', f.legenda]),
        ];
        const achou = campos.find(([, t]) => t && semAcento(t).includes(alvo));
        if (!achou) continue;
        motivo = achou[0] ? `${achou[0]}: ${trecho(achou[1])}` : '';
      }
      achados.push({ lugar: l, ordem, motivo });
    }
    return achados.sort((a, b) => a.ordem - b.ordem || a.lugar.nome.localeCompare(b.lugar.nome, 'pt')).slice(0, 6);
  }

  function escolherResultado(r) {
    if (!r.lugar) { escolherCidade(r); return; }
    $('#busca-resultados').hidden = true;
    $('#busca-texto').value = r.lugar.nome;
    irAoLugar(r.lugar);
  }

  function escolherCidade({ item: [nome, , , lat, lng], apelido }) {
    nome = apelido || nome;
    $('#busca-resultados').hidden = true;
    $('#busca-texto').value = nome;
    if (posicionando) {
      definirPosicao({ lat, lng }, 'Posição pela busca. ');
      if (!$('#f-nome').value.trim()) $('#f-nome').value = nome;
      $('#f-coord').value = '';
    } else {
      mapa.flyTo([lat, lng], 10, { duration: 0.9 });
    }
  }

  let resultadosDaBusca = [];
  async function atualizarBusca() {
    const caixa = $('#busca-resultados');
    const texto = $('#busca-texto').value;
    // Durante o cadastro a busca serve para posicionar o alfinete: só cidades.
    const meus = posicionando ? [] : buscarMeusLugares(texto);
    let doMapa = [];
    try { await carregarCidades(); } catch (e) { if (!meus.length) { avisar(e.message); return; } }
    if (texto !== $('#busca-texto').value) return; // o usuário continuou digitando
    if (cidades) doMapa = buscarCidades(texto);
    resultadosDaBusca = [...meus, ...doMapa];
    const titulo = (t) => el('li', { class: 'grupo-busca', text: t });
    caixa.replaceChildren(
      ...(meus.length ? [titulo('Seus lugares')] : []),
      ...meus.map((r) => el('li', {}, el('button', { type: 'button', onclick: () => escolherResultado(r) },
        el('strong', { text: `${tipoDe(r.lugar).emoji} ${r.lugar.nome}` }),
        el('span', { text: r.motivo || nomePais(r.lugar.pais) })))),
      ...(meus.length && doMapa.length ? [titulo('Cidades')] : []),
      ...doMapa.map((c) => el('li', {}, el('button', { type: 'button', onclick: () => escolherCidade(c) },
        el('strong', { text: c.apelido ? `${c.apelido} (${c.item[0]})` : c.item[0] }),
        el('span', { text: [cidades.estados[c.item[1]], nomePais(c.item[2])].filter(Boolean).join(', ') })))));
    if (!resultadosDaBusca.length && texto.trim().length >= 2) caixa.append(el('li', { class: 'vazio', text: 'Nada encontrado. Lugares pequenos: clique no mapa ou use coordenadas.' }));
    caixa.hidden = !caixa.children.length;
  }
  $('#busca-texto').addEventListener('input', atualizarBusca);
  $('#busca-texto').addEventListener('focus', () => { carregarCidades().catch(() => {}); });
  $('#busca-texto').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && resultadosDaBusca.length) { ev.preventDefault(); escolherResultado(resultadosDaBusca[0]); }
    if (ev.key === 'Escape') { ev.stopPropagation(); $('#busca-resultados').hidden = true; ev.target.blur(); }
  });
  document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('#busca')) $('#busca-resultados').hidden = true; });

  /* ---------- bases de dados: lembrete semestral e revisão depois de uma atualização ---------- */
  const VERSAO = window.VERSAO_DADOS || null;
  const diasDesde = (iso) => Math.floor((Date.now() - Date.parse(iso)) / 864e5);

  /* A cada seis meses o app lembra de rodar o atualizador (ele próprio nunca acessa a internet). */
  function lembrarAtualizacao() {
    return; // DEMONSTRAÇÃO: o atualizador de dados (atualizar-dados.bat) só existe na versão completa.
    if (!VERSAO || diasDesde(VERSAO.verificado) < 183) return;
    let adiado = null;
    try { adiado = localStorage.getItem('memorial-lembrete-adiado'); } catch (e) { /* sem localStorage */ }
    if (adiado && diasDesde(adiado) < 30) return;
    $('#lembrete-texto').textContent = `Os dados de países e cidades foram verificados pela última vez em ${dataBR(VERSAO.verificado)}. `
      + 'Para checar mudanças de nomes e fronteiras, feche o app e rode o arquivo atualizar-dados.bat.';
    $('#lembrete').hidden = false;
  }
  $('#lembrete-adiar').addEventListener('click', () => {
    try { localStorage.setItem('memorial-lembrete-adiado', hoje()); } catch (e) { /* sem localStorage */ }
    $('#lembrete').hidden = true;
  });

  /* Lembrete de backup: com viagens cadastradas e sem backup há 30 dias (ou nunca), o painel avisa. */
  const DIAS_BACKUP = 30;
  function lembrarBackup() {
    const ultimo = ind.preferencias.ultimoBackup;
    let adiado = null;
    try { adiado = localStorage.getItem('memorial-backup-adiado'); } catch (e) { /* sem localStorage */ }
    const precisa = ind.visitas.length > 0 && (!ultimo || diasDesde(ultimo) >= DIAS_BACKUP) && !(adiado && diasDesde(adiado) < 7);
    $('#lembrete-backup').hidden = !precisa;
    if (!precisa) return;
    $('#lembrete-backup-texto').textContent = ultimo
      ? `O último backup foi feito há ${diasDesde(ultimo)} dias (${dataBR(ultimo)}). O que você cadastrou depois disso só existe neste computador.`
      : 'Você ainda não fez nenhum backup. Se este computador falhar, as viagens e fotos guardadas aqui se perdem.';
  }
  $('#lembrete-backup-fazer').addEventListener('click', () => $('#btn-config').click());
  $('#lembrete-backup-adiar').addEventListener('click', () => {
    try { localStorage.setItem('memorial-backup-adiado', hoje()); } catch (e) { /* sem localStorage */ }
    $('#lembrete-backup').hidden = true;
  });

  /* Depois que o mapa é atualizado, confere se algum lugar passou a cair em outro país e pede a decisão. */
  function conferirMapa() {
    if (!VERSAO || ind.preferencias.mapaConferido === VERSAO.base) return;
    const primeiraVez = !ind.preferencias.mapaConferido;
    ind.preferencias.mapaConferido = VERSAO.base;
    const divergentes = primeiraVez ? [] : ind.lugares.map((l) => ({ l, novo: paisEm(l.lat, l.lng) })).filter((x) => x.novo && x.novo !== x.l.pais);
    if (!divergentes.length) { salvar().catch(() => {}); return; }

    const linhas = divergentes.map(({ l, novo }) => {
      const caixa = el('input', { type: 'checkbox', checked: true });
      return { l, novo, caixa, no: el('label', { class: 'marcar' }, caixa, el('span', { text: `${l.nome}: de ${nomePais(l.pais)} para ${nomePais(novo)}` })) };
    });
    $('#revisao-lista').replaceChildren(...linhas.map((x) => x.no));
    const concluir = async (aplicar) => {
      if (aplicar) for (const x of linhas) if (x.caixa.checked) x.l.pais = x.novo;
      $('#revisao').hidden = true;
      await salvar().catch(() => {});
      atualizar();
    };
    $('#revisao-aplicar').onclick = () => concluir(true);
    $('#revisao-manter').onclick = () => concluir(false);
    $('#revisao').hidden = false;
  }

  /* ---------- detalhes do mapa: divisas de estados e cidades (sem internet) e ruas (OpenStreetMap) ---------- */
  const ZOOM_DIVISAS = 4;   // a partir daqui aparecem as divisas de estados
  const ZOOM_CIDADES = 4.5; // a partir daqui aparecem os nomes de cidades
  const ZOOM_MAX_RUAS = 18;
  for (const [nome, z] of [['divisas', 410], ['cidades', 450]]) {
    const painel = mapa.createPane(nome);
    painel.style.zIndex = z;
    painel.style.pointerEvents = 'none'; // não atrapalham o clique nos países nem nos alfinetes
  }
  const camadaCidades = L.layerGroup().addTo(mapa);
  let camadaDivisas = null, cargaDivisas = null;

  function carregarDivisas() {
    cargaDivisas = cargaDivisas || new Promise((ok, falha) => {
      const s = el('script', { src: 'dados/estados.js' });
      s.onload = () => {
        camadaDivisas = L.polyline(window.ESTADOS.map((linha) => linha.map(([lng, lat]) => [lat, lng])), {
          pane: 'divisas', renderer: L.canvas({ pane: 'divisas' }), interactive: false, weight: 0.8, dashArray: '3 3', color: tinta.fronteira,
        });
        ok();
      };
      s.onerror = () => { cargaDivisas = null; falha(); };
      document.head.append(s);
    });
    return cargaDivisas;
  }

  /* Quantas cidades (das mais populosas para as menores) podem aparecer em cada zoom. */
  const limiteDeCidades = (z) => (z < 5.5 ? 80 : z < 6.5 ? 400 : z < 7.5 ? 1500 : z < 8.5 ? 5000 : z < 9.5 ? 15000 : z < 10.5 ? 40000 : Infinity);

  function desenharCidades() {
    camadaCidades.clearLayers();
    if (ruas || !cidades || mapa.getZoom() < ZOOM_CIDADES) return;
    const area = mapa.getBounds().pad(0.05);
    const limite = Math.min(cidades.lista.length, limiteDeCidades(mapa.getZoom()));
    // Um nome só entra se não encostar em outro já escrito (as maiores primeiro) nem nos alfinetes do usuário.
    const alfinetes = ind.lugares.map((l) => mapa.latLngToContainerPoint([l.lat, l.lng]));
    const postos = [];
    // O nome fica à direita do ponto; o alfinete ocupa uns 30 x 36 px acima do ponto dele.
    const livre = (p) => !postos.some((o) => Math.abs(o.x - p.x) < 115 && Math.abs(o.y - p.y) < 20)
      && !alfinetes.some((a) => p.x > a.x - 130 && p.x < a.x + 22 && p.y > a.y - 46 && p.y < a.y + 14);
    let n = 0;
    for (let i = 0; i < limite && n < 70; i++) {
      const [nome, , , lat, lng] = cidades.lista[i];
      if (!area.contains([lat, lng])) continue;
      const p = mapa.latLngToContainerPoint([lat, lng]);
      if (!livre(p)) continue;
      postos.push(p);
      n++;
      L.marker([lat, lng], {
        pane: 'cidades', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'cidade-mapa', iconSize: [0, 0], html: el('span', { text: nome }) }),
      }).addTo(camadaCidades);
    }
  }

  function desenharDetalhes() {
    const z = mapa.getZoom();
    if (!ruas && z >= ZOOM_DIVISAS) {
      carregarDivisas().then(() => {
        if (ruas || mapa.getZoom() < ZOOM_DIVISAS) return;
        camadaDivisas.setStyle({ color: tinta.fronteira });
        camadaDivisas.addTo(mapa);
      }).catch(() => {});
    } else if (camadaDivisas) camadaDivisas.remove();
    if (!ruas && z >= ZOOM_CIDADES && !cidades) carregarCidades().then(desenharCidades).catch(() => {});
    else desenharCidades();
  }
  mapa.on('moveend', desenharDetalhes);
  // Se a área do mapa mudar de tamanho sem a janela mudar, o Leaflet precisa ser avisado.
  new ResizeObserver(() => mapa.invalidateSize({ pan: false })).observe($('#mapa'));

  /* Ruas (OpenStreetMap): o único recurso que usa a internet. Vêm ligadas por padrão, a pedido do usuário;
     o botão desliga e a escolha fica guardada. Sem internet, o app volta sozinho ao mapa próprio. */
  function ligarRuas() {
    let carregou = false;
    const camada = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, referrerPolicy: 'origin',
      attribution: 'Ruas: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    });
    camada.on('tileload', () => { carregou = true; });
    camada.on('tileerror', () => {
      if (carregou || ruas !== camada) return;
      // Só nesta sessão: a preferência continua "com ruas".
      if (regioesDeRuas.length) {
        const zoom = mapa.getZoom();
        desligarRuas();
        ligarGuardadas();
        if (zoom > 14) mapa.setZoom(Math.min(zoom, ZOOM_MAX_GUARDADAS));
        alternarRuas(true, false);
        avisar('Sem internet: o mapa está mostrando as ruas guardadas neste computador, só nas regiões que você baixou.');
        return;
      }
      alternarRuas(false, false);
      avisar('Sem internet: as ruas não puderam ser carregadas, então o mapa está sem elas. Use "Mostrar ruas" para tentar de novo.');
    });
    ruas = camada.addTo(mapa);
    mapa.setMaxZoom(ZOOM_MAX_RUAS);
  }

  /* Ruas guardadas (baixadas por baixar-ruas.bat): desenhadas pelo próprio app, por cima do mapa próprio,
     só nas regiões baixadas. Entram quando não há internet ou quando o usuário escolhe nunca pedir ao OpenStreetMap. */
  const ZOOM_MAX_GUARDADAS = 17;
  const painelGuardadas = mapa.createPane('ruas-guardadas');
  painelGuardadas.style.zIndex = 405; // acima dos países, abaixo das divisas, nomes de cidades e alfinetes
  painelGuardadas.style.pointerEvents = 'none';
  let regioesDeRuas = [];
  let guardadas = null;
  function ligarGuardadas() {
    guardadas = criarCamadaDeRuas(regioesDeRuas).addTo(mapa);
    mapa.setMaxZoom(ZOOM_MAX_GUARDADAS);
  }
  const comRuas = () => !!(ruas || guardadas);

  function desligarRuas() {
    if (ruas) { ruas.remove(); ruas = null; }
    if (guardadas) { guardadas.remove(); guardadas = null; }
    mapa.setMaxZoom(14);
    if (mapa.getZoom() > 14) mapa.setZoom(14);
  }
  function alternarRuas(ligar, gravar = true) {
    if (ligar !== comRuas()) {
      if (!ligar) desligarRuas();
      else if (ind.preferencias.soRuasGuardadas && regioesDeRuas.length) ligarGuardadas();
      else ligarRuas();
    }
    $('#btn-ruas').textContent = comRuas() ? '🗺️ Ocultar ruas' : '🛣️ Mostrar ruas';
    $('#btn-ruas').setAttribute('aria-pressed', String(comRuas()));
    camadaPaises.setStyle(estiloPais);
    desenharDetalhes();
    desenharAlfinetes();
    if (gravar && ind.preferencias.ruas !== ligar) { ind.preferencias.ruas = ligar; salvar().catch(() => {}); }
  }
  $('#btn-ruas').addEventListener('click', () => alternarRuas(!comRuas()));

  /* ---------- álbum (um lugar, dividido por visita), edição e visor ---------- */
  let albumId = null;
  let visorIndice = 0;
  let fotoNoVisor = null;
  let visitaEmEdicao = null;
  const lugarDoAlbum = () => ind.lugares.find((l) => l.id === albumId);

  /* Seleção de várias fotos no álbum (para mover de uma vez). null = modo normal. */
  let selecao = null;
  function desenharSelecao() {
    const barra = $('#album-selecao');
    barra.hidden = !selecao;
    $('#album-selecionar').textContent = selecao ? 'Cancelar seleção' : 'Selecionar fotos';
    $('#album-selecionar').hidden = !albumId || !fotosDoLugar(albumId).length;
    $('#album-apresentar').hidden = $('#album-selecionar').hidden || !!selecao;
    if (!selecao) return;
    $('#selecao-conta').textContent = selecao.size ? plural(selecao.size, 'foto selecionada', 'fotos selecionadas') : 'Clique nas fotos para selecionar';
    const destinos = [...ind.visitas].sort((a, b) => b.chegada.localeCompare(a.chegada));
    $('#selecao-mover').replaceChildren(el('option', { value: '', text: 'Mover para a visita…' }),
      ...destinos.map((v) => el('option', { value: v.id, text: `${ind.lugares.find((l) => l.id === v.lugar)?.nome || '?'} · ${v.titulo ? `${v.titulo} · ` : ''}${dataBR(v.chegada)}` })));
    $('#selecao-mover').disabled = !selecao.size;
  }
  $('#album-selecionar').addEventListener('click', () => { selecao = selecao ? null : new Set(); desenharAlbum(); });
  $('#selecao-todas').addEventListener('click', () => {
    const todas = fotosDoLugar(albumId);
    selecao = new Set(selecao.size === todas.length ? [] : todas.map((f) => f.id));
    desenharAlbum();
  });
  $('#selecao-mover').addEventListener('change', async (ev) => {
    const destino = ind.visitas.find((v) => v.id === ev.target.value);
    const lugar = lugarDoAlbum();
    if (!destino || !lugar || !selecao?.size) return;
    const movidas = ind.fotos.filter((f) => selecao.has(f.id) && f.visita !== destino.id);
    for (const f of movidas) f.visita = destino.id;
    if (destino.lugar !== lugar.id && selecao.has(lugar.capa)) delete lugar.capa;
    selecao = null;
    await salvar().catch(() => {});
    $('#album-status').textContent = movidas.length
      ? `${plural(movidas.length, 'foto movida', 'fotos movidas')} para ${ind.lugares.find((l) => l.id === destino.lugar)?.nome || '?'} (${dataBR(destino.chegada)}).`
      : 'As fotos selecionadas já estavam nessa visita.';
    desenharAlbum(); atualizar();
  });

  function miniatura(foto, indice, lugar) {
    const img = el('img', { alt: foto.legenda || `Foto ${indice + 1}` });
    urlDaFoto(foto.id, 'm').then((u) => { img.src = u; }).catch(() => { img.alt = 'Foto indisponível'; });
    if (selecao) {
      const marcada = selecao.has(foto.id);
      return el('figure', { class: marcada ? 'miniatura marcada' : 'miniatura' },
        el('button', {
          class: 'abrir marcar-foto', type: 'button', 'aria-pressed': String(marcada), 'aria-label': `Selecionar foto ${indice + 1}`,
          onclick: () => { if (marcada) selecao.delete(foto.id); else selecao.add(foto.id); desenharAlbum(); },
        }, img, el('span', { class: 'marca', text: marcada ? '✓' : '' })),
        foto.legenda && el('figcaption', { text: foto.legenda }));
    }
    return el('figure', { class: 'miniatura' },
      el('button', { class: 'abrir', type: 'button', 'aria-label': `Abrir foto ${indice + 1}`, onclick: () => abrirVisor(indice) }, img),
      capaDe(lugar)?.id === foto.id && el('span', { class: 'selo-capa', title: 'Capa do lugar', text: '★' }),
      el('button', {
        class: 'tirar', type: 'button', title: 'Remover foto', 'aria-label': `Remover foto ${indice + 1}`, text: '×',
        onclick: async () => {
          ind.fotos.splice(ind.fotos.indexOf(foto), 1);
          if (lugar.capa === foto.id) delete lugar.capa;
          await salvar();
          await apagarFoto(foto.id).catch(() => {});
          desenharAlbum(); atualizar();
        },
      }),
      foto.legenda && el('figcaption', { text: foto.legenda }));
  }

  /* Formulário que troca datas, viagem e anotação de uma visita. */
  function formVisita(v) {
    const erro = el('p', { class: 'erro', role: 'alert', hidden: true });
    const chegada = el('input', { type: 'date', value: v.chegada });
    const partida = el('input', { type: 'date', value: v.partida });
    const viagem = el('input', { type: 'text', list: 'lista-viagens', value: viagemDe(v)?.nome || '', placeholder: 'Ex.: Europa 2023', autocomplete: 'off' });
    const titulo = el('input', { type: 'text', maxlength: 80, value: v.titulo || '', placeholder: 'Ex.: Passagem pelo aeroporto', autocomplete: 'off' });
    const nota = el('textarea', { rows: 2 });
    nota.value = v.nota || '';
    return el('form', {
      class: 'edicao', novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        const problema = !chegada.value || !partida.value ? 'Informe as datas de chegada e de partida.'
          : partida.value < chegada.value ? 'A partida não pode ser antes da chegada.' : '';
        erro.textContent = problema; erro.hidden = !problema;
        if (problema) return;
        Object.assign(v, { chegada: chegada.value, partida: partida.value, viagem: idDaViagem(viagem.value), titulo: titulo.value.trim(), nota: nota.value.trim() });
        limparViagens();
        visitaEmEdicao = null;
        await salvar().catch(() => {});
        desenharAlbum(); atualizar();
      },
    },
    el('label', {}, 'Título da visita (opcional)', titulo),
    el('div', { class: 'duas' }, el('label', {}, 'Chegada', chegada), el('label', {}, 'Partida', partida)),
    el('label', {}, 'Faz parte da viagem (opcional)', viagem),
    el('label', {}, 'Anotação (opcional)', nota),
    erro,
    el('div', { class: 'acoes-edicao' },
      el('button', { class: 'botao primario', type: 'submit', text: 'Salvar' }),
      el('button', { class: 'botao', type: 'button', text: 'Cancelar', onclick: () => { visitaEmEdicao = null; desenharAlbum(); } })));
  }

  function desenharAlbum() {
    const lugar = lugarDoAlbum();
    if (!lugar) return;
    const visitas = visitasDe(lugar.id);
    const tipo = tipoDe(lugar);
    $('#album-titulo').textContent = lugar.nome;
    $('#album-meta').textContent = `${tipo.emoji} ${tipo.nome} · ${nomePais(lugar.pais)}${visitas.length > 1 ? ` · ${visitas.length} visitas` : ''}`;
    atualizarListaViagens();

    desenharSelecao();
    const caixa = $('#album-visitas');
    const rolagem = caixa.scrollTop;
    caixa.replaceChildren();
    queueMicrotask(() => { caixa.scrollTop = rolagem; });
    if (!visitas.length) {
      $('#album-meta').textContent += ' · Lista de desejos';
      caixa.append(el('p', { class: 'vazio desejo-texto', text: 'Este lugar está na sua lista de desejos. Quando você for, use "Registrar nova visita" para guardar as datas e as fotos.' }));
    }
    let indice = 0;
    for (const v of visitas) {
      const d = dias(v.chegada, v.partida);
      const periodo = v.chegada === v.partida ? dataBR(v.chegada) : `${dataBR(v.chegada)} a ${dataBR(v.partida)}`;
      const viagem = viagemDe(v);
      const fotos = fotosDaVisita(v.id);
      const grade = el('div', { class: 'grade' },
        ...(fotos.length ? fotos.map((f) => miniatura(f, indice++, lugar)) : [el('p', { class: 'vazio', text: 'Ainda não há fotos desta visita.' })]));
      if (visitaEmEdicao === v.id) {
        caixa.append(el('section', { class: 'visita' }, formVisita(v), grade));
        continue;
      }
      const mais = el('input', {
        type: 'file', accept: 'image/*,.heic,.heif', multiple: true, hidden: true,
        onchange: async (ev) => {
          const arquivos = [...ev.target.files];
          ev.target.value = '';
          const falhas = await guardarFotos(v.id, arquivos, (t) => { $('#album-status').textContent = t; }).catch(() => 0);
          $('#album-status').textContent = avisoFalhas(falhas);
          desenharAlbum(); atualizar();
        },
      });
      const excluir = visitas.length > 1 && el('button', { class: 'botao discreto perigo', type: 'button', text: 'Excluir visita' });
      if (excluir) comConfirmacao(excluir, async () => { await excluirVisitas([v]); desenharAlbum(); atualizar(); });

      caixa.append(el('section', { class: 'visita' },
        el('div', { class: 'visita-topo' },
          el('div', {},
            el('h3', { text: v.titulo || periodo }),
            el('p', { class: 'sub', text: `${v.titulo ? `${periodo} · ` : ''}${plural(d, 'dia', 'dias')}${viagem ? ` · Viagem: ${viagem.nome}` : ''}` })),
          el('label', { class: 'botao', text: '+ Adicionar fotos' }, mais),
          el('button', { class: 'botao', type: 'button', text: 'Editar', onclick: () => { visitaEmEdicao = v.id; desenharAlbum(); } }),
          excluir),
        v.nota && el('p', { class: 'nota', text: v.nota }),
        grade));
    }
  }

  function abrirAlbum(id, aviso = '') {
    if (!ind.lugares.some((l) => l.id === id)) return;
    albumId = id;
    visitaEmEdicao = null;
    desarmarExcluir();
    $('#lugar-form').hidden = true;
    $('#album-status').textContent = aviso;
    desenharAlbum();
    $('#album').hidden = false;
    $('#album-fechar').focus();
  }
  function fecharAlbum() { $('#album').hidden = true; albumId = null; selecao = null; }

  async function excluirVisitas(visitas) {
    const idsVisitas = new Set(visitas.map((v) => v.id));
    const fotos = ind.fotos.filter((f) => idsVisitas.has(f.visita));
    ind.fotos = ind.fotos.filter((f) => !idsVisitas.has(f.visita));
    ind.visitas = ind.visitas.filter((v) => !idsVisitas.has(v.id));
    limparViagens();
    await salvar();
    for (const f of fotos) await apagarFoto(f.id).catch(() => {});
  }

  /* ----- editar o lugar (nome, tipo, país) ----- */
  for (const [cod, nome] of paisesOrdenados) $('#l-pais').append(el('option', { value: cod, text: nome }));

  $('#album-editar').addEventListener('click', () => {
    const lugar = lugarDoAlbum();
    const form = $('#lugar-form');
    form.hidden = !form.hidden;
    if (form.hidden || !lugar) return;
    $('#l-nome').value = lugar.nome; preencherTipos($('#l-tipo'), tipoDe(lugar).id); $('#l-pais').value = lugar.pais;
    $('#l-erro').hidden = true;
    $('#l-nome').focus();
  });
  $('#l-cancelar').addEventListener('click', () => { $('#lugar-form').hidden = true; });
  $('#lugar-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const lugar = lugarDoAlbum();
    const nome = $('#l-nome').value.trim();
    $('#l-erro').textContent = nome ? '' : 'Informe o nome do lugar.';
    $('#l-erro').hidden = !!nome;
    if (!nome || !lugar) return;
    Object.assign(lugar, { nome, tipo: $('#l-tipo').value, pais: $('#l-pais').value });
    $('#lugar-form').hidden = true;
    await salvar().catch(() => {});
    desenharAlbum(); atualizar();
  });

  /* ----- mover o alfinete: arrastar no mapa (ou clicar no ponto novo) ----- */
  function iniciarMover(lugar) {
    fecharAlbum();
    movendo = {
      lugar,
      marcador: L.marker([lugar.lat, lugar.lng], { draggable: true, autoPan: true, zIndexOffset: 1000, icon: iconeNovo() }).addTo(mapa),
    };
    $('#mover-texto').textContent = `Arraste o alfinete de ${lugar.nome} até o lugar certo, ou clique no ponto novo no mapa.`;
    $('#vista-lista').hidden = true;
    $('#vista-mover').hidden = false;
    $('#mapa').classList.add('posicionando');
    desenharAlfinetes();
    mapa.flyTo([lugar.lat, lugar.lng], Math.max(mapa.getZoom(), 6), { duration: 0.7 });
  }
  async function encerrarMover(gravar) {
    if (!movendo) return;
    const { lugar, marcador } = movendo;
    if (gravar) {
      const p = marcador.getLatLng().wrap();
      lugar.lat = p.lat; lugar.lng = p.lng;
      const cod = paisEm(p.lat, p.lng);
      if (cod) lugar.pais = cod;
    }
    marcador.remove();
    movendo = null;
    $('#mapa').classList.remove('posicionando');
    $('#vista-mover').hidden = true;
    $('#vista-lista').hidden = false;
    if (gravar) await salvar().catch(() => {});
    atualizar();
    abrirAlbum(lugar.id);
  }
  $('#l-mover').addEventListener('click', () => { const lugar = lugarDoAlbum(); if (lugar) iniciarMover(lugar); });
  $('#mover-concluir').addEventListener('click', () => encerrarMover(true));
  $('#mover-cancelar').addEventListener('click', () => encerrarMover(false));

  /* ----- visor: foto ampliada, legenda, capa e mudança de visita ----- */
  function abrirVisor(i) {
    const lista = fotosDoLugar(albumId);
    if (!lista.length) { fecharVisor(); return; }
    visorIndice = ((i % lista.length) + lista.length) % lista.length;
    const foto = fotoNoVisor = lista[visorIndice];
    const ehCapa = capaDe(lugarDoAlbum())?.id === foto.id;
    $('#visor-conta').textContent = `${visorIndice + 1} / ${lista.length}`;
    $('#visor-legenda').value = foto.legenda || '';
    $('#visor-capa').textContent = ehCapa ? '★ Capa do lugar' : '☆ Usar como capa';
    $('#visor-capa').disabled = ehCapa;
    const destinos = ind.visitas.filter((v) => v.id !== foto.visita).sort((a, b) => b.chegada.localeCompare(a.chegada));
    $('#visor-mover').replaceChildren(el('option', { value: '', text: 'Mover para outra visita…' }),
      ...destinos.map((v) => el('option', { value: v.id, text: `${ind.lugares.find((l) => l.id === v.lugar)?.nome || '?'} · ${dataBR(v.chegada)}` })));
    $('#visor-mover').hidden = !destinos.length;
    $('#visor-img').removeAttribute('src');
    $('#visor').hidden = false;
    urlDaFoto(foto.id, 'g').then((u) => { if (fotoNoVisor === foto) $('#visor-img').src = u; }).catch(() => avisar('Não foi possível abrir esta foto.'));
  }
  const fecharVisor = () => { $('#visor').hidden = true; fotoNoVisor = null; $('#visor-img').removeAttribute('src'); };

  $('#visor-legenda').addEventListener('change', async (ev) => {
    if (!fotoNoVisor) return;
    fotoNoVisor.legenda = ev.target.value.trim();
    await salvar().catch(() => {});
    desenharAlbum();
  });
  $('#visor-capa').addEventListener('click', async () => {
    const lugar = lugarDoAlbum();
    if (!fotoNoVisor || !lugar) return;
    lugar.capa = fotoNoVisor.id;
    await salvar().catch(() => {});
    abrirVisor(visorIndice); desenharAlbum(); atualizar();
  });
  $('#visor-mover').addEventListener('change', async (ev) => {
    const lugar = lugarDoAlbum();
    if (!fotoNoVisor || !ev.target.value) return;
    fotoNoVisor.visita = ev.target.value;
    if (lugar && lugar.capa === fotoNoVisor.id && !fotosDoLugar(lugar.id).includes(fotoNoVisor)) delete lugar.capa;
    await salvar().catch(() => {});
    desenharAlbum(); atualizar();
    abrirVisor(Math.min(visorIndice, Math.max(0, fotosDoLugar(albumId).length - 1)));
  });

  $('#album-fechar').addEventListener('click', fecharAlbum);
  $('#album').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) fecharAlbum(); });
  $('#visor-fechar').addEventListener('click', fecharVisor);
  $('#visor').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) fecharVisor(); });
  $('#visor-ant').addEventListener('click', () => abrirVisor(visorIndice - 1));
  $('#visor-prox').addEventListener('click', () => abrirVisor(visorIndice + 1));

  $('#album-nova-visita').addEventListener('click', () => {
    const lugar = lugarDoAlbum();
    fecharAlbum();
    if (lugar) abrirForm(lugar);
  });

  const desarmarExcluir = comConfirmacao($('#album-excluir'), async () => {
    const id = albumId;
    ind.lugares = ind.lugares.filter((l) => l.id !== id);
    await excluirVisitas(visitasDe(id));
    fecharAlbum();
    atualizar();
  });

  /* ---------- apresentação: as fotos de um lugar ou de uma viagem, uma a uma, em tela cheia ---------- */
  const SEGUNDOS_POR_FOTO = 4;
  let ap = null; // { itens: [{ foto, lugar, visita }], i, timer }

  function mostrarSlide(i) {
    const n = ap.itens.length;
    ap.i = ((i % n) + n) % n;
    const item = ap.itens[ap.i];
    $('#ap-conta').textContent = `${ap.i + 1} / ${n}`;
    $('#ap-texto').textContent = [item.lugar.nome, dataBR(item.visita.chegada), item.foto.legenda].filter(Boolean).join(' · ');
    urlDaFoto(item.foto.id, 'g').then((u) => { if (ap && ap.itens[ap.i] === item) $('#ap-img').src = u; }).catch(() => {});
    if (n > 1) urlDaFoto(ap.itens[(ap.i + 1) % n].foto.id, 'g').catch(() => {}); // já deixa a próxima pronta
  }
  function tocarApresentacao(ligar) {
    clearInterval(ap.timer);
    ap.timer = !ligar ? null : setInterval(() => {
      // Chegou à última: para ali (uma apresentação sem fim impediria o bloqueio automático para sempre).
      if (ap.i >= ap.itens.length - 1) { tocarApresentacao(false); return; }
      reiniciarRelogio();
      mostrarSlide(ap.i + 1);
    }, SEGUNDOS_POR_FOTO * 1000);
    $('#ap-tocar').textContent = ligar ? '⏸ Pausar' : '▶ Tocar';
  }
  const passarSlide = (passo) => { mostrarSlide(ap.i + passo); if (ap.timer) tocarApresentacao(true); };

  function abrirApresentacao(visitas) {
    const itens = [...visitas].sort((a, b) => a.chegada.localeCompare(b.chegada)).flatMap((visita) => {
      const lugar = ind.lugares.find((l) => l.id === visita.lugar);
      return lugar ? fotosDaVisita(visita.id).map((foto) => ({ foto, lugar, visita })) : [];
    });
    if (!itens.length) { avisar('Não há fotos para apresentar.'); return; }
    ap = { itens, i: 0, timer: null };
    $('#ap-img').removeAttribute('src');
    $('#apresentacao').hidden = false;
    try { $('#apresentacao').requestFullscreen?.().catch(() => {}); } catch (e) { /* sem tela cheia: segue na janela */ }
    mostrarSlide(0);
    tocarApresentacao(itens.length > 1);
    $('#ap-tocar').hidden = itens.length < 2;
    $('#ap-tocar').focus();
  }
  function fecharApresentacao() {
    if (!ap) return;
    clearInterval(ap.timer);
    ap = null;
    $('#apresentacao').hidden = true;
    $('#ap-img').removeAttribute('src');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  // Sair da tela cheia (Esc) encerra a apresentação.
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) fecharApresentacao(); });
  $('#ap-fechar').addEventListener('click', fecharApresentacao);
  $('#ap-ant').addEventListener('click', () => passarSlide(-1));
  $('#ap-prox').addEventListener('click', () => passarSlide(1));
  $('#ap-tocar').addEventListener('click', () => {
    if (!ap.timer && ap.i >= ap.itens.length - 1) mostrarSlide(0); // no fim, "Tocar" recomeça
    tocarApresentacao(!ap.timer);
  });
  $('#album-apresentar').addEventListener('click', () => { if (albumId) abrirApresentacao(visitasDe(albumId)); });

  /* ---------- imagem do mapa: o que está na tela (países, alfinetes e nomes), num arquivo PNG ---------- */
  function salvarImagemDoMapa() {
    const tamanho = mapa.getSize();
    const k = Math.min(3, Math.max(1.5, 2400 / tamanho.x)); // imagem com uns 2400 px de largura
    const W = Math.round(tamanho.x * k), H = Math.round(tamanho.y * k), rodape = Math.round(30 * k);
    const tela = el('canvas', { width: W, height: H + rodape });
    const x = tela.getContext('2d');
    const z = mapa.getZoom(), origem = mapa.getPixelBounds().min, mundo = 256 * 2 ** z;
    const ponto = (lat, lng) => { const p = mapa.project([lat, lng], z); return [(p.x - origem.x) * k, (p.y - origem.y) * k]; };
    // O mapa pode mostrar o mundo repetido para os lados: desenha as cópias que aparecem.
    const copias = [-2, -1, 0, 1, 2].map((n) => n * mundo * k).filter((d) => d + (mundo - origem.x) * k > 0 && d - origem.x * k < W);
    const cor = { mar: css('--mar'), terra: css('--terra'), fronteira: css('--fronteira'), painel: css('--painel'), tinta: css('--tinta'), tinta2: css('--tinta-2') };

    x.fillStyle = cor.mar; x.fillRect(0, 0, W, H);
    x.save();
    x.beginPath(); x.rect(0, 0, W, H); x.clip();
    x.lineJoin = 'round';
    for (const f of PAISES.features) {
      const cod = f.properties.cod, g = f.geometry;
      const aneis = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat().map((anel) => anel.map(([lng, lat]) => ponto(lat, lng)));
      for (const d of copias) {
        x.beginPath();
        for (const anel of aneis) { anel.forEach(([px, py], i) => (i ? x.lineTo(px + d, py) : x.moveTo(px + d, py))); x.closePath(); }
        x.fillStyle = visitados.has(cod) ? ind.preferencias.corPaises : cor.terra;
        x.fill('evenodd');
        const desejo = !visitados.has(cod) && desejados.has(cod);
        x.setLineDash(desejo ? [5 * k, 4 * k] : []);
        x.strokeStyle = desejo ? ind.preferencias.corPaises : visitados.has(cod) ? cor.painel : cor.fronteira;
        x.lineWidth = (desejo ? 1.6 : 0.8) * k;
        x.stroke();
      }
    }
    x.setLineDash([]);

    // Alfinetes: os mesmos que estão no mapa (respeitando o filtro de tipos e a linha do tempo).
    const lugares = ind.lugares.filter((l) => !tiposOcultos.has(tipoDe(l).id) && !(tempo.ativo && !visitasAtivas(l.id).length))
      .map((l) => ({ l, p: ponto(l.lat, l.lng) })).flatMap(({ l, p }) => copias.map((d) => ({ l, px: p[0] + d, py: p[1] })))
      .filter(({ px, py }) => px > 0 && px < W && py > 0 && py < H);
    for (const { l, px, py } of lugares) {
      const visitado = visitasDe(l.id).length > 0;
      x.beginPath(); x.arc(px, py, 5.5 * k, 0, Math.PI * 2);
      x.fillStyle = visitado ? tipoDe(l).cor : cor.painel; x.fill();
      x.lineWidth = 2 * k; x.strokeStyle = visitado ? '#ffffff' : tipoDe(l).cor; x.stroke();
    }
    // Nomes: só os que cabem sem encostar em outro nome.
    x.font = `600 ${12 * k}px "Segoe UI", system-ui, sans-serif`;
    x.textBaseline = 'middle'; x.lineWidth = 3.5 * k; x.strokeStyle = cor.painel; x.fillStyle = cor.tinta;
    const ocupados = [];
    for (const { l, px, py } of lugares) {
      const largura = x.measureText(l.nome).width, caixa = { x0: px + 9 * k, x1: px + 9 * k + largura, y0: py - 8 * k, y1: py + 8 * k };
      if (caixa.x1 > W || ocupados.some((o) => caixa.x0 < o.x1 && caixa.x1 > o.x0 && caixa.y0 < o.y1 && caixa.y1 > o.y0)) continue;
      ocupados.push(caixa);
      x.strokeText(l.nome, caixa.x0, py); x.fillText(l.nome, caixa.x0, py);
    }
    x.restore();

    x.fillStyle = cor.painel; x.fillRect(0, H, W, rodape);
    x.textBaseline = 'middle';
    x.fillStyle = cor.tinta; x.font = `600 ${15 * k}px Georgia, "Times New Roman", serif`;
    x.fillText('Memorial de Viagens', 12 * k, H + rodape / 2);
    const esquerda = 12 * k + x.measureText('Memorial de Viagens').width;
    x.font = `${12 * k}px "Segoe UI", system-ui, sans-serif`; x.fillStyle = cor.tinta2;
    x.fillText(`   ${plural(visitados.size, 'país', 'países')} · ${plural(new Set(ind.visitas.filter(noPeriodo).map((v) => v.lugar)).size, 'lugar', 'lugares')}${tempo.ativo ? ` · ${$('#tempo-rotulo').textContent.toLowerCase()}` : ''}`, esquerda, H + rodape / 2);
    x.textAlign = 'right'; x.font = `${10 * k}px "Segoe UI", system-ui, sans-serif`;
    x.fillText('Fronteiras: Natural Earth', W - 12 * k, H + rodape / 2);

    tela.toBlob((blob) => {
      if (!blob) { avisar('Não foi possível gerar a imagem.'); return; }
      baixar(blob, `memorial-mapa-${hoje()}.png`);
      avisar('Imagem do mapa salva na pasta de downloads. Ela mostra os seus lugares: envie só a quem você quer que veja.');
    }, 'image/png');
  }
  $('#btn-imagem').addEventListener('click', salvarImagemDoMapa);

  document.addEventListener('keydown', (ev) => {
    const digitando = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName);
    if (ap) {
      if (ev.key === 'Escape') fecharApresentacao();
      else if (ev.key === 'ArrowLeft') passarSlide(-1);
      else if (ev.key === 'ArrowRight') passarSlide(1);
      else if (ev.key === ' ' && ev.target.tagName !== 'BUTTON') { ev.preventDefault(); $('#ap-tocar').click(); }
    } else if (!$('#reiniciar').hidden) {
      if (ev.key === 'Escape') fecharReiniciar();
    } else if (!$('#config').hidden) {
      if (ev.key === 'Escape') config.fechar();
    } else if (!$('#tipos').hidden) {
      if (ev.key === 'Escape') fecharTipos();
    } else if (!$('#visor').hidden) {
      if (ev.key === 'Escape') fecharVisor();
      else if (digitando) return;
      else if (ev.key === 'ArrowLeft') abrirVisor(visorIndice - 1);
      else if (ev.key === 'ArrowRight') abrirVisor(visorIndice + 1);
    } else if (!$('#album').hidden) {
      if (ev.key === 'Escape') fecharAlbum();
    } else if (movendo && ev.key === 'Escape') encerrarMover(false);
    else if (!$('#vista-form').hidden && ev.key === 'Escape') fecharForm();
  });

  /* ---------- aparência ---------- */
  const rotuloModo = () => { $('#btn-modo').textContent = raiz.dataset.modo === 'escuro' ? '☀️ Modo claro' : '🌙 Modo noturno'; };
  $('#btn-modo').addEventListener('click', () => {
    raiz.dataset.modo = raiz.dataset.modo === 'escuro' ? 'claro' : 'escuro';
    try { localStorage.setItem('memorial-modo', raiz.dataset.modo); } catch (e) { /* sem localStorage */ }
    rotuloModo();
    atualizar();
    if (guardadas) guardadas.redraw(); // as ruas guardadas têm cores próprias para cada modo
  });
  rotuloModo();

  function marcarCor() {
    const cor = ind.preferencias.corPaises;
    document.querySelectorAll('#amostras button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cor === cor)));
    $('#cor-livre').value = cor;
  }
  function escolherCor(cor, gravar = true) {
    ind.preferencias.corPaises = cor;
    marcarCor();
    atualizar();
    if (gravar) salvar().catch(() => {});
  }
  for (const [nome, cor] of CORES_PAISES) {
    $('#amostras').append(el('button', { type: 'button', title: nome, 'aria-label': nome, 'data-cor': cor, style: `--c:${cor}`, onclick: () => escolherCor(cor) }));
  }
  $('#amostras').append(el('input', {
    id: 'cor-livre', type: 'color', title: 'Outra cor', 'aria-label': 'Escolher outra cor',
    oninput: (ev) => escolherCor(ev.target.value, false),   // enquanto arrasta, só mostra
    onchange: (ev) => escolherCor(ev.target.value),          // ao soltar, grava
  }));
  marcarCor();

  /* ---------- bloqueio e recomeço ---------- */
  // Recarregar a página descarta a chave da memória e volta à tela de senha.
  const bloquear = () => location.reload();
  $('#btn-bloquear').addEventListener('click', bloquear);
  let relogio = null;
  const reiniciarRelogio = () => {
    clearTimeout(relogio);
    relogio = setTimeout(() => (ocupado ? reiniciarRelogio() : bloquear()), (ind.preferencias.minutosBloqueio || MINUTOS_BLOQUEIO) * 60000);
  };
  for (const evento of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(evento, reiniciarRelogio, { passive: true });
  reiniciarRelogio();

  const config = iniciarConfig({
    ind, salvar, nomePais,
    mudouBloqueio: reiniciarRelogio,
    fezBackup: lembrarBackup,
    regioesDeRuas: () => regioesDeRuas,
    // Mudou a escolha entre OpenStreetMap e ruas guardadas: religa as ruas do jeito novo.
    mudouRuas: () => { if (comRuas()) { const zoom = mapa.getZoom(); desligarRuas(); alternarRuas(true, false); if (zoom > 14) mapa.setZoom(Math.min(zoom, mapa.getMaxZoom())); } },
    ocupar: async (promessa) => { ocupado++; try { return await promessa; } finally { ocupado--; } },
  });

  $('#btn-limpar').addEventListener('click', () => abrirReiniciar(
    `Serão apagados ${plural(ind.lugares.length, 'lugar', 'lugares')} e ${plural(ind.fotos.length, 'foto', 'fotos')} guardados neste app, junto com a senha atual.`));

  /* ---------- início ---------- */
  mapa.fitBounds(REGIOES[0].limites);
  document.querySelector('#regioes button').classList.add('ativo');
  atualizar();
  carregarRegioes().then((regioes) => {
    regioesDeRuas = regioes;
    if (ind.preferencias.ruas !== false) alternarRuas(true, false);
  });
  lembrarAtualizacao();
  lembrarBackup();
  conferirMapa();
}

await entrar();
try {
  await carregarIndice();
  $('#app').hidden = false;
  iniciarApp();
} catch (e) {
  $('#app').hidden = true;
  $('#entrada').hidden = false;
  $('#entrada-cartao').replaceChildren(
    el('h2', { text: 'Não foi possível abrir seus dados' }),
    el('p', { text: e.message }),
    el('button', { class: 'botao', type: 'button', text: 'Tentar de novo', onclick: () => location.reload() }));
}
