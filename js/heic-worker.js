/* Converte fotos HEIC/HEIF fora da tela principal, para o app não travar durante a conversão.
   Recebe { id, bytes } e devolve { id, w, h, pixels } (RGBA) ou { id, erro }. Nada sai do computador. */
import fabrica from '../vendor/libheif/libheif-bundle.mjs';

let libheif = null;

self.onmessage = async (ev) => {
  const { id, bytes } = ev.data;
  let imagens = [];
  try {
    libheif = libheif || fabrica();
    imagens = new libheif.HeifDecoder().decode(bytes);
    if (!imagens.length) throw new Error('Formato não suportado');
    const im = imagens.find((i) => i.is_primary && i.is_primary()) || imagens[0];
    const w = im.get_width(), h = im.get_height();
    const pixels = await new Promise((ok, falha) => im.display(
      { data: new Uint8ClampedArray(w * h * 4), width: w, height: h },
      (d) => (d ? ok(d.data) : falha(new Error('Não foi possível decodificar a foto')))));
    self.postMessage({ id, w, h, pixels }, [pixels.buffer]);
  } catch (e) {
    self.postMessage({ id, erro: String((e && e.message) || e) });
  } finally {
    imagens.forEach((i) => i.free());
  }
};
