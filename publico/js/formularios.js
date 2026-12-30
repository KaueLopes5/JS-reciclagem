// Todas as janelas de cadastro e registro.
import { api } from './api.js';
import { recarregar, irPara } from './rota.js';
import { h, icone, janela, campo, marcar, escolha, lerForm, botaoSalvar, botaoVoltar, botao, botaoZap, confirmar, recado, imprimir, FORMAS, nomeForma, DIAS, hoje, somarDias, dataBr, quando } from './ui.js';
import { dinheiro, preco, quantidade, lerNumero, lerCentavos, paraCampo } from './numeros.js';
import { responderFalando } from './voz.js';

const feito = (texto, extra) => { recado(texto, extra); recarregar(); };
const formas = (valor, extra = {}) => campo('Como foi pago', 'forma', { tipo: 'lista', valor: valor ?? '', opcoes: FORMAS, classe: 'meio', ...extra });
const nomes = (lista, vazio) => [['', vazio], ...lista.map((x) => [x.id, x.nome])];

/** Lista com um botão ao lado para cadastrar sem sair da janela. */
function comNovo(rotulo, nome, lista, { vazio, valor, cadastrar, ...resto }) {
  const novo = h('button.botao', { type: 'button', 'aria-label': `Cadastrar ${rotulo.toLowerCase()}`, title: 'Cadastrar novo', onclick: async () => {
    const criado = await cadastrar();
    if (!criado) return;
    lista.push(criado);
    const el = caixa.querySelector('select');
    el.append(h('option', { value: String(criado.id) }, criado.nome));
    el.value = String(criado.id);
    el.dispatchEvent(new Event('change'));
    el.classList.remove('falta');
  } }, icone('mais'));
  const caixa = campo(rotulo, nome, { tipo: 'lista', valor, opcoes: nomes(lista, vazio), extra: novo, ...resto });
  return caixa;
}
const campoContato = (contatos, valor, extra = {}) =>
  comNovo('Cliente', 'contato_id', contatos, { vazio: 'Sem cliente', valor, cadastrar: () => abrirContato(null, { rapido: true }), ...extra });

// ---------- Dinheiro ----------

/** d.pago false abre como conta para pagar ou receber. */
export async function abrirLancamento(d = {}, falta = []) {
  const [categorias, contatos] = await Promise.all([api.ver('categorias'), api.ver('contatos')]);
  const pago = d.pago ?? (d.id ? !!d.pago_em : true);
  let tipo = d.tipo ?? 'saida';
  const cats = () => categorias.filter((c) => c.tipo === tipo);
  janela(d.id ? 'Mudar lançamento' : pago ? 'Lançar dinheiro' : 'Conta para depois', (fechar) => {
    const categoria = campo('Categoria', 'categoria_id', { tipo: 'lista', valor: d.categoria_id, opcoes: nomes(cats(), 'Escolher sozinho'), classe: 'meio' });
    const quandoPagou = campo('Data', 'pago_em', { tipo: 'data', valor: d.pago_em ?? d.data ?? hoje(), classe: 'meio' });
    const forma = formas(d.forma);
    const vence = campo('Vence em', 'vencimento', { tipo: 'data', valor: d.vencimento ?? (d.id ? '' : somarDias(hoje(), 7)), classe: 'meio', falta: falta.includes('vencimento') });
    const mostrar = (sim) => { quandoPagou.hidden = !sim; forma.hidden = !sim; vence.hidden = sim; };
    mostrar(pago);
    return {
      corpo: h('div.formulario', {},
        escolha('tipo', [['saida', 'Saiu dinheiro'], ['entrada', 'Entrou dinheiro']], tipo, { rotulo: 'Tipo', aoMudar: (v) => {
          tipo = v;
          categoria.querySelector('select').replaceChildren(...nomes(cats(), 'Escolher sozinho').map(([x, t]) => h('option', { value: String(x) }, t)));
        } }),
        campo('Valor', 'valor', { tipo: 'dinheiro', valor: d.valor, classe: 'meio', autofocus: !d.valor, falta: falta.includes('valor') }),
        campo('O que foi', 'descricao', { valor: d.descricao, placeholder: 'Ex.: conta de luz', classe: 'meio', maxlength: 200 }),
        escolha('situacao', [['pago', 'Já foi pago'], ['depois', 'Ainda não']], pago ? 'pago' : 'depois', { rotulo: 'Situação', aoMudar: (v) => mostrar(v === 'pago') }),
        quandoPagou, forma, vence, categoria,
        campoContato(contatos, d.contato_id, { classe: 'meio' }),
        campo('Observação', 'obs', { tipo: 'area', valor: d.obs, maxlength: 1000 })),
      rodape: [d.id && h('button.botao.perigo.longe', { type: 'button', onclick: async () => {
        if (!(await confirmar('Excluir lançamento?', `"${d.descricao}", de ${dinheiro(d.valor)}, sai do sistema e não dá para desfazer.`))) return;
        try { await api.apagar(`lancamentos/${d.id}`); fechar(); feito('Lançamento excluído.'); } catch (e) { recado(e.message, { erro: true }); }
      } }, 'Excluir'), botaoVoltar(fechar), botaoSalvar()],
      enviar: async (form) => {
        const v = lerForm(form);
        const corpo = { ...v, pago_em: v.situacao === 'pago' ? v.pago_em ?? hoje() : null, vencimento: v.situacao === 'pago' ? d.vencimento ?? null : v.vencimento };
        await api.salvar('lancamentos', corpo, d.id);
        feito(v.situacao === 'pago' ? `${v.tipo === 'entrada' ? 'Entrou' : 'Saiu'} ${dinheiro(v.valor)}. Anotado.` : 'Conta guardada. Eu aviso no painel.');
      },
    };
  });
}

/** Dar baixa em uma conta. */
export function abrirBaixa(l, { valor, forma, data } = {}) {
  const entrada = l.tipo === 'entrada';
  janela(entrada ? 'Recebi esse dinheiro' : 'Paguei essa conta', (fechar) => {
    const certo = marcar(entrada ? 'Era só isso mesmo, não falta mais nada' : 'A conta veio com esse valor, não falta mais nada', 'valor_certo');
    const falta = h('div', { hidden: true }, h('p.aviso', {}), !l.negocio_id && certo);
    const ver = (v) => {
      falta.hidden = !(v > 0 && v < l.valor);
      falta.firstChild.textContent = `Ainda ${entrada ? 'falta receber' : 'falta pagar'} ${dinheiro(l.valor - v)}. Isso continua na lista.`;
    };
    if (valor) ver(valor);
    return {
      corpo: h('div.formulario', {},
        h('p', {}, h('b', {}, l.contato && l.negocio_id ? `${l.contato}: ${l.descricao}` : l.descricao), h('br'), h('span.suave', {}, `${dinheiro(l.valor)}, ${quando(l.vencimento, { venceu: true }).toLowerCase()}`)),
        campo('Valor', 'valor', { tipo: 'dinheiro', valor: valor ?? l.valor, oninput: (e) => ver(lerCentavos(e.target.value)) }), falta,
        campo('Data', 'data', { tipo: 'data', valor: data ?? hoje(), classe: 'meio' }), formas(forma || l.forma)),
      rodape: [botaoVoltar(fechar), botaoSalvar(entrada ? 'Recebi' : 'Paguei')],
      enviar: async (form) => {
        const r = await api.criar(`lancamentos/${l.id}/pagar`, lerForm(form));
        feito(r.falta ? `Anotado. Ainda falta ${dinheiro(r.falta)}.` : 'Anotado. Essa saiu da lista.', { acao: r.falta ? null : 'Desfazer', aoClicar: async () => { await api.criar(`lancamentos/${l.id}/reabrir`).catch((e) => recado(e.message, { erro: true })); recarregar(); } });
      },
    };
  });
}

export async function abrirFixa(d = {}) {
  const [categorias, contatos] = await Promise.all([api.ver('categorias'), api.ver('contatos')]);
  const tipo = d.tipo ?? 'saida';
  janela(d.id ? 'Mudar conta do mês' : 'Nova conta de todo mês', (fechar) => ({
    corpo: h('div.formulario', {},
      h('p.suave', {}, 'Aluguel, luz, internet: cadastre uma vez e ela aparece sozinha todo mês.'),
      campo('Qual conta', 'descricao', { valor: d.descricao, placeholder: 'Ex.: Aluguel do depósito', autofocus: !d.id }),
      campo('Valor', 'valor', { tipo: 'dinheiro', valor: d.valor, classe: 'meio', ajuda: 'Se muda todo mês, coloque uma média.' }),
      d.id ? campo('Vence todo dia', 'dia', { tipo: 'numero', valor: d.dia, classe: 'meio' }) : campo('Primeiro vencimento', 'primeiro', { tipo: 'data', valor: hoje(), classe: 'meio' }),
      campo('Categoria', 'categoria_id', { tipo: 'lista', valor: d.categoria_id, opcoes: nomes(categorias.filter((c) => c.tipo === tipo), 'Outras saídas'), classe: 'meio' }),
      campoContato(contatos, d.contato_id, { classe: 'meio' })),
    rodape: [d.id && h('button.botao.perigo.longe', { type: 'button', onclick: async () => {
      if (!(await confirmar('Parar essa conta?', 'As próximas não aparecem mais. O que já foi pago continua no histórico.', 'Parar conta'))) return;
      await api.apagar(`fixas/${d.id}`); fechar(); feito('Conta parada.');
    } }, 'Parar conta'), botaoVoltar(fechar), botaoSalvar()],
    enviar: async (form) => {
      const v = lerForm(form);
      if (d.id) {
        if (!Number.isInteger(v.dia) || v.dia < 1 || v.dia > 31) throw new Error('O dia do vencimento vai de 1 a 31.');
        v.primeiro = `2024-01-${String(v.dia).padStart(2, '0')}`;
      }
      await api.salvar('fixas', { ...v, tipo }, d.id);
      feito('Conta guardada. Ela aparece todo mês.');
    },
  }));
}

// ---------- Compra e venda ----------

export async function abrirNegocio(d = {}, falta = []) {
  const [listaM, contatos, especiais] = await Promise.all([api.ver('materiais'), api.ver('contatos'), api.ver('precos')]);
  let tipo = d.tipo ?? 'compra';
  const especial = (cliente, material) => especiais.find((p) => p.contato_id === cliente && p.material_id === material && p.operacao === tipo);
  const precoDe = (cliente, material) => {
    const e = especial(cliente, material);
    const m = listaM.find((x) => x.id === material);
    return e ? e.preco : (tipo === 'compra' ? m?.preco_compra : m?.preco_venda) || null;
  };

  janela(d.id ? (tipo === 'compra' ? 'Mudar compra' : 'Mudar venda') : 'Pesar e registrar', (fechar) => {
    const linhas = h('div.linhas');
    const total = h('b', {}, dinheiro(0));
    const cliente = campoContato(contatos, d.contato_id, { classe: 'meio', onchange: () => trocarPrecos() });
    const idCliente = () => Number(cliente.querySelector('select').value) || null;
    const itens = [];

    const somar = () => { total.textContent = dinheiro(itens.reduce((s, i) => s + (i.valor() ?? 0), 0)); };
    const trocarPrecos = () => { for (const i of itens) i.precoNovo(); somar(); };

    function linha(item = {}) {
      const material = comNovo('Material', '', listaM, { vazio: 'Escolha', valor: item.material_id, falta: falta.includes('material') && !item.material_id, cadastrar: () => abrirMaterial(null, { rapido: true }), onchange: () => { eu.precoNovo(true); somar(); } });
      const qtd = campo('Peso (kg)', '', { tipo: 'numero', valor: item.qtd, oninput: () => { mostrar(); somar(); } });
      const valor = campo('Preço', '', { tipo: 'preco', valor: item.preco, falta: falta.includes('preco') && !item.preco, oninput: () => { mostrar(); somar(); } });
      const soma = h('div.total', {}, dinheiro(0));
      const nota = h('div.nota');
      const [elM, elQ, elP] = [material.querySelector('select'), qtd.querySelector('input'), valor.querySelector('input')];
      elM.setAttribute('aria-label', 'Material');
      const lerPreco = () => { const n = lerNumero(elP.value); return n === null ? null : Math.round(n * 10000) / 100; };
      const eu = {
        el: null,
        valor: () => { const [q, p] = [lerNumero(elQ.value), lerPreco()]; return q > 0 && p !== null ? Math.round(q * p) : null; },
        /** Troca pelo preço certo do cliente, sem apagar o que foi digitado à mão. */
        precoNovo: (trocou) => {
          const certo = precoDe(idCliente(), Number(elM.value));
          if (trocou || !elP.value || elP.dataset.sozinho === '1') { elP.value = paraCampo(certo); elP.dataset.sozinho = '1'; elP.classList.remove('falta'); }
          mostrar();
        },
        ler: () => {
          const r = { material_id: Number(elM.value) || null, qtd: lerNumero(elQ.value), preco: lerPreco() };
          for (const [el, ruim] of [[elM, !r.material_id], [elQ, !(r.qtd > 0)], [elP, r.preco === null]]) el.classList.toggle('falta', ruim);
          return r.material_id && r.qtd > 0 && r.preco !== null ? r : null;
        },
        usado: () => !!(elM.value || elQ.value),
      };
      const mostrar = () => {
        const m = listaM.find((x) => x.id === Number(elM.value));
        qtd.querySelector('label').textContent = !m || m.unidade === 'kg' ? 'Peso (kg)' : `Quantidade (${m.unidade})`;
        soma.textContent = dinheiro(eu.valor() ?? 0);
        const c = contatos.find((x) => x.id === idCliente());
        const [certo, digitado] = [precoDe(c?.id, m?.id), lerPreco()];
        nota.replaceChildren();
        if (m && c && digitado > 0 && digitado !== certo) {
          nota.append(certo ? `O preço ${especial(c.id, m.id) ? 'combinado' : 'normal'} é ${preco(certo)}. ` : '', h('button.limpo', { type: 'button', onclick: async () => {
            try {
              await api.mudar('precos', { contato_id: c.id, material_id: m.id, operacao: tipo, preco: digitado });
              const e = especial(c.id, m.id);
              if (e) e.preco = digitado; else especiais.push({ contato_id: c.id, material_id: m.id, operacao: tipo, preco: digitado });
              mostrar(); recado(`Guardado: ${m.nome} a ${preco(digitado)} com ${c.nome}.`);
            } catch (e) { recado(e.message, { erro: true }); }
          } }, `Guardar ${preco(digitado)} como preço combinado com ${c.nome}`));
        } else if (m && c && especial(c.id, m.id)) nota.append(`Preço combinado com ${c.nome}.`);
      };
      elP.addEventListener('input', () => { elP.dataset.sozinho = '0'; });
      eu.el = h('div.linha-item', {}, material, qtd, valor, soma,
        h('button.redondo', { type: 'button', 'aria-label': 'Tirar este material', onclick: () => { if (itens.length === 1) return; itens.splice(itens.indexOf(eu), 1); eu.el.remove(); somar(); } }, icone('fechar')), nota);
      itens.push(eu); linhas.append(eu.el);
      if (!item.preco && item.material_id) eu.precoNovo();
      mostrar();
      return elM;
    }

    const inicial = d.situacao ?? (d.parcelas ? (d.em_aberto ? 'depois' : 'pago') : 'pago');
    const parte = campo('Quanto foi pago agora', 'pago_agora', { tipo: 'dinheiro', valor: d.pago_agora, classe: 'meio' });
    const vence = campo('O resto fica para', 'vencimento', { tipo: 'data', valor: d.vencimento ?? d.parcelas?.find((p) => !p.pago_em)?.vencimento ?? somarDias(hoje(), 7), classe: 'meio', falta: falta.includes('vencimento') });
    const forma = formas(d.forma ?? d.parcelas?.[0]?.forma ?? '');
    const situacoes = h('div');
    const mostrarPagamento = (v) => { parte.hidden = v !== 'parte'; vence.hidden = v === 'pago'; forma.hidden = v === 'depois'; vence.querySelector('label').textContent = v === 'parte' ? 'O resto fica para' : tipo === 'compra' ? 'Vou pagar em' : 'Vai me pagar em'; };
    const desenharTipo = (v) => {
      tipo = v;
      const atual = situacoes.querySelector('input')?.value ?? inicial;
      situacoes.replaceChildren(escolha('situacao', tipo === 'compra' ? [['pago', 'Paguei tudo'], ['parte', 'Paguei uma parte'], ['depois', 'Pago depois']] : [['pago', 'Recebi tudo'], ['parte', 'Recebi uma parte'], ['depois', 'Recebo depois']], atual, { rotulo: 'Pagamento', aoMudar: mostrarPagamento }));
      mostrarPagamento(atual);
      if (itens.length) trocarPrecos();
    };
    desenharTipo(tipo);
    for (const i of d.itens ?? [{ material_id: d.material_id, qtd: d.qtd, preco: d.preco }]) linha(i);
    somar();

    return {
      corpo: h('div.formulario', {},
        escolha('tipo', [['compra', 'Comprei material'], ['venda', 'Vendi material']], tipo, { rotulo: 'Tipo', aoMudar: desenharTipo }),
        cliente, campo('Data', 'data', { tipo: 'data', valor: d.data ?? hoje(), classe: 'meio' }),
        linhas, h('div', {}, botao('Outro material', () => linha().focus(), { desenho: 'mais', classe: 'pequeno' })),
        h('div.total-visor', {}, h('span', {}, 'Total'), total),
        situacoes, parte, vence, forma,
        campo('Observação', 'obs', { valor: d.obs, maxlength: 1000 })),
      rodape: [botaoVoltar(fechar), botaoSalvar('Registrar')],
      enviar: async (form) => {
        const usados = itens.filter((i, k) => i.usado() || k === 0);
        const lidos = usados.map((i) => i.ler());
        if (lidos.includes(null)) throw new Error('Falta material, peso ou preço no que está em vermelho.');
        const r = await api.salvar('negocios', { ...lerForm(form), itens: lidos }, d.id);
        feito(`${tipo === 'compra' ? 'Compra' : 'Venda'} de ${dinheiro(r.total)} registrada.`, { acao: 'Ver recibo', aoClicar: () => verNegocio(r.id) });
      },
    };
  }, { larga: true });
}

const topoDoRecibo = (config, titulo, data) => h('div.topo', {}, h('div', {}, h('b', {}, config.empresa), config.telefone && h('div', {}, config.telefone)), h('div', {}, h('b', {}, titulo), h('div', {}, dataBr(data))));

export async function verNegocio(id) {
  const [n, config] = await Promise.all([api.ver(`negocios/${id}`), api.ver('config')]);
  const compra = n.tipo === 'compra';
  const texto = [`*${config.empresa}*`, `${compra ? 'Compra' : 'Venda'} de material em ${dataBr(n.data)}`, ...n.itens.map((i) => `${i.material}: ${quantidade(i.qtd)} ${i.unidade} x ${preco(i.preco)} = ${dinheiro(i.total)}`), `*Total: ${dinheiro(n.total)}*`, n.em_aberto ? `Em aberto: ${dinheiro(n.em_aberto)}` : 'Pago'].join('\n');
  janela(compra ? 'Compra de material' : 'Venda de material', (fechar) => ({
    corpo: [
      h('div.recibo', {}, topoDoRecibo(config, `Recibo ${n.id}`, n.data),
        h('p', {}, n.contato ? `${compra ? 'Comprado de' : 'Vendido para'}: ${n.contato}` : 'Sem cliente anotado'),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Material'), h('th.n', {}, 'Quantidade'), h('th.n', {}, 'Preço'), h('th.n', {}, 'Total'))),
          h('tbody', {}, n.itens.map((i) => h('tr', {}, h('td', {}, i.material), h('td.n', {}, `${quantidade(i.qtd)} ${i.unidade}`), h('td.n', {}, preco(i.preco)), h('td.n', {}, dinheiro(i.total)))))),
        h('div.soma', {}, h('b', {}, `Total: ${dinheiro(n.total)}`), n.parcelas.map((p) => h('span', {}, p.pago_em ? `Pago em ${dataBr(p.pago_em)}${p.forma ? ` (${nomeForma(p.forma)})` : ''}: ${dinheiro(p.valor)}` : `Em aberto, para ${dataBr(p.vencimento)}: ${dinheiro(p.valor)}`))),
        n.obs && h('p', {}, n.obs), h('div.assina', {}, 'Assinatura')),
    ],
    rodape: [
      h('button.botao.perigo.longe', { type: 'button', onclick: async () => {
        if (!(await confirmar('Excluir este registro?', `${dinheiro(n.total)} saem do caixa e do estoque como se não tivesse acontecido. Não dá para desfazer.`))) return;
        await api.apagar(`negocios/${id}`); fechar(); feito('Registro excluído.');
      } }, 'Excluir'),
      n.parcelas.length < 2 && botao('Mudar', () => { fechar(); abrirNegocio(n); }),
      botaoZap(n.contato_telefone, texto), botao('Imprimir', imprimir, { classe: 'cheio', desenho: 'imprimir' }),
    ],
  }), { larga: true });
}

// ---------- Clientes e materiais ----------

/** Devolve o que foi cadastrado (usado pelos botões "+"). */
export const abrirContato = (d, { rapido } = {}) =>
  new Promise((ok) => {
    let criado = null;
    const v = d ?? {};
    janela(v.id ? 'Mudar cliente' : 'Novo cliente', (fechar) => ({
      corpo: h('div.formulario', {},
        campo('Nome', 'nome', { valor: v.nome, autofocus: true, maxlength: 120 }),
        escolha('tipo', [['fornecedor', 'Me vende material'], ['comprador', 'Compra de mim'], ['ambos', 'Os dois']], v.tipo ?? 'fornecedor', { rotulo: 'Tipo de cliente' }),
        campo('Telefone ou WhatsApp', 'telefone', { valor: v.telefone, type: 'tel', classe: rapido ? '' : 'meio' }),
        !rapido && campo('CPF ou CNPJ', 'documento', { valor: v.documento, classe: 'meio' }),
        !rapido && campo('Endereço', 'endereco', { valor: v.endereco }),
        !rapido && campo('O que precisa lembrar dele', 'obs', { tipo: 'area', valor: v.obs, placeholder: 'Ex.: buscar toda segunda, portão dos fundos' })),
      rodape: [v.id && h('button.botao.perigo.longe', { type: 'button', onclick: async () => {
        if (!(await confirmar(`Excluir ${v.nome}?`, 'Some da lista de clientes. O que já foi comprado e vendido continua nos relatórios.'))) return;
        await api.apagar(`contatos/${v.id}`); fechar(); recado('Cliente excluído.'); irPara('clientes');
      } }, 'Excluir'), botaoVoltar(fechar), botaoSalvar()],
      enviar: async (form) => {
        const dados = lerForm(form);
        const r = await api.salvar('contatos', dados, v.id);
        criado = { id: r.id, nome: dados.nome, tipo: dados.tipo };
        if (!rapido) { recado('Cliente guardado.'); if (v.id) recarregar(); else irPara(`clientes/${r.id}`); }
      },
    }), { aoFechar: () => ok(criado) });
  });

const UNIDADES = [['kg', 'Quilo (kg)'], ['tonelada', 'Tonelada'], ['unidade', 'Unidade'], ['litro', 'Litro'], ['saco', 'Saco']];
export const abrirMaterial = (d, { rapido } = {}) =>
  new Promise((ok) => {
    let criado = null;
    const v = d ?? {};
    janela(v.id ? 'Mudar material' : 'Novo material', (fechar) => ({
      corpo: h('div.formulario', {},
        campo('Nome', 'nome', { valor: v.nome, placeholder: 'Ex.: Cobre mel', autofocus: true, classe: 'meio' }),
        campo('Medida', 'unidade', { tipo: 'lista', valor: v.unidade ?? 'kg', opcoes: UNIDADES, classe: 'meio' }),
        campo('Quanto eu pago', 'preco_compra', { tipo: 'preco', valor: v.preco_compra || null, classe: 'meio fica' }),
        campo('Por quanto eu vendo', 'preco_venda', { tipo: 'preco', valor: v.preco_venda || null, classe: 'meio fica' }),
        campo('Observação', 'obs', { tipo: 'area', valor: v.obs })),
      rodape: [v.id && h('button.botao.perigo.longe', { type: 'button', onclick: async () => {
        if (!(await confirmar(`Excluir ${v.nome}?`, 'Some da lista de materiais. O histórico continua nos relatórios.'))) return;
        await api.apagar(`materiais/${v.id}`); fechar(); recado('Material excluído.'); irPara('materiais');
      } }, 'Excluir'), botaoVoltar(fechar), botaoSalvar()],
      enviar: async (form) => {
        const dados = lerForm(form);
        const r = await api.salvar('materiais', { ...dados, preco_compra: dados.preco_compra ?? 0, preco_venda: dados.preco_venda ?? 0 }, v.id);
        criado = { ...dados, id: r.id };
        if (!rapido) feito('Material guardado.');
      },
    }), { aoFechar: () => ok(criado) });
  });

/**
 * Um ou vários preços de uma vez, vindos de uma frase ou de uma foto de tabela.
 * Sem cliente, muda o preço normal do material.
 */
export async function abrirPrecos(d = {}, falta = [], { foto } = {}) {
  const [contatos, materiais, especiais] = await Promise.all([api.ver('contatos'), api.ver('materiais'), api.ver('precos')]);
  janela(foto ? 'Preços da foto' : 'Cadastrar preço', (fechar) => {
    let operacao = d.operacao ?? '';
    const caixaCliente = campoContato(contatos, d.contato_id, { falta: falta.includes('contato'), onchange: () => { for (const l of linhas) l.mostrar(); } });
    const cliente = caixaCliente.querySelector('select');
    cliente.options[0].textContent = 'Nenhum: é o preço normal, para todos';
    if (d.contato_novo) {
      cliente.append(h('option', { value: 'novo' }, `${d.contato_novo} (novo, vou cadastrar)`));
      if (!d.contato_id) cliente.value = 'novo';
    }
    const caixa = h('div.linhas');
    const linhas = [];

    function linha(i = {}) {
      // Na foto sempre dá para criar com o nome lido: "Cobre mel" pode não ser o mesmo que "Cobre".
      const novo = i.novo && !materiais.some((m) => !semDiferenca(i.novo, m.nome)) ? i.novo : !i.material_id && i.material;
      const material = h('select', { 'aria-label': 'Material', onchange: () => { material.classList.remove('falta'); eu.mostrar(); } },
        [['', foto ? 'Não usar esta linha' : 'Escolha o material'], ...materiais.map((m) => [m.id, m.nome]), ...(novo ? [['novo', `${novo} (novo)`]] : [])].map(([v, t]) => h('option', { value: String(v) }, t)));
      material.value = i.material_id ? String(i.material_id) : novo ? 'novo' : '';
      const unidade = () => materiais.find((x) => String(x.id) === material.value)?.unidade ?? i.unidade ?? 'kg';
      if (!foto && !material.value && falta.includes('material')) material.classList.add('falta');
      const valor = h('input.entrada', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Preço', placeholder: '0,00', oninput: () => { valor.classList.remove('falta'); eu.mostrar(); } });
      valor.value = i.preco ? paraCampo(i.preco) : '';
      const nota = h('div.nota');
      const lerPreco = () => { const n = lerNumero(valor.value); return n > 0 ? Math.round(n * 10000) / 100 : null; };
      const eu = {
        mostrar: () => {
          const m = materiais.find((x) => String(x.id) === material.value);
          const especial = m && especiais.find((e) => String(e.contato_id) === cliente.value && e.material_id === m.id && e.operacao === operacao);
          const hoje_ = m && operacao ? especial?.preco ?? (operacao === 'compra' ? m.preco_compra : m.preco_venda) : null;
          const p = lerPreco();
          const longe = hoje_ && p && (p / hoje_ > 3 || p / hoje_ < 1 / 3);
          nota.replaceChildren(...[
            `Por ${unidade()}.`, foto && i.lido && semDiferenca(i.lido, m?.nome) ? ` Na foto: ${i.lido}.` : '', hoje_ ? ` Hoje é ${preco(hoje_)}${especial ? ', combinado' : ''}.` : '',
          ], longe ? h('b.confira', {}, ' Muito diferente do preço de hoje. Confira.') : '');
          valor.closest('.linha-item')?.classList.toggle('fora', !material.value);
        },
        ler: () => {
          if (!material.value && foto) return null;
          const r = { material_id: Number(material.value) || null, nome: material.value === 'novo' ? novo : materiais.find((m) => String(m.id) === material.value)?.nome, unidade: unidade(), preco: lerPreco() };
          material.classList.toggle('falta', !material.value); valor.classList.toggle('falta', !r.preco);
          if (!material.value || !r.preco) throw new Error(foto ? 'Falta preço no que está em vermelho. Se não quiser a linha, escolha "Não usar esta linha".' : 'Falta o material ou o preço no que está em vermelho.');
          return r;
        },
        el: null,
      };
      eu.el = h('div.linha-item.so-preco', {}, h('div.campo', {}, material), h('div.com-cifrao', {}, valor),
        h('button.redondo', { type: 'button', 'aria-label': 'Tirar esta linha', onclick: () => { if (linhas.length === 1) return; linhas.splice(linhas.indexOf(eu), 1); eu.el.remove(); } }, icone('fechar')), nota);
      linhas.push(eu); caixa.append(eu.el); eu.mostrar();
      return material;
    }
    for (const i of d.itens?.length ? d.itens : [{}]) linha(i);

    const lados = escolha('operacao', [['compra', 'É quanto eu pago'], ['venda', 'É por quanto eu vendo']], operacao, { rotulo: 'Compra ou venda', aoMudar: (v) => { operacao = v; lados.classList.remove('falta'); for (const l of linhas) l.mostrar(); } });
    if (!operacao) lados.classList.add('falta');
    return {
      corpo: h(foto ? 'div.com-foto' : 'div', {}, foto && h('img', { src: foto, alt: 'Foto enviada' }), h('div.formulario', {},
        foto && h('p.suave', {}, `Li ${linhas.length === 1 ? '1 preço' : `${linhas.length} preços`}. Confira com a foto antes de guardar.`),
        caixaCliente, h('div.campo', {}, h('span.rotulo', {}, 'Esse preço'), lados), caixa,
        !foto && h('div', {}, botao('Outro material', () => linha().focus(), { desenho: 'mais', classe: 'pequeno' })))),
      rodape: [botaoVoltar(fechar), botaoSalvar('Guardar')],
      enviar: async () => {
        if (!operacao) throw new Error('Escolha se é quanto você paga ou por quanto você vende.');
        const itens = linhas.map((l) => l.ler()).filter(Boolean);
        if (!itens.length) throw new Error('Nenhum material escolhido.');
        const repetido = itens.find((i, k) => itens.findIndex((x) => !semDiferenca(x.nome, i.nome)) !== k);
        if (repetido) throw new Error(`${repetido.nome} está em duas linhas. Deixe só uma.`);
        const novo = cliente.value === 'novo';
        await guardarPrecos({ contato_id: novo ? null : Number(cliente.value) || null, contato_novo: novo ? { nome: d.contato_novo, telefone: d.telefone } : null, operacao, itens });
      },
    };
  }, { larga: !!foto });
}
const semDiferenca = (lido, nome) => lido.trim().toLowerCase() !== (nome ?? '').trim().toLowerCase();
async function guardarPrecos(dados) {
  const r = await api.criar('precos/lote', dados);
  feito(`${r.quantos === 1 ? 'Preço guardado' : `${r.quantos} preços guardados`}.`, r.contato_id ? { acao: 'Ver cliente', aoClicar: () => irPara(`clientes/${r.contato_id}`) } : {});
}

export function abrirContagem(m) {
  janela(`Contar ${m.nome}`, (fechar) => ({
    corpo: h('div.formulario', {}, h('p', {}, `Pelo sistema tem ${quantidade(m.estoque)} ${m.unidade} no pátio. Pese ou conte e escreva quanto tem de verdade.`),
      campo(`Quanto tem agora (${m.unidade})`, 'qtd', { tipo: 'numero' }), campo('Motivo da diferença', 'motivo', { placeholder: 'Opcional. Ex.: quebra, umidade, erro de peso' })),
    rodape: [botaoVoltar(fechar), botaoSalvar('Acertar estoque')],
    enviar: async (form) => { const r = await api.criar(`materiais/${m.id}/contar`, lerForm(form)); feito(r.diferenca ? `Estoque acertado. Diferença de ${quantidade(r.diferenca)} ${m.unidade}.` : 'O estoque já estava certo.'); },
  }));
}

// ---------- Funcionários ----------

export async function abrirFuncionario(d = {}) {
  janela(d.id ? 'Mudar funcionário' : 'Novo funcionário', (fechar) => {
    let tipo = d.tipo_pagamento ?? 'mensal';
    const detalhes = h('div.formulario');
    const desenhar = () => detalhes.replaceChildren(
      campo(tipo === 'diaria' ? 'Valor de um dia' : { mensal: 'Salário do mês', quinzenal: 'Valor de cada quinzena', semanal: 'Valor da semana' }[tipo], 'valor', { tipo: 'dinheiro', valor: d.valor, classe: 'meio' }),
      tipo === 'diaria' ? h('p.suave.meio', {}, 'Você anota os dias trabalhados e o sistema soma.')
        : tipo === 'semanal' ? campo('Recebe toda', 'dia', { tipo: 'lista', valor: d.tipo_pagamento === 'semanal' ? d.dia : 5, opcoes: DIAS.map((x, i) => [i, x]), classe: 'meio' })
          : campo(tipo === 'mensal' ? 'Recebe no dia' : 'Primeiro dia (o outro é 15 dias depois)', 'dia', { tipo: 'numero', valor: d.dia || 5, classe: 'meio' }));
    desenhar();
    return {
      corpo: h('div.formulario', {},
        campo('Nome', 'nome', { valor: d.nome, autofocus: true, classe: 'meio' }), campo('O que faz', 'funcao', { valor: d.funcao, placeholder: 'Ex.: motorista, separador', classe: 'meio' }),
        h('div.campo', {}, h('span.rotulo', {}, 'Como recebe'), escolha('tipo_pagamento', [['mensal', 'Por mês'], ['quinzenal', 'Quinzena'], ['semanal', 'Semana'], ['diaria', 'Por dia']], tipo, { rotulo: 'Como recebe', aoMudar: (v) => { tipo = v; desenhar(); } })),
        detalhes, campo('Telefone', 'telefone', { valor: d.telefone, type: 'tel', classe: 'meio' }), campo('Chave Pix', 'pix', { valor: d.pix, classe: 'meio' }),
        campo('CPF (sai no recibo)', 'documento', { valor: d.documento, classe: 'meio' }), campo('Começou em', 'admissao', { tipo: 'data', valor: d.admissao, classe: 'meio' }), campo('Observação', 'obs', { tipo: 'area', valor: d.obs })),
      rodape: [d.id && h('button.botao.perigo.longe', { type: 'button', onclick: async () => {
        if (!(await confirmar(`Tirar ${d.nome} da equipe?`, 'Some da lista. Os pagamentos já feitos continuam nos relatórios.', 'Tirar da equipe'))) return;
        await api.apagar(`funcionarios/${d.id}`); fechar(); recado('Pronto.'); irPara('funcionarios');
      } }, 'Tirar da equipe'), botaoVoltar(fechar), botaoSalvar()],
      enviar: async (form) => { const r = await api.salvar('funcionarios', lerForm(form), d.id); recado('Funcionário guardado.'); if (d.id) recarregar(); else irPara(`funcionarios/${r.id}`); },
    };
  });
}

const ANOTAR = { vale: ['Dar vale', 'Sai do caixa agora e é descontado no próximo pagamento.'], diaria: ['Anotar dias trabalhados', 'Fica guardado até a hora de pagar.'], falta: ['Anotar falta', 'Coloque o valor do desconto, ou deixe em branco para só anotar.'], extra: ['Anotar extra', 'Hora extra, bônus ou ajuda: soma no próximo pagamento.'], desconto: ['Anotar desconto', 'Tira do próximo pagamento.'] };
export async function abrirAnotacao(tipo, f, d = {}, falta = []) {
  const lista = f ? null : await api.ver('funcionarios');
  if (lista && !lista.length) { recado('Cadastre o funcionário primeiro.', { erro: true }); return irPara('funcionarios'); }
  const [titulo, texto] = ANOTAR[tipo];
  return janela(f ? `${titulo}: ${f.nome}` : titulo, (fechar) => ({
    corpo: h('div.formulario', {}, h('p.suave', {}, texto),
      lista && campo('Funcionário', 'funcionario_id', { tipo: 'lista', valor: '', opcoes: nomes(lista, 'Escolha'), falta: falta.includes('funcionario') }),
      tipo === 'diaria' && campo('Quantos dias', 'qtd', { tipo: 'numero', valor: d.qtd ?? 1, classe: 'meio', ajuda: 'Meio dia é 0,5' }),
      tipo === 'diaria' ? campo('Valor de cada dia', 'valor', { tipo: 'dinheiro', valor: d.valor ?? (f?.tipo_pagamento === 'diaria' ? f.valor : null), classe: 'meio' }) : campo(tipo === 'falta' ? 'Desconto' : 'Valor', 'valor', { tipo: 'dinheiro', valor: d.valor || null, classe: 'meio', autofocus: true }),
      campo('Data', 'data', { tipo: 'data', valor: d.data ?? hoje(), classe: 'meio' }), tipo === 'vale' && formas(d.forma ?? 'dinheiro'), campo('Observação', 'obs', { valor: d.obs })),
    rodape: [botaoVoltar(fechar), botaoSalvar('Anotar')],
    enviar: async (form) => {
      const v = lerForm(form);
      const id = f?.id ?? v.funcionario_id;
      if (!id) throw new Error('Escolha o funcionário.');
      if (tipo === 'falta') v.valor ??= 0;
      await api.criar(`funcionarios/${id}/anotar`, { ...v, tipo });
      feito(tipo === 'vale' ? `Vale de ${dinheiro(v.valor)} anotado.` : 'Anotado.');
    },
  }));
}

const NOME_EVENTO = { vale: 'Vale', diaria: 'Dias trabalhados', extra: 'Extra', desconto: 'Desconto', falta: 'Falta' };
export const textoEvento = (e) => `${NOME_EVENTO[e.tipo]}${e.tipo === 'diaria' ? ` (${quantidade(e.qtd)})` : ''}${e.obs ? `: ${e.obs}` : ''}`;
export const somaEvento = (e) => ['extra', 'diaria'].includes(e.tipo);

export async function abrirPagamento(id) {
  const f = await api.ver(`funcionarios/${id}`);
  const porDia = f.tipo_pagamento === 'diaria';
  if (porDia && !f.abertos.some(somaEvento)) { recado(`Anote os dias que ${f.nome} trabalhou primeiro.`); return abrirAnotacao('diaria', f); }
  const marcados = new Set(f.abertos.map((e) => e.id));
  return janela(`Pagar ${f.nome}`, (fechar) => {
    const total = h('b');
    const base = !porDia && campo('Salário', 'base', { tipo: 'dinheiro', valor: f.valor, oninput: () => somar(), ajuda: f.proximo_pagamento ? `Pagamento de ${dataBr(f.proximo_pagamento)}` : null });
    const somar = () => {
      const s = (base ? lerCentavos(base.querySelector('input').value) ?? 0 : 0) + f.abertos.filter((e) => marcados.has(e.id)).reduce((x, e) => x + (somaEvento(e) ? e.valor : -e.valor), 0);
      total.textContent = dinheiro(s);
    };
    somar();
    return {
      corpo: h('div.formulario', {}, base,
        f.abertos.length > 0 && h('div.campo', {}, h('span.rotulo', {}, 'Entra neste pagamento'), h('ul.lista', {}, f.abertos.map((e) => h('li', {},
          h('label.marcar.corpo', {}, h('input', { type: 'checkbox', checked: true, onchange: (ev) => { if (ev.target.checked) marcados.add(e.id); else marcados.delete(e.id); somar(); } }), h('span', {}, textoEvento(e), h('span.suave.menor', {}, `  ${dataBr(e.data)}`))),
          h('span.valor', {}, `${somaEvento(e) ? '+' : '−'} ${dinheiro(e.valor)}`))))),
        h('div.total-visor', {}, h('span', {}, 'Vai receber'), total),
        f.pix && h('p.suave', {}, `Pix: ${f.pix}`),
        campo('Data', 'data', { tipo: 'data', valor: hoje(), classe: 'meio' }), formas('pix'),
        h('p.suave.menor', {}, 'Este controle não calcula INSS, FGTS, férias nem 13º. Isso é com o contador.')),
      rodape: [botaoVoltar(fechar), botaoSalvar('Registrar pagamento')],
      enviar: async (form) => {
        const v = lerForm(form);
        const r = await api.criar(`funcionarios/${id}/pagar`, { ...v, forma: v.forma ?? 'dinheiro', eventos: [...marcados] });
        feito(`Pagamento de ${dinheiro(r.total)} registrado.`, { acao: 'Ver recibo', aoClicar: () => verPagamento(r.id) });
      },
    };
  });
}

export async function verPagamento(id) {
  const [p, config] = await Promise.all([api.ver(`pagamentos/${id}`), api.ver('config')]);
  janela('Recibo de pagamento', (fechar) => ({
    corpo: h('div.recibo', {}, topoDoRecibo(config, 'Recibo de pagamento', p.data),
      h('p', {}, `Funcionário: ${p.nome}${p.funcao ? `, ${p.funcao}` : ''}`), p.documento && h('p', {}, `CPF: ${p.documento}`),
      h('table', {}, h('tbody', {},
        p.tipo_pagamento !== 'diaria' && h('tr', {}, h('td', {}, 'Salário'), h('td.n', {}, dinheiro(p.base))),
        p.eventos.map((e) => h('tr', {}, h('td', {}, `${textoEvento(e)} em ${dataBr(e.data)}`), h('td.n', {}, `${somaEvento(e) ? '' : '− '}${dinheiro(e.valor)}`))))),
      h('div.soma', {}, h('b', {}, `Recebeu: ${dinheiro(p.total)}`), h('span', {}, nomeForma(p.forma))), h('div.assina', {}, p.nome)),
    rodape: [h('button.botao.perigo.longe', { type: 'button', onclick: async () => {
      if (!(await confirmar('Desfazer este pagamento?', 'O dinheiro volta para o caixa e os vales e dias ficam em aberto de novo.', 'Desfazer'))) return;
      try { await api.apagar(`pagamentos/${id}`); fechar(); feito('Pagamento desfeito.'); } catch (e) { recado(e.message, { erro: true }); }
    } }, 'Desfazer'), botao('Imprimir', imprimir, { classe: 'cheio', desenho: 'imprimir' })],
  }));
}

// ---------- Agenda e caderno ----------

export function abrirTarefa(d = {}, falta = []) {
  janela(d.id ? 'Mudar lembrete' : 'Novo lembrete', (fechar) => ({
    corpo: h('div.formulario', {},
      campo('O que precisa lembrar', 'titulo', { valor: d.titulo, placeholder: 'Ex.: buscar papelão no mercado', autofocus: true }),
      campo('Dia', 'data', { tipo: 'data', valor: d.data, classe: 'meio fica', ajuda: 'Sem dia também pode.', falta: falta.includes('data') }), campo('Hora', 'hora', { tipo: 'hora', valor: d.hora, classe: 'meio fica' }),
      campo('Repete', 'repetir', { tipo: 'lista', valor: d.repetir ?? 'nao', opcoes: [['nao', 'Não repete'], ['diaria', 'Todo dia'], ['semanal', 'Toda semana'], ['mensal', 'Todo mês']] }),
      marcar('É importante', 'importante', { valor: d.importante }), campo('Detalhes', 'detalhes', { tipo: 'area', valor: d.detalhes })),
    rodape: [d.id && h('button.botao.perigo.longe', { type: 'button', onclick: async () => { await api.apagar(`tarefas/${d.id}`); fechar(); feito('Lembrete excluído.', { acao: 'Desfazer', aoClicar: async () => { await api.criar('tarefas', d); recarregar(); } }); } }, 'Excluir'), botaoVoltar(fechar), botaoSalvar()],
    enviar: async (form) => { await api.salvar('tarefas', { ...lerForm(form), contato_id: d.contato_id }, d.id); feito('Lembrete guardado. Pode tirar da cabeça.'); },
  }));
}

export function abrirNota(d = {}) {
  janela(d.id ? 'Mudar anotação' : 'Nova anotação', (fechar) => ({
    corpo: h('div.formulario', {}, campo('Anotação', 'texto', { tipo: 'area', valor: d.texto, rows: 8, autofocus: true }), marcar('Deixar no topo', 'fixada', { valor: d.fixada })),
    rodape: [d.id && h('button.botao.perigo.longe', { type: 'button', onclick: async () => { await api.apagar(`notas/${d.id}`); fechar(); feito('Anotação excluída.', { acao: 'Desfazer', aoClicar: async () => { await api.criar('notas', d); recarregar(); } }); } }, 'Excluir'), botaoVoltar(fechar), botaoSalvar()],
    enviar: async (form) => { await api.salvar('notas', lerForm(form), d.id); feito('Anotação guardada.'); },
  }));
}

// ---------- O que o sistema entendeu da frase ----------

const abrirPreenchido = ({ tipo, dados, falta }) => ({
  lancamento: () => abrirLancamento({ ...dados, pago: true }, falta), conta: () => abrirLancamento({ ...dados, pago: false }, falta),
  compra: () => abrirNegocio({ ...dados, tipo: 'compra' }, falta), venda: () => abrirNegocio({ ...dados, tipo: 'venda' }, falta),
  vale: () => abrirAnotacao('vale', dados.funcionario_id ? { id: dados.funcionario_id, nome: dados.nome } : null, dados, falta),
  falta: () => abrirAnotacao('falta', { id: dados.funcionario_id, nome: dados.nome }, dados), diaria: () => api.ver(`funcionarios/${dados.funcionario_id}`).then((f) => abrirAnotacao('diaria', f, dados)),
  tarefa: () => abrirTarefa(dados, falta), nota: () => abrirNota(dados),
  cliente: async () => abrirContato(dados.id ? { ...await api.ver(`contatos/${dados.id}`), ...preenchidos(dados) } : dados), material: () => abrirMaterial(dados),
  preco: () => abrirPrecos(dados, falta), funcionario: () => abrirFuncionario(dados),
})[tipo]();
/** Só o que foi dito; o resto do cadastro continua como está. */
const preenchidos = (d) => Object.fromEntries(Object.entries(d).filter(([, v]) => v));
const LADO_DO_CLIENTE = { fornecedor: 'vende material para você', comprador: 'compra de você', ambos: 'compra e vende' };

const REPETE = { diaria: 'todo dia', semanal: 'toda semana', mensal: 'todo mês' };
function explicar({ tipo, dados: d }) {
  const forma = d.forma ? [['Como', nomeForma(d.forma)]] : [];
  const cliente = d.contato ? [['Cliente', d.contato]] : [];
  switch (tipo) {
    case 'lancamento': return [d.tipo === 'entrada' ? 'Entrou dinheiro' : 'Saiu dinheiro', [['Valor', dinheiro(d.valor)], ['O que foi', d.descricao], ['Data', quando(d.data)], ...cliente, ...forma]];
    case 'conta': return [d.tipo === 'entrada' ? 'Vou receber' : 'Tenho que pagar', [['Valor', dinheiro(d.valor)], ['O que é', d.descricao], ['Para', quando(d.vencimento)], ...(d.contato !== d.descricao ? cliente : [])]];
    case 'compra': case 'venda': return [tipo === 'compra' ? 'Comprei material' : 'Vendi material', [['Total', dinheiro(Math.round(d.qtd * d.preco))], ['Material', d.material], ['Quantidade', `${quantidade(d.qtd)} ${d.unidade}`], ['Preço', `${preco(d.preco)}${d.especial ? ' (combinado)' : ''}`], ...cliente, ['Data', quando(d.data)], ['Pagamento', d.situacao === 'depois' ? `fica para ${dataBr(d.vencimento)}` : 'já pago'], ...forma]];
    case 'vale': return ['Dar vale', [['Funcionário', d.nome], ['Valor', dinheiro(d.valor)], ['Data', quando(d.data)], ...forma]];
    case 'falta': return ['Anotar falta', [['Funcionário', d.nome], ['Data', quando(d.data)]]];
    case 'diaria': return ['Dias trabalhados', [['Funcionário', d.nome], ['Dias', quantidade(d.qtd)], ['Data', quando(d.data)]]];
    case 'tarefa': return ['Lembrete', [['Lembrar de', d.titulo], ['Quando', d.data ? `${quando(d.data)}${d.hora ? ` às ${d.hora}` : ''}` : 'sem dia marcado'], ...(REPETE[d.repetir] ? [['Repete', REPETE[d.repetir]]] : []), ...(d.importante ? [['Importante', 'sim']] : [])]];
    case 'cliente': return [d.id ? 'Mudar cliente' : 'Cadastrar cliente', [['Nome', d.nome], ...(d.telefone ? [['Telefone', d.telefone]] : []), ...(d.endereco ? [['Endereço', d.endereco]] : []), ...(d.tipo ? [['Ele', LADO_DO_CLIENTE[d.tipo]]] : [])]];
    case 'material': return ['Cadastrar material', [['Nome', d.nome], ...(d.preco_compra ? [['Você paga', `${preco(d.preco_compra)} por ${d.unidade}`]] : []), ...(d.preco_venda ? [['Você vende', `${preco(d.preco_venda)} por ${d.unidade}`]] : [])]];
    case 'preco': return [d.contato || d.contato_novo ? 'Preço combinado' : 'Preço normal, para todos', [...(d.contato_novo ? [['Cliente', `${d.contato_novo} (novo, vou cadastrar)`]] : cliente), ['O preço é', d.operacao === 'compra' ? 'quanto você paga' : 'por quanto você vende'],
      ...d.itens.map((i) => [i.material, `${preco(i.preco)} por ${i.unidade}${i.atual && i.atual !== i.preco ? ` (hoje é ${preco(i.atual)})` : ''}`])]];
    default: return ['Anotar no caderno', [['Anotação', d.texto]]];
  }
}

const gravar = ({ tipo, dados: d }) => ({
  lancamento: () => api.criar('lancamentos', { ...d, pago_em: d.data }), conta: () => api.criar('lancamentos', d),
  compra: () => api.criar('negocios', { ...d, tipo, itens: [d] }), venda: () => api.criar('negocios', { ...d, tipo, itens: [d] }),
  vale: () => api.criar(`funcionarios/${d.funcionario_id}/anotar`, { ...d, tipo }), falta: () => api.criar(`funcionarios/${d.funcionario_id}/anotar`, { ...d, tipo }),
  diaria: () => api.criar(`funcionarios/${d.funcionario_id}/anotar`, { ...d, tipo }), tarefa: () => api.criar('tarefas', d), nota: () => api.criar('notas', d),
  cliente: async () => (d.id ? api.mudar(`contatos/${d.id}`, { ...await api.ver(`contatos/${d.id}`), ...preenchidos(d) }) : api.criar('contatos', d)),
  material: () => api.criar('materiais', { ...d, preco_compra: d.preco_compra ?? 0, preco_venda: d.preco_venda ?? 0 }),
  preco: () => api.criar('precos/lote', { ...d, contato_novo: d.contato_novo ? { nome: d.contato_novo, telefone: d.telefone } : null, itens: d.itens.map((i) => ({ ...i, nome: i.material })) }),
})[tipo]();

/** Uma frase com vários assuntos: mostra todos e grava os que ficarem marcados. */
function mostrarVarios(itens) {
  const linhas = itens.map((p) => {
    const [titulo, partes] = p.falta.length ? ['', []] : explicar(p);
    const marca = h('input', { type: 'checkbox', checked: !p.falta.length });
    const el = p.falta.length
      ? h('div.marcar', {}, h('span', {}, h('b', {}, 'Falta completar: '), p.dados.descricao ?? p.dados.titulo ?? (p.tipo === 'preco' ? ['preço', ...p.dados.itens.map((i) => i.material), p.dados.contato ?? p.dados.contato_novo].filter(Boolean).join(', ') : null) ?? p.dados.material ?? p.dados.contato_novo ?? p.dados.contato ?? p.dados.nome ?? 'um registro', ' ', h('button.limpo', { type: 'button', onclick: () => { el.remove(); abrirPreenchido(p); } }, 'Completar')))
      : h('label.marcar', {}, marca, h('span', {}, h('b', {}, titulo), h('br'), partes.map(([t, v]) => `${t}: ${v}`).join('. ')));
    return { p, marca, el };
  });
  return janela(`Entendi ${itens.length} coisas`, (fechar) => ({
    corpo: h('div.varios', {}, linhas.map((l) => l.el)),
    rodape: [botaoVoltar(fechar, 'Deixa pra lá'), botaoSalvar('Confirmar')],
    enviar: async () => {
      const usar = linhas.filter((l) => !l.p.falta.length && l.marca.checked && l.el.isConnected);
      if (!usar.length) throw new Error('Marque o que é para guardar.');
      for (const l of usar) {
        await gravar(l.p);
        // Se um der erro no meio, o que já foi guardado não vai de novo.
        l.marca.checked = false; l.marca.disabled = true;
      }
      const resta = linhas.some((l) => l.p.falta.length && l.el.isConnected);
      feito(usar.length === 1 ? 'Anotado.' : `${usar.length} coisas anotadas.`);
      return !resta;
    },
  }));
}

/** O que a voz diz quando a janela de conferir abre. */
function falarProposta(p) {
  if (p.tipo === 'varios') return responderFalando(`Entendi ${p.dados.itens.length} coisas. Confira na tela e aperte confirmar.`);
  if (p.falta.length || p.tipo === 'pagamento') return responderFalando('Falta completar uma parte. Confira na tela.');
  const [titulo, partes] = explicar(p);
  return responderFalando(`${titulo}. ${partes.map(([t, v]) => (t === 'Ele' ? `Ele ${v}` : t === 'O preço é' ? `É ${v}` : /^(Material|Cliente|Valor|Lembrar de|Quando|O que foi|O que é|Data|Nome|Anotação|Funcionário)$/.test(t) ? v : `${t}: ${v}`)).join('. ')}. Posso guardar?`);
}

/** Mostra o que foi entendido. Só grava depois do "Confirmar". */
export function mostrarProposta(p, { voz = false } = {}) {
  const { tipo, dados: d, falta } = p;
  if (voz) falarProposta(p);
  if (tipo === 'varios') return mostrarVarios(d.itens);
  if (tipo === 'cliente' && d.id && !d.telefone && !d.endereco) { recado(`${d.nome} já está cadastrado.`); return irPara(`clientes/${d.id}`); }
  if (tipo === 'pagamento') return abrirPagamento(d.funcionario_id);
  if (falta.length || tipo === 'diaria') return abrirPreenchido(p);
  const abertas = d.em_aberto ?? [];
  const [titulo, itens] = explicar(p);
  let baixa = abertas[0] ?? null;
  return janela(titulo, (fechar) => ({
    corpo: h('div.formulario', {},
      h('dl.resumo', {}, itens.map(([t, v]) => h('div', {}, h('dt', {}, t), h('dd', {}, v)))),
      abertas.length > 0 && h('fieldset.campo', {}, h('legend.forte', {}, d.tipo === 'entrada' ? 'É de alguma destas que estavam para receber?' : 'É alguma destas contas que já estavam marcadas?'),
        [...abertas, null].map((a) => h('label.marcar', {}, h('input', { type: 'radio', name: 'qual', checked: a === baixa, onchange: () => { baixa = a; } }),
          h('span', {}, a ? `${a.descricao}, ${dinheiro(a.valor)} (${quando(a.vencimento, { venceu: true }).toLowerCase()})` : 'Não, é outra coisa'))))),
    rodape: [botaoVoltar(fechar, 'Deixa pra lá'), botao('Mudar', () => { fechar(); abrirPreenchido(p); }), botaoSalvar('Confirmar')],
    enviar: async () => {
      if (baixa) {
        // Mesmo valor: dá baixa direto. Valor diferente: pergunta se ficou faltando.
        if (d.valor === baixa.valor) { await api.criar(`lancamentos/${baixa.id}/pagar`, { data: d.data, forma: d.forma }); feito('Anotado. Essa conta saiu da lista.'); } else { const l = await api.ver(`lancamentos/${baixa.id}`); setTimeout(() => abrirBaixa(l, d)); }
        return true;
      }
      const r = await gravar(p);
      feito('Anotado. Pode tirar da cabeça.', ['compra', 'venda'].includes(tipo) ? { acao: 'Ver recibo', aoClicar: () => verNegocio(r.id) } : {});
      return true;
    },
  }));
}
