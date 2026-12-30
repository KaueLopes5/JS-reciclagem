// O assistente: junta os números do sistema e, se o Ollama estiver ligado, escreve a resposta.
// Sem o Groq (que é opcional), tudo roda neste computador e nada vai para a internet.
import { todos, um, rodar, lerConfig } from './banco.js';
import { Aviso, hoje, agora, somarDias, somarMeses, inicioDoMes, fimDoMes, diaDaSemana, diasEntre, noMes, dataBr, semAcento, DIAS } from './util.js';
import { interpretar, acharNome, adivinharCategoria, ehPergunta } from './interpretar.js';
import { emCaixa, totais, lancamentos, idCategoria } from './financeiro.js';
import { funcionarios } from './funcionarios.js';
import { materiais, contatos, precos } from './cadastros.js';
import { pendencias } from './painel.js';
import { periodos, juntar, lerConsulta, consultar } from './consultas.js';
import * as groq from './groq.js';
import * as ajuda from './ajuda.js';
import { dinheiro, preco as emPreco, quantidade } from '../publico/js/numeros.js';

const OLLAMA = process.env.JS_OLLAMA ?? 'http://127.0.0.1:11434';
export const MODELO_PADRAO = 'llama3.2:3b';
/** Com o computador muito ocupado o modelo pode levar minutos: melhor avisar do que deixar esperando. */
const ESPERA = Number(process.env.JS_ESPERA_IA) || 90000;
const modeloEscolhido = () => lerConfig('modelo', MODELO_PADRAO);

// ---------- Ollama ----------

export async function estado() {
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) throw new Error();
    const nomes = (await r.json()).models.map((m) => m.name);
    const modelo = modeloEscolhido();
    return { ligado: true, groq: groq.ligado(), modelo, pronto: nomes.includes(modelo) || nomes.includes(`${modelo}:latest`), modelos: nomes };
  } catch {
    return { ligado: false, groq: groq.ligado(), modelo: modeloEscolhido(), pronto: false, modelos: [] };
  }
}

async function* linhasJson(corpo) {
  const leitor = new TextDecoder();
  let resto = '';
  for await (const parte of corpo) {
    resto += leitor.decode(parte, { stream: true });
    const linhas = resto.split('\n');
    resto = linhas.pop();
    for (const l of linhas) if (l.trim()) yield JSON.parse(l);
  }
  if (resto.trim()) yield JSON.parse(resto);
}

/** Baixa o modelo de IA e vai contando quanto falta. */
export async function* baixarModelo(nome, sinal) {
  if (!/^[\w.-]+(\/[\w.-]+)?(:[\w.-]+)?$/.test(nome ?? '')) throw new Aviso('Nome de modelo inválido.');
  const r = await fetch(`${OLLAMA}/api/pull`, { method: 'POST', body: JSON.stringify({ model: nome, stream: true }), signal: sinal });
  if (!r.ok) throw new Aviso('O Ollama não aceitou baixar esse modelo.');
  for await (const p of linhasJson(r.body)) {
    if (p.error) throw new Aviso(`O Ollama não conseguiu baixar: ${p.error}`);
    yield { situacao: p.status, feito: p.completed ?? 0, total: p.total ?? 0 };
  }
}

// ---------- Números que o assistente pode usar ----------

const doPrazo = (l) => `${l.contato ?? l.descricao}: ${dinheiro(l.valor)}, ${l.vencimento < hoje() ? 'venceu' : 'vence'} em ${dataBr(l.vencimento)}`;
const somaDe = (lista) => dinheiro(lista.reduce((s, l) => s + l.valor, 0));

/** Os fatos que respondem à pergunta. Contas feitas aqui, nunca pela IA. */
export function fatos(pergunta, sempre = false) {
  const t = semAcento(pergunta);
  const h = hoje();
  const lista = [];
  const por = (titulo, texto) => lista.push({ titulo, texto });
  const quando = periodos(t);

  const listaMateriais = materiais.listar();
  const material = acharNome(t, listaMateriais);
  const contato = acharNome(t, contatos.listar());
  const funcionario = acharNome(t, funcionarios.listar());

  if (material) {
    por(material.nome, [
      `paga ${emPreco(material.preco_compra)} por ${material.unidade} (preço normal)`,
      material.preco_venda ? `vende a ${emPreco(material.preco_venda)}` : null,
      `tem ${quantidade(material.estoque)} ${material.unidade} no pátio`,
      material.comprado ? `custo médio das compras: ${emPreco(Math.round(material.custo_medio))}` : null,
    ].filter(Boolean).join('; '));
    if (contato) {
      for (const [op, verbo] of [['compra', 'paga'], ['venda', 'vende por']]) {
        const p = precos.valer(contato.id, material.id, op);
        if (p.preco) por(`${material.nome} com ${contato.nome}`, `${verbo} ${emPreco(p.preco)} por ${material.unidade}${p.especial ? ' (preço combinado)' : ' (preço normal, não tem combinado)'}`);
      }
    } else {
      const especiais = materiais.ver(material.id).especiais.filter((e) => e.operacao === 'compra').slice(0, 8);
      if (especiais.length) por(`Preço combinado de ${material.nome}`, especiais.map((e) => `${e.contato}: ${emPreco(e.preco)}`).join('; '));
    }
  }
  if (contato) {
    const c = contatos.ver(contato.id);
    if (!material && c.precos.length) por(`Preços combinados com ${c.nome}`, c.precos.slice(0, 10).map((p) => `${p.material}: ${emPreco(p.preco)}${p.operacao === 'venda' ? ' (na venda)' : ''}`).join('; '));
    const [deve, devo] = [c.pendentes.filter((l) => l.tipo === 'entrada'), c.pendentes.filter((l) => l.tipo === 'saida')];
    por(c.nome, [
      c.telefone ? `telefone ${c.telefone}` : null, c.endereco || null,
      deve.length ? `deve ${somaDe(deve)} para a empresa` : null, devo.length ? `a empresa deve ${somaDe(devo)}` : null,
      !c.pendentes.length ? 'nada em aberto' : null,
      c.negocios.length ? `último negócio em ${dataBr(c.negocios[0].data)}: ${c.negocios[0].materiais}, ${dinheiro(c.negocios[0].total)}` : 'nenhum negócio registrado',
      c.total_comprado ? `total comprado dele: ${dinheiro(c.total_comprado)}` : null, c.total_vendido ? `total vendido para ele: ${dinheiro(c.total_vendido)}` : null,
      c.obs || null,
    ].filter(Boolean).join('; '));
  }
  if (funcionario) {
    por(funcionario.nome, [
      funcionario.funcao || null,
      funcionario.tipo_pagamento === 'diaria' ? `ganha ${dinheiro(funcionario.valor)} por dia; ${quantidade(funcionario.diarias)} diárias em aberto` : `ganha ${dinheiro(funcionario.valor)} (${funcionario.tipo_pagamento})`,
      funcionario.vales ? `já pegou ${dinheiro(funcionario.vales)} de vale` : 'nenhum vale em aberto',
      `falta pagar ${dinheiro(Math.max(funcionario.a_pagar, 0))}`,
      funcionario.proximo_pagamento ? `próximo pagamento em ${dataBr(funcionario.proximo_pagamento)}` : null,
      funcionario.ultimo_pagamento ? `último pagamento em ${dataBr(funcionario.ultimo_pagamento)}` : null,
    ].filter(Boolean).join('; '));
  } else if (/\b(funcionario|funcionarios|salario|salarios|folha|equipe|vale|vales|diaria|diarias)\b/.test(t)) {
    const todosF = funcionarios.listar();
    por('Funcionários', todosF.length
      ? todosF.map((f) => `${f.nome}: falta pagar ${dinheiro(Math.max(f.a_pagar, 0))}${f.vales ? ` (vales ${dinheiro(f.vales)})` : ''}${f.proximo_pagamento ? ` em ${dataBr(f.proximo_pagamento)}` : ''}`).join('; ')
      : 'nenhum cadastrado');
  }

  if (/\b(caixa|saldo|quanto (eu )?tenho|sobrou|sobra|lucro|dinheiro)\b/.test(t)) por('Em caixa agora', dinheiro(emCaixa()));
  const falaDeDinheiro = /\b(gast\w+|entrou|entrada|saiu|saida|lucro|sobr\w+|fatur\w+|ganh\w+|vend\w+|compr\w+|receb\w+|pag\w+|resum\w+|movimento|foi o mes)\b/.test(t);
  if (quando.length || (falaDeDinheiro && !material && !contato && !funcionario)) {
    for (const p of quando.length ? quando : [{ nome: 'Este mês', de: inicioDoMes(h), ate: h }]) {
      const s = totais(p.de, p.ate);
      por(p.nome, `entrou ${dinheiro(s.entrou)}, saiu ${dinheiro(s.saiu)}, ${s.sobrou >= 0 ? 'sobrou' : 'faltou'} ${dinheiro(Math.abs(s.sobrou))}`);
      const gastos = todos(`SELECT c.nome, SUM(l.valor) AS total FROM lancamentos l JOIN categorias c ON c.id=l.categoria_id WHERE l.tipo='saida' AND l.pago_em BETWEEN ? AND ? GROUP BY c.id ORDER BY total DESC LIMIT 6`, p.de, p.ate);
      if (gastos.length) por(`Gastos (${p.nome.toLowerCase()})`, gastos.map((g) => `${g.nome}: ${dinheiro(g.total)}`).join('; '));
      if (/\b(material|materiais|compr\w+|vend\w+|resum\w+)\b/.test(t)) {
        const m = todos(`SELECT n.tipo, m.nome, m.unidade, SUM(i.qtd) AS qtd, SUM(i.total) AS total FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id JOIN materiais m ON m.id=i.material_id
                         WHERE n.data BETWEEN ? AND ? GROUP BY n.tipo, m.id ORDER BY total DESC LIMIT 8`, p.de, p.ate);
        if (m.length) por(`Materiais (${p.nome.toLowerCase()})`, m.map((x) => `${x.tipo === 'compra' ? 'comprou' : 'vendeu'} ${quantidade(x.qtd)} ${x.unidade} de ${x.nome} por ${dinheiro(x.total)}`).join('; '));
      }
    }
  }
  if (material && quando.length) {
    for (const p of quando) {
      const x = um(`SELECT COALESCE(SUM(CASE n.tipo WHEN 'compra' THEN i.qtd END),0) AS qc, COALESCE(SUM(CASE n.tipo WHEN 'compra' THEN i.total END),0) AS tc, COALESCE(SUM(CASE n.tipo WHEN 'venda' THEN i.qtd END),0) AS qv, COALESCE(SUM(CASE n.tipo WHEN 'venda' THEN i.total END),0) AS tv
                    FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id WHERE i.material_id=? AND n.data BETWEEN ? AND ?`, material.id, p.de, p.ate);
      por(`${material.nome} (${p.nome.toLowerCase()})`, `comprou ${quantidade(x.qc)} ${material.unidade} por ${dinheiro(x.tc)}; vendeu ${quantidade(x.qv)} ${material.unidade} por ${dinheiro(x.tv)}`);
    }
  }
  if (!contato && /\b(devo|devendo|dever|conta|contas|vence\w*|pagar|atrasad\w+)\b/.test(t)) {
    const l = lancamentos.listar({ situacao: 'aberto', tipo: 'saida', ate: somarDias(h, 40) });
    por('Contas para pagar', l.length ? `${l.length} no total de ${somaDe(l)}. ${l.slice(0, 8).map(doPrazo).join('; ')}` : 'nenhuma em aberto');
  }
  if (!contato && /\b(me deve\w*|receber|devendo|devem|cobrar|fiado)\b/.test(t)) {
    const l = lancamentos.listar({ situacao: 'aberto', tipo: 'entrada' });
    por('Para receber', l.length ? `${l.length} no total de ${somaDe(l)}. ${l.slice(0, 8).map(doPrazo).join('; ')}` : 'ninguém está devendo');
  }
  if (!material && /\b(estoque|patio|deposito|material|materiais|tenho de)\b/.test(t)) {
    const e = listaMateriais.filter((m) => m.estoque > 0);
    por('No pátio', e.length ? e.slice(0, 12).map((m) => `${m.nome}: ${quantidade(m.estoque)} ${m.unidade}`).join('; ') : 'nenhum material registrado');
  }
  if (!material && /\b(preco|precos|tabela|quanto pago)\b/.test(t)) {
    const e = listaMateriais.filter((m) => m.preco_compra > 0);
    if (e.length) por('Preços que a empresa paga', e.slice(0, 15).map((m) => `${m.nome}: ${emPreco(m.preco_compra)}/${m.unidade}`).join('; '));
  }
  if (/\b(agenda|fazer|lembrete\w*|tarefa\w*|compromisso\w*|esquec\w+|amanha|pendente\w*|pendencia\w*|prioridade\w*|urgente\w*|semana|importante\w*)\b/.test(t) || (sempre && !lista.length)) {
    const p = pendencias(7);
    const nome = { pagar: 'pagar', receber: 'receber de', funcionario: 'pagar funcionário', tarefa: 'lembrete' };
    por('Próximos 7 dias', p.length
      ? p.slice(0, 12).map((x) => `${x.faltam < 0 ? `atrasado desde ${dataBr(x.data)}` : x.faltam === 0 ? 'hoje' : dataBr(x.data)}: ${nome[x.tipo]} ${x.titulo}${x.valor ? ` (${dinheiro(x.valor)})` : ''}`).join('; ')
      : 'nada pendente');
  }
  if (/\b(anotei|anotacao|anotacoes|caderno|nota|notas|onde|cade|senha|chave|codigo)\b/.test(t)) {
    const palavras = t.split(/[^a-z0-9]+/).filter((p) => p.length > 3 && !/^(onde|esta|cade|qual|anotei|quanto|nota|notas|caderno)$/.test(p));
    const achadas = todos('SELECT texto FROM notas ORDER BY fixada DESC, mudado_em DESC').filter((n) => palavras.some((p) => semAcento(n.texto).includes(p))).slice(0, 4);
    if (achadas.length) por('No caderno', achadas.map((n) => n.texto.slice(0, 300)).join(' | '));
  }
  return lista;
}

// ---------- Propostas (o que vai ser gravado só depois do "Confirmar") ----------

const contexto = () => ({
  hoje: hoje(),
  contatos: todos('SELECT id, nome, tipo FROM contatos WHERE ativo=1'),
  materiais: todos('SELECT id, nome, unidade FROM materiais WHERE ativo=1'),
  funcionarios: todos('SELECT id, nome FROM funcionarios WHERE ativo=1'),
  // Para "coloca o cobre a 38 pra ele", logo depois de cadastrar o cliente.
  ultimo: um('SELECT id, nome, tipo FROM contatos WHERE ativo=1 AND criado_em >= ? ORDER BY id DESC LIMIT 1', `${hoje()} 00:00:00`),
});

/** Preenche preço, categoria e acha conta em aberto que pode ser a mesma coisa. */
function completar(p) {
  const d = p.dados;
  p.falta ??= [];
  if (p.tipo === 'varios') d.itens.forEach(completar);
  if (p.tipo === 'preco') {
    for (const i of d.itens) if (i.material_id && d.operacao) Object.assign(i, { atual: precos.valer(d.contato_id, i.material_id, d.operacao).preco || null });
  }
  if ((p.tipo === 'compra' || p.tipo === 'venda') && d.material_id && !d.preco) {
    const v = precos.valer(d.contato_id, d.material_id, p.tipo);
    d.preco = v.preco || null;
    d.especial = v.especial;
  }
  if ((p.tipo === 'compra' || p.tipo === 'venda') && !d.preco) p.falta.push('preco');
  if (d.situacao === 'depois' && !d.vencimento) p.falta.push('vencimento');
  if (p.tipo === 'lancamento' || p.tipo === 'conta') {
    d.categoria_id = d.categoria === 'frete' ? um("SELECT id FROM categorias WHERE nome='Frete e coleta' AND ativo=1")?.id ?? null : idCategoria(d.categoria);
  }
  if (p.tipo === 'lancamento') {
    const generica = ['outra_saida', 'outra_entrada'].includes(d.categoria);
    const palavras = semAcento(d.descricao).split(/[^a-z0-9]+/).filter((x) => x.length > 3);
    d.em_aberto = lancamentos.listar({ situacao: 'aberto', tipo: d.tipo, ate: somarDias(hoje(), 40) })
      .filter((l) => (d.contato_id && l.contato_id === d.contato_id) || (!generica && l.categoria_id === d.categoria_id) || palavras.some((x) => semAcento(l.descricao).includes(x)))
      .slice(0, 4).map((l) => ({ id: l.id, descricao: l.contato ?? l.descricao, valor: l.valor, vencimento: l.vencimento }));
  }
  return p;
}

/** Frase com mais de um assunto: as regras pegam só um deles, então a IA entende melhor. */
const JUNTA_ASSUNTOS = /(?:[,;.]| e)(?: (?:e|tambem|depois|ai|eu|hoje|ontem|amanha))* (?:paguei|gastei|recebi|comprei|vendi|dei|devo|cadastr\w+|coloc\w+|coloqu\w+|anot\w+|marc\w+|lembr\w+|me lembr\w+|tenho|amanha|ontem|outr[oa]|mais (?:um|uma|\d))\b/;
const composta = (texto) => !ehPergunta(texto) && (texto.trim().split(/\s+/).length > 16 || JUNTA_ASSUNTOS.test(semAcento(texto)));
/** Para a barra de cima: null manda a frase para a tela do assistente. */
export const entenderNaHora = (texto) => {
  const p = entender(texto);
  return p && p.tipo !== 'varios' && groq.ligado() && composta(String(texto)) ? null : p;
};

/** Só as regras, sem IA: resposta na hora. */
export function entender(texto) {
  const p = interpretar(String(texto ?? '').slice(0, 500), contexto());
  return p && completar(p);
}

// ---------- Respostas prontas ----------
// Pergunta de número é respondida com a conta do sistema, na hora. A IA não faz conta.

const minusculo = (s) => s[0].toLowerCase() + s.slice(1);

/** De que dia é a pergunta sobre a agenda. Sem dia, são os próximos 7. */
function diaDaAgenda(t) {
  const h = hoje();
  const umDia = (data, nome) => ({ de: data, ate: data, nome });
  if (/\bdepois de amanha\b/.test(t)) return umDia(somarDias(h, 2), 'Para depois de amanhã');
  if (/\bamanha\b/.test(t)) return umDia(somarDias(h, 1), 'Para amanhã');
  if (/\bhoje\b/.test(t)) return umDia(h, 'Para hoje');
  if (/\bsemana que vem\b/.test(t)) {
    const segunda = somarDias(h, ((8 - diaDaSemana(h)) % 7) || 7);
    return { de: segunda, ate: somarDias(segunda, 6), nome: 'Na semana que vem' };
  }
  const i = DIAS.findIndex((d) => new RegExp(`\\b${semAcento(d).replace('-feira', '')}\\b`).test(t));
  if (i >= 0) { const data = somarDias(h, (i - diaDaSemana(h) + 7) % 7); return umDia(data, `Para ${DIAS[i]}, ${dataBr(data).slice(0, 5)}`); }
  const dia = /\bdia (\d{1,2})\b/.exec(t);
  if (dia && Number(dia[1]) >= 1 && Number(dia[1]) <= 31) {
    const [a, m, d] = h.split('-').map(Number);
    const data = noMes(a, Number(dia[1]) < d ? m + 1 : m, Number(dia[1]));
    return umDia(data, `Para o dia ${dataBr(data).slice(0, 5)}`);
  }
  return { de: h, ate: somarDias(h, /\bmes\b/.test(t) ? 30 : 7), nome: /\bmes\b/.test(t) ? 'Nos próximos 30 dias' : 'Nos próximos 7 dias' };
}

export function responderDireto(pergunta) {
  const t = semAcento(pergunta).trim();
  const h = hoje();
  const quemE = acharNome(t, contatos.listar());

  if (/\b(mensagem|texto|escrev\w+|recado)\b/.test(t) && /\b(cobr\w+|deve\w*|pagamento|lembrar)\b/.test(t)) {
    const deve = quemE ? contatos.ver(quemE.id).pendentes.filter((l) => l.tipo === 'entrada') : [];
    if (quemE && !deve.length) return `${quemE.nome} não tem nada em aberto no sistema, então não precisa cobrar.`;
    const valor = deve.length ? `do valor de ${somaDe(deve)}, combinado para ${dataBr(deve[0].vencimento)}` : 'do valor que ficou combinado';
    const dono = um('SELECT nome FROM usuario')?.nome;
    return `Pode mandar assim:\n\nOlá, tudo bem? Aqui é ${dono ? `${dono}, ` : ''}da ${lerConfig('empresa', 'JS Reciclagem')}. Passando para lembrar ${valor}. Consegue me confirmar o pagamento? Obrigado!`;
  }
  if (/\b(primeiro|prioridade|prioridades|mais (importante|urgente)|por onde (eu )?comeco)\b/.test(t)) {
    const p = pendencias(7);
    const verbo = { pagar: 'pagar', receber: 'receber:', funcionario: 'pagar', tarefa: 'lembrete:' };
    const dizer = (x) => `${verbo[x.tipo]} ${x.titulo}${x.valor ? ` (${dinheiro(x.valor)})` : ''}, ${x.faltam < 0 ? `atrasado desde ${dataBr(x.data)}` : x.faltam === 0 ? 'para hoje' : `para ${dataBr(x.data)}`}`;
    return p.length ? `Comece por: ${dizer(p[0])}.${p.length > 1 ? `\nDepois:\n${p.slice(1, 5).map((x) => `• ${dizer(x)}`).join('\n')}` : ''}` : 'Não tem nada atrasado nem marcado para os próximos 7 dias.';
  }
  if (/\b(escrev\w+|mensagem|texto|por ?que|dica\w*|conselho|ideia\w*|o que (voce )?acha|como (posso|faco|eu))\b/.test(t)) return null;
  const pede = (re) => re.test(t);
  const materialAchado = acharNome(t, materiais.listar());
  const contato = quemE;
  const funcionario = acharNome(t, funcionarios.listar());
  const quando = periodos(t);

  if (funcionario && pede(/\b(quanto|falta|pagar|pago|devo|vale|vales|recebe|salario|ganha|quando|dias|diarias)\b/)) {
    const f = funcionario;
    const partes = [f.a_pagar > 0 ? `Falta pagar ${dinheiro(f.a_pagar)} para ${f.nome}${f.proximo_pagamento ? `, em ${dataBr(f.proximo_pagamento)}` : ''}.` : `Não falta pagar nada para ${f.nome} agora.`];
    if (f.tipo_pagamento === 'diaria') partes.push(`São ${quantidade(f.diarias)} dias em aberto, a ${dinheiro(f.valor)} por dia.`);
    if (f.vales) partes.push(`Já tirei ${dinheiro(f.vales)} de vale.`);
    return partes.join(' ');
  }

  if (!funcionario) {
    const categoria = adivinharCategoria(t, 'saida');
    const consulta = lerConsulta(t, { contato, material: materialAchado, categoria: categoria === 'outra_saida' ? null : categoria });
    if (consulta) return consultar(consulta);
  }

  if (materialAchado) {
    const m = materialAchado;
    if (quando.length && pede(/\b(compr\w+|vend\w+|entrou|saiu|quanto)\b/)) {
      return quando.map((p) => {
        const x = um(`SELECT COALESCE(SUM(CASE n.tipo WHEN 'compra' THEN i.qtd END),0) AS qc, COALESCE(SUM(CASE n.tipo WHEN 'compra' THEN i.total END),0) AS tc, COALESCE(SUM(CASE n.tipo WHEN 'venda' THEN i.qtd END),0) AS qv, COALESCE(SUM(CASE n.tipo WHEN 'venda' THEN i.total END),0) AS tv
                      FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id WHERE i.material_id=? AND n.data BETWEEN ? AND ?`, m.id, p.de, p.ate);
        return `${p.nome}: comprou ${quantidade(x.qc)} ${m.unidade} de ${m.nome} por ${dinheiro(x.tc)} e vendeu ${quantidade(x.qv)} ${m.unidade} por ${dinheiro(x.tv)}.`;
      }).join('\n');
    }
    if (pede(/\b(quanto (tem|tenho)|tem quanto|estoque|patio|sobrou|guardad\w+)\b/)) return `Tem ${quantidade(m.estoque)} ${m.unidade} de ${m.nome} no pátio.`;
    if (pede(/\b(quanto|qual|preco|valor|pago|paga|vendo|vende|vale|custa)\b/)) {
      const venda = pede(/\b(vendo|vende|venda|vender)\b/);
      const op = venda ? 'venda' : 'compra';
      const normal = venda ? m.preco_venda : m.preco_compra;
      if (contato) {
        const p = precos.valer(contato.id, m.id, op);
        if (!p.preco) return `${m.nome} ainda não tem preço cadastrado.`;
        return `${m.nome} com ${contato.nome}: você ${venda ? 'vende' : 'paga'} ${emPreco(p.preco)} por ${m.unidade}${p.especial ? `, preço combinado. O normal é ${normal ? emPreco(normal) : 'sem preço'}.` : ', que é o preço normal. Não tem preço combinado.'}`;
      }
      if (!normal) return `${m.nome} ainda não tem preço de ${op} cadastrado.`;
      const especiais = materiais.ver(m.id).especiais.filter((e) => e.operacao === op);
      return `Você ${venda ? 'vende' : 'paga'} ${emPreco(normal)} por ${m.unidade} de ${m.nome}.${especiais.length ? ` Com preço combinado: ${juntar(especiais.map((e) => `${e.contato}, ${emPreco(e.preco)}`))}.` : ''}`;
    }
  }

  if (contato && pede(/\b(dev\w+|receber|pagar|aberto|falta)\b/)) {
    const l = contatos.ver(contato.id).pendentes;
    const [deve, devo] = [l.filter((x) => x.tipo === 'entrada'), l.filter((x) => x.tipo === 'saida')];
    if (!l.length) return `Não tem nada em aberto com ${contato.nome}.`;
    return [deve.length && `${contato.nome} deve ${somaDe(deve)} para você, para ${dataBr(deve[0].vencimento)}.`, devo.length && `Você deve ${somaDe(devo)} para ${contato.nome}, para ${dataBr(devo[0].vencimento)}.`].filter(Boolean).join(' ');
  }
  if (contato && pede(/\b(telefone|numero|contato|whatsapp|endereco|onde fica)\b/)) {
    return contato.telefone || contato.endereco ? `${contato.nome}: ${[contato.telefone, contato.endereco].filter(Boolean).join(', ')}.` : `Não tem telefone nem endereço de ${contato.nome} no cadastro.`;
  }
  if (contato || materialAchado || funcionario) return null;

  if (pede(/\b(funcionarios?|equipe|salarios?|folha|pessoal da empresa)\b/)) {
    const l = funcionarios.listar();
    if (!l.length) return 'Ainda não tem funcionário cadastrado.';
    if (pede(/\b(gast\w+|pague[i]?|saiu|custou|foi)\b/)) {
      return (quando.length ? quando : [{ nome: 'Este mês', de: inicioDoMes(h), ate: h }]).map((p) => {
        const s = um("SELECT COALESCE(SUM(l.valor),0) AS v FROM lancamentos l JOIN categorias c ON c.id=l.categoria_id WHERE c.chave='funcionarios' AND l.pago_em BETWEEN ? AND ?", p.de, p.ate).v;
        return `${p.nome}, você gastou ${dinheiro(s)} com funcionários, contando pagamentos e vales.`;
      }).join('\n');
    }
    const falta = l.reduce((s, f) => s + Math.max(f.a_pagar, 0), 0);
    return `Você tem ${l.length} funcionário${l.length === 1 ? '' : 's'}. ${falta ? `Falta pagar ${dinheiro(falta)} no total:` : 'Não falta pagar nada agora:'}\n${l.map((f) => `• ${f.nome}${f.funcao ? `, ${f.funcao.toLowerCase()}` : ''}: ${f.a_pagar > 0 ? `${dinheiro(f.a_pagar)}${f.proximo_pagamento ? ` em ${dataBr(f.proximo_pagamento)}` : ''}` : 'em dia'}`).join('\n')}`;
  }

  const contas = (tipo, ate) => lancamentos.listar({ situacao: 'aberto', tipo, ate });
  const itens = (l) => l.slice(0, 15).map((x) => `• ${doPrazo(x)}`).join('\n') + (l.length > 15 ? `\n• e mais ${l.length - 15}` : '');
  if (pede(/\b(me deve\w*|(para|pra|a|tenho que|falta) receber|devendo|fiado)\b/) && !pede(/\b(estou|to|eu) devendo\b/)) {
    const l = contas('entrada');
    return l.length ? `Tem ${somaDe(l)} para receber:\n${itens(l)}` : 'Ninguém está devendo para você no sistema.';
  }
  if (pede(/\b(devo|devendo|(tenho|falta|contas?|preciso|para|pra|a) (que |para |pra |a )?pagar|(?<!\b(?:na|em|minha|nossa|da minha|na minha) )contas?|vence\w*|atrasad\w+)\b/) && !pede(/\b(quanto (eu )?(paguei|gastei)|saldo)\b/)) {
    const l = contas('saida', pede(/\b(hoje)\b/) ? h : pede(/\bsemana\b/) ? somarDias(h, 7) : somarDias(h, 40));
    return l.length ? `Tem ${somaDe(l)} em contas para pagar:\n${itens(l)}` : 'Nenhuma conta para pagar em aberto.';
  }
  if (pede(/\b(caixa|saldo)\b/) || pede(/^(quanto|qual)( e)?( que)?( eu)?( ja)? (tenho|tem|temos|sobrou|ficou)( de dinheiro| em dinheiro)?( (na|em) (minha |nossa )?conta| no banco| guardado)?( agora| hoje| ai)*\W*$/) || pede(/\b(tenho|tem|temos) (de |em )?(dinheiro )?(na (minha |nossa )?conta|no banco)\b/)) return `Tem ${dinheiro(emCaixa())} em caixa agora.`;

  if (pede(/\b(sobr\w+|lucr\w+|faltou|entrou|receb\w+|fatur\w+|ganh\w+|gast\w+|saiu|pague[i]?|foi o (mes|dia|ano)|foi a semana|resumo|movimento|vend[ie]\w*|compr[ae]\w*)\b/)) {
    return (quando.length ? quando : [{ nome: 'Este mês', de: inicioDoMes(h), ate: h }]).map((p) => {
      const s = totais(p.de, p.ate);
      const chave = pede(/\b(gast\w+|pague[i]?|saiu)\b/) ? adivinharCategoria(t, 'saida') : 'outra_saida';
      if (chave !== 'outra_saida') {
        const c = um('SELECT c.nome, COALESCE(SUM(l.valor),0) AS total FROM categorias c LEFT JOIN lancamentos l ON l.categoria_id=c.id AND l.pago_em BETWEEN ? AND ? WHERE c.chave=?', p.de, p.ate, chave);
        return `${p.nome}, você gastou ${dinheiro(c.total)} com ${minusculo(c.nome)}.`;
      }
      const movimento = `Entrou ${dinheiro(s.entrou)} e saiu ${dinheiro(s.saiu)}.`;
      if (pede(/\b(vend[ie]\w*|compr[ae]\w*)\b/)) {
        const n = um("SELECT COALESCE(SUM(CASE tipo WHEN 'compra' THEN total END),0) AS c, COALESCE(SUM(CASE tipo WHEN 'venda' THEN total END),0) AS v FROM negocios WHERE data BETWEEN ? AND ?", p.de, p.ate);
        return `${p.nome}, você comprou ${dinheiro(n.c)} e vendeu ${dinheiro(n.v)} de material.`;
      }
      return `${p.nome}, ${s.sobrou >= 0 ? 'sobrou' : 'faltou'} ${dinheiro(Math.abs(s.sobrou))}. ${movimento}`;
    }).join('\n');
  }

  if (pede(/\b(estoque|patio|deposito)\b/)) {
    const l = materiais.listar().filter((m) => m.estoque > 0);
    return l.length ? `No pátio tem:\n${l.map((m) => `• ${m.nome}: ${quantidade(m.estoque)} ${m.unidade}`).join('\n')}` : 'O sistema não tem nenhum material no pátio.';
  }
  if (pede(/\b(precos?|tabela)\b/)) {
    const l = materiais.listar().filter((m) => m.preco_compra > 0);
    if (l.length) return `Você paga:\n${l.map((m) => `• ${m.nome}: ${emPreco(m.preco_compra)} por ${m.unidade}`).join('\n')}`;
  }
  if (pede(/\b(fazer|agenda|lembrete\w*|tarefa\w*|compromisso\w*|esquec\w+|pendente\w*|pendencia\w*|urgente\w*|cargas?|coletas?|entregas?|visitas?|reuniao|reunioes|marcad\w+|o que (que )?(eu )?(tenho|tem|vou ter))\b/)) {
    const d = diaDaAgenda(t);
    const l = pendencias(diasEntre(h, d.ate)).filter((x) => x.data <= d.ate && (x.data >= d.de || d.de === h));
    const verbo = { pagar: 'pagar ', receber: 'receber de ', funcionario: 'pagar ', tarefa: '' };
    const linha = (x) => `• ${d.de === d.ate && x.faltam >= 0 ? '' : `${x.faltam < 0 ? `Atrasado desde ${dataBr(x.data)}` : x.faltam === 0 ? 'Hoje' : x.faltam === 1 ? 'Amanhã' : dataBr(x.data)}`}${x.hora ? `${d.de === d.ate && x.faltam >= 0 ? 'Às' : ' às'} ${x.hora}` : ''}${(d.de !== d.ate || x.faltam < 0 || x.hora) ? ': ' : ''}${verbo[x.tipo]}${x.titulo}${x.valor ? `, ${dinheiro(x.valor)}` : ''}`;
    return l.length ? `${d.nome}:\n${l.map(linha).join('\n')}` : `Não tem nada marcado ${minusculo(d.nome)}.`;
  }
  const palavras = t.split(/[^a-z0-9]+/).filter((p) => p.length > 3 && !/^(onde|esta|cade|qual|quais|quanto|quem|anotei|nota|notas|caderno|como|quando|tenho|minha|sobre)$/.test(p));
  const notas = palavras.length ? todos('SELECT texto FROM notas ORDER BY fixada DESC, mudado_em DESC').filter((n) => palavras.some((p) => semAcento(n.texto).includes(p))).slice(0, 3) : [];
  return notas.length ? `No caderno está anotado:\n${notas.map((n) => `• ${n.texto.slice(0, 400)}`).join('\n')}` : null;
}

/** Todo número que a IA escreveu precisa existir nos fatos ou na pergunta. */
export function numerosConferem(resposta, fontes) {
  const pegar = (s) => (s.match(/\d+(?:[.,/:]\d+)*/g) ?? []).map((n) => n.replace(/[.,]00$/, '').replace(/^0+(?=\d)/, ''));
  const conhecidos = new Set(pegar(fontes).flatMap((n) => [n, ...n.split('/').map((x) => x.replace(/^0+(?=\d)/, ''))]));
  return pegar(resposta).every((n) => conhecidos.has(n));
}

// ---------- Conversa ----------

const guardar = (papel, texto, f = []) => rodar('INSERT INTO mensagens (papel,texto,fatos,criado_em) VALUES (?,?,?,?)', papel, texto, JSON.stringify(f), agora());
export const historico = () => todos('SELECT * FROM (SELECT * FROM mensagens ORDER BY id DESC LIMIT 60) ORDER BY id').map((m) => ({ ...m, fatos: JSON.parse(m.fatos) }));
export const limparHistorico = () => ({ mudou: rodar('DELETE FROM mensagens').mudou });

const instrucoes = (f) => `Você é o assistente da ${lerConfig('empresa', 'JS Reciclagem')}, uma empresa de reciclagem. Você conversa com ${um('SELECT nome FROM usuario')?.nome ?? 'o dono'}, o dono.
Hoje é ${DIAS[diaDaSemana(hoje())]}, ${dataBr(hoje())}.

A empresa compra material reciclável (papelão, latinha, cobre, ferro, plástico) de lojas, condomínios, oficinas e catadores, separa e vende para indústrias.

${f.length ? `NÚMEROS DO SISTEMA (os únicos que você pode usar):
${f.map((x) => `- ${x.titulo}: ${x.texto}`).join('\n')}

REGRAS:
- Copie valores e datas exatamente como estão acima. Não faça contas e não invente número, nome ou data.
- Se a resposta não está nos números acima, diga que não achou isso no sistema.` : `REGRAS:
- Não cite valor, data, nome de cliente nem quantidade: você não tem esses dados nesta conversa.
- Se ele pedir uma ideia, dê uma ou duas que uma empresa pequena de reciclagem consegue fazer. Se pedir um texto, escreva o texto pronto para enviar.`}
- Responda só em português do Brasil, sem nenhuma palavra em inglês, em até 4 frases curtas e simples, sem termos técnicos.
- Comece direto pela resposta.`;

const SEM_RESPOSTA = 'Não tenho uma resposta pronta para isso. O que achei no sistema está aqui embaixo.';

export const emIngles = (texto) => (texto.match(/\b(the|and|you|your|with|for|this|that|wishing|happy|we|our|is|are)\b/gi) ?? []).length >= 2;

async function perguntar(modelo, messages, sinal) {
  const r = await fetch(`${OLLAMA}/api/chat`, {
    method: 'POST', signal: sinal,
    body: JSON.stringify({ model: modelo, stream: true, keep_alive: '15m', options: { temperature: 0.2, num_ctx: 4096, num_predict: 300 }, messages }),
  });
  if (!r.ok) throw new Error(`Ollama respondeu ${r.status}`);
  let resposta = '';
  for await (const p of linhasJson(r.body)) {
    if (p.error) throw new Error(p.error);
    resposta += p.message?.content ?? '';
  }
  // Modelos que "pensam alto" mandam o rascunho junto; ele não interessa.
  return resposta.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

/** Vai devolvendo: { proposta } ou { fatos } e depois { texto }. */
export async function* conversar(texto, sinal) {
  const pergunta = String(texto ?? '').trim().slice(0, 1000);
  if (!pergunta) throw new Aviso('Escreva alguma coisa.');

  const proposta = entender(pergunta);
  const comGroq = groq.ligado();
  if (proposta && !(comGroq && proposta.tipo !== 'varios' && composta(pergunta))) { yield { proposta }; return; }

  const responder = function* (texto) {
    guardar('user', pergunta);
    guardar('assistant', texto);
    yield { texto };
  };
  const direta = proposta ? null : responderDireto(pergunta);
  if (direta) { yield* responder(direta); return; }

  // Sem as recusas: o modelo pequeno copia a frase delas.
  const anteriores = todos('SELECT papel, texto FROM mensagens WHERE texto NOT LIKE ? ORDER BY id DESC LIMIT 4', `%${SEM_RESPOSTA.slice(-45)}`).reverse();

  let problema = '';
  if (comGroq) {
    yield { pensando: true, internet: true };
    try {
      const f = fatos(pergunta);
      const r = await ajuda.pensar(pergunta, { fatos: f, anteriores, dono: um('SELECT nome FROM usuario')?.nome, sinal });
      if (r.proposta) { yield { proposta: completar(r.proposta) }; return; }
      const pronta = r.consulta ? consultar(r.consulta) : r.pronta ? responderDireto(r.pronta) : null;
      if (pronta) { yield* responder(pronta); return; }
      const fontes = [pergunta, hoje(), dataBr(hoje()), Number(hoje().slice(0, 4)) + 1, ...f.map((x) => `${x.titulo} ${x.texto}`), ...anteriores.map((m) => m.texto)].join('\n');
      if (r.resposta && numerosConferem(r.resposta, fontes)) { yield* responder(r.resposta); return; }
    } catch (e) {
      if (sinal?.aborted) return;
      if (!(e instanceof Aviso)) console.error('groq:', e.message);
      problema = e instanceof Aviso ? `${e.message} ` : '';
    }
    // Sem internet ou no limite: vale o que as regras entenderam.
    if (proposta) { yield { proposta }; return; }
  }
  const ia = await estado();
  const limite = AbortSignal.timeout(ESPERA);
  // Pergunta que não é sobre a empresa vai sem números: a IA misturava a agenda no meio da resposta.
  let f = fatos(pergunta, !ia.pronto);
  yield { fatos: f, pensando: ia.pronto };
  guardar('user', pergunta);
  let resposta = '';
  if (ia.pronto) {
    try {
      const sistema = instrucoes(f);
      const mensagens = [{ role: 'system', content: sistema }, ...anteriores.map((m) => ({ role: m.papel, content: m.texto.slice(0, 400) })), { role: 'user', content: pergunta }];
      // O modelo pequeno às vezes escorrega para o inglês; aí tenta mais uma vez.
      for (let vez = 0; vez < 2; vez++) {
        resposta = await perguntar(ia.modelo, mensagens, AbortSignal.any([sinal, limite].filter(Boolean)));
        if (!emIngles(resposta)) break;
        mensagens.push({ role: 'assistant', content: resposta }, { role: 'user', content: 'Escreva isso de novo, tudo em português do Brasil.' });
        resposta = '';
      }
      if (!numerosConferem(resposta, [sistema, pergunta, Number(hoje().slice(0, 4)) + 1, ...anteriores.map((m) => m.texto)].join('\n'))) resposta = '';
    } catch (e) {
      if (sinal?.aborted) return;
      console.error('assistente:', e.message);
      if (limite.aborted) problema = 'O computador está muito ocupado e eu demorei demais para pensar. Feche o que não estiver usando e tente de novo. ';
      resposta = '';
    }
  }
  if (!resposta) {
    if (!f.length) yield { fatos: f = fatos(pergunta, true) };
    resposta = problema + SEM_RESPOSTA;
  }
  yield { texto: resposta };
  guardar('assistant', resposta, f);
}
