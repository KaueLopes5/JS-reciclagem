// Resumo de qualquer período e arquivos para abrir no Excel.
import { todos, um } from './banco.js';
import { ler, Aviso, somarDias, diasEntre, inicioDoMes, somarMeses, fimDoMes, dataBr } from './util.js';
import { totais, lancamentos } from './financeiro.js';
import { materiais } from './cadastros.js';

export function relatorio(d) {
  const de = ler.data(d.de, 'data inicial', { obrigatorio: true });
  const ate = ler.data(d.ate, 'data final', { obrigatorio: true });
  if (de > ate) throw new Aviso('A data inicial é depois da final.');
  const dias = diasEntre(de, ate) + 1;
  // Meses inteiros comparam com os meses anteriores; o resto, com a mesma quantidade de dias.
  const mesesInteiros = de === inicioDoMes(de) && ate === fimDoMes(ate) ? (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7)) + 1 : 0;
  const antesDe = mesesInteiros ? somarMeses(de, -mesesInteiros) : somarDias(de, -dias);
  const antesAte = somarDias(de, -1);

  const custo = new Map(todos(
    `SELECT i.material_id AS id, SUM(i.total)*1.0/SUM(i.qtd) AS medio FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id
     WHERE n.tipo='compra' AND n.data <= ? GROUP BY i.material_id`, ate).map((x) => [x.id, x.medio]));
  const movimento = todos(
    `SELECT m.id, m.nome, m.unidade,
       SUM(CASE n.tipo WHEN 'compra' THEN i.qtd ELSE 0 END) AS qtd_comprada, SUM(CASE n.tipo WHEN 'compra' THEN i.total ELSE 0 END) AS total_comprado,
       SUM(CASE n.tipo WHEN 'venda' THEN i.qtd ELSE 0 END) AS qtd_vendida, SUM(CASE n.tipo WHEN 'venda' THEN i.total ELSE 0 END) AS total_vendido
     FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id JOIN materiais m ON m.id=i.material_id
     WHERE n.data BETWEEN ? AND ? GROUP BY m.id ORDER BY total_comprado + total_vendido DESC`, de, ate)
    .map((x) => {
      const medio = custo.get(x.id);
      // Sem nenhuma compra registrada não dá para saber o custo, então não inventa lucro.
      return { ...x, ganho: x.qtd_vendida && medio !== undefined ? Math.round(x.total_vendido - x.qtd_vendida * medio) : null };
    });

  const meses = [];
  for (let m = inicioDoMes(de); m <= ate && meses.length < 24; m = somarMeses(m, 1)) {
    meses.push({ mes: m.slice(0, 7), ...totais(m < de ? de : m, fimDoMes(m) > ate ? ate : fimDoMes(m)) });
  }

  return {
    de, ate, dias,
    total: totais(de, ate),
    antes: { de: antesDe, ate: antesAte, ...totais(antesDe, antesAte) },
    categorias: todos(
      `SELECT l.tipo, COALESCE(c.nome,'Sem categoria') AS nome, SUM(l.valor) AS total, COUNT(*) AS quantos FROM lancamentos l LEFT JOIN categorias c ON c.id=l.categoria_id
       WHERE l.pago_em BETWEEN ? AND ? GROUP BY l.tipo, c.id ORDER BY total DESC`, de, ate),
    materiais: movimento,
    clientes: todos(
      `SELECT COALESCE(c.nome,'Sem nome anotado') AS nome, c.id, COUNT(*) AS vezes,
         SUM(CASE n.tipo WHEN 'compra' THEN n.total ELSE 0 END) AS comprado, SUM(CASE n.tipo WHEN 'venda' THEN n.total ELSE 0 END) AS vendido
       FROM negocios n LEFT JOIN contatos c ON c.id=n.contato_id WHERE n.data BETWEEN ? AND ? GROUP BY n.contato_id ORDER BY comprado+vendido DESC LIMIT 50`, de, ate),
    funcionarios: todos(
      `SELECT f.nome, SUM(l.valor) AS total FROM lancamentos l
         LEFT JOIN pagamentos p ON p.id=l.pagamento_id LEFT JOIN eventos e ON e.id=l.evento_id
         JOIN funcionarios f ON f.id = COALESCE(p.funcionario_id, e.funcionario_id)
       WHERE l.pago_em BETWEEN ? AND ? GROUP BY f.id ORDER BY total DESC`, de, ate),
    meses,
    negocios: um("SELECT COUNT(*) AS n FROM negocios WHERE data BETWEEN ? AND ?", de, ate).n,
  };
}

// O Excel brasileiro separa por ponto e vírgula. Texto que começa com = + - @ viraria fórmula, então ganha um apóstrofo.
const celula = (v) => {
  if (typeof v === 'number') return String(v).replace('.', ',');
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const montarCsv = (titulos, linhas) => `\ufeff${[titulos, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`;

export const exportar = {
  dinheiro: (f) => montarCsv(['Data', 'Tipo', 'Descrição', 'Categoria', 'Cliente', 'Forma', 'Valor'],
    lancamentos.listar({ ...f, limite: 20000 }).map((l) => [
      dataBr(l.pago_em ?? l.vencimento), l.tipo === 'entrada' ? 'Entrada' : 'Saída', l.descricao, l.categoria, l.contato, l.forma, (l.tipo === 'entrada' ? 1 : -1) * l.valor / 100])),
  negocios: ({ de = '1990-01-01', ate = '2200-12-31' }) => montarCsv(['Data', 'Tipo', 'Cliente', 'Material', 'Quantidade', 'Unidade', 'Preço', 'Total', 'Observação'],
    todos(`SELECT n.*, c.nome AS contato, m.nome AS material, m.unidade, i.qtd, i.preco, i.total AS ti FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id
           JOIN materiais m ON m.id=i.material_id LEFT JOIN contatos c ON c.id=n.contato_id WHERE n.data BETWEEN ? AND ? ORDER BY n.data, n.id`,
      ler.data(de, 'Data inicial'), ler.data(ate, 'Data final'))
      .map((x) => [dataBr(x.data), x.tipo === 'compra' ? 'Compra' : 'Venda', x.contato, x.material, x.qtd, x.unidade, x.preco / 100, x.ti / 100, x.obs])),
  estoque: () => montarCsv(['Material', 'Unidade', 'No pátio', 'Preço que paga', 'Preço que vende', 'Custo médio'],
    materiais.listar().map((m) => [m.nome, m.unidade, m.estoque, m.preco_compra / 100, m.preco_venda / 100, Math.round(m.custo_medio) / 100])),
};
