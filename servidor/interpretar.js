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
    const s = Array.from(this.original, (c, i) => (this.livre[i] ? c : ' ')).join('').replace(/[.,;:!]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    const p = s.split(' ').filter(Boolean);
    while (p.length && PALAVRAS_FRACAS.has(semAcento(p[0]))) p.shift();
    while (p.length && PALAVRAS_FRACAS.has(semAcento(p.at(-1)))) p.pop();
    const r = p.join(' ');
    return r ? r[0].toUpperCase() + r.slice(1) : '';
  }
}

const POR_EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const PALAVRA_NUM = `(?:${Object.keys(POR_EXTENSO).join('|')}|mil)`;
/** "cento e cinquenta reais" -> "150 reais". Só troca quando depois vem dinheiro ou peso. */
export function numerosEmAlgarismos(texto) {
  const original = String(texto).normalize('NFC');
  const t = semAcento(original);
  const re = new RegExp(`\\b${PALAVRA_NUM}(?:(?: e | )${PALAVRA_NUM})*(?=\\s+(?:reais|real|contos?|pila|kgs?|quilos?|kilos?|toneladas?))`, 'g');
  let saida = '';
  let fim = 0;
  for (const m of t.matchAll(re)) {
    let total = 0;
    let parte = 0;
    for (const p of m[0].split(/ e | /)) { if (p === 'mil') { total += (parte || 1) * 1000; parte = 0; } else parte += POR_EXTENSO[p]; }
    saida += original.slice(fim, m.index) + (total + parte);
    fim = m.index + m[0].length;
  }
  return saida + original.slice(fim);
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
  const m = f.achar(/\b(?:as |a partir das )?(\d{1,2})(?:h(\d{2})?|:(\d{2})(?:h)?| horas)(?: da (manha|tarde|noite))?(?=\s|$|[.,;!\u0001])/)
    ?? f.achar(/\bas (\d{1,2})()()(?: da (manha|tarde|noite))?(?=\s|$|[.,;!\u0001])/);
  if (!m) return f.achar(/\b(?:ao )?meio[- ]dia\b/) ? '12:00' : null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? m[3] ?? 0) || 0;
  if ((m[4] === 'tarde' || m[4] === 'noite') && h < 12) h += 12;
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

export function ehPergunta(texto) {
  const t = semAcento(texto).trim();
  return t.endsWith('?') || PERGUNTA.test(t);
}

/**
 * ctx: { hoje, contatos, materiais, funcionarios }
 * Devolve { tipo, dados, falta } ou null quando não entendeu.
 */
export function interpretar(frase, ctx) {
  if (ehPergunta(frase)) return null;
  const texto = numerosEmAlgarismos(frase);
  const f = new Frase(texto);
  if (f.t.length < 3) return null;
  const { hoje } = ctx;

  const anotar = f.achar(/^(?:(?:por favor|oi|ola|ei)[, ]+)?(anota|anote|anotar|registra|registre|lanca|lance|coloca|coloque|poe)(?: ai| ae| pra mim| para mim)*(?: que)?[:, ]+/);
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
  const euDevo = /\b(devo|tenho (que|de) pagar|preciso pagar|vou pagar|(para|pra) pagar|vence|falta pagar|fiquei devendo)\b/.test(t) || (lembrar && /\bpagar\b/.test(t));
  if (temNumero && (meDeve || euDevo)) {
    const vencimento = acharData(f, hoje, true);
    const forma = acharForma(f);
    f.achar(/\b(?:que )?(?:eu )?(ainda )?(me deve(?:ndo)?|ficou devendo|ficou de (?:me )?pagar|vai (?:me )?(?:pagar|mandar|depositar|transferir)|tenho (?:para|pra|que) receber|(?:para|pra) receber|devo|tenho (?:que|de) pagar|preciso pagar|vou pagar|(?:para|pra) pagar|falta pagar|fiquei devendo|pagar)\b/);
    f.achar(/\b(que )?vence\b/);
    const valor = acharDinheiro(f);
    // Sem valor não é conta, é lembrete ("tenho que pagar o contador dia 10").
    if (valor) {
      const tipo = meDeve ? 'entrada' : 'saida';
      const descricao = f.resto() || (contato?.nome ?? (meDeve ? 'Valor a receber' : 'Conta a pagar'));
      return pronto('conta', { tipo, descricao, valor, vencimento: vencimento ?? hoje, forma, contato_id: contato?.id ?? null, contato: contato?.nome ?? null, categoria: adivinharCategoria(texto, tipo) }, vencimento ? [] : ['vencimento']);
    }
    return lembrete(new Frase(texto), hoje);
  }

  // ---- Dinheiro que entrou ou saiu ----
  const entrada = /\b(recebi|recebemos|entrou|entraram|ganhei|me pagou|me pagaram|caiu|depositou|depositaram|transferiu|mandou)\b/.test(t);
  const saida = /\b(paguei|pagamos|gastei|gastamos|saiu|comprei|abasteci|coloquei|botei|tirei|retirei|separei|custou|gasto com|mandei|transferi)\b/.test(t);
  if (!lembrar && (entrada || saida) && temNumero) {
    const certo = acharNome(t, ctx.contatos, { certeza: true });
    const tipo = entrada && !/\b(paguei|gastei)\b/.test(t) ? 'entrada' : 'saida';
    const forma = acharForma(f);
    const data = acharData(f, hoje, false) ?? hoje;
    const valor = acharDinheiro(f);
    f.achar(/\b(eu )?(recebi|recebemos|entrou|entraram|ganhei|me pagou|me pagaram|caiu|depositou|depositaram|transferiu|mandou|mandei|transferi|separei|paguei|pagamos|gastei|gastamos|saiu|comprei|coloquei|botei|tirei|retirei|gasto)\b/);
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
    const texto = f.original.slice(anotar[0].length).trim();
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

function lembrete(f, hoje) {
  f.achar(/^(?:eu )?(preciso|tenho que|tenho de|precisa)(?: de)?\s+/);
  const repetir = f.achar(/\b(todo santo dia|todos os dias|todo dia(?! \d)|diariamente)\b/) ? 'diaria'
    : f.achar(/\b(toda semana)\b/) || /\b(toda|todo) (domingo|segunda|terca|quarta|quinta|sexta|sabado)/.test(f.t) ? 'semanal'
      : f.achar(/\b(todo mes|todos os meses|mensalmente)\b/) || /\btodo dia \d/.test(f.t) ? 'mensal' : 'nao';
  const hora = acharHora(f);
  const data = acharData(f, hoje, true);
  const importante = !!f.achar(/\b(e )?(urgente|importante|sem falta)\b/);
  const titulo = f.resto();
  return pronto('tarefa', { titulo: titulo || f.original, data: data ?? (hora || repetir !== 'nao' ? hoje : null), hora, repetir, importante });
}

function acharForma(f) {
  for (const [nome, re] of FORMAS) if (f.achar(re)) return nome;
  return '';
}

const pronto = (tipo, dados, falta = []) => ({ tipo, dados, falta });
