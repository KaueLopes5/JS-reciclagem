import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { h, icone, cabeca, vazio, botao, campo, recado, dataBr } from '../ui.js';
import { abrirNota } from '../formularios.js';

export async function telaCaderno() {
  const notas = await api.ver('notas');
  const caixa = h('div.notas');
  const mostrar = (busca = '') => {
    const achadas = notas.filter((n) => n.texto.toLowerCase().includes(busca.toLowerCase()));
    caixa.replaceChildren(...achadas.map((n) => h('article.bloco.nota-papel', {}, h('p', {}, n.texto), h('footer', {}, h('span', {}, n.fixada ? 'No topo' : dataBr(n.mudado_em)),
      h('button.redondo', { type: 'button', 'aria-pressed': String(!!n.fixada), 'aria-label': n.fixada ? 'Tirar do topo' : 'Deixar no topo', title: n.fixada ? 'Tirar do topo' : 'Deixar no topo', onclick: async () => { await api.mudar(`notas/${n.id}`, { ...n, fixada: !n.fixada }); recado(n.fixada ? 'Saiu do topo.' : 'Fica no topo.'); recarregar(); } }, icone('fixar')),
      h('button.redondo', { type: 'button', 'aria-label': 'Mudar anotação', onclick: () => abrirNota(n) }, icone('lapis'))))));
  };
  mostrar();
  return [
    cabeca('Caderno', 'Para o que não é conta nem lembrete: telefone, combinado, ideia, medida.', botao('Nova anotação', () => abrirNota(), { classe: 'cheio', desenho: 'mais' })),
    notas.length ? [notas.length > 4 && h('div.filtros', {}, campo('Procurar', 'busca', { type: 'search', classe: 'cresce', oninput: (e) => mostrar(e.target.value) })), caixa] : h('section.bloco', {}, vazio('O caderno está em branco.', botao('Escrever a primeira', () => abrirNota(), { classe: 'cheio' }))),
  ];
}
