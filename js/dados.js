/**
 * Carregamento e validação da base de dados: o Supabase, quando configurado
 * em js/config.js, ou o arquivo local dados/produtos.json.
 *
 * Nada que vem do arquivo é usado sem antes passar por `validarDados`,
 * que confere tipos, tamanhos e formatos e devolve objetos novos e congelados.
 * Assim um JSON malformado ou adulterado nunca chega à interface.
 */

import { requisitar, supabaseConfigurado } from './supabase.js';

const LIMITES = Object.freeze({
  supermercados: 50,
  produtos: 5000,
  texto: 80,
  precoMaximoCentavos: 10_000_000, // R$ 100.000,00
});

const PADRAO_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PADRAO_DATA = /^\d{4}-\d{2}-\d{2}$/;

export class DadosInvalidosError extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'DadosInvalidosError';
  }
}

function falhar(mensagem) {
  throw new DadosInvalidosError(mensagem);
}

function ehObjeto(valor) {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function lerTexto(valor, campo, { obrigatorio = true } = {}) {
  if (valor === undefined && !obrigatorio) return '';
  if (typeof valor !== 'string') falhar(`"${campo}" deve ser um texto.`);
  const texto = valor.trim().replace(/\s+/g, ' ');
  if (obrigatorio && texto.length === 0) falhar(`"${campo}" não pode ficar vazio.`);
  if (texto.length > LIMITES.texto) falhar(`"${campo}" passa de ${LIMITES.texto} caracteres.`);
  return texto;
}

function lerId(valor, campo) {
  if (typeof valor !== 'string' || valor.length > LIMITES.texto || !PADRAO_ID.test(valor)) {
    falhar(`"${campo}" deve usar só letras minúsculas, números e hífens (ex.: "arroz-5kg").`);
  }
  return valor;
}

/** Converte reais (número) em centavos inteiros, evitando erros de ponto flutuante nas somas. */
function lerPrecoEmCentavos(valor, campo) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) falhar(`"${campo}" deve ser um número.`);
  const centavos = Math.round(valor * 100);
  if (centavos <= 0 || centavos > LIMITES.precoMaximoCentavos) falhar(`"${campo}" está fora do intervalo permitido.`);
  return centavos;
}

function validarSupermercados(lista) {
  if (!Array.isArray(lista) || lista.length === 0) falhar('"supermercados" deve ser uma lista não vazia.');
  if (lista.length > LIMITES.supermercados) falhar('Há supermercados demais na base.');

  const ids = new Set();
  return Object.freeze(lista.map((item, i) => {
    if (!ehObjeto(item)) falhar(`supermercados[${i}] deve ser um objeto.`);
    const id = lerId(item.id, `supermercados[${i}].id`);
    if (ids.has(id)) falhar(`Supermercado repetido: "${id}".`);
    ids.add(id);
    return Object.freeze({ id, nome: lerTexto(item.nome, `supermercados[${i}].nome`) });
  }));
}

function validarPrecos(precos, idsMercados, campo) {
  if (!ehObjeto(precos)) falhar(`"${campo}" deve ser um objeto.`);
  const mapa = new Map();
  // Object.keys lê só chaves próprias: "__proto__" e afins viram chaves comuns e são rejeitadas abaixo.
  for (const idMercado of Object.keys(precos)) {
    if (!idsMercados.has(idMercado)) falhar(`"${campo}" cita um supermercado desconhecido: "${idMercado}".`);
    mapa.set(idMercado, lerPrecoEmCentavos(precos[idMercado], `${campo}.${idMercado}`));
  }
  if (mapa.size === 0) falhar(`"${campo}" precisa de pelo menos um preço.`);
  return mapa;
}

function validarProdutos(lista, idsMercados) {
  if (!Array.isArray(lista)) falhar('"produtos" deve ser uma lista.');
  if (lista.length > LIMITES.produtos) falhar('Há produtos demais na base.');

  const ids = new Set();
  return Object.freeze(lista.map((item, i) => {
    const campo = `produtos[${i}]`;
    if (!ehObjeto(item)) falhar(`${campo} deve ser um objeto.`);
    const id = lerId(item.id, `${campo}.id`);
    if (ids.has(id)) falhar(`Produto repetido: "${id}".`);
    ids.add(id);
    const nome = lerTexto(item.nome, `${campo}.nome`);
    return Object.freeze({
      id,
      // "tipo" é o nome genérico da tela inicial (ex.: "Café"). Sem ele, usa o próprio nome.
      tipo: lerTexto(item.tipo, `${campo}.tipo`, { obrigatorio: false }) || nome,
      nome,
      unidade: lerTexto(item.unidade, `${campo}.unidade`, { obrigatorio: false }),
      categoria: lerTexto(item.categoria, `${campo}.categoria`),
      precos: validarPrecos(item.precos, idsMercados, `${campo}.precos`),
    });
  }));
}

/**
 * Valida o conteúdo bruto do JSON e devolve uma cópia limpa e imutável.
 * @param {unknown} bruto
 * @returns {{ atualizadoEm: string, supermercados: ReadonlyArray<{id:string,nome:string}>, produtos: ReadonlyArray<object> }}
 */
export function validarDados(bruto) {
  if (!ehObjeto(bruto)) falhar('O arquivo de dados deve conter um objeto JSON.');

  let atualizadoEm = '';
  if (bruto.atualizadoEm !== undefined) {
    if (typeof bruto.atualizadoEm !== 'string' || !PADRAO_DATA.test(bruto.atualizadoEm)) {
      falhar('"atualizadoEm" deve estar no formato AAAA-MM-DD.');
    }
    atualizadoEm = bruto.atualizadoEm;
  }

  const supermercados = validarSupermercados(bruto.supermercados);
  const idsMercados = new Set(supermercados.map((m) => m.id));
  const produtos = validarProdutos(bruto.produtos, idsMercados);

  return Object.freeze({ atualizadoEm, supermercados, produtos });
}

/** "2026-12-08T23:10:54+00:00" -> "2026-12-08" no fuso do visitante. */
function dataLocal(iso) {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '';
  const doisDigitos = (n) => String(n).padStart(2, '0');
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

/**
 * Converte as linhas que o Supabase devolve para o mesmo formato do produtos.json,
 * para que as duas fontes passem pela MESMA validação (validarDados).
 * Produtos ainda sem nenhum preço ficam de fora da vitrine.
 */
export function deLinhasSupabase(supermercados, produtos) {
  if (!Array.isArray(supermercados) || !Array.isArray(produtos)) falhar('Resposta inesperada do servidor.');

  let maisRecente = '';
  const lista = [];
  for (const produto of produtos) {
    if (!ehObjeto(produto) || !Array.isArray(produto.precos) || produto.precos.length === 0) continue;
    // Objeto sem protótipo: uma chave como "__proto__" vira só uma chave comum (e é recusada na validação).
    const precos = Object.create(null);
    for (const linha of produto.precos) {
      if (ehObjeto(linha) && typeof linha.supermercado_id === 'string' && Number.isInteger(linha.centavos)) {
        precos[linha.supermercado_id] = linha.centavos / 100;
      }
    }
    if (typeof produto.atualizado_em === 'string' && produto.atualizado_em > maisRecente) maisRecente = produto.atualizado_em;
    lista.push({ id: produto.id, tipo: produto.tipo, nome: produto.nome, unidade: produto.unidade, categoria: produto.categoria, precos });
  }

  const atualizadoEm = maisRecente && dataLocal(maisRecente);
  return {
    ...(atualizadoEm ? { atualizadoEm } : {}),
    supermercados: supermercados.map((m) => ({ id: m?.id, nome: m?.nome })),
    produtos: lista,
  };
}

async function buscarNoSupabase() {
  const [supermercados, produtos] = await Promise.all([
    requisitar('/rest/v1/supermercados?select=id,nome&order=nome.asc'),
    // O filtro ativo=true é só conveniência: o banco já esconde os inativos de visitantes (RLS).
    requisitar('/rest/v1/produtos?select=id,tipo,nome,unidade,categoria,atualizado_em,precos(supermercado_id,centavos)&ativo=is.true&order=nome.asc'),
  ]);
  return deLinhasSupabase(supermercados, produtos);
}

async function buscarArquivoLocal(url) {
  const resposta = await fetch(url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'error' });
  if (!resposta.ok) throw new Error(`Não foi possível carregar os dados (HTTP ${resposta.status}).`);
  return resposta.json();
}

/**
 * Carrega os dados do Supabase (se configurado) ou do arquivo local, e valida.
 * @param {URL} urlLocal endereço do produtos.json, usado quando não há Supabase
 */
export async function carregarDados(urlLocal) {
  const bruto = supabaseConfigurado ? await buscarNoSupabase() : await buscarArquivoLocal(urlLocal);
  return validarDados(bruto);
}
