// A tela inicial: quanto tem, o que precisa de atenção e como foi o mês.
import { todos, um, lerConfig } from './banco.js';
import { hoje, somarDias, somarMeses, inicioDoMes, fimDoMes, diasEntre, noMes } from './util.js';
import { emCaixa, totais, lancamentos } from './financeiro.js';
import { funcionarios } from './funcionarios.js';
import { materiais } from './cadastros.js';
import { tarefas } from './agenda.js';

/** Lista única do que não pode esquecer, do mais atrasado para o mais longe. */
export function pendencias(dias = 7) {
  const h = hoje();
  const ate = somarDias(h, dias);
  const lista = [];
  for (const l of lancamentos.listar({ situacao: 'aberto', ate })) {
    lista.push({
      tipo: l.tipo === 'saida' ? 'pagar' : 'receber', id: l.id, data: l.vencimento, valor: l.valor,
      titulo: l.contato && l.negocio_id ? l.contato : l.descricao,
      detalhe: l.contato && l.negocio_id ? l.descricao : l.contato ?? l.categoria,
      telefone: l.contato_telefone,
    });
  }
  for (const f of funcionarios.listar()) {
    if (f.proximo_pagamento && f.proximo_pagamento <= ate) {
      lista.push({ tipo: 'funcionario', id: f.id, data: f.proximo_pagamento, valor: Math.max(f.a_pagar, 0), titulo: f.nome, detalhe: f.vales ? 'Pagamento, já tirando os vales' : 'Pagamento' });
    } else if (f.tipo_pagamento === 'diaria' && f.diarias > 0) {
      lista.push({ tipo: 'funcionario', id: f.id, data: h, valor: Math.max(f.a_pagar, 0), titulo: f.nome, detalhe: `${f.diarias} diária${f.diarias === 1 ? '' : 's'} para pagar` });
    }
  }
  for (const t of tarefas.listar().abertas) {
    if (t.data && t.data <= ate) lista.push({ tipo: 'tarefa', id: t.id, data: t.data, hora: t.hora, titulo: t.titulo, detalhe: t.detalhes || t.contato || '', importante: !!t.importante });
  }
  return lista
    .map((p) => ({ ...p, faltam: diasEntre(h, p.data) }))
    .sort((a, b) => (a.data + (a.hora ?? '99')).localeCompare(b.data + (b.hora ?? '99')));
}

export function painel() {
  const h = hoje();
  const inicio = inicioDoMes(h);
  const mesPassado = somarMeses(inicio, -1);
  // Compara com o mesmo pedaço do mês passado, para não parecer que caiu só porque o mês não acabou.
  const [a, m] = mesPassado.split('-').map(Number);
  const abertos = (tipo) =>
    um(`SELECT COALESCE(SUM(valor),0) AS total, COALESCE(SUM(CASE WHEN vencimento < ? THEN valor END),0) AS vencido, COUNT(*) AS quantos
        FROM lancamentos WHERE pago_em IS NULL AND tipo = ? AND vencimento <= ?`, h, tipo, fimDoMes(h));

  const lista = materiais.listar();
  return {
    hoje: h,
    nome: um('SELECT nome FROM usuario')?.nome ?? '',
    empresa: lerConfig('empresa', 'JS Reciclagem'),
    pendencias: pendencias(),
    caixa: emCaixa(),
    dia: totais(h, h),
    mes: totais(inicio, h),
    mes_passado: totais(mesPassado, noMes(a, m, Number(h.slice(8)))),
    a_pagar: abertos('saida'),
    a_receber: abertos('entrada'),
    meses: Array.from({ length: 6 }, (_, i) => {
      const de = somarMeses(inicio, i - 5);
      return { mes: de.slice(0, 7), ...totais(de, fimDoMes(de)) };
    }),
    comprados: todos(
      `SELECT m.nome, m.unidade, SUM(i.qtd) AS qtd, SUM(i.total) AS total FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id JOIN materiais m ON m.id=i.material_id
       WHERE n.tipo='compra' AND n.data BETWEEN ? AND ? GROUP BY m.id ORDER BY total DESC LIMIT 6`, inicio, h),
    estoque: {
      valor: Math.round(lista.reduce((s, x) => s + Math.max(x.estoque, 0) * x.custo_medio, 0)),
      itens: lista.filter((x) => x.estoque > 0).sort((x, y) => y.estoque * y.custo_medio - x.estoque * x.custo_medio).slice(0, 5)
        .map((x) => ({ id: x.id, nome: x.nome, unidade: x.unidade, estoque: x.estoque, valor: Math.round(x.estoque * x.custo_medio) })),
      negativos: lista.filter((x) => x.estoque < 0).map((x) => ({ id: x.id, nome: x.nome, unidade: x.unidade, estoque: x.estoque })),
    },
    comecar: {
      precos: lista.some((x) => x.preco_compra > 0),
      clientes: um('SELECT COUNT(*) AS n FROM contatos').n > 0,
      negocios: um('SELECT COUNT(*) AS n FROM negocios').n > 0,
      funcionarios: um('SELECT COUNT(*) AS n FROM funcionarios').n > 0,
      fixas: um('SELECT COUNT(*) AS n FROM contas_fixas').n > 0,
    },
  };
}
