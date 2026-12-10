/**
 * Lista de compras guardada no navegador (localStorage).
 * O conteúdo salvo é tratado como não confiável: ao ler, tudo é revalidado
 * e só ficam itens que existem na base atual.
 */

const CHAVE = 'comparador-precos:lista:v1';
export const QUANTIDADE_MAXIMA = 99;
const ITENS_MAXIMOS = 200;

function quantidadeValida(valor) {
  return Number.isInteger(valor) && valor >= 1 && valor <= QUANTIDADE_MAXIMA;
}

/**
 * @param {Set<string>} idsValidos ids dos produtos da base atual
 * @returns {Map<string, number>}
 */
export function carregarLista(idsValidos) {
  const lista = new Map();
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) ?? '[]');
    if (!Array.isArray(salvo)) return lista;
    for (const item of salvo.slice(0, ITENS_MAXIMOS)) {
      if (!Array.isArray(item) || item.length !== 2) continue;
      const [id, quantidade] = item;
      if (typeof id === 'string' && idsValidos.has(id) && quantidadeValida(quantidade)) {
        lista.set(id, quantidade);
      }
    }
  } catch {
    // Armazenamento indisponível ou corrompido: começa com a lista vazia.
  }
  return lista;
}

/** @param {Map<string, number>} lista */
export function salvarLista(lista) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify([...lista]));
  } catch {
    // Modo privado ou cota cheia: a lista continua funcionando só nesta visita.
  }
}

/** Soma `delta` à quantidade do item, removendo-o se chegar a zero. */
export function alterarQuantidade(lista, id, delta) {
  if (!lista.has(id) && lista.size >= ITENS_MAXIMOS) return;
  const nova = Math.min((lista.get(id) ?? 0) + delta, QUANTIDADE_MAXIMA);
  if (nova <= 0) lista.delete(id);
  else lista.set(id, nova);
}
