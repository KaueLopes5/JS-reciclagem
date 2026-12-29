// Compra e venda de material: mexe no estoque e no dinheiro de uma vez só.
import { todos, um, rodar, transacao } from './banco.js';
import { Aviso, ler, agora, FORMAS } from './util.js';
import { idCategoria } from './financeiro.js';

const SELECT = `
  SELECT n.*, c.nome AS contato, c.telefone AS contato_telefone,
    (SELECT COALESCE(SUM(valor),0) FROM lancamentos l WHERE l.negocio_id=n.id AND l.pago_em IS NULL) AS em_aberto,
    (SELECT GROUP_CONCAT(m.nome, ', ') FROM negocio_itens i JOIN materiais m ON m.id=i.material_id WHERE i.negocio_id=n.id) AS materiais
  FROM negocios n LEFT JOIN contatos c ON c.id=n.contato_id`;

function conferir(d) {
  const tipo = ler.opcao(d.tipo, 'Tipo', ['compra', 'venda']);
  const data = ler.data(d.data, 'data', { obrigatorio: true });
  const contato = ler.id(d.contato_id, 'cliente');
  if (!Array.isArray(d.itens) || !d.itens.length) throw new Aviso('Coloque pelo menos um material.');
  if (d.itens.length > 100) throw new Aviso('São materiais demais em um registro só.');
  const itens = d.itens.map((i) => {
    const material = um('SELECT id, nome FROM materiais WHERE id=?', ler.id(i.material_id, 'material', { obrigatorio: true }));
    if (!material) throw new Aviso('Material não encontrado.', 404);
    const qtd = ler.numero(i.qtd, `quantidade de ${material.nome}`, { aceitaZero: false });
    const preco = ler.numero(i.preco, `preço de ${material.nome}`);
    return { material_id: material.id, nome: material.nome, qtd, preco, total: Math.round(qtd * preco) };
  });
  const total = itens.reduce((s, i) => s + i.total, 0);
  if (total <= 0) throw new Aviso('O total está zerado. Confira os preços.');

  const situacao = ler.opcao(d.situacao ?? 'pago', 'Pagamento', ['pago', 'parte', 'depois']);
  const forma = d.forma ? ler.opcao(d.forma, 'Forma de pagamento', FORMAS) : '';
  const pago = situacao === 'pago' ? total : situacao === 'parte' ? ler.centavos(d.pago_agora, 'quanto foi pago agora') : 0;
  if (pago > total) throw new Aviso('O valor pago é maior que o total.');
  if (situacao === 'parte' && pago === total) throw new Aviso('Se pagou tudo, escolha "Pago tudo".');
  const vencimento = pago < total ? ler.data(d.vencimento, 'para quando ficou o resto', { obrigatorio: true }) : data;
  return { tipo, data, contato, itens, total, pago, forma, vencimento, obs: ler.texto(d.obs, 'Observação', { max: 1000 }) };
}

function gravarFilhos(id, n) {
  for (const i of n.itens) {
    rodar('INSERT INTO negocio_itens (negocio_id,material_id,qtd,preco,total) VALUES (?,?,?,?,?)', id, i.material_id, i.qtd, i.preco, i.total);
  }
  const nomes = [...new Set(n.itens.map((i) => i.nome))].join(', ');
  const descricao = `${n.tipo === 'compra' ? 'Compra' : 'Venda'}: ${nomes}`.slice(0, 200);
  const lancar = (valor, vencimento, pago_em) =>
    rodar(`INSERT INTO lancamentos (tipo,descricao,categoria_id,valor,vencimento,pago_em,forma,contato_id,negocio_id,criado_em) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      n.tipo === 'compra' ? 'saida' : 'entrada', descricao, idCategoria(n.tipo), valor, vencimento, pago_em, n.forma, n.contato, id, agora());
  if (n.pago > 0) lancar(n.pago, n.data, n.data);
  if (n.pago < n.total) lancar(n.total - n.pago, n.vencimento, null);
}

export const negocios = {
  listar({ de, ate, tipo, contato_id, limite = 300 } = {}) {
    const onde = ['1=1'];
    const p = [];
    if (de) { onde.push('n.data >= ?'); p.push(ler.data(de, 'Data inicial')); }
    if (ate) { onde.push('n.data <= ?'); p.push(ler.data(ate, 'Data final')); }
    if (tipo) { onde.push('n.tipo = ?'); p.push(ler.opcao(tipo, 'Tipo', ['compra', 'venda'])); }
    if (contato_id) { onde.push('n.contato_id = ?'); p.push(ler.id(contato_id, 'cliente')); }
    return todos(`${SELECT} WHERE ${onde.join(' AND ')} ORDER BY n.data DESC, n.id DESC LIMIT ${Math.min(Number(limite) || 300, 5000)}`, ...p);
  },

  ver(id) {
    const n = um(`${SELECT} WHERE n.id = ?`, id);
    if (!n) throw new Aviso('Registro não encontrado.', 404);
    return {
      ...n,
      itens: todos('SELECT i.*, m.nome AS material, m.unidade FROM negocio_itens i JOIN materiais m ON m.id=i.material_id WHERE i.negocio_id=? ORDER BY i.id', id),
      parcelas: todos('SELECT id, valor, vencimento, pago_em, forma FROM lancamentos WHERE negocio_id=? ORDER BY id', id),
    };
  },

  salvar(d, id = null) {
    const n = conferir(d);
    return transacao(() => {
      if (!id) {
        const novo = rodar('INSERT INTO negocios (tipo,data,contato_id,total,obs,criado_em) VALUES (?,?,?,?,?,?)', n.tipo, n.data, n.contato, n.total, n.obs, agora()).id;
        gravarFilhos(novo, n);
        return { id: novo, total: n.total };
      }
      const antigo = negocios.ver(id);
      if (antigo.parcelas.length > 1) throw new Aviso('Este registro foi pago em partes. Para mudar, exclua e lance de novo.');
      rodar('DELETE FROM lancamentos WHERE negocio_id=?', id);
      rodar('DELETE FROM negocio_itens WHERE negocio_id=?', id);
      rodar('UPDATE negocios SET tipo=?,data=?,contato_id=?,total=?,obs=? WHERE id=?', n.tipo, n.data, n.contato, n.total, n.obs, id);
      gravarFilhos(id, n);
      return { id, total: n.total };
    });
  },

  /** Tira também do estoque e do caixa. */
  excluir(id) {
    if (!rodar('DELETE FROM negocios WHERE id=?', id).mudou) throw new Aviso('Registro não encontrado.', 404);
    return { id };
  },
};
