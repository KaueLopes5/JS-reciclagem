// Clientes, materiais, preços combinados e estoque.
import { todos, um, rodar, transacao } from './banco.js';
import { Aviso, ler, agora, hoje, semAcento } from './util.js';

const mesmaCoisa = (a, b) => semAcento(a).trim() === semAcento(b).trim();
const avisarRepetido = (lista, nome, id, oque) => {
  if (lista.some((x) => x.id !== id && mesmaCoisa(x.nome, nome))) throw new Aviso(`Já existe ${oque} com o nome "${nome}".`);
};

// ---------- Clientes (quem vende material para a JS e quem compra dela) ----------

export const contatos = {
  listar: () =>
    todos(`
      SELECT c.*,
        (SELECT COUNT(*) FROM negocios n WHERE n.contato_id = c.id) AS negocios,
        (SELECT MAX(data) FROM negocios n WHERE n.contato_id = c.id) AS ultimo,
        (SELECT COUNT(*) FROM precos_especiais p WHERE p.contato_id = c.id) AS especiais,
        (SELECT COALESCE(SUM(valor),0) FROM lancamentos l WHERE l.contato_id = c.id AND l.pago_em IS NULL AND l.tipo='entrada') AS me_deve,
        (SELECT COALESCE(SUM(valor),0) FROM lancamentos l WHERE l.contato_id = c.id AND l.pago_em IS NULL AND l.tipo='saida') AS eu_devo
      FROM contatos c WHERE c.ativo = 1 ORDER BY c.nome COLLATE NOCASE`),

  ver(id) {
    const c = um('SELECT * FROM contatos WHERE id = ?', id);
    if (!c) throw new Aviso('Cliente não encontrado.', 404);
    return {
      ...c,
      precos: precos.doContato(id),
      negocios: todos(
        `SELECT n.*, (SELECT GROUP_CONCAT(m.nome, ', ') FROM negocio_itens i JOIN materiais m ON m.id = i.material_id WHERE i.negocio_id = n.id) AS materiais
         FROM negocios n WHERE n.contato_id = ? ORDER BY n.data DESC, n.id DESC LIMIT 30`, id),
      pendentes: todos('SELECT * FROM lancamentos WHERE contato_id = ? AND pago_em IS NULL ORDER BY vencimento', id),
      total_comprado: um("SELECT COALESCE(SUM(total),0) AS t FROM negocios WHERE contato_id = ? AND tipo='compra'", id).t,
      total_vendido: um("SELECT COALESCE(SUM(total),0) AS t FROM negocios WHERE contato_id = ? AND tipo='venda'", id).t,
    };
  },

  salvar(d, id = null) {
    const nome = ler.texto(d.nome, 'nome', { obrigatorio: true, max: 120 });
    const tipo = ler.opcao(d.tipo ?? 'fornecedor', 'Tipo', ['fornecedor', 'comprador', 'ambos']);
    const v = [nome, tipo, ler.texto(d.telefone, 'Telefone', { max: 40 }), ler.texto(d.endereco, 'Endereço'),
      ler.texto(d.documento, 'CPF ou CNPJ', { max: 30 }), ler.texto(d.obs, 'Observação', { max: 1000 })];
    avisarRepetido(todos('SELECT id, nome FROM contatos WHERE ativo = 1'), nome, id, 'um cliente');
    if (id) {
      const r = rodar('UPDATE contatos SET nome=?, tipo=?, telefone=?, endereco=?, documento=?, obs=? WHERE id=?', ...v, id);
      if (!r.mudou) throw new Aviso('Cliente não encontrado.', 404);
      return { id };
    }
    return { id: rodar('INSERT INTO contatos (nome,tipo,telefone,endereco,documento,obs,criado_em) VALUES (?,?,?,?,?,?,?)', ...v, agora()).id };
  },

  /** Com histórico, só sai da lista; o que já foi negociado continua nos relatórios. */
  excluir(id) {
    const usos = um(
      `SELECT (SELECT COUNT(*) FROM negocios WHERE contato_id=?1) + (SELECT COUNT(*) FROM lancamentos WHERE contato_id=?1)
            + (SELECT COUNT(*) FROM contas_fixas WHERE contato_id=?1) AS n`, id).n;
    if (usos) rodar('UPDATE contatos SET ativo = 0 WHERE id = ?', id);
    else rodar('DELETE FROM contatos WHERE id = ?', id);
    return { guardado: usos > 0 };
  },
};

// ---------- Materiais e estoque ----------

const SQL_MATERIAIS = `
  SELECT m.*,
    COALESCE(c.qtd,0) AS comprado, COALESCE(c.total,0) AS total_comprado,
    COALESCE(v.qtd,0) AS vendido, COALESCE(v.total,0) AS total_vendido,
    ROUND(COALESCE(c.qtd,0) - COALESCE(v.qtd,0) + COALESCE(a.qtd,0), 3) AS estoque,
    CASE WHEN COALESCE(c.qtd,0) > 0 THEN c.total / c.qtd ELSE m.preco_compra END AS custo_medio
  FROM materiais m
  LEFT JOIN (SELECT i.material_id, SUM(i.qtd) qtd, SUM(i.total) total FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id
             WHERE n.tipo='compra' GROUP BY i.material_id) c ON c.material_id = m.id
  LEFT JOIN (SELECT i.material_id, SUM(i.qtd) qtd, SUM(i.total) total FROM negocio_itens i JOIN negocios n ON n.id=i.negocio_id
             WHERE n.tipo='venda' GROUP BY i.material_id) v ON v.material_id = m.id
  LEFT JOIN (SELECT material_id, SUM(qtd) qtd FROM estoque_ajustes GROUP BY material_id) a ON a.material_id = m.id`;

export const UNIDADES = ['kg', 'tonelada', 'unidade', 'litro', 'saco'];

export const materiais = {
  listar: () => todos(`${SQL_MATERIAIS} WHERE m.ativo = 1 ORDER BY m.nome COLLATE NOCASE`),

  ver(id) {
    const m = um(`${SQL_MATERIAIS} WHERE m.id = ?`, id);
    if (!m) throw new Aviso('Material não encontrado.', 404);
    return {
      ...m,
      especiais: todos(
        `SELECT p.*, c.nome AS contato FROM precos_especiais p JOIN contatos c ON c.id = p.contato_id
         WHERE p.material_id = ? AND c.ativo = 1 ORDER BY p.operacao, c.nome COLLATE NOCASE`, id),
      movimentos: todos(
        `SELECT n.data, n.tipo, i.qtd, i.preco, i.total, c.nome AS contato, n.id AS negocio_id, '' AS motivo
           FROM negocio_itens i JOIN negocios n ON n.id = i.negocio_id LEFT JOIN contatos c ON c.id = n.contato_id WHERE i.material_id = ?1
         UNION ALL
         SELECT data, 'ajuste', qtd, 0, 0, NULL, NULL, motivo FROM estoque_ajustes WHERE material_id = ?1
         ORDER BY 1 DESC LIMIT 40`, id),
    };
  },

  salvar(d, id = null) {
    const nome = ler.texto(d.nome, 'nome', { obrigatorio: true, max: 120 });
    const v = [nome, ler.opcao(d.unidade ?? 'kg', 'Unidade', UNIDADES),
      ler.numero(d.preco_compra ?? 0, 'preço que paga'), ler.numero(d.preco_venda ?? 0, 'preço que vende'),
      ler.texto(d.obs, 'Observação', { max: 1000 })];
    avisarRepetido(todos('SELECT id, nome FROM materiais WHERE ativo = 1'), nome, id, 'um material');
    if (id) {
      const r = rodar('UPDATE materiais SET nome=?, unidade=?, preco_compra=?, preco_venda=?, obs=? WHERE id=?', ...v, id);
      if (!r.mudou) throw new Aviso('Material não encontrado.', 404);
      return { id };
    }
    return { id: rodar('INSERT INTO materiais (nome,unidade,preco_compra,preco_venda,obs) VALUES (?,?,?,?,?)', ...v).id };
  },

  excluir(id) {
    const usos = um('SELECT COUNT(*) AS n FROM negocio_itens WHERE material_id = ?', id).n;
    if (usos) rodar('UPDATE materiais SET ativo = 0 WHERE id = ?', id);
    else rodar('DELETE FROM materiais WHERE id = ?', id);
    return { guardado: usos > 0 };
  },

  /** Informa quanto tem de verdade no pátio; o sistema calcula a diferença. */
  contar(id, d) {
    const m = um(`${SQL_MATERIAIS} WHERE m.id = ?`, id);
    if (!m) throw new Aviso('Material não encontrado.', 404);
    const real = ler.numero(d.qtd, 'quantidade no pátio');
    const diferenca = Math.round((real - m.estoque) * 1000) / 1000;
    if (diferenca !== 0) {
      rodar('INSERT INTO estoque_ajustes (material_id,data,qtd,motivo) VALUES (?,?,?,?)', id, hoje(), diferenca,
        ler.texto(d.motivo, 'Motivo', { max: 200 }) || 'Contagem do pátio');
    }
    return { diferenca, estoque: real };
  },
};

// ---------- Preços ----------

export const precos = {
  /** Preço combinado com o cliente; se não tiver, vale o normal. */
  valer(contatoId, materialId, operacao) {
    const especial = contatoId
      ? um('SELECT preco FROM precos_especiais WHERE contato_id=? AND material_id=? AND operacao=?', contatoId, materialId, operacao)
      : null;
    if (especial) return { preco: especial.preco, especial: true };
    const m = um('SELECT preco_compra, preco_venda FROM materiais WHERE id = ?', materialId);
    return { preco: m ? (operacao === 'compra' ? m.preco_compra : m.preco_venda) : 0, especial: false };
  },

  todos: () => todos('SELECT contato_id, material_id, operacao, preco FROM precos_especiais'),

  doContato: (id) =>
    todos(`SELECT p.id, p.material_id, p.operacao, p.preco, m.nome AS material, m.unidade,
             CASE p.operacao WHEN 'compra' THEN m.preco_compra ELSE m.preco_venda END AS normal
           FROM precos_especiais p JOIN materiais m ON m.id = p.material_id
           WHERE p.contato_id = ? AND m.ativo = 1 ORDER BY m.nome COLLATE NOCASE`, id),

  /**
   * Vários preços de uma vez (falando ou lendo uma foto). Sem cliente, muda o preço normal.
   * Cliente e material que ainda não existem são cadastrados junto; se algo der errado, nada é gravado.
   */
  lote(d) {
    const operacao = ler.opcao(d.operacao, 'Operação', ['compra', 'venda']);
    if (!Array.isArray(d.itens) || !d.itens.length || d.itens.length > 300) throw new Aviso('Coloque pelo menos um preço.');
    return transacao(() => {
      let contato = ler.id(d.contato_id, 'cliente');
      // O mesmo cliente pode ter acabado de ser cadastrado.
      if (!contato && d.contato_novo) contato = todos('SELECT id, nome FROM contatos WHERE ativo=1').find((c) => mesmaCoisa(c.nome, d.contato_novo.nome ?? ''))?.id ?? null;
      if (!contato && d.contato_novo) contato = contatos.salvar({ tipo: operacao === 'compra' ? 'fornecedor' : 'comprador', ...d.contato_novo }).id;
      for (const i of d.itens) {
        const preco = ler.numero(i.preco, `preço de ${i.nome || 'material'}`, { aceitaZero: false });
        const coluna = operacao === 'compra' ? 'preco_compra' : 'preco_venda';
        const material = ler.id(i.material_id, 'material') ?? materiais.salvar({ nome: i.nome, unidade: i.unidade ?? 'kg', [coluna]: contato ? 0 : preco }).id;
        if (contato) precos.combinar({ contato_id: contato, material_id: material, operacao, preco });
        else if (!rodar(`UPDATE materiais SET ${coluna}=? WHERE id=?`, preco, material).mudou) throw new Aviso('Material não encontrado.', 404);
      }
      return { contato_id: contato, quantos: d.itens.length };
    });
  },

  /** preco null apaga o combinado e volta para o normal. */
  combinar(d) {
    const contato = ler.id(d.contato_id, 'cliente', { obrigatorio: true });
    const material = ler.id(d.material_id, 'material', { obrigatorio: true });
    const operacao = ler.opcao(d.operacao, 'Operação', ['compra', 'venda']);
    if (!um('SELECT 1 AS ok FROM contatos WHERE id=?', contato) || !um('SELECT 1 AS ok FROM materiais WHERE id=?', material)) {
      throw new Aviso('Cliente ou material não encontrado.', 404);
    }
    if (d.preco === null || d.preco === '') {
      rodar('DELETE FROM precos_especiais WHERE contato_id=? AND material_id=? AND operacao=?', contato, material, operacao);
      return { especial: false };
    }
    const preco = ler.numero(d.preco, 'preço combinado', { aceitaZero: false });
    rodar(`INSERT INTO precos_especiais (contato_id,material_id,operacao,preco) VALUES (?,?,?,?)
           ON CONFLICT(contato_id,material_id,operacao) DO UPDATE SET preco = excluded.preco`, contato, material, operacao, preco);
    return { especial: true };
  },
};

export const MATERIAIS_COMUNS = [
  ['Papelão', 'kg'], ['Papel branco', 'kg'], ['Plástico PET', 'kg'], ['Plástico duro (PEAD)', 'kg'],
  ['Alumínio (latinha)', 'kg'], ['Alumínio (perfil e panela)', 'kg'], ['Cobre', 'kg'], ['Latão / Metal', 'kg'],
  ['Ferro / Sucata', 'kg'], ['Inox', 'kg'], ['Bateria', 'kg'], ['Vidro', 'kg'],
];

export const criarMateriaisComuns = () =>
  transacao(() => MATERIAIS_COMUNS.forEach(([nome, un]) => {
    const existe = todos('SELECT nome FROM materiais').some((m) => mesmaCoisa(m.nome, nome));
    if (!existe) rodar('INSERT INTO materiais (nome, unidade) VALUES (?,?)', nome, un);
  }));
