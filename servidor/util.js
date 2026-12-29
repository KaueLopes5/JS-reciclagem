// Datas (sempre no horário do computador) e conferência do que chega da tela.

/** Erro com mensagem que pode ser mostrada para quem usa. */
export class Aviso extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

const dois = (n) => String(n).padStart(2, '0');
let hojeFixo = null;

export const paraTexto = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
export const hoje = () => hojeFixo ?? paraTexto(new Date());
export const agora = () => {
  const d = new Date();
  return `${hojeFixo ?? paraTexto(d)} ${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;
};
/** Só para os testes. */
export const fixarHoje = (data) => { hojeFixo = data; };

const partes = (data) => data.split('-').map(Number);
export const montar = (ano, mes, dia) => paraTexto(new Date(ano, mes - 1, dia));
export const ultimoDia = (ano, mes) => new Date(ano, mes, 0).getDate();
/** Dia 31 em fevereiro vira o último dia do mês. */
export const noMes = (ano, mes, dia) => {
  const base = new Date(ano, mes - 1, 1);
  const a = base.getFullYear();
  const m = base.getMonth() + 1;
  return montar(a, m, Math.min(dia, ultimoDia(a, m)));
};

export const somarDias = (data, n) => {
  const [a, m, d] = partes(data);
  return montar(a, m, d + n);
};
export const somarMeses = (data, n, dia) => {
  const [a, m, d] = partes(data);
  return noMes(a, m + n, dia ?? d);
};
export const diaDaSemana = (data) => {
  const [a, m, d] = partes(data);
  return new Date(a, m - 1, d).getDay();
};
export const diasEntre = (de, ate) => {
  const [a1, m1, d1] = partes(de);
  const [a2, m2, d2] = partes(ate);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 864e5);
};
export const inicioDoMes = (data) => `${data.slice(0, 7)}-01`;
export const fimDoMes = (data) => {
  const [a, m] = partes(data);
  return montar(a, m, ultimoDia(a, m));
};
export const dataBr = (data) => (data ? data.slice(0, 10).split('-').reverse().join('/') : '');

export const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export const dataValida = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, d] = partes(s);
  return a >= 1990 && a <= 2200 && montar(a, m, d) === s;
};

/** Tira acentos sem mudar o tamanho do texto, para as posições continuarem valendo. */
export const semAcento = (s) =>
  Array.from(String(s ?? '').normalize('NFC'))
    .map((c) => {
      const base = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      return base.length === c.length ? base : c;
    })
    .join('');

// ---------- Conferência dos campos ----------

export const ler = {
  texto(v, nome, { obrigatorio = false, max = 300 } = {}) {
    const s = v === null || v === undefined ? '' : String(v).trim();
    if (!s && obrigatorio) throw new Aviso(`Preencha: ${nome}.`);
    if (s.length > max) throw new Aviso(`${nome}: texto grande demais (até ${max} letras).`);
    return s;
  },
  data(v, nome, { obrigatorio = false } = {}) {
    if (v === null || v === undefined || v === '') {
      if (obrigatorio) throw new Aviso(`Preencha: ${nome}.`);
      return null;
    }
    if (!dataValida(v)) throw new Aviso(`${nome}: data inválida.`);
    return v;
  },
  hora(v) {
    if (!v) return null;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Aviso('Hora inválida.');
    return v;
  },
  centavos(v, nome, { min = 1, obrigatorio = true } = {}) {
    if (v === null || v === undefined || v === '') {
      if (obrigatorio) throw new Aviso(`Preencha: ${nome}.`);
      return null;
    }
    const n = Number(v);
    if (!Number.isInteger(n) || Math.abs(n) > 1e12) throw new Aviso(`${nome}: valor inválido.`);
    if (n < min) throw new Aviso(min > 0 ? `${nome}: precisa ser maior que zero.` : `${nome}: não pode ser negativo.`);
    return n;
  },
  numero(v, nome, { min = 0, max = 1e9, aceitaZero = true } = {}) {
    const n = Number(v);
    if (v === null || v === undefined || v === '' || !Number.isFinite(n)) throw new Aviso(`Preencha: ${nome}.`);
    if (n < min || n > max || (!aceitaZero && n === 0)) throw new Aviso(`${nome}: valor inválido.`);
    return n;
  },
  opcao(v, nome, lista) {
    if (!lista.includes(v)) throw new Aviso(`${nome}: escolha uma das opções.`);
    return v;
  },
  id(v, nome, { obrigatorio = false } = {}) {
    if (v === null || v === undefined || v === '') {
      if (obrigatorio) throw new Aviso(`Escolha: ${nome}.`);
      return null;
    }
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new Aviso(`${nome}: escolha inválida.`);
    return n;
  },
};

export const FORMAS = ['dinheiro', 'pix', 'cartao', 'boleto', 'transferencia', 'cheque'];
