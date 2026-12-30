// Entende frases curtas do dia a dia ("paguei 150 de luz") sem precisar de IA.
// Nunca grava nada: devolve uma proposta para a pessoa conferir e confirmar.
import { semAcento, somarDias, somarMeses, diaDaSemana, noMes, dataValida, montar } from './util.js';
import { lerNumero } from '../publico/js/numeros.js';

const SEMANA = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const PALAVRAS_FRACAS = new Set(['de', 'do', 'da', 'dos', 'das', 'o', 'a', 'os', 'as', 'e', 'em', 'no', 'na', 'com', 'para', 'pra', 'pro', 'por', 'um', 'uma', 'ao', 'que', 'pelo', 'pela', 'num', 'numa', 'ali', 'la', 'ai', 'hoje', 'r$', 'reais', 'real', 'kg', 'dia', 'nos', 'nas', 'meu', 'minha', 'seu', 'ja', 'pros', 'pras', 'foi', 'deu']);

const CATEGORIAS = [
  ['combustivel', /\b(gasolina|diesel|etanol|alcool|combustivel|posto|abastec\w*)\b/],
  ['manutencao', /\b(pneu\w*|mecanico|oficina|conserto|manutencao|oleo|freio|caminhao|borracheiro|guincho|bateria do caminhao)\b/],
  ['aluguel', /\baluguel\b/],
  ['luz', /\b(luz|energia|enel|eletropaulo)\b/],
  ['agua', /\b(agua|sabesp)\b/],
  ['internet', /\b(internet|telefone|celular|wifi|vivo|claro|tim)\b/],
  ['impostos', /\b(imposto\w*|contador|das|mei|simples|iptu|ipva|taxa|licenciamento)\b/],
  ['ferramentas', /\b(ferramenta\w*|balanca|luva\w*|prensa|big ?bag\w*|equipamento\w*|carrinho|macarico)\b/],
  ['alimentacao', /\b(almoco|comida|mercado|marmita\w*|lanche|cafe|padaria|restaurante|janta)\b/],
  ['retirada', /\b(para casa|pra casa|retirada|gasto pessoal|pessoal)\b/],
];

export const adivinharCategoria = (texto, tipo) => {
  const t = semAcento(texto);
  if (tipo === 'entrada') return /\b(frete|coleta|carreto)\b/.test(t) ? 'frete' : 'outra_entrada';
  return CATEGORIAS.find(([, re]) => re.test(t))?.[0] ?? 'outra_saida';
};

const FORMAS = [['pix', /\b(no|por|via|em|pelo|de)?\s*pix\b/], ['dinheiro', /\b(em|no) dinheiro\b/], ['cartao', /\b(no|em|de)?\s*cartao\b/], ['boleto', /\b(no|por|via|em)? ?boleto\b/], ['cheque', /\b(em|no|com)? ?cheque\b/], ['transferencia', /\b(por|via)? ?(transferencia|ted)\b/]];

/** Guarda o que já foi entendido para o que sobra virar a descrição. */
class Frase {
  constructor(texto) {
    this.original = String(texto).normalize('NFC').replace(/\s+/g, ' ').trim();
    this.t = semAcento(this.original);
    this.livre = Array(this.original.length).fill(true);
  }
  gastar(inicio, tamanho) { this.livre.fill(false, inicio, inicio + tamanho); }
  /** Procura só no que ainda não foi usado. */
  achar(re, { gastar = true } = {}) {
    const visivel = Array.from(this.t, (c, i) => (this.livre[i] ? c : '\u0001')).join('');
    const m = re.exec(visivel);
    if (m && gastar) this.gastar(m.index, m[0].length);
    return m;
  }
  resto() {
    const s = Array.from(this.original, (c, i) => (this.livre[i] ? c : ' ')).join('').replace(/[.,;:!?]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    const p = s.split(' ').filter(Boolean);
    while (p.length && PALAVRAS_FRACAS.has(semAcento(p[0]))) p.shift();
    while (p.length && PALAVRAS_FRACAS.has(semAcento(p.at(-1)))) p.pop();
    const r = p.join(' ');
    return r ? r[0].toUpperCase() + r.slice(1) : '';
  }
}

const POR_EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const PALAVRA_NUM = `(?:${Object.keys(POR_EXTENSO).join('|')}|mil)`;
/** "trinta e oito" -> 38. Com dinheiro, "seis e cinquenta" -> 6,50 (56 seria "cinquenta e seis"). */
function lerExtenso(texto, dinheiro) {
  let total = 0;
  let parte = 0;
  let anterior = 1000;
  let centavosFalados = null;
  for (const p of texto.split(/ e | /)) {
    const v = p === 'mil' ? 1000 : POR_EXTENSO[p];
    if (centavosFalados !== null) centavosFalados += v;
    else if (dinheiro && v >= 10 && v < 100 && anterior < 100) centavosFalados = v;
    else if (v === 1000) { total += (parte || 1) * 1000; parte = 0; } else parte += v;
    anterior = v;
  }
  return centavosFalados === null ? String(total + parte) : `${total + parte},${String(centavosFalados).padStart(2, '0')}`;
}
/** "cento e cinquenta reais" -> "150 reais". Só troca quando depois vem dinheiro ou peso. */
export function numerosEmAlgarismos(texto) {
  const original = String(texto).normalize('NFC');
  const t = semAcento(original);
  const re = new RegExp(`\\b${PALAVRA_NUM}(?:(?: e | )${PALAVRA_NUM})*(?=\\s+(?:reais|real|centavos?|contos?|pila|kgs?|quilos?|kilos?|toneladas?))`, 'g');
  let saida = '';
  let fim = 0;
  for (const m of t.matchAll(re)) {
    const depois = t.slice(m.index + m[0].length);
    saida += original.slice(fim, m.index) + lerExtenso(m[0], /^\s+(reais|real)\b/.test(depois));
    fim = m.index + m[0].length;
  }
  return saida + original.slice(fim);
}

const DEPOIS_DE_PRECO = String.raw`\b(?:a|por|para|pra|e|sai|fica|custa|agora|preco|de|pago|paga|vendo) `;
/** Do jeito que se fala: "38 reais e 50" é 38,50 e "a seis e cinquenta" é 6,50. */
export function prepararFala(texto) {
  let s = numerosEmAlgarismos(String(texto).normalize('NFC').replace(/\s+/g, ' ').trim());
  const trocar = (re, fazer) => {
    let saida = '';
    let fim = 0;
    for (const m of semAcento(s).matchAll(re)) {
      const novo = fazer(m);
      if (novo === null) continue;
      saida += s.slice(fim, m.index) + s.slice(m.index, m.index + m[1].length) + novo;
      fim = m.index + m[0].length;
    }
    s = saida + s.slice(fim);
  };
  trocar(/()\b(\d+) (?:reais|real) e (\d{2})\b(?: centavos)?(?!\s*(?:kg|quilo|kilo|reais|tonelada))/g, (m) => `${m[2]},${m[3]} reais`);
  trocar(new RegExp(`(\\bas )(${Object.keys(POR_EXTENSO).filter((p) => POR_EXTENSO[p] <= 12).join('|')})(?=\\s*(?:horas?|e (?:meia|quinze)|da (?:manha|tarde|noite)|e (?:um|outr|depois)|[.,;]|$))`, 'g'), (m) => String(POR_EXTENSO[m[2]]));
  trocar(new RegExp(`(${DEPOIS_DE_PRECO})(\\d{1,3}) e (\\d{2})\\b(?![\\d,.]*\\d|\\s*(?:kg|quilos|kilos|reais|toneladas))`, 'g'), (m) => `${m[2]},${m[3]}`);
  // "a trinta e oito para o Zé": número por extenso sem dizer "reais".
  trocar(new RegExp(`(${DEPOIS_DE_PRECO})(${PALAVRA_NUM}(?: e ${PALAVRA_NUM})*)\\b(?=\\s+(?:o|por|no|cada|para|pra|pro|do|da|de)\\b|\\s*[.,;!]|\\s*$)`, 'g'), (m) => {
    return /^uma?$/.test(m[2]) ? null : lerExtenso(m[2], true);
  });
  return s;
}

const NUM = String.raw`(\d[\d.,]*\d|\d)`;
const comMil = (n, mil) => { const v = lerNumero(n); return v === null ? null : mil ? v * 1000 : v; };
const centavos = (v) => (v === null ? null : Math.round(v * 100));

function acharDinheiro(f) {
  const formas = [
    new RegExp(String.raw`r\$\s*${NUM}(\s*mil\b)?`),
    new RegExp(String.raw`\b${NUM}(\s*mil)?\s*(?:reais|real|contos?|pila)\b(?:\s*e\s*(\d{1,2})\s*(?:centavos)?)?`),
    new RegExp(String.raw`\b${NUM}(\s*mil\b)?(?![\d/:]|\s*(?:h\b|horas?\b|dias?\b|kg|quilo|kilo|x\b|%))`),
  ];
  for (const re of formas) {
    const m = f.achar(re);
    if (m) {
      const v = comMil(m[1], m[2]);
      return v ? centavos(v + (m[3] ? Number(m[3]) / 100 : 0)) : null;
    }
  }
  return null;
}

function acharQuantidade(f) {
  const m = f.achar(new RegExp(String.raw`\b${NUM}(\s*mil)?\s*(kgs?|k|quilos?|kilos?|toneladas?|ton|unidades?|sacos?|litros?)\b`));
  if (!m) return null;
  const n = comMil(m[1], m[2]);
  return n ? { qtd: n, tonelada: /^ton/.test(m[3]) } : null;
}

/** "a 0,70", "a 6 reais o quilo" é preço; "por 300" é o total. */
function acharPreco(f) {
  let m = f.achar(new RegExp(String.raw`(?:\b(?:a|por|de)\s+)?(?:r\$\s*)?${NUM}\s*(?:reais|real|centavos)?\s*(?:o|por|no|cada|/|a)\s*(?:kg|quilo|kilo|unidade|tonelada)\b`));
  if (m) return { preco: /centavos/.test(m[0]) ? lerNumero(m[1]) : centavosDePreco(m[1]) };
  m = f.achar(new RegExp(String.raw`\ba\s+(?:r\$\s*)?${NUM}(?:\s*(reais|real|centavos))?\b`));
  if (m) return { preco: m[2] === 'centavos' ? lerNumero(m[1]) : centavosDePreco(m[1]) };
  m = f.achar(new RegExp(String.raw`\b(?:por|deu|total(?: de)?)\s+(?:r\$\s*)?${NUM}(\s*mil\b)?(?:\s*(?:reais|real))?`));
  if (m) return { total: centavos(comMil(m[1], m[2])) };
  return {};
}
const centavosDePreco = (n) => { const v = lerNumero(n); return v === null ? null : Math.round(v * 10000) / 100; };

function acharData(f, hoje, futuro) {
  let m;
  const [ano, mes, dia] = hoje.split('-').map(Number);
  if ((m = f.achar(/\b(depois de amanha|amanha|anteontem|ontem|hoje)\b/))) {
    return somarDias(hoje, { 'depois de amanha': 2, amanha: 1, hoje: 0, ontem: -1, anteontem: -2 }[m[1]]);
  }
  if ((m = f.achar(/\b(?:dia |em |no dia |ate |para |pra )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/))) {
    const a = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ano;
    const texto = (x) => `${x}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (!dataValida(texto(a))) return null;
    if (m[3]) return texto(a);
    if (futuro && texto(a) < hoje) return texto(a + 1);
    if (!futuro && texto(a) > hoje) return texto(a - 1);
    return texto(a);
  }
  if ((m = f.achar(/\b(?:(?:no |ate o |ate |para o |pro |todo )?dia) (\d{1,2})(?: do mes que vem)?\b/))) {
    const d = Number(m[1]);
    if (d < 1 || d > 31) return null;
    if (/mes que vem/.test(m[0])) return noMes(ano, mes + 1, d);
    if (futuro) return noMes(ano, d < dia ? mes + 1 : mes, d);
    return noMes(ano, d > dia ? mes - 1 : mes, d);
  }
  if ((m = f.achar(/\b(?:daqui a?|em|dentro de) (\d{1,3}|uma?|duas|dois) (dias?|semanas?|mes|meses)\b/))) {
    const n = { um: 1, uma: 1, dois: 2, duas: 2 }[m[1]] ?? Number(m[1]);
    return /^mes/.test(m[2]) ? somarMeses(hoje, n) : somarDias(hoje, n * (/^semana/.test(m[2]) ? 7 : 1));
  }
  if ((m = f.achar(/\b(?:na |no |ate |para |pra |toda |todo )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?(?: que vem| passad[ao])?\b/))) {
    const alvo = SEMANA[m[1]];
    const agora = diaDaSemana(hoje);
    if (futuro) return somarDias(hoje, ((alvo - agora + 6) % 7) + 1);
    return somarDias(hoje, -(((agora - alvo + 6) % 7) + 1));
  }
  if (f.achar(/\b(?:na )?semana que vem\b/)) return somarDias(hoje, ((1 - diaDaSemana(hoje) + 6) % 7) + 1);
  if (f.achar(/\b(?:no )?mes que vem\b/)) return montar(ano, mes + 1, 1);
  return null;
}

function acharHora(f) {
  const m = f.achar(/\b(?:as |a partir das )?(\d{1,2})(?:h(\d{2})?|:(\d{2})(?:h)?| horas)(?: e (meia|quinze))?(?: da (manha|tarde|noite))?(?=\s|$|[.,;!\u0001])/)
    ?? f.achar(/\bas (\d{1,2})()()(?: e (meia|quinze))?(?: da (manha|tarde|noite))?(?=\s|$|[.,;!\u0001])/);
  if (!m) {
    const meio = f.achar(/\b(?:ao )?meio[- ]dia( e meia)?\b/);
    return meio ? (meio[1] ? '12:30' : '12:00') : null;
  }
  let h = Number(m[1]);
  const min = m[4] ? { meia: 30, quinze: 15 }[m[4]] : Number(m[2] ?? m[3] ?? 0) || 0;
  if ((m[5] === 'tarde' || m[5] === 'noite') && h < 12) h += 12;
  return h > 23 || min > 59 ? null : `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// Sozinhas, estas palavras aparecem em qualquer frase: "bom dia" não é o Mercado Bom Preço.
const COMUNS = new Set(['bom', 'boa', 'dia', 'preco', 'novo', 'nova', 'casa', 'dono', 'dona', 'grande', 'sao', 'santo', 'santa', 'geral', 'total', 'tudo']);
const RAMOS = new Set(['mercado', 'mercadinho', 'supermercado', 'oficina', 'restaurante', 'padaria', 'posto', 'loja', 'bar', 'farmacia', 'contador', 'luz', 'agua', 'frete', 'aluguel', 'material', 'reciclagem', 'deposito', 'condominio', 'predio', 'grafica', 'escola', 'hotel', 'fabrica', 'empresa', 'metalurgica']);

/**
 * Acha um nome cadastrado no meio da frase. Empate devolve null, para não chutar.
 * certeza: não aceita só o ramo ("gastei 50 no mercado" pode ser qualquer mercado).
 */
export function acharNome(t, lista, { certeza = false } = {}) {
  const frase = semAcento(t);
  const palavras = new Set(frase.split(/[^a-z0-9]+/).filter(Boolean));
  let melhor = null;
  let empate = false;
  for (const item of lista) {
    const nome = semAcento(item.nome);
    const inteiro = new RegExp(`(^|[^a-z0-9])${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(frase);
    const partes = nome.split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !PALAVRAS_FRACAS.has(p) && !COMUNS.has(p) && !(RAMOS.has(p) && (certeza || new RegExp(`(^|[^a-z0-9])(um|uma|uns|umas|algum|alguma|outro|outra) ${p}`).test(frase))));
    const achadas = partes.filter((p) => palavras.has(p) || (p.length > 4 && (palavras.has(`${p}s`) || (p.endsWith('s') && palavras.has(p.slice(0, -1))))));
    if (!achadas.length && !inteiro) continue;
    const pontos = achadas.join('').length + (inteiro ? 100 + nome.length : 0);
    if (!melhor || pontos > melhor.pontos) { melhor = { item, pontos }; empate = false; } else if (pontos === melhor.pontos) empate = true;
  }
  return melhor && !empate ? melhor.item : null;
}

const PERGUNTA = /^(quanto|quantos|quantas|qual|quais|quem|quando|como|onde|cade|o que|oque|que |por ?que|tem |tenho (?!que|de )|estou|to |sera|me (mostra|fala|diz|explica)|mostra|resume|resumo|faz um|quero saber|ta |esta |vale a pena|devo (?!\d|r\$|o |a |para |pra |pro |uns ))/;

const ORDEM = '(?:cadastr|anot|registr|lanc|coloc|coloqu|bot[ae]|poe|ponh|marc|agend|lembr|me lembr|avis|me avis|mud[ae]|troc|troqu|atualiz|alter|adicion|inclu|cri[ae]|salv|guard)';
const PEDIDO = new RegExp(`^(?:(?:por favor|oi|ola|ei|opa|entao|olha|assistente|bom dia|boa tarde|boa noite)[,.! ]+)*(?:(?:eu )?(?:quero|queria|preciso|gostaria)(?: de)? (?:que (?:voce|vc|tu) )?|(?:voce |vc )?(?:pode|poderia|consegue|da para|da pra) (?:voce )?(?:me )?)?(?:por favor,? )?(?=${ORDEM})`);
/** "Eu quero que você cadastre…" vira "cadastre…". */
const semRodeio = (texto) => texto.slice(PEDIDO.exec(semAcento(texto))?.[0].length ?? 0);

const COMPROMISSO = /\b(cargas?|carregamentos?|descargas?|coletas?|entregas?|retiradas?|viagens?|viagem|fretes?|mudancas?|reuniao|reunioes|visitas?|consultas?|compromissos?|servicos?|exames?|cacambas?|medico|dentista)\b/;
const TENHO = /^(?:(?:hoje|amanha|depois de amanha|(?:na |no )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?|dia \d{1,2}|semana que vem),? )?(?:eu |a gente |nos )?(?:ja )?(?:tenho|temos|vou ter|vai ter|tem|teremos) (?=(\d+|uma?|duas|dois|tres|quatro|cinco|seis|sete|oito|nove|dez)?)/;

export function ehPergunta(texto) {
  const t = semAcento(texto).trim();
  const pedido = PEDIDO.exec(t)?.[0].length ?? 0;
  if (new RegExp(`^${ORDEM}`).test(t.slice(pedido))) return false;
  if (t.endsWith('?')) return true;
  // "Tenho três cargas amanhã" é um aviso, não uma pergunta.
  const aviso = TENHO.exec(t);
  if (aviso && COMPROMISSO.test(t) && (aviso[1] || !/\btem $/.test(aviso[0]))) return false;
  return PERGUNTA.test(t);
}

/**
 * ctx: { hoje, contatos, materiais, funcionarios }
 * Devolve { tipo, dados, falta } ou null quando não entendeu.
 */
export function interpretar(frase, ctx) {
  if (ehPergunta(frase)) return null;
  const texto = semRodeio(prepararFala(frase));
  return variosAssuntos(texto, ctx) ?? umAssunto(texto, ctx);
}

function umAssunto(texto, ctx) {
  const f = new Frase(texto);
  if (f.t.length < 3) return null;
  const { hoje } = ctx;

  const cadastro = lerCadastro(texto, ctx);
  if (cadastro) return cadastro;
  // "coloca na agenda: …" já diz o que é; o resto da frase é o compromisso.
  if (f.achar(/^\S+(?: ai| pra mim| para mim)?(?: uma?)?(?: lembrete| compromisso)? (?:na|no) (?:minha |meu )?(?:agenda|calendario)(?: que| de| para| pra)?[:, ]*/)) {
    const resto = f.original.slice(f.livre.indexOf(true));
    return agenda(new Frase(resto), hoje, ctx);
  }

  const anotar = f.achar(/^(?:(?:por favor|oi|ola|ei)[, ]+)?(anota|anote|anotar|registra|registre|registrar|lanca|lance|lancar|coloca|coloque|colocar|bota|bote|botar|poe|ponha|cadastra|cadastre|cadastrar|adiciona|adicione|adicionar|inclui|inclua|cria|crie|salva|salve|guarda|guarde)(?: ai| ae| pra mim| para mim)*(?: que)?[:, ]+/);
  const lembrar = f.achar(/^(?:(?:por favor|oi|ola|ei)[, ]+)?(me lembr[ae]r?|lembr[ae]r?(?:-me)?|lembrete|nao (?:posso |me deixa? )?esquecer|cria (?:um )?lembrete|marca|marcar|agenda|agendar|avisa|me avisa)(?: de| que| do| da| para| pra| pro|:)?\s+/);
  const t = f.t;
  const funcionario = acharNome(t, ctx.funcionarios);

  // ---- Funcionários ----
  if (funcionario) {
    const base = { funcionario_id: funcionario.id, nome: funcionario.nome };
    if (/\b(vale|adiant\w+)\b/.test(t)) {
      const forma = acharForma(f);
      const data = acharData(f, hoje, false) ?? hoje;
      const valor = acharDinheiro(f);
      return pronto('vale', { ...base, valor, data, forma: forma || 'dinheiro' }, valor ? [] : ['valor']);
    }
    if (/\b(faltou|nao veio|falta d[oa])\b/.test(t)) return pronto('falta', { ...base, data: acharData(f, hoje, false) ?? hoje, valor: 0 });
    if (/\b(trabalhou|diarias?|veio trabalhar)\b/.test(t) && !/\bpag\w+/.test(t)) {
      const q = f.achar(/\b(\d{1,2}|uma?|duas|dois|tres|meia)\s*(?:dias?|diarias?)\b/);
      const qtd = q ? { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, meia: 0.5 }[q[1]] ?? Number(q[1]) : 1;
      return pronto('diaria', { ...base, qtd, data: acharData(f, hoje, false) ?? hoje });
    }
    if (!lembrar && /\b(paguei|pagar|pagamento|acertei|acertar)\b/.test(t)) return pronto('pagamento', base);
  }
  if (/\b(dei|deu|fiz)\b.*\bvale\b|\bvale (de|pro|para|pra)\b/.test(t)) {
    acharData(f, hoje, false);
    return pronto('vale', { valor: acharDinheiro(f), data: hoje, forma: 'dinheiro' }, ['funcionario']);
  }

  // ---- Compra e venda de material ----
  const verboCompra = /\b(comprei|compramos|compra|peguei|entrou|chegou|chegaram)\b/.test(t);
  const verboVenda = /\b(vendi|vendemos|venda)\b/.test(t);
  const material = acharNome(t, ctx.materiais);
  if (!lembrar && (verboCompra || verboVenda)) {
    const copia = new Frase(texto);
    const q = acharQuantidade(copia);
    if (q && (material || verboVenda || /\b(comprei|compramos|compra)\b/.test(t))) {
      const contato = acharNome(t, ctx.contatos);
      const depois = /\b(fiado|vou pagar|pago depois|para pagar|pra pagar|vai pagar|vai me pagar|ainda nao pag\w+|a prazo)\b/.test(t);
      const { preco, total } = acharPreco(copia);
      const forma = acharForma(copia);
      const quando = acharData(copia, hoje, depois);
      const qtd = q.tonelada && material?.unidade !== 'tonelada' ? q.qtd * 1000 : q.qtd;
      return pronto(verboVenda ? 'venda' : 'compra', {
        material_id: material?.id ?? null, material: material?.nome ?? null, unidade: material?.unidade ?? 'kg', qtd,
        preco: preco ?? (total ? total / qtd : null), contato_id: contato?.id ?? null, contato: contato?.nome ?? null,
        data: depois ? hoje : quando ?? hoje, situacao: depois ? 'depois' : 'pago', vencimento: depois ? quando : null, forma,
      }, material ? [] : ['material']);
    }
  }

  // ---- Conta para pagar ou receber depois ----
  const contato = acharNome(t, ctx.contatos);
  const temNumero = /\d/.test(t);
  const meDeve = /\b(me deve|ficou devendo|ficou de (me )?pagar|vai (me )?(pagar|mandar|depositar|transferir)|tenho (para|pra|que) receber|(para|pra) receber)\b/.test(t);
  const euDevo = /\b(devo|tenho (que|de) pagar|preciso pagar|vou pagar|(para|pra) pagar|vence|falta pagar|fiquei devendo)\b/.test(t) || (lembrar && /\bpagar\b/.test(t)) || (!!anotar && /\bconta (de|da|do)\b/.test(t) && !/\b(paguei|recebi)\b/.test(t));
  if (temNumero && (meDeve || euDevo)) {
    const vencimento = acharData(f, hoje, true);
    const forma = acharForma(f);
    f.achar(/\b(?:que )?(?:eu )?(ainda )?(me deve(?:ndo)?|ficou devendo|ficou de (?:me )?pagar|vai (?:me )?(?:pagar|mandar|depositar|transferir)|tenho (?:para|pra|que) receber|(?:para|pra) receber|devo|tenho (?:que|de) pagar|preciso pagar|vou pagar|(?:para|pra) pagar|falta pagar|fiquei devendo|pagar)\b/);
    f.achar(/\b(que )?vence\b/);
    if (anotar) f.achar(/\b(?:uma? |a )?(?:nova )?conta (?:de|da|do)\b/);
    const valor = acharDinheiro(f);
    // Sem valor não é conta, é lembrete ("tenho que pagar o contador dia 10").
    if (valor) {
      const tipo = meDeve ? 'entrada' : 'saida';
      const descricao = f.resto() || (contato?.nome ?? (meDeve ? 'Valor a receber' : 'Conta a pagar'));
      return pronto('conta', { tipo, descricao, valor, vencimento: vencimento ?? hoje, forma, contato_id: contato?.id ?? null, contato: contato?.nome ?? null, categoria: adivinharCategoria(texto, tipo) }, vencimento ? [] : ['vencimento']);
    }
    return lembrete(new Frase(texto), hoje);
  }

  // ---- Compromisso: "amanhã tenho três cargas de manhã" ----
  if (!temDinheiro(t) && COMPROMISSO.test(t) && (lembrar || TENHO.test(t) || /^(amanha|depois de amanha|dia \d|(na |no )?(segunda|terca|quarta|quinta|sexta|sabado)\b)/.test(t))) return agenda(f, hoje, ctx);

  // ---- Dinheiro que entrou ou saiu ----
  const entrada = /\b(recebi|recebemos|entrou|entraram|ganhei|me pagou|me pagaram|caiu|depositou|depositaram|transferiu|mandou)\b/.test(t);
  const saida = /\b(paguei|pagamos|gastei|gastamos|saiu|comprei|abasteci|coloquei|botei|tirei|retirei|separei|custou|gasto com|mandei|transferi|dei)\b/.test(t);
  if (!lembrar && (entrada || saida) && temNumero) {
    const certo = acharNome(t, ctx.contatos, { certeza: true });
    const tipo = entrada && !/\b(paguei|gastei)\b/.test(t) ? 'entrada' : 'saida';
    const forma = acharForma(f);
    const data = acharData(f, hoje, false) ?? hoje;
    const valor = acharDinheiro(f);
    f.achar(/\b(eu )?(recebi|recebemos|entrou|entraram|ganhei|me pagou|me pagaram|caiu|depositou|depositaram|transferiu|mandou|mandei|transferi|separei|dei|paguei|pagamos|gastei|gastamos|saiu|comprei|coloquei|botei|tirei|retirei|gasto)\b/);
    let descricao = f.resto();
    if (/^abasteci\b/i.test(descricao)) descricao = descricao.length < 10 ? 'Combustível' : descricao.replace(/^abasteci/i, 'Combustível:');
    return pronto('lancamento', {
      tipo, descricao: descricao || (tipo === 'entrada' ? 'Dinheiro recebido' : 'Gasto'), valor, data, forma,
      contato_id: certo?.id ?? null, contato: certo?.nome ?? null, categoria: adivinharCategoria(texto, tipo),
    }, valor ? [] : ['valor']);
  }

  // ---- Lembretes e anotações ----
  if (lembrar || /^(tod[oa]s? (os |as |santo )?(dias?|semanas?|mes|meses|domingo|segunda|terca|quarta|quinta|sexta|sabado)|preciso|tenho que|tenho de|precisa|ligar|buscar|levar|entregar|cobrar|passar|falar com|ver com|resolver|mandar|consertar|trocar|pagar|visitar|coletar|retirar|pegar)\b/.test(t)) return lembrete(f, hoje);
  if (anotar) {
    const texto = f.original.slice(anotar[0].length).replace(/^no (?:meu )?caderno(?: que)?[:, ]*/i, '').trim();
    // "coloca 150 de luz": é gasto ou conta para pagar? Abre preenchido para a pessoa escolher.
    if (temNumero && texto.split(' ').length <= 8 && adivinharCategoria(texto, 'saida') !== 'outra_saida') {
      const [forma, data, valor] = [acharForma(f), acharData(f, hoje, false) ?? hoje, acharDinheiro(f)];
      if (valor) return pronto('lancamento', { tipo: 'saida', descricao: f.resto(), valor, data, forma, contato_id: null, contato: null, categoria: adivinharCategoria(texto, 'saida') }, ['tipo']);
    }
    return texto ? pronto('nota', { texto: texto[0].toUpperCase() + texto.slice(1) }) : null;
  }

  // Falou em dinheiro mas não deu para saber se entrou ou saiu: abre preenchido para a pessoa escolher.
  if (/r\$\s*\d|\d\s*(mil\s*)?(reais|real|contos?|pila)\b/.test(t)) {
    const data = acharData(f, hoje, false) ?? hoje;
    const valor = acharDinheiro(f);
    if (valor) return pronto('lancamento', { tipo: 'saida', descricao: f.resto(), valor, data, forma: '', contato_id: contato?.id ?? null, contato: contato?.nome ?? null, categoria: adivinharCategoria(texto, 'saida') }, ['tipo']);
  }
  // Tem data para frente e não é pergunta: é um lembrete ("o Zé vem buscar a caçamba amanhã").
  if (/\b(amanha|semana que vem|mes que vem|daqui a|(no |na |ate )?(segunda|terca|quarta|quinta|sexta|sabado|domingo)( que vem)?|dia \d{1,2}|\d{1,2}\/\d{1,2})\b/.test(t) && t.split(' ').length > 2) return lembrete(f, hoje);
  return null;
}

// ---------- Vários assuntos na mesma frase ----------

const NUM_DIAS = '(?:hoje|ontem|anteontem|amanha|depois de amanha|(?:na |no )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?(?: que vem)?|dia \\d{1,2}|semana que vem)';
const EU_FIZ = '(?:(?:eu|a gente|nos) )?(?:paguei|pagamos|gastei|gastamos|recebi|recebemos|comprei|compramos|vendi|vendemos|dei|abasteci|devo)';
const ALGUEM_FEZ = '(?:[oa] )?(?!eu |que )[a-z]+(?: [a-z]+)? (?:me pagou|me deve|faltou|nao veio|trabalhou|ficou de|ficou devendo)';
const MANDOU = '(?:(?:eu )?(?:quero|queria|preciso)(?: que (?:voce|vc))? |(?:voce )?pode )?(?:cadastr[ae]r?|anot[ae]r?|registr[ae]r?|lanc[ae]r?|colocar?|coloque|bot[ae]r?|poe|ponha|marc[ae]r?|marque|agend[ae]r?|(?:me )?lembr[ae]r?|(?:me )?avis[ae]r?|mud[ae]r?|troca|troque|atualiz[ae]r?)';
const VAI_TER = '(?:(?:eu|a gente) )?(?:tenho|temos|vou ter|preciso|vou pagar)';
const EVENTO = '(?:(?:uma?|outr[oa]|duas|dois|tres|quatro|cinco|\\d) )?(?:cargas?|coletas?|entregas?|retiradas?|reuniao|visitas?|viagem|consulta|frete)';
const SEPARA = '(?:[,;.]+ (?:e )?| e )(?:(?:tambem|depois|ai|entao|ja|ainda),? )*';
const COMECO = new RegExp(`${SEPARA}(?=(?:(?:${NUM_DIAS},? )?(?:(${EU_FIZ}|${MANDOU})|${ALGUEM_FEZ}|${VAI_TER})|${NUM_DIAS},? ${EVENTO})\\b)`, 'g');
const MAIS_UM = new RegExp(`(?:, (?:e )?| e )(?:mais )?(?=\\d[\\d.,]*(?: (?:reais|kgs?|quilos?|kilos?|toneladas?|sacos?|unidades?|litros?))? (?:de|do|da|no|na|com|pro|pra|para) [a-z])`, 'g');
const MEDIDA = /\d (kgs?|quilos?|kilos?|toneladas?|sacos?|unidades?|litros?)\b/;
const FEITO = new Set(['lancamento', 'compra', 'venda', 'vale', 'falta', 'diaria']);
const DO_PAGAMENTO = /\b(eu|paguei|pagamos|recebi|recebemos|tudo|so|ja|na hora|a vista|r\$|reais|real|no|em|por|via|de|do|da|pro|pra|para|o|a|e|pix|dinheiro|cartao|boleto|cheque|transferencia|hoje|ontem)\b|[\d.,;]+/g;

/** "comprei 10 quilos de cobre do Zé e paguei 380": o pagamento é da mesma compra, não outro gasto. */
function pagamentoDaMesma(antes, texto) {
  if (!['compra', 'venda'].includes(antes.r.tipo) || !/^(eu )?(paguei|pagamos|recebi|recebemos)\b/.test(semAcento(texto))) return false;
  const jaDito = new Set(semAcento(antes.texto).split(/[^a-z0-9]+/));
  if (semAcento(texto).replace(DO_PAGAMENTO, ' ').split(/\s+/).some((p) => p && !jaDito.has(p))) return false;
  const f = new Frase(texto);
  const d = antes.r.dados;
  d.forma ||= acharForma(f);
  acharData(f, d.data, false);
  const valor = acharDinheiro(f);
  const total = d.preco * d.qtd;
  if (valor && !d.preco) d.preco = valor / d.qtd;
  // Pagou só uma parte: abre a janela para dizer quando paga o resto.
  else if (valor && valor < total - 1) { Object.assign(d, { situacao: 'parte', pago_agora: valor }); antes.r.falta.push('vencimento'); } else if (valor > total + 1) antes.r.falta.push('preco');
  return true;
}

/** Separa "paguei 150 de luz e amanhã tenho carga no Zé" em duas propostas. Devolve null se for um assunto só. */
function variosAssuntos(texto, ctx) {
  const t = semAcento(texto);
  const cortes = [...t.matchAll(COMECO)].map((m) => ({ fim: m.index, inicio: m.index + m[0].length, ordem: !!m[1] }));
  for (const m of t.matchAll(MAIS_UM)) cortes.push({ fim: m.index, inicio: m.index + m[0].length, herda: true });
  for (const m of t.matchAll(new RegExp(`(?:, (?:e )?| e )(?=${EVENTO}\\b)`, 'g'))) cortes.push({ fim: m.index, inicio: m.index + m[0].length, evento: true });
  if (!cortes.length) return null;
  cortes.sort((a, b) => a.fim - b.fim);

  const feitos = [];
  let desde = 0;
  let como = { ordem: true };
  const fechar = (ate) => {
    let parte = semRodeio(texto.slice(desde, ate).trim());
    const antes = feitos.at(-1);
    if (antes && pagamentoDaMesma(antes, parte)) return true;
    const p = semAcento(parte);
    // "cadastra o João e coloca o cobre a 38 pra ele" é um cadastro só. Anotação pode ter de tudo dentro.
    const continua = antes && ((['cliente', 'preco', 'nota'].includes(antes.r.tipo) && /\b(ele|ela|nele|nela|dele|dela|(?:n?esse|n?este|desse|deste|mesmo) cliente)\b/.test(p)) || (antes.r.tipo === 'nota' && !como.ordem));
    if (como.herda) parte = `${antes.verbo} ${antes.medida && !MEDIDA.test(p) ? parte.replace(/^[\d.,]*\d/, (n) => `${n} ${antes.medida}`) : parte}`;
    if (como.evento) parte = `tenho ${parte}`;
    const r = continua ? null : umAssunto(parte, ctx);
    if (!r) {
      if (!antes) return false;
      const junto = texto.slice(antes.desde, ate).trim();
      const refeito = umAssunto(junto, ctx);
      if (refeito) Object.assign(antes, { texto: junto, r: refeito });
      return true;
    }
    const verbo = new RegExp(`^(?:${NUM_DIAS},? )?(${EU_FIZ})\\b`).exec(semAcento(parte))?.[1];
    feitos.push({ r, desde, texto: parte, verbo: r.tipo === 'vale' ? 'dei vale de' : verbo, medida: ['compra', 'venda'].includes(r.tipo) ? MEDIDA.exec(semAcento(parte))?.[1] : null, herdou: !!como.herda, semDia: acharData(new Frase(parte), ctx.hoje, r.tipo === 'tarefa') === null });
    return true;
  };
  for (const c of [...cortes, { fim: texto.length }]) {
    if (c.fim < desde) continue;
    const parte = semAcento(texto.slice(desde, c.fim)).trim();
    // Sem verbo próprio, só separa se o pedaço de antes já está completo: "100 de diesel" e "50 de almoço".
    if (c.herda && !(new RegExp(`(?:^|^${NUM_DIAS},? )${EU_FIZ}\\b.*\\d.* (?:de|do|da|no|na|com|pro|pra|para) [a-z]`).test(parte) || (como.herda && feitos.length))) continue;
    if (c.evento && !(COMPROMISSO.test(parte) && /\bas \d|\d(?:h|:\d)/.test(parte) && TENHO.test(parte))) continue;
    if (!fechar(c.fim)) continue; // começo solto, como "Amanhã,": fica com o próximo pedaço
    desde = c.inicio;
    como = c;
  }
  if (feitos.length < 2 && !feitos.some((x) => x.r.tipo === 'varios')) return feitos.length === 1 && feitos[0].texto !== texto && ['compra', 'venda'].includes(feitos[0].r.tipo) ? feitos[0].r : null;

  feitos.forEach((x, i) => {
    const antes = feitos[i - 1];
    if (!antes || !x.semDia) return;
    const [d, a] = [x.r.dados, antes.r.dados];
    // "ontem recebi 200 e paguei 80": o dia vale para os dois.
    if (FEITO.has(x.r.tipo) && FEITO.has(antes.r.tipo) && d.situacao !== 'depois' && a.situacao !== 'depois') d.data = a.data;
    if (x.r.tipo === 'tarefa' && antes.r.tipo === 'tarefa' && a.data) { d.data = a.data; x.r.falta = x.r.falta.filter((k) => k !== 'data'); }
  });
  // "10 quilos de cobre e 5 de alumínio do Zé, no pix": cliente e pagamento ditos no fim valem para todos.
  for (let i = feitos.length - 1; i > 0; i--) {
    if (!feitos[i].herdou) continue;
    const [d, a] = [feitos[i].r.dados, feitos[i - 1].r.dados];
    a.forma ||= d.forma;
    if (['compra', 'venda'].includes(feitos[i].r.tipo) && feitos[i - 1].r.tipo === feitos[i].r.tipo && !a.contato_id !== !d.contato_id) { const c = a.contato_id ? a : d; for (const x of [a, d]) Object.assign(x, { contato_id: c.contato_id, contato: c.contato }); }
  }
  let itens = feitos.flatMap((x) => (x.r.tipo === 'varios' ? x.r.dados.itens : [x.r]));
  // O preço já cadastra o cliente novo: sem isto o mesmo nome entraria duas vezes.
  for (const c of itens.filter((x) => x.tipo === 'cliente' && !x.dados.id && !x.dados.endereco)) {
    const preco = itens.find((x) => x.tipo === 'preco' && x.dados.contato_novo && semAcento(x.dados.contato_novo) === semAcento(c.dados.nome));
    if (preco) { preco.dados.telefone ||= c.dados.telefone; itens = itens.filter((x) => x !== c); }
  }
  return itens.length === 1 ? itens[0] : pronto('varios', { itens });
}

function lembrete(f, hoje) {
  f.achar(/^(?:eu )?(preciso|tenho que|tenho de|precisa)(?: de)?\s+/);
  const repetir = f.achar(/\b(todo santo dia|todos os dias|todo dia(?! \d)|diariamente)\b/) ? 'diaria'
    : f.achar(/\b(toda semana)\b/) || /\b(toda|todo) (domingo|segunda|terca|quarta|quinta|sexta|sabado)/.test(f.t) ? 'semanal'
      : f.achar(/\b(todo mes|todos os meses|mensalmente)\b/) || /\btodo dia \d/.test(f.t) ? 'mensal' : 'nao';
  const hora = acharHora(f);
  const data = acharData(f, hoje, true);
  const importante = !!f.achar(/\b(e )?(urgente|importante|sem falta)\b/);
  f.achar(/\b(?:na|no) (?:minha |meu )?(?:agenda|calendario)\b/);
  const titulo = f.resto();
  return pronto('tarefa', { titulo: titulo || f.original, data: data ?? (hora || repetir !== 'nao' ? hoje : null), hora, repetir, importante });
}

const temDinheiro = (t) => /r\$|\b(reais|real|centavos|contos?|pila)\b/.test(t);

const PERIODO = /[, ]*\b(?:(?:tudo |todas? |todos )?(?:na |pela |de |da |a |no )(?:parte da |parte de |periodo da |comeco da |final da |fim da )?(manha|tarde|noite)|(?:bem )?(cedo|cedinho))\b/;
/** "Amanhã tenho três cargas de manhã": o dia vai para a data e o resto vira o título. */
function agenda(f, hoje, ctx) {
  const partes = dividirCompromissos(f, hoje, ctx);
  if (partes) return partes;
  f.achar(/\b(?:(?:eu|a gente|nos) )?(?:ja )?(?:tenho|temos|vou ter|vai ter|teremos|tem)\b(?! (?:que|de))/);
  const contato = acharNome(f.t, ctx.contatos, { certeza: true });
  const semHora = !/\b\d{1,2}(?:h|:\d{2}| horas)|\bas \d/.test(f.t);
  const periodo = semHora ? f.achar(PERIODO) : null;
  const p = lembrete(f, hoje);
  if (periodo) p.dados.titulo += periodo[1] ? `, ${{ manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' }[periodo[1]]}` : ', cedo';
  if (contato) p.dados.contato_id = contato.id;
  if (!p.dados.data) p.falta.push('data');
  return p;
}

/** "três cargas: uma no mercado às 8 e outra na oficina às 10" vira dois lembretes. */
function dividirCompromissos(f, hoje, ctx) {
  const oque = COMPROMISSO.exec(f.t)?.[1];
  if (!oque) return null;
  const inicios = [...f.t.matchAll(/(?:^|[,:;.] ?| e )(?:e )?(?:uma?|outr[oa]|a primeira|a segunda|a terceira|a quarta)(?= (?:(?:e|vai ser|sera) )?(?:no|na|em|do|da|as|para|pra|pro|com|la|de)\b)/g)];
  if (inicios.length < 2) return null;
  const data = acharData(new Frase(f.original.slice(0, inicios[0].index)), hoje, true) ?? acharData(new Frase(f.original), hoje, true);
  const nome = { cargas: 'Carga', coletas: 'Coleta', entregas: 'Entrega', retiradas: 'Retirada', viagens: 'Viagem', visitas: 'Visita', reunioes: 'Reunião', fretes: 'Frete' }[oque] ?? oque[0].toUpperCase() + oque.slice(1).replace(/s$/, '');
  const itens = inicios.map((m, i) => {
    const pedaco = new Frase(f.original.slice(m.index + m[0].length, inicios[i + 1]?.index).trim());
    const contato = acharNome(pedaco.t, ctx.contatos, { certeza: true });
    const hora = acharHora(pedaco);
    const resto = pedaco.original.split('').map((c, k) => (pedaco.livre[k] ? c : ' ')).join('').replace(/\s+/g, ' ').replace(/[ ,.;]+(?:e)?$/, '').trim();
    return pronto('tarefa', { titulo: `${nome} ${resto}`.trim(), data, hora, repetir: 'nao', importante: false, ...(contato ? { contato_id: contato.id } : {}) }, data ? [] : ['data']);
  });
  return pronto('varios', { itens });
}

// ---------- Cadastros: cliente, preço combinado, material e funcionário ----------

const FIM_DO_NOME = /[,.;:!?]|\s(?:com|que|telefone|celular|whatsapp|whats|zap|numero|endereco|na rua|na avenida|rua|avenida|o preco|preco|no valor|a (?=\d)|por (?=\d)|e (?=(?:coloc|bot|poe|cadastr|anot|o preco|o telefone|telefone))|como|pagando|paga|pago|vende|vendo|compra|ganha|ganhando|recebe|recebendo|salario|diaria|para (?=\d)|pra (?=\d))(?:\s|$)?|\s(?:e|é) (?=\d)|$/;
/** Pega o nome próprio que começa em "inicio" e arruma as maiúsculas se veio tudo minúsculo. */
function nomeProprio(original, inicio) {
  const pulo = /^[\s:,]*(?:(?:nov[oa]|chamad[oa]|de nome|com o nome(?: de)?|que (?:se )?chama|o nome (?:e|dele e|dela e)|e|é|o|a|os|as)\s+)*/i.exec(original.slice(inicio))[0].length;
  const resto = original.slice(inicio + pulo);
  const nome = resto.slice(0, FIM_DO_NOME.exec(semAcento(resto)).index).trim();
  if (nome.length < 2 || !/[a-zà-ú]/i.test(nome) || /^(ele|ela|esse|este|essa|esta|isso|mim|voce|gente|todos|todo mundo|cliente|preco)\b/.test(semAcento(nome))) return '';
  return nome === nome.toLowerCase() ? nome.replace(/(^|\s)(?!(?:de|do|da|dos|das|e)\s)(\S)/g, (_, a, b) => a + b.toUpperCase()) : nome[0].toUpperCase() + nome.slice(1);
}

function acharTelefone(f) {
  const m = f.achar(/[, ]*(?:(?:e |com )?(?:o |a )?(?:telefone|celular|whatsapp|whats|zap|fone|numero)(?: dele| dela| de contato)?(?: e| eh)?)?[: ,]*(\(?\d[\d\s,.()-]{6,}\d)/);
  if (!m) return '';
  const n = m[1].replace(/\D/g, '').replace(/^0(?=\d{10})/, '');
  if (n.length < 8 || n.length > 11) return '';
  const local = n.slice(-(n.length === 11 || n.length === 9 ? 9 : 8));
  return `${n.length > 9 ? `(${n.slice(0, 2)}) ` : ''}${local.slice(0, -4)}-${local.slice(-4)}`;
}
function acharEndereco(f) {
  const m = f.achar(/[, ]*(?:(?:e |com )?(?:o )?endereco(?: dele| dela)?(?: e| eh)?[: ,]*(?:na |no |a )?|(?:que )?(?:fica |mora )(?:na |no )|na (?=rua|avenida|av\b|travessa|estrada|alameda|rodovia))(\S.*?)(?=[,;] ?(?:o )?(?:telefone|celular|whatsapp|zap|preco)|[.;!]|$)/)
    ?? f.achar(/[, ]+((?:rua|avenida|av\.?|travessa|estrada|alameda|rodovia) \S.*?)(?=[,;] ?(?:o )?(?:telefone|celular|whatsapp|zap|preco)|[;!]|$)/);
  if (!m) return '';
  const onde = f.t.indexOf(m[1], Math.max(m.index, 0));
  const s = f.original.slice(onde, onde + m[1].length).trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

const NUM_PRECO = String.raw`(?:r\$\s*)?(\d[\d.,]*\d|\d)(?![\d/:])\s*(reais|real|centavos?)?`;
const PRECO_NA_FALA = new RegExp(String.raw`(?:\b(?:a|por|para|pra|e|de|em|fica|custa|agora|pago|paga|vendo|cobro|preco|valor)[: ]+|[:=] ?|r\$\s*(?=\d))${NUM_PRECO}(?:\s*(?:o|por|no|cada|/|a)\s*(?:kg|quilo|kilo|unidade|tonelada))?|\b${NUM_PRECO}\s*(?:o|por|no|cada|/|a)\s*(?:kg|quilo|kilo|unidade|tonelada)\b|\b(\d[\d.,]*\d|\d)\s*(reais|real|centavos?)\b`, 'g');
const lerPrecos = (t) => [...t.matchAll(PRECO_NA_FALA)].map((m) => {
  const n = m[1] ?? m[3] ?? m[5];
  return { inicio: m.index, preco: /^centavo/.test(m[2] ?? m[4] ?? m[6] ?? '') ? lerNumero(n) : centavosDePreco(n) };
}).filter((x) => x.preco > 0);

const VERBO_CADASTRO = /^(cadastr\w*|registr\w*|adicion\w*|inclu\w*|cri[ae]\w*|salv\w*|guard\w*|coloc\w*|coloqu\w*|bot[ae]\w*|poe|ponh\w*|anot\w*|mud[ae]\w*|troc\w*|troqu\w*|atualiz\w*|alter\w*)\b/;

function lerCadastro(texto, ctx) {
  const f = new Frase(texto);
  const { t } = f;
  const verbo = VERBO_CADASTRO.test(t);
  const novo = /^(nov[oa]) (cliente|fornecedor|comprador|material|funcionari[oa])\b/.test(t);

  // ---- Funcionário ----
  const func = /\bfuncionari[oa]\b/.exec(t);
  if ((verbo || novo) && func && !acharNome(t, ctx.funcionarios)) {
    const nome = nomeProprio(texto, func.index + func[0].length);
    const semTelefone = new Frase(texto);
    const telefone = acharTelefone(semTelefone);
    const porDia = /\b(por dia|a diaria|diaria|ao dia)\b/.test(t);
    const tipo = porDia ? 'diaria' : /\b(por semana|semanal|semana)\b/.test(t) ? 'semanal' : /\bquinzena\w*\b/.test(t) ? 'quinzenal' : 'mensal';
    return pronto('funcionario', { nome, telefone, valor: acharDinheiro(semTelefone), tipo_pagamento: tipo }, ['conferir']);
  }

  // ---- Material novo ----
  const mat = /\bmateria(?:l|is)\b(?: nov[oa])?/.exec(t);
  const materialExiste = acharNome(t, ctx.materiais);
  if ((verbo || novo) && mat && !materialExiste && !/\bcliente\b/.test(t)) {
    const nome = nomeProprio(texto, mat.index + mat[0].length);
    const venda = /\b(vendo|vender|venda)\b/.test(t);
    const preco = lerPrecos(t)[0]?.preco ?? null;
    return pronto('material', { nome, unidade: /\btonelada\b/.test(t) ? 'tonelada' : /\bunidade\b/.test(t) ? 'unidade' : 'kg', preco_compra: venda ? null : preco, preco_venda: venda ? preco : null }, nome ? [] : ['nome']);
  }

  // ---- De qual cliente? ----
  const exato = ctx.contatos.filter((c) => new RegExp(`(^|[^a-z0-9])${semAcento(c.nome).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(t)).sort((a, b) => b.nome.length - a.nome.length)[0];
  const dito = /\b(?:clientes?|fornecedor(?:a|es)?|comprador(?:a|es)?|contato)\b/.exec(t);
  const comoCliente = /\bcomo (?:nov[oa] )?(?:clientes?|fornecedora?|compradora?)\b/.exec(t);
  const ultimo = /\b(ele|ela|dele|dela|nele|nela|(?:esse|essa|este|esta|nesse|nessa|desse|dessa|neste|deste) (?:cliente|contato)|mesmo cliente)\b/.test(t) ? ctx.ultimo ?? null : null;
  let nomeNovo = '';
  if (!exato && verbo && comoCliente) nomeNovo = nomeProprio(texto.slice(0, comoCliente.index), VERBO_CADASTRO.exec(t)[0].length);
  else if (!exato && (verbo || novo) && dito && !/\b(?:n?esse|n?este|desse|deste|mesmo) $/.test(t.slice(0, dito.index))) nomeNovo = nomeProprio(texto, dito.index + dito[0].length);

  // ---- Preço ----
  const semCliente = exato ? t.replace(semAcento(exato.nome), ' '.repeat(exato.nome.length)) : t;
  const negocioFeito = /\b(comprei|vendi|compramos|vendemos|paguei|recebi|gastei|chegou|entrou|peguei|caiu|deve|devendo|devo|receber|vale|gasto|gastar)\b/.test(t) || !!acharQuantidade(new Frase(texto));
  const falaDePreco = verbo || (materialExiste && /\b(?:e|custa|fica|ficou|sai|saiu por|combinado) (?:por |a |em )?(?:r\$ ?)?\d/.test(t)) || /\b(precos?|tabela|combin\w+|fechei|fechamos|passou (?:a|para|pra)|agora (?:e|ta|esta|fica|vai ser))\b/.test(t) || /\b(?:pago|vendo|cobro|(?:me|ele|ela) paga)\b.*\d/.test(t);
  if (falaDePreco && !negocioFeito) {
    const itens = lerItensDePreco(semCliente, ctx.materiais);
    if (itens.length) {
      let contato = exato ?? (nomeNovo ? null : acharNome(semMateriais(t, ctx.materiais), ctx.contatos)) ?? null;
      if (!contato && !nomeNovo) contato = ultimo;
      if (!contato && !nomeNovo) {
        // "coloca o cobre a 38 para a Metalúrgica Santos", que ainda não está no cadastro.
        const p = [...t.matchAll(/\b(?:para|pra|pro|do|da|com|pros|pras) (?:o |a )?(?=[a-z])/g)].filter((m) => m.index > itens[0].fim || itens.length === 1).at(-1);
        const depois = p ? texto.slice(p.index + p[0].length) : '';
        if (p && !acharNome(semAcento(depois), ctx.materiais) && !/^(quilo|kg|kilo|unidade|tonelada|preco|valor|compra|venda|tabela|material)\b/.test(semAcento(depois))) nomeNovo = nomeProprio(texto, p.index + p[0].length);
      }
      const semDono = !contato && !nomeNovo && /\b(cliente|ele|ela|dele|dela)\b/.test(t);
      const lado = /\b(vendo|vender|venda|cobro|cobrar|(?:ele|ela|eles) (?:me )?pagam?|me pagam?|comprador)\b/.test(t) ? 'venda' : /\b(pago|pagar|pagamos|compro|comprar|compra|me vende|fornecedor)\b/.test(t) ? 'compra' : { fornecedor: 'compra', comprador: 'venda' }[contato?.tipo] ?? null;
      const falta = [];
      if (semDono) falta.push('contato');
      if (!lado) falta.push('operacao');
      if (itens.some((i) => !i.material_id)) falta.push('material');
      return pronto('preco', {
        contato_id: contato?.id ?? null, contato: contato?.nome ?? null, contato_novo: nomeNovo || null, telefone: nomeNovo ? acharTelefone(new Frase(texto)) : '',
        operacao: lado, itens: itens.map(({ material_id, material, unidade, preco }) => ({ material_id, material, unidade, preco })),
      }, falta);
    }
  }

  // ---- Cliente ----
  const g = new Frase(texto);
  const telefone = acharTelefone(g);
  const endereco = acharEndereco(g);
  const conhecido = exato ?? (verbo && !nomeNovo && (telefone || endereco) ? acharNome(t, ctx.contatos) ?? ultimo : null);
  if (verbo && conhecido && (telefone || endereco) && !/\b(paguei|recebi|dia|amanha)\b/.test(t)) return pronto('cliente', { id: conhecido.id, nome: conhecido.nome, telefone, endereco });
  if ((verbo || novo) && (dito || comoCliente) && !/\bpreco\b/.test(t) && !(verbo && /^(anot|coloc|bot|poe|ponh|mud|troc|atualiz|alter)/.test(t) && !nomeNovo && !exato)) {
    if (exato) return pronto('cliente', { id: exato.id, nome: exato.nome, telefone, endereco });
    const compra = /\b(comprador\w*|compra (?:de mim|da gente|meu|minha|material)|que compra|que (?:eu )?vendo|para quem (?:eu )?vendo)\b/.test(t);
    const vende = /\b(fornecedor\w*|(?:me )?vende|que (?:eu )?compro|de quem (?:eu )?compro)\b/.test(t);
    return pronto('cliente', { nome: nomeNovo, telefone, endereco, tipo: compra && vende ? 'ambos' : compra ? 'comprador' : 'fornecedor' }, nomeNovo ? [] : ['nome']);
  }
  // "cadastra a Transportadora Lima, telefone 11…": não disse "cliente", mas só pode ser.
  if (/^(cadastr|adicion)/.test(t) && !dito && !mat && !func && !/\b(preco|conta|gasto|lembrete|tarefa|nota|anotacao|vale)\b/.test(t) && (telefone || endereco || (!/\d/.test(t) && t.split(' ').length <= 6))) {
    if (exato) return pronto('cliente', { id: exato.id, nome: exato.nome, telefone, endereco });
    const nome = nomeProprio(texto, VERBO_CADASTRO.exec(t)[0].length);
    if (nome) return pronto('cliente', { nome, telefone, endereco, tipo: 'fornecedor' });
  }
  // "cadastra o preço" sem dizer qual: abre a janela para completar.
  if (verbo && /\bprecos?\b/.test(t) && !/\d/.test(t)) {
    const contato = exato ?? acharNome(t, ctx.contatos) ?? ultimo;
    return pronto('preco', { contato_id: contato?.id ?? null, contato: contato?.nome ?? null, contato_novo: nomeNovo || null, telefone: '', operacao: { fornecedor: 'compra', comprador: 'venda' }[contato?.tipo] ?? null, itens: materialExiste ? [{ material_id: materialExiste.id, material: materialExiste.nome, unidade: materialExiste.unidade, preco: null }] : [] }, ['preco']);
  }
  return null;
}

/** Tira os nomes de material da frase, para "ferro" não ser confundido com um cliente. */
const semMateriais = (t, materiais) => {
  const nomes = new Set(materiais.flatMap((m) => semAcento(m.nome).split(/[^a-z0-9]+/)).filter((p) => p.length > 2));
  return t.replace(/[a-z0-9]+/g, (p) => (nomes.has(p) ? ' '.repeat(p.length) : p));
};

/** "cobre a 38 e alumínio a 6,50": cada preço com o material que está mais perto dele. */
function lerItensDePreco(t, materiais) {
  let achados = lerPrecos(t);
  if (!achados.length) {
    // "combinei 40 no cobre": se só tem um número na frase, é ele.
    const soltos = [...t.matchAll(/(?<![\w/:.,])\d[\d.,]*(?<![.,])(?![\w/:])/g)];
    if (soltos.length !== 1 || !acharNome(t, materiais)) return [];
    achados = [{ inicio: soltos[0].index, preco: centavosDePreco(soltos[0][0]) }];
  }
  const pedacos = [];
  if (achados.length === 1) pedacos.push({ texto: t, ...achados[0] });
  else {
    // Corta em cada "e", vírgula ou ponto e vírgula que separa um par do outro.
    let de = 0;
    for (let i = 0; i < achados.length; i++) {
      const ate = i + 1 < achados.length ? achados[i].inicio + 1 + (/(?:,(?!\d)|;| e (?!\d))/.exec(t.slice(achados[i].inicio + 1, achados[i + 1].inicio + 1))?.index ?? achados[i + 1].inicio - achados[i].inicio - 1) : t.length;
      pedacos.push({ texto: t.slice(de, ate), ...achados[i] });
      de = ate;
    }
  }
  const itens = [];
  for (const p of pedacos) {
    const citados = achados.length === 1 ? varios(p.texto, materiais) : [acharNome(p.texto, materiais)].filter(Boolean);
    for (const m of citados.length ? citados : [null]) itens.push({ material_id: m?.id ?? null, material: m?.nome ?? null, unidade: m?.unidade ?? 'kg', preco: p.preco, fim: p.inicio });
  }
  return itens.some((i) => i.material_id) || /\b(precos?|material|quilo|kg)\b/.test(t) ? itens : [];
}
/** "cobre e ferro a 38": os dois ficam com o mesmo preço. */
const varios = (t, materiais) => {
  const partes = t.split(/,(?!\d)| e (?!\d)/).map((x) => acharNome(x, materiais)).filter(Boolean);
  const unicos = [...new Map(partes.map((m) => [m.id, m])).values()];
  return unicos.length ? unicos : [acharNome(t, materiais)].filter(Boolean);
};

function acharForma(f) {
  for (const [nome, re] of FORMAS) if (f.achar(re)) return nome;
  return '';
}

const pronto = (tipo, dados, falta = []) => ({ tipo, dados, falta });
