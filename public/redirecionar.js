// GitHub Pages: qualquer caminho desconhecido volta para o portal, preservando a tela pedida.
(function () {
  var base = '/portal-concursos/';
  var p = location.pathname;
  var resto = p.indexOf(base) === 0 ? p.slice(base.length) : '';
  location.replace(base + '#/' + resto.replace(/^#?\/?/, '') + location.search);
})();
