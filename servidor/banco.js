// Banco de dados em um arquivo só (SQLite que já vem no Node, sem instalar nada).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

let db = null;
let caminhoAtual = null;
let dentroDeTransacao = false;
const preparados = new Map();

// Cada item leva o banco de uma versão para a próxima. Nunca mudar um que já foi usado: criar outro.
const VERSOES = [
  `
  CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);

  CREATE TABLE usuario (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    nome TEXT NOT NULL, senha TEXT NOT NULL, sal TEXT NOT NULL
  );
  CREATE TABLE sessoes (chave TEXT PRIMARY KEY, expira INTEGER NOT NULL);

  CREATE TABLE contatos (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'fornecedor' CHECK (tipo IN ('fornecedor','comprador','ambos')),
    telefone TEXT NOT NULL DEFAULT '', endereco TEXT NOT NULL DEFAULT '',
    documento TEXT NOT NULL DEFAULT '', obs TEXT NOT NULL DEFAULT '',
    ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL
  );

  CREATE TABLE materiais (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL, unidade TEXT NOT NULL DEFAULT 'kg',
    preco_compra REAL NOT NULL DEFAULT 0, preco_venda REAL NOT NULL DEFAULT 0,
    obs TEXT NOT NULL DEFAULT '', ativo INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE precos_especiais (
    id INTEGER PRIMARY KEY,
    contato_id INTEGER NOT NULL REFERENCES contatos(id) ON DELETE CASCADE,
    material_id INTEGER NOT NULL REFERENCES materiais(id) ON DELETE CASCADE,
    operacao TEXT NOT NULL CHECK (operacao IN ('compra','venda')),
    preco REAL NOT NULL,
    UNIQUE (contato_id, material_id, operacao)
  );

  CREATE TABLE negocios (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL CHECK (tipo IN ('compra','venda')),
    data TEXT NOT NULL,
    contato_id INTEGER REFERENCES contatos(id),
    total INTEGER NOT NULL, obs TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL
  );
  CREATE INDEX negocios_data ON negocios(data);

  CREATE TABLE negocio_itens (
    id INTEGER PRIMARY KEY,
    negocio_id INTEGER NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
    material_id INTEGER NOT NULL REFERENCES materiais(id),
    qtd REAL NOT NULL, preco REAL NOT NULL, total INTEGER NOT NULL
  );
  CREATE INDEX itens_negocio ON negocio_itens(negocio_id);
  CREATE INDEX itens_material ON negocio_itens(material_id);

  CREATE TABLE estoque_ajustes (
    id INTEGER PRIMARY KEY,
    material_id INTEGER NOT NULL REFERENCES materiais(id) ON DELETE CASCADE,
    data TEXT NOT NULL, qtd REAL NOT NULL, motivo TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE categorias (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL, tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida')),
    chave TEXT UNIQUE, ativo INTEGER NOT NULL DEFAULT 1,
    UNIQUE (nome, tipo)
  );

  CREATE TABLE contas_fixas (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida')),
    descricao TEXT NOT NULL,
    categoria_id INTEGER REFERENCES categorias(id),
    contato_id INTEGER REFERENCES contatos(id),
    valor INTEGER NOT NULL, dia INTEGER NOT NULL, inicio TEXT NOT NULL,
    ativo INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE fixas_geradas (
    fixa_id INTEGER NOT NULL REFERENCES contas_fixas(id) ON DELETE CASCADE,
    mes TEXT NOT NULL, PRIMARY KEY (fixa_id, mes)
  );

  CREATE TABLE funcionarios (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL, funcao TEXT NOT NULL DEFAULT '',
    telefone TEXT NOT NULL DEFAULT '', documento TEXT NOT NULL DEFAULT '', pix TEXT NOT NULL DEFAULT '',
    tipo_pagamento TEXT NOT NULL CHECK (tipo_pagamento IN ('mensal','quinzenal','semanal','diaria')),
    valor INTEGER NOT NULL, dia INTEGER NOT NULL DEFAULT 5,
    admissao TEXT, obs TEXT NOT NULL DEFAULT '',
    ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL
  );
  CREATE TABLE pagamentos (
    id INTEGER PRIMARY KEY,
    funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
    data TEXT NOT NULL, refere_a TEXT,
    base INTEGER NOT NULL, extras INTEGER NOT NULL, descontos INTEGER NOT NULL, vales INTEGER NOT NULL,
    total INTEGER NOT NULL, forma TEXT NOT NULL, obs TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL
  );
  CREATE TABLE eventos (
    id INTEGER PRIMARY KEY,
    funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
    data TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('vale','diaria','extra','desconto','falta')),
    qtd REAL NOT NULL DEFAULT 1, valor INTEGER NOT NULL DEFAULT 0,
    obs TEXT NOT NULL DEFAULT '',
    pagamento_id INTEGER REFERENCES pagamentos(id) ON DELETE SET NULL
  );
  CREATE INDEX eventos_funcionario ON eventos(funcionario_id, pagamento_id);

  CREATE TABLE lancamentos (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida')),
    descricao TEXT NOT NULL,
    categoria_id INTEGER REFERENCES categorias(id),
    valor INTEGER NOT NULL CHECK (valor > 0),
    vencimento TEXT NOT NULL,
    pago_em TEXT,
    forma TEXT NOT NULL DEFAULT '',
    contato_id INTEGER REFERENCES contatos(id),
    negocio_id INTEGER REFERENCES negocios(id) ON DELETE CASCADE,
    pagamento_id INTEGER REFERENCES pagamentos(id) ON DELETE CASCADE,
    evento_id INTEGER REFERENCES eventos(id) ON DELETE CASCADE,
    fixa_id INTEGER REFERENCES contas_fixas(id) ON DELETE SET NULL,
    obs TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL
  );
  CREATE INDEX lanc_pago ON lancamentos(pago_em);
  CREATE INDEX lanc_vencimento ON lancamentos(vencimento);

  CREATE TABLE tarefas (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL, detalhes TEXT NOT NULL DEFAULT '',
    data TEXT, hora TEXT,
    importante INTEGER NOT NULL DEFAULT 0,
    repetir TEXT NOT NULL DEFAULT 'nao' CHECK (repetir IN ('nao','diaria','semanal','mensal')),
    contato_id INTEGER REFERENCES contatos(id) ON DELETE SET NULL,
    feita_em TEXT, criado_em TEXT NOT NULL
  );
  CREATE TABLE notas (
    id INTEGER PRIMARY KEY, texto TEXT NOT NULL,
    fixada INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL, mudado_em TEXT NOT NULL
  );
  CREATE TABLE mensagens (
    id INTEGER PRIMARY KEY, papel TEXT NOT NULL CHECK (papel IN ('user','assistant')),
    texto TEXT NOT NULL, fatos TEXT NOT NULL DEFAULT '[]', criado_em TEXT NOT NULL
  );

  INSERT INTO categorias (nome, tipo, chave) VALUES
    ('Venda de material','entrada','venda'),
    ('Frete e coleta','entrada',NULL),
    ('Outras entradas','entrada','outra_entrada'),
    ('Compra de material','saida','compra'),
    ('Funcionários','saida','funcionarios'),
    ('Combustível','saida','combustivel'),
    ('Manutenção do caminhão','saida','manutencao'),
    ('Aluguel','saida','aluguel'),
    ('Luz','saida','luz'),
    ('Água','saida','agua'),
    ('Internet e telefone','saida','internet'),
    ('Impostos e contador','saida','impostos'),
    ('Ferramentas e equipamentos','saida','ferramentas'),
    ('Alimentação','saida','alimentacao'),
    ('Retirada para casa','saida','retirada'),
    ('Outras saídas','saida','outra_saida');
  `,
];

export const VERSAO_DO_BANCO = VERSOES.length;

export function abrir(caminho) {
  if (db) fechar();
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  db = new DatabaseSync(caminho);
  caminhoAtual = caminho;
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');
  const versao = db.prepare('PRAGMA user_version').get().user_version;
  if (versao > VERSOES.length) {
    fechar();
    throw new Error('Os dados são de uma versão mais nova do programa. Atualize o JS Reciclagem.');
  }
  // Antes de mudar o formato dos dados numa atualização, guarda o arquivo como estava.
  if (versao > 0 && versao < VERSOES.length && caminho !== ':memory:') {
    const antes = `${caminho}.versao-${versao}`;
    rmSync(antes, { force: true });
    db.exec(`VACUUM INTO '${antes.replace(/'/g, "''")}'`);
  }
  for (let v = versao; v < VERSOES.length; v++) {
    transacao(() => {
      db.exec(VERSOES[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

export function fechar() {
  preparados.clear();
  db?.close();
  db = null;
}

export const caminhoDoBanco = () => caminhoAtual;

function preparar(sql) {
  let s = preparados.get(sql);
  if (!s) {
    s = db.prepare(sql);
    preparados.set(sql, s);
  }
  return s;
}

export const todos = (sql, ...p) => preparar(sql).all(...p);
export const um = (sql, ...p) => preparar(sql).get(...p) ?? null;
export const rodar = (sql, ...p) => {
  const r = preparar(sql).run(...p);
  return { id: Number(r.lastInsertRowid), mudou: Number(r.changes) };
};

/** Ou grava tudo, ou não grava nada. */
export function transacao(fn) {
  if (dentroDeTransacao) return fn();
  dentroDeTransacao = true;
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    dentroDeTransacao = false;
  }
}

export const lerConfig = (chave, padrao = null) => um('SELECT valor FROM config WHERE chave = ?', chave)?.valor ?? padrao;
export const gravarConfig = (chave, valor) =>
  rodar('INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor', chave, String(valor));
