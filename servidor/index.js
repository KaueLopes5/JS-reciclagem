// Servidor do JS Reciclagem. Só usa o que já vem no Node.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir, networkInterfaces } from 'node:os';
import { abrir, fechar, lerConfig, gravarConfig } from './banco.js';
import { Aviso, ler } from './util.js';
import * as seguranca from './seguranca.js';
import { contatos, materiais, precos, criarMateriaisComuns } from './cadastros.js';
import { negocios } from './negocios.js';
import { lancamentos, categorias, fixas } from './financeiro.js';
import { funcionarios } from './funcionarios.js';
import { tarefas, notas, calendario } from './agenda.js';
import { painel } from './painel.js';
import { relatorio, exportar } from './relatorios.js';
import { importar } from './planilha.js';
import * as copias from './copias.js';
import * as assistente from './assistente.js';
import * as groq from './groq.js';
import * as ajuda from './ajuda.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLICO = join(RAIZ, 'publico');
const VERSAO = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
export const PORTA = Number(process.env.JS_PORTA ?? 4780);
const DADOS = process.env.JS_DADOS ?? join(process.env.LOCALAPPDATA ?? homedir(), 'JS Reciclagem', 'dados');

function pastaDeCopias() {
  if (process.env.JS_COPIAS) return process.env.JS_COPIAS;
  if (process.env.JS_DADOS) return join(DADOS, 'copias');
  const documentos = join(homedir(), 'Documents');
  return existsSync(documentos) ? join(documentos, 'JS Reciclagem - Cópias') : join(DADOS, 'copias');
}

// ---------- Rotas ----------

const numero = (v) => ler.id(v, 'registro', { obrigatorio: true });
const rotas = new Map();
const rota = (metodo, caminho, fn, opcoes = {}) => rotas.set(`${metodo} ${caminho}`, { fn, ...opcoes });

/** listar, ver, criar, mudar e excluir de uma vez. */
function cadastro(nome, m) {
  if (m.listar) rota('GET', nome, ({ busca }) => m.listar(busca));
  if (m.ver) rota('GET', `${nome}/:id`, ({ id }) => m.ver(id));
  if (m.salvar) {
    rota('POST', nome, ({ corpo }) => m.salvar(corpo));
    rota('PUT', `${nome}/:id`, ({ corpo, id }) => m.salvar(corpo, id));
  }
  if (m.excluir) rota('DELETE', `${nome}/:id`, ({ id }) => m.excluir(id));
}
cadastro('contatos', contatos);
cadastro('materiais', materiais);
cadastro('negocios', negocios);
cadastro('lancamentos', lancamentos);
cadastro('categorias', categorias);
cadastro('fixas', fixas);
cadastro('funcionarios', funcionarios);
cadastro('tarefas', tarefas);
cadastro('notas', notas);

rota('GET', 'painel', () => painel());
rota('GET', 'calendario', ({ busca }) => calendario(String(busca.mes ?? '')));
rota('GET', 'relatorio', ({ busca }) => relatorio(busca));
rota('GET', 'precos', () => precos.todos());
rota('PUT', 'precos', ({ corpo }) => precos.combinar(corpo));
rota('POST', 'precos/lote', ({ corpo }) => precos.lote(corpo));
rota('POST', 'materiais/:id/contar', ({ corpo, id }) => materiais.contar(id, corpo));
rota('POST', 'lancamentos/:id/pagar', ({ corpo, id }) => lancamentos.pagar(id, corpo));
rota('POST', 'lancamentos/:id/reabrir', ({ id }) => lancamentos.reabrir(id));
rota('POST', 'tarefas/:id/concluir', ({ corpo, id }) => tarefas.concluir(id, corpo.feita !== false));
rota('POST', 'funcionarios/:id/anotar', ({ corpo, id }) => funcionarios.anotar(id, corpo));
rota('POST', 'funcionarios/:id/pagar', ({ corpo, id }) => funcionarios.pagar(id, corpo));
rota('DELETE', 'eventos/:id', ({ id }) => funcionarios.apagarAnotacao(id));
rota('GET', 'pagamentos/:id', ({ id }) => funcionarios.verPagamento(id));
rota('DELETE', 'pagamentos/:id', ({ id }) => funcionarios.desfazerPagamento(id));

for (const [nome, fn] of Object.entries(exportar)) {
  rota('GET', `exportar/${nome}`, ({ busca, res }) => baixar(res, `js-reciclagem-${nome}.csv`, 'text/csv; charset=utf-8', Buffer.from(fn(busca))));
}

rota('GET', 'config', () => ({
  versao: VERSAO, empresa: lerConfig('empresa', ''), nome: seguranca.usuario().nome, telefone: lerConfig('telefone', ''),
  saldo_inicial: Number(lerConfig('saldo_inicial', '0')), rede: lerConfig('rede') === '1',
  enderecos: enderecosDaRede().map((ip) => `http://${ip}:${PORTA}`), pasta_copias: copias.pastaDasCopias(),
}));
rota('PUT', 'config', ({ corpo, local }) => {
  if ('empresa' in corpo) gravarConfig('empresa', ler.texto(corpo.empresa, 'nome da empresa', { obrigatorio: true, max: 80 }));
  if ('nome' in corpo) seguranca.mudarNome(corpo.nome);
  if ('telefone' in corpo) gravarConfig('telefone', ler.texto(corpo.telefone, 'Telefone', { max: 40 }));
  if ('saldo_inicial' in corpo) gravarConfig('saldo_inicial', ler.centavos(corpo.saldo_inicial, 'dinheiro no começo', { min: -1e12 }));
  if ('modelo' in corpo) gravarConfig('modelo', ler.texto(corpo.modelo, 'modelo', { obrigatorio: true, max: 100 }));
  if ('rede' in corpo) {
    if (!local) throw new Aviso('Isso só pode ser mudado no computador onde o sistema está instalado.', 403);
    gravarConfig('rede', corpo.rede ? '1' : '0');
    setTimeout(escutar, 300);
  }
  return { ok: true };
});
rota('POST', 'senha', ({ corpo, res }) => {
  seguranca.conferirSenha(corpo.atual);
  seguranca.trocarSenha(corpo.nova);
  res.setHeader('Set-Cookie', seguranca.novaSessao());
  return { ok: true };
});

rota('GET', 'copias', () => copias.listar());
rota('POST', 'copias', () => { copias.copiar(); return copias.listar(); });
rota('GET', 'copias/baixar', async ({ res }) => {
  const arquivo = copias.copiar();
  baixar(res, arquivo.split(sep).pop(), 'application/octet-stream', await readFile(arquivo));
});
rota('POST', 'copias/voltar', ({ corpo }) => { copias.restaurar(copias.caminhoDaCopia(String(corpo.nome ?? ''))); return { ok: true }; });
rota('POST', 'copias/enviar', ({ bruto }) => { copias.restaurarConteudo(bruto); return { ok: true }; }, { arquivo: true });
rota('POST', 'importar', ({ bruto, busca }) =>
  importar(bruto, { simular: busca.gravar !== '1', partes: String(busca.partes ?? '').split(',') }), { arquivo: true });

rota('GET', 'assistente', async () => ({ ...(await assistente.estado()), historico: assistente.historico() }));
rota('DELETE', 'assistente', () => assistente.limparHistorico());
rota('POST', 'assistente/entender', ({ corpo }) => ({ proposta: assistente.entenderNaHora(corpo.texto) }));
rota('GET', 'groq', () => ({ ligada: groq.ligado(), modelos: groq.modelos(), padrao: groq.MODELOS }));
rota('PUT', 'groq', async ({ corpo, local }) => {
  if (!local) throw new Aviso('Isso só pode ser mudado no computador onde o sistema está instalado.', 403);
  for (const q of Object.keys(groq.MODELOS)) if (q in corpo) gravarConfig(`groq_${q}`, ler.texto(corpo[q], 'modelo', { max: 100 }));
  return 'chave' in corpo ? groq.guardarChave(corpo.chave) : { ligada: groq.ligado() };
});
rota('DELETE', 'groq', ({ local }) => {
  if (!local) throw new Aviso('Isso só pode ser mudado no computador onde o sistema está instalado.', 403);
  return groq.esquecerChave();
});
rota('POST', 'ouvir', ({ req, bruto }) => ajuda.ouvir(bruto, req.headers['content-type']), { arquivo: true });
rota('POST', 'foto', ({ req, bruto }) => ajuda.lerFoto(bruto, String(req.headers['content-type'] ?? '').split(';')[0]), { arquivo: true });
rota('POST', 'assistente', ({ corpo, res }) => aosPoucos(res, (sinal) => assistente.conversar(corpo.texto, sinal)));
rota('POST', 'assistente/modelo', ({ corpo, res }) => aosPoucos(res, (sinal) => assistente.baixarModelo(corpo.modelo ?? assistente.MODELO_PADRAO, sinal)));

const abertas = { aberta: true };
rota('GET', 'estado', ({ req }) => ({
  configurado: !!seguranca.usuario(), logado: seguranca.logado(req.headers.cookie), empresa: lerConfig('empresa', 'JS Reciclagem'), nome: seguranca.usuario()?.nome ?? '', voz: groq.ligado(),
}), abertas);
rota('POST', 'configurar', ({ corpo, res, local }) => {
  if (!local) throw new Aviso('A primeira configuração é feita no computador onde o sistema está instalado.', 403);
  seguranca.configurar(corpo, criarMateriaisComuns);
  res.setHeader('Set-Cookie', seguranca.novaSessao());
  return { ok: true };
}, abertas);
rota('POST', 'entrar', ({ corpo, res }) => {
  seguranca.conferirSenha(corpo.senha);
  res.setHeader('Set-Cookie', seguranca.novaSessao());
  return { ok: true };
}, abertas);
rota('POST', 'sair', ({ req, res }) => { res.setHeader('Set-Cookie', seguranca.sair(req.headers.cookie)); return { ok: true }; }, abertas);

// ---------- Pedidos ----------

const JA_RESPONDEU = Symbol('ja respondeu');

function baixar(res, nome, tipo, conteudo) {
  res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': conteudo.length, 'Content-Disposition': `attachment; filename="${nome}"` });
  res.end(conteudo);
  return JA_RESPONDEU;
}

/** Resposta que vai chegando em pedaços, uma linha de JSON por vez. */
async function aosPoucos(res, gerar) {
  const controle = new AbortController();
  res.on('close', () => controle.abort());
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  try {
    for await (const parte of gerar(controle.signal)) res.write(`${JSON.stringify(parte)}\n`);
  } catch (e) {
    if (!controle.signal.aborted) {
      if (!(e instanceof Aviso)) console.error(e);
      res.write(`${JSON.stringify({ erro: e instanceof Aviso ? e.message : 'Algo deu errado. Tente de novo.' })}\n`);
    }
  }
  res.end();
  return JA_RESPONDEU;
}

const enderecosDaRede = () =>
  Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(i.address)).map((i) => i.address);

/** Só atende quem chamou pelo endereço certo. Impede que um site aberto no navegador mexa no sistema. */
function enderecoPermitido(req) {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  if (['localhost', '127.0.0.1'].includes(host)) return true;
  return lerConfig('rede') === '1' && enderecosDaRede().includes(host);
}

async function lerCorpo(req, limite) {
  const partes = [];
  let tamanho = 0;
  for await (const p of req) {
    tamanho += p.length;
    if (tamanho > limite) throw new Aviso('Arquivo grande demais.', 413);
    partes.push(p);
  }
  return Buffer.concat(partes);
}

async function atenderApi(req, res, url) {
  const caminho = url.pathname.slice(5).replace(/\/+$/, '');
  let id = null;
  let r = rotas.get(`${req.method} ${caminho}`);
  if (!r) {
    const m = /^([a-z]+)\/(\d+)(\/[a-z]+)?$/.exec(caminho);
    if (m) {
      r = rotas.get(`${req.method} ${m[1]}/:id${m[3] ?? ''}`);
      id = numero(m[2]);
    }
  }
  if (!r) throw new Aviso('Não encontrado.', 404);
  if (!r.aberta && !seguranca.logado(req.headers.cookie)) throw new Aviso('Entre com a sua senha.', 401);

  let corpo = {};
  let bruto = null;
  if (req.method !== 'GET') {
    const origem = req.headers.origin;
    if (req.headers['x-js'] !== '1' || (origem && origem !== `http://${req.headers.host}`)) throw new Aviso('Pedido recusado.', 403);
    bruto = await lerCorpo(req, r.arquivo ? 200 * 1024 * 1024 : 1024 * 1024);
    if (!r.arquivo && bruto.length) {
      try { corpo = JSON.parse(bruto.toString('utf8')); } catch { throw new Aviso('Pedido inválido.'); }
      if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new Aviso('Pedido inválido.');
    }
  }
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const resposta = await r.fn({ req, res, corpo, bruto, id, local, busca: Object.fromEntries(url.searchParams) });
  if (resposta === JA_RESPONDEU || res.headersSent) return;
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(resposta ?? {}));
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

async function atenderArquivo(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Aviso('Não encontrado.', 404);
  let caminho;
  try { caminho = normalize(join(PUBLICO, decodeURIComponent(url.pathname))); } catch { throw new Aviso('Não encontrado.', 404); }
  if (caminho === PUBLICO + sep || caminho === PUBLICO) caminho = join(PUBLICO, 'index.html');
  const tipo = TIPOS[extname(caminho)];
  if (!caminho.startsWith(PUBLICO + sep) || !tipo || !(await stat(caminho).catch(() => null))?.isFile()) throw new Aviso('Não encontrado.', 404);
  const conteudo = await readFile(caminho);
  res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': conteudo.length });
  res.end(req.method === 'HEAD' ? undefined : conteudo);
}

const servidor = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    if (!enderecoPermitido(req)) throw new Aviso('Endereço não permitido.', 403);
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      await atenderApi(req, res, url);
    } else await atenderArquivo(req, res, url);
  } catch (e) {
    const conhecido = e instanceof Aviso;
    if (!conhecido) console.error(new Date().toISOString(), req.method, req.url.split('?')[0], e);
    if (res.headersSent) return res.end();
    res.writeHead(conhecido ? e.status : 500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ erro: conhecido ? e.message : 'Algo deu errado. Nada foi perdido, tente de novo.' }));
  }
});

// ---------- Ligar ----------

function escutar() {
  const onde = lerConfig('rede') === '1' ? '0.0.0.0' : '127.0.0.1';
  const ligar = () => servidor.listen(PORTA, onde, () => console.log(`JS Reciclagem aberto em http://localhost:${PORTA}`));
  if (!servidor.listening) return ligar();
  if (servidor.address().address === onde) return undefined;
  servidor.close(ligar);
  servidor.closeAllConnections();
  return undefined;
}

abrir(join(DADOS, 'js-reciclagem.db'));
copias.usarPasta(pastaDeCopias());
groq.usarPasta(DADOS);
const arquivoPid = join(DADOS, 'servidor.pid');

servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso. O sistema já deve estar aberto.` : e);
  process.exit(1);
});
servidor.on('listening', () => writeFileSync(arquivoPid, String(process.pid)));
escutar();

const fazerCopia = () => {
  try { if (seguranca.usuario()) copias.copiaDoDia(); } catch (e) { console.error('Não consegui fazer a cópia de segurança:', e.message); }
};
setTimeout(fazerCopia, 5000);
setInterval(fazerCopia, 3 * 3600 * 1000).unref();

for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(s, () => {
    fechar();
    rmSync(arquivoPid, { force: true });
    process.exit(0);
  });
}
