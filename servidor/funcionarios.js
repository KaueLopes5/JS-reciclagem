// Funcionários: vales, diárias, faltas, extras e pagamento.
import { todos, um, rodar, transacao } from './banco.js';
import { Aviso, ler, agora, hoje, somarDias, noMes, diaDaSemana, dataBr, FORMAS } from './util.js';
import { idCategoria } from './financeiro.js';

/** Primeiro dia de pagamento a partir de uma data (contando ela). */
export function proximaData(f, aPartir) {
  if (f.tipo_pagamento === 'diaria') return null;
  if (f.tipo_pagamento === 'semanal') return somarDias(aPartir, (f.dia - diaDaSemana(aPartir) + 7) % 7);
  const [a, m] = aPartir.split('-').map(Number);
  const dias = f.tipo_pagamento === 'mensal' ? [f.dia] : [Math.min(f.dia, 15), Math.min(f.dia, 15) + 15];
  for (let k = 0; k < 3; k++) {
    for (const dia of dias) {
      const data = noMes(a, m + k, dia);
      if (data >= aPartir) return data;
    }
  }
  return null;
}

function comAgenda(f) {
  const ultimo = um('SELECT MAX(refere_a) AS r, MAX(data) AS d FROM pagamentos WHERE funcionario_id=?', f.id);
  const proximo = proximaData(f, ultimo.r ? somarDias(ultimo.r, 1) : f.criado_em.slice(0, 10));
  const abertos = todos('SELECT * FROM eventos WHERE funcionario_id=? AND pagamento_id IS NULL ORDER BY data, id', f.id);
  const soma = (tipo) => abertos.filter((e) => e.tipo === tipo).reduce((s, e) => s + e.valor, 0);
  const diarias = abertos.filter((e) => e.tipo === 'diaria').reduce((s, e) => s + e.qtd, 0);
  const base = f.tipo_pagamento === 'diaria' ? soma('diaria') : f.valor;
  const extras = soma('extra') + (f.tipo_pagamento === 'diaria' ? 0 : soma('diaria'));
  return {
    ...f, ultimo_pagamento: ultimo.d, proximo_pagamento: proximo, diarias,
    base, extras, descontos: soma('desconto') + soma('falta'), vales: soma('vale'),
    a_pagar: base + extras - soma('desconto') - soma('falta') - soma('vale'),
  };
}

const existe = (id) => {
  const f = um('SELECT * FROM funcionarios WHERE id=?', id);
  if (!f) throw new Aviso('Funcionário não encontrado.', 404);
  return f;
};

export const funcionarios = {
  listar: () => todos('SELECT * FROM funcionarios WHERE ativo=1 ORDER BY nome COLLATE NOCASE').map(comAgenda),

  ver(id) {
    return {
      ...comAgenda(existe(id)),
      abertos: todos('SELECT * FROM eventos WHERE funcionario_id=? AND pagamento_id IS NULL ORDER BY data DESC, id DESC', id),
      pagamentos: todos('SELECT * FROM pagamentos WHERE funcionario_id=? ORDER BY data DESC, id DESC LIMIT 60', id),
    };
  },

  salvar(d, id = null) {
    const nome = ler.texto(d.nome, 'nome', { obrigatorio: true, max: 120 });
    const tipo = ler.opcao(d.tipo_pagamento, 'Como recebe', ['mensal', 'quinzenal', 'semanal', 'diaria']);
    const dia = tipo === 'semanal' ? ler.numero(d.dia, 'dia da semana', { max: 6 }) : tipo === 'diaria' ? 0 : ler.numero(d.dia, 'dia do pagamento', { min: 1, max: 31 });
    const v = [nome, ler.texto(d.funcao, 'Função', { max: 80 }), ler.texto(d.telefone, 'Telefone', { max: 40 }), ler.texto(d.documento, 'CPF', { max: 30 }),
      ler.texto(d.pix, 'Pix', { max: 120 }), tipo, ler.centavos(d.valor, tipo === 'diaria' ? 'valor da diária' : 'salário'), Math.trunc(dia),
      ler.data(d.admissao, 'Data de entrada'), ler.texto(d.obs, 'Observação', { max: 1000 })];
    if (id) {
      existe(id);
      rodar('UPDATE funcionarios SET nome=?,funcao=?,telefone=?,documento=?,pix=?,tipo_pagamento=?,valor=?,dia=?,admissao=?,obs=? WHERE id=?', ...v, id);
      return { id };
    }
    return { id: rodar('INSERT INTO funcionarios (nome,funcao,telefone,documento,pix,tipo_pagamento,valor,dia,admissao,obs,criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?)', ...v, agora()).id };
  },

  excluir(id) {
    existe(id);
    const usos = um('SELECT (SELECT COUNT(*) FROM eventos WHERE funcionario_id=?1)+(SELECT COUNT(*) FROM pagamentos WHERE funcionario_id=?1) AS n', id).n;
    if (usos) rodar('UPDATE funcionarios SET ativo=0 WHERE id=?', id);
    else rodar('DELETE FROM funcionarios WHERE id=?', id);
    return { guardado: usos > 0 };
  },

  /** Vale sai do caixa na hora e é descontado no próximo pagamento. */
  anotar(id, d) {
    const f = existe(id);
    const tipo = ler.opcao(d.tipo, 'Tipo', ['vale', 'diaria', 'extra', 'desconto', 'falta']);
    const data = ler.data(d.data, 'data') ?? hoje();
    const obs = ler.texto(d.obs, 'Observação', { max: 300 });
    let qtd = 1;
    let valor;
    if (tipo === 'diaria') {
      qtd = ler.numero(d.qtd ?? 1, 'quantos dias', { max: 31, aceitaZero: false });
      const porDia = ler.centavos(d.valor ?? (f.tipo_pagamento === 'diaria' ? f.valor : null), 'valor do dia');
      valor = Math.round(qtd * porDia);
    } else valor = ler.centavos(d.valor ?? (tipo === 'falta' ? 0 : null), 'valor', { min: tipo === 'falta' ? 0 : 1 });
    const forma = d.forma ? ler.opcao(d.forma, 'Forma de pagamento', FORMAS) : 'dinheiro';
    return transacao(() => {
      const evento = rodar('INSERT INTO eventos (funcionario_id,data,tipo,qtd,valor,obs) VALUES (?,?,?,?,?,?)', id, data, tipo, qtd, valor, obs).id;
      if (tipo === 'vale') {
        rodar('INSERT INTO lancamentos (tipo,descricao,categoria_id,valor,vencimento,pago_em,forma,evento_id,obs,criado_em) VALUES (?,?,?,?,?,?,?,?,?,?)',
          'saida', `Vale: ${f.nome}`, idCategoria('funcionarios'), valor, data, data, forma, evento, obs, agora());
      }
      return { id: evento };
    });
  },

  apagarAnotacao(id) {
    const e = um('SELECT * FROM eventos WHERE id=?', id);
    if (!e) throw new Aviso('Anotação não encontrada.', 404);
    if (e.pagamento_id) throw new Aviso('Isso já entrou em um pagamento. Desfaça o pagamento primeiro.');
    rodar('DELETE FROM eventos WHERE id=?', id);
    return { id };
  },

  pagar(id, d) {
    return transacao(() => {
      const f = funcionarios.ver(id);
      const data = ler.data(d.data, 'data') ?? hoje();
      const forma = ler.opcao(d.forma ?? 'pix', 'Forma de pagamento', FORMAS);
      const ids = Array.isArray(d.eventos) ? new Set(d.eventos.map(Number)) : new Set(f.abertos.map((e) => e.id));
      const usados = f.abertos.filter((e) => ids.has(e.id));
      if (usados.length !== ids.size) throw new Aviso('Alguma anotação mudou enquanto a tela estava aberta. Abra o pagamento de novo.');
      const soma = (...tipos) => usados.filter((e) => tipos.includes(e.tipo)).reduce((s, e) => s + e.valor, 0);
      const porDia = f.tipo_pagamento === 'diaria';
      const base = porDia ? soma('diaria') : ler.centavos(d.base ?? f.valor, 'salário', { min: 0 });
      const extras = soma('extra') + (porDia ? 0 : soma('diaria'));
      const descontos = soma('desconto', 'falta');
      const vales = soma('vale');
      const total = base + extras - descontos - vales;
      if (base + extras === 0) throw new Aviso('Não tem nada para pagar. Anote as diárias primeiro.');
      if (total < 0) throw new Aviso('Os vales e descontos passam do que ele tem para receber. Desmarque algum para descontar depois.');
      const pagamento = rodar(
        `INSERT INTO pagamentos (funcionario_id,data,refere_a,base,extras,descontos,vales,total,forma,obs,criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        id, data, f.proximo_pagamento, base, extras, descontos, vales, total, forma, ler.texto(d.obs, 'Observação', { max: 300 }), agora()).id;
      for (const e of usados) rodar('UPDATE eventos SET pagamento_id=? WHERE id=?', pagamento, e.id);
      if (total > 0) {
        rodar('INSERT INTO lancamentos (tipo,descricao,categoria_id,valor,vencimento,pago_em,forma,pagamento_id,criado_em) VALUES (?,?,?,?,?,?,?,?,?)',
          'saida', `Pagamento: ${f.nome}`, idCategoria('funcionarios'), total, data, data, forma, pagamento, agora());
      }
      return { id: pagamento, total };
    });
  },

  verPagamento(id) {
    const p = um('SELECT p.*, f.nome, f.funcao, f.documento, f.telefone, f.tipo_pagamento FROM pagamentos p JOIN funcionarios f ON f.id=p.funcionario_id WHERE p.id=?', id);
    if (!p) throw new Aviso('Pagamento não encontrado.', 404);
    return { ...p, eventos: todos('SELECT * FROM eventos WHERE pagamento_id=? ORDER BY data, id', id) };
  },

  /** Os vales e as diárias voltam a ficar em aberto. */
  desfazerPagamento(id) {
    const p = funcionarios.verPagamento(id);
    const maisNovo = um('SELECT MAX(id) AS id FROM pagamentos WHERE funcionario_id=?', p.funcionario_id).id;
    if (maisNovo !== id) throw new Aviso(`Só dá para desfazer o último pagamento. Este é de ${dataBr(p.data)}.`);
    rodar('DELETE FROM pagamentos WHERE id=?', id);
    return { id };
  },
};

