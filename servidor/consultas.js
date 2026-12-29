// Perguntas sobre o que já foi registrado: quem mais compra, quanto entrou, o que rende mais.
// A conta é sempre feita aqui. A IA, quando ajuda, só escolhe qual conta fazer.
import { todos, um } from './banco.js';
import { hoje, somarDias, somarMeses, inicioDoMes, fimDoMes, diaDaSemana, diasEntre, dataBr, dataValida, semAcento } from './util.js';
import { relatorio } from './relatorios.js';
import { contatos, materiais } from './cadastros.js';
import { dinheiro, preco as emPreco, quantidade } from '../publico/js/numeros.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const nomeDoMes = (data) => `${MESES[Number(data.slice(5, 7)) - 1]} de ${data.slice(0, 4)}`;
const maiuscula = (s) => s[0].toUpperCase() + s.slice(1);
export const juntar = (lista) => (lista.length < 2 ? lista.join('') : `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}`);

/** Os períodos citados na pergunta, sempre olhando para trás. */
export function periodos(t) {
  const h = hoje();
  const mes = inicioDoMes(h);
  const ano = Number(h.slice(0, 4));
  const semana = somarDias(h, -((diaDaSemana(h) + 6) % 7));
  const lista = [];
  const por = (re, nome, de, ate) => { if (re.test(t)) lista.push({ nome, de, ate }); };
  por(/\bhoje\b/, 'Hoje', h, h);
  por(/\bontem\b/, 'Ontem', somarDias(h, -1), somarDias(h, -1));
  por(/\bsemana passada\b/, 'Semana passada', somarDias(semana, -7), somarDias(semana, -1));
  por(/\b(esta|essa|nesta|nessa|da|na) semana\b(?! passada)/, 'Esta semana', semana, h);
  por(/\bmes passado\b/, 'Mês passado', somarMeses(mes, -1), fimDoMes(somarMeses(mes, -1)));
  por(/\b(este|esse|neste|nesse|do|no) mes\b(?! passado)/, 'Este mês', mes, h);
  por(/\bano passado\b/, 'Ano passado', `${ano - 1}-01-01`, `${ano - 1}-12-31`);
  por(/\b(este|esse|neste|nesse|do|no) ano\b(?! passado)/, 'Este ano', `${ano}-01-01`, h);
  const ultimos = /\bultim[oa]s (\d{1,3}) (dias|semanas|meses)\b/.exec(t);
  if (ultimos) {
    const n = Number(ultimos[1]);
    lista.push({ nome: `Nos últimos ${n} ${ultimos[2]}`, de: ultimos[2] === 'meses' ? somarMeses(h, -n) : somarDias(h, -n * (ultimos[2] === 'semanas' ? 7 : 1) + 1), ate: h });
  }
  MESES.forEach((nome, i) => {
    if (!new RegExp(`\\b${semAcento(nome)}\\b`).test(t)) return;
    const de = `${ano - (i + 1 > Number(h.slice(5, 7)) ? 1 : 0)}-${String(i + 1).padStart(2, '0')}-01`;
    lista.push({ nome: `${nome} de ${de.slice(0, 4)}`, de, ate: fimDoMes(de) });
  });
  const dia = /\b(?:no )?dia (\d{1,2})(?:\/(\d{1,2}))?\b/.exec(t);
  if (dia && !lista.length) {
    const [d, m] = [Number(dia[1]), Number(dia[2] ?? h.slice(5, 7))];
    const data = (a, b) => `${a}-${String(b).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    let qual = data(ano, m);
    if (qual > h) qual = dia[2] ? data(ano - 1, m) : data(...somarMeses(mes, -1).split('-').map(Number));
    if (dataValida(qual)) lista.push({ nome: `No dia ${dataBr(qual).slice(0, 5)}`, de: qual, ate: qual });
  }
  const nomeDia = SEMANA.findIndex((s) => new RegExp(`\\b(na|no|nesta|neste|essa|esse|ultim[oa]) ${s}(?:[- ]feira)?\\b`).test(t));
  if (nomeDia >= 0 && !lista.length) {
    const data = somarDias(h, -((diaDaSemana(h) - nomeDia + 7) % 7));
    lista.push({ nome: `No dia ${dataBr(data).slice(0, 5)}`, de: data, ate: data });
  }
  return lista;
}

const TUDO = { nome: 'Somando tudo que está no sistema', de: '1900-01-01', ate: '9999-12-31', tudo: true };
/** "Este mês, " no começo da frase; sem período, a frase começa direto. */
const comecar = (p, frase) => (p.tudo ? maiuscula(frase) : `${maiuscula(p.nome)}, ${frase}`);
const fecho = (p) => (p.tudo ? `\n${TUDO.nome}.` : '');
const vezes = (n, tipo) => `${n} ${tipo}${n === 1 ? '' : 's'}`;

// ---------- Quem e o quê ----------

function porCliente({ tipo, material, ordem }, p) {
  const l = todos(
    `SELECT c.id, c.nome, COUNT(DISTINCT n.id) AS vezes, SUM(i.total) AS total, SUM(i.qtd) AS qtd
     FROM negocios n JOIN negocio_itens i ON i.negocio_id=n.id LEFT JOIN contatos c ON c.id=n.contato_id
     WHERE n.tipo=? AND n.data BETWEEN ? AND ? ${material ? 'AND i.material_id=?' : ''} GROUP BY n.contato_id`,
    ...[tipo, p.de, p.ate, material?.id].filter((x) => x !== undefined));
  const valor = (x) => (material ? x.qtd : x.total);
  const comNome = l.filter((x) => x.id).sort((a, b) => (ordem === 'menos' ? valor(a) - valor(b) : valor(b) - valor(a)));
  const semNome = l.find((x) => !x.id);
  const oque = material ? ` ${material.nome}` : '';
  const verbo = tipo === 'compra' ? (p.tudo ? 'compra' : 'comprou') : p.tudo ? 'vende' : 'vendeu';
  if (!comNome.length) return comecar(p, `não tem nenhuma ${tipo}${material ? ` de ${material.nome}` : ''} com cliente anotado.`);
  const quanto = (x) => `${material ? `${quantidade(x.qtd)} ${material.unidade}, ` : ''}${dinheiro(x.total)} em ${vezes(x.vezes, tipo)}`;
  const quem = tipo === 'compra' ? 'o cliente de quem' : 'o cliente para quem';
  return comecar(p, `${quem} você ${ordem === 'menos' ? 'menos' : 'mais'} ${verbo}${oque} é ${comNome[0].nome}: ${quanto(comNome[0])}.`)
    + (comNome.length > 1 ? `\nDepois vem:\n${comNome.slice(1, 5).map((x) => `• ${x.nome}: ${quanto(x)}`).join('\n')}` : '')
    + (semNome ? `\nTem mais ${dinheiro(semNome.total)} sem cliente anotado.` : '') + fecho(p);
}

function porMaterial({ tipo, ordem }, p) {
  const l = todos(
    `SELECT m.nome, m.unidade, SUM(i.qtd) AS qtd, SUM(i.total) AS total FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id JOIN materiais m ON m.id=i.material_id
     WHERE n.tipo=? AND n.data BETWEEN ? AND ? GROUP BY m.id ORDER BY total ${ordem === 'menos' ? 'ASC' : 'DESC'}`, tipo, p.de, p.ate);
  if (!l.length) return comecar(p, `não tem nenhuma ${tipo} registrada.`);
  const quanto = (x) => `${dinheiro(x.total)} (${quantidade(x.qtd)} ${x.unidade})`;
  return comecar(p, `o material que você ${ordem === 'menos' ? 'menos' : 'mais'} ${tipo === 'compra' ? (p.tudo ? 'compra' : 'comprou') : p.tudo ? 'vende' : 'vendeu'} é ${l[0].nome}: ${quanto(l[0])}.`)
    + (l.length > 1 ? `\nDepois vem:\n${l.slice(1, 5).map((x) => `• ${x.nome}: ${quanto(x)}`).join('\n')}` : '') + fecho(p);
}

function ganhoPorMaterial({ material, ordem }, p) {
  const de = p.tudo ? um('SELECT MIN(data) AS d FROM negocios').d ?? hoje() : p.de;
  const l = relatorio({ de, ate: p.tudo ? hoje() : p.ate }).materiais.filter((x) => x.ganho !== null && (!material || x.id === material.id))
    .sort((a, b) => (ordem === 'menos' ? a.ganho - b.ganho : b.ganho - a.ganho));
  if (!l.length) return comecar(p, `ainda não dá para saber o ganho${material ? ` com ${material.nome}` : ''}: precisa ter compra e venda registradas.`);
  const conta = 'É o valor da venda menos o que você pagou em média pelo material. Não desconta diesel, salário e outros gastos.';
  if (material) return `${comecar(p, `você ganhou ${dinheiro(l[0].ganho)} com ${material.nome}, vendendo ${quantidade(l[0].qtd_vendida)} ${material.unidade}.`)}\n${conta}${fecho(p)}`;
  return `${comecar(p, `o material que ${ordem === 'menos' ? 'menos' : 'mais'} dá ganho é ${l[0].nome}: ${dinheiro(l[0].ganho)}.`)}`
    + `${l.length > 1 ? `\nDepois vem:\n${l.slice(1, 5).map((x) => `• ${x.nome}: ${dinheiro(x.ganho)}`).join('\n')}` : ''}\n${conta}${fecho(p)}`;
}

function gastosPorTipo(p) {
  const l = todos(
    `SELECT COALESCE(c.nome,'Sem categoria') AS nome, SUM(l.valor) AS total FROM lancamentos l LEFT JOIN categorias c ON c.id=l.categoria_id
     WHERE l.tipo='saida' AND l.pago_em BETWEEN ? AND ? GROUP BY c.id ORDER BY total DESC`, p.de, p.ate);
  if (!l.length) return comecar(p, 'não saiu nenhum dinheiro.');
  return comecar(p, `o que mais leva o seu dinheiro é ${l[0].nome.toLowerCase()}: ${dinheiro(l[0].total)}.`)
    + (l.length > 1 ? `\nDepois vem:\n${l.slice(1, 6).map((x) => `• ${x.nome}: ${dinheiro(x.total)}`).join('\n')}` : '') + fecho(p);
}

const POR_MES = {
  compra: ["SELECT substr(data,1,7) AS mes, SUM(total) AS total FROM negocios WHERE tipo='compra' AND data <= ? GROUP BY mes", 'você comprou'],
  venda: ["SELECT substr(data,1,7) AS mes, SUM(total) AS total FROM negocios WHERE tipo='venda' AND data <= ? GROUP BY mes", 'você vendeu'],
  entrada: ["SELECT substr(pago_em,1,7) AS mes, SUM(valor) AS total FROM lancamentos WHERE tipo='entrada' AND pago_em <= ? GROUP BY mes", 'entrou'],
  saida: ["SELECT substr(pago_em,1,7) AS mes, SUM(valor) AS total FROM lancamentos WHERE tipo='saida' AND pago_em <= ? GROUP BY mes", 'saiu'],
  sobra: ["SELECT substr(pago_em,1,7) AS mes, SUM(CASE tipo WHEN 'entrada' THEN valor ELSE -valor END) AS total FROM lancamentos WHERE pago_em <= ? GROUP BY mes", 'sobrou'],
};
function porDia({ sobre, ordem }, p) {
  const [sql, verbo] = POR_MES[sobre] ?? POR_MES.venda;
  const l = todos(sql.replace(/,1,7\)/, ',1,10)').replace('<= ?', 'BETWEEN ? AND ?').replace('AS mes', 'AS dia').replace('BY mes', 'BY dia') + ` ORDER BY total ${ordem === 'menos' ? 'ASC' : 'DESC'} LIMIT 4`, p.de, p.tudo ? hoje() : p.ate);
  if (!l.length) return comecar(p, 'não tem nada registrado.');
  return `${comecar(p, `o dia em que ${verbo} ${ordem === 'menos' ? 'menos' : 'mais'} foi ${dataBr(l[0].dia)}: ${dinheiro(l[0].total)}.`)}${l.length > 1 ? `\nDepois vem:\n${l.slice(1).map((x) => `• ${dataBr(x.dia)}: ${dinheiro(x.total)}`).join('\n')}` : ''}${fecho(p)}`;
}
function porMes({ sobre, ordem }) {
  const [sql, verbo] = POR_MES[sobre] ?? POR_MES.venda;
  const l = todos(`${sql} ORDER BY mes DESC LIMIT 24`, hoje());
  if (!l.length) return 'Ainda não tem nada registrado para comparar os meses.';
  const linha = (x) => `• ${maiuscula(nomeDoMes(`${x.mes}-01`))}: ${dinheiro(x.total)}`;
  if (ordem) {
    const o = [...l].sort((a, b) => (ordem === 'menos' ? a.total - b.total : b.total - a.total));
    return `O mês em que ${verbo} ${ordem === 'menos' ? 'menos' : 'mais'} foi ${nomeDoMes(`${o[0].mes}-01`)}: ${dinheiro(o[0].total)}.${o.length > 1 ? `\nDepois vem:\n${o.slice(1, 4).map(linha).join('\n')}` : ''}`;
  }
  // O mês que ainda não acabou puxaria a média para baixo.
  const fechados = l.filter((x) => x.mes < hoje().slice(0, 7)).slice(0, 6);
  const media = fechados.length ? `Em média, ${verbo} ${dinheiro(Math.round(fechados.reduce((s, x) => s + x.total, 0) / fechados.length))} por mês (${fechados.length === 1 ? 'só um mês fechado até agora' : `média de ${fechados.length} meses fechados`}).\n` : '';
  return `${media}${maiuscula(`${verbo} mês a mês:`)}\n${l.slice(0, 6).map(linha).join('\n')}`;
}

// ---------- Um cliente ----------

function comCliente({ tipo, contato, material }, p) {
  const l = todos(
    `SELECT m.nome, m.unidade, SUM(i.qtd) AS qtd, SUM(i.total) AS total FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id JOIN materiais m ON m.id=i.material_id
     WHERE n.contato_id=? AND n.tipo=? AND n.data BETWEEN ? AND ? ${material ? 'AND m.id=?' : ''} GROUP BY m.id ORDER BY total DESC`,
    ...[contato.id, tipo, p.de, p.ate, material?.id].filter((x) => x !== undefined));
  const q = um('SELECT COUNT(*) AS n FROM negocios WHERE contato_id=? AND tipo=? AND data BETWEEN ? AND ?', contato.id, tipo, p.de, p.ate).n;
  const [fez, prep] = tipo === 'compra' ? ['comprou', 'de'] : ['vendeu', 'para'];
  if (!l.length) return comecar(p, `você não ${fez} ${material ? material.nome : 'nada'} ${prep} ${contato.nome}.`);
  return `${comecar(p, `você ${fez} ${dinheiro(l.reduce((s, x) => s + x.total, 0))} ${prep} ${contato.nome}${material ? '' : `, em ${vezes(q, tipo)}`}: ${juntar(l.slice(0, 6).map((x) => `${quantidade(x.qtd)} ${x.unidade} de ${x.nome}`))}.`)}${fecho(p)}`;
}

function ultimoNegocio({ contato, tipo }) {
  const n = um(
    `SELECT n.data, n.tipo, n.total, c.nome AS contato, (SELECT GROUP_CONCAT(REPLACE(CAST(i.qtd AS TEXT),'.',',') || ' ' || m.unidade || ' de ' || m.nome, ', ') FROM negocio_itens i JOIN materiais m ON m.id=i.material_id WHERE i.negocio_id=n.id) AS itens
     FROM negocios n LEFT JOIN contatos c ON c.id=n.contato_id WHERE (?1 IS NULL OR n.contato_id=?1) AND (?2 IS NULL OR n.tipo=?2) ORDER BY n.data DESC, n.id DESC LIMIT 1`, contato?.id ?? null, tipo ?? null);
  if (!n) return `Não tem nenhum${tipo ? `a ${tipo}` : ' negócio'} registrado${tipo ? 'a' : ''}${contato ? ` com ${contato.nome}` : ''}.`;
  const dias = diasEntre(n.data, hoje());
  const faz = dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias, em ${dataBr(n.data)}`;
  return `A última ${n.tipo}${n.contato ? ` ${n.tipo === 'compra' ? 'de' : 'para'} ${n.contato}` : ''} foi ${faz}: ${n.itens.replace(/,0 /g, ' ')}, por ${dinheiro(n.total)}.`;
}

function precosDoCliente({ contato }) {
  const l = contatos.ver(contato.id).precos;
  if (!l.length) return `${contato.nome} não tem preço combinado. Vale o preço normal.`;
  const linhas = (op) => l.filter((x) => x.operacao === op).map((x) => `• ${x.material}: ${emPreco(x.preco)} por ${x.unidade}`).join('\n');
  return [['compra', `Com ${contato.nome}, você paga:`], ['venda', `Para ${contato.nome}, você vende por:`]].map(([op, t]) => linhas(op) && `${t}\n${linhas(op)}`).filter(Boolean).join('\n');
}

const precosCombinados = () => {
  const l = todos(`SELECT c.nome AS contato, m.nome AS material, m.unidade, p.preco, p.operacao FROM precos_especiais p JOIN contatos c ON c.id=p.contato_id JOIN materiais m ON m.id=p.material_id
                   WHERE c.ativo=1 AND m.ativo=1 ORDER BY c.nome COLLATE NOCASE, m.nome COLLATE NOCASE`);
  if (!l.length) return 'Nenhum cliente tem preço combinado ainda. Para cadastrar, diga por exemplo: "coloca o cobre a 38 para a Oficina do Zé".';
  const grupos = Map.groupBy(l, (x) => x.contato);
  return `Têm preço combinado:\n${[...grupos].slice(0, 20).map(([nome, g]) => `• ${nome}: ${g.map((x) => `${x.material} ${emPreco(x.preco)}${x.operacao === 'venda' ? ' na venda' : ''}`).join(', ')}`).join('\n')}${grupos.size > 20 ? `\n• e mais ${grupos.size - 20}` : ''}`;
};

/** Quem paga mais por um material, ou de quem ele sai mais barato. */
function melhorPreco({ material, tipo }) {
  const l = todos(
    `SELECT c.nome, COALESCE((SELECT p.preco FROM precos_especiais p WHERE p.contato_id=c.id AND p.material_id=?1 AND p.operacao=?2),
              (SELECT i.preco FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id WHERE n.contato_id=c.id AND i.material_id=?1 AND n.tipo=?2 ORDER BY n.data DESC, n.id DESC LIMIT 1)) AS preco
     FROM contatos c WHERE c.ativo=1`, material.id, tipo).filter((x) => x.preco).sort((a, b) => (tipo === 'venda' ? b.preco - a.preco : a.preco - b.preco));
  if (!l.length) return `Ainda não tem ${tipo === 'venda' ? 'venda' : 'compra'} nem preço combinado de ${material.nome} com nenhum cliente.`;
  return `${tipo === 'venda' ? `Quem paga mais no ${material.nome} é` : `O ${material.nome} mais barato vem de`} ${l[0].nome}: ${emPreco(l[0].preco)} por ${material.unidade}.`
    + (l.length > 1 ? `\nDepois vem:\n${l.slice(1, 5).map((x) => `• ${x.nome}: ${emPreco(x.preco)}`).join('\n')}` : '');
}

const FAZ_O_QUE = { fornecedor: ['vende para você', 'vendem para você'], comprador: ['compra de você', 'compram de você'], ambos: ['faz os dois', 'fazem os dois'] };
function listarClientes({ tipoCliente }) {
  const l = contatos.listar().filter((c) => !tipoCliente || c.tipo === tipoCliente || c.tipo === 'ambos');
  if (!l.length) return 'Ainda não tem cliente cadastrado. Para cadastrar, diga por exemplo: "cadastra o cliente Oficina do Zé".';
  const conta = Object.entries(FAZ_O_QUE).map(([t, texto]) => [l.filter((c) => c.tipo === t).length, texto]).filter(([n]) => n).map(([n, texto]) => `${n} ${texto[n === 1 ? 0 : 1]}`);
  return `Você tem ${l.length} cliente${l.length === 1 ? '' : 's'}${tipoCliente ? ` que ${FAZ_O_QUE[tipoCliente][l.length === 1 ? 0 : 1]}` : `: ${juntar(conta)}`}.\n${l.slice(0, 30).map((c) => `• ${c.nome}`).join('\n')}${l.length > 30 ? `\n• e mais ${l.length - 30}` : ''}`;
}

function clientesParados() {
  const l = contatos.listar().map((c) => ({ ...c, dias: c.ultimo ? diasEntre(c.ultimo, hoje()) : null })).filter((c) => c.dias === null || c.dias >= 30).sort((a, b) => (b.dias ?? 1e9) - (a.dias ?? 1e9));
  return l.length ? `Sem nenhum negócio há 30 dias ou mais:\n${l.slice(0, 15).map((c) => `• ${c.nome}: ${c.dias === null ? 'nunca teve negócio registrado' : `há ${c.dias} dias`}${c.telefone ? `, ${c.telefone}` : ''}`).join('\n')}` : 'Todos os clientes tiveram negócio nos últimos 30 dias.';
}

// ---------- Dinheiro e movimento ----------

const EM = { pix: 'no pix', dinheiro: 'em dinheiro', cartao: 'no cartão', boleto: 'no boleto', transferencia: 'por transferência', cheque: 'em cheque' };
function dinheiroQue({ sobre, forma }, p) {
  const l = todos(
    `SELECT l.descricao, l.valor, l.forma, l.negocio_id, c.nome AS contato FROM lancamentos l LEFT JOIN contatos c ON c.id=l.contato_id
     WHERE l.tipo=? AND l.pago_em BETWEEN ? AND ? ${forma ? 'AND l.forma=?' : ''} ORDER BY l.valor DESC`, ...[sobre, p.de, p.ate, forma].filter((x) => x !== undefined && x !== null));
  const verbo = sobre === 'entrada' ? 'entrou' : 'saiu';
  if (!l.length) return comecar(p, `não ${verbo} nenhum dinheiro${forma ? ` ${EM[forma]}` : ''}.`);
  const formas = Object.entries(EM).map(([f, texto]) => [l.filter((x) => x.forma === f).reduce((s, x) => s + x.valor, 0), texto]).filter(([v]) => v).sort((a, b) => b[0] - a[0]);
  return comecar(p, `${verbo} ${dinheiro(l.reduce((s, x) => s + x.valor, 0))}${forma ? ` ${EM[forma]}` : ''}.`)
    + (!forma && formas.length > 1 ? ` ${maiuscula(juntar(formas.map(([v, texto]) => `${dinheiro(v)} ${texto}`)))}.` : '')
    + `\n${l.slice(0, 6).map((x) => `• ${x.negocio_id && x.contato ? x.contato : x.descricao}: ${dinheiro(x.valor)}`).join('\n')}${l.length > 6 ? `\n• e mais ${l.length - 6}` : ''}`;
}

function movimentoDeMaterial({ tipos }, p) {
  return tipos.map((tipo) => {
    const n = um('SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM negocios WHERE tipo=? AND data BETWEEN ? AND ?', tipo, p.de, p.ate);
    const fez = tipo === 'compra' ? 'comprou' : 'vendeu';
    if (!n.n) return comecar(p, `você não ${fez} nenhum material.`);
    const l = todos(`SELECT m.nome, m.unidade, SUM(i.qtd) AS qtd FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id JOIN materiais m ON m.id=i.material_id
                     WHERE n.tipo=? AND n.data BETWEEN ? AND ? GROUP BY m.id ORDER BY SUM(i.total) DESC`, tipo, p.de, p.ate);
    return comecar(p, `você ${fez} ${dinheiro(n.total)} de material, em ${vezes(n.n, tipo)}: ${juntar(l.slice(0, 5).map((x) => `${quantidade(x.qtd)} ${x.unidade} de ${x.nome}`))}${l.length > 5 ? ` e mais ${l.length - 5}` : ''}.`);
  }).join('\n');
}

const valorDoPatio = () => {
  const l = materiais.listar().filter((m) => m.estoque > 0 && m.preco_venda > 0);
  if (!l.length) return 'Não dá para calcular: falta material no pátio ou preço de venda cadastrado.';
  const custo = l.reduce((s, m) => s + m.estoque * m.custo_medio, 0);
  return `Vendendo tudo que está no pátio pelo preço normal, daria ${dinheiro(Math.round(l.reduce((s, m) => s + m.estoque * m.preco_venda, 0)))}. Você pagou perto de ${dinheiro(Math.round(custo))} por esse material.`;
};

function maiorNegocio({ tipo }, p) {
  const n = um('SELECT n.total, n.data, c.nome AS contato FROM negocios n LEFT JOIN contatos c ON c.id=n.contato_id WHERE n.tipo=? AND n.data BETWEEN ? AND ? ORDER BY n.total DESC LIMIT 1', tipo, p.de, p.ate);
  return n ? `${comecar(p, `a maior ${tipo} foi de ${dinheiro(n.total)}${n.contato ? `, ${tipo === 'compra' ? 'de' : 'para'} ${n.contato}` : ''}, em ${dataBr(n.data)}.`)}${fecho(p)}` : comecar(p, `não tem nenhuma ${tipo} registrada.`);
}

const CONTAS = {
  por_cliente: porCliente, por_material: porMaterial, ganho: ganhoPorMaterial, gastos: gastosPorTipo, com_cliente: comCliente, dinheiro: dinheiroQue, movimento: movimentoDeMaterial, maior: maiorNegocio, por_dia: porDia,
};
const SEM_PERIODO = {
  por_mes: porMes, ultimo: ultimoNegocio, precos_cliente: precosDoCliente, precos_combinados: precosCombinados, melhor_preco: melhorPreco, clientes: listarClientes, parados: clientesParados, patio: valorDoPatio,
};

/** c: { conta, tipo, sobre, ordem, contato, material, forma, periodos } */
export function responderConsulta(c) {
  if (SEM_PERIODO[c.conta]) return SEM_PERIODO[c.conta](c);
  const lista = c.periodos?.length ? c.periodos : [c.padrao ?? TUDO];
  return lista.map((p) => (c.conta === 'gastos' ? gastosPorTipo(p) : CONTAS[c.conta](c, p))).join('\n');
}

// ---------- Entender a pergunta ----------

/**
 * Compra ou venda? "Eu vendo" é venda; "ele vende" é compra minha.
 * Devolve null quando a pergunta não fala nem de uma coisa nem de outra.
 */
function ladoDoCliente(t) {
  const eu = /\beu\b/.test(t);
  if (/\b(vendo|vendi|vendemos|vender)\b/.test(t)) return 'venda';
  if (/\b(compro|comprei|compramos|comprar)\b/.test(t)) return 'compra';
  if (/\b(compra|compram|comprou|compraram|comprador\w*)\b/.test(t)) return eu ? 'compra' : 'venda';
  if (/\b(vende|vendem|vendeu|venderam|venda|vendas|fornece\w*|traz|trouxe\w*)\b/.test(t)) return eu ? 'venda' : 'compra';
  return null;
}

/** t: pergunta sem acento. contato, material e categoria (de gasto) já encontrados nela. */
export function lerConsulta(t, { contato, material, categoria = null }) {
  const tem = (re) => re.test(t);
  const quando = periodos(t);
  const h = hoje();
  const esteMes = { nome: 'Este mês', de: inicioDoMes(h), ate: h };
  const ordem = tem(/\b(menos|menor\w*|pior\w*)\b/) ? 'menos' : tem(/\b(mais|maior\w*|melhor\w*|principal|principais|top|ranking)\b/) ? 'mais' : null;
  const falaDeCompra = tem(/\bcompr\w+/);
  const falaDeVenda = tem(/\bvend\w+/);
  const base = { ordem, contato, material, periodos: quando };
  const cliente = tem(/\b(clientes?|fornecedor\w*|comprador\w*|fregues\w*|quem)\b/);
  const lado = ladoDoCliente(t);

  // Dívida e preço de um material têm resposta própria.
  if (contato && tem(/\b(dev\w+|receber|pagar|aberto|falta)\b/)) return null;
  if (material && !ordem && !quando.length && tem(/\b(por quanto|a quanto|precos?|quanto (eu )?(pago|cobro)|(vendo|compro) (o|a)|quanto (custa|vale|ta|esta))\b/)) return null;

  if (!contato && tem(/\b(sumi\w+|parad[oa]s?|faz tempo|(nao|nunca) (vem|veio|vendeu|comprou|aparece\w*|vende|compra)( mais)?)\b/) && tem(/\bclientes?|quem\b/)) return { ...base, conta: 'parados' };
  if (!contato && tem(/\b(quem|quais|qual|clientes?|lista\w*|mostra\w*|tem)\b/) && tem(/\bprecos? (combinad\w+|especia\w+|diferente\w*)/) && !material) return { ...base, conta: 'precos_combinados' };
  if (material && !contato && ((cliente && tem(/\b(paga|pagam|pagou) (mais|melhor)|melhor preco|mais (caro|barato)\b/)) || tem(/\b(onde|quem) .*\b(mais (caro|barato)|melhor preco)\b/))) {
    return { ...base, conta: 'melhor_preco', tipo: tem(/\bbarato\b/) || (tem(/\bcompr[oa]r?\b/) && !tem(/\bpaga/)) ? 'compra' : 'venda' };
  }
  if (contato && tem(/\b(ultim[ao]|quando)\b/) && !tem(/\b(pag\w+|receb\w+|venc\w+|dev\w+)\b/)) return { ...base, conta: 'ultimo', tipo: falaDeCompra || falaDeVenda ? lado : null };
  if (contato && !material && tem(/\b(precos?|tabela|combinad\w+|quanto (eu )?pago)\b/)) return { ...base, conta: 'precos_cliente' };
  if (contato && lado) return { ...base, conta: 'com_cliente', tipo: lado };
  if (tem(/\bultim[ao]s? (compra|venda)\b/)) return { ...base, conta: 'ultimo', tipo: falaDeCompra ? 'compra' : 'venda' };
  if (contato) return null;

  if (tem(/\bmaior (compra|venda)\b/)) return { ...base, conta: 'maior', tipo: falaDeCompra ? 'compra' : 'venda' };
  const sobre = falaDeCompra ? 'compra' : falaDeVenda ? 'venda' : tem(/\b(entr\w+|receb\w+|fatur\w+)\b/) ? 'entrada' : tem(/\b(gast\w+|saiu|sai|paguei|despesa\w*)\b/) ? 'saida' : tem(/\b(sobr\w+|lucr\w+|ganh\w+)\b/) ? 'sobra' : null;
  if (!material && ((ordem && tem(/\b(qual|que|melhor|pior|maior|menor) mes\b|\bmes (que|em que)\b/)) || tem(/\b(por mes|mes a mes|em media|media|todo mes|cada mes)\b/)) && (sobre || ordem)) {
    return { ...base, conta: 'por_mes', sobre: sobre ?? 'sobra', ordem: tem(/\bmedia\b/) ? null : ordem };
  }
  if (!material && ordem && (sobre || tem(/\bmelhor|pior\b/)) && tem(/\b(qual|que|melhor|pior|maior) dia\b|\bdia (que|em que)\b/)) return { ...base, conta: 'por_dia', sobre: sobre ?? 'venda' };
  if (cliente && lado && !tem(/\bdev\w+\b/)) return { ...base, conta: 'por_cliente', tipo: lado };
  if (cliente && ordem) return { ...base, conta: 'por_cliente', tipo: 'dois' };
  if (tem(/\b(quantos|quais|lista\w*|mostra\w*|meus|todos os) (sao )?(os )?(meus )?(clientes|fornecedores|compradores)\b/)) {
    return { ...base, conta: 'clientes', tipoCliente: tem(/\bfornecedores\b/) ? 'fornecedor' : tem(/\bcompradores\b/) ? 'comprador' : null };
  }
  if (tem(/\b(lucr\w+|ganh\w+|rend\w+|margem|vale mais a pena)\b/) && (material || (ordem && tem(/\b(material|materiais|produto|o que|qual)\b/) && !tem(/\b(mes|dia|ano|semana)\b/)))) return { ...base, conta: 'ganho' };
  if (!material && ordem && tem(/\b(gast\w+|despesa\w*|vai (o )?(meu )?dinheiro|leva)\b/)) return { ...base, conta: 'gastos', padrao: esteMes };
  if (!material && ordem && (falaDeCompra || falaDeVenda || tem(/\bsai\b/))) return { ...base, conta: 'por_material', tipo: falaDeCompra ? 'compra' : 'venda' };
  if (tem(/\b(quanto|valor)\b/) && tem(/\bval(e|or|eria|endo)\b/) && tem(/\b(patio|estoque|deposito)\b/)) return { ...base, conta: 'patio' };
  if (material) return null;

  if (falaDeCompra || falaDeVenda) {
    return { ...base, conta: 'movimento', tipos: [falaDeCompra && 'compra', falaDeVenda && 'venda'].filter(Boolean), padrao: esteMes };
  }
  const entrou = tem(/\b(entrou|entraram|entrada|entradas|recebi|recebemos|recebido|caiu|faturei|faturamos|faturamento)\b/);
  const saiu = tem(/\b(saiu|sairam|saidas?)\b/);
  if (entrou !== saiu && !(saiu && categoria)) {
    const forma = Object.entries({ pix: /\bpix\b/, dinheiro: /\bem dinheiro\b/, cartao: /\bcartao\b/, boleto: /\bboletos?\b/, transferencia: /\btransferencia\b/, cheque: /\bcheques?\b/ }).find(([, re]) => tem(re))?.[0] ?? null;
    return { ...base, conta: 'dinheiro', sobre: entrou ? 'entrada' : 'saida', forma, padrao: esteMes };
  }
  return null;
}

/** "Melhor cliente" vale para os dois lados: mostra quem compra e quem vende. */
export const consultar = (c) => (c.tipo === 'dois' ? ['venda', 'compra'].map((tipo) => responderConsulta({ ...c, tipo })).join('\n\n') : responderConsulta(c));

