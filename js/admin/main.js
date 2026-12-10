/**
 * Ponto de entrada do painel do administrador (admin.html).
 * Decide qual tela mostrar: aviso, login ou painel.
 */
import { supabaseConfigurado, ErroSupabase } from '../supabase.js';
import { entrar, sair, sessaoAtual } from './sessao.js';
import * as api from './api.js';
import { telaAviso, telaLogin, telaPainel } from './telas.js';

const estado = { aba: 'produtos' };

function mostrarLogin(mensagem = '') {
  telaLogin({
    mensagem,
    aoEntrar: async (email, senha) => {
      await entrar(email, senha);
      if (!(await api.souAdmin())) {
        await sair();
        throw new ErroSupabase('Esta conta não tem acesso de administrador.', { status: 403 });
      }
      await abrirPainel();
    },
  });
}

const acoes = {
  salvarProduto: api.salvarProduto,
  definirVisibilidade: api.definirVisibilidade,
  excluirProduto: api.excluirProduto,
  criarSupermercado: api.criarSupermercado,
  renomearSupermercado: api.renomearSupermercado,
  excluirSupermercado: api.excluirSupermercado,
  recarregar: (aviso) => abrirPainel(aviso),
  trocarAba: (aba) => { estado.aba = aba; },
  sessaoExpirada: (mensagem) => mostrarLogin(mensagem),
  sair: async () => { await sair(); mostrarLogin(); },
};

async function abrirPainel(aviso = '') {
  const dados = await api.listarTudo();
  telaPainel(dados, { email: sessaoAtual()?.email ?? '', aba: estado.aba, aviso, acoes });
}

async function iniciar() {
  if (!supabaseConfigurado) {
    telaAviso(
      'Painel desativado',
      'O banco de dados ainda não foi configurado. Preencha js/config.js com os dados do seu projeto Supabase (veja o README).',
    );
    return;
  }
  if (!sessaoAtual()) {
    mostrarLogin();
    return;
  }
  try {
    await abrirPainel();
  } catch {
    await sair();
    mostrarLogin('Entre novamente para continuar.');
  }
}

iniciar();
