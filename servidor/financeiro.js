// Dinheiro que entra e sai, contas a pagar e a receber, e contas que se repetem todo mês.
import { todos, um, rodar, transacao, lerConfig } from './banco.js';
import { Aviso, ler, agora, hoje, noMes, somarMeses, FORMAS } from './util.js';

export const idCategoria = (chave) => um('SELECT id FROM categorias WHERE chave = ?', chave)?.id ?? null;

const SELECT = `
  SELECT l.*, c.nome AS categoria, k.nome AS contato, k.telefone AS contato_telefone
  FROM lancamentos l LEFT JOIN categorias c ON c.id = l.categoria_id LEFT JOIN contatos k ON k.id = l.contato_id`;

/** Dinheiro que existe agora: o que tinha no começo, mais o que entrou, menos o que saiu. */
export const emCaixa = () => {
  const s = um("SELECT COALESCE(SUM(CASE tipo WHEN 'entrada' THEN valor ELSE -valor END),0) AS s FROM lancamentos WHERE pago_em IS NOT NULL").s;
  return Number(lerConfig('saldo_inicial', '0')) + s;
};

/** O que entrou e saiu de verdade entre duas datas (só o que já foi pago). */
export const totais = (de, ate) => {
  const r = um(
    `SELECT COALESCE(SUM(CASE tipo WHEN 'entrada' THEN valor END),0) AS entrou, COALESCE(SUM(CASE tipo WHEN 'saida' THEN valor END),0) AS saiu
     FROM lancamentos WHERE pago_em BETWEEN ? AND ?`, de, ate);
  return { entrou: r.entrou, saiu: r.saiu, sobrou: r.entrou - r.saiu };
};

const veioDeOutraTela = (l) => {
  if (l.negocio_id) return 'uma compra ou venda. Mude por Compra e venda';
  if (l.pagamento_id) return 'um pagamento de funcionário. Mude por Funcionários';
  if (l.evento_id) return 'um vale. Mude por Funcionários';
  return null;
};

export const lancamentos = {
  /** situacao: 'pago' filtra pela data em que o dinheiro andou; 'aberto' mostra tudo que falta pagar ou receber. */
  listar({ de, ate, tipo, situacao = 'pago', categoria_id, contato_id, busca, limite = 500 } = {}) {
    fixas.gerar();
    const onde = [];
    const p = [];
    if (situacao === 'aberto') onde.push('l.pago_em IS NULL');
    else onde.push('l.pago_em IS NOT NULL');
    const campo = situacao === 'aberto' ? 'l.vencimento' : 'l.pago_em';
    if (de) { onde.push(`${campo} >= ?`); p.push(ler.data(de, 'Data inicial')); }
    if (ate) { onde.push(`${campo} <= ?`); p.push(ler.data(ate, 'Data final')); }
    if (tipo) { onde.push('l.tipo = ?'); p.push(ler.opcao(tipo, 'Tipo', ['entrada', 'saida'])); }
    if (categoria_id) { onde.push('l.categoria_id = ?'); p.push(ler.id(categoria_id, 'categoria')); }
    if (contato_id) { onde.push('l.contato_id = ?'); p.push(ler.id(contato_id, 'cliente')); }
    if (busca) {
      onde.push("(l.descricao LIKE ? ESCAPE '\\' OR k.nome LIKE ? ESCAPE '\\' OR l.obs LIKE ? ESCAPE '\\')");
      const b = `%${String(busca).replace(/[\\%_]/g, '\\$&')}%`;
      p.push(b, b, b);
    }
    const max = Math.min(Number(limite) || 500, 20000);
    return todos(`${SELECT} WHERE ${onde.join(' AND ')} ORDER BY ${campo} ${situacao === 'aberto' ? 'ASC' : 'DESC'}, l.id DESC LIMIT ${max}`, ...p);
  },

  ver(id) {
    const l = um(`${SELECT} WHERE l.id = ?`, id);
    if (!l) throw new Aviso('Lançamento não encontrado.', 404);
    return l;
  },

  salvar(d, id = null) {
    const tipo = ler.opcao(d.tipo, 'Tipo', ['entrada', 'saida']);
    const descricao = ler.texto(d.descricao, 'descrição', { obrigatorio: true, max: 200 });
    const valor = ler.centavos(d.valor, 'valor');
    const pago_em = ler.data(d.pago_em, 'Data do pagamento');
    const vencimento = ler.data(d.vencimento, 'Vencimento') ?? pago_em ?? hoje();
    const forma = d.forma ? ler.opcao(d.forma, 'Forma de pagamento', FORMAS) : '';
    let categoria = ler.id(d.categoria_id, 'categoria');
    if (categoria && um('SELECT tipo FROM categorias WHERE id=?', categoria)?.tipo !== tipo) throw new Aviso('Essa categoria não combina com o tipo.');
    categoria ??= idCategoria(tipo === 'entrada' ? 'outra_entrada' : 'outra_saida');
    const v = [tipo, descricao, categoria, valor, vencimento, pago_em, forma, ler.id(d.contato_id, 'cliente'), ler.texto(d.obs, 'Observação', { max: 1000 })];
    if (id) {
      const origem = veioDeOutraTela(lancamentos.ver(id));
      if (origem) throw new Aviso(`Este lançamento veio de ${origem}.`);
      rodar('UPDATE lancamentos SET tipo=?,descricao=?,categoria_id=?,valor=?,vencimento=?,pago_em=?,forma=?,contato_id=?,obs=? WHERE id=?', ...v, id);
      return { id };
    }
    return { id: rodar('INSERT INTO lancamentos (tipo,descricao,categoria_id,valor,vencimento,pago_em,forma,contato_id,obs,criado_em) VALUES (?,?,?,?,?,?,?,?,?,?)', ...v, agora()).id };
  },

  /**
   * Marca como pago ou recebido. Se o valor veio menor, o resto continua em aberto,
   * a não ser que a pessoa diga que a conta era esse valor mesmo (luz e água mudam todo mês).
   */
  pagar(id, d = {}) {
    return transacao(() => {
      const l = lancamentos.ver(id);
      if (l.pago_em) throw new Aviso('Isso já estava marcado como pago.');
      const data = ler.data(d.data, 'Data') ?? hoje();
      const forma = d.forma ? ler.opcao(d.forma, 'Forma de pagamento', FORMAS) : l.forma;
      const valor = ler.centavos(d.valor ?? l.valor, 'valor');
      if (l.negocio_id && valor > l.valor) throw new Aviso('O valor é maior do que falta nessa compra ou venda. Lance a diferença separada.');
      rodar('UPDATE lancamentos SET pago_em=?, forma=?, valor=? WHERE id=?', data, forma, valor, id);
      const falta = valor < l.valor && (l.negocio_id || !d.valor_certo) ? l.valor - valor : 0;
      if (falta) {
        rodar(`INSERT INTO lancamentos (tipo,descricao,categoria_id,valor,vencimento,forma,contato_id,negocio_id,fixa_id,obs,criado_em)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          l.tipo, l.descricao, l.categoria_id, falta, l.vencimento, l.forma, l.contato_id, l.negocio_id, l.fixa_id, l.obs, agora());
      }
      return { id, falta };
    });
  },

  reabrir(id) {
    const l = lancamentos.ver(id);
    if (l.pagamento_id || l.evento_id) throw new Aviso(`Este lançamento veio de ${veioDeOutraTela(l)}.`);
    rodar('UPDATE lancamentos SET pago_em = NULL WHERE id = ?', id);
    return { id };
  },

  excluir(id) {
    const origem = veioDeOutraTela(lancamentos.ver(id));
    if (origem) throw new Aviso(`Este lançamento veio de ${origem}.`);
    rodar('DELETE FROM lancamentos WHERE id = ?', id);
    return { id };
  },
};

export const categorias = {
  listar: () => todos('SELECT * FROM categorias WHERE ativo = 1 ORDER BY tipo, id'),
  salvar(d) {
    const nome = ler.texto(d.nome, 'nome', { obrigatorio: true, max: 60 });
    const tipo = ler.opcao(d.tipo, 'Tipo', ['entrada', 'saida']);
    const igual = um('SELECT id FROM categorias WHERE nome = ? COLLATE NOCASE AND tipo = ?', nome, tipo);
    if (igual) {
      rodar('UPDATE categorias SET ativo = 1 WHERE id = ?', igual.id);
      return igual;
    }
    return { id: rodar('INSERT INTO categorias (nome,tipo) VALUES (?,?)', nome, tipo).id };
  },
  excluir(id) {
    const c = um('SELECT * FROM categorias WHERE id = ?', id);
    if (!c) throw new Aviso('Categoria não encontrada.', 404);
    if (['venda', 'compra', 'funcionarios', 'outra_entrada', 'outra_saida'].includes(c.chave)) throw new Aviso('Essa categoria o sistema precisa usar.');
    rodar('UPDATE categorias SET ativo = 0 WHERE id = ?', id);
    return { id };
  },
};

// ---------- Contas que se repetem todo mês (aluguel, luz, internet) ----------

export const fixas = {
  listar: () => todos(`SELECT f.*, c.nome AS categoria, k.nome AS contato FROM contas_fixas f LEFT JOIN categorias c ON c.id=f.categoria_id
                       LEFT JOIN contatos k ON k.id=f.contato_id WHERE f.ativo=1 ORDER BY f.dia`),

  salvar(d, id = null) {
    const tipo = ler.opcao(d.tipo ?? 'saida', 'Tipo', ['entrada', 'saida']);
    const descricao = ler.texto(d.descricao, 'descrição', { obrigatorio: true, max: 200 });
    const valor = ler.centavos(d.valor, 'valor');
    const primeiro = ler.data(d.primeiro, 'primeiro vencimento', { obrigatorio: !id });
    const categoria = ler.id(d.categoria_id, 'categoria') ?? idCategoria(tipo === 'entrada' ? 'outra_entrada' : 'outra_saida');
    const contato = ler.id(d.contato_id, 'cliente');
    return transacao(() => {
      if (id) {
        const f = um('SELECT * FROM contas_fixas WHERE id=? AND ativo=1', id);
        if (!f) throw new Aviso('Conta não encontrada.', 404);
        const dia = primeiro ? Number(primeiro.slice(8)) : f.dia;
        rodar('UPDATE contas_fixas SET tipo=?,descricao=?,valor=?,categoria_id=?,contato_id=?,dia=? WHERE id=?', tipo, descricao, valor, categoria, contato, dia, id);
        // O que ainda não venceu acompanha a mudança; o que já passou fica como estava.
        for (const l of todos('SELECT id, vencimento FROM lancamentos WHERE fixa_id=? AND pago_em IS NULL AND vencimento >= ?', id, hoje())) {
          const [a, m] = l.vencimento.split('-').map(Number);
          rodar('UPDATE lancamentos SET tipo=?,descricao=?,valor=?,categoria_id=?,contato_id=?,vencimento=? WHERE id=?', tipo, descricao, valor, categoria, contato, noMes(a, m, dia), l.id);
        }
        return { id };
      }
      const novo = rodar('INSERT INTO contas_fixas (tipo,descricao,categoria_id,contato_id,valor,dia,inicio) VALUES (?,?,?,?,?,?,?)',
        tipo, descricao, categoria, contato, valor, Number(primeiro.slice(8)), primeiro.slice(0, 7)).id;
      fixas.gerar();
      return { id: novo };
    });
  },

  excluir(id) {
    return transacao(() => {
      rodar('DELETE FROM lancamentos WHERE fixa_id=? AND pago_em IS NULL AND vencimento >= ?', id, hoje());
      rodar('UPDATE contas_fixas SET ativo=0 WHERE id=?', id);
      return { id };
    });
  },

  /** Cria as contas deste mês e do próximo. Se uma for apagada, não volta. */
  gerar() {
    const ativas = todos('SELECT * FROM contas_fixas WHERE ativo=1');
    if (!ativas.length) return;
    transacao(() => {
      const proximoMes = somarMeses(hoje(), 1, 1).slice(0, 7);
      for (const f of ativas) {
        const ultima = um('SELECT MAX(mes) AS m FROM fixas_geradas WHERE fixa_id=?', f.id).m;
        let mes = ultima ? somarMeses(`${ultima}-01`, 1).slice(0, 7) : f.inicio;
        while (mes <= proximoMes) {
          const [a, m] = mes.split('-').map(Number);
          rodar('INSERT INTO fixas_geradas (fixa_id, mes) VALUES (?,?)', f.id, mes);
          rodar('INSERT INTO lancamentos (tipo,descricao,categoria_id,valor,vencimento,contato_id,fixa_id,criado_em) VALUES (?,?,?,?,?,?,?,?)',
            f.tipo, f.descricao, f.categoria_id, f.valor, noMes(a, m, f.dia), f.contato_id, f.id, agora());
          mes = somarMeses(`${mes}-01`, 1).slice(0, 7);
        }
      }
    });
  },
};
