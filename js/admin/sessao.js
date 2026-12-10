/**
 * Login do administrador pelo Supabase Auth.
 *
 * A sessão fica no sessionStorage (e não no localStorage): ela some quando a aba
 * é fechada. O token de acesso dura cerca de 1 hora e é renovado sozinho.
 * Importante: o login só identifica a pessoa. Quem decide o que ela pode fazer
 * é o banco de dados (RLS), então mexer no JavaScript não dá acesso a nada.
 */
import { requisitar, ErroSupabase } from '../supabase.js';

const CHAVE = 'comparador-precos:sessao:v1';
const MARGEM_RENOVACAO_MS = 60_000;

function lerSalva() {
  try {
    const s = JSON.parse(sessionStorage.getItem(CHAVE) ?? 'null');
    const valida = s && typeof s.token === 'string' && typeof s.renovacao === 'string'
      && Number.isFinite(s.expiraEm) && typeof s.email === 'string';
    return valida ? s : null;
  } catch {
    return null;
  }
}

let atual = lerSalva();

function limpar() {
  atual = null;
  try { sessionStorage.removeItem(CHAVE); } catch { /* sem armazenamento: nada a limpar */ }
}

function guardar(resposta) {
  const sessao = {
    token: resposta?.access_token,
    renovacao: resposta?.refresh_token,
    expiraEm: Date.now() + Number(resposta?.expires_in) * 1000,
    email: String(resposta?.user?.email ?? ''),
  };
  if (typeof sessao.token !== 'string' || typeof sessao.renovacao !== 'string' || !Number.isFinite(sessao.expiraEm)) {
    throw new ErroSupabase('Resposta de login inesperada.');
  }
  atual = sessao;
  try { sessionStorage.setItem(CHAVE, JSON.stringify(sessao)); } catch { /* segue só na memória */ }
  return sessao;
}

export function sessaoAtual() {
  return atual;
}

export async function entrar(email, senha) {
  try {
    return guardar(await requisitar('/auth/v1/token?grant_type=password', {
      metodo: 'POST', corpo: { email, password: senha },
    }));
  } catch (erro) {
    // Mensagem genérica: não revela se o e-mail existe ou não.
    if (erro instanceof ErroSupabase && erro.status === 400) {
      throw new ErroSupabase('E-mail ou senha incorretos.', erro);
    }
    throw erro;
  }
}

/** Devolve um token válido, renovando a sessão se estiver perto de expirar. */
export async function obterToken() {
  if (!atual) throw new ErroSupabase('Sua sessão terminou. Entre novamente.', { status: 401 });
  if (Date.now() < atual.expiraEm - MARGEM_RENOVACAO_MS) return atual.token;
  try {
    return guardar(await requisitar('/auth/v1/token?grant_type=refresh_token', {
      metodo: 'POST', corpo: { refresh_token: atual.renovacao },
    })).token;
  } catch {
    limpar();
    throw new ErroSupabase('Sua sessão expirou. Entre novamente.', { status: 401 });
  }
}

export async function sair() {
  const sessao = atual;
  limpar();
  if (sessao) {
    try { await requisitar('/auth/v1/logout', { metodo: 'POST', token: sessao.token }); } catch { /* sessão local já foi apagada */ }
  }
}
