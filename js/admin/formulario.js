/**
 * Validação dos formulários do painel. Funções puras (testadas em testes/).
 * O banco valida tudo de novo; esta camada existe para dar respostas claras
 * ao administrador antes de enviar.
 */

const LIMITE_TEXTO = 80;
const PRECO_MAXIMO_CENTAVOS = 10_000_000;

export class ErroFormulario extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroFormulario';
  }
}

export function limparTexto(valor) {
  return String(valor ?? '').trim().replace(/\s+/g, ' ');
}

function exigirTexto(valor, campo, { obrigatorio = true } = {}) {
  const texto = limparTexto(valor);
  if (obrigatorio && !texto) throw new ErroFormulario(`Preencha o campo "${campo}".`);
  if (texto.length > LIMITE_TEXTO) throw new ErroFormulario(`"${campo}" pode ter no máximo ${LIMITE_TEXTO} caracteres.`);
  return texto;
}

/**
 * Lê um preço digitado ("12,90", "12.9", "R$ 7") e devolve centavos.
 * Campo vazio devolve null (o mercado não vende o produto).
 */
export function lerPrecoDigitado(texto) {
  const limpo = limparTexto(texto).replace(/^R\$\s*/i, '');
  if (limpo === '') return null;
  if (!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(limpo)) return undefined;
  const [reais, centavos = ''] = limpo.replace(',', '.').split('.');
  const total = Number(reais) * 100 + Number(centavos.padEnd(2, '0'));
  return total > 0 && total <= PRECO_MAXIMO_CENTAVOS ? total : undefined;
}

/** 1290 -> "12,90" (para preencher os campos) */
export function centavosParaCampo(centavos) {
  return (centavos / 100).toFixed(2).replace('.', ',');
}

/** "Pão de Forma 500g" -> "pao-de-forma-500g", sem repetir um id existente. */
export function gerarId(nome, existentes = new Set()) {
  const base = limparTexto(nome)
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '') || 'item';
  let id = base;
  for (let n = 2; existentes.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/**
 * @param {{ tipo, nome, unidade, categoria, ativo, precos: Array<{ mercado: {id, nome}, texto: string }> }} campos
 * @returns {{ tipo, nome, unidade, categoria, ativo, precos: Map<string, number> }}
 */
export function validarProduto({ tipo, nome, unidade, categoria, ativo, precos }) {
  const nomeValido = exigirTexto(nome, 'Nome');
  const produto = {
    // Tipo = nome genérico da tela inicial ("Café"). Em branco, usa o nome do produto.
    tipo: exigirTexto(tipo, 'Tipo', { obrigatorio: false }) || nomeValido,
    nome: nomeValido,
    unidade: exigirTexto(unidade, 'Unidade', { obrigatorio: false }),
    categoria: exigirTexto(categoria, 'Categoria'),
    ativo: ativo === true,
    precos: new Map(),
  };
  for (const { mercado, texto } of precos) {
    const centavos = lerPrecoDigitado(texto);
    if (centavos === undefined) throw new ErroFormulario(`Preço inválido em "${mercado.nome}". Use o formato 12,90.`);
    if (centavos !== null) produto.precos.set(mercado.id, centavos);
  }
  if (produto.precos.size === 0) throw new ErroFormulario('Informe o preço em pelo menos um supermercado.');
  return produto;
}

export function validarNomeSupermercado(nome) {
  return exigirTexto(nome, 'Nome do supermercado');
}
