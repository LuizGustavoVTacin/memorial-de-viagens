<img src="imagens/icone.png" alt="Ícone do Memorial de Viagens" width="96" align="right">

# Memorial de Viagens — demonstração

Um mapa pessoal das suas viagens: os países visitados ficam pintados, cada lugar ganha um alfinete
e cada visita tem o seu álbum de fotos. Tem também linha do tempo, rota de cada viagem, lista de desejos,
estatísticas, busca de cidades sem internet e apresentação de fotos.

Esta pasta é uma **demonstração** para mostrar a ideia. Ela já vem com viagens de exemplo **fictícias**,
e as "fotos" são ilustrações desenhadas pelo próprio app (não há nenhuma foto real no repositório).

Mais sobre o projeto em [ABOUT.md](ABOUT.md).

## Como é

As telas abaixo são da própria demonstração, com as viagens de exemplo.

**O mapa:** países visitados pintados, alfinetes agrupados e a lista de lugares.

![Mapa do mundo com os países visitados pintados e os alfinetes dos lugares](imagens/mapa-mundo.jpg)

**O álbum de um lugar:** cada visita com as suas datas, anotação e fotos.

![Álbum de Kyoto com as datas da visita e duas fotos](imagens/album.jpg)

**A rota de uma viagem:** os lugares ligados na ordem das datas, sobre as ruas do OpenStreetMap.

![Rota da viagem à Patagônia, com os quatro lugares numerados](imagens/rota-da-viagem.jpg)

**Os números:** países, continentes, dias viajando e um resumo por ano.

![Aba Números com as estatísticas das viagens e o mapa da Europa](imagens/numeros.jpg)

**Modo claro:**

![Mapa da América do Sul no modo claro](imagens/modo-claro.jpg)

## Como abrir

**Pelo GitHub Pages:** em *Settings → Pages*, escolha publicar a partir da branch `main` (pasta raiz) e
abra o endereço que o GitHub mostrar. Não precisa de nenhuma configuração a mais: é um site estático.

**No próprio computador:** a página precisa ser aberta por um servidor (abrir o `index.html` com dois
cliques não funciona, porque o navegador bloqueia módulos e criptografia em `file://`). Com Python:

```
python -m http.server 8000
```

e abra `http://localhost:8000/`.

Na primeira vez, escolha **Abrir com viagens de exemplo** (a senha da demonstração é `viagens123`)
ou **Começar vazio**, criando a sua própria senha para cadastrar viagens e fotos de verdade.

## Onde ficam os dados

Só no navegador de quem abre a página (IndexedDB), criptografados com AES-256-GCM a partir da senha.
Nada é enviado a nenhum servidor. A única coisa que vem da internet são as imagens das ruas do
OpenStreetMap, quando "Mostrar ruas" está ligado (o resto do mapa funciona sem internet).
Para apagar tudo: "Recomeçar do zero", no fim do painel.

## Diferenças da versão completa

A versão completa roda no computador, com um pequeno servidor local em Python, e guarda as fotos em disco.
Ela tem, além do que está aqui: recuperação do acesso pela conta do Windows, espera de 24 h para apagar
tudo pela tela de entrada, ruas baixadas para uso sem internet e um atualizador semestral das bases de
países e cidades.

## Licença

O código desta demonstração está sob a [licença MIT](LICENSE). As bibliotecas e os dados de terceiros
listados abaixo mantêm as suas próprias licenças.

## Créditos e licenças

- Mapa: [Leaflet](https://leafletjs.com/) (BSD-2-Clause).
- Fronteiras de países e estados: [Natural Earth](https://www.naturalearthdata.com/) (domínio público).
- Cidades: [GeoNames](https://www.geonames.org/) (CC BY 4.0).
- Ruas: © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL).
- Fotos HEIC (iPhone): [libheif-js](https://github.com/catdad-experiments/libheif-js) (LGPL-3.0; licenças em `vendor/libheif`).
