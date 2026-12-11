/* Ruas guardadas no computador (baixadas por baixar-ruas.bat), desenhadas aqui mesmo, sem internet.

   O servidor local entrega pedaços de mapa vetorial (formato MVT, dados do OpenStreetMap via Protomaps).
   Este arquivo lê o formato e desenha cada pedaço num canvas: terra, água, áreas verdes, prédios, ruas e
   nomes de ruas. Fora das regiões baixadas ele não desenha nada (aparece o mapa próprio do app). */

const L = window.L;
const LADO = 512;       // cada quadro da tela usa um pedaço de mapa do zoom anterior (mais nítido e com menos pedidos)
const MAX_MEMORIA = 80; // pedaços decodificados guardados na memória

export async function carregarRegioes() {
  return []; // DEMONSTRAÇÃO: sem servidor local, não há regiões de ruas baixadas.
  try {
    const resposta = await fetch('ruas/indice.json');
    return resposta.ok ? await resposta.json() : [];
  } catch (e) { return []; }
}

/* ---------- leitura do formato MVT (protobuf) ---------- */
function ler(bytes) {
  let p = 0;
  const varint = () => {
    let v = 0, s = 1, b;
    do { b = bytes[p++]; v += (b & 0x7f) * s; s *= 128; } while (b >= 0x80);
    return v;
  };
  const fim = bytes.length;
  return {
    varint,
    campo() { // devolve [número do campo, valor] ou null no fim; valor é número ou Uint8Array
      if (p >= fim) return null;
      const chave = varint(), tipo = chave & 7;
      if (tipo === 0) return [chave >> 3, varint()];
      if (tipo === 2) { const n = varint(); const v = bytes.subarray(p, p + n); p += n; return [chave >> 3, v]; }
      const n = tipo === 5 ? 4 : 8; const v = bytes.subarray(p, p + n); p += n; return [chave >> 3, v];
    },
    fim: () => p >= fim,
  };
}

const texto = new TextDecoder();
function lerValor(bytes) {
  const r = ler(bytes);
  const c = r.campo();
  if (!c) return null;
  const [n, v] = c;
  if (n === 1) return texto.decode(v);
  if (n === 2) return new DataView(v.buffer, v.byteOffset, 4).getFloat32(0, true);
  if (n === 3) return new DataView(v.buffer, v.byteOffset, 8).getFloat64(0, true);
  if (n === 6) return v % 2 ? -(v + 1) / 2 : v / 2;
  if (n === 7) return !!v;
  return v;
}

/* Geometria: lista de traços; cada traço é um Float32Array [x0, y0, x1, y1, ...] em unidades do pedaço. */
function lerGeometria(bytes) {
  const r = ler(bytes);
  const tracos = [];
  let x = 0, y = 0, atual = null;
  while (!r.fim()) {
    const c = r.varint(), comando = c & 7, vezes = c >> 3;
    if (comando === 7) continue; // fechar: o desenho fecha os polígonos por conta própria
    for (let i = 0; i < vezes; i++) {
      const dx = r.varint(), dy = r.varint();
      x += dx % 2 ? -(dx + 1) / 2 : dx / 2;
      y += dy % 2 ? -(dy + 1) / 2 : dy / 2;
      if (comando === 1) { atual = [x, y]; tracos.push(atual); } else atual.push(x, y);
    }
  }
  return tracos;
}

const CAMADAS = new Set(['earth', 'water', 'landuse', 'roads', 'buildings', 'boundaries', 'places', 'pois']);
const COM_PONTOS = new Set(['places', 'pois']); // nessas camadas interessam os pontos (nomes de bairros e de lugares)
const CHAVES = new Set(['kind', 'kind_detail', 'name', 'sort_rank', 'ref', 'min_zoom']);

function lerPedaco(bytes) {
  const camadas = {};
  const r = ler(bytes);
  for (let c = r.campo(); c; c = r.campo()) {
    if (c[0] !== 3) continue;
    const rc = ler(c[1]);
    let nome = '', extensao = 4096;
    const chaves = [], valores = [], brutas = [];
    for (let f = rc.campo(); f; f = rc.campo()) {
      if (f[0] === 1) nome = texto.decode(f[1]);
      else if (f[0] === 2) brutas.push(f[1]);
      else if (f[0] === 3) chaves.push(texto.decode(f[1]));
      else if (f[0] === 4) valores.push(f[1]); // decodificado só se for usado
      else if (f[0] === 5) extensao = f[1];
    }
    if (!CAMADAS.has(nome)) continue;
    const prontos = new Map();
    const valor = (i) => { if (!prontos.has(i)) prontos.set(i, lerValor(valores[i])); return prontos.get(i); };
    const feicoes = [];
    for (const bruta of brutas) {
      const rf = ler(bruta);
      const feicao = { tipo: 0, p: {}, g: null };
      for (let f = rf.campo(); f; f = rf.campo()) {
        if (f[0] === 2) {
          const rt = ler(f[1]);
          while (!rt.fim()) { const k = chaves[rt.varint()], v = rt.varint(); if (CHAVES.has(k)) feicao.p[k] = valor(v); }
        } else if (f[0] === 3) feicao.tipo = f[1];
        else if (f[0] === 4) feicao.g = f[1];
      }
      if (feicao.g && (feicao.tipo > 1 || COM_PONTOS.has(nome))) { feicao.g = lerGeometria(feicao.g); feicoes.push(feicao); }
    }
    camadas[nome] = { extensao, feicoes };
  }
  return camadas;
}

/* ---------- aparência ---------- */
const PALETAS = {
  claro: {
    terra: '#f4f3ef', agua: '#b5d0e4', verde: '#d6e7cd', mata: '#c6dcbc', areia: '#f2e8c4', servico: '#ebe7e2', pista: '#dcdce4',
    predio: '#dedad3', divisa: '#a497b3', trilho: '#a8a8a8',
    rodovia: '#f3b06a', rodoviaBorda: '#cf8c44', principal: '#fbdc8f', principalBorda: '#d6b461',
    rua: '#ffffff', ruaBorda: '#cdc8bf', caminho: '#b3a28f', texto: '#3a3a3a', halo: '#ffffff', bairro: '#7a7468',
  },
  escuro: {
    terra: '#242424', agua: '#101d29', verde: '#202d23', mata: '#1c2a20', areia: '#35301f', servico: '#2a2927', pista: '#33333a',
    predio: '#303030', divisa: '#6d6380', trilho: '#555555',
    rodovia: '#8f5f2c', rodoviaBorda: '#5e3d1a', principal: '#6e5c30', principalBorda: '#43381d',
    rua: '#414141', ruaBorda: '#181818', caminho: '#6a5f52', texto: '#dddddd', halo: '#161616', bairro: '#a39d92',
  },
};
const VERDES = new Set(['park', 'grass', 'garden', 'meadow', 'golf_course', 'pitch', 'recreation_ground', 'playground', 'cemetery', 'dog_park', 'grassland', 'farmland', 'orchard', 'scrub', 'wetland', 'zoo', 'camp_site']);
const MATAS = new Set(['wood', 'forest', 'nature_reserve', 'national_park', 'protected_area']);
const AREIAS = new Set(['beach', 'sand']);
const SERVICOS = new Set(['industrial', 'commercial', 'hospital', 'school', 'university', 'college', 'kindergarten', 'military', 'railway', 'pedestrian', 'pier']);
const PISTAS = new Set(['aerodrome', 'runway', 'taxiway']);
// Nomes de pontos. As cidades já vêm da lista do app; daqui entram bairros, vilas e lugares de passeio.
const BAIRROS = new Set(['neighbourhood', 'macrohood']);
const VILAS = new Set(['village', 'hamlet', 'isolated_dwelling', 'locality']);
const LUGARES = new Set(['beach', 'attraction', 'peak', 'bay', 'park', 'protected_area', 'national_park', 'nature_reserve', 'museum', 'viewpoint',
  'waterfall', 'island', 'zoo', 'theme_park', 'stadium', 'aerodrome', 'bus_station', 'train_station', 'ferry_terminal', 'hospital', 'university', 'place_of_worship', 'marina']);

/* Classe de desenho de uma rua: [ordem, largura no zoom 14, cor, cor da borda, zoom mínimo do nome]. */
function classeDaRua(p, cor) {
  const d = p.kind_detail || '';
  if (p.kind === 'highway') return [5, d.endsWith('_link') ? 2.6 : 4.6, cor.rodovia, cor.rodoviaBorda, 12];
  if (p.kind === 'major_road') {
    if (d.startsWith('trunk') || d.startsWith('primary')) return [4, d.endsWith('_link') ? 2.2 : 3.8, cor.principal, cor.principalBorda, 12];
    return [3, d.endsWith('_link') ? 1.8 : 2.8, cor.rua, cor.ruaBorda, 13];
  }
  if (p.kind === 'minor_road') return [2, d === 'service' ? 0.9 : 1.7, cor.rua, cor.ruaBorda, 15];
  if (p.kind === 'aeroway') return [1, d === 'runway' ? 6 : 1.5, cor.pista, null, 99];
  if (p.kind === 'rail') return [1, 0.9, cor.trilho, null, 99];
  if (p.kind === 'ferry') return [0, 0.8, cor.agua, null, 99];
  return [0, 0.7, cor.caminho, null, 16]; // caminhos, ciclovias, calçadas
}

function tracar(x, tracos, fechar) {
  x.beginPath();
  for (const t of tracos) {
    x.moveTo(t[0], t[1]);
    for (let i = 2; i < t.length; i += 2) x.lineTo(t[i], t[i + 1]);
    if (fechar) x.closePath();
  }
}

/* Nome ao longo da rua: no meio do traço, inclinado como ele, se couber inteiro e sem encostar em outro nome. */
const encosta = (postos, n) => postos.some((o) => (Math.abs(o.cx - n.cx) < o.rx + n.rx && Math.abs(o.cy - n.cy) < o.ry + n.ry)
  || (o.nome === n.nome && Math.hypot(o.cx - n.cx, o.cy - n.cy) < 300));

/* Nomes de pontos (bairros, praias, atrações): na horizontal, se couberem inteiros no quadro e sem encostar em outro. */
function escreverPontos(x, pontos, postos, cor, lado) {
  x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 3; x.strokeStyle = cor.halo;
  for (const p of pontos) {
    x.font = p.bairro ? '600 10.5px "Segoe UI", system-ui, sans-serif' : 'italic 11px "Segoe UI", system-ui, sans-serif';
    const nome = p.bairro ? p.nome.toUpperCase() : p.nome;
    const largura = x.measureText(nome).width;
    // Bairro: nome centrado no ponto. Lugar: bolinha no ponto e nome à direita.
    const novo = { cx: p.bairro ? p.x : p.x + 7 + largura / 2, cy: p.y, rx: largura / 2 + 5, ry: 8, nome };
    if (novo.cx - novo.rx < 0 || novo.cx + novo.rx > lado || p.x < 4 || novo.cy - novo.ry < 0 || novo.cy + novo.ry > lado) continue;
    if (encosta(postos, novo)) continue;
    postos.push(novo);
    x.textAlign = p.bairro ? 'center' : 'left';
    x.fillStyle = p.bairro ? cor.bairro : cor.texto;
    const tx = p.bairro ? p.x : p.x + 7;
    x.strokeText(nome, tx, p.y); x.fillText(nome, tx, p.y);
    if (!p.bairro) { x.beginPath(); x.arc(p.x, p.y, 2.5, 0, Math.PI * 2); x.fillStyle = cor.caminho; x.fill(); x.lineWidth = 1; x.stroke(); x.lineWidth = 3; }
  }
}

function escreverNomes(x, candidatos, escala, cor, lado, postos) {
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  candidatos.sort((a, b) => b.ordem - a.ordem || b.comprimento - a.comprimento);
  for (const c of candidatos) {
    x.font = `${c.ordem >= 3 ? '600 ' : ''}${c.ordem >= 3 ? 12 : 11}px "Segoe UI", system-ui, sans-serif`;
    const largura = x.measureText(c.nome).width;
    if (largura + 16 > c.comprimento) continue;
    // Percorre o traço até os pontos a meia largura do nome antes e depois do meio.
    const alvoA = c.comprimento / 2 - largura / 2, alvoB = c.comprimento / 2 + largura / 2;
    let andado = 0, a = null, b = null;
    const t = c.traco;
    for (let i = 2; i < t.length && !b; i += 2) {
      const x0 = t[i - 2] * escala.k + escala.dx, y0 = t[i - 1] * escala.k + escala.dy, x1 = t[i] * escala.k + escala.dx, y1 = t[i + 1] * escala.k + escala.dy;
      const trecho = Math.hypot(x1 - x0, y1 - y0);
      for (const [alvo, guardar] of [[alvoA, (pt) => { a = a || pt; }], [alvoB, (pt) => { b = b || pt; }]]) {
        if (alvo >= andado && alvo <= andado + trecho && trecho > 0) { const f = (alvo - andado) / trecho; guardar([x0 + (x1 - x0) * f, y0 + (y1 - y0) * f]); }
      }
      andado += trecho;
    }
    if (!a || !b) continue;
    const corda = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (corda < largura * 0.92) continue; // curva demais para um nome reto
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, raio = largura / 2 + 4;
    if (cx - raio < 0 || cy - raio < 0 || cx + raio > lado || cy + raio > lado) continue; // cortaria na borda do quadro
    const novo = { cx, cy, rx: raio, ry: raio, nome: c.nome };
    if (encosta(postos, novo)) continue;
    postos.push(novo);
    let angulo = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (angulo > Math.PI / 2 || angulo < -Math.PI / 2) angulo += Math.PI;
    x.save();
    x.translate(cx, cy); x.rotate(angulo);
    x.lineWidth = 3; x.strokeStyle = cor.halo; x.fillStyle = cor.texto;
    x.strokeText(c.nome, 0, 0); x.fillText(c.nome, 0, 0);
    x.restore();
  }
}

/* Desenha um pedaço no canvas. `z` é o zoom do mapa; `recorte` diz que parte do pedaço ocupa o quadro. */
function desenhar(x, camadas, z, recorte, cor) {
  const extensao = (camadas.earth || camadas.water || camadas.roads || { extensao: 4096 }).extensao;
  const k = LADO * recorte.vezes / extensao, dx = -recorte.x * LADO, dy = -recorte.y * LADO;
  const engrossa = Math.min(8, Math.max(0.35, 1.55 ** (z - 14)));
  x.lineJoin = 'round'; x.lineCap = 'round';

  const preencher = (feicoes, corDe) => {
    for (const f of feicoes) {
      if (f.tipo !== 3) continue;
      const c = corDe(f.p);
      if (!c) continue;
      x.fillStyle = c;
      tracar(x, f.g, true);
      x.fill('evenodd');
    }
  };

  x.save();
  x.translate(dx, dy); x.scale(k, k);
  if (camadas.earth) preencher(camadas.earth.feicoes, () => cor.terra);
  if (camadas.landuse) {
    const areas = [...camadas.landuse.feicoes].sort((a, b) => (a.p.sort_rank || 0) - (b.p.sort_rank || 0));
    preencher(areas, (p) => (MATAS.has(p.kind) ? cor.mata : VERDES.has(p.kind) ? cor.verde : AREIAS.has(p.kind) ? cor.areia : PISTAS.has(p.kind) ? cor.pista : SERVICOS.has(p.kind) ? cor.servico : null));
  }
  if (camadas.water) {
    preencher(camadas.water.feicoes, () => cor.agua);
    x.strokeStyle = cor.agua;
    for (const f of camadas.water.feicoes) {
      if (f.tipo !== 2) continue;
      x.lineWidth = Math.max(0.8, 1.4 * engrossa) / k;
      tracar(x, f.g, false); x.stroke();
    }
  }
  if (camadas.buildings && z >= 15) preencher(camadas.buildings.feicoes, () => cor.predio);
  if (camadas.boundaries) {
    x.strokeStyle = cor.divisa; x.lineWidth = 1.2 / k; x.setLineDash([6 / k, 4 / k]);
    for (const f of camadas.boundaries.feicoes) { tracar(x, f.g, false); x.stroke(); }
    x.setLineDash([]);
  }

  const nomes = [];
  if (camadas.roads) {
    const ruas = camadas.roads.feicoes.filter((f) => f.tipo === 2).map((f) => ({ f, classe: classeDaRua(f.p, cor) }))
      .sort((a, b) => a.classe[0] - b.classe[0]);
    for (const borda of [true, false]) {
      for (const { f, classe: [ordem, base, miolo, corBorda] } of ruas) {
        if (borda && (!corBorda || z < 13)) continue;
        const largura = Math.max(ordem >= 3 ? 1 : 0.5, base * engrossa);
        x.strokeStyle = borda ? corBorda : miolo;
        x.lineWidth = (borda ? largura + 2 : largura) / k;
        if (!borda && ordem === 0) x.setLineDash([4 / k, 3 / k]);
        tracar(x, f.g, false); x.stroke();
        if (!borda && ordem === 0) x.setLineDash([]);
      }
    }
    for (const { f, classe: [ordem, , , , zoomNome] } of ruas) {
      if (!f.p.name || z < zoomNome) continue;
      for (const t of f.g) {
        let comprimento = 0;
        for (let i = 2; i < t.length; i += 2) comprimento += Math.hypot(t[i] - t[i - 2], t[i + 1] - t[i - 1]);
        nomes.push({ nome: f.p.name, ordem, traco: t, comprimento: comprimento * k });
      }
    }
  }
  x.restore();

  // Nomes, por prioridade: bairros, ruas e, por último, lugares (praias, atrações, morros).
  const pontos = (camada, serve) => (camadas[camada] ? camadas[camada].feicoes : [])
    .filter((f) => f.tipo === 1 && f.p.name && (f.p.min_zoom || 0) <= z && serve(f.p))
    .map((f) => ({ nome: f.p.name, x: f.g[0][0] * k + dx, y: f.g[0][1] * k + dy, ordem: f.p.min_zoom || 0 }))
    .sort((a, b) => a.ordem - b.ordem);
  const postos = [];
  if (z >= 13) escreverPontos(x, pontos('places', (p) => BAIRROS.has(p.kind) || VILAS.has(p.kind_detail)).map((p) => ({ ...p, bairro: true })), postos, cor, LADO);
  escreverNomes(x, nomes, { k, dx, dy }, cor, LADO, postos);
  if (z >= 14) escreverPontos(x, pontos('pois', (p) => LUGARES.has(p.kind)), postos, cor, LADO);
}

/* ---------- camada do Leaflet ---------- */
export function criarCamadaDeRuas(regioes) {
  const memoria = new Map(); // "z/x/y" -> Promise<camadas | null>
  const zoomDe = (regiao) => regiao.zoom;
  const lngDe = (x, n) => x / n * 360 - 180;
  const latDe = (y, n) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
  const mercator = (lat) => -Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));

  function pedaco(z, x, y) {
    const chave = `${z}/${x}/${y}`;
    if (memoria.has(chave)) { const p = memoria.get(chave); memoria.delete(chave); memoria.set(chave, p); return p; }
    const promessa = fetch(`ruas/${chave}`).then(async (r) => (r.status === 200 ? lerPedaco(new Uint8Array(await r.arrayBuffer())) : null));
    promessa.catch(() => memoria.delete(chave));
    memoria.set(chave, promessa);
    if (memoria.size > MAX_MEMORIA) memoria.delete(memoria.keys().next().value);
    return promessa;
  }

  const Camada = L.GridLayer.extend({
    createTile(coords, pronto) {
      const nitidez = Math.min(2, window.devicePixelRatio || 1);
      const canvas = L.DomUtil.create('canvas', 'leaflet-tile');
      canvas.width = canvas.height = LADO * nitidez;
      // Com quadros de 512 px, o quadro (z, x, y) corresponde ao pedaço de mapa (z - 1, x, y).
      const zd = coords.z - 1, n = 2 ** zd;
      const x = ((coords.x % n) + n) % n, y = coords.y;
      const caixa = { oeste: lngDe(x, n), leste: lngDe(x + 1, n), norte: latDe(y, n), sul: latDe(y + 1, n) };
      const servem = zd < 0 || y < 0 || y >= n ? [] : regioes.filter((r) => r.oeste < caixa.leste && r.leste > caixa.oeste && r.sul < caixa.norte && r.norte > caixa.sul);
      if (!servem.length) { setTimeout(() => pronto(null, canvas)); return canvas; }
      // Além do zoom guardado, amplia o pedaço mais detalhado que existe.
      const zp = Math.min(zd, Math.max(...servem.map(zoomDe))), salto = zd - zp, vezes = 2 ** salto;
      pedaco(zp, x >> salto, y >> salto).then((camadas) => {
        if (camadas) {
          const ctx = canvas.getContext('2d');
          ctx.scale(nitidez, nitidez);
          // Recorta nas regiões baixadas: os pedaços de zoom baixo cobrem bem mais que elas.
          const px = (lng) => (lng - caixa.oeste) / (caixa.leste - caixa.oeste) * LADO;
          const py = (lat) => (mercator(lat) - mercator(caixa.norte)) / (mercator(caixa.sul) - mercator(caixa.norte)) * LADO;
          ctx.beginPath();
          for (const r of servem) ctx.rect(px(r.oeste), py(r.norte), px(r.leste) - px(r.oeste), py(r.sul) - py(r.norte));
          ctx.clip();
          desenhar(ctx, camadas, coords.z, { vezes, x: x - ((x >> salto) << salto), y: y - ((y >> salto) << salto) }, PALETAS[document.documentElement.dataset.modo === 'escuro' ? 'escuro' : 'claro']);
        }
        pronto(null, canvas);
      }).catch((e) => pronto(e, canvas));
      return canvas;
    },
  });
  return new Camada({
    tileSize: LADO, minZoom: 10.5, pane: 'ruas-guardadas', updateWhenZooming: false, keepBuffer: 1,
    attribution: 'Ruas guardadas: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>, via Protomaps',
  });
}
