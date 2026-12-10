/**
 * Operações do painel no banco. Todas enviam o token do administrador;
 * o banco confere a permissão de cada uma (RLS + função eh_admin()).
 */
import { requisitar, ErroSupabase } from '../supabase.js';
import { obterToken } from './sessao.js';

async function comToken(caminho, opcoes = {}) {
  return requisitar(caminho, { ...opcoes, token: await obterToken() });
}

const porId = (id) => `id=eq.${encodeURIComponent(id)}`;

/** Com RLS, uma alteração sem permissão não dá erro: só afeta 0 linhas. Aqui isso vira erro. */
function exigirAlteracao(linhas) {
  if (!Array.isArray(linhas) || linhas.length === 0) {
    throw new ErroSupabase('Nada foi alterado: o item não existe ou você não tem permissão.', { status: 403 });
  }
}

const texto = (v) => (typeof v === 'string' ? v : '');

function normalizarProduto(linha) {
  const precos = new Map();
  for (const p of Array.isArray(linha?.precos) ? linha.precos : []) {
    if (typeof p?.supermercado_id === 'string' && Number.isInteger(p.centavos)) precos.set(p.supermercado_id, p.centavos);
  }
  return {
    id: texto(linha?.id), tipo: texto(linha?.tipo), nome: texto(linha?.nome), unidade: texto(linha?.unidade),
    categoria: texto(linha?.categoria), ativo: linha?.ativo === true, precos,
  };
}

export async function souAdmin() {
  const linhas = await comToken('/rest/v1/admins?select=user_id');
  return Array.isArray(linhas) && linhas.length > 0;
}

export async function listarTudo() {
  const [supermercados, produtos] = await Promise.all([
    comToken('/rest/v1/supermercados?select=id,nome&order=nome.asc'),
    comToken('/rest/v1/produtos?select=id,tipo,nome,unidade,categoria,ativo,precos(supermercado_id,centavos)&order=nome.asc'),
  ]);
  if (!Array.isArray(supermercados) || !Array.isArray(produtos)) throw new ErroSupabase('Resposta inesperada do servidor.');
  return {
    supermercados: supermercados.map((m) => ({ id: texto(m?.id), nome: texto(m?.nome) })),
    produtos: produtos.map(normalizarProduto),
  };
}

/** Cria ou atualiza um produto e todos os seus preços numa única transação. */
export function salvarProduto(produto, novo) {
  return comToken('/rest/v1/rpc/salvar_produto', {
    metodo: 'POST',
    corpo: {
      p_id: produto.id, p_tipo: produto.tipo, p_nome: produto.nome, p_unidade: produto.unidade, p_categoria: produto.categoria,
      p_ativo: produto.ativo, p_precos: Object.fromEntries(produto.precos), p_novo: novo,
    },
  });
}

export async function definirVisibilidade(id, ativo) {
  exigirAlteracao(await comToken(`/rest/v1/produtos?${porId(id)}&select=id`, {
    metodo: 'PATCH', corpo: { ativo }, prefer: 'return=representation',
  }));
}

export async function excluirProduto(id) {
  exigirAlteracao(await comToken(`/rest/v1/produtos?${porId(id)}&select=id`, {
    metodo: 'DELETE', prefer: 'return=representation',
  }));
}

export function criarSupermercado(supermercado) {
  return comToken('/rest/v1/supermercados', { metodo: 'POST', corpo: supermercado, prefer: 'return=minimal' });
}

export async function renomearSupermercado(id, nome) {
  exigirAlteracao(await comToken(`/rest/v1/supermercados?${porId(id)}&select=id`, {
    metodo: 'PATCH', corpo: { nome }, prefer: 'return=representation',
  }));
}

export async function excluirSupermercado(id) {
  exigirAlteracao(await comToken(`/rest/v1/supermercados?${porId(id)}&select=id`, {
    metodo: 'DELETE', prefer: 'return=representation',
  }));
}
