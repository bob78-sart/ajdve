import type { Worksheet } from 'exceljs';
import { ContributionProjet, Statut } from '../models/models';
import { arrondir, lireMontant, norm } from './outils';
import { memePersonne } from './regles';

export const MOIS_NOMS = [
  'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre',
];

export interface LigneAnalyse {
  prenom: string;
  ville: string;
  tel4: string;
  statut: Statut;
  paiements: Record<number, number>; // mois -> montant
  nc: boolean; // "NC" dans les cases de paiement
}

export interface InfoTrimestre {
  inscrits?: number;
  montant?: number;
  depenses?: number;
  libelle?: string;
}

export interface Analyse {
  lignes: LigneAnalyse[];
  moisPresents: number[];
  trimestres: Record<number, InfoTrimestre>;
  solde?: number;
  don?: number;
  fraisMontant?: number;
  fraisNb?: number;
  avertissements: string[];
}

function valeur(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (v instanceof Date) return null;
  if (typeof v === 'object') {
    const o = v as any;
    if ('result' in o) return valeur(o.result);
    if (Array.isArray(o.richText)) return o.richText.map((t: any) => t.text).join('');
    if ('text' in o) return String(o.text);
  }
  return null;
}

function nombre(v: unknown): number | null {
  return lireMontant(valeur(v));
}

function texte(v: unknown): string {
  const x = valeur(v);
  return x === null ? '' : String(x).trim();
}

export function analyser(ws: Worksheet): Analyse {
  const res: Analyse = { lignes: [], moisPresents: [], trimestres: {}, avertissements: [] };
  const nbLig = ws.rowCount;
  const nbCol = Math.max(ws.columnCount, 30);
  const cell = (r: number, c: number) => ws.getCell(r, c).value;

  // 1. ligne d'en-têtes (colonne « Prénoms »)
  let hRow = 0;
  for (let r = 1; r <= Math.min(15, nbLig) && !hRow; r++) {
    for (let c = 1; c <= nbCol; c++) {
      const t = norm(texte(cell(r, c)));
      if (['prenoms', 'prenom', 'nom', 'noms'].includes(t)) { hRow = r; break; }
    }
  }
  if (!hRow) {
    res.avertissements.push('Colonne « Prénoms » introuvable dans cette feuille.');
    return res;
  }

  const col = { prenom: 0, ville: 0, tel: 0, statut: 0, mois: {} as Record<number, number> };
  let derniereColTable = 0;
  for (let c = 1; c <= nbCol; c++) {
    const t = norm(texte(cell(hRow, c)));
    if (!t) continue;
    if (['prenoms', 'prenom', 'nom', 'noms'].includes(t)) col.prenom = c;
    else if (t === 'ville') col.ville = c;
    else if (['tphone', 'telephone', 'tel', 'phone'].includes(t)) col.tel = c;
    else if (t === 'statut') col.statut = c;
    else if (t === 'arrieres') derniereColTable = Math.max(derniereColTable, c);
    else {
      const m = MOIS_NOMS.indexOf(t);
      if (m >= 0) col.mois[m + 1] = c;
      else continue;
    }
    derniereColTable = Math.max(derniereColTable, c);
  }
  derniereColTable = Math.max(derniereColTable, col.statut, col.ville, col.prenom);
  res.moisPresents = Object.keys(col.mois).map(Number).sort((a, b) => a - b);
  if (!res.moisPresents.length) res.avertissements.push('Aucune colonne de mois reconnue (Octobre, Novembre…).');

  // 2. les membres
  let dernierLigne = hRow;
  for (let r = hRow + 1; r <= nbLig; r++) {
    const prenom = texte(cell(r, col.prenom));
    if (!prenom || ['total', 'totaux'].includes(norm(prenom))) break;
    dernierLigne = r;
    const ville = col.ville ? texte(cell(r, col.ville)) : '';
    const chiffres = col.tel ? texte(cell(r, col.tel)).replace(/\D/g, '') : '';
    const tel4 = chiffres.length >= 4 ? chiffres.slice(-4) : '';
    const statut: Statut = norm(col.statut ? texte(cell(r, col.statut)) : '') === 'inactif' ? 'Inactif' : 'Actif';
    const paiements: Record<number, number> = {};
    let nc = false;
    for (const m of res.moisPresents) {
      const v = cell(r, col.mois[m]);
      const n = nombre(v);
      if (n !== null && n > 0) paiements[m] = n;
      else if (norm(texte(v)) === 'nc') nc = true;
    }
    res.lignes.push({ prenom, ville, tel4, statut, paiements, nc });
  }

  // 3. blocs de bilan (à droite ou sous le tableau)
  let trimestre = 0;
  const apres = (r: number, c: number): { n: number; note: string } | null => {
    for (let k = 1; k <= 3; k++) {
      const n = nombre(cell(r, c + k));
      if (n !== null) {
        let note = '';
        for (let j = k + 1; j <= k + 3 && !note; j++) {
          const x = texte(cell(r, c + j));
          if (x && nombre(cell(r, c + j)) === null) note = x;
        }
        return { n, note };
      }
    }
    return null;
  };

  for (let r = 1; r <= nbLig; r++) {
    for (let c = 1; c <= nbCol; c++) {
      if (r >= hRow && r <= dernierLigne && c <= derniereColTable) continue; // dans le tableau des membres
      const v = valeur(cell(r, c));
      if (typeof v !== 'string') continue;
      const t = norm(v);
      const mq = /^t([1-4])(\s|$)/.exec(t);
      if (mq) { trimestre = Number(mq[1]); continue; }
      if (t.startsWith('bilan annuel')) { trimestre = 0; continue; }

      const info = (q: number) => (res.trimestres[q] ??= {});
      const val = apres(r, c);
      if (!val) continue;
      if ((t === 'inscrits' || t === "nbre d'inscrits" || t === 'nbre inscrits') && trimestre) info(trimestre).inscrits = val.n;
      else if (t === 'montant' && trimestre) info(trimestre).montant = val.n;
      else if (t === 'depenses' && trimestre) { info(trimestre).depenses = val.n; info(trimestre).libelle = val.note; }
      else if (t === 'don' || t === 'dons') res.don = val.n;
      else if (t === 'solde') res.solde = val.n;
      else if (t === 'frais bancaire' || t === 'frais bancaires') res.fraisMontant = val.n;
      else if (['nbre_mois', 'nbre mois', 'nombre de mois'].includes(t)) res.fraisNb = val.n;
    }
  }
  return res;
}

// ====================================================================================
//  Fichier complet : une feuille par année + Bilans_AAAA_AAAA + PROJETS
// ====================================================================================

export interface AnneeClasseur {
  annee: number;
  feuille: string;
  nbMembres: number;
  nbPaiements: number;
  total: number;
  montantsBilan: number; // somme des « Montant » des 4 trimestres du fichier (contrôle)
  nbNC: number;
}

export interface MembreClasseur {
  cle: string;
  prenom: string;
  ville: string;
  tel4: string;
  statut: Statut;
  engagement: number;
  annees: number[];
  anneesNC: number[];
}

export interface ProjetClasseur {
  nom: string;
  statut: 'En cours' | 'Terminé';
  total: number;
  ordre: number;
  contributions: ContributionProjet[];
}

export interface Classeur {
  annees: AnneeClasseur[];
  membres: MembreClasseur[];
  cotisations: { cle: string; prenom: string; annee: number; mois: number; montant: number }[];
  bilans: { annee: number; trimestre: number; inscrits: number; montantFichier?: number }[];
  depenses: { annee: number; trimestre: number; libelle: string; montant: number }[];
  dons: { annee: number; date: string; montant: number; note: string }[];
  frais: { annee: number; mois: number; montant: number }[];
  ajustement: number;
  soldeBanque: number | null;
  dateBanque: string;
  projets: ProjetClasseur[];
  avertissements: string[];
}

export function anneeDeFeuille(nom: string): number | null {
  if (!norm(nom).startsWith('cotisation')) return null;
  const m = /(20\d{2})\s*$/.exec(nom.trim());
  return m ? Number(m[1]) : null;
}

const aaaammjj = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function lireClasseur(wb: import('exceljs').Workbook): Classeur {
  const c: Classeur = {
    annees: [], membres: [], cotisations: [], bilans: [], depenses: [], dons: [], frais: [],
    ajustement: 0, soldeBanque: null, dateBanque: '', projets: [], avertissements: [],
  };

  // 1. feuilles de cotisations, de la plus ancienne à la plus récente
  const feuilles = wb.worksheets
    .map((w) => ({ w, annee: anneeDeFeuille(w.name) }))
    .filter((x): x is { w: Worksheet; annee: number } => x.annee !== null)
    .sort((a, b) => a.annee - b.annee);
  if (!feuilles.length) c.avertissements.push('Aucune feuille « Cotisations … AAAA » trouvée.');

  const parAnnee = new Map<number, AnneeClasseur>();
  for (const { w, annee } of feuilles) {
    const a = analyser(w);
    for (const av of a.avertissements) c.avertissements.push(`${w.name} : ${av}`);
    let nbPaiements = 0;
    let total = 0;
    let nbNC = 0;
    for (const l of a.lignes) {
      let m = c.membres.find((x) => memePersonne(x, l));
      if (!m) {
        m = { cle: `m${c.membres.length + 1}`, prenom: l.prenom, ville: l.ville, tel4: l.tel4, statut: l.statut, engagement: 5, annees: [], anneesNC: [] };
        c.membres.push(m);
      }
      if (l.ville) m.ville = l.ville; // la ville change d'une année à l'autre : on garde la dernière
      if (!m.tel4 && l.tel4) m.tel4 = l.tel4;
      m.statut = l.statut;
      m.annees.push(annee);
      if (l.nc) { m.anneesNC.push(annee); nbNC++; }
      for (const [mo, v] of Object.entries(l.paiements)) {
        c.cotisations.push({ cle: m.cle, prenom: l.prenom, annee, mois: Number(mo), montant: v });
        nbPaiements++;
        total += v;
        m.engagement = v; // dernier paiement connu (les feuilles sont lues dans l'ordre)
      }
    }
    parAnnee.set(annee, { annee, feuille: w.name, nbMembres: a.lignes.length, nbPaiements, total: arrondir(total), montantsBilan: 0, nbNC });
  }

  // 2. feuille Bilans_AAAA_AAAA
  const wsB = wb.worksheets.find((w) => norm(w.name).startsWith('bilans_') && /20\d{2}/.test(w.name)) ?? wb.worksheets.find((w) => norm(w.name).startsWith('bilans'));
  if (!wsB) c.avertissements.push('Feuille « Bilans_2020_2026 » introuvable : dépenses, frais et inscrits non importés.');
  else lireBilans(wsB, c, parAnnee);

  // 3. PROJETS
  const wsP = wb.worksheets.find((w) => norm(w.name) === 'projets');
  if (wsP) c.projets = lireProjets(wsP, c.avertissements);

  c.annees = [...parAnnee.values()];
  return c;
}

function lireBilans(ws: Worksheet, c: Classeur, parAnnee: Map<number, AnneeClasseur>) {
  const nbLig = Math.max(ws.rowCount, 60);
  const nbCol = Math.max(ws.columnCount, 34);
  const cell = (r: number, col: number) => ws.getCell(r, col).value;
  const valeurApres = (r: number, col: number, max = 3): { n: number; k: number } | null => {
    for (let k = 1; k <= max; k++) {
      const n = nombre(cell(r, col + k));
      if (n !== null) return { n, k };
    }
    return null;
  };

  // blocs « Bilan Annuel AAAA »
  const entetes: { r: number; col: number; annee: number }[] = [];
  for (let r = 1; r <= nbLig; r++)
    for (let col = 1; col <= nbCol; col++) {
      const t = norm(texte(cell(r, col)));
      const m = /^bilan annuel (20\d{2})/.exec(t);
      if (m) entetes.push({ r, col, annee: Number(m[1]) });
    }

  for (const h of entetes) {
    const suivantMemeLigne = entetes.filter((x) => x.r === h.r && x.col > h.col).map((x) => x.col);
    const colFin = suivantMemeLigne.length ? Math.min(...suivantMemeLigne) - 1 : Math.min(nbCol, h.col + 9);
    const dessous = entetes.filter((x) => x.r > h.r && x.col >= h.col - 1 && x.col <= colFin).map((x) => x.r);
    const rFin = dessous.length ? Math.min(...dessous) - 1 : nbLig;

    let q = 0;
    const infos: Record<number, { inscrits?: number; montant?: number; depenses?: number; libelle?: string; noteMontant?: string }> = {};
    let fraisMontant = 0;
    let fraisNb = 0;
    for (let r = h.r + 1; r <= rFin; r++) {
      for (let col = h.col; col <= colFin; col++) {
        const t = norm(texte(cell(r, col)));
        if (!t) continue;
        const mq = /^t([1-4]) /.exec(t + ' ');
        if (mq) { q = Number(mq[1]); continue; }
        const v = valeurApres(r, col);
        if (!v) continue;
        const info = (infos[q] ??= {});
        if (['inscrits', "nbre d'inscrits", 'nbre inscrits'].includes(t) && q) info.inscrits = v.n;
        else if (t === 'montant' && q) {
          info.montant = v.n;
          for (let j = v.k + 1; j <= v.k + 3; j++) {
            const x = texte(cell(r, col + j));
            if (x && nombre(cell(r, col + j)) === null) { info.noteMontant = x; break; }
          }
        }
        else if (t === 'depenses' && q) {
          info.depenses = v.n;
          // libellé : texte à droite du montant, parfois complété sur la ligne du dessous
          const notes: string[] = [];
          for (let j = v.k + 1; j <= v.k + 3; j++) {
            const x = texte(cell(r, col + j));
            if (x && nombre(cell(r, col + j)) === null) { notes.push(x); break; }
          }
          const dessus = texte(cell(r + 1, col + v.k + 1));
          if (dessus && !texte(cell(r + 1, col)) && nombre(cell(r + 1, col + v.k + 1)) === null) notes.push(dessus);
          info.libelle = notes.join(' — ');
        } else if ((t === 'don' || t === 'dons') && col === h.col) {
          c.dons.push({ annee: h.annee, date: `${h.annee}-12-31`, montant: v.n, note: 'Don (bilan annuel)' });
        } else if (t === 'frais bancaire' || t === 'frais bancaires') fraisMontant = v.n;
        else if (['nbre_mois', 'nbre mois', 'nombre de mois'].includes(t)) fraisNb = v.n;
      }
    }

    let sommeMontants = 0;
    for (const [qs, info] of Object.entries(infos)) {
      const qn = Number(qs);
      if (!qn) continue;
      if (info.inscrits !== undefined) c.bilans.push({ annee: h.annee, trimestre: qn, inscrits: info.inscrits, montantFichier: info.montant });
      if (info.montant) sommeMontants += info.montant;
      if (info.depenses && info.depenses > 0) c.depenses.push({ annee: h.annee, trimestre: qn, libelle: info.libelle || info.noteMontant || `Dépenses T${qn}`, montant: info.depenses });
    }
    const an = parAnnee.get(h.annee);
    if (an) an.montantsBilan = arrondir(sommeMontants);
    // frais : on place les mois à la fin de l'année (ou au début pour l'année en cours)
    if (fraisMontant > 0 && fraisNb > 0) {
      const debut = h.annee === new Date().getFullYear() ? 1 : Math.max(1, 13 - fraisNb);
      for (let i = 0; i < fraisNb && debut + i <= 12; i++) c.frais.push({ annee: h.annee, mois: debut + i, montant: fraisMontant });
    }
  }

  // réglages globaux (n'importe où dans la feuille)
  for (let r = 1; r <= nbLig; r++)
    for (let col = 1; col <= nbCol; col++) {
      const t = norm(texte(cell(r, col)));
      const dessous = (fn: (v: unknown) => boolean) => {
        for (let k = 1; k <= 3; k++) { const v = valeur2(cell(r + k, col)); if (fn(v)) return v; }
        return null;
      };
      if (t === 'non affectes') { const v = dessous((x) => typeof x === 'number'); if (typeof v === 'number') c.ajustement = arrondir(v); }
      else if (t.startsWith('solde compte')) { const v = dessous((x) => typeof x === 'number'); if (typeof v === 'number') c.soldeBanque = arrondir(v); }
      else if (t.startsWith('date de mise a jour')) { const v = dessous((x) => x instanceof Date); if (v instanceof Date) c.dateBanque = aaaammjj(v); }
    }
  if (c.soldeBanque === null) c.avertissements.push('« Solde compte LCL » introuvable dans la feuille Bilans.');
}

/** Comme valeur() mais garde les dates et les nombres des formules */
function valeur2(v: unknown): unknown {
  if (v && typeof v === 'object' && !(v instanceof Date) && 'result' in (v as any)) return valeur2((v as any).result);
  return v;
}

function lireProjets(ws: Worksheet, avert: string[]): ProjetClasseur[] {
  const res: ProjetClasseur[] = [];
  const nbCol = Math.max(ws.columnCount, 40);
  const nbLig = Math.max(ws.rowCount, 120);
  for (let col = 1; col <= nbCol; col++) {
    const nom = texte(ws.getCell(1, col).value);
    const tot = texte(ws.getCell(1, col + 1).value);
    // les cellules fusionnées répètent « TOTAL : 300€ » : on ne prend que les vrais titres
    if (!nom || norm(nom).startsWith('total') || !norm(tot).startsWith('total')) continue;
    const total = Number(tot.replace(/[^\d,.]/g, '').replace(',', '.')) || 0;
    const contributions: ContributionProjet[] = [];
    let vides = 0;
    for (let r = 3; r <= nbLig && vides < 12; r++) {
      const prenom = texte(ws.getCell(r, col).value);
      if (!prenom) { vides++; continue; }
      vides = 0;
      const montant = nombre(ws.getCell(r, col + 3).value);
      if (!montant || montant <= 0) continue;
      const chiffres = texte(ws.getCell(r, col + 2).value).replace(/\D/g, '');
      contributions.push({
        nom: prenom,
        ville: texte(ws.getCell(r, col + 1).value),
        tel4: chiffres.length >= 4 ? chiffres.slice(-4) : '',
        montant,
        caisse: norm(prenom) === 'ajdve',
      });
    }
    if (!contributions.length) continue; // projet vide : ignoré
    const somme = arrondir(contributions.reduce((s, x) => s + x.montant, 0));
    if (total && somme !== total) avert.push(`Projet « ${nom} » : total annoncé ${total} € mais contributions = ${somme} €.`);
    res.push({ nom, total: total || somme, ordre: res.length + 1, contributions, statut: 'Terminé' });
  }
  return res;
}
