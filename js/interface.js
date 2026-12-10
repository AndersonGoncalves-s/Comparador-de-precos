/**
 * Montagem da interface. Cada função recebe os dados já validados e devolve
 * elementos prontos; quem decide quando redesenhar é o main.js.
 *
 * Telas:
 * - Início: "Escolha um produto", com os tipos (Café, Arroz…) separados por categoria.
 * - Comparação: o menor preço do tipo escolhido em cada supermercado e todas as opções.
 */
import { el, formatarCentavos, formatarData } from './dom.js';
import { QUANTIDADE_MAXIMA } from './lista.js';

function plural(n, singular, pluralForma) {
  return `${n} ${n === 1 ? singular : pluralForma}`;
}

/** Cria o esqueleto fixo da página e devolve referências aos pontos que mudam. */
export function criarEstrutura({ totalProdutos, totalMercados, atualizadoEm }) {
  const conteudo = el('section', { class: 'vitrine', 'aria-label': 'Comparador' });
  const painelLista = el('div', { class: 'painel-lista' });

  const pagina = el('div', { class: 'pagina' }, [
    el('header', { class: 'topo' }, [
      el('div', { class: 'topo-conteudo' }, [
        el('div', { class: 'topo-texto' }, [
          el('h1', {}, [el('a', { href: '#', class: 'topo-link', text: 'Comparador de Preços' })]),
          el('p', { class: 'subtitulo', text: `${plural(totalProdutos, 'produto', 'produtos')} em ${plural(totalMercados, 'supermercado', 'supermercados')}` }),
          atualizadoEm && el('p', { class: 'atualizado', text: `Preços atualizados em ${formatarData(atualizadoEm)}` }),
        ]),
        el('img', {
          class: 'topo-ilustracao', src: 'img/supermercado.svg', alt: 'Ilustração de um supermercado fictício',
          width: 440, height: 280, decoding: 'async',
        }),
      ]),
    ]),
    el('main', { class: 'conteudo' }, [
      conteudo,
      el('aside', { class: 'lista-compras', 'aria-labelledby': 'titulo-lista' }, [
        el('h2', { id: 'titulo-lista', text: 'Minha lista' }),
        painelLista,
      ]),
    ]),
    el('footer', { class: 'rodape' }, [
      'Trabalho acadêmico · preços retirados de anúncios e sujeitos a alteração. · ',
      el('a', { href: 'admin.html', class: 'link-discreto', text: 'Área do administrador' }),
    ]),
  ]);

  document.body.replaceChildren(pagina);
  return { conteudo, painelLista };
}

// ---------- Tela inicial ----------

/**
 * Desenha o topo da tela inicial (título e busca) e devolve onde ficam os tipos.
 * A lista de tipos é redesenhada à parte, para o campo de busca não perder o foco.
 */
export function desenharInicio(refs, { busca, aoBuscar }) {
  const campo = el('input', {
    id: 'busca', type: 'search', class: 'campo', placeholder: 'Ex.: café, arroz, frango…',
    autocomplete: 'off', maxlength: 60, spellcheck: false, value: busca,
    on: { input: (e) => aoBuscar(e.target.value) },
  });
  const resumo = el('p', { class: 'resumo', role: 'status', 'aria-live': 'polite' });
  const lista = el('div', { class: 'secoes-tipos' });

  refs.conteudo.replaceChildren(
    el('div', { class: 'controles controles--inicio' }, [
      el('h2', { class: 'titulo-secao', id: 'titulo-pagina', tabindex: -1, text: 'Escolha um produto' }),
      el('div', { class: 'controle' }, [el('label', { for: 'busca', text: 'Buscar' }), campo]),
    ]),
    resumo,
    lista,
  );
  return { campo, resumo, lista };
}

export function desenharTipos(inicio, secoes) {
  const total = secoes.reduce((soma, s) => soma + s.grupos.length, 0);
  inicio.resumo.textContent = total ? plural(total, 'produto para comparar', 'produtos para comparar') : '';

  if (total === 0) {
    inicio.lista.replaceChildren(el('p', { class: 'vazio vazio--centro', text: 'Nenhum produto encontrado. Tente outro nome.' }));
    return;
  }

  inicio.lista.replaceChildren(...secoes.map(({ categoria, grupos }) => el('section', { class: 'secao-tipos' }, [
    el('h3', { class: 'secao-titulo', text: categoria }),
    el('ul', { class: 'tipos' }, grupos.map((grupo) => el('li', {}, [
      el('a', { class: 'tipo', href: `#${grupo.slug}` }, [
        el('span', { class: 'tipo-nome', text: grupo.tipo }),
        el('span', { class: 'tipo-preco', text: `a partir de ${formatarCentavos(grupo.menor)}` }),
        el('span', { class: 'tipo-info', text: `${plural(grupo.produtos.length, 'opção', 'opções')} · ${plural(grupo.totalMercados, 'mercado', 'mercados')}` }),
      ]),
    ]))),
  ])));
}

// ---------- Tela de comparação ----------

function criarCartao({ produto, resumo }, quantidadeNaLista, aoAdicionar) {
  const linhas = resumo.ofertas.map(({ mercado, centavos }) => {
    const melhor = centavos === resumo.menor && resumo.ofertas.length > 1;
    return el('li', { class: melhor ? 'preco preco--melhor' : 'preco' }, [
      el('div', { class: 'preco-info' }, [
        el('span', { class: 'preco-mercado', text: mercado.nome }),
        melhor && el('span', { class: 'selo', text: 'Mais barato' }),
      ]),
      el('span', { class: 'preco-valor', text: formatarCentavos(centavos) }),
    ]);
  });

  return el('li', { class: 'cartao' }, [
    el('div', { class: 'cartao-topo' }, [
      el('span', { class: 'categoria', text: produto.categoria }),
      el('h4', { class: 'cartao-nome' }, [produto.nome, produto.unidade && el('span', { class: 'unidade', text: ` · ${produto.unidade}` })]),
    ]),
    el('ul', { class: 'precos', 'aria-label': `Preços de ${produto.nome}` }, linhas),
    resumo.economia > 0
      ? el('p', { class: 'economia', text: `Economize até ${formatarCentavos(resumo.economia)}` })
      : el('p', { class: 'economia economia--neutra', text: resumo.ofertas.length > 1 ? 'Mesmo preço em todos' : 'Só neste supermercado' }),
    el('button', {
      type: 'button', class: quantidadeNaLista ? 'botao botao--na-lista' : 'botao',
      text: quantidadeNaLista ? `Na lista (${quantidadeNaLista}) · adicionar +1` : 'Adicionar à lista',
      on: { click: () => aoAdicionar(produto.id) },
    }),
  ]);
}

function criarRanking({ modo, linhas }) {
  const comOferta = linhas.filter((r) => r.produto).length;
  return el('section', { class: 'ranking', 'aria-labelledby': 'titulo-ranking' }, [
    el('h3', { id: 'titulo-ranking', class: 'ranking-titulo', text: 'Menor preço em cada supermercado' }),
    modo.porMedida && el('p', {
      class: 'ranking-nota',
      text: `As embalagens têm tamanhos diferentes, então a comparação é pelo preço por ${modo.base === 'kg' ? 'quilo' : 'litro'}.`,
    }),
    el('ol', { class: 'ranking-lista' }, linhas.map(({ mercado, produto, centavos, porMedida }, i) => {
      const melhor = i === 0 && produto && comOferta > 1;
      const classe = ['ranking-item', melhor && 'ranking-item--melhor', !produto && 'ranking-item--sem'].filter(Boolean).join(' ');
      return el('li', { class: classe }, [
        el('div', { class: 'ranking-info' }, [
          el('span', { class: 'ranking-mercado' }, [mercado.nome, melhor && el('span', { class: 'selo', text: 'Mais barato' })]),
          el('span', {
            class: 'ranking-produto',
            text: produto ? `${produto.nome}${produto.unidade ? ` · ${produto.unidade}` : ''}` : 'Sem oferta deste produto',
          }),
        ]),
        produto && el('div', { class: 'ranking-precos' }, [
          el('span', { class: 'ranking-valor', text: formatarCentavos(centavos) }),
          porMedida !== null && el('span', { class: 'ranking-medida', text: `${formatarCentavos(porMedida)}/${modo.base}` }),
        ]),
      ]);
    })),
  ]);
}

export function desenharComparacao(refs, { grupo, ranking, itens, lista, aoAdicionar }) {
  refs.conteudo.replaceChildren(
    el('a', { href: '#', class: 'voltar', text: '← Escolher outro produto' }),
    el('div', { class: 'cabecalho-tipo' }, [
      el('h2', { class: 'titulo-secao', id: 'titulo-pagina', tabindex: -1, text: grupo.tipo }),
      el('p', { class: 'resumo', text: `${plural(grupo.produtos.length, 'opção', 'opções')} em ${plural(grupo.totalMercados, 'supermercado', 'supermercados')}` }),
    ]),
    criarRanking(ranking),
    el('h3', { class: 'titulo-opcoes', text: 'Todas as opções' }),
    el('ul', { class: 'grade', 'aria-label': `Opções de ${grupo.tipo}` },
      itens.map((item) => criarCartao(item, lista.get(item.produto.id), aoAdicionar))),
  );
}

// ---------- Lista de compras ----------

function criarItemLista(produto, quantidade, aoAlterar) {
  return el('li', { class: 'item' }, [
    el('span', { class: 'item-nome', text: produto.nome }),
    el('div', { class: 'quantidade' }, [
      el('button', { type: 'button', class: 'botao-qtd', 'aria-label': `Diminuir ${produto.nome}`, text: '−', on: { click: () => aoAlterar(produto.id, -1) } }),
      el('span', { class: 'qtd', 'aria-label': 'Quantidade', text: String(quantidade) }),
      el('button', {
        type: 'button', class: 'botao-qtd', 'aria-label': `Aumentar ${produto.nome}`, text: '+',
        disabled: quantidade >= QUANTIDADE_MAXIMA, on: { click: () => aoAlterar(produto.id, 1) },
      }),
    ]),
  ]);
}

export function desenharLista(refs, lista, produtosPorId, totais, { aoAlterar, aoLimpar }) {
  if (lista.size === 0) {
    refs.painelLista.replaceChildren(
      el('p', { class: 'vazio', text: 'Escolha um produto e adicione as opções que quiser para descobrir em qual supermercado sua compra sai mais barata.' }),
    );
    return;
  }

  const itens = [...lista].map(([id, qtd]) => criarItemLista(produtosPorId.get(id), qtd, aoAlterar));

  const linhasTotais = totais.map(({ mercado, centavos, faltando }, i) => {
    const melhor = i === 0 && faltando === 0;
    return el('li', { class: melhor ? 'total total--melhor' : 'total' }, [
      el('div', { class: 'total-info' }, [
        el('span', { class: 'total-mercado', text: mercado.nome }),
        melhor && el('span', { class: 'selo', text: 'Melhor opção' }),
        faltando > 0 && el('span', { class: 'aviso', text: `não vende ${plural(faltando, 'item', 'itens')}` }),
      ]),
      el('span', { class: 'total-valor', text: formatarCentavos(centavos) }),
    ]);
  });

  refs.painelLista.replaceChildren(
    el('ul', { class: 'itens' }, itens),
    el('h3', { class: 'titulo-totais', text: 'Total por supermercado' }),
    el('ul', { class: 'totais' }, linhasTotais),
    el('button', { type: 'button', class: 'botao botao--secundario', text: 'Limpar lista', on: { click: aoLimpar } }),
  );
}

export function mostrarErro(mensagem) {
  document.body.replaceChildren(
    el('div', { class: 'erro', role: 'alert' }, [
      el('h1', { text: 'Não foi possível abrir o comparador' }),
      el('p', { text: mensagem }),
    ]),
  );
}
