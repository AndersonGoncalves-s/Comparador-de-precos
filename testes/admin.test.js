import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerPrecoDigitado, centavosParaCampo, gerarId, validarProduto, validarNomeSupermercado, ErroFormulario } from '../js/admin/formulario.js';
import { deLinhasSupabase, validarDados } from '../js/dados.js';

test('lê preços digitados em vários formatos', () => {
  assert.equal(lerPrecoDigitado('12,90'), 1290);
  assert.equal(lerPrecoDigitado('12.9'), 1290);
  assert.equal(lerPrecoDigitado(' R$ 7 '), 700);
  assert.equal(lerPrecoDigitado(''), null);
});

test('recusa preços inválidos', () => {
  for (const texto of ['abc', '-5', '0', '0,00', '12,999', '1.000,00', '1e3', '9999999']) {
    assert.equal(lerPrecoDigitado(texto), undefined, texto);
  }
});

test('formata centavos para o campo', () => {
  assert.equal(centavosParaCampo(1290), '12,90');
  assert.equal(centavosParaCampo(5), '0,05');
});

test('gera ids seguros e sem repetição', () => {
  assert.equal(gerarId('Pão de Forma 500g'), 'pao-de-forma-500g');
  assert.equal(gerarId('<script>alert(1)</script>'), 'script-alert-1-script');
  assert.equal(gerarId('!!!'), 'item');
  assert.equal(gerarId('Leite', new Set(['leite', 'leite-2'])), 'leite-3');
  assert.match(gerarId('a'.repeat(200)), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

const mercados = [{ id: 'a', nome: 'Mercado A' }, { id: 'b', nome: 'Mercado B' }];

test('valida produto do formulário', () => {
  const produto = validarProduto({
    nome: '  Pão   de forma ', unidade: '500 g', categoria: 'Padaria', ativo: true,
    precos: [{ mercado: mercados[0], texto: '8,99' }, { mercado: mercados[1], texto: '' }],
  });
  assert.equal(produto.nome, 'Pão de forma');
  assert.equal(produto.tipo, 'Pão de forma', 'sem tipo, usa o nome');
  assert.deepEqual([...produto.precos], [['a', 899]]);
  assert.equal(validarProduto({ ...base(), tipo: '  Pão ' }).tipo, 'Pão');
});

function base() {
  return { tipo: '', nome: 'X', unidade: '', categoria: 'C', ativo: true, precos: [{ mercado: mercados[0], texto: '1' }] };
}

test('produto precisa de nome, categoria e um preço válido', () => {
  const base = { nome: 'X', unidade: '', categoria: 'C', ativo: true, precos: [{ mercado: mercados[0], texto: '1' }] };
  assert.throws(() => validarProduto({ ...base, nome: ' ' }), ErroFormulario);
  assert.throws(() => validarProduto({ ...base, categoria: '' }), ErroFormulario);
  assert.throws(() => validarProduto({ ...base, precos: [{ mercado: mercados[0], texto: '' }] }), /pelo menos um/);
  assert.throws(() => validarProduto({ ...base, precos: [{ mercado: mercados[0], texto: 'dez' }] }), /Mercado A/);
  assert.throws(() => validarNomeSupermercado('a'.repeat(81)), ErroFormulario);
});

test('converte a resposta do Supabase para o formato validado', () => {
  const bruto = deLinhasSupabase(
    [{ id: 'a', nome: 'Mercado A' }],
    [
      { id: 'leite', tipo: '', nome: 'Leite', unidade: '1 L', categoria: 'Laticínios', atualizado_em: '2026-12-08T15:00:00+00:00', precos: [{ supermercado_id: 'a', centavos: 499 }] },
      { id: 'sem-preco', nome: 'Sem preço', unidade: '', categoria: 'X', precos: [] },
    ],
  );
  const dados = validarDados(bruto);
  assert.equal(dados.produtos.length, 1);
  assert.equal(dados.produtos[0].precos.get('a'), 499);
  assert.equal(dados.produtos[0].tipo, 'Leite', 'tipo vazio no banco usa o nome');
  assert.match(dados.atualizadoEm, /^\d{4}-\d{2}-\d{2}$/);
});

test('resposta do Supabase com chave maliciosa é recusada', () => {
  const bruto = deLinhasSupabase(
    [{ id: 'a', nome: 'A' }],
    [{ id: 'x', nome: 'X', unidade: '', categoria: 'C', precos: [{ supermercado_id: '__proto__', centavos: 100 }] }],
  );
  assert.throws(() => validarDados(bruto), /desconhecido/);
});
