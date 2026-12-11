// Aplica o modo claro/noturno antes de desenhar a página, para não piscar.
// (A preferência de modo não é sensível; por isso fica fora do cofre.)
(function () {
  var modo = matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  try { modo = localStorage.getItem('memorial-modo') || modo; } catch (e) {}
  document.documentElement.dataset.modo = modo;
})();
