// O que o Groq faz pelo assistente: entender frase comprida, escolher a conta de uma pergunta e ler foto de preços.
// Ele nunca faz conta nem grava. Devolve o que entendeu, e a pessoa confirma na tela.
import { todos, lerConfig } from './banco.js';
import { Aviso, hoje, dataBr, dataValida, diaDaSemana, semAcento, somarDias, DIAS } from './util.js';
import { acharNome, adivinharCategoria } from './interpretar.js';
import * as groq from './groq.js';

const cadastrados = () => ({
  contatos: todos('SELECT id, nome, tipo FROM contatos WHERE ativo=1 ORDER BY nome COLLATE NOCASE'),
  materiais: todos('SELECT id, nome, unidade FROM materiais WHERE ativo=1 ORDER BY nome COLLATE NOCASE'),
  funcionarios: todos('SELECT id, nome FROM funcionarios WHERE ativo=1'),
});
/** Nomes em uma linha só, sem passar do tamanho. */
const nomes = (lista, limite) => {
  let s = '';
  for (const { nome } of lista) { if (s.length + nome.length > limite) break; s += `${s ? ', ' : ''}${nome}`; }
  return s;
};

// ---------- Ouvir ----------

export async function ouvir(audio, tipo) {
  const c = cadastrados();
  // O Whisper só aproveita umas 200 palavrinhas de dica.
  const dica = `${lerConfig('empresa', 'JS Reciclagem')}. Materiais: ${nomes(c.materiais, 200)}. Clientes: ${nomes(c.contatos, 260)}${c.funcionarios.length ? `. Funcionários: ${nomes(c.funcionarios, 60)}` : ''}.`;
  return { texto: await groq.ouvir(audio, tipo, dica) };
}

// ---------- Entender ----------

const TEXTO = { type: ['string', 'null'] };
const NUMERO = { type: ['number', 'null'] };
const umDe = (...enumeracao) => ({ type: 'string', enum: enumeracao });
const objeto = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

const CONTAS = {
  nenhuma: 'nenhuma destas serve',
  por_cliente: 'ranking de clientes por compra ou venda (lado)',
  por_material: 'ranking de materiais por compra ou venda (lado)',
  ganho: 'lucro por material',
  gastos: 'ranking dos gastos por categoria',
  por_mes: 'mês a mês ou média por mês (lado)',
  por_dia: 'melhor ou pior dia (lado)',
  com_cliente: 'quanto comprou de um cliente ou vendeu para ele (lado e cliente)',
  dinheiro: 'quanto dinheiro entrou ou saiu (lado entrada ou saida)',
  movimento: 'total comprado ou vendido de material (lado)',
  maior: 'maior compra ou venda (lado)',
  ultimo: 'última compra ou venda (lado, cliente se tiver)',
  precos_cliente: 'preços combinados com um cliente',
  precos_combinados: 'todos os preços combinados',
  melhor_preco: 'quem paga mais ou cobra menos por um material (lado e material)',
  clientes: 'lista de clientes',
  parados: 'clientes que sumiram',
  patio: 'quanto vale o estoque',
  caixa: 'quanto dinheiro tem agora',
  contas_a_pagar: 'contas em aberto para pagar',
  quem_me_deve: 'quem está devendo',
  funcionarios: 'quanto falta pagar para os funcionários',
  agenda: 'o que está marcado',
  estoque: 'quanto material tem no pátio',
};
const TIPOS = {
  lancamento: 'dinheiro que já entrou ou saiu', conta: 'valor para pagar ou receber depois', compra: 'comprou material', venda: 'vendeu material',
  tarefa: 'compromisso ou lembrete da agenda', preco: 'preço combinado com um cliente, ou preço normal se não tiver cliente', cliente: 'cadastrar cliente', material: 'cadastrar material',
  vale: 'vale de funcionário', falta: 'funcionário faltou', diaria: 'dias trabalhados', nota: 'anotação sem data nem valor',
};
const ESQUEMA = objeto({
  acao: umDe('registrar', 'consultar', 'conversar'),
  registros: { type: 'array', items: objeto({
    tipo: umDe(...Object.keys(TIPOS)), lado: umDe('compra', 'venda', 'entrada', 'saida', 'nenhum'), descricao: TEXTO, valor: NUMERO, quantidade: NUMERO,
    unidade: umDe('kg', 'tonelada', 'unidade', 'litro', 'saco', 'nenhuma'), preco: NUMERO, cliente: TEXTO, material: TEXTO, funcionario: TEXTO, data: TEXTO, hora: TEXTO,
    fica_para_depois: { type: 'boolean' }, forma: umDe('dinheiro', 'pix', 'cartao', 'boleto', 'transferencia', 'cheque', 'nenhuma'), telefone: TEXTO, endereco: TEXTO, repetir: umDe('nao', 'diaria', 'semanal', 'mensal'),
  }) },
  conta: umDe(...Object.keys(CONTAS)), lado: umDe('compra', 'venda', 'entrada', 'saida', 'sobra', 'nenhum'), ordem: umDe('mais', 'menos', 'nenhuma'),
  de: TEXTO, ate: TEXTO, cliente: TEXTO, material: TEXTO,
  resposta: TEXTO,
});

const lista = (o) => Object.entries(o).map(([k, v]) => `- ${k}: ${v}`).join('\n');
const instrucoes = (c, fatos, dono) => `Você organiza o que ${dono}, dono da ${lerConfig('empresa', 'JS Reciclagem')} (compra e vende material reciclável), fala para o sistema dele.
Hoje é ${DIAS[diaDaSemana(hoje())]}, ${hoje()}. Amanhã é ${somarDias(hoje(), 1)}. A frase pode ter vindo de áudio, com palavras trocadas.

Clientes: ${nomes(c.contatos, 1500) || 'nenhum'}
Materiais: ${nomes(c.materiais, 700) || 'nenhum'}
Funcionários: ${nomes(c.funcionarios, 300) || 'nenhum'}

acao:
- registrar: ele conta algo que aconteceu, marca algo ou manda cadastrar. Um item em registros para cada coisa dita.
- consultar: ele pergunta algo que uma das contas abaixo responde. Escolha conta, lado, ordem, período, cliente e material.
- conversar: todo o resto. Escreva resposta.

Tipos de registro:
${lista(TIPOS)}

Contas:
${lista(CONTAS)}

Regras:
- Use só o que ele disse. O que ele não disse fica null, "nenhum" ou "nenhuma". Nunca invente valor, preço, data ou nome.
- valor e preco em reais (setenta centavos = 0.7). preco é por unidade. data em AAAA-MM-DD, hora em HH:MM.
- Nome que está nas listas: copie igual. Nome novo: escreva como ele disse.
- "Eu compro/pago" é compra; "eu vendo/cobro" é venda; "o cliente compra de mim" é venda.
- Compromisso: descricao curta, sem o dia e a hora. Várias cargas em lugares ou horas diferentes são registros separados. "de manhã" sem hora vai na descricao.
- fica_para_depois é true só quando a compra ou venda ainda não foi paga; aí data é o dia do pagamento.
- resposta: só em conversar, em português do Brasil, até 4 frases simples, sem termo técnico.${fatos.length ? `
- Na resposta, valores e datas só destes, copiados igual, sem fazer conta:
${fatos.map((f) => `  ${f.titulo}: ${f.texto}`).join('\n').slice(0, 5000)}` : ' Não cite valor nem data da empresa: você não tem esses números.'}`;

const centavos = (v) => (typeof v === 'number' && v > 0 && v < 1e9 ? Math.round(v * 100) : null);
const precoEmCentavos = (v) => (typeof v === 'number' && v > 0 && v < 1e7 ? Math.round(v * 10000) / 100 : null);
const data = (s) => (dataValida(s) ? s : null);
const hora = (s) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(s ?? '') ? s : null);
const limpo = (s, max = 200) => String(s ?? '').trim().slice(0, max);
const achar = (nome, onde) => (nome ? acharNome(nome, onde) : null);

/** Passa um registro da IA para o mesmo formato das frases entendidas sem ela. */
function proposta(r, c) {
  const contato = achar(r.cliente, c.contatos);
  const material = achar(r.material, c.materiais);
  const pessoa = achar(r.funcionario, c.funcionarios);
  const cliente = { contato_id: contato?.id ?? null, contato: contato?.nome ?? null };
  const forma = r.forma === 'nenhuma' ? '' : r.forma;
  const quando = data(r.data);
  const passado = quando && quando <= hoje() ? quando : hoje();
  const novo = !contato && r.cliente ? limpo(r.cliente, 120) : null;
  const faltando = (o) => Object.entries(o).filter(([, tem]) => !tem).map(([k]) => k);
  switch (r.tipo) {
    case 'lancamento': case 'conta': {
      const tipo = ['entrada', 'venda'].includes(r.lado) ? 'entrada' : 'saida';
      const valor = centavos(r.valor);
      const descricao = limpo(r.descricao) || r.cliente || (tipo === 'entrada' ? 'Dinheiro recebido' : 'Gasto');
      const d = { tipo, descricao, valor, forma, ...cliente, categoria: adivinharCategoria(`${descricao} ${r.cliente ?? ''}`, tipo) };
      return r.tipo === 'conta' ? { tipo: 'conta', dados: { ...d, vencimento: quando ?? hoje() }, falta: faltando({ valor, vencimento: quando }) } : { tipo: 'lancamento', dados: { ...d, data: passado }, falta: faltando({ valor, tipo: r.lado !== 'nenhum' }) };
    }
    case 'compra': case 'venda': {
      const tonelada = r.unidade === 'tonelada' && material && material.unidade !== 'tonelada';
      const qtd = r.quantidade > 0 ? r.quantidade * (tonelada ? 1000 : 1) : null;
      const preco = precoEmCentavos(r.preco) ?? (centavos(r.valor) && qtd ? centavos(r.valor) / qtd : null);
      const depois = !!r.fica_para_depois;
      return { tipo: r.tipo, dados: { material_id: material?.id ?? null, material: material?.nome ?? null, unidade: material?.unidade ?? 'kg', qtd, preco: preco && r.preco && tonelada ? preco / 1000 : preco, ...cliente, data: depois ? hoje() : passado, situacao: depois ? 'depois' : 'pago', vencimento: depois ? quando : null, forma }, falta: faltando({ material, qtd }) };
    }
    case 'tarefa': {
      const h = hora(r.hora);
      const repetir = r.repetir ?? 'nao';
      const titulo = limpo(r.descricao) || 'Compromisso';
      return { tipo: 'tarefa', dados: { titulo: titulo[0].toUpperCase() + titulo.slice(1), data: quando ?? (h || repetir !== 'nao' ? hoje() : null), hora: h, repetir, importante: false, contato_id: contato?.id ?? null }, falta: [] };
    }
    case 'preco': {
      const lado = ['compra', 'saida'].includes(r.lado) ? 'compra' : ['venda', 'entrada'].includes(r.lado) ? 'venda' : { fornecedor: 'compra', comprador: 'venda' }[contato?.tipo] ?? null;
      const preco = precoEmCentavos(r.preco ?? r.valor);
      return { tipo: 'preco', dados: { ...cliente, contato_novo: novo, telefone: limpo(r.telefone, 40), operacao: lado, itens: [{ material_id: material?.id ?? null, material: material?.nome ?? (limpo(r.material, 120) || null), unidade: material?.unidade ?? 'kg', preco }] }, falta: faltando({ operacao: lado, material, preco }) };
    }
    case 'cliente': {
      const nome = contato?.nome ?? novo ?? '';
      return { tipo: 'cliente', dados: { ...(contato ? { id: contato.id } : { tipo: r.lado === 'venda' ? 'comprador' : 'fornecedor' }), nome, telefone: limpo(r.telefone, 40), endereco: limpo(r.endereco) }, falta: faltando({ nome }) };
    }
    case 'material': {
      const nome = limpo(r.material ?? r.descricao, 120);
      const preco = precoEmCentavos(r.preco ?? r.valor);
      return { tipo: 'material', dados: { nome, unidade: r.unidade === 'nenhuma' ? 'kg' : r.unidade, preco_compra: r.lado === 'venda' ? null : preco, preco_venda: r.lado === 'venda' ? preco : null }, falta: faltando({ nome }) };
    }
    case 'vale': return { tipo: 'vale', dados: { funcionario_id: pessoa?.id ?? null, nome: pessoa?.nome, valor: centavos(r.valor), data: passado, forma: forma || 'dinheiro' }, falta: faltando({ funcionario: pessoa, valor: centavos(r.valor) }) };
    case 'falta': case 'diaria':
      if (!pessoa) return null;
      return { tipo: r.tipo, dados: { funcionario_id: pessoa.id, nome: pessoa.nome, data: passado, ...(r.tipo === 'falta' ? { valor: 0 } : { qtd: r.quantidade > 0 ? r.quantidade : 1 }) }, falta: [] };
    default: {
      const texto = limpo(r.descricao, 2000);
      return texto ? { tipo: 'nota', dados: { texto }, falta: [] } : null;
    }
  }
}

/** Preços ditos para o mesmo cliente viram uma confirmação só. */
function reunir(propostas) {
  const saida = [];
  for (const p of propostas) {
    const igual = p.tipo === 'preco' && saida.find((x) => x.tipo === 'preco' && x.dados.contato_id === p.dados.contato_id && x.dados.contato_novo === p.dados.contato_novo && x.dados.operacao === p.dados.operacao);
    if (igual) { igual.dados.itens.push(...p.dados.itens); igual.falta = [...new Set([...igual.falta, ...p.falta])]; } else saida.push(p);
  }
  return saida;
}

/**
 * Devolve { proposta }, { consulta }, { pronta } (pergunta que o sistema já sabe responder) ou { resposta }.
 */
export async function pensar(frase, { fatos = [], anteriores = [], dono = 'o dono', sinal } = {}) {
  const c = cadastrados();
  const r = await groq.pensar([
    { role: 'system', content: instrucoes(c, fatos, dono) },
    ...anteriores.map((m) => ({ role: m.papel, content: m.texto.slice(0, 300) })),
    { role: 'user', content: frase },
  ], ESQUEMA, { sinal });

  if (r.acao === 'registrar' && r.registros?.length) {
    const propostas = reunir(r.registros.slice(0, 30).map((x) => proposta(x, c)).filter(Boolean));
    if (propostas.length) return { proposta: propostas.length === 1 ? propostas[0] : { tipo: 'varios', dados: { itens: propostas }, falta: [] } };
  }
  if (r.acao === 'consultar' && r.conta && r.conta !== 'nenhuma') {
    const pronta = { caixa: 'quanto tenho em caixa?', contas_a_pagar: 'o que tenho que pagar?', quem_me_deve: 'quem me deve?', funcionarios: 'quanto falta pagar para os funcionários?', agenda: 'o que tenho para fazer?', estoque: 'o que tem no pátio?' }[r.conta];
    if (pronta) return { pronta };
    const contato = achar(r.cliente, c.contatos);
    const material = achar(r.material, c.materiais);
    const [de, ate] = [data(r.de), data(r.ate) ?? hoje()];
    const lado = ['venda', 'entrada'].includes(r.lado) ? 'venda' : ['compra', 'saida'].includes(r.lado) ? 'compra' : null;
    const precisa = { com_cliente: contato && lado, precos_cliente: contato, melhor_preco: material, por_material: lado, movimento: lado, maior: lado }[r.conta];
    if (precisa !== undefined && !precisa) return { resposta: null };
    const periodos = de && de <= ate ? [{ nome: de === ate ? (de === hoje() ? 'Hoje' : `No dia ${dataBr(de)}`) : `De ${dataBr(de)} a ${dataBr(ate)}`, de, ate }] : [];
    return { consulta: {
      conta: r.conta, tipo: lado ?? (r.conta === 'por_cliente' ? 'dois' : r.conta === 'melhor_preco' ? 'venda' : null), tipos: [lado], ordem: r.ordem === 'nenhuma' ? (r.conta === 'por_mes' ? null : 'mais') : r.ordem,
      sobre: r.conta === 'dinheiro' ? (lado === 'compra' ? 'saida' : 'entrada') : r.lado === 'nenhum' ? 'venda' : r.lado, contato, material, forma: null, tipoCliente: null, periodos,
    } };
  }
  return { resposta: limpo(r.resposta, 1500) || null };
}

// ---------- Ler foto de tabela de preços ----------

const FOTO = objeto({
  tem_precos: { type: 'boolean' }, de_quem: TEXTO,
  linhas: { type: 'array', items: objeto({ material: { type: 'string' }, preco: NUMERO, unidade: umDe('kg', 'tonelada', 'unidade', 'litro', 'saco', 'nao_diz') }) },
});
const PEDIDO_DA_FOTO = `A foto deve mostrar uma tabela ou lista de preços de material reciclável (sucata, papel, plástico, metal), impressa, escrita à mão ou print de conversa.
Copie cada linha que tem material e preço, na ordem em que aparece.
- material: o nome como está escrito.
- preco: em reais, com ponto (R$ 1.250,00 = 1250; 0,70 = 0.7). Se não der para ler com certeza, null. Não invente nem calcule.
- unidade: kg, tonelada, unidade, litro ou saco; se não estiver escrito, nao_diz.
- de_quem: nome da empresa ou pessoa dona da tabela, se aparecer; senão null.
- tem_precos: false se a foto não tiver preço de material.`;

export const TIPOS_DE_FOTO = ['image/jpeg', 'image/png', 'image/webp'];

export async function lerFoto(foto, tipo) {
  if (!TIPOS_DE_FOTO.includes(tipo)) throw new Aviso('Mande a foto em JPG ou PNG.');
  if (foto.length > 14 * 1024 * 1024) throw new Aviso('A foto ficou grande demais.', 413);
  const r = await groq.olhar(foto, tipo, PEDIDO_DA_FOTO, FOTO);
  return organizarFoto(r, cadastrados());
}

const SIGLAS = /^(pet|pead|pebd|pvc|pp|ps|abs|acm|hd|cd|dvd|rx|ii|iii)$/i;
/** Tabela costuma vir toda em maiúscula: "COBRE MISTO" vira "Cobre misto". */
const nomeBonito = (s) => {
  if (s !== s.toUpperCase()) return s;
  const t = s.split(' ').map((p) => (SIGLAS.test(p) ? p : p.toLowerCase())).join(' ');
  return t[0].toUpperCase() + t.slice(1);
};

/** Casa cada linha da foto com o material do cadastro. */
export function organizarFoto(r, c) {
  const linhas = (r.tem_precos ? r.linhas ?? [] : []).map((l) => ({ lido: limpo(l.material, 120), preco: precoEmCentavos(l.preco), unidade: l.unidade })).filter((l) => l.lido).slice(0, 200);
  // "Cobre mel" e "Cobre misto" não podem cair os dois em "Cobre": fica com ele o nome mais parecido.
  const sobra = (l, m) => semAcento(l.lido).split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !semAcento(m.nome).split(/[^a-z0-9]+/).includes(p)).length;
  const donos = new Map();
  for (const l of linhas) {
    const m = c.materiais.find((x) => semAcento(x.nome).trim() === semAcento(l.lido).trim()) ?? acharNome(l.lido, c.materiais);
    if (!m) continue;
    const outro = donos.get(m.id);
    if (!outro || sobra(l, m) < sobra(outro.l, m)) donos.set(m.id, { l, m });
  }
  for (const { l, m } of donos.values()) l.m = m;
  const contato = achar(r.de_quem, c.contatos);
  return {
    contato_id: contato?.id ?? null, contato_novo: !contato && r.de_quem ? limpo(r.de_quem, 120) : null,
    operacao: { fornecedor: 'compra', comprador: 'venda' }[contato?.tipo] ?? null,
    itens: linhas.map(({ lido, preco, unidade, m }) => {
      const un = m?.unidade ?? (unidade === 'nao_diz' ? 'kg' : unidade);
      const fator = unidade === 'tonelada' && un === 'kg' ? 1 / 1000 : unidade === 'kg' && un === 'tonelada' ? 1000 : 1;
      return { lido, novo: nomeBonito(lido), material_id: m?.id ?? null, material: m?.nome ?? nomeBonito(lido), unidade: un, preco: preco === null ? null : Math.round(preco * fator * 100) / 100 };
    }),
  };
}
