import { Cotisation, Membre } from '../models/models';
import { Situation, situation } from './regles';

export interface LigneSuivi {
  membre: Membre;
  s: Situation;
}

/** Situation de chaque membre (à jour, en retard…) à la date de référence */
export function calculerSuivi(membres: Membre[], cotisations: Cotisation[], ref: Date): LigneSuivi[] {
  const parMembre = new Map<string, Cotisation[]>();
  for (const c of cotisations) {
    const l = parMembre.get(c.membreId);
    if (l) l.push(c);
    else parMembre.set(c.membreId, [c]);
  }
  return membres.map((m) => ({ membre: m, s: situation(m, parMembre.get(m.id ?? '') ?? [], ref) }));
}

export function anciennete(ref: Date): number {
  // l'association a démarré en octobre 2020
  const mois = (ref.getFullYear() - 2020) * 12 + (ref.getMonth() + 1 - 10);
  return Math.max(0, Math.floor(mois / 12));
}
