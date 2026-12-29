// Leitura e escrita de números do jeito brasileiro.
// Usado pela tela e pelo servidor, para os dois entenderem igual.

/** "1.234,56" -> 1234.56 | "0,70" -> 0.7 | "1234.5" -> 1234.5 | texto inválido -> null */
export function lerNumero(texto) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null;
  let s = String(texto ?? '').replace(/r\$/i, '').replace(/\s/g, '');
  if (!s) return null;
  if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
    if (s.includes(',')) return null;
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // 1.250 é mil duzentos e cinquenta
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "150,00" -> 15000 centavos */
export function lerCentavos(texto) {
  const n = lerNumero(texto);
  return n === null ? null : Math.round(n * 100);
}

const fmtReal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtPreco = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 4 });
const fmtQtd = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

export const dinheiro = (centavos) => fmtReal.format((centavos || 0) / 100).replace(/\u00a0/g, ' ');
export const preco = (centavos) => fmtPreco.format((centavos || 0) / 100).replace(/\u00a0/g, ' ');
export const quantidade = (n) => fmtQtd.format(n || 0);

/** Para preencher um campo de texto: 150000 -> "1.500,00" */
export const paraCampo = (centavos) =>
  centavos === null || centavos === undefined
    ? ''
    : (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
