/**
 * Utilitários da configuração da estrutura do condomínio (blocos, andares e apartamentos).
 */
/** Separa "101, 102; 103" em ["101","102","103"]. */
export const separarNumeros=text=>String(text||"").split(/[,;\n\s]+/).map(n=>n.trim()).filter(Boolean);
/** Junta linhas do mesmo andar e remove números repetidos dentro do andar. */
export function juntarAndares(floors){
 const mapa=new Map();
 for(const f of floors){const andar=Number(f.floor);const lista=mapa.get(andar)||[];for(const n of f.numbers)if(!lista.some(x=>x.toLowerCase()===n.toLowerCase()))lista.push(n);mapa.set(andar,lista);}
 return [...mapa].sort(([a],[b])=>a-b).map(([floor,numbers])=>({floor,numbers}));
}
/** Gera os números dos apartamentos: andar 1, 4 por andar, começando em 01 → 101, 102, 103, 104. */
export function gerarAndares({de,ate,porAndar,inicio}){
 if([de,ate,porAndar,inicio].some(v=>String(v??"").trim()===""))return {erro:"Preencha todos os campos para gerar os andares."};
 const a=Number(de),b=Number(ate),q=Number(porAndar),i0=Number(inicio);
 if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(q)||!Number.isInteger(i0))return {erro:"Preencha os campos com números inteiros."};
 if(a<-10||b>300||a>b)return {erro:"Informe um intervalo de andares válido (do menor para o maior, entre -10 e 300)."};
 if(q<1||q>99)return {erro:"Informe de 1 a 99 apartamentos por andar."};
 if(i0<0||i0+q-1>99)return {erro:"A numeração por andar deve ficar entre 00 e 99."};
 const floors=[];
 for(let andar=a;andar<=b;andar++){const numbers=[];for(let k=0;k<q;k++){const fim=String(i0+k).padStart(2,"0");numbers.push(andar===0?fim:andar<0?`S${Math.abs(andar)}${fim}`:`${andar}${fim}`);}floors.push({floor:andar,text:numbers.join(", ")});}
 return {floors};
}

/* =====================================================================
 * PRÉ-CADASTRO COM PERGUNTAS
 * ===================================================================== */

export const SEM_BLOCO = "Sem bloco";
export const chaveUnidade = (bloco, numero) => `${String(bloco ?? "").trim().toLowerCase()}|${String(numero ?? "").trim().toLowerCase()}`;
const NUMERO_VALIDO = /^[0-9A-Za-z-]{1,12}$/;
const pad2 = (n) => String(n).padStart(2, "0");
const inteiro = (v) => (String(v ?? "").trim() === "" ? NaN : Number(v));

export function respostasPadrao() {
  return {
    tipo: "PREDIO",
    blocos: { quantidade: 2, nomeacao: "LETRAS", nomes: ["A", "B"] },
    quadras: false,
    mesmoPadrao: true,
    padrao: { andares: 4, terreo: false, aptosPorAndar: 4, inicio: 1, letraNoNumero: false, casas: 20, ruas: 1 },
    porBloco: {},
  };
}

/** Nomes dos blocos/quadras de acordo com a escolha (A, B, C… / 1, 2, 3… / nomes livres). */
export function nomesDosBlocos(blocos) {
  const qtd = inteiro(blocos?.quantidade);
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 100) return { erro: "Informe de 1 a 100 blocos." };
  if (blocos.nomeacao === "NUMEROS") return { nomes: Array.from({ length: qtd }, (_, i) => String(i + 1)) };
  if (blocos.nomeacao === "LIVRE") {
    const nomes = Array.from({ length: qtd }, (_, i) => String(blocos.nomes?.[i] ?? "").trim());
    if (nomes.some((n) => !n)) return { erro: "Dê um nome para cada bloco." };
    if (nomes.some((n) => n.length > 40)) return { erro: "Cada nome de bloco pode ter até 40 caracteres." };
    const vistos = new Set();
    for (const n of nomes) { const k = n.toLowerCase(); if (vistos.has(k)) return { erro: `O nome "${n}" foi usado em mais de um bloco.` }; vistos.add(k); }
    return { nomes };
  }
  const letra = (i) => { let s = ""; i += 1; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
  return { nomes: Array.from({ length: qtd }, (_, i) => letra(i)) };
}

function andaresDoPadrao(p, prefixo) {
  const andares = inteiro(p.andares), aptos = inteiro(p.aptosPorAndar), inicio = inteiro(p.inicio);
  if (!Number.isInteger(andares) || andares < 1 || andares > 300) return { erro: "Informe de 1 a 300 andares." };
  if (!Number.isInteger(aptos) || aptos < 1 || aptos > 99) return { erro: "Informe de 1 a 99 apartamentos por andar." };
  if (!Number.isInteger(inicio) || inicio < 0 || inicio > 98) return { erro: "O número inicial de cada andar deve ficar entre 00 e 98." };
  if (inicio + aptos - 1 > 99) return { erro: `Começando em ${pad2(inicio)}, com ${aptos} por andar a numeração passaria de 99. Diminua a quantidade ou comece em um número menor.` };
  const floors = [];
  // O térreo segue a mesma regra dos outros andares (começando em 00 → 00, 01…; em 01 → 01, 02…).
  if (p.terreo) floors.push({ floor: 0, numbers: Array.from({ length: aptos }, (_, k) => `${prefixo}${pad2(inicio + k)}`) });
  for (let f = 1; f <= andares; f++) floors.push({ floor: f, numbers: Array.from({ length: aptos }, (_, k) => `${prefixo}${f}${pad2(inicio + k)}`) });
  return { floors };
}

/** Casas: cada quadra tem N ruas (guardadas no campo "andar") com M casas em cada rua. */
function casasDoPadrao(p, prefixo) {
  const casas = inteiro(p.casas), inicio = inteiro(p.inicio), ruas = inteiro(p.ruas ?? 1);
  if (!Number.isInteger(ruas) || ruas < 1 || ruas > 300) return { erro: "Informe de 1 a 300 ruas." };
  if (!Number.isInteger(casas) || casas < 1 || casas > 2000) return { erro: "Informe de 1 a 2000 casas por rua." };
  if (!Number.isInteger(inicio) || inicio < 0 || inicio > 99999) return { erro: "Informe o número da primeira casa (de 0 a 99999)." };
  return { floors: Array.from({ length: ruas }, (_, r) => ({ floor: r + 1, numbers: Array.from({ length: casas }, (_, k) => `${prefixo}${inicio + r * casas + k}`) })) };
}

/**
 * Transforma as respostas do pré-cadastro em estrutura { hasBlocks, blocks }.
 * Retorna { erro } quando alguma resposta não fecha.
 */
export function montarEstruturaDasRespostas(r) {
  const casas = r.tipo === "CASAS";
  const comBlocos = r.tipo === "BLOCOS" || (casas && r.quadras);
  let nomes = [SEM_BLOCO];
  if (comBlocos) { const n = nomesDosBlocos(r.blocos); if (n.erro) return n; nomes = n.nomes; }
  const blocks = [];
  let total = 0;
  for (const nome of nomes) {
    const p = comBlocos && !r.mesmoPadrao ? { ...r.padrao, ...Object.fromEntries(Object.entries(r.porBloco?.[nome] || {}).filter(([, v]) => v !== undefined && v !== null && v !== "")) } : r.padrao;
    let prefixo = "";
    if (comBlocos && p.letraNoNumero) {
      if (!/^[A-Za-z0-9]{1,4}$/.test(nome)) return { erro: `O nome "${nome}" não pode entrar no número do apartamento (use até 4 letras ou números, sem espaço).` };
      prefixo = nome.toUpperCase();
    }
    const g = casas ? casasDoPadrao(p, prefixo) : andaresDoPadrao(p, prefixo);
    if (g.erro) return { erro: comBlocos ? `${casas ? "Quadra" : "Bloco"} ${nome}: ${g.erro}` : g.erro };
    if(p.sequencia==="livre"){
      const start=Number(p.primeiro??1),step=Number(p.passo??1),jump=Number(p.salto??0);
      if(![start,step,jump].every(Number.isSafeInteger)||start<0||step<1||jump<0||p.primeiro==="")return {erro:"Confira o início, incremento e salto por andar."};
      let index=0;
      const seen=new Set();
      for(const [i,f] of g.floors.entries()){
        f.numbers=f.numbers.map((_,k)=>prefixo+String(start+(jump?i*jump+k*step:index++*step)));
        for(const n of f.numbers){if(seen.has(n))return {erro:"A sequência repete números. Aumente o salto por andar."};seen.add(n)}
      }
    }
    if (g.floors.some((f) => f.numbers.some((n) => !NUMERO_VALIDO.test(n)))) return { erro: "Algum número de apartamento ficou grande demais (máximo de 12 caracteres)." };
    total += g.floors.reduce((s, f) => s + f.numbers.length, 0);
    blocks.push({ name: comBlocos ? nome : "", floors: g.floors });
  }
  if (total > 5000) return { erro: `As respostas geram ${total} unidades. O limite é de 5 mil.` };
  return { hasBlocks: comBlocos, blocks, total };
}

const nomeBloco = (estrutura, b) => (estrutura.hasBlocks ? b.name : SEM_BLOCO);
export const unidadesDaEstrutura = (estrutura) => (estrutura?.blocks ?? []).flatMap((b) => b.floors.flatMap((f) => f.numbers.map((number) => ({ block: nomeBloco(estrutura, b), number, floor: f.floor }))));
const copiar = (e) => ({ hasBlocks: e.hasBlocks, blocks: e.blocks.map((b) => ({ name: b.name, floors: b.floors.map((f) => ({ floor: f.floor, numbers: [...f.numbers] })) })) });

function colocar(estrutura, unidade) {
  let bloco = estrutura.blocks.find((b) => nomeBloco(estrutura, b).toLowerCase() === String(unidade.block).toLowerCase());
  if (!bloco) {
    if (!estrutura.hasBlocks && estrutura.blocks.length) bloco = estrutura.blocks[0];
    else { bloco = { name: unidade.block, floors: [] }; estrutura.blocks.push(bloco); }
  }
  const andar = Number(unidade.floor ?? 0);
  let f = bloco.floors.find((x) => x.floor === andar);
  if (!f) { f = { floor: andar, numbers: [] }; bloco.floors.push(f); bloco.floors.sort((a, b) => a.floor - b.floor); }
  if (!f.numbers.some((n) => n.toLowerCase() === String(unidade.number).toLowerCase())) f.numbers.push(unidade.number);
}
function tirar(estrutura, bloco, numero) {
  const k = chaveUnidade(bloco, numero);
  for (const b of estrutura.blocks) for (const f of b.floors) f.numbers = f.numbers.filter((n) => chaveUnidade(nomeBloco(estrutura, b), n) !== k);
  for (const b of estrutura.blocks) b.floors = b.floors.filter((f) => f.numbers.length);
  estrutura.blocks = estrutura.blocks.filter((b) => b.floors.length);
}

/**
 * Compara a estrutura nova com os apartamentos já cadastrados.
 * - apartamentos já cadastrados ficam sempre no andar em que estão;
 * - os que têm moradores/registros e não estão no novo padrão são mantidos (entram na estrutura);
 * - os vazios que não estão no novo padrão são removidos, a não ser que manterVazios seja true.
 */
export function reconciliarComExistentes(estrutura, existentes = [], { manterVazios = false } = {}) {
  if (!estrutura.hasBlocks) {
    const blocos = [...new Set(existentes.filter((e) => e.block && e.block !== SEM_BLOCO && (e.hasData || manterVazios)).map((e) => e.block))];
    if (blocos.length) return { erro: `Já existem unidades com moradores ou registros nos blocos ${blocos.slice(0, 6).join(", ")}. Escolha "Vários prédios ou blocos" (ou, em casas, responda "Sim" para quadras) e use os mesmos nomes.` };
  }
  const nova = copiar(estrutura);
  const mapaNova = new Map(unidadesDaEstrutura(nova).map((u) => [chaveUnidade(u.block, u.number), u]));
  const mantidosComDados = [], remover = [], movidos = [], mantidosVazios = [];
  for (const e of existentes) {
    // Passou de "com blocos" para "sem blocos": o apartamento do bloco A é outra unidade (vazia, sai).
    if (!nova.hasBlocks && e.block && e.block !== SEM_BLOCO && !e.hasData && !manterVazios) { remover.push(e); continue; }
    const k = chaveUnidade(nova.hasBlocks ? e.block : SEM_BLOCO, e.number);
    const destino = mapaNova.get(k);
    if (destino) {
      if (e.floor != null && Number(e.floor) !== destino.floor) { tirar(nova, destino.block, destino.number); colocar(nova, { ...e, block: destino.block }); movidos.push(e); }
      continue;
    }
    if (e.hasData) { colocar(nova, nova.hasBlocks ? e : { ...e, block: SEM_BLOCO }); mantidosComDados.push(e); }
    else if (manterVazios) { colocar(nova, nova.hasBlocks ? e : { ...e, block: SEM_BLOCO }); mantidosVazios.push(e); }
    else remover.push(e);
  }
  if (!nova.hasBlocks && nova.blocks.length > 1) {
    const unico = { name: "", floors: [] };
    for (const b of nova.blocks) for (const f of b.floors) for (const n of f.numbers) colocar({ hasBlocks: false, blocks: [unico] }, { block: SEM_BLOCO, number: n, floor: f.floor });
    nova.blocks = [unico];
  }
  return { estrutura: nova, mantidosComDados, mantidosVazios, remover, movidos };
}

/** Situação de cada unidade da estrutura em relação ao que já existe: "nova" ou "existente". */
export function situacaoDasUnidades(estrutura, existentes = []) {
  const mapa = new Map(existentes.map((e) => [chaveUnidade(estrutura.hasBlocks ? e.block : SEM_BLOCO, e.number), e]));
  const situacao = new Map();
  for (const u of unidadesDaEstrutura(estrutura)) { const k = chaveUnidade(u.block, u.number); const e = mapa.get(k); situacao.set(k, e ? (e.hasData ? "com-dados" : "existente") : "nova"); }
  return situacao;
}

export function renomearUnidade(estrutura, bloco, numero, novoNumero) {
  const novo = String(novoNumero ?? "").trim();
  if (!NUMERO_VALIDO.test(novo)) return { erro: "Use só letras, números ou hífen (até 12 caracteres)." };
  const k = chaveUnidade(bloco, novo);
  if (chaveUnidade(bloco, numero) !== k && unidadesDaEstrutura(estrutura).some((u) => chaveUnidade(u.block, u.number) === k)) return { erro: `O ${novo} já existe neste bloco.` };
  const nova = copiar(estrutura);
  for (const b of nova.blocks) if (nomeBloco(nova, b).toLowerCase() === String(bloco).toLowerCase()) for (const f of b.floors) f.numbers = f.numbers.map((n) => (n.toLowerCase() === String(numero).toLowerCase() ? novo : n));
  return { estrutura: nova };
}

export function removerUnidade(estrutura, bloco, numero) {
  const nova = copiar(estrutura);
  tirar(nova, bloco, numero);
  return nova;
}

/** Próximo número livre de um andar: 101, 102, 103 → 104. */
export function proximoNumeroDoAndar(estrutura, bloco, andar) {
  const b = estrutura.blocks.find((x) => nomeBloco(estrutura, x).toLowerCase() === String(bloco).toLowerCase());
  const f = b?.floors.find((x) => x.floor === Number(andar));
  const usados = new Set(unidadesDaEstrutura(estrutura).filter((u) => u.block.toLowerCase() === String(bloco).toLowerCase()).map((u) => u.number.toLowerCase()));
  const nums = (f?.numbers ?? []).map((n) => /^([A-Za-z]*)(\d+)$/.exec(n)).filter(Boolean);
  let prefixo = "", base;
  if (nums.length) { prefixo = nums[0][1]; base = Math.max(...nums.map((m) => Number(m[2]))) + 1; }
  else base = Number(andar) > 0 ? Number(andar) * 100 + 1 : 1;
  let candidato = `${prefixo}${base}`;
  while (usados.has(candidato.toLowerCase())) { base += 1; candidato = `${prefixo}${base}`; }
  return candidato;
}

/** Andar novo copiando o padrão do último andar do bloco: 401..404 → 501..504. */
export function sugerirAndarNovo(estrutura, bloco, quantidade) {
  const b = estrutura.blocks.find((x) => nomeBloco(estrutura, x).toLowerCase() === String(bloco).toLowerCase());
  const ultimo = b?.floors.length ? b.floors[b.floors.length - 1] : null;
  const andar = ultimo ? ultimo.floor + 1 : 1;
  const qtd = inteiro(quantidade ?? ultimo?.numbers.length ?? 4);
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 99) return { erro: "Informe de 1 a 99 apartamentos." };
  const modelo = ultimo?.numbers.map((n) => /^([A-Za-z]*?)(\d+)(\d\d)$/.exec(n)).find(Boolean);
  const prefixo = modelo ? modelo[1] : "";
  const inicio = modelo ? Math.min(...ultimo.numbers.map((n) => /(\d\d)$/.exec(n)).filter(Boolean).map((m) => Number(m[1]))) : 1;
  if (inicio + qtd - 1 > 99) return { erro: "A numeração passaria de 99 neste andar." };
  return { andar, numeros: Array.from({ length: qtd }, (_, k) => `${prefixo}${andar}${pad2(inicio + k)}`) };
}

/** Junta unidades novas na estrutura atual (adição rápida). Retorna { estrutura, adicionadas } ou { erro }. */
export function adicionarUnidades(estrutura, unidades) {
  const nova = copiar(estrutura);
  const existentes = new Set(unidadesDaEstrutura(nova).map((u) => chaveUnidade(u.block, u.number)));
  const vistas = new Set();
  for (const u of unidades) {
    if (!NUMERO_VALIDO.test(String(u.number ?? "").trim())) return { erro: `"${u.number}" não é um número válido. Use só letras, números ou hífen.` };
    const andar = inteiro(u.floor);
    if (!Number.isInteger(andar) || andar < -10 || andar > 300) return { erro: "Informe um andar entre -10 e 300." };
    const k = chaveUnidade(nova.hasBlocks ? u.block : SEM_BLOCO, u.number);
    if (existentes.has(k) || vistas.has(k)) return { erro: `O ${u.number} já existe${nova.hasBlocks ? ` no bloco ${u.block}` : ""}.` };
    vistas.add(k);
  }
  for (const u of unidades) colocar(nova, { block: nova.hasBlocks ? u.block : SEM_BLOCO, number: String(u.number).trim(), floor: inteiro(u.floor) });
  if (unidadesDaEstrutura(nova).length > 5000) return { erro: "A estrutura passaria de 5 mil unidades." };
  return { estrutura: nova, adicionadas: unidades.map((u) => ({ block: nova.hasBlocks ? u.block : SEM_BLOCO, number: String(u.number).trim(), floor: inteiro(u.floor) })) };
}

/* =====================================================================
 * NUMERAÇÃO INFORMADA PELO SÍNDICO
 * O pré-cadastro monta blocos, andares e quantidade de unidades. Os números ficam em branco
 * para o síndico preencher (nem sempre seguem uma sequência). Unidades já cadastradas
 * aparecem travadas no andar em que estão e nunca são removidas ou alteradas.
 * ===================================================================== */

/** Textos que mudam quando o condomínio é de casas: Quadra/Rua/Casa em vez de Bloco/Andar/Apartamento. */
export function rotulosDoTipo(tipo) {
  const casas = tipo === "CASAS";
  return {
    casas,
    bloco: casas ? "Quadra" : "Bloco",
    andar: casas ? "Rua" : "Andar",
    unidade: casas ? "casa" : "apartamento",
    unidades: casas ? "casas" : "apartamentos",
    numero: casas ? "Casa" : "Número",
    o: casas ? "a" : "o", // artigo/terminação: "criado(a)s", "na quadra"/"no bloco"
    noBloco: casas ? "na mesma quadra" : "no mesmo bloco",
    nomeAndar: (f) => (casas ? `Rua ${f}` : f === 0 ? "Térreo" : f < 0 ? `Subsolo ${Math.abs(f)}` : `${f}º andar`),
  };
}

const ordenarNumeros = (a, b) => String(a.number).localeCompare(String(b.number), "pt-BR", { numeric: true });

/**
 * Monta a grade de numeração a partir da forma gerada pelas respostas.
 * Cada andar tem `vagas`; as já cadastradas vêm preenchidas e travadas.
 * `fora` = unidades já cadastradas que não cabem no novo padrão (continuam cadastradas).
 */
export function montarNumeracao(forma, existentes = []) {
  if (!forma.hasBlocks) {
    const blocos = [...new Set(existentes.filter((e) => e.block && e.block !== SEM_BLOCO).map((e) => e.block))];
    if (blocos.length) return { erro: `Já existem unidades cadastradas nos blocos ${blocos.slice(0, 6).join(", ")}. Escolha "Vários prédios ou blocos" (ou, em casas, responda "Sim" para quadras) e use os mesmos nomes.` };
  }
  const usados = new Set();
  const blocks = forma.blocks.map((b) => {
    const bloco = forma.hasBlocks ? b.name : SEM_BLOCO;
    const doBloco = existentes.filter((e) => (forma.hasBlocks ? String(e.block).toLowerCase() === bloco.toLowerCase() : true));
    return {
      name: b.name,
      floors: b.floors.map((f) => {
        const noAndar = doBloco.filter((e) => e.floor != null && Number(e.floor) === f.floor).sort(ordenarNumeros).slice(0, f.numbers.length);
        noAndar.forEach((e) => usados.add(chaveUnidade(bloco, e.number)));
        return {
          floor: f.floor,
          vagas: f.numbers.map((sugestao, i) => (noAndar[i] ? { valor: noAndar[i].number, fixo: true, temDados: Boolean(noAndar[i].hasData), sugestao } : { valor: "", fixo: false, sugestao })),
        };
      }),
    };
  });
  const fora = existentes.filter((e) => !usados.has(chaveUnidade(forma.hasBlocks ? e.block : SEM_BLOCO, e.number)));
  return { hasBlocks: forma.hasBlocks, blocks, fora };
}

/** Quantas vagas ainda estão sem número. */
export const vagasEmBranco = (grade) => grade.blocks.reduce((s, b) => s + b.floors.reduce((x, f) => x + f.vagas.filter((v) => !String(v.valor).trim()).length, 0), 0);

/** Preenche só as vagas em branco com a numeração sugerida, sem repetir número já usado no bloco. */
export function sugerirNumeracao(grade) {
  const fora = grade.fora ?? [];
  return {
    ...grade,
    blocks: grade.blocks.map((b) => {
      const bloco = grade.hasBlocks ? b.name : SEM_BLOCO;
      const usados = new Set([
        ...b.floors.flatMap((f) => f.vagas.map((v) => String(v.valor).trim().toLowerCase()).filter(Boolean)),
        ...fora.filter((e) => chaveUnidade(grade.hasBlocks ? e.block : SEM_BLOCO, "") === chaveUnidade(bloco, "")).map((e) => String(e.number).toLowerCase()),
      ]);
      return {
        ...b,
        floors: b.floors.map((f) => ({
          ...f,
          vagas: f.vagas.map((v) => {
            if (String(v.valor).trim() || usados.has(String(v.sugestao).toLowerCase())) return v;
            usados.add(String(v.sugestao).toLowerCase());
            return { ...v, valor: v.sugestao };
          }),
        })),
      };
    }),
  };
}

export function alterarVaga(grade, bi, fi, vi, valor) {
  return { ...grade, blocks: grade.blocks.map((b, i) => (i !== bi ? b : { ...b, floors: b.floors.map((f, j) => (j !== fi ? f : { ...f, vagas: f.vagas.map((v, k) => (k !== vi || v.fixo ? v : { ...v, valor })) })) })) };
}

/**
 * Confere a numeração (todas preenchidas, formato válido, sem repetir no mesmo bloco/quadra)
 * e devolve a estrutura final, já com as unidades de fora do padrão mantidas no andar atual.
 */
export function validarNumeracao(grade, tipo) {
  const t = rotulosDoTipo(tipo);
  const nova = { hasBlocks: grade.hasBlocks, blocks: [] };
  for (const b of grade.blocks) {
    const bloco = grade.hasBlocks ? b.name : SEM_BLOCO;
    const onde = (f) => `${grade.hasBlocks ? `${t.bloco} ${b.name}, ` : ""}${t.nomeAndar(f.floor)}`;
    const vistos = new Map();
    for (const e of (grade.fora ?? []).filter((x) => chaveUnidade(grade.hasBlocks ? x.block : SEM_BLOCO, "") === chaveUnidade(bloco, ""))) vistos.set(String(e.number).toLowerCase(), e.floor != null ? t.nomeAndar(Number(e.floor)) : "cadastro atual");
    const floors = [];
    for (const f of b.floors) {
      const faltam = f.vagas.filter((v) => !String(v.valor).trim()).length;
      if (faltam) return { erro: `${onde(f)}: falta${faltam > 1 ? "m" : ""} ${faltam} número${faltam > 1 ? "s" : ""}.` };
      const numbers = [];
      for (const v of f.vagas) {
        const n = String(v.valor).trim();
        if (!NUMERO_VALIDO.test(n)) return { erro: `${onde(f)}: "${n}" não é válido. Use só letras, números ou hífen (até 12 caracteres).` };
        const k = n.toLowerCase();
        if (vistos.has(k)) return { erro: `${onde(f)}: o número ${n} já foi usado ${grade.hasBlocks ? `n${tipo === "CASAS" ? "a quadra" : "o bloco"} ${b.name}` : "no condomínio"} (${vistos.get(k)}). Repita números só em ${t.casas ? "quadras" : "blocos"} diferentes.` };
        vistos.set(k, t.nomeAndar(f.floor));
        numbers.push(n);
      }
      floors.push({ floor: f.floor, numbers });
    }
    nova.blocks.push({ name: grade.hasBlocks ? b.name : "", floors });
  }
  for (const e of grade.fora ?? []) colocar(nova, { block: grade.hasBlocks ? e.block : SEM_BLOCO, number: e.number, floor: e.floor ?? 0 });
  if (!nova.hasBlocks && nova.blocks.length > 1) {
    const unico = { name: "", floors: [] };
    for (const b of nova.blocks) for (const f of b.floors) for (const n of f.numbers) colocar({ hasBlocks: false, blocks: [unico] }, { block: SEM_BLOCO, number: n, floor: f.floor });
    nova.blocks = [unico];
  }
  return { estrutura: nova };
}
