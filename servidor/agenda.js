// Lembretes, caderno e o calendário que junta tudo que tem data.
import { todos, um, rodar, transacao } from './banco.js';
import { Aviso, ler, agora, hoje, somarDias, somarMeses, inicioDoMes, fimDoMes } from './util.js';
import { lancamentos } from './financeiro.js';
import { funcionarios, proximaData } from './funcionarios.js';

const proximaVez = (data, repetir) => {
  const base = data < hoje() ? hoje() : data;
  if (repetir === 'diaria') return somarDias(base, 1);
  if (repetir === 'semanal') {
    let d = somarDias(data, 7);
    while (d <= hoje()) d = somarDias(d, 7);
    return d;
  }
  let k = 1;
  while (somarMeses(data, k) <= hoje()) k++;
  return somarMeses(data, k);
};

export const tarefas = {
  listar: () => ({
    abertas: todos(`SELECT t.*, c.nome AS contato FROM tarefas t LEFT JOIN contatos c ON c.id=t.contato_id WHERE feita_em IS NULL
                    ORDER BY data IS NULL, data, hora IS NULL, hora, importante DESC, t.id`),
    feitas: todos('SELECT * FROM tarefas WHERE feita_em IS NOT NULL ORDER BY feita_em DESC LIMIT 40'),
  }),
  salvar(d, id = null) {
    const repetir = ler.opcao(d.repetir ?? 'nao', 'Repetir', ['nao', 'diaria', 'semanal', 'mensal']);
    const data = ler.data(d.data, 'Data') ?? (repetir !== 'nao' || d.hora ? hoje() : null);
    const v = [ler.texto(d.titulo, 'o que precisa lembrar', { obrigatorio: true, max: 200 }), ler.texto(d.detalhes, 'Detalhes', { max: 2000 }),
      data, ler.hora(d.hora), d.importante ? 1 : 0, repetir, ler.id(d.contato_id, 'cliente')];
    if (id) {
      if (!rodar('UPDATE tarefas SET titulo=?,detalhes=?,data=?,hora=?,importante=?,repetir=?,contato_id=? WHERE id=?', ...v, id).mudou) throw new Aviso('Lembrete não encontrado.', 404);
      return { id };
    }
    return { id: rodar('INSERT INTO tarefas (titulo,detalhes,data,hora,importante,repetir,contato_id,criado_em) VALUES (?,?,?,?,?,?,?,?)', ...v, agora()).id };
  },
  /** O que se repete fica registrado como feito e já aparece na próxima data. */
  concluir(id, feita = true) {
    return transacao(() => {
      const t = um('SELECT * FROM tarefas WHERE id=?', id);
      if (!t) throw new Aviso('Lembrete não encontrado.', 404);
      if (!feita) rodar('UPDATE tarefas SET feita_em=NULL WHERE id=?', id);
      else if (t.feita_em) return { id };
      else if (t.repetir === 'nao') rodar('UPDATE tarefas SET feita_em=? WHERE id=?', agora(), id);
      else {
        const proxima = proximaVez(t.data, t.repetir);
        rodar('INSERT INTO tarefas (titulo,detalhes,data,hora,importante,contato_id,feita_em,criado_em) VALUES (?,?,?,?,?,?,?,?)',
          t.titulo, t.detalhes, t.data, t.hora, t.importante, t.contato_id, agora(), t.criado_em);
        rodar('UPDATE tarefas SET data=? WHERE id=?', proxima, id);
        return { id, proxima };
      }
      return { id };
    });
  },
  excluir: (id) => ({ mudou: rodar('DELETE FROM tarefas WHERE id=?', id).mudou }),
};

export const notas = {
  listar: () => todos('SELECT * FROM notas ORDER BY fixada DESC, mudado_em DESC, id DESC'),
  salvar(d, id = null) {
    const texto = ler.texto(d.texto, 'o texto', { obrigatorio: true, max: 10000 });
    if (id) {
      if (!rodar('UPDATE notas SET texto=?, fixada=?, mudado_em=? WHERE id=?', texto, d.fixada ? 1 : 0, agora(), id).mudou) throw new Aviso('Anotação não encontrada.', 404);
      return { id };
    }
    return { id: rodar('INSERT INTO notas (texto,fixada,criado_em,mudado_em) VALUES (?,?,?,?)', texto, d.fixada ? 1 : 0, agora(), agora()).id };
  },
  excluir: (id) => ({ mudou: rodar('DELETE FROM notas WHERE id=?', id).mudou }),
};

/** Tudo que tem data no mês: lembretes, contas e dias de pagamento. */
export function calendario(mes) {
  const de = inicioDoMes(ler.data(`${mes}-01`, 'Mês', { obrigatorio: true }));
  const ate = fimDoMes(de);
  const itens = [];
  for (const t of todos('SELECT * FROM tarefas WHERE data BETWEEN ? AND ?', de, ate)) {
    itens.push({ tipo: 'tarefa', id: t.id, data: t.data, hora: t.hora, titulo: t.titulo, feito: !!t.feita_em });
  }
  for (const l of lancamentos.listar({ situacao: 'aberto', de, ate })) {
    itens.push({ tipo: l.tipo === 'saida' ? 'pagar' : 'receber', id: l.id, data: l.vencimento, titulo: l.contato && l.negocio_id ? l.contato : l.descricao, valor: l.valor });
  }
  for (const f of funcionarios.listar()) {
    let data = f.proximo_pagamento;
    while (data && data <= ate) {
      if (data >= de) itens.push({ tipo: 'funcionario', id: f.id, data, titulo: `Pagar ${f.nome}` });
      data = proximaData(f, somarDias(data, 1));
    }
  }
  return itens.sort((a, b) => (a.data + (a.hora ?? '99')).localeCompare(b.data + (b.hora ?? '99')));
}
