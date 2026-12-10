/**
 * Regras de negócio do comparador. Funções puras: não tocam na página,
 * o que permite testá-las isoladamente com `npm test`.
 * Todos os valores monetários estão em centavos (inteiros).
 */

/** Remove acentos e padroniza caixa para buscas ("Feijão" encontra "feijao"). */
export function normalizarTexto(texto) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** "Café" -> "cafe", "Aveia e granola" -> "aveia-e-granola" (usado no endereço da página). */
export function gerarSlug(texto) {
  return normalizarTexto(texto).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'produto';
}

/**
 * Lista os preços de um produto do mais barato ao mais caro.
 * @returns {{ ofertas: Array<{mercado: object, centavos: number}>, menor: number, maior: number, economia: number }}
 */
export function resumirPrecos(produto, supermercados) {
  const ofertas = supermercados
    .filter((mercado) => produto.precos.has(mercado.id))
    .map((mercado) => ({ mercado, centavos: produto.precos.get(mercado.id) }))
    .sort((a, b) => a.centavos - b.centavos || a.mercado.nome.localeCompare(b.mercado.nome, 'pt-BR'));

  const menor = ofertas[0].centavos;
  const maior = ofertas[ofertas.length - 1].centavos;
  return { ofertas, menor, maior, economia: maior - menor };
}

/** Junta cada produto ao seu resumo de preços, do mais barato ao mais caro. */
export function prepararVitrine(produtos, supermercados) {
  return produtos
    .map((produto) => ({ produto, resumo: resumirPrecos(produto, supermercados) }))
    .sort((a, b) => a.resumo.menor - b.resumo.menor || a.produto.nome.localeCompare(b.produto.nome, 'pt-BR'));
}

/** Categoria mais comum entre os produtos de um tipo (em empate, a primeira em ordem alfabética). */
function categoriaPredominante(produtos) {
  const contagem = new Map();
  for (const { categoria } of produtos) contagem.set(categoria, (contagem.get(categoria) ?? 0) + 1);
  return [...contagem].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))[0][0];
}

/**
 * Agrupa os produtos pelo "tipo", o nome genérico da tela inicial (ex.: "Café").
 * Cada grupo traz o menor preço entre todas as opções e em quantos mercados aparece.
 */
export function agruparPorTipo(produtos) {
  const porTipo = new Map();
  for (const produto of produtos) {
    if (!porTipo.has(produto.tipo)) porTipo.set(produto.tipo, []);
    porTipo.get(produto.tipo).push(produto);
  }

  const slugsUsados = new Set();
  return [...porTipo]
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
    .map(([tipo, lista]) => {
      let slug = gerarSlug(tipo);
      for (let n = 2; slugsUsados.has(slug); n += 1) slug = `${gerarSlug(tipo)}-${n}`;
      slugsUsados.add(slug);

      const mercados = new Set(lista.flatMap((p) => [...p.precos.keys()]));
      return Object.freeze({
        tipo,
        slug,
        categoria: categoriaPredominante(lista),
        produtos: Object.freeze(lista),
        menor: Math.min(...lista.flatMap((p) => [...p.precos.values()])),
        totalMercados: mercados.size,
        // Texto de busca: o tipo e os nomes dos produtos ("garoto" encontra "Chocolate").
        busca: normalizarTexto([tipo, ...lista.map((p) => p.nome)].join(' ')),
      });
    });
}

/** Filtra os tipos pelo texto digitado; todos os termos precisam aparecer. */
export function filtrarTipos(grupos, busca = '') {
  const termos = normalizarTexto(busca).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return grupos;
  return grupos.filter((grupo) => termos.every((termo) => grupo.busca.includes(termo)));
}

/** Separa os tipos por categoria, em ordem alfabética, para a tela inicial. */
export function agruparPorCategoria(grupos) {
  const secoes = new Map();
  for (const grupo of grupos) {
    if (!secoes.has(grupo.categoria)) secoes.set(grupo.categoria, []);
    secoes.get(grupo.categoria).push(grupo);
  }
  return [...secoes]
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
    .map(([categoria, lista]) => ({ categoria, grupos: lista }));
}

const FATORES = { kg: ['kg', 1], g: ['kg', 0.001], l: ['L', 1], ml: ['L', 0.001] };

/**
 * Lê a quantidade da embalagem: "250 g" -> { base: 'kg', quantidade: 0.25 }.
 * "kg" sozinho (produto vendido a quilo) vale 1 kg. Kits, faixas ("68 a 72 g")
 * e opções ("30 L ou 50 L") não têm uma medida única e devolvem null.
 */
export function lerMedida(unidade) {
  const texto = unidade.toLowerCase();
  if (texto.trim() === 'kg') return { base: 'kg', quantidade: 1 };
  if (/\+|\sou\s|\d\s*a\s*\d/.test(texto)) return null;

  const achado = texto.match(/(?:(\d+)\s*x\s*)?(\d+(?:,\d+)?)\s*(kg|g|ml|l)\b/);
  if (!achado) return null;
  const [, multiplicador = '1', numero, sufixo] = achado;
  const [base, fator] = FATORES[sufixo];
  const quantidade = Number(multiplicador) * Number(numero.replace(',', '.')) * fator;
  return quantidade > 0 ? { base, quantidade } : null;
}

/**
 * Decide como comparar as opções de um tipo. Se todas têm medida na mesma base
 * e os tamanhos são diferentes, compara pelo preço por kg (ou por litro);
 * senão, pelo preço da embalagem.
 */
export function modoDeComparacao(produtos) {
  const medidas = produtos.map((p) => lerMedida(p.unidade));
  const comparaveis = medidas.every((m) => m && m.base === medidas[0].base);
  const tamanhosDiferentes = comparaveis && new Set(medidas.map((m) => m.quantidade)).size > 1;
  return tamanhosDiferentes ? { porMedida: true, base: medidas[0].base } : { porMedida: false, base: '' };
}

/** Valor usado para ordenar: preço por kg/L (em centavos) ou o preço da embalagem. */
function valorDeComparacao(produto, centavos, modo) {
  return modo.porMedida ? Math.round(centavos / lerMedida(produto.unidade).quantidade) : centavos;
}

/**
 * Para cada supermercado, a opção mais barata do tipo escolhido.
 * Mercados com oferta vêm primeiro, do mais barato ao mais caro; os sem oferta, no fim.
 * Com tamanhos diferentes, "mais barato" é pelo preço por kg ou por litro.
 * @returns {{ modo: object, linhas: Array<{ mercado, produto: object|null, centavos: number|null, porMedida: number|null }> }}
 */
export function rankingPorMercado(grupo, supermercados) {
  const modo = modoDeComparacao(grupo.produtos);
  const linhas = supermercados
    .map((mercado) => {
      let melhor = null;
      for (const produto of grupo.produtos) {
        const centavos = produto.precos.get(mercado.id);
        if (centavos === undefined) continue;
        const valor = valorDeComparacao(produto, centavos, modo);
        if (melhor === null || valor < melhor.valor) melhor = { produto, centavos, valor };
      }
      return {
        mercado,
        produto: melhor?.produto ?? null,
        centavos: melhor?.centavos ?? null,
        porMedida: melhor && modo.porMedida ? melhor.valor : null,
        valor: melhor?.valor ?? null,
      };
    })
    .sort((a, b) => {
      if (a.valor === null || b.valor === null) return (a.valor === null) - (b.valor === null);
      return a.valor - b.valor || a.mercado.nome.localeCompare(b.mercado.nome, 'pt-BR');
    });
  return { modo, linhas };
}

/** As opções do tipo, da mais barata à mais cara, pelo mesmo critério do ranking. */
export function ordenarOpcoes(grupo, supermercados) {
  const modo = modoDeComparacao(grupo.produtos);
  return prepararVitrine(grupo.produtos, supermercados)
    .map((item) => ({ ...item, valor: valorDeComparacao(item.produto, item.resumo.menor, modo) }))
    .sort((a, b) => a.valor - b.valor || a.produto.nome.localeCompare(b.produto.nome, 'pt-BR'));
}

/**
 * Soma a lista de compras em cada supermercado.
 * Mercados que vendem todos os itens aparecem primeiro; depois, o menor total.
 * @param {Map<string, number>} lista  id do produto -> quantidade
 * @param {Map<string, object>} produtosPorId
 */
export function calcularTotais(lista, produtosPorId, supermercados) {
  return supermercados
    .map((mercado) => {
      let centavos = 0;
      let faltando = 0;
      for (const [idProduto, quantidade] of lista) {
        const preco = produtosPorId.get(idProduto)?.precos.get(mercado.id);
        if (preco === undefined) faltando += 1;
        else centavos += preco * quantidade;
      }
      return { mercado, centavos, faltando };
    })
    .sort((a, b) => a.faltando - b.faltando || a.centavos - b.centavos);
}
