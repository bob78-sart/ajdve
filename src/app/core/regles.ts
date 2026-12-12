/**
 * Règles de suivi des cotisations (reprises du tableau de bord Excel AJDVE).
 * Fichier sans dépendance : testable seul.
 */

export const PREMIERE_ANNEE = 2020;
export const PREMIER_MOIS = 10; // l'association démarre en octobre 2020

export interface MembreRegles {
  id?: string;
  prenom: string;
  ville: string;
  tel4: string;
  statut: 'Actif' | 'Inactif';
  engagement?: number; // 5 ou 10 € par mois
  engagements?: Record<string, number>; // changement de tarif à partir d'une année (ex. { '2027': 10 })
  annees?: number[]; // années où le membre figure dans le fichier
  anneesNC?: number[]; // années marquées « NC » (non concerné)
}

export interface PaiementRegles {
  annee: number;
  mois: number;
  montant: number;
}

export type StatutCotisation = 'A jour' | 'En retard' | 'Jamais cotisé' | 'NC' | 'Ignoré';

export interface Situation {
  statut: StatutCotisation;
  engagement: number;
  moisDus: number; // tous mois confondus, mois en cours compris
  moisDusAnnee: number; // année en cours seulement
  montantDu: number;
  totalPaye: number;
  nbPaiements: number;
}

/** Mois que le membre devait payer pour une année (jusqu'au mois de référence pour l'année en cours). */
export function moisAttendus(annee: number, ref: Date): number[] {
  const a = ref.getFullYear();
  if (annee > a || annee < PREMIERE_ANNEE) return [];
  const debut = annee === PREMIERE_ANNEE ? PREMIER_MOIS : 1;
  const fin = annee === a ? ref.getMonth() + 1 : 12;
  const l: number[] = [];
  for (let m = debut; m <= fin; m++) l.push(m);
  return l;
}

export function engagementDe(m: MembreRegles, paiements: PaiementRegles[]): number {
  if (m.engagement) return m.engagement;
  const dernier = [...paiements].sort((x, y) => y.annee * 100 + y.mois - (x.annee * 100 + x.mois))[0];
  return dernier ? dernier.montant : 5;
}

/**
 * Cotisation mensuelle d'une année donnée : le tarif de base, ou le dernier changement de tarif dont l'année est ≤ à celle-ci.
 * Quand un changement existe, le tarif de base ne dépend plus des paiements postérieurs (pas d'effet rétroactif).
 */
export function engagementPour(m: MembreRegles, paiements: PaiementRegles[], annee: number): number {
  const ch = m.engagements ?? {};
  const annees = Object.keys(ch).map(Number).filter((y) => !Number.isNaN(y)).sort((x, y) => x - y);
  const applicables = annees.filter((y) => y <= annee);
  if (applicables.length) return ch[String(applicables[applicables.length - 1])];
  if (annees.length) return engagementDe(m, paiements.filter((p) => p.annee < annees[0]));
  return engagementDe(m, paiements);
}

export function situation(m: MembreRegles, paiements: PaiementRegles[], ref: Date): Situation {
  const a = ref.getFullYear();
  const moisCourant = ref.getMonth() + 1;
  const payes = new Set(paiements.map((p) => p.annee * 100 + p.mois));
  const nc = m.anneesNC ?? [];
  const annees = (m.annees?.length ? m.annees : [...new Set([...paiements.map((p) => p.annee), a])]).filter(
    (y) => !nc.includes(y),
  );

  let moisDus = 0;
  let moisDusAnnee = 0;
  let retardAvantMoisCourant = 0;
  let montantDu = 0;
  for (const y of annees) {
    const tarif = engagementPour(m, paiements, y);
    for (const mo of moisAttendus(y, ref)) {
      if (payes.has(y * 100 + mo)) continue;
      moisDus++;
      montantDu += tarif;
      if (y === a) {
        moisDusAnnee++;
        if (mo < moisCourant) retardAvantMoisCourant++;
      }
    }
  }

  const engagement = engagementPour(m, paiements, a);
  const totalPaye = Math.round(paiements.reduce((s, p) => s + p.montant, 0) * 100) / 100;
  const base = { engagement, moisDus, moisDusAnnee, montantDu, totalPaye, nbPaiements: paiements.length };

  if (nc.includes(a)) return { ...base, statut: 'NC', moisDus: 0, moisDusAnnee: 0, montantDu: 0 };
  // jamais payé, présent depuis au moins deux ans et jamais « NC » : le montant dû reste calculé
  if (!paiements.length && (m.annees?.length ?? 0) >= 2 && !nc.length) return { ...base, statut: 'Jamais cotisé' };
  return { ...base, statut: retardAvantMoisCourant === 0 ? 'A jour' : 'En retard' };
}

/** Minuscules, sans accents (copie locale pour rester sans dépendance) */
export function cleNom(s: string): string {
  return (s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Deux lignes sont le même membre si le prénom est identique et que les 4 chiffres concordent
 * (ou qu'un des deux est vide : certaines années le téléphone n'est pas rempli).
 * La ville est ignorée : elle change d'une année à l'autre.
 */
export function memePersonne(a: { prenom: string; tel4: string }, b: { prenom: string; tel4: string }): boolean {
  return cleNom(a.prenom) === cleNom(b.prenom) && (!a.tel4 || !b.tel4 || a.tel4 === b.tel4);
}

/** Mois dus et non payés (du plus ancien au plus récent), hors années « NC ». Sert à régler les arriérés dans l'ordre. */
export function moisImpayes(m: MembreRegles, paiements: PaiementRegles[], ref: Date): { annee: number; mois: number }[] {
  const payes = new Set(paiements.map((p) => p.annee * 100 + p.mois));
  const nc = m.anneesNC ?? [];
  const a = ref.getFullYear();
  const annees = (m.annees?.length ? m.annees : [...new Set([...paiements.map((p) => p.annee), a])]).filter((y) => !nc.includes(y)).sort((x, y) => x - y);
  const l: { annee: number; mois: number }[] = [];
  for (const y of annees) for (const mo of moisAttendus(y, ref)) if (!payes.has(y * 100 + mo)) l.push({ annee: y, mois: mo });
  return l;
}
