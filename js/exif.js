/* Leitura mínima de EXIF: só a data em que a foto foi tirada e a posição do GPS.
   Funciona para JPEG e HEIC, porque nos dois o bloco EXIF começa com "Exif\0\0" seguido de um
   cabeçalho TIFF. Tudo acontece em memória; nada do que é lido aqui é gravado. */

const MARCA = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"

function acharTiff(b) {
  for (let i = 0; i + 10 < b.length; i++) {
    if (b[i] !== 0x45 || MARCA.some((v, k) => b[i + k] !== v)) continue;
    const a = b[i + 6], c = b[i + 7], d = b[i + 8], e = b[i + 9];
    if ((a === 0x49 && c === 0x49 && d === 0x2a && e === 0x00) || (a === 0x4d && c === 0x4d && d === 0x00 && e === 0x2a)) return i + 6;
  }
  return -1;
}

/* Devolve { data: 'AAAA-MM-DD' | null, lat, lng } (lat/lng só quando a foto tem GPS). */
export function lerExif(bytes) {
  const resultado = { data: null };
  try {
    const base = acharTiff(bytes);
    if (base < 0) return resultado;
    const dv = new DataView(bytes.buffer, bytes.byteOffset + base, bytes.length - base);
    const le = dv.getUint16(0) === 0x4949;
    const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    const ifd = (pos) => {
      const mapa = new Map();
      const n = u16(pos);
      for (let k = 0; k < n; k++) { const e = pos + 2 + k * 12; mapa.set(u16(e), { n: u32(e + 4), pos: e + 8 }); }
      return mapa;
    };
    const texto = (t) => {
      const ini = t.n > 4 ? u32(t.pos) : t.pos;
      let s = '';
      for (let k = 0; k < t.n; k++) { const ch = dv.getUint8(ini + k); if (!ch) break; s += String.fromCharCode(ch); }
      return s;
    };
    const racionais = (t) => { const ini = u32(t.pos); return Array.from({ length: t.n }, (_, k) => u32(ini + k * 8) / u32(ini + k * 8 + 4)); };

    const ifd0 = ifd(u32(4));
    const sub = ifd0.has(0x8769) ? ifd(u32(ifd0.get(0x8769).pos)) : new Map();
    const quando = sub.get(0x9003) || sub.get(0x9004) || ifd0.get(0x0132); // original, digitalizada, modificada
    const m = quando && /^(\d{4}):(\d{2}):(\d{2})/.exec(texto(quando));
    if (m && m[1] !== '0000') resultado.data = `${m[1]}-${m[2]}-${m[3]}`;

    if (ifd0.has(0x8825)) {
      const gps = ifd(u32(ifd0.get(0x8825).pos));
      const graus = (valor, ref, negativo) => {
        if (!valor || !ref) return NaN;
        const [g, min = 0, seg = 0] = racionais(valor);
        return (g + min / 60 + seg / 3600) * (texto(ref) === negativo ? -1 : 1);
      };
      const lat = graus(gps.get(2), gps.get(1), 'S'), lng = graus(gps.get(4), gps.get(3), 'W');
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) {
        resultado.lat = lat; resultado.lng = lng;
      }
    }
  } catch (e) { /* EXIF ausente ou malformado: segue sem sugestão */ }
  return resultado;
}
