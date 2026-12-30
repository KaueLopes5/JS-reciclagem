import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { h, icone, cabeca, botao, confirmar, marcar } from '../ui.js';
import { mostrarProposta } from '../formularios.js';
import { botaoDeVoz, calar, falar, podeFalar, falaLigada, ligarFala, responderFalando } from '../voz.js';
import { botaoDeFoto } from '../foto.js';

const EXEMPLOS = ['Quanto entrou hoje na conta?', 'Para qual cliente eu mais vendo?', 'De quem eu mais compro?', 'Quem me deve?', 'Cadastra o cliente João, telefone 11 90000-0000', 'Coloca o cobre a 38 para o João', 'Amanhã tenho três cargas de manhã'];
let esperando = null;
/** Pergunta que veio da barra de cima. */
export const perguntarDepois = (texto, voz = false) => { esperando = { texto, voz }; };

const quadroDeFatos = (fatos, aberto) => h('details.fatos', { open: aberto }, h('summary', {}, 'Números do sistema'), h('dl', {}, fatos.map((f) => h('div', {}, h('dt', {}, f.titulo), h('dd', {}, f.texto)))));
const ouvirDeNovo = (texto) => podeFalar() && h('button.limpo.ouvir', { type: 'button', onclick: () => falar(texto) }, icone('som'), 'Ouvir');
const fala = (papel, texto, fatos = [], aberto = false) => h(`div.fala${papel === 'user' ? '.minha' : ''}`, {}, h('p', {}, texto), papel !== 'user' && ouvirDeNovo(texto), fatos.length > 0 && quadroDeFatos(fatos, aberto));

export async function telaAssistente() {
  const estado = await api.ver('assistente');
  const conversa = h('div.conversa', { 'aria-live': 'polite' }, estado.historico.map((m) => fala(m.papel, m.texto, m.fatos)));
  const entrada = h('input', { placeholder: 'Pergunte ou conte o que aconteceu', 'aria-label': 'Mensagem para o assistente', autocomplete: 'off', maxlength: 1000 });
  const exemplos = h('div.exemplos', {}, EXEMPLOS.map((e) => botao(e, () => mandar(e))));
  let ocupado = false;

  async function mandar(texto, voz = false) {
    if (!texto.trim() || ocupado) return;
    calar();
    ocupado = true;
    entrada.value = '';
    exemplos.remove();
    const minha = fala('user', texto);
    const resposta = h('div.fala', {}, h('p.pensando', {}, 'Procurando…'));
    conversa.append(minha, resposta);
    resposta.scrollIntoView({ block: 'end' });
    const p = h('p');
    try {
      for await (const parte of api.aosPoucos('assistente', { texto })) {
        if (parte.proposta) { minha.remove(); resposta.remove(); mostrarProposta(parte.proposta, { voz }); return; }
        if (parte.pensando) resposta.firstChild.textContent = parte.internet ? 'Pensando…' : 'Pensando… em computador simples pode levar meio minuto.';
        if (parte.fatos?.length) resposta.append(quadroDeFatos(parte.fatos, true));
        if (parte.texto) {
          resposta.firstChild.replaceWith(p); p.append(parte.texto); p.after(ouvirDeNovo(parte.texto) || '');
          resposta.scrollIntoView({ block: 'nearest' });
          if (voz) responderFalando(parte.texto);
        }
      }
    } catch (e) { resposta.replaceChildren(h('p.aviso.erro', {}, e.message)); } finally { ocupado = false; if (!document.querySelector('dialog[open]')) entrada.focus(); }
  }

  const form = h('form.comando', { onsubmit: (e) => { e.preventDefault(); mandar(entrada.value); } }, icone('conversa'), entrada,
    h('div.botoes', {}, botaoDeFoto(), botaoDeVoz(entrada, (texto) => mandar(texto, true)), h('button', { type: 'submit', 'aria-label': 'Enviar' }, icone('seta'))));
  if (esperando) { const { texto, voz } = esperando; esperando = null; setTimeout(() => mandar(texto, voz)); }
  return [
    cabeca('Assistente', estado.groq ? 'Com o Groq ligado, sua voz, as fotos e as perguntas mais difíceis vão para a internet.' : estado.pronto ? 'Roda neste computador. Nada do que você escreve vai para a internet.' : null, estado.historico.length > 0 && botao('Limpar conversa', async () => { if (await confirmar('Limpar a conversa?', 'Some só a conversa. O que foi registrado continua.', 'Limpar')) { await api.apagar('assistente'); recarregar(); } })),
    !estado.pronto && !estado.groq && h('p.aviso', {}, estado.ligado ? 'Falta baixar a inteligência artificial. ' : 'A inteligência artificial está desligada. Eu ainda entendo registros e mostro os números, só não converso. ', h('a', { href: '#/ajustes/assistente' }, 'Ver como ligar')),
    conversa, !estado.historico.length && exemplos, form,
    estado.groq && podeFalar() && marcar('Quando eu perguntar falando, responder em voz alta', 'falar', { valor: falaLigada(), onchange: (e) => ligarFala(e.target.checked) }),
    h('p.suave.menor', {}, estado.pronto || estado.groq ? 'Valores e contas saem direto do sistema. Na conversa livre a IA pode errar: confira em "Números do sistema".' : null),
  ];
}
