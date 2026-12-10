/**
 * Telas do painel: aviso, login e painel (produtos e supermercados).
 * Assim como no site, todo texto entra por textContent (via el()).
 */
import { el } from '../dom.js';
import { ErroSupabase } from '../supabase.js';
import { normalizarTexto } from '../comparador.js';
import { ErroFormulario, centavosParaCampo, gerarId, validarProduto, validarNomeSupermercado } from './formulario.js';

// ---------- Utilitários ----------

let aoSessaoExpirada = () => {};

function mensagemDe(erro) {
  return erro instanceof ErroFormulario || erro instanceof ErroSupabase
    ? erro.message
    : 'Ocorreu um erro inesperado. Tente novamente.';
}

function definirStatus(alvo, texto, tipo = '') {
  alvo.textContent = texto;
  alvo.className = tipo ? `status status--${tipo}` : 'status';
}

/** Roda uma ação mostrando o andamento; trata sessão expirada e erros num lugar só. */
async function executar(botao, status, tarefa, { progresso = 'Salvando…', sucesso = '' } = {}) {
  botao.disabled = true;
  definirStatus(status, progresso);
  try {
    await tarefa();
    definirStatus(status, sucesso, sucesso ? 'ok' : '');
    return true;
  } catch (erro) {
    if (erro instanceof ErroSupabase && erro.status === 401) {
      aoSessaoExpirada(erro.message);
    } else {
      if (!(erro instanceof ErroFormulario || erro instanceof ErroSupabase)) console.error(erro);
      definirStatus(status, mensagemDe(erro), 'erro');
    }
    return false;
  } finally {
    botao.disabled = false;
  }
}

/** Botão de exclusão em dois cliques (sem a caixa confirm() do navegador). */
function botaoExcluir(rotulo, acao, { desativado = false } = {}) {
  const botao = el('button', { type: 'button', class: 'botao botao--perigo', text: rotulo, disabled: desativado });
  let armado = false;
  let temporizador;
  const desarmar = () => { armado = false; botao.textContent = rotulo; botao.classList.remove('armado'); };
  botao.addEventListener('click', () => {
    if (!armado) {
      armado = true;
      botao.textContent = 'Clique de novo para confirmar';
      botao.classList.add('armado');
      temporizador = setTimeout(desarmar, 4000);
      return;
    }
    clearTimeout(temporizador);
    desarmar();
    acao(botao);
  });
  return botao;
}

function cabecalho({ email, aoSair } = {}) {
  return el('header', { class: 'adm-topo' }, [
    el('div', { class: 'adm-topo-conteudo' }, [
      el('div', {}, [
        el('p', { class: 'adm-sobretitulo', text: 'Comparador de Preços' }),
        el('h1', { text: 'Painel do administrador' }),
      ]),
      el('div', { class: 'adm-usuario' }, [
        email && el('span', { class: 'adm-email', text: email }),
        el('a', { href: './', class: 'botao botao--claro', text: 'Ver site' }),
        aoSair && el('button', { type: 'button', class: 'botao botao--claro', text: 'Sair', on: { click: aoSair } }),
      ]),
    ]),
  ]);
}

// ---------- Aviso e login ----------

export function telaAviso(titulo, texto) {
  document.body.replaceChildren(
    cabecalho(),
    el('main', { class: 'adm-centro' }, [
      el('div', { class: 'adm-caixa' }, [el('h2', { text: titulo }), texto && el('p', { class: 'adm-texto', text: texto })]),
    ]),
  );
}

export function telaLogin({ mensagem = '', aoEntrar }) {
  const email = el('input', { id: 'email', type: 'email', class: 'campo', autocomplete: 'username', required: true, maxlength: 254 });
  const senha = el('input', { id: 'senha', type: 'password', class: 'campo', autocomplete: 'current-password', required: true, maxlength: 128 });
  const botao = el('button', { type: 'submit', class: 'botao', text: 'Entrar' });
  const status = el('p', { class: 'status', role: 'alert' });
  if (mensagem) definirStatus(status, mensagem, 'erro');

  const formulario = el('form', {
    class: 'adm-caixa adm-login',
    on: {
      submit: async (evento) => {
        evento.preventDefault();
        const ok = await executar(botao, status, () => aoEntrar(email.value.trim(), senha.value), { progresso: 'Entrando…' });
        if (!ok) senha.value = '';
      },
    },
  }, [
    el('h2', { text: 'Entrar' }),
    el('p', { class: 'adm-texto', text: 'Acesso restrito ao administrador do comparador.' }),
    el('div', { class: 'controle' }, [el('label', { for: 'email', text: 'E-mail' }), email]),
    el('div', { class: 'controle' }, [el('label', { for: 'senha', text: 'Senha' }), senha]),
    botao,
    status,
  ]);

  document.body.replaceChildren(cabecalho(), el('main', { class: 'adm-centro' }, [formulario]));
  email.focus();
}

// ---------- Produtos ----------

function cartaoProduto(produto, supermercados, contexto) {
  const { acoes, idsProdutos, aoRemover } = contexto;
  const novo = produto === null;
  const base = produto ?? { id: '', tipo: '', nome: '', unidade: '', categoria: '', ativo: true, precos: new Map() };
  const pid = novo ? 'novo-produto' : `p-${base.id}`;

  const nome = el('input', { id: `${pid}-nome`, class: 'campo campo--destaque', value: base.nome, maxlength: 80, required: true, autocomplete: 'off', placeholder: 'Nome do produto' });
  const tipo = el('input', { id: `${pid}-tipo`, class: 'campo', value: base.tipo, maxlength: 80, list: 'tipos', autocomplete: 'off', placeholder: 'ex.: Café' });
  const categoria = el('input', { id: `${pid}-categoria`, class: 'campo', value: base.categoria, maxlength: 80, required: true, list: 'categorias', autocomplete: 'off' });
  const unidade = el('input', { id: `${pid}-unidade`, class: 'campo', value: base.unidade, maxlength: 80, autocomplete: 'off', placeholder: 'ex.: 1 kg' });
  const visivel = el('input', { id: `${pid}-visivel`, type: 'checkbox', class: 'interruptor-entrada', checked: base.ativo });
  const status = el('p', { class: 'status', 'aria-live': 'polite' });

  const camposPreco = supermercados.map((mercado) => ({
    mercado,
    entrada: el('input', {
      id: `${pid}-preco-${mercado.id}`, class: 'campo campo--preco', inputmode: 'decimal', autocomplete: 'off', maxlength: 12,
      placeholder: 'não vende', value: base.precos.has(mercado.id) ? centavosParaCampo(base.precos.get(mercado.id)) : '',
    }),
  }));

  const salvar = el('button', { type: 'submit', class: 'botao', text: novo ? 'Criar produto' : 'Salvar' });

  const cartao = el('form', {
    class: base.ativo ? 'adm-cartao' : 'adm-cartao adm-cartao--oculto',
    'data-busca': normalizarTexto(`${base.nome} ${base.tipo} ${base.categoria}`),
    'aria-label': novo ? 'Novo produto' : `Produto ${base.nome}`,
    on: {
      submit: (evento) => {
        evento.preventDefault();
        executar(salvar, status, async () => {
          const dados = validarProduto({
            tipo: tipo.value, nome: nome.value, unidade: unidade.value, categoria: categoria.value, ativo: visivel.checked,
            precos: camposPreco.map(({ mercado, entrada }) => ({ mercado, texto: entrada.value })),
          });
          const id = novo ? gerarId(dados.nome, idsProdutos) : base.id;
          await acoes.salvarProduto({ ...dados, id }, novo);
          if (novo) await acoes.recarregar(`Produto "${dados.nome}" criado.`);
        }, { sucesso: 'Alterações salvas.' });
      },
    },
  }, [
    el('div', { class: 'adm-cartao-topo' }, [
      el('label', { for: `${pid}-nome`, class: 'visualmente-oculto', text: 'Nome do produto' }),
      nome,
      el('label', { class: 'interruptor', for: `${pid}-visivel` }, [visivel, el('span', { class: 'interruptor-trilho', 'aria-hidden': 'true' }), 'Visível no site']),
    ]),
    el('div', { class: 'controle' }, [
      el('label', { for: `${pid}-tipo`, text: 'Tipo (nome na tela inicial)' }),
      tipo,
    ]),
    el('div', { class: 'adm-linha' }, [
      el('div', { class: 'controle' }, [el('label', { for: `${pid}-categoria`, text: 'Categoria' }), categoria]),
      el('div', { class: 'controle' }, [el('label', { for: `${pid}-unidade`, text: 'Unidade' }), unidade]),
    ]),
    el('fieldset', { class: 'adm-precos' }, [
      el('legend', { text: 'Preços (R$)' }),
      ...camposPreco.map(({ mercado, entrada }) => el('div', { class: 'controle' }, [el('label', { for: entrada.id, text: mercado.nome }), entrada])),
    ]),
    el('div', { class: 'adm-acoes' }, [
      status,
      novo
        ? el('button', { type: 'button', class: 'botao botao--secundario', text: 'Cancelar', on: { click: () => aoRemover(cartao) } })
        : botaoExcluir('Excluir', (botao) => executar(botao, status, async () => {
          await acoes.excluirProduto(base.id);
          aoRemover(cartao);
        }, { progresso: 'Excluindo…' })),
      salvar,
    ]),
  ]);

  // Em produtos já salvos, ligar/desligar a visibilidade vale na hora.
  if (!novo) {
    visivel.addEventListener('change', async () => {
      const desejado = visivel.checked;
      const ok = await executar(visivel, status, () => acoes.definirVisibilidade(base.id, desejado), {
        sucesso: desejado ? 'Produto visível no site.' : 'Produto escondido do site.',
      });
      if (!ok) visivel.checked = !desejado;
      cartao.classList.toggle('adm-cartao--oculto', !visivel.checked);
    });
  }
  return cartao;
}

function secaoProdutos({ produtos, supermercados }, acoes) {
  const grade = el('div', { class: 'adm-grade' });
  const contador = el('p', { class: 'resumo', 'aria-live': 'polite' });
  const idsProdutos = new Set(produtos.map((p) => p.id));
  const ordenar = (lista) => [...new Set(lista)].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const categorias = ordenar(produtos.map((p) => p.categoria));
  const tipos = ordenar(produtos.map((p) => p.tipo));

  const busca = el('input', { id: 'adm-busca', type: 'search', class: 'campo', placeholder: 'Buscar produto…', maxlength: 60, autocomplete: 'off' });
  const filtro = el('select', { id: 'adm-filtro', class: 'campo' }, [
    el('option', { value: 'todos', text: 'Todos' }),
    el('option', { value: 'visiveis', text: 'Visíveis no site' }),
    el('option', { value: 'ocultos', text: 'Escondidos' }),
  ]);

  const filtrar = () => {
    const termos = normalizarTexto(busca.value.slice(0, 60)).split(' ').filter(Boolean);
    let visiveis = 0;
    for (const cartao of grade.children) {
      if (!cartao.dataset.busca) continue; // cartão de produto novo sempre aparece
      const oculto = cartao.classList.contains('adm-cartao--oculto');
      const passaFiltro = filtro.value === 'todos' || (filtro.value === 'ocultos') === oculto;
      const mostra = passaFiltro && termos.every((t) => cartao.dataset.busca.includes(t));
      cartao.hidden = !mostra;
      if (mostra) visiveis += 1;
    }
    contador.textContent = `${visiveis} de ${grade.querySelectorAll('[data-busca]:not([data-busca=""])').length} produtos`;
  };

  const aoRemover = (cartao) => { cartao.remove(); filtrar(); };
  const contexto = { acoes, idsProdutos, aoRemover };

  const botaoNovo = el('button', {
    type: 'button', class: 'botao', text: '+ Novo produto',
    disabled: supermercados.length === 0,
    on: {
      click: () => {
        const existente = grade.querySelector('[aria-label="Novo produto"]');
        if (existente) { existente.querySelector('input').focus(); return; }
        const cartao = cartaoProduto(null, supermercados, contexto);
        grade.prepend(cartao);
        cartao.querySelector('input').focus();
      },
    },
  });

  grade.replaceChildren(...produtos.map((p) => cartaoProduto(p, supermercados, contexto)));
  busca.addEventListener('input', filtrar);
  filtro.addEventListener('change', filtrar);
  filtrar();

  return el('section', { id: 'aba-produtos', class: 'adm-secao', role: 'tabpanel', 'aria-labelledby': 'guia-produtos' }, [
    el('datalist', { id: 'categorias' }, categorias.map((c) => el('option', { value: c }))),
    el('datalist', { id: 'tipos' }, tipos.map((t) => el('option', { value: t }))),
    el('div', { class: 'controles adm-ferramentas' }, [
      el('div', { class: 'controle controle--busca' }, [el('label', { for: 'adm-busca', text: 'Buscar' }), busca]),
      el('div', { class: 'controle' }, [el('label', { for: 'adm-filtro', text: 'Mostrar' }), filtro]),
      el('div', { class: 'controle controle--botao' }, [botaoNovo]),
    ]),
    supermercados.length === 0 && el('p', { class: 'adm-texto', text: 'Cadastre um supermercado antes de criar produtos.' }),
    contador,
    grade,
  ]);
}

// ---------- Supermercados ----------

function linhaSupermercado(mercado, { acoes, unico }) {
  const nome = el('input', { id: `m-${mercado.id}`, class: 'campo', value: mercado.nome, maxlength: 80, required: true, autocomplete: 'off' });
  const status = el('p', { class: 'status', 'aria-live': 'polite' });
  const salvar = el('button', { type: 'submit', class: 'botao', text: 'Salvar' });

  return el('form', {
    class: 'adm-mercado',
    on: {
      submit: (evento) => {
        evento.preventDefault();
        executar(salvar, status, async () => {
          const novoNome = validarNomeSupermercado(nome.value);
          await acoes.renomearSupermercado(mercado.id, novoNome);
          await acoes.recarregar(`Supermercado renomeado para "${novoNome}".`);
        });
      },
    },
  }, [
    el('label', { for: `m-${mercado.id}`, class: 'visualmente-oculto', text: 'Nome do supermercado' }),
    nome,
    salvar,
    botaoExcluir('Excluir', (botao) => executar(botao, status, async () => {
      await acoes.excluirSupermercado(mercado.id);
      await acoes.recarregar(`Supermercado "${mercado.nome}" excluído.`);
    }, { progresso: 'Excluindo…' }), { desativado: unico }),
    status,
  ]);
}

function secaoSupermercados({ supermercados }, acoes) {
  const nome = el('input', { id: 'novo-mercado', class: 'campo', maxlength: 80, required: true, autocomplete: 'off', placeholder: 'ex.: Mercado Central' });
  const adicionar = el('button', { type: 'submit', class: 'botao', text: 'Adicionar' });
  const status = el('p', { class: 'status', 'aria-live': 'polite' });
  const ids = new Set(supermercados.map((m) => m.id));

  const novo = el('form', {
    class: 'adm-caixa adm-novo-mercado',
    on: {
      submit: (evento) => {
        evento.preventDefault();
        executar(adicionar, status, async () => {
          const nomeValido = validarNomeSupermercado(nome.value);
          await acoes.criarSupermercado({ id: gerarId(nomeValido, ids), nome: nomeValido });
          await acoes.recarregar(`Supermercado "${nomeValido}" adicionado.`);
        });
      },
    },
  }, [
    el('div', { class: 'controle controle--busca' }, [el('label', { for: 'novo-mercado', text: 'Novo supermercado' }), nome]),
    adicionar,
    status,
  ]);

  return el('section', { id: 'aba-supermercados', class: 'adm-secao', role: 'tabpanel', 'aria-labelledby': 'guia-supermercados' }, [
    novo,
    el('p', { class: 'adm-texto', text: 'Ao excluir um supermercado, os preços dele também são apagados. É preciso manter pelo menos um.' }),
    el('div', { class: 'adm-lista-mercados' },
      supermercados.map((m) => linhaSupermercado(m, { acoes, unico: supermercados.length === 1 }))),
  ]);
}

// ---------- Painel ----------

export function telaPainel(dados, { email, aba, aviso, acoes }) {
  aoSessaoExpirada = acoes.sessaoExpirada;

  const secoes = { produtos: secaoProdutos(dados, acoes), supermercados: secaoSupermercados(dados, acoes) };
  const guias = {
    produtos: el('button', { type: 'button', role: 'tab', id: 'guia-produtos', 'aria-controls': 'aba-produtos', class: 'aba', text: `Produtos (${dados.produtos.length})` }),
    supermercados: el('button', { type: 'button', role: 'tab', id: 'guia-supermercados', 'aria-controls': 'aba-supermercados', class: 'aba', text: `Supermercados (${dados.supermercados.length})` }),
  };

  const mostrar = (nome) => {
    for (const [chave, guia] of Object.entries(guias)) {
      const ativa = chave === nome;
      guia.setAttribute('aria-selected', String(ativa));
      guia.tabIndex = ativa ? 0 : -1;
      secoes[chave].hidden = !ativa;
    }
    acoes.trocarAba(nome);
  };
  for (const [chave, guia] of Object.entries(guias)) guia.addEventListener('click', () => mostrar(chave));
  mostrar(aba in secoes ? aba : 'produtos');

  document.body.replaceChildren(
    cabecalho({ email, aoSair: acoes.sair }),
    el('main', { class: 'adm-conteudo' }, [
      aviso && el('p', { class: 'aviso-global', role: 'status', text: aviso }),
      el('div', { class: 'abas', role: 'tablist', 'aria-label': 'Seções do painel' }, Object.values(guias)),
      secoes.produtos,
      secoes.supermercados,
    ]),
  );
}
