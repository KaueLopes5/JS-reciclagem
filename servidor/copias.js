// Cópia de segurança: uma por dia, sozinha, em Documentos.
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrir, fechar, caminhoDoBanco, rodar, VERSAO_DO_BANCO } from './banco.js';
import { Aviso, hoje } from './util.js';

const GUARDAR = 30;
let pasta = null;
export const usarPasta = (p) => { pasta = p; };
export const pastaDasCopias = () => pasta;

const NOME = /^js-reciclagem-(\d{4}-\d{2}-\d{2})(-\w+)?\.db$/;

export function copiar(sufixo = '') {
  mkdirSync(pasta, { recursive: true });
  const destino = join(pasta, `js-reciclagem-${hoje()}${sufixo}.db`);
  const temporario = `${destino}.parte`;
  rmSync(temporario, { force: true });
  rodar(`VACUUM INTO '${temporario.replace(/'/g, "''")}'`);
  copyFileSync(temporario, destino);
  rmSync(temporario, { force: true });
  return destino;
}

export function listar() {
  if (!pasta || !existsSync(pasta)) return [];
  return readdirSync(pasta).filter((n) => NOME.test(n)).sort().reverse()
    .map((nome) => ({ nome, data: NOME.exec(nome)[1], tamanho: statSync(join(pasta, nome)).size }));
}

/** Atualiza a cópia de hoje e apaga as diárias mais velhas que as últimas 30. */
export function copiaDoDia() {
  copiar();
  const diarias = listar().filter((c) => /^js-reciclagem-\d{4}-\d{2}-\d{2}\.db$/.test(c.nome));
  for (const velha of diarias.slice(GUARDAR)) unlinkSync(join(pasta, velha.nome));
}

export function caminhoDaCopia(nome) {
  if (!NOME.test(nome) || !existsSync(join(pasta, nome))) throw new Aviso('Cópia não encontrada.', 404);
  return join(pasta, nome);
}

function conferir(arquivo) {
  let teste;
  try {
    teste = new DatabaseSync(arquivo, { readOnly: true });
    const ok = teste.prepare('PRAGMA integrity_check').get().integrity_check === 'ok';
    const versao = teste.prepare('PRAGMA user_version').get().user_version;
    const nossas = teste.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('lancamentos','negocios','funcionarios','usuario')").get().n;
    const gatilhos = teste.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('trigger','view')").get().n;
    if (!ok || nossas !== 4 || gatilhos || versao < 1) throw new Error('outro arquivo');
    if (versao > VERSAO_DO_BANCO) throw new Aviso('Essa cópia é de uma versão mais nova. Atualize o programa antes.');
  } catch (e) {
    throw e instanceof Aviso ? e : new Aviso('Esse arquivo não é uma cópia do JS Reciclagem ou está estragado.');
  } finally {
    teste?.close();
  }
}

/** Troca todos os dados pelos da cópia. Antes, guarda como estava. */
export function restaurar(arquivo) {
  conferir(arquivo);
  const antes = copiar('-antes');
  const caminho = caminhoDoBanco();
  fechar();
  try {
    for (const fim of ['', '-wal', '-shm']) rmSync(caminho + fim, { force: true });
    copyFileSync(arquivo, caminho);
    abrir(caminho);
  } catch (e) {
    fechar();
    for (const fim of ['', '-wal', '-shm']) rmSync(caminho + fim, { force: true });
    copyFileSync(antes, caminho);
    abrir(caminho);
    throw e;
  }
}

export function restaurarConteudo(conteudo) {
  mkdirSync(pasta, { recursive: true });
  const temporario = join(pasta, `recebido-${process.pid}.tmp`);
  writeFileSync(temporario, conteudo);
  try {
    restaurar(temporario);
  } finally {
    rmSync(temporario, { force: true });
  }
}
