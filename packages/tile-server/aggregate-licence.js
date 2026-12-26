/**
 * The licence classes of the committed datasets. A set is `open` or not open (vendor demos, restricted or
 * non-commercial terms) as a whole (aggregate-live.js); within the open sets, an entry whose `licence` names no
 * licence and no term at all is in a third class, "licence unknown": the public ArcGIS items whose licence field is
 * empty or a disclaimer, the viewers that state nothing ("not stated", "not checked", "see item"…). Such an entry is
 * neither open (no licence grants its use) nor restricted (nothing forbids it): it stays out of `open` and
 * `open-regional`, is served alone by `licence-unknown`, and stays in `world` and `world-all`.
 *
 * The test reads the free text of `licence` (what the search passes copied from each item):
 * - unknown: no text, or text that names no licence, grant or term (a disclaimer, a copyright line, a link title);
 * - unknown too: a hedge ("not stated", "not checked", "likely public domain", "generally free") unless it names a
 *   specific licence (CC0, CC BY…, ODbL, Etalab…) the source gives;
 * - otherwise known: an open licence or grant (CC0, CC BY*, ODbL, PDDL, DL-DE, Etalab / Licence Ouverte, OGL, public
 *   domain, "free to use", "cite the source"…) or a restricting term (non-commercial, internal use, demo only,
 *   "without permission", all rights reserved, a vendor's copyright on "commercial imagery … not open data"…).
 *
 * The 2026-12-22 review (scripts/photomesh-search/curation) read every public ArcGIS item again and wrote what it
 * found into `licence`: the item's terms, a licence named in its credits or description, the terms an organisation
 * gives for all its data (a US federal agency, GEO RĪGA, the Estonian Land Board…), else "not stated on the item
 * (checked 2026-12-22)". An entry of an open set whose text is a restricting term moved to
 * vendor-meshes, vendor-scans or restricted-meshes.
 *
 * Since 2026-12-23 a Creative Commons licence with a non-commercial or no-derivatives clause (CC BY-NC, BY-NC-SA,
 * BY-ND, BY-NC-ND) is no longer served as open. It stays in the restricted class (a term restricts use) and carries
 * a flag of its own, `licenceNonCommercial`: such entries stay in the files of the open sets and are served by
 * `open-nc` (rule `nc`), never by `open` (rule `open`: an open licence or grant only). Other non-commercial terms
 * (a publisher's own wording, no Creative Commons licence named) are plain restricting terms, in the non-open sets.
 * ODbL alone counts as not open (a share-alike database licence); a text that names it beside CC BY stays open.
 * Japan's Public Data License (公共データ利用規約 第1.0版, PDL1.0, compatible with CC BY 4.0) is named like the
 * government standard terms (2026-12-26: Saitama Prefecture's portal applies it).
 */

// a licence named by its name: enough even after a hedge
const SPECIFIC = String.raw`\bCC[- ]?0\b|\bCC[- ]?BY\b|creative\s*commons?|\bPDDL\b|\bdl-de\b|datenlizenz deutschland|\betalab\b|licence ouverte|open government licen[cs]e|\bOGL\b|\bpublic domain\b|政府標準利用規約|公共データ利用規約|\bPDL ?1\.0\b|クリエイティブ・コモンズ`;
// a grant without a licence name: open only when nothing hedges it
const GRANT = String.raw`\bopen\b|open ?data|opencontent|\bOGD\b|free (of charge|for public use|use|to use)|free use|kostenlos|uso gratuito|gratuit|no usage restrictions|no restriction|pas de restriction|can be used as desired|may be used for personal and business|disponible para su uso para todo el público|for public use|\b(cite|credit|kindly credit|cite the source)\b|作成者名を表示|出典として明記|own terms of use|standard terms of use|terms: free use|licen[cs]ed under|use limitations: none`;
// a term that restricts use (the search passes' RESTRICTED_LICENCE, plus what the open sets' texts say)
const RESTRICT = String.raw`\bno (stated )?open (data )?licen[cs]e|internal (\w+ )?use|for internal|usage interne|not for (public )?(distribution|redistribution|release)|confidential|official use only|\bFOUO\b|do not (share|distribute|copy)|all rights reserved|alle rechten voorbehouden|restricted|proprietary|non[- ]?commercial|commercial redistribution|no comercial|fines comerciales|komercyjn|nicht[- ]kommerziell|\bby[- ]nc\b|no derivative|\bdemo\b|demonstrat|(display|discussion|education(al)?|training|academic|teaching|research|evaluation)( and \w+| or \w+|, \w+)* (purposes?|use) only|only for research|testing only|express written permission|without (the )?(\w+ ){0,2}(permission|consent|authori[sz]ation|agreement)|(is|are|remain) the (sole )?property of|exploration licen[cs]e|internal evaluation|intended for use by|test host|bekijken binnen|上での表示|一切の権利|הדגמה|not open data|sales preview|not to the public|master licen[cs]e agreement|(no|geen) download|may not be sold|\bfair use\b|protected by licen[cs]e agreements|not for reuse|niet[- ]commercieel|marketing ?materiaal|not to be distributed|\bby[- ]n[cd]\b|\bby[- ]sa[- ]nc\b|no ?deriv`;
const HEDGE = String.raw`\bnot (stated|checked|specified|declared|confirmed)\b|\bnone stated\b|\bno licen[cs]e\b|\blikely\b|\bgenerally\b|\bunknown\b|\bsee (the )?item\b|\bcheck (the )?item\b|terms not checked`;

const specificRx = new RegExp(SPECIFIC, 'i'), grantRx = new RegExp(GRANT, 'i'), restrictRx = new RegExp(RESTRICT, 'i');
const hedgeRx = new RegExp(HEDGE, 'i'), guessRx = /\b(likely|generally)\b/i;
// ODbL named alone: a share-alike database licence, counted as not open (2026-12-23)
const odblRx = /\bODbL\b|open database licen[cs]e/i;
// a Creative Commons licence with a non-commercial or no-derivatives clause
const ccRx = /\bCC[- ]?BY\b|creative\s*commons?|クリエイティブ・コモンズ/i;
const ncRx = /\bby[- ](sa[- ])?n[cd]\b|\bn[cd][- ](sa|nd)\b|non[- ]?commercial|no ?deriv|no comercial|nicht[- ]kommerziell|niet[- ]commercieel|pas d[’']utilisation commerciale|非営利|改変禁止/i;

/** 'open', 'restricted' or 'unknown': the class the free text of a `licence` field puts its entry in. */
export function licenceClass(licence) {
  const t = typeof licence === 'string' ? licence.replace(/&nbsp;|&quot;/g, ' ').trim() : '';
  if (!t || /^(none|n\/a|-|unknown)\.?$/i.test(t)) return 'unknown';
  if (restrictRx.test(t)) return 'restricted';
  if (odblRx.test(t) && !specificRx.test(t)) return 'restricted';
  if (hedgeRx.test(t)) return specificRx.test(t) && !guessRx.test(t) ? 'open' : 'unknown';
  return specificRx.test(t) || grantRx.test(t) ? 'open' : 'unknown';
}

/**
 * True when the text names a Creative Commons licence with a non-commercial or no-derivatives clause (CC BY-NC,
 * BY-NC-SA, BY-ND, BY-NC-ND): the flag of the `open-nc` set. Always within the restricted class.
 */
export function licenceNonCommercial(licence) {
  const t = typeof licence === 'string' ? licence : '';
  return ccRx.test(t) && ncRx.test(t) && licenceClass(t) === 'restricted';
}

/** True when an entry's `licence` states nothing: the "licence unknown" class. */
export const licenceUnknown = (e) => licenceClass(e?.licence) === 'unknown';

/**
 * The licence rule of a set (`licence: 'open' | 'nc' | 'known' | 'unknown'`), as a test on an entry: `open` keeps
 * the entries whose licence is an open licence or grant, `nc` those under a Creative Commons non-commercial or
 * no-derivatives licence, `known` every entry whose licence names a licence or a term (open or restricting),
 * `unknown` the others. No rule keeps everything.
 */
export function licenceTest(rule) {
  if (rule === 'open') return (e) => licenceClass(e?.licence) === 'open';
  if (rule === 'nc') return (e) => licenceNonCommercial(e?.licence);
  if (rule === 'known') return (e) => !licenceUnknown(e);
  if (rule === 'unknown') return licenceUnknown;
  return () => true;
}
