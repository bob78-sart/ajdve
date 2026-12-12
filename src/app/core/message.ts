/** Nom de l'application et lien ajoutés en bas de chaque message envoyé au groupe */
export const APP_NOM = 'AJDVE – Association des jeunes de Dickoya vivant en Europe';
export const APP_COURT = 'AJDVE';
export const ASSO_NOM = 'Association des jeunes de Dickoya vivant en Europe';
// À adapter si le site Firebase Hosting a un autre nom (voir `firebase hosting:sites:list`)
export const APP_URL = 'https://ajdve-40442.web.app';

const PIED =
  '\n\n———\n' +
  `📲 Pour plus de détails, veuillez accéder à l'application ${APP_NOM} :\n` +
  `${APP_URL}`;

/** Ajoute le pied de message une seule fois */
export function avecPied(texte: string): string {
  const t = (texte ?? '').trimEnd();
  return t.includes(APP_URL) ? t : t + PIED;
}

export interface RapportDonnees {
  date: Date;
  solde: number;
  aJour: string[];
  retard: { nom: string; mois: number; montant: number }[];
  jamais: string[];
  projets: { nom: string; total: number; enCours: boolean }[];
  bilan: { annee: number; cotisations: number; dons: number; frais: number; depenses: number; resultat: number };
  depensesAnnee: { libelle: string; montant: number }[];
  montants: boolean; // afficher les montants ou non
  prevus: { ordre: number; nom: string; type: string; objectif: string; details: string[]; categorie: string }[];
  recuMois: number; // cotisations + dons reçus pendant le mois de la date
}

const euro = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n);

/** Devise ajoutée à la fin des messages (modifiable) */
export const DEVISE = 'Ensemble, nous faisons la différence.';

const moisAnnee = (d: Date) => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(d);
const jourLong = (d: Date) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);

/** Message « Tableau de bord » (même modèle que BAMBIKO) */
export function messageTableau(r: RapportDonnees): string {
  return [
    `Tableau de bord ${APP_COURT} – ${moisAnnee(r.date)}`,
    '',
    'Bonjour à toutes et à tous,',
    `Voici le tableau de bord de l'association au ${jourLong(r.date)}.`,
    '',
    `* Total des fonds : ${euro(r.solde)}`,
    `* Reçu ce mois-ci : ${euro(r.recuMois)}`,
    '',
    DEVISE,
  ].join('\n');
}

/** Message « Point financier » */
export function messagePoint(r: RapportDonnees): string {
  return [
    `Point financier ${APP_COURT} – ${moisAnnee(r.date)}`,
    '',
    'Bonjour à toutes et à tous,',
    "Voici le point du mois de l'association.",
    '',
    `* Total des fonds : ${euro(r.solde)}`,
    `* Reçu ce mois-ci : ${euro(r.recuMois)}`,
    '',
    'Le détail se trouve dans le PDF joint. Merci à chacun pour son engagement.',
    '',
    DEVISE,
  ].join('\n');
}

/** Message « Cotisations » */
export function messageCotisations(r: RapportDonnees): string {
  const du = Math.round(r.retard.reduce((s, x) => s + x.montant, 0) * 100) / 100;
  const l = [
    `Cotisations ${r.date.getFullYear()} – situation au ${jourLong(r.date)}`,
    '',
    'Bonjour à toutes et à tous,',
    "Voici la situation des cotisations de l'association.",
    '',
    `* À jour : ${r.aJour.length} membre(s)`,
    `* En retard : ${r.retard.length} membre(s)`,
  ];
  if (r.montants) l.push(`* Reste dû au total : ${euro(du)}`);
  l.push(
    '',
    'Le détail est dans le PDF joint. Si vous avez déjà payé et que vous figurez dans la liste des retards, merci de nous le signaler. Merci à chacun !',
    '',
    DEVISE,
  );
  return l.join('\n');
}

/** Message « Projets à réaliser » */
export function messageProjetsPrevus(r: RapportDonnees): string {
  const l = [
    `Projets ${APP_COURT} – ${moisAnnee(r.date)}`,
    '',
    'Bonjour à toutes et à tous,',
    "Voici la liste des projets que l'association souhaite réaliser.",
    '',
  ];
  for (const p of r.prevus.filter((x) => x.type !== 'Information')) l.push(`* ${p.ordre}. ${p.nom}` + (p.objectif ? ` : ${p.objectif}` : ''));
  const cours = r.projets.filter((x) => x.enCours);
  if (cours.length) {
    l.push('', 'Projet(s) en cours :');
    for (const p of cours) l.push(`* ${p.nom}`);
  }
  l.push('', 'Le détail est dans le PDF joint. Vos idées sont les bienvenues !', '', DEVISE);
  return l.join('\n');
}
