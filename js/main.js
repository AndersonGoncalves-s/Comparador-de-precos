/**
 * Ponto de entrada: carrega os dados, guarda o estado da tela e
 * redesenha a interface quando o usuário interage.
 *
 * Navegação: o produto escolhido fica no endereço (ex.: .../#cafe), então o
 * botão "voltar" do navegador funciona e o link pode ser compartilhado.
 */
import { carregarDados, DadosInvalidosError } from './dados.js';
import { agruparPorTipo, filtrarTipos, agruparPorCategoria, rankingPorMercado, ordenarOpcoes, calcularTotais } from './comparador.js';
import { carregarLista, salvarLista, alterarQuantidade } from './lista.js';
import { criarEstrutura, desenharInicio, desenharTipos, desenharComparacao, desenharLista, mostrarErro } from './interface.js';
import { debounce } from './dom.js';

const URL_DADOS = new URL('../dados/produtos.json', import.meta.url);
const TITULO = 'Comparador de Preços';

async function iniciar() {
  const { supermercados, produtos, atualizadoEm } = await carregarDados(URL_DADOS);
  const produtosPorId = new Map(produtos.map((p) => [p.id, p]));
  const grupos = agruparPorTipo(produtos);
  const gruposPorSlug = new Map(grupos.map((g) => [g.slug, g]));

  const estado = {
    busca: '',
    lista: carregarLista(new Set(produtosPorId.keys())),
  };

  const refs = criarEstrutura({ totalProdutos: grupos.length, totalMercados: supermercados.length, atualizadoEm });
  let inicio = null;

  /** Só aceita endereços que correspondem a um produto existente; qualquer outro volta ao início. */
  const grupoDoEndereco = () => gruposPorSlug.get(location.hash.slice(1)) ?? null;

  const atualizarTipos = () => {
    desenharTipos(inicio, agruparPorCategoria(filtrarTipos(grupos, estado.busca)));
  };

  function desenharTela() {
    const grupo = grupoDoEndereco();
    if (grupo) {
      inicio = null;
      desenharComparacao(refs, {
        grupo,
        ranking: rankingPorMercado(grupo, supermercados),
        itens: ordenarOpcoes(grupo, supermercados),
        lista: estado.lista,
        aoAdicionar: adicionar,
      });
      document.title = `${grupo.tipo} · ${TITULO}`;
    } else {
      inicio = desenharInicio(refs, {
        busca: estado.busca,
        aoBuscar: debounce((texto) => { estado.busca = texto.slice(0, 60); atualizarTipos(); }, 150),
      });
      atualizarTipos();
      document.title = TITULO;
    }
  }

  const atualizarLista = () => {
    const totais = calcularTotais(estado.lista, produtosPorId, supermercados);
    desenharLista(refs, estado.lista, produtosPorId, totais, { aoAlterar: alterar, aoLimpar: limpar });
  };

  const aposMudarLista = () => {
    salvarLista(estado.lista);
    atualizarLista();
    // Na comparação, os botões mostram a quantidade na lista; o início não precisa mudar.
    if (grupoDoEndereco()) desenharTela();
  };

  function adicionar(id) { alterarQuantidade(estado.lista, id, 1); aposMudarLista(); }
  function alterar(id, delta) { alterarQuantidade(estado.lista, id, delta); aposMudarLista(); }
  function limpar() { estado.lista.clear(); aposMudarLista(); }

  window.addEventListener('hashchange', () => {
    desenharTela();
    // Leva a pessoa ao começo da nova tela e anuncia o título para leitores de tela.
    const titulo = document.getElementById('titulo-pagina');
    if (grupoDoEndereco()) refs.conteudo.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, 0);
    titulo?.focus({ preventScroll: true });
  });

  desenharTela();
  atualizarLista();
}

iniciar().catch((erro) => {
  console.error(erro);
  mostrarErro(erro instanceof DadosInvalidosError
    ? `A base de dados tem um problema: ${erro.message}`
    : 'Verifique sua conexão e recarregue a página.');
});
