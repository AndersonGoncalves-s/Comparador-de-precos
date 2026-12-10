/**
 * Cliente mínimo da API REST do Supabase, feito com `fetch` (sem bibliotecas).
 *
 * - /rest/v1/...  → tabelas e funções do banco (PostgREST)
 * - /auth/v1/...  → login e renovação da sessão
 *
 * Mensagens de erro do servidor nunca são mostradas cruas: são traduzidas
 * para textos fixos, para não expor detalhes internos do banco.
 */
import { SUPABASE } from './config.js';

const PADRAO_URL = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;

if (/^sb_secret_/.test(SUPABASE.chavePublica) || /service_role/.test(SUPABASE.chavePublica)) {
  throw new Error('js/config.js contém uma chave SECRETA. Use apenas a chave pública.');
}

export const supabaseConfigurado = PADRAO_URL.test(SUPABASE.url) && SUPABASE.chavePublica.length >= 20;

export class ErroSupabase extends Error {
  constructor(mensagem, { status = 0, codigo = '' } = {}) {
    super(mensagem);
    this.name = 'ErroSupabase';
    this.status = status;
    this.codigo = codigo;
  }
}

const MENSAGENS = {
  23505: 'Já existe um item com esse nome.',
  23503: 'Um dos itens escolhidos não existe mais. Recarregue a página.',
  23514: 'Algum valor está fora do formato permitido.',
  42501: 'Você não tem permissão para essa ação.',
  P0002: 'Esse item não existe mais. Recarregue a página.',
};

function mensagemDoErro(status, codigo) {
  if (MENSAGENS[codigo]) return MENSAGENS[codigo];
  if (status === 401) return 'Sua sessão expirou. Entre novamente.';
  if (status === 403) return MENSAGENS[42501];
  if (status === 429) return 'Muitas tentativas. Aguarde alguns minutos.';
  return 'O servidor recusou a operação. Tente novamente.';
}

/**
 * Faz uma requisição ao Supabase e devolve o JSON da resposta (ou null).
 * @param {string} caminho  ex.: '/rest/v1/produtos?select=id'
 * @param {{ metodo?: string, corpo?: unknown, token?: string, prefer?: string }} [opcoes]
 */
export async function requisitar(caminho, { metodo = 'GET', corpo, token, prefer } = {}) {
  if (!supabaseConfigurado) throw new ErroSupabase('O Supabase não está configurado.');

  const cabecalhos = { apikey: SUPABASE.chavePublica, Accept: 'application/json' };
  // A chave antiga (JWT "anon") também vai no Authorization; a nova "publishable" não.
  const portador = token ?? (SUPABASE.chavePublica.startsWith('eyJ') ? SUPABASE.chavePublica : '');
  if (portador) cabecalhos.Authorization = `Bearer ${portador}`;
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  if (prefer) cabecalhos.Prefer = prefer;

  let resposta;
  try {
    resposta = await fetch(SUPABASE.url + caminho, {
      method: metodo,
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      credentials: 'omit', // outro domínio: nenhum cookie do site é enviado
      redirect: 'error',
      cache: 'no-store',
    });
  } catch {
    throw new ErroSupabase('Não foi possível conectar ao servidor. Verifique sua internet.');
  }

  const texto = await resposta.text();
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { dados = null; }

  if (!resposta.ok) {
    const codigo = String(dados?.code ?? dados?.error_code ?? '');
    throw new ErroSupabase(mensagemDoErro(resposta.status, codigo), { status: resposta.status, codigo });
  }
  return dados;
}
