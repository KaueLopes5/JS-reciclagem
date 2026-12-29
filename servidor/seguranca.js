// Senha, sessão e limite de tentativas.
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { um, rodar, transacao, gravarConfig } from './banco.js';
import { Aviso, ler } from './util.js';

const DIAS = 30;
const embaralhar = (senha, sal) => scryptSync(senha, sal, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
const resumo = (token) => createHash('sha256').update(token).digest('hex');

export const usuario = () => um('SELECT nome FROM usuario WHERE id = 1');

const conferirSenhaNova = (senha) => {
  if (typeof senha !== 'string' || senha.length < 4) throw new Aviso('A senha precisa ter pelo menos 4 letras ou números.');
  if (senha.length > 200) throw new Aviso('Senha grande demais.');
};

export function criarUsuario(nome, senha) {
  if (usuario()) throw new Aviso('O sistema já foi configurado.', 409);
  conferirSenhaNova(senha);
  const sal = randomBytes(16).toString('hex');
  rodar('INSERT INTO usuario (id,nome,senha,sal) VALUES (1,?,?,?)', ler.texto(nome, 'seu nome', { obrigatorio: true, max: 80 }), embaralhar(senha, sal), sal);
}

export function trocarSenha(nova) {
  conferirSenhaNova(nova);
  const sal = randomBytes(16).toString('hex');
  transacao(() => {
    rodar('UPDATE usuario SET senha=?, sal=? WHERE id=1', embaralhar(nova, sal), sal);
    rodar('DELETE FROM sessoes');
  });
}

export const mudarNome = (nome) => rodar('UPDATE usuario SET nome=? WHERE id=1', ler.texto(nome, 'seu nome', { obrigatorio: true, max: 80 }));

let erros = 0;
let livreEm = 0;

export function conferirSenha(senha) {
  if (Date.now() < livreEm) throw new Aviso(`Muitas tentativas. Espere ${Math.ceil((livreEm - Date.now()) / 1000)} segundos.`, 429);
  const u = um('SELECT senha, sal FROM usuario WHERE id = 1');
  const certa = u && typeof senha === 'string' && senha.length <= 200
    && timingSafeEqual(Buffer.from(u.senha, 'hex'), Buffer.from(embaralhar(senha, u.sal), 'hex'));
  if (!certa) {
    erros++;
    if (erros >= 5) livreEm = Date.now() + Math.min(2 ** (erros - 5) * 15, 900) * 1000;
    throw new Aviso('Senha errada.', 401);
  }
  erros = 0;
}

export function novaSessao() {
  const token = randomBytes(32).toString('base64url');
  rodar('DELETE FROM sessoes WHERE expira < ?', Date.now());
  rodar('INSERT INTO sessoes (chave, expira) VALUES (?,?)', resumo(token), Date.now() + DIAS * 864e5);
  return `js_sessao=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${DIAS * 86400}`;
}

const tokenDe = (cookies) => /(?:^|;\s*)js_sessao=([\w-]{43})(?:;|$)/.exec(cookies ?? '')?.[1];

export function logado(cookies) {
  const token = tokenDe(cookies);
  return !!token && !!um('SELECT 1 AS ok FROM sessoes WHERE chave=? AND expira>?', resumo(token), Date.now());
}

export function sair(cookies) {
  const token = tokenDe(cookies);
  if (token) rodar('DELETE FROM sessoes WHERE chave=?', resumo(token));
  return 'js_sessao=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
}

export function configurar(d, criarMateriais) {
  transacao(() => {
    criarUsuario(d.nome, d.senha);
    gravarConfig('empresa', ler.texto(d.empresa, 'nome da empresa', { obrigatorio: true, max: 80 }));
    gravarConfig('saldo_inicial', ler.centavos(d.saldo_inicial ?? 0, 'Dinheiro em caixa', { min: 0 }));
    if (d.materiais_comuns) criarMateriais();
  });
}
