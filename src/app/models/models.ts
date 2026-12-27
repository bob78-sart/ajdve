export type Statut = 'Actif' | 'Inactif';

export interface Membre {
  id?: string;
  prenom: string;
  ville: string;
  tel4: string; // 4 derniers chiffres du téléphone (sert à distinguer les homonymes)
  statut: Statut;
  engagement?: number; // cotisation mensuelle prévue : 5 ou 10 €
  engagements?: Record<string, number>; // changement de tarif à partir d'une année, ex. { '2027': 10 }
  annees?: number[]; // années où le membre figure dans le fichier de suivi
  anneesNC?: number[]; // années « NC » (non concerné : maladie, déménagement hors UE…)
}

/** Une cotisation = un paiement d'un membre pour un mois (5 € ou 10 €) */
export interface Cotisation {
  id?: string;
  membreId: string;
  membreNom: string;
  annee: number;
  mois: number; // 1..12
  montant: number; // en euros
}

export interface Don {
  id?: string;
  date: string; // AAAA-MM-JJ
  annee: number;
  montant: number;
  donateur?: string;
  note?: string;
}

/** Prélèvement de la banque (5 € en 2021, puis 5,33 €) */
export interface FraisBancaire {
  id?: string;
  annee: number;
  mois: number; // 1..12
  montant: number;
  note?: string;
}

export interface Depense {
  id?: string;
  annee: number;
  trimestre: number; // 1..4
  libelle: string;
  montant: number;
  date?: string;
}

/** Chiffres du trimestre repris du fichier Excel (ex. "Inscrits 33") */
export interface Bilan {
  id?: string;
  annee: number;
  trimestre: number; // 1..4
  inscrits: number;
  montantFichier?: number;
}

/** Un projet de solidarité (kit scolaire, forage…) avec la contribution de chacun */
export interface Projet {
  id?: string;
  nom: string;
  total: number; // montant total annoncé dans le fichier
  ordre: number;
  annee?: number; // année de réalisation (sert au tri ; sinon déduite du nom)
  statut?: 'En cours' | 'Terminé'; // absent = terminé (projets de l'historique)
  contributions: ContributionProjet[];
}

export interface ContributionProjet {
  nom: string; // « AJDVE » = part prise sur la caisse de l'association
  ville: string;
  tel4: string;
  montant: number;
  caisse: boolean;
}

/** Réglages du bilan : un seul document `parametres/general` */
export interface ParametresBilan {
  ajustement: number; // « fonds non affectés » du fichier (9,54 €)
  soldeBanque: number; // solde du compte LCL au jour de la saisie
  dateBanque: string; // AAAA-MM-JJ
}

/** Un document de l'association (statuts, règlement, PV…). Le contenu est stocké à part dans `documentsContenu/{id}`. */
export interface DocumentAsso {
  id?: string;
  titre: string;
  categorie: string;
  type: 'image' | 'pdf' | 'lien';
  ordre: number;
  date: string; // AAAA-MM-JJ
  lien: string | null;
  miniature: string | null; // petite image (data URL) pour la grille
  nomFichier: string | null;
}

/** Projet que l'association souhaite réaliser (liste de projets à venir, partagée dans le groupe) */
export interface ProjetPrevu {
  id?: string;
  ordre: number;
  categorie: string; // ex. « Eau & Assainissement »
  nom: string;
  type: 'Lucratif' | 'Infrastructure' | 'Social' | 'Information'; // « Information » = encadré sans numéro (marchés, budget…)
  objectif: string;
  details: string[]; // une ligne par point
}
