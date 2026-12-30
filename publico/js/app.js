// Começo de tudo: entrada, menu e troca de tela.
import { api, quandoSair } from './api.js';
import { usarDesenho, recarregar, irPara } from './rota.js';
import { h, icone, campo, marcar, lerForm, botaoSalvar, recado, vazio, botao } from './ui.js';
import { mostrarProposta } from './formularios.js';
import { botaoDeVoz, calar, mostrarVoz } from './voz.js';
import { botaoDeFoto } from './foto.js';
import { telaPainel } from './telas/painel.js';
import { telaNegocios } from './telas/negocios.js';
import { telaDinheiro } from './telas/dinheiro.js';
import { telaFuncionarios } from './telas/funcionarios.js';
import { telaMateriais } from './telas/materiais.js';
import { telaClientes } from './telas/clientes.js';
import { telaAgenda } from './telas/agenda.js';
import { telaCaderno } from './telas/caderno.js';
import { telaRelatorios } from './telas/relatorios.js';
import { telaAssistente, perguntarDepois } from './telas/assistente.js';
import { telaAjustes } from './telas/ajustes.js';

const TELAS = {
  '': ['Painel', 'painel', telaPainel], negocios: ['Compra e venda', 'balanca', telaNegocios], dinheiro: ['Dinheiro', 'dinheiro', telaDinheiro], funcionarios: ['Funcionários', 'pessoas', telaFuncionarios],
  materiais: ['Materiais', 'cubo', telaMateriais], clientes: ['Clientes', 'contato', telaClientes], agenda: ['Agenda', 'agenda', telaAgenda], caderno: ['Caderno', 'caderno', telaCaderno],
  relatorios: ['Relatórios', 'grafico', telaRelatorios], assistente: ['Assistente', 'conversa', telaAssistente], ajustes: ['Configurações', 'ajustes', telaAjustes],
};

let vez = 0;
let area = null;
let empresa = 'JS Reciclagem';

async function desenhar(mesmaTela) {
  if (!area) return;
  const minha = ++vez;
  const [nome, qual] = location.hash.replace(/^#\/?/, '').split('/');
  const tela = TELAS[nome] ? nome : '';
  document.body.classList.add('carregando');
  let partes;
  try { partes = await TELAS[tela][2](qual || undefined); } catch (e) {
    partes = [h('section.bloco', {}, vazio(e.message, botao('Tentar de novo', recarregar, { classe: 'cheio' }), botao('Ir para o painel', () => irPara(''))))];
  }
  if (minha !== vez || !area) return;
  const altura = scrollY;
  document.body.classList.remove('carregando');
  document.title = tela ? `${TELAS[tela][0]} | ${empresa}` : empresa;
  area.replaceChildren(...[partes].flat(4).filter(Boolean));
  document.querySelector('.comando.geral').hidden = tela === 'assistente';
  const aba = area.querySelector('.abas [aria-current]');
  if (aba) aba.parentElement.scrollLeft = aba.offsetLeft - aba.parentElement.offsetLeft - 40;
  for (const a of document.querySelectorAll('.menu a, .embaixo a')) { if (a.getAttribute('href') === `#/${tela}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  document.querySelector('.lado').classList.remove('aberto');
  scrollTo(0, mesmaTela === true ? altura : 0);
}

function barraDeComando() {
  const entrada = h('input', { placeholder: 'Conte o que aconteceu: "paguei 150 de luz"', 'aria-label': 'Escreva o que aconteceu ou faça uma pergunta', autocomplete: 'off', maxlength: 500 });
  const mandar = async (texto, voz) => {
    if (!texto) return;
    try {
      const { proposta } = await api.criar('assistente/entender', { texto });
      entrada.value = '';
      if (proposta) mostrarProposta(proposta, { voz }); else { perguntarDepois(texto, voz); irPara('assistente'); }
    } catch (erro) { recado(erro.message, { erro: true }); }
  };
  return h('form.comando.geral.nao-imprime', { onsubmit: (e) => { e.preventDefault(); calar(); mandar(entrada.value.trim(), false); } },
    icone('escreve'), entrada, h('div.botoes', {}, botaoDeFoto(), botaoDeVoz(entrada, (texto) => { entrada.value = texto; mandar(texto, true); }), h('button', { type: 'submit', 'aria-label': 'Enviar' }, icone('seta'))));
}

function casca() {
  const link = (nome, classe) => h('a', { href: `#/${nome}`, classe }, icone(TELAS[nome][1]), h('span', {}, TELAS[nome][0]));
  const lado = h('aside.lado', {}, h('div.logo', {}, h('img', { src: '/icone.svg', alt: '' }), h('span', {}, empresa)),
    h('nav.menu', { 'aria-label': 'Menu' }, ['', 'negocios', 'dinheiro', 'funcionarios'].map((n) => link(n)), ['materiais', 'clientes'].map((n, i) => link(n, i ? '' : 'separa')), ['agenda', 'caderno', 'relatorios', 'assistente'].map((n, i) => link(n, i ? '' : 'separa')), link('ajustes', 'separa'),
      h('button', { type: 'button', onclick: async () => { await api.criar('sair'); location.reload(); } }, icone('volta'), h('span', {}, 'Sair'))));
  area = h('main.tela');
  const curto = (nome, texto) => h('a', { href: `#/${nome}` }, icone(TELAS[nome][1]), texto);
  document.body.replaceChildren(h('div.casca', {}, lado, h('div.miolo', {}, barraDeComando(), area)),
    h('nav.embaixo', { 'aria-label': 'Menu rápido' }, curto('', 'Painel'), curto('negocios', 'Balança'), curto('dinheiro', 'Dinheiro'), curto('agenda', 'Agenda'), h('button', { type: 'button', onclick: () => lado.classList.toggle('aberto') }, icone('menu'), 'Menu')));
  desenhar();
}

const porta = (titulo, texto, campos, botaoTexto, enviar) => {
  area = null;
  const form = h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const b = form.querySelector('[type=submit]');
    b.disabled = true;
    try { await enviar(lerForm(form)); await iniciar(); } catch (erro) { recado(erro.message, { erro: true }); } finally { b.disabled = false; }
  } }, h('div', {}, h('h2', {}, titulo), texto && h('p.suave', {}, texto)), campos, botaoSalvar(botaoTexto));
  document.body.replaceChildren(h('main.porta', {}, h('div.capa', {}, h('img', { src: '/icone.svg', alt: '' }), h('h1', {}, empresa), h('p', {}, 'O que estava na cabeça agora fica aqui.')), form));
  form.querySelector('[autofocus]')?.focus();
};

const telaDeSenha = (nome) => porta(nome ? `Olá, ${nome.split(' ')[0]}` : 'Entrar', null, [campo('Senha', 'senha', { tipo: 'senha', autofocus: true, autocomplete: 'current-password' }), h('p.suave.menor', {}, 'Esqueceu? No menu Iniciar do Windows, abra "Trocar senha do JS Reciclagem".')], 'Entrar', (v) => api.criar('entrar', v));

const primeiraVez = () => porta('Primeira vez aqui', 'Leva um minuto. Dá para mudar tudo depois.', [
  campo('Seu nome', 'nome', { valor: 'Jonathan' }), campo('Nome da empresa', 'empresa', { valor: 'JS Reciclagem' }),
  campo('Crie uma senha', 'senha', { tipo: 'senha', autofocus: true, autocomplete: 'new-password', ajuda: 'Pelo menos 4 letras ou números. Protege os dados da empresa.' }),
  campo('Repita a senha', 'repetida', { tipo: 'senha', autocomplete: 'new-password' }),
  campo('Quanto tem em caixa hoje', 'saldo_inicial', { tipo: 'dinheiro', ajuda: 'Dinheiro mais banco. Se não souber agora, deixe em branco.' }),
  marcar('Já criar os materiais mais comuns (papelão, latinha, cobre, ferro...)', 'materiais_comuns', { valor: true }),
], 'Começar', async (v) => {
  if (v.senha !== v.repetida) throw new Error('As duas senhas estão diferentes.');
  await api.criar('configurar', { ...v, saldo_inicial: v.saldo_inicial ?? 0 });
});

async function iniciar() {
  const e = await api.ver('estado');
  empresa = e.empresa;
  document.title = empresa;
  mostrarVoz(e.voz);
  if (!e.configurado) primeiraVez(); else if (!e.logado) telaDeSenha(e.nome); else casca();
}

usarDesenho(desenhar);
quandoSair(() => { if (area) iniciar(); });
addEventListener('hashchange', () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); desenhar(); });
// Quando volta para o sistema depois de um tempo, mostra os números atuais.
let saiuEm = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saiuEm = Date.now();
  else if (Date.now() - saiuEm > 60000 && !document.querySelector('dialog[open]') && !document.activeElement?.matches('input, textarea, select')) recarregar();
});

iniciar().catch((e) => document.body.replaceChildren(h('main.porta', {}, h('div.capa', {}, h('h1', {}, 'JS Reciclagem'), h('p', {}, e.message)), h('form', {}, botao('Tentar de novo', () => location.reload(), { classe: 'cheio' })))));
