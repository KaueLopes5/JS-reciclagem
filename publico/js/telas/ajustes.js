import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { mostrarVoz } from '../voz.js';
import { h, cabeca, bloco, tabela, botao, campo, marcar, lerForm, botaoSalvar, recado, confirmar, janela, botaoVoltar, dataBr, vazio, escolha } from '../ui.js';

const PARTES = [['', 'Empresa e senha'], ['copias', 'Cópia de segurança'], ['assistente', 'Assistente'], ['importar', 'Trazer da planilha'], ['celular', 'Usar no celular'], ['categorias', 'Categorias']];

const formulario = (campos, texto, enviar) => {
  const f = h('form.formulario', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    try { await enviar(lerForm(f), f); } catch (erro) { recado(erro.message, { erro: true }); }
  } }, campos, h('div', {}, botaoSalvar(texto)));
  return f;
};
const arquivo = (texto, aceita, aoEscolher) => {
  const el = h('input', { type: 'file', accept: aceita, hidden: true, onchange: async () => { const [a] = el.files; el.value = ''; if (a) try { await aoEscolher(a); } catch (e) { recado(e.message, { erro: true }); } } });
  return [el, botao(texto, () => el.click())];
};

const site = (endereco, texto) => h('a', { href: endereco, target: '_blank', rel: 'noopener noreferrer' }, texto);

/** Voz e foto. A chave é digitada pelo dono e nunca volta para a tela. */
function blocoDoGroq(g) {
  mostrarVoz(g.ligada);
  const oQueSai = h('p.suave', {}, 'Com ele ligado, vão para a internet: o que você falar no microfone, as fotos de preço e as frases e perguntas mais difíceis, junto com os nomes de clientes, materiais e funcionários e os números que a resposta precisar. O resto continua só neste computador.');
  const modelos = h('details', {}, h('summary', {}, 'Trocar os modelos'), h('p.suave', {}, 'Só mexa se o sistema avisar que um modelo saiu do ar. Em branco, volta ao normal.'),
    formulario([['texto', 'Entender frases'], ['voz', 'Ouvir'], ['foto', 'Ler foto']].map(([q, nome]) => campo(nome, q, { valor: g.modelos[q] === g.padrao[q] ? '' : g.modelos[q], placeholder: g.padrao[q], classe: 'meio' })), 'Guardar', async (v) => { await api.mudar('groq', { texto: v.texto ?? '', voz: v.voz ?? '', foto: v.foto ?? '' }); recado('Guardado.'); recarregar(); }));
  if (g.ligada) return bloco('Voz e foto (Groq)', null, h('p.aviso.bom', {}, 'Ligado. Já dá para falar no microfone e mandar foto de tabela de preços.'), oQueSai,
    h('div.acoes', {}, botao('Desligar', async () => {
      if (!(await confirmar('Desligar o Groq?', 'A chave é apagada deste computador. O microfone e a foto somem da tela até você colocar uma chave de novo.', 'Desligar'))) return;
      try { await api.apagar('groq'); recado('Desligado.'); recarregar(); } catch (e) { recado(e.message, { erro: true }); }
    })), modelos);
  return bloco('Voz e foto pela internet (Groq)', null, h('p', {}, 'Desligado. Serve para falar com o sistema e mandar foto de tabela de preços. Usa o Groq, um serviço da internet com uso grátis até um limite por dia.'), h('details', {}, h('summary', {}, 'Como ligar'),
    h('ol', {}, h('li', {}, 'Entre em ', site('https://console.groq.com/keys', 'console.groq.com/keys'), ' e crie uma conta.'), h('li', {}, 'Clique em "Create API Key", dê um nome e copie a chave. Ela começa com gsk_.'), h('li', {}, 'Cole aqui embaixo.')), oQueSai,
    formulario([campo('Chave do Groq', 'chave', { tipo: 'senha', autocomplete: 'off', ajuda: 'Fica guardada só neste computador, fora das cópias de segurança. Não mande para ninguém.' })], 'Ligar', async (v, f) => {
      if (!v.chave) throw new Error('Cole a chave primeiro.');
      await api.mudar('groq', { chave: v.chave });
      f.reset(); recado('Groq ligado. Aperte o microfone e fale.'); recarregar();
    })));
}

const telas = {
  async '' () {
    const c = await api.ver('config');
    const tema = document.documentElement.dataset.tema ?? 'auto';
    return [
      bloco('Empresa', null, formulario([campo('Nome da empresa', 'empresa', { valor: c.empresa, classe: 'meio' }), campo('Telefone (sai no recibo)', 'telefone', { valor: c.telefone, type: 'tel', classe: 'meio' }), campo('Seu nome', 'nome', { valor: c.nome, classe: 'meio' }),
        campo('Dinheiro que tinha no começo', 'saldo_inicial', { tipo: 'dinheiro', valor: c.saldo_inicial, classe: 'meio', ajuda: 'Se o "Em caixa" do painel não bate com a realidade, acerte aqui.' })], 'Salvar', async (v) => { await api.mudar('config', { ...v, saldo_inicial: v.saldo_inicial ?? 0 }); recado('Guardado.'); recarregar(); })),
      bloco('Aparência', null, escolha('tema', [['auto', 'Igual ao computador'], ['claro', 'Clara'], ['escuro', 'Escura']], tema, { rotulo: 'Aparência', aoMudar: (v) => { if (v === 'auto') { delete document.documentElement.dataset.tema; localStorage.removeItem('tema'); } else { document.documentElement.dataset.tema = v; localStorage.setItem('tema', v); } } })),
      bloco('Trocar senha', null, formulario([campo('Senha de agora', 'atual', { tipo: 'senha', classe: 'meio', autocomplete: 'current-password' }), campo('Senha nova', 'nova', { tipo: 'senha', classe: 'meio', autocomplete: 'new-password' })], 'Trocar senha', async (v, f) => { await api.criar('senha', v); f.reset(); recado('Senha trocada. Os outros aparelhos vão precisar entrar de novo.'); })),
      h('p.suave.menor', {}, `JS Reciclagem, versão ${c.versao}`),
    ];
  },

  async copias() {
    const [lista, c] = await Promise.all([api.ver('copias'), api.ver('config')]);
    const voltar = (fazer) => async () => { if (!(await confirmar('Voltar para esta cópia?', 'Tudo que foi registrado depois dela sai do sistema. Antes de trocar, eu guardo uma cópia de como está agora.', 'Voltar para a cópia'))) return; try { await fazer(); location.hash = '#/'; location.reload(); } catch (e) { recado(e.message, { erro: true }); } };
    return [
      bloco('Cópia de segurança', null, h('p', {}, 'O sistema faz uma cópia por dia, sozinho, e guarda as últimas 30 em:'), h('p', {}, h('code', {}, c.pasta_copias)),
        h('p.aviso', {}, 'Essas cópias ficam neste computador. Se ele quebrar, elas vão junto. De vez em quando, baixe uma e guarde em um pendrive.'),
        h('div.acoes', {}, h('a.botao.cheio', { href: api.link('copias/baixar') }, 'Baixar cópia de agora'), arquivo('Voltar uma cópia de arquivo', '.db', (a) => voltar(() => api.criar('copias/enviar', a))()))),
      bloco('Cópias guardadas', null, lista.length ? tabela([['Dia', (x) => dataBr(x.data)], ['', (x) => (x.nome.includes('-antes') ? 'Antes de voltar uma cópia' : '')], ['Tamanho', (x) => `${Math.ceil(x.tamanho / 1024)} KB`, 1], ['', (x) => botao('Voltar para esta', voltar(() => api.criar('copias/voltar', { nome: x.nome })), { classe: 'pequeno' }), 1]], lista) : vazio('A primeira cópia sai em alguns segundos.')),
    ];
  },

  async assistente() {
    const [e, g] = await Promise.all([api.ver('assistente'), api.ver('groq')]);
    const groq = blocoDoGroq(g);
    const andamento = h('div');
    const baixar = async (modelo) => {
      const barra = h('span', { largura: '0%' });
      const texto = h('p', {}, 'Começando…');
      andamento.replaceChildren(texto, h('div.progresso', {}, barra), h('p.suave.menor', {}, 'Pode demorar. Deixe esta página aberta.'));
      try {
        for await (const p of api.aosPoucos('assistente/modelo', { modelo })) {
          if (p.total) { const f = p.feito / p.total; barra.style.width = `${f * 100}%`; texto.textContent = `Baixando: ${(p.feito / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de ${(p.total / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`; } else texto.textContent = 'Conferindo…';
        }
        await api.mudar('config', { modelo });
        recado('Pronto. O assistente já pode conversar.'); recarregar();
      } catch (erro) { andamento.replaceChildren(h('p.aviso.erro', {}, erro.message)); }
    };
    if (!e.ligado) return [bloco('Conversa sem internet (Ollama)', null, h('p', {}, 'O Ollama é um programa gratuito que faz o assistente conversar sem usar a internet. Ele não está aberto ou não foi instalado. Não ouve áudio nem lê foto.'),
      h('ol', {}, h('li', {}, 'Baixe e instale pelo site oficial: ', h('a', { href: 'https://ollama.com/download/windows', target: '_blank', rel: 'noopener noreferrer' }, 'ollama.com'), '.'), h('li', {}, 'Volte aqui e clique em "Já instalei".'), h('li', {}, 'Baixe a inteligência artificial (cerca de 2 GB).')),
      h('p.suave', {}, 'Pede pelo menos 8 GB de memória. Sem ele, o resto do sistema funciona normalmente.'), h('div.acoes', {}, botao('Já instalei', recarregar))), groq];
    return [
      bloco('Conversa sem internet (Ollama)', null, h('p.aviso', { classe: e.pronto ? 'bom' : '' }, e.pronto ? `Ligado, usando ${e.modelo}.` : `O Ollama está aberto. Falta baixar o modelo ${e.modelo}.`),
        !e.pronto && h('div.acoes', {}, botao('Baixar agora', () => baixar(e.modelo), { classe: 'cheio' })), andamento),
      bloco('Trocar a inteligência', null, h('p.suave', {}, 'Modelo maior responde melhor e fica mais lento. Se o computador for simples, fique com o llama3.2:3b.'),
        e.modelos.length > 0 && formulario([campo('Modelos que já estão no computador', 'modelo', { tipo: 'lista', valor: e.modelo, opcoes: e.modelos.map((m) => [m, m]) })], 'Usar este', async (v) => { await api.mudar('config', v); recado('Trocado.'); recarregar(); }),
        h('details', {}, h('summary', {}, 'Baixar outro modelo'), formulario([campo('Nome do modelo', 'modelo', { placeholder: 'llama3.1:8b', ajuda: 'Os nomes ficam em ollama.com/library' })], 'Baixar', (v) => { if (!v.modelo) throw new Error('Escreva o nome do modelo.'); return baixar(v.modelo); }))),
      groq,
    ];
  },

  async importar() {
    const mostrar = async (a) => {
      const lido = await api.criar('importar', a);
      const q = lido.quantos;
      janela('Encontrei isto na planilha', (fechar) => ({
        corpo: h('div.formulario', {}, marcar(`${q.materiais} materiais e preços`, 'materiais', { valor: true }), marcar(`${q.clientes} clientes`, 'clientes', { valor: true }), marcar(`${q.precos} preços combinados`, 'precos', { valor: true }),
          marcar(`${q.registros} compras do registro`, 'registros'), h('p.aviso', {}, 'Só marque as compras se elas forem de verdade: elas saem do caixa e entram no estoque. A planilha veio com exemplos.'), h('p.suave', {}, 'O que já existe com o mesmo nome não é repetido. No material repetido, vale o preço da planilha.')),
        rodape: [botaoVoltar(fechar), botaoSalvar('Trazer')],
        enviar: async (form) => {
          const partes = Object.entries(lerForm(form)).filter(([, v]) => v).map(([k]) => k);
          if (!partes.length) throw new Error('Marque o que quer trazer.');
          const r = await api.criar('importar', a, { gravar: 1, partes: partes.join(',') });
          recado(`Trouxe ${r.materiais} materiais, ${r.clientes} clientes, ${r.precos} preços${r.registros ? ` e ${r.registros} compras` : ''}.`);
        },
      }));
    };
    return bloco('Trazer da planilha', null, h('p', {}, 'Escolha o arquivo JS_Reciclagem_Controle.xlsx. Eu mostro o que achei antes de gravar.'), h('div.acoes', {}, arquivo('Escolher planilha', '.xlsx', mostrar)));
  },

  async celular() {
    const c = await api.ver('config');
    const mudar = async (rede) => { try { await api.mudar('config', { rede }); recado(rede ? 'Ligado.' : 'Desligado.'); setTimeout(recarregar, 900); } catch (e) { recado(e.message, { erro: true }); } };
    return bloco('Usar no celular', null, h('p', {}, 'Com o celular na mesma rede Wi-Fi deste computador, dá para abrir o sistema no pátio, do lado da balança. O computador precisa estar ligado.'),
      c.rede ? [h('p.aviso.bom', {}, c.enderecos.length ? 'Ligado. No navegador do celular, digite:' : 'Ligado, mas este computador não está em nenhuma rede.'), c.enderecos.map((e) => h('p', {}, h('b', {}, e))), h('p.suave', {}, 'Se não abrir, o Windows pode estar bloqueando: na janela que aparecer, permita em "Redes privadas".'), botao('Desligar', () => mudar(false))]
        : [h('p.aviso', {}, 'Ligue só na rede da empresa ou de casa, nunca em Wi-Fi público. Quem estiver na mesma rede vai ver a tela de senha, então use uma senha forte.'), botao('Ligar', () => mudar(true), { classe: 'cheio' })]);
  },

  async categorias() {
    const todas = await api.ver('categorias');
    const lista = (tipo) => h('ul.lista', {}, todas.filter((c) => c.tipo === tipo).map((c) => h('li', {}, h('span.corpo', {}, c.nome), h('button.limpo', { type: 'button', 'aria-label': `Tirar ${c.nome}`, onclick: async () => { try { await api.apagar(`categorias/${c.id}`); recarregar(); } catch (e) { recado(e.message, { erro: true }); } } }, 'Tirar'))));
    const nova = (tipo) => formulario([campo('Nova categoria', 'nome', {})], 'Criar', async (v) => { await api.criar('categorias', { ...v, tipo }); recado('Categoria criada.'); recarregar(); });
    return h('div.grade.dois', {}, bloco('Do que sai', null, lista('saida'), nova('saida')), bloco('Do que entra', null, lista('entrada'), nova('entrada')));
  },
};

export async function telaAjustes(qual = '') {
  const atual = Object.hasOwn(telas, qual) ? qual : '';
  return [cabeca('Configurações'), h('nav.abas', { 'aria-label': 'Configurações' }, PARTES.map(([r, t]) => h('a', { href: `#/ajustes${r ? `/${r}` : ''}`, 'aria-current': r === atual ? 'page' : null }, t))), await telas[atual]()];
}
