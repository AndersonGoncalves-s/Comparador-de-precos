/**
 * Utilitário para criar elementos da página só com JavaScript.
 *
 * Segurança: todo texto entra via `textContent` / nós de texto, nunca via
 * `innerHTML`. Por isso nenhum dado da base consegue injetar código (XSS).
 */

const ATRIBUTOS_PROIBIDOS = /^on|^style$|^srcdoc$/i;

/**
 * @param {string} tag
 * @param {object} [props]  class, text, on: {evento: fn}, e atributos comuns
 * @param {Array<Node|string|null|false>} [filhos]
 */
export function el(tag, props = {}, filhos = []) {
  const elemento = document.createElement(tag);

  for (const [chave, valor] of Object.entries(props)) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (chave === 'class') elemento.className = valor;
    else if (chave === 'text') elemento.textContent = valor;
    else if (chave === 'on') {
      for (const [evento, funcao] of Object.entries(valor)) elemento.addEventListener(evento, funcao);
    } else if (ATRIBUTOS_PROIBIDOS.test(chave)) {
      throw new Error(`Atributo não permitido: ${chave}`);
    } else {
      elemento.setAttribute(chave, valor === true ? '' : String(valor));
    }
  }

  for (const filho of filhos) {
    if (filho === null || filho === undefined || filho === false) continue;
    elemento.append(filho instanceof Node ? filho : document.createTextNode(String(filho)));
  }
  return elemento;
}

const formatadorMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** 1234 -> "R$ 12,34" */
export function formatarCentavos(centavos) {
  return formatadorMoeda.format(centavos / 100);
}

/** "2026-12-08" -> "08/12/2026" */
export function formatarData(iso) {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Atrasa a execução até o usuário parar de digitar. */
export function debounce(funcao, esperaMs) {
  let temporizador;
  return (...args) => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => funcao(...args), esperaMs);
  };
}
