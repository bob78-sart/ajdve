/** Minuscules, sans accents, espaces simplifiés : sert aux recherches et aux doublons */
export function norm(s: string | undefined | null): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Arrondi au centime (évite 0,1 + 0,2 = 0,30000000000000004) */
export function arrondir(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Lit un montant saisi en nombre ou en texte : 5, "5.00 €", "5,00 €", "1 242,39". Sinon null. */
export function lireMontant(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null; // « NC », « RAS », « 12 Mois »… ignorés
  return arrondir(parseFloat(t));
}
