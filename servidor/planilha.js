// Lê a planilha antiga (JS_Reciclagem_Controle.xlsx) sem precisar de nenhum programa a mais.
import { inflateRawSync } from 'node:zlib';
import { rodar, todos, transacao } from './banco.js';
import { Aviso, semAcento, montar, dataValida, agora } from './util.js';
import { negocios } from './negocios.js';
import { precos, UNIDADES } from './cadastros.js';

const LIMITE = 60 * 1024 * 1024;
const naoDeu = () => new Aviso('Não consegui ler esse arquivo. Precisa ser uma planilha do Excel (.xlsx).');

function abrirZip(buf) {
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw naoDeu();
  const arquivos = new Map();
  let p = buf.readUInt32LE(fim + 16);
  for (let n = buf.readUInt16LE(fim + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw naoDeu();
    const [metodo, tamanho] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20)];
    const [tNome, tExtra, tObs, local] = [buf.readUInt16LE(p + 28), buf.readUInt16LE(p + 30), buf.readUInt16LE(p + 32), buf.readUInt32LE(p + 42)];
    arquivos.set(buf.toString('utf8', p + 46, p + 46 + tNome), { metodo, tamanho, local });
    p += 46 + tNome + tExtra + tObs;
  }
  let gasto = 0;
  return (nome) => {
    const a = arquivos.get(nome);
    if (!a) return null;
    const inicio = a.local + 30 + buf.readUInt16LE(a.local + 26) + buf.readUInt16LE(a.local + 28);
    const dados = buf.subarray(inicio, inicio + a.tamanho);
    const saida = a.metodo === 0 ? dados : inflateRawSync(dados, { maxOutputLength: LIMITE - gasto });
    gasto += saida.length;
    return saida.toString('utf8');
  };
}

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const limpar = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (t, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTIDADES[e] ?? t);
const textos = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => limpar(m[1])).join('');
const atributo = (tag, nome) => limpar(new RegExp(`(?:^|\\s)${nome}="([^"]*)"`).exec(tag)?.[1] ?? '');

/** Devolve { 'NOME DA ABA': [ {A:..., B:...}, ... ] } */
export function lerPlanilha(buf) {
  try {
    const arquivo = abrirZip(buf);
    const livro = arquivo('xl/workbook.xml');
    const ligacoes = arquivo('xl/_rels/workbook.xml.rels');
    if (!livro || !ligacoes) throw naoDeu();
    const destino = new Map([...ligacoes.matchAll(/<Relationship\s([^>]*)>/g)].map((m) => [atributo(m[1], 'Id'), atributo(m[1], 'Target')]));
    const comuns = [...(arquivo('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]));
    const abas = {};
    for (const m of livro.matchAll(/<sheet\s([^>]*)>/g)) {
      const alvo = destino.get(atributo(m[1], 'r:id')) ?? '';
      const xml = arquivo(alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo}`);
      if (!xml) continue;
      const linhas = [];
      for (const r of xml.matchAll(/<row\s([^>]*[^/])>([\s\S]*?)<\/row>/g)) {
        const linha = {};
        for (const c of r[2].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          if (!c[2]) continue;
          const coluna = atributo(c[1], 'r').replace(/\d+/g, '');
          const tipo = atributo(c[1], 't');
          const v = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1];
          if (tipo === 'inlineStr') linha[coluna] = textos(c[2]);
          else if (v === undefined) continue;
          else if (tipo === 's') linha[coluna] = comuns[Number(v)] ?? '';
          else if (tipo === 'str' || tipo === 'e') linha[coluna] = limpar(v);
          else linha[coluna] = Number(v);
        }
        linhas[Number(atributo(r[1], 'r'))] = linha;
      }
      abas[semAcento(atributo(m[1], 'name')).trim()] = linhas;
    }
    return abas;
  } catch (e) {
    throw e instanceof Aviso ? e : naoDeu();
  }
}

const dataDoExcel = (v) => {
  if (typeof v === 'number' && v > 30000 && v < 110000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5);
    return montar(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v ?? '').trim());
  const data = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
  return dataValida(data) ? data : null;
};
const texto = (v) => String(v ?? '').trim();
const chave = (v) => semAcento(texto(v)).trim();
const positivo = (v) => (typeof v === 'number' && v > 0 ? v : null);
const emCentavos = (reais) => Math.round(reais * 10000) / 100;

/** Separa o que interessa: os títulos ficam na linha 4 e os dados começam na 5. */
function entender(buf) {
  const abas = lerPlanilha(buf);
  const linhas = (nome) => (abas[nome] ?? []).slice(5).filter((l) => l && texto(l.A));
  if (!abas.produtos && !abas.clientes) throw new Aviso('Não achei as abas PRODUTOS e CLIENTES. É a planilha de controle da JS?');
  return {
    materiais: linhas('produtos').map((l) => ({ nome: texto(l.A), unidade: UNIDADES.includes(chave(l.B)) ? chave(l.B) : 'kg', preco: emCentavos(positivo(l.C) ?? 0), obs: texto(l.D) })),
    clientes: linhas('clientes').map((l) => ({ nome: texto(l.A), telefone: texto(l.B), endereco: texto(l.C), obs: texto(l.D) })),
    precos: linhas('precos especiais').filter((l) => texto(l.B) && positivo(l.C)).map((l) => ({ cliente: texto(l.A), material: texto(l.B), preco: emCentavos(l.C) })),
    registros: linhas('registro').map((l) => ({ data: dataDoExcel(l.A), cliente: texto(l.B), material: texto(l.C), qtd: positivo(l.D), obs: texto(l.H) }))
      .filter((r) => r.data && r.material && r.qtd),
  };
}

export function importar(buf, { simular = true, partes = [] } = {}) {
  const lido = entender(buf);
  if (simular) return { quantos: Object.fromEntries(Object.entries(lido).map(([k, v]) => [k, v.length])), amostra: Object.fromEntries(Object.entries(lido).map(([k, v]) => [k, v.slice(0, 5)])) };

  return transacao(() => {
    const mapa = (tabela) => new Map(todos(`SELECT id, nome FROM ${tabela} WHERE ativo=1`).map((x) => [chave(x.nome), x.id]));
    const feito = { materiais: 0, clientes: 0, precos: 0, registros: 0, pulados: 0 };
    let mats = mapa('materiais');
    if (partes.includes('materiais')) {
      for (const m of lido.materiais) {
        const id = mats.get(chave(m.nome));
        if (id) rodar('UPDATE materiais SET preco_compra = CASE WHEN ?1 > 0 THEN ?1 ELSE preco_compra END WHERE id = ?2', m.preco, id);
        else mats.set(chave(m.nome), rodar('INSERT INTO materiais (nome,unidade,preco_compra,obs) VALUES (?,?,?,?)', m.nome, m.unidade, m.preco, m.obs).id);
        feito.materiais++;
      }
    }
    const clis = mapa('contatos');
    if (partes.includes('clientes')) {
      for (const c of lido.clientes) {
        if (clis.has(chave(c.nome))) { feito.pulados++; continue; }
        clis.set(chave(c.nome), rodar('INSERT INTO contatos (nome,telefone,endereco,obs,criado_em) VALUES (?,?,?,?,?)', c.nome, c.telefone, c.endereco, c.obs, agora()).id);
        feito.clientes++;
      }
    }
    if (partes.includes('precos')) {
      for (const p of lido.precos) {
        const [contato_id, material_id] = [clis.get(chave(p.cliente)), mats.get(chave(p.material))];
        if (!contato_id || !material_id) { feito.pulados++; continue; }
        precos.combinar({ contato_id, material_id, operacao: 'compra', preco: p.preco });
        feito.precos++;
      }
    }
    if (partes.includes('registros')) {
      for (const r of lido.registros) {
        const material_id = mats.get(chave(r.material));
        const contato_id = clis.get(chave(r.cliente)) ?? null;
        const { preco } = material_id ? precos.valer(contato_id, material_id, 'compra') : { preco: 0 };
        if (!preco) { feito.pulados++; continue; }
        negocios.salvar({ tipo: 'compra', data: r.data, contato_id, itens: [{ material_id, qtd: r.qtd, preco }], situacao: 'pago', obs: r.obs });
        feito.registros++;
      }
    }
    return feito;
  });
}
