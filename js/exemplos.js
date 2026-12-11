/* DEMONSTRAÇÃO: viagens de exemplo, fictícias, para mostrar o app funcionando.
   As "fotos" são ilustrações desenhadas aqui mesmo no canvas (nenhuma imagem real ou de terceiros). */
import { estado, indiceVazio, gravarFoto } from './dados.js';
import { novoId, hoje } from './util.js';

/* ---------- lugares, viagens e visitas ---------- */
/* fotos: [cena, hora, legenda] — cenas e horas ficam no desenho, mais abaixo. */
const VIAGENS = [
  {
    nome: 'Europa 2023',
    lugares: [
      { nome: 'Lisboa', tipo: 'cidade', pais: 'PRT', lat: 38.7139, lng: -9.1394, chegada: '2023-05-10', partida: '2023-05-13',
        nota: 'Pastel de nata todo dia, sem culpa. O bonde 28 lotado, mas valeu.',
        fotos: [['cidade', 'tarde', 'Vista do miradouro'], ['mar', 'por', 'Pôr do sol no Tejo'], ['cidade', 'noite', 'Alfama à noite']] },
      { nome: 'Palácio da Pena', tipo: 'monumento', pais: 'PRT', lat: 38.7876, lng: -9.3906, chegada: '2023-05-12', partida: '2023-05-12',
        titulo: 'Bate-volta a Sintra', nota: 'Neblina de manhã, sol à tarde.',
        fotos: [['castelo', 'manha', 'Chegando pela trilha'], ['floresta', 'dia', 'Jardins do parque']] },
      { nome: 'Porto', tipo: 'cidade', pais: 'PRT', lat: 41.1496, lng: -8.611, chegada: '2023-05-14', partida: '2023-05-16',
        nota: 'Travessia da ponte a pé e francesinha no jantar.',
        fotos: [['cidade', 'por', 'A Ribeira no fim da tarde'], ['mar', 'dia', 'Foz do Douro']] },
      { nome: 'Madri', tipo: 'cidade', pais: 'ESP', lat: 40.4168, lng: -3.7038, chegada: '2023-05-17', partida: '2023-05-19',
        nota: 'Museus de manhã, tapas à noite.',
        fotos: [['cidade', 'dia', 'Centro histórico']] },
      { nome: 'Paris', tipo: 'cidade', pais: 'FRA', lat: 48.8566, lng: 2.3522, chegada: '2023-05-20', partida: '2023-05-24',
        nota: 'Choveu dois dias, mas Paris com chuva também é bonita.',
        fotos: [['cidade', 'manha', 'Manhã às margens do Sena'], ['cidade', 'noite', 'Luzes da cidade']] },
      { nome: 'Torre Eiffel', tipo: 'monumento', pais: 'FRA', lat: 48.8584, lng: 2.2945, chegada: '2023-05-21', partida: '2023-05-21',
        nota: 'Subimos de escada até o segundo andar.',
        fotos: [['torre', 'dia', 'Vista do Campo de Marte'], ['torre', 'noite', 'O pisca-pisca das 22h']] },
      { nome: 'Roma', tipo: 'cidade', pais: 'ITA', lat: 41.9028, lng: 12.4964, chegada: '2023-05-25', partida: '2023-05-28',
        nota: 'Melhor gelato da viagem perto da Fontana di Trevi.',
        fotos: [['cidade', 'tarde', 'Telhados de Roma']] },
      { nome: 'Coliseu', tipo: 'monumento', pais: 'ITA', lat: 41.8902, lng: 12.4922, chegada: '2023-05-26', partida: '2023-05-26',
        fotos: [['arena', 'dia', 'Por fora'], ['arena', 'por', 'Fim de tarde no Fórum']] },
    ],
  },
  {
    nome: 'Patagônia 2024',
    lugares: [
      { nome: 'El Calafate', tipo: 'cidade', pais: 'ARG', lat: -50.3379, lng: -72.2648, chegada: '2024-02-05', partida: '2024-02-08',
        nota: 'Vento que não acaba mais. Cordeiro patagônico no jantar.',
        fotos: [['lago', 'manha', 'Lago Argentino']] },
      { nome: 'Glaciar Perito Moreno', tipo: 'natureza', pais: 'ARG', lat: -50.4967, lng: -73.1377, chegada: '2024-02-06', partida: '2024-02-06',
        nota: 'Vimos um bloco enorme de gelo cair na água. O barulho é impressionante.',
        fotos: [['gelo', 'dia', 'A parede de gelo'], ['gelo', 'tarde', 'Das passarelas']] },
      { nome: 'El Chaltén', tipo: 'natureza', pais: 'ARG', lat: -49.3315, lng: -72.8863, chegada: '2024-02-09', partida: '2024-02-11',
        titulo: 'Trilha até a Laguna de los Tres', nota: '20 km ida e volta. A última hora de subida é puxada.',
        fotos: [['montanha', 'amanhecer', 'O Fitz Roy ao amanhecer'], ['lago', 'dia', 'Laguna de los Tres']] },
      { nome: 'Torres del Paine', tipo: 'natureza', pais: 'CHL', lat: -50.9423, lng: -73.4068, chegada: '2024-02-12', partida: '2024-02-15',
        nota: 'Cruzamos a fronteira de ônibus. Guanacos por todo lado.',
        fotos: [['montanha', 'tarde', 'As torres'], ['lago', 'por', 'Lago Pehoé']] },
    ],
  },
  {
    nome: 'Japão 2025',
    lugares: [
      { nome: 'Tóquio', tipo: 'cidade', pais: 'JPN', lat: 35.6762, lng: 139.6503, chegada: '2025-04-01', partida: '2025-04-05',
        nota: 'Cerejeiras em flor no parque Ueno. Trem pontual ao segundo.',
        fotos: [['cidade', 'noite', 'Shibuya à noite'], ['cerejeira', 'dia', 'Hanami no parque']] },
      { nome: 'Monte Fuji', tipo: 'natureza', pais: 'JPN', lat: 35.3606, lng: 138.7274, chegada: '2025-04-06', partida: '2025-04-06',
        titulo: 'Bate-volta ao lago Kawaguchi', nota: 'Demos sorte: céu limpo o dia inteiro.',
        fotos: [['fuji', 'manha', 'Do lago Kawaguchi'], ['fuji', 'por', 'Fim de tarde']] },
      { nome: 'Kyoto', tipo: 'cidade', pais: 'JPN', lat: 35.0116, lng: 135.7681, chegada: '2025-04-07', partida: '2025-04-11',
        nota: 'Templos, chá verde e muita caminhada.',
        fotos: [['cerejeira', 'tarde', 'Caminho do Filósofo'], ['cidade', 'por', 'Gion no fim do dia']] },
      { nome: 'Fushimi Inari', tipo: 'ponto', pais: 'JPN', lat: 34.9671, lng: 135.7727, chegada: '2025-04-08', partida: '2025-04-08',
        nota: 'Fomos cedo para fugir da multidão. Milhares de portões vermelhos.',
        fotos: [['portoes', 'manha', 'Os portões vermelhos']] },
    ],
  },
];

/* Lugares fora de uma viagem (visitas soltas), alguns com mais de uma visita. */
const AVULSOS = [
  { nome: 'Rio de Janeiro', tipo: 'cidade', pais: 'BRA', lat: -22.9068, lng: -43.1729,
    visitas: [{ chegada: '2022-01-03', partida: '2022-01-08', nota: 'Réveillon estendido com a família.',
      fotos: [['mar', 'dia', 'Copacabana'], ['montanha', 'por', 'Pôr do sol no Arpoador']] }] },
  { nome: 'Cristo Redentor', tipo: 'monumento', pais: 'BRA', lat: -22.9519, lng: -43.2105,
    visitas: [{ chegada: '2022-01-05', partida: '2022-01-05', nota: 'Subimos de trem pela floresta.',
      fotos: [['cristo', 'dia', 'Lá em cima']] }] },
  { nome: 'Praia da Joaquina', tipo: 'praia', pais: 'BRA', lat: -27.6292, lng: -48.4486,
    visitas: [
      { chegada: '2021-12-18', partida: '2021-12-22', nota: 'Primeira vez em Floripa.', fotos: [['praia', 'dia', 'As dunas']] },
      { chegada: '2024-12-27', partida: '2025-01-02', titulo: 'Virada do ano', nota: 'Voltamos para o Ano-Novo.',
        fotos: [['praia', 'por', 'Último pôr do sol do ano'], ['praia', 'manha', 'Surfistas cedinho']] },
    ] },
  { nome: 'Baía do Sancho', tipo: 'praia', pais: 'BRA', lat: -3.855, lng: -32.443,
    visitas: [{ chegada: '2022-09-14', partida: '2022-09-14', titulo: 'Fernando de Noronha', nota: 'Descida pela escada na fenda da rocha. Água cristalina.',
      fotos: [['praia', 'dia', 'Do mirante'], ['mar', 'tarde', 'Mergulho com tartarugas']] }] },
  { nome: 'Nova York', tipo: 'cidade', pais: 'USA', lat: 40.7128, lng: -74.006,
    visitas: [{ chegada: '2019-11-02', partida: '2019-11-07', titulo: 'Feriado de novembro', nota: 'Frio, mas o Central Park no outono compensa.',
      fotos: [['cidade', 'noite', 'Os prédios iluminados'], ['floresta', 'tarde', 'Central Park no outono']] }] },
];

/* Lista de desejos: lugares sem visita. */
const DESEJOS = [
  { nome: 'Machu Picchu', tipo: 'monumento', pais: 'PER', lat: -13.1631, lng: -72.545 },
  { nome: 'Reykjavík', tipo: 'cidade', pais: 'ISL', lat: 64.1466, lng: -21.9426 },
  { nome: 'Ilhas Lofoten', tipo: 'natureza', pais: 'NOR', lat: 68.15, lng: 13.6 },
  { nome: 'Cidade do Cabo', tipo: 'cidade', pais: 'ZAF', lat: -33.9249, lng: 18.4241 },
];

/* ---------- ilustrações ---------- */
const LARGURA = 1600, ALTURA = 1067;

function sorteador(semente) {
  let a = semente >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const HORAS = {
  amanhecer: { ceu: ['#2b3a67', '#d77a91', '#f6c28b'], astro: '#fff1d0', altura: 0.62, luz: 0.75, mar: '#4a5d8a' },
  manha:     { ceu: ['#6fa8dc', '#a9cfee', '#e8f1f8'], astro: '#fffbe8', altura: 0.25, luz: 1, mar: '#3d7ea6' },
  dia:       { ceu: ['#2f74c0', '#6ea8e0', '#bcdcf5'], astro: '#ffffff', altura: 0.15, luz: 1, mar: '#1f6f9f' },
  tarde:     { ceu: ['#4f86c6', '#f0c27b', '#f7deae'], astro: '#fff3c4', altura: 0.4, luz: 0.9, mar: '#3c6f8f' },
  por:       { ceu: ['#3b2a5c', '#c8506a', '#f6a04d'], astro: '#ffd27a', altura: 0.6, luz: 0.6, mar: '#4b3f6b' },
  noite:     { ceu: ['#05070f', '#0f1d3a', '#24345c'], astro: '#f3f0e0', altura: 0.2, luz: 0.3, mar: '#0d1a33' },
};

/* Mistura uma cor com preto conforme a luz da hora (silhuetas ficam mais escuras à noite). */
function sombra(hex, luz) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(c * (0.25 + 0.75 * luz));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function desenharCeu(g, h, sorte, horizonte) {
  const grad = g.createLinearGradient(0, 0, 0, horizonte);
  h.ceu.forEach((c, i) => grad.addColorStop(i / (h.ceu.length - 1), c));
  g.fillStyle = grad; g.fillRect(0, 0, LARGURA, ALTURA);
  if (h === HORAS.noite) {
    for (let i = 0; i < 220; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + sorte() * 0.7})`;
      g.fillRect(sorte() * LARGURA, sorte() * horizonte * 0.8, 1.5 + sorte() * 1.5, 1.5 + sorte() * 1.5);
    }
  }
  const x = LARGURA * (0.15 + sorte() * 0.7), y = horizonte * h.altura, r = h === HORAS.noite ? 38 : 60;
  const brilho = g.createRadialGradient(x, y, r * 0.5, x, y, r * 4);
  brilho.addColorStop(0, h.astro + 'aa'); brilho.addColorStop(1, h.astro + '00');
  g.fillStyle = brilho; g.fillRect(0, 0, LARGURA, ALTURA);
  g.fillStyle = h.astro; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  // nuvens
  if (h !== HORAS.noite) {
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 4; i++) {
      const cx = sorte() * LARGURA, cy = horizonte * (0.1 + sorte() * 0.4);
      for (let j = 0; j < 6; j++) { g.beginPath(); g.ellipse(cx + j * 40 - 100, cy + Math.sin(j) * 10, 70, 22, 0, 0, Math.PI * 2); g.fill(); }
    }
  }
}

function serra(g, sorte, base, alturaMax, cor, picos = 7, neve = false) {
  const pontos = [[0, base]];
  for (let i = 0; i <= picos; i++) {
    const x = (i / picos) * LARGURA + (sorte() - 0.5) * 80;
    pontos.push([x, base - alturaMax * (0.4 + sorte() * 0.6)]);
    pontos.push([x + LARGURA / picos / 2, base - alturaMax * (0.1 + sorte() * 0.35)]);
  }
  pontos.push([LARGURA, base], [LARGURA, ALTURA], [0, ALTURA]);
  g.fillStyle = cor; g.beginPath(); pontos.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill();
  if (neve) {
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 1; i < pontos.length - 3; i += 2) {
      const [x, y] = pontos[i];
      if (base - y < alturaMax * 0.6) continue;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 35, y + 55); g.lineTo(x - 10, y + 45); g.lineTo(x + 8, y + 60); g.lineTo(x + 35, y + 50); g.closePath(); g.fill();
    }
  }
}

function agua(g, h, sorte, topo) {
  const grad = g.createLinearGradient(0, topo, 0, ALTURA);
  grad.addColorStop(0, h.mar); grad.addColorStop(1, sombra(h.mar, 0.5));
  g.fillStyle = grad; g.fillRect(0, topo, LARGURA, ALTURA - topo);
  g.strokeStyle = h.astro + '55'; g.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const y = topo + Math.pow(sorte(), 1.6) * (ALTURA - topo), x = sorte() * LARGURA, w = 20 + sorte() * 80;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke();
  }
}

function predios(g, h, sorte, base, cor, alturaMax, janelas) {
  let x = -20;
  while (x < LARGURA) {
    const w = 50 + sorte() * 110, a = alturaMax * (0.3 + sorte() * 0.7);
    g.fillStyle = cor; g.fillRect(x, base - a, w, a + 400);
    if (janelas) {
      for (let wy = base - a + 15; wy < base - 10; wy += 22) for (let wx = x + 10; wx < x + w - 12; wx += 18) {
        if (sorte() < 0.45) { g.fillStyle = sorte() < 0.5 ? '#ffd98a' : '#fff1c2'; g.fillRect(wx, wy, 8, 11); }
      }
    }
    x += w + sorte() * 6;
  }
}

function arvores(g, sorte, base, cor, quantas, tamanho, flor = null) {
  for (let i = 0; i < quantas; i++) {
    const x = sorte() * LARGURA, y = base + sorte() * 120, t = tamanho * (0.6 + sorte() * 0.6);
    if (flor) {
      g.fillStyle = cor; g.fillRect(x - 6, y - t * 0.5, 12, t * 0.6);
      for (let j = 0; j < 9; j++) { g.fillStyle = flor[j % flor.length]; g.beginPath(); g.arc(x + (sorte() - 0.5) * t, y - t * 0.6 - sorte() * t * 0.5, t * 0.3, 0, Math.PI * 2); g.fill(); }
    } else {
      g.fillStyle = cor; g.beginPath(); g.moveTo(x, y - t * 1.6); g.lineTo(x - t * 0.5, y); g.lineTo(x + t * 0.5, y); g.fill();
    }
  }
}

function chao(g, cor, topo) { g.fillStyle = cor; g.fillRect(0, topo, LARGURA, ALTURA - topo); }

const CENAS = {
  cidade(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.7);
    predios(g, h, s, ALTURA * 0.72, sombra('#7d8a9e', h.luz * 0.8), 330, false);
    predios(g, h, s, ALTURA * 0.8, sombra('#3a4252', h.luz * 0.7), 420, h.luz < 0.7);
    chao(g, sombra('#2a2f38', h.luz), ALTURA * 0.86);
  },
  mar(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.6);
    serra(g, s, ALTURA * 0.6, 120, sombra('#4b5d58', h.luz), 4);
    agua(g, h, s, ALTURA * 0.6);
  },
  praia(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.55);
    serra(g, s, ALTURA * 0.55, 90, sombra('#3f6b4a', h.luz), 3);
    agua(g, h, s, ALTURA * 0.55);
    g.fillStyle = sombra('#e8d3a2', h.luz);
    g.beginPath(); g.moveTo(0, ALTURA * 0.78); g.quadraticCurveTo(LARGURA * 0.5, ALTURA * 0.7, LARGURA, ALTURA * 0.83); g.lineTo(LARGURA, ALTURA); g.lineTo(0, ALTURA); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, ALTURA * 0.775); g.quadraticCurveTo(LARGURA * 0.5, ALTURA * 0.695, LARGURA, ALTURA * 0.825); g.stroke();
  },
  montanha(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.75);
    serra(g, s, ALTURA * 0.75, 520, sombra('#5a6378', h.luz), 5, true);
    serra(g, s, ALTURA * 0.85, 220, sombra('#36473c', h.luz), 8);
    arvores(g, s, ALTURA * 0.85, sombra('#1f3324', h.luz), 30, 60);
  },
  lago(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.6);
    serra(g, s, ALTURA * 0.6, 380, sombra('#59637a', h.luz), 6, true);
    agua(g, h, s, ALTURA * 0.6);
    serra(g, s, ALTURA * 0.92, 60, sombra('#4a4a32', h.luz), 10);
  },
  gelo(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.55);
    serra(g, s, ALTURA * 0.5, 300, sombra('#6b7385', h.luz), 5, true);
    const topo = ALTURA * 0.45;
    g.fillStyle = sombra('#d6ecf7', h.luz);
    g.beginPath(); g.moveTo(0, ALTURA * 0.7);
    for (let x = 0; x <= LARGURA; x += 40) g.lineTo(x, topo + s() * 60 + (x / LARGURA) * 60);
    g.lineTo(LARGURA, ALTURA * 0.72); g.fill();
    g.fillStyle = sombra('#8fc3dd', h.luz);
    for (let x = 0; x < LARGURA; x += 30) { g.beginPath(); g.moveTo(x, ALTURA * 0.7); g.lineTo(x + 15, topo + 90 + s() * 80); g.lineTo(x + 30, ALTURA * 0.71); g.fill(); }
    agua(g, { ...h, mar: '#5d7f8f' }, s, ALTURA * 0.7);
    g.fillStyle = 'rgba(230,245,250,0.9)';
    for (let i = 0; i < 25; i++) { g.beginPath(); g.ellipse(s() * LARGURA, ALTURA * (0.74 + s() * 0.24), 10 + s() * 30, 5 + s() * 8, 0, 0, Math.PI * 2); g.fill(); }
  },
  floresta(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.6);
    serra(g, s, ALTURA * 0.62, 140, sombra('#4e6b55', h.luz), 6);
    chao(g, sombra('#2f4a2f', h.luz), ALTURA * 0.7);
    arvores(g, s, ALTURA * 0.66, sombra('#5a3b23', h.luz), 26, 120, h === HORAS.tarde ? ['#d9822b', '#c4512a', '#e6b13d'] : ['#2f6b3a', '#3f8a4a', '#24572f']);
  },
  cerejeira(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.65);
    serra(g, s, ALTURA * 0.65, 100, sombra('#6b7a6e', h.luz), 6);
    chao(g, sombra('#7d8f62', h.luz), ALTURA * 0.72);
    arvores(g, s, ALTURA * 0.7, sombra('#4a3428', h.luz), 18, 140, ['#f6c6d6', '#f1a7c0', '#fbe0ea']);
  },
  fuji(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.62);
    const cx = LARGURA * 0.55, pico = ALTURA * 0.2, base = ALTURA * 0.62;
    g.fillStyle = sombra('#55607a', h.luz);
    g.beginPath(); g.moveTo(cx - 720, base); g.lineTo(cx - 90, pico); g.lineTo(cx + 90, pico); g.lineTo(cx + 720, base); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath(); g.moveTo(cx - 90, pico); g.lineTo(cx + 90, pico); g.lineTo(cx + 240, pico + 130);
    for (let x = 240; x >= -240; x -= 40) g.lineTo(cx + x, pico + 110 + (x / 40 % 2 ? 40 : 0));
    g.fill();
    agua(g, h, s, base);
    arvores(g, s, ALTURA * 0.85, sombra('#1f3324', h.luz), 14, 90);
  },
  torre(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.82);
    predios(g, h, s, ALTURA * 0.84, sombra('#8a8f99', h.luz * 0.7), 120, h.luz < 0.7);
    const cx = LARGURA * 0.5, base = ALTURA * 0.86, topo = ALTURA * 0.08;
    g.fillStyle = h === HORAS.noite ? '#d9a441' : sombra('#4d4436', h.luz);
    g.beginPath();
    g.moveTo(cx - 260, base); g.quadraticCurveTo(cx - 70, base - 330, cx - 14, topo + 60); g.lineTo(cx - 5, topo);
    g.lineTo(cx + 5, topo); g.lineTo(cx + 14, topo + 60); g.quadraticCurveTo(cx + 70, base - 330, cx + 260, base);
    g.lineTo(cx + 150, base); g.quadraticCurveTo(cx, base - 220, cx - 150, base); g.closePath(); g.fill();
    g.fillRect(cx - 150, base - 290, 300, 16); g.fillRect(cx - 75, base - 520, 150, 12);
    chao(g, sombra('#3f5a35', h.luz), base);
  },
  arena(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.8);
    const cor = sombra('#c9a77c', h.luz), escuro = sombra('#6b5236', h.luz);
    g.fillStyle = cor; g.fillRect(LARGURA * 0.12, ALTURA * 0.32, LARGURA * 0.76, ALTURA * 0.5);
    g.beginPath(); g.moveTo(LARGURA * 0.6, ALTURA * 0.32); g.lineTo(LARGURA * 0.88, ALTURA * 0.22); g.lineTo(LARGURA * 0.88, ALTURA * 0.32); g.fill();
    for (let andar = 0; andar < 3; andar++) {
      for (let x = LARGURA * 0.14; x < LARGURA * 0.86; x += 64) {
        const y = ALTURA * (0.37 + andar * 0.14);
        g.fillStyle = escuro; g.beginPath(); g.moveTo(x, y + 80); g.lineTo(x, y + 25); g.arc(x + 22, y + 25, 22, Math.PI, 0); g.lineTo(x + 44, y + 80); g.fill();
      }
    }
    chao(g, sombra('#8b7d63', h.luz), ALTURA * 0.82);
  },
  castelo(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.7);
    serra(g, s, ALTURA * 0.8, 200, sombra('#3e5a3f', h.luz), 4);
    const base = ALTURA * 0.6;
    const pecas = [[0.3, 0.12, 0.25, '#d9b44a'], [0.42, 0.16, 0.35, '#c75b4a'], [0.58, 0.1, 0.2, '#d9b44a'], [0.66, 0.06, 0.32, '#8aa1c4']];
    for (const [x, w, a, c] of pecas) {
      const px = LARGURA * x, pw = LARGURA * w, pa = ALTURA * a;
      g.fillStyle = sombra(c, h.luz); g.fillRect(px, base - pa, pw, pa + 60);
      g.beginPath(); g.moveTo(px - 10, base - pa); g.lineTo(px + pw / 2, base - pa - 70); g.lineTo(px + pw + 10, base - pa); g.fill();
      g.fillStyle = sombra('#3a2f2a', h.luz);
      for (let wx = px + 20; wx < px + pw - 20; wx += 40) g.fillRect(wx, base - pa + 40, 14, 26);
    }
    arvores(g, s, ALTURA * 0.82, sombra('#20361f', h.luz), 40, 70);
  },
  cristo(g, h, s) {
    desenharCeu(g, h, s, ALTURA * 0.8);
    agua(g, h, s, ALTURA * 0.8);
    serra(g, s, ALTURA * 0.85, 150, sombra('#2e5a3a', h.luz), 5);
    const cx = LARGURA * 0.5;
    g.fillStyle = sombra('#2f4d36', h.luz);
    g.beginPath(); g.moveTo(cx - 420, ALTURA); g.quadraticCurveTo(cx - 120, ALTURA * 0.62, cx - 50, ALTURA * 0.55); g.lineTo(cx + 50, ALTURA * 0.55); g.quadraticCurveTo(cx + 140, ALTURA * 0.65, cx + 460, ALTURA); g.fill();
    g.fillStyle = sombra('#e6e2d8', h.luz);
    const pe = ALTURA * 0.55;
    g.fillRect(cx - 30, pe - 40, 60, 40);
    g.beginPath(); g.moveTo(cx - 24, pe - 40); g.lineTo(cx - 18, pe - 300); g.lineTo(cx + 18, pe - 300); g.lineTo(cx + 24, pe - 40); g.fill();
    g.fillRect(cx - 190, pe - 280, 380, 26);
    g.beginPath(); g.arc(cx, pe - 322, 24, 0, Math.PI * 2); g.fill();
  },
  portoes(g, h, s) {
    g.fillStyle = sombra('#2d3b2a', h.luz); g.fillRect(0, 0, LARGURA, ALTURA);
    const cx = LARGURA / 2, cy = ALTURA * 0.55;
    for (let i = 14; i >= 0; i--) {
      const k = Math.pow(0.82, i), w = 1100 * k, a = 900 * k, y0 = cy + 380 * k;
      g.fillStyle = sombra(i % 2 ? '#d1452c' : '#e2552f', h.luz * (0.5 + 0.5 * (1 - i / 15)));
      g.fillRect(cx - w / 2, y0 - a, 46 * k, a); g.fillRect(cx + w / 2 - 46 * k, y0 - a, 46 * k, a);
      g.fillRect(cx - w / 2 - 50 * k, y0 - a - 40 * k, w + 100 * k, 40 * k);
      g.fillStyle = sombra('#1c1c1c', h.luz); g.fillRect(cx - w / 2 - 60 * k, y0 - a - 52 * k, w + 120 * k, 14 * k);
    }
    g.fillStyle = sombra('#8c7f68', h.luz);
    g.beginPath(); g.moveTo(cx - 600, ALTURA); g.lineTo(cx - 30, cy + 40); g.lineTo(cx + 30, cy + 40); g.lineTo(cx + 600, ALTURA); g.fill();
  },
};

/* Desenha uma cena e devolve as duas versões em JPEG: grande (1600 px) e miniatura (400 px). */
async function ilustrar(cena, hora, semente) {
  const tela = document.createElement('canvas');
  tela.width = LARGURA; tela.height = ALTURA;
  const g = tela.getContext('2d');
  CENAS[cena](g, HORAS[hora], sorteador(semente));
  // granulação leve, para parecer menos "desenho"
  const s = sorteador(semente + 7);
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${s() < 0.5 ? '0,0,0' : '255,255,255'},0.05)`; g.fillRect(s() * LARGURA, s() * ALTURA, 2, 2); }
  g.font = '600 22px "Segoe UI", system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.75)'; g.textAlign = 'right';
  g.fillText('ilustração de exemplo', LARGURA - 24, ALTURA - 22);
  const jpeg = async (canvas, qualidade) => new Uint8Array(await (await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', qualidade))).arrayBuffer());
  const mini = document.createElement('canvas');
  mini.width = 400; mini.height = Math.round(400 * ALTURA / LARGURA);
  mini.getContext('2d').drawImage(tela, 0, 0, mini.width, mini.height);
  return [await jpeg(tela, 0.85), await jpeg(mini, 0.8)];
}

/* Monta o índice com os exemplos e grava as fotos (já cifradas, pelo dados.js). progresso(feitas, total). */
export async function criarExemplos(progresso = () => {}) {
  const ind = indiceVazio();
  ind.tipos.push({ id: 'praia', nome: 'Praia', emoji: '🏖️', cor: '#c08a2b' });
  ind.preferencias.ultimoBackup = hoje(); // na demo não faz sentido lembrar de backup logo de cara
  estado.indice = ind;

  const pendentes = [];
  const novoLugar = (l) => {
    const lugar = { id: novoId(), nome: l.nome, tipo: l.tipo, pais: l.pais, lat: l.lat, lng: l.lng };
    ind.lugares.push(lugar);
    return lugar;
  };
  const novaVisita = (lugar, viagem, v) => {
    const visita = { id: novoId(), lugar: lugar.id, viagem, chegada: v.chegada, partida: v.partida, nota: v.nota || '' };
    if (v.titulo) visita.titulo = v.titulo;
    ind.visitas.push(visita);
    for (const [cena, hora, legenda] of v.fotos || []) {
      const foto = { id: novoId(), visita: visita.id, legenda };
      ind.fotos.push(foto);
      pendentes.push({ foto, cena, hora });
    }
  };

  for (const viagem of VIAGENS) {
    const v = { id: novoId(), nome: viagem.nome };
    ind.viagens.push(v);
    for (const l of viagem.lugares) novaVisita(novoLugar(l), v.id, l);
  }
  for (const l of AVULSOS) { const lugar = novoLugar(l); for (const v of l.visitas) novaVisita(lugar, null, v); }
  for (const l of DESEJOS) novoLugar(l);

  for (let i = 0; i < pendentes.length; i++) {
    const { foto, cena, hora } = pendentes[i];
    const [grande, miniatura] = await ilustrar(cena, hora, 1000 + i * 97);
    await gravarFoto(foto.id, grande, miniatura);
    progresso(i + 1, pendentes.length);
  }
  return ind;
}
