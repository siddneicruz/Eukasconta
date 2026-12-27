// Consulta ao cadastro do próprio app logo depois que a IA lê o cupom.
//
// A IA devolve o que enxerga na foto. Isso varia de uma leitura para outra (nome do mercado
// escrito de jeitos diferentes, um dígito do CNPJ trocado, categoria fora da lista...), e fica
// pior com modelos grátis menores. O cadastro do app, ao contrário, já foi conferido pelo usuário.
// Então, antes de salvar o recibo, o app procura o que já conhece:
//
//   • Estabelecimento: pelo CNPJ. Se achar, usa o nome, endereço, cidade e UF do cadastro.
//     Se o CNPJ lido for inválido ou vazio, tenta achar a loja pelo nome (só se houver uma única
//     candidata clara). Se não achar nada, mantém o que a IA leu.
//   • Itens: pelo catálogo de produtos mestre. Se o item já é conhecido, usa a categoria do catálogo
//     (que reflete as correções feitas pelo usuário). Descrição, quantidade e preços nunca mudam.
//
// Tudo aqui é função pura: não lê localStorage nem chama rede, então dá para testar isolada.

import { loadOffPins, pinnedOff, isOffDept } from './offMarket';
import { Establishment, MasterProduct, Receipt, ReceiptItem } from '../types';
import { cleanDescriptionForMatching } from './productMasterService';
import { ruleCategoryFor } from './categoryRules';
import { cleanCNPJ, cleanIE, formatCNPJ } from './productNormalization';
import { addressCompat, cityCompat, cnpjGap } from './storeDedupe';
import { CodeIndex, CodeVia, buildCodeIndex, cleanCode, codeKind, identifyByCode, leadingCode, looseSimilarity } from './productCodes';

/* ───────────────────────────── CNPJ ───────────────────────────── */

// Confere os dois dígitos verificadores (módulo 11). Pega a maioria dos erros de leitura
// da IA: com um dígito trocado, a conta quase sempre deixa de fechar.
export const isValidCNPJ = (value: string): boolean => {
  const d = cleanCNPJ(value);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digit = (len: 12 | 13): number => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return digit(12) === Number(d[12]) && digit(13) === Number(d[13]);
};

/* ───────────────────────────── nomes ───────────────────────────── */

const normalizeName = (name: string): string =>
  (name || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[.,;:\-_/\\()&|'"]/g, ' ')
    .replace(/\b(LTDA|EIRELI|EPP|MEI|ME|SA|S A|CIA)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Mantém tokens de 1 caractere: "LOJA 1" e "LOJA 2" (ou "MERCADO A" e "MERCADO B") são lojas diferentes.
const nameTokens = (n: string): string[] => n.split(' ').filter(t => t.length > 0);

// Nome que o Scanner coloca quando a IA não leu nenhum: não serve para procurar nem para cadastrar.
const PLACEHOLDER_NAME = 'ESTABELECIMENTO DESCONHECIDO';
const isPlaceholderName = (name: string): boolean => normalizeName(name) === PLACEHOLDER_NAME;

const jaccard = (a: string[], b: string[]): number => {
  const sa = new Set(a), sb = new Set(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  sa.forEach(t => { if (sb.has(t)) inter++; });
  return inter / new Set([...a, ...b]).size;
};

// Nomes só valem como indício quando são praticamente iguais. Filiais costumam diferir por um
// token ("F01" x "F02"), o que derruba a pontuação e evita juntar lojas diferentes.
const NAME_MATCH_MIN = 0.8;

/* ───────────────────────────── estabelecimento ───────────────────────────── */

export type EstablishmentMatch =
  | { kind: 'cnpj'; establishment: Establishment }
  | { kind: 'ie'; establishment: Establishment }
  | { kind: 'near'; establishment: Establishment; gap: number }
  | { kind: 'address'; establishment: Establishment }
  | { kind: 'name'; establishment: Establishment }
  | { kind: 'none'; cnpjStatus: 'valid' | 'invalid' | 'empty' };

/** O que mais o cupom diz sobre a loja além do nome e do CNPJ: serve para reconhecer a loja quando o CNPJ foi lido errado. */
export interface StoreClues { ie?: string; address?: string; city?: string; state?: string }

const bothValidAndDifferent = (a: string, b: string): boolean =>
  a.length === 14 && b.length === 14 && a !== b && isValidCNPJ(a) && isValidCNPJ(b);

// Só devolve a loja quando há uma única candidata melhor; empate = ambíguo, melhor não adivinhar.
const uniqueBest = <T,>(list: { e: T; score: number }[]): T | null => {
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => b.score - a.score);
  return sorted.length === 1 || sorted[0].score > sorted[1].score ? sorted[0].e : null;
};

export const findEstablishment = (
  readName: string,
  readCnpj: string,
  registry: Establishment[],
  clues: StoreClues = {},
): EstablishmentMatch => {
  const cnpj = cleanCNPJ(readCnpj);

  // 1) CNPJ igual ao de uma loja cadastrada: é a chave mais forte.
  if (cnpj) {
    const hit = registry.find(e => cleanCNPJ(e.cnpj) === cnpj);
    if (hit) return { kind: 'cnpj', establishment: hit };
  }

  // 2) Inscrição Estadual igual: é única por loja. Só não vale se os dois CNPJs são completos, certos e diferentes (outra empresa).
  const ie = cleanIE(clues.ie);
  if (ie) {
    const sameIe = registry.filter(e => cleanIE(e.ie) === ie && !bothValidAndDifferent(cnpj, cleanCNPJ(e.cnpj)));
    const hit = uniqueBest(sameIe.map(e => ({ e, score: cleanCNPJ(e.cnpj) && cnpj ? 1 - (cnpjGap(cnpj, e.cnpj) ?? 9) / 10 : 0 })));
    if (hit) return { kind: 'ie', establishment: hit };
  }

  // Um CNPJ válido que não está no cadastro é uma loja nova. Não a confundimos com outra pelo nome:
  // redes têm várias filiais com o mesmo nome e CNPJs diferentes.
  const cnpjStatus: 'valid' | 'invalid' | 'empty' = !cnpj ? 'empty' : isValidCNPJ(cnpj) ? 'valid' : 'invalid';
  if (cnpjStatus === 'valid') return { kind: 'none', cnpjStatus };

  const target = isPlaceholderName(readName) ? '' : normalizeName(readName);
  const tTokens = nameTokens(target);
  const nameScore = (e: Establishment): number => {
    if (!target) return 0;
    const n = normalizeName(e.originalName);
    return n === target ? 1 : jaccard(tTokens, nameTokens(n));
  };
  const probe: Establishment = { cnpj, originalName: readName, address: clues.address, city: clues.city, state: clues.state };

  // 3) CNPJ vazio ou inválido (provavelmente erro de leitura). Primeiro: CNPJ "quase igual" (1 ou 2 dígitos trocados)
  //    no mesmo endereço e cidade. O nome pode ter sido lido errado junto (Mepar x Nucar), então não é exigido.
  if (cnpj) {
    const near = registry
      .map(e => ({ e, gap: cnpjGap(cnpj, e.cnpj), addr: addressCompat(probe, e), city: cityCompat(probe, e) }))
      .filter(x => x.gap !== null && x.gap <= 2 && x.addr !== 'diferente' && x.city !== 'diferente' && (x.gap <= 1 || x.addr === 'igual'))
      .map(x => ({ e: x.e, gap: x.gap as number, score: 10 - (x.gap as number) * 3 + (x.addr === 'igual' ? 2 : 0) + nameScore(x.e) }));
    const hit = uniqueBest(near);
    if (hit) return { kind: 'near', establishment: hit, gap: near.find(n => n.e === hit)!.gap };
  }

  // 4) Mesmo endereço (rua e número) e cidade, com algum outro indício: nome parecido ou CNPJ lido com até 3 dígitos de diferença.
  //    Só o endereço não basta: galerias e shoppings têm várias lojas no mesmo número.
  const sameAddr = registry
    .filter(e => addressCompat(probe, e) === 'igual' && cityCompat(probe, e) !== 'diferente' && !bothValidAndDifferent(cnpj, cleanCNPJ(e.cnpj)))
    .map(e => {
      const gap = cnpj ? cnpjGap(cnpj, e.cnpj) : null;
      return { e, ok: nameScore(e) >= 0.34 || (gap !== null && gap <= 3), score: nameScore(e) + (gap !== null ? 1 - gap / 10 : 0) };
    })
    .filter(x => x.ok);
  const byAddress = uniqueBest(sameAddr);
  if (byAddress) return { kind: 'address', establishment: byAddress };

  // 5) Pelo nome (só se houver uma única candidata clara).
  if (target && tTokens.length > 0) {
    const scored = registry.map(e => ({ e, score: nameScore(e) })).filter(x => x.score >= NAME_MATCH_MIN);
    const hit = uniqueBest(scored);
    if (hit) return { kind: 'name', establishment: hit };
  }
  return { kind: 'none', cnpjStatus };
};

/* ───────────────────────────── itens ───────────────────────────── */

export interface MasterIndex {
  byAlias: Map<string, MasterProduct>;
  codes: CodeIndex;                        // código de barras do fabricante e código de cada loja
  fuzzy: { master: MasterProduct; clean: string; words: Set<string> }[];
}

// Limite que o app já usa para juntar um item a um produto mestre (productMasterService).
export const ITEM_MATCH_MIN = 0.7;

const wordsOf = (clean: string): string[] => clean.split(' ').filter(w => w.length > 2);

// Prepara o catálogo uma vez por lote de fotos, em vez de limpar o texto de todos os produtos
// para cada item de cada cupom.
export const buildMasterIndex = (masters: MasterProduct[] = []): MasterIndex => {
  const byAlias = new Map<string, MasterProduct>();
  const fuzzy: MasterIndex['fuzzy'] = [];
  for (const m of masters) {
    (m.aliases || []).forEach(a => { const k = (a || '').trim().toUpperCase(); if (k && !byAlias.has(k)) byAlias.set(k, m); });
    const clean = cleanDescriptionForMatching(m.description);
    fuzzy.push({ master: m, clean, words: new Set(wordsOf(clean)) });
    // Produto unificado à mão: cada nome que a pessoa juntou também serve de modelo para os próximos cupons.
    if (m.curated) {
      const seen = new Set<string>([clean]);
      (m.aliases || []).forEach(a => {
        const c = cleanDescriptionForMatching(a);
        if (!c || seen.has(c)) return;
        seen.add(c);
        fuzzy.push({ master: m, clean: c, words: new Set(wordsOf(c)) });
      });
    }
  }
  return { byAlias, codes: buildCodeIndex(masters), fuzzy };
};

// Mesma conta de calculateSimilarity (productMasterService), com o catálogo já preparado.
const similarity = (itemClean: string, itemWords: string[], f: MasterIndex['fuzzy'][number]): number => {
  if (itemClean === f.clean && itemClean.length > 0) return 1;
  if (itemWords.length === 0 || f.words.size === 0) return 0;
  const set = new Set(itemWords);
  let inter = 0;
  set.forEach(w => { if (f.words.has(w)) inter++; });
  const union = new Set([...itemWords, ...f.words]).size;
  return inter / union;
};

// Semelhança "frouxa" (abreviação, letra trocada, "?") para conferir um nome lido contra o produto que o código apontou.
export { looseSimilarity };

export interface MasterHit {
  master: MasterProduct;
  by: 'alias' | 'code' | 'similar';
  /** só quando by = 'code': o código era inteiro (ean/store) ou foi deduzido de um código com defeito (~) */
  via?: CodeVia;
  /** só quando by = 'code': o nome lido estava ilegível, o código decidiu sozinho */
  nameUnreadable?: boolean;
}

// itemCode = código lido na linha do item; sem ele, vale o número que vinha colado no começo do nome (cupons antigos).
export const findMasterProduct = (
  description: string,
  storeKey: string,
  index: MasterIndex,
  itemCode?: string,
): MasterHit | null => {
  const raw = (description || '').trim();
  const code = cleanCode(itemCode) || cleanCode(leadingCode(raw));
  if (!raw && !code) return null;
  const upper = raw.toUpperCase();

  const alias = raw ? index.byAlias.get(upper) : undefined;
  if (alias) return { master: alias, by: 'alias' };

  // O código do produto (de barras, ou da mesma loja) acha o produto mesmo com o nome rasurado, cortado ou diferente.
  if (code) {
    const d = identifyByCode(code, storeKey, upper, index.codes, looseSimilarity);
    if (d) return { master: d.hit.master, by: 'code', via: d.hit.via, nameUnreadable: !d.readable };
  }
  if (!raw) return null;

  const clean = cleanDescriptionForMatching(upper);
  const words = wordsOf(clean);
  let best: MasterIndex['fuzzy'][number] | null = null;
  let bestScore = 0;
  for (const f of index.fuzzy) {
    const s = similarity(clean, words, f);
    if (s > bestScore) { bestScore = s; best = f; }
  }
  return best && bestScore >= ITEM_MATCH_MIN ? { master: best.master, by: 'similar' } : null;
};

/* ───────────────────────────── aplicação no recibo ───────────────────────────── */

export interface RegistryContext {
  establishments: Establishment[];
  masterIndex: MasterIndex;
  categories: string[];
}

export interface RegistryResult {
  receipt: Receipt;
  notes: string[];                       // frases para o log do Scanner
  matched: Establishment | null;         // loja do cadastro usada, se houve
  cnpjUsable: boolean;                   // CNPJ final é válido (serve para ensinar o cadastro do lote)
}

const stripKey = (s: string): string => normalizeName(s).replace(/\s+/g, ' ');

export const applyRegistry = (input: Receipt, ctx: RegistryContext): RegistryResult => {
  const notes: string[] = [];
  const receipt: Receipt = { ...input };
  const readName = (input.establishmentName || '').trim();
  const readCnpj = input.cnpj || '';

  /* estabelecimento */
  const found = findEstablishment(readName, readCnpj, ctx.establishments, { ie: input.ie, address: input.address, city: input.city, state: input.state });
  let matched: Establishment | null = null;

  if (found.kind !== 'none') {
    const est = found.establishment;
    matched = est;
    const registeredCnpj = cleanCNPJ(est.cnpj);
    receipt.establishmentName = est.originalName || receipt.establishmentName;
    if (registeredCnpj) receipt.cnpj = registeredCnpj;
    if (est.address) receipt.address = est.address;
    if (est.city) receipt.city = est.city;
    if (est.state) receipt.state = est.state;
    const registeredIe = cleanIE(est.ie), readIe = cleanIE(input.ie);
    if (registeredIe) receipt.ie = registeredIe; else if (readIe) receipt.ie = readIe;

    const shown = est.aliasName || est.originalName;
    const cnpjTxt = registeredCnpj ? ` (CNPJ ${formatCNPJ(registeredCnpj)})` : '';
    const readTxt = readCnpj ? formatCNPJ(readCnpj) : 'vazio';
    if (found.kind === 'cnpj') {
      const differs = readName && stripKey(readName) !== stripKey(est.originalName);
      notes.push(`Loja já cadastrada (CNPJ ${formatCNPJ(registeredCnpj)}): ${shown}.${differs ? ` Nome lido na foto: "${readName}".` : ''}`);
    } else if (found.kind === 'ie') {
      notes.push(`Reconheci a loja "${shown}" pela Inscrição Estadual ${readIe}${cnpjTxt}. CNPJ lido na foto: ${readTxt}.`);
    } else if (found.kind === 'near') {
      notes.push(`CNPJ lido (${readTxt}) difere em ${found.gap} ${found.gap === 1 ? 'dígito' : 'dígitos'} do da loja "${shown}"${cnpjTxt} e o endereço bate; usei a loja cadastrada.${readName && stripKey(readName) !== stripKey(est.originalName) ? ` Nome lido na foto: "${readName}".` : ''}`);
    } else if (found.kind === 'address') {
      notes.push(`Pelo endereço${readCnpj ? ` (CNPJ lido ${readTxt} não confere)` : ''}, usei a loja cadastrada "${shown}"${cnpjTxt}.`);
    } else {
      notes.push(`CNPJ lido (${readTxt}) não é válido; usei a loja cadastrada "${shown}" pelo nome${cnpjTxt}.`);
    }
  } else if (found.cnpjStatus === 'invalid') {
    notes.push(`Atenção: o CNPJ lido (${readCnpj}) não passa na validação e a loja não está cadastrada. Confira no cupom.`);
  }

  /* itens */
  const storeKey = cleanCNPJ(receipt.cnpj) || receipt.establishmentName || '';
  const canonical = new Map<string, string>();
  ctx.categories.forEach(c => canonical.set(stripKey(c), c));
  const valid = new Set(ctx.categories);

  let known = 0, recategorized = 0, normalizedCats = 0, ruled = 0, byCode = 0, repaired = 0, offPinned = 0, offSuggested = 0;
  const offPins = loadOffPins();
  receipt.items = (input.items || []).map((item: ReceiptItem) => {
    const next: ReceiptItem = { ...item };

    // O código lido vai limpo (sem espaço nem pontuação); código que não presta some em vez de ficar como lixo.
    const code = cleanCode(next.code);
    if (code) next.code = code; else delete next.code;

    // Categoria fora da lista só por diferença de maiúsculas/acentos: usa a grafia oficial.
    if (next.category && !valid.has(next.category)) {
      const fixed = canonical.get(stripKey(next.category));
      if (fixed) { next.category = fixed; normalizedCats++; }
    }

    const hit = findMasterProduct(next.description, storeKey, ctx.masterIndex, next.code);
    if (hit) {
      known++;
      delete next.unmatched;
      if (hit.by === 'code') {
        byCode++;
        // Nome ilegível: o produto que o código apontou dá o nome ao item (o que saiu da foto fica guardado ao lado).
        if (hit.nameUnreadable && hit.master.description) {
          next.readDescription = next.description;
          next.description = hit.master.description;
          repaired++;
        }
      }
      // O código da loja é mais curto que o EAN e não serve fora dela: se o produto do cadastro tem código de barras, o item passa a usá-lo.
      if (hit.by === 'code' && next.code && codeKind(next.code) !== 'ean') {
        const ean = (hit.master.eans || []).find(e => codeKind(e) === 'ean');
        if (ean) { next.storeCode = next.code; next.code = ean; }
      }
      const mc = hit.master.category;
      // Só confia na categoria do catálogo se ela existe na taxonomia atual e é específica.
      if (mc && mc !== 'Outros' && valid.has(mc) && mc !== next.category) {
        next.category = mc;
        recategorized++;
      }
      if (!next.unitType && hit.master.unitType) next.unitType = hit.master.unitType;
    } else {
      next.unmatched = true;
      // Item novo: carne trabalhada (linguiça, bacon) não entra como corte de carne
      const fixed = ruleCategoryFor(next.description, next.category, ctx.categories);
      if (fixed) { next.category = fixed; ruled++; }
      // Gasto fora do mercado: o que a pessoa já escolheu para esta descrição vale na hora; senão fica "sugerido" para ela confirmar.
      const pin = pinnedOff(next.description, offPins);
      if (pin) { next.category = pin; next.offState = 'confirmado'; offPinned++; }
      else if (!next.offState && isOffDept(next.category)) { next.offState = 'sugerido'; offSuggested++; }
    }
    return next;
  });

  if (receipt.items.length > 0 && known > 0) {
    notes.push(`${known} de ${receipt.items.length} itens já estão no catálogo${recategorized ? `; categoria do catálogo aplicada em ${recategorized}` : ''}.`);
  }
  if (byCode > 0) {
    notes.push(`${byCode} ${byCode === 1 ? 'item reconhecido' : 'itens reconhecidos'} pelo código do produto${repaired ? `; em ${repaired} o nome estava ilegível e usei o nome do cadastro` : ''}.`);
  }
  if (ruled > 0) {
    notes.push(`${ruled} ${ruled === 1 ? 'item de carne trabalhada (linguiça, bacon) foi' : 'itens de carne trabalhada (linguiça, bacon) foram'} para a categoria de embutidos.`);
  }
  if (offPinned > 0) notes.push(`${offPinned} ${offPinned === 1 ? 'item de gasto fora do mercado já caiu' : 'itens de gasto fora do mercado já caíram'} na categoria que você escolheu antes.`);
  if (offSuggested > 0) notes.push(`${offSuggested} ${offSuggested === 1 ? 'item fora do mercado espera' : 'itens fora do mercado esperam'} a sua confirmação de categoria.`);
  if (normalizedCats > 0) {
    notes.push(`${normalizedCats} categoria(s) ajustada(s) para a grafia oficial da taxonomia.`);
  }

  return {
    receipt,
    notes,
    matched,
    cnpjUsable: Boolean(cleanCNPJ(receipt.cnpj)) && isValidCNPJ(receipt.cnpj),
  };
};

// Lojas novas lidas num lote entram no cadastro do próprio lote, para que o 2º cupom da mesma
// loja já encontre o 1º (o cadastro do app só é atualizado depois que o lote inteiro é salvo).
export const learnEstablishment = (registry: Establishment[], r: RegistryResult): void => {
  if (r.matched) return;
  const name = (r.receipt.establishmentName || '').trim();
  const cnpj = cleanCNPJ(r.receipt.cnpj);
  if (!name || isPlaceholderName(name)) return;
  if (cnpj && !r.cnpjUsable) return; // CNPJ suspeito não deve ensinar nada ao lote
  registry.push({
    cnpj: cnpj,
    ...(cleanIE(r.receipt.ie) ? { ie: cleanIE(r.receipt.ie) } : {}),
    originalName: name,
    address: r.receipt.address,
    city: r.receipt.city,
    state: r.receipt.state,
  });
};
