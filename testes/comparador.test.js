import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarDados } from '../js/dados.js';
import {
  normalizarTexto, gerarSlug, resumirPrecos, agruparPorTipo, filtrarTipos, agruparPorCategoria,
  lerMedida, modoDeComparacao, rankingPorMercado, ordenarOpcoes, calcularTotais,
} from '../js/comparador.js';
import { alterarQuantidade, QUANTIDADE_MAXIMA } from '../js/lista.js';

const { supermercados, produtos } = validarDados({
  supermercados: [{ id: 'a', nome: 'Mercado A' }, { id: 'b', nome: 'Mercado B' }, { id: 'c', nome: 'Mercado C' }],
  produtos: [
    { id: 'feijao', tipo: 'Feijão', nome: 'Feijão carioca', unidade: '1 kg', categoria: 'Mercearia', precos: { a: 8, b: 7 } },
    { id: 'cafe-po', tipo: 'Café', nome: 'Café em pó Marca X', unidade: '250 g', categoria: 'Mercearia', precos: { a: 11.48 } },
    { id: 'cafe-soluvel', tipo: 'Café', nome: 'Café solúvel Marca Y', unidade: '40 g', categoria: 'Mercearia', precos: { b: 4.99 } },
    { id: 'leite', nome: 'Leite integral', unidade: '1 L', categoria: 'Laticínios', precos: { a: 5, b: 6 } },
    { id: 'queijo', tipo: 'Queijo', nome: 'Queijo', unidade: 'kg', categoria: 'Laticínios', precos: { a: 40 } },
  ],
});
const porId = new Map(produtos.map((p) => [p.id, p]));
const grupos = agruparPorTipo(produtos);
const grupo = (tipo) => grupos.find((g) => g.tipo === tipo);

test('normaliza acentos e caixa', () => {
  assert.equal(normalizarTexto('  FEIJÃO Açúcar '), 'feijao acucar');
});

test('gera endereços seguros a partir do tipo', () => {
  assert.equal(gerarSlug('Aveia e granola'), 'aveia-e-granola');
  assert.equal(gerarSlug('<script>'), 'script');
  assert.equal(gerarSlug('!!!'), 'produto');
});

test('resume preços do mais barato ao mais caro', () => {
  const r = resumirPrecos(porId.get('feijao'), supermercados);
  assert.deepEqual(r.ofertas.map((o) => o.mercado.id), ['b', 'a']);
  assert.equal(r.economia, 100);
});

test('agrupa produtos pelo tipo; sem tipo, usa o nome', () => {
  assert.deepEqual(grupos.map((g) => g.tipo), ['Café', 'Feijão', 'Leite integral', 'Queijo']);
  assert.equal(grupo('Café').produtos.length, 2);
  assert.equal(grupo('Café').menor, 499);
  assert.equal(grupo('Café').totalMercados, 2);
});

test('busca encontra pelo tipo ou pelo nome dos produtos', () => {
  assert.deepEqual(filtrarTipos(grupos, 'cafe').map((g) => g.tipo), ['Café']);
  assert.deepEqual(filtrarTipos(grupos, 'marca y').map((g) => g.tipo), ['Café']);
  assert.equal(filtrarTipos(grupos, '').length, grupos.length);
});

test('separa os tipos por categoria em ordem alfabética', () => {
  const secoes = agruparPorCategoria(grupos);
  assert.deepEqual(secoes.map((s) => s.categoria), ['Laticínios', 'Mercearia']);
  assert.equal(secoes[1].grupos.length, 2);
});

test('lê a medida da embalagem', () => {
  assert.deepEqual(lerMedida('250 g'), { base: 'kg', quantidade: 0.25 });
  assert.deepEqual(lerMedida('kg'), { base: 'kg', quantidade: 1 });
  assert.deepEqual(lerMedida('1,5 L'), { base: 'L', quantidade: 1.5 });
  assert.deepEqual(lerMedida('2 x 200 ml'), { base: 'L', quantidade: 0.4 });
  assert.equal(lerMedida('68 a 72 g'), null);
  assert.equal(lerMedida('325 ml + 200 ml'), null);
  assert.equal(lerMedida('12 rolos'), null);
});

test('com tamanhos diferentes, compara pelo preço por kg', () => {
  assert.deepEqual(modoDeComparacao(grupo('Café').produtos), { porMedida: true, base: 'kg' });
  const { modo, linhas } = rankingPorMercado(grupo('Café'), supermercados);
  assert.equal(modo.porMedida, true);
  // 250 g por R$ 11,48 (R$ 45,92/kg) é mais barato que 40 g por R$ 4,99 (R$ 124,75/kg).
  assert.equal(linhas[0].mercado.id, 'a');
  assert.equal(linhas[0].porMedida, 4592);
  assert.equal(linhas[1].porMedida, 12475);
  assert.deepEqual(ordenarOpcoes(grupo('Café'), supermercados).map((i) => i.produto.id), ['cafe-po', 'cafe-soluvel']);
});

test('mesmo tamanho: compara pelo preço da embalagem e põe sem oferta no fim', () => {
  const { modo, linhas } = rankingPorMercado(grupo('Feijão'), supermercados);
  assert.equal(modo.porMedida, false);
  assert.deepEqual(linhas.map((l) => [l.mercado.id, l.centavos]), [['b', 700], ['a', 800], ['c', null]]);
});

test('totais priorizam mercado que tem todos os itens', () => {
  const lista = new Map([['feijao', 2], ['queijo', 1]]);
  const [primeiro, segundo] = calcularTotais(lista, porId, supermercados);
  assert.equal(primeiro.mercado.id, 'a');
  assert.equal(primeiro.centavos, 2 * 800 + 4000);
  assert.equal(segundo.faltando, 1);
});

test('quantidade da lista tem limites', () => {
  const lista = new Map();
  alterarQuantidade(lista, 'leite', 1);
  alterarQuantidade(lista, 'leite', 500);
  assert.equal(lista.get('leite'), QUANTIDADE_MAXIMA);
  alterarQuantidade(lista, 'leite', -QUANTIDADE_MAXIMA);
  assert.equal(lista.has('leite'), false);
});
