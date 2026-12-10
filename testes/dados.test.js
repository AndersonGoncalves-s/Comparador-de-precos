import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validarDados, DadosInvalidosError } from '../js/dados.js';

const base = () => ({
  atualizadoEm: '2026-12-08',
  supermercados: [{ id: 'mercado-a', nome: 'Mercado A' }, { id: 'mercado-b', nome: 'Mercado B' }],
  produtos: [{ id: 'arroz', nome: 'Arroz', unidade: '5 kg', categoria: 'Mercearia', precos: { 'mercado-a': 10.1, 'mercado-b': 9.99 } }],
});

test('a base real do projeto é válida', async () => {
  const json = JSON.parse(await readFile(new URL('../dados/produtos.json', import.meta.url), 'utf8'));
  assert.doesNotThrow(() => validarDados(json));
});

test('converte preços para centavos inteiros', () => {
  const { produtos } = validarDados(base());
  assert.equal(produtos[0].precos.get('mercado-a'), 1010);
  assert.equal(produtos[0].precos.get('mercado-b'), 999);
});

test('devolve objetos congelados', () => {
  const dados = validarDados(base());
  assert.ok(Object.isFrozen(dados.produtos[0]));
  assert.ok(Object.isFrozen(dados.supermercados));
});

const casosInvalidos = {
  'raiz não é objeto': () => [],
  'preço negativo': (d) => { d.produtos[0].precos['mercado-a'] = -1; },
  'preço como texto': (d) => { d.produtos[0].precos['mercado-a'] = '10'; },
  'preço infinito': (d) => { d.produtos[0].precos['mercado-a'] = Infinity; },
  'supermercado desconhecido': (d) => { d.produtos[0].precos['mercado-x'] = 5; },
  'id com caracteres perigosos': (d) => { d.produtos[0].id = '<script>'; },
  'nome vazio': (d) => { d.produtos[0].nome = '   '; },
  'nome longo demais': (d) => { d.produtos[0].nome = 'a'.repeat(200); },
  'produto repetido': (d) => { d.produtos.push({ ...d.produtos[0] }); },
  'data em formato errado': (d) => { d.atualizadoEm = '08/12/2026'; },
  'produto sem preços': (d) => { d.produtos[0].precos = {}; },
  'tipo longo demais': (d) => { d.produtos[0].tipo = 'a'.repeat(200); },
  'tipo que não é texto': (d) => { d.produtos[0].tipo = 42; },
  'tentativa de prototype pollution': (d) => { d.produtos[0].precos = JSON.parse('{"__proto__": 1}'); },
};

for (const [nome, alterar] of Object.entries(casosInvalidos)) {
  test(`rejeita: ${nome}`, () => {
    const dados = base();
    const resultado = alterar(dados) ?? dados;
    assert.throws(() => validarDados(resultado), DadosInvalidosError);
  });
}
