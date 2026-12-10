import type { ProjetPrevu } from '../models/models';

/** Liste de départ : les 9 projets du document « Projets AJDVE » */
export const PROJETS_PREVUS_INITIAUX: Omit<ProjetPrevu, 'id' | 'ordre'>[] = [
  { categorie: 'Activités génératrices', nom: 'Boulangerie', type: 'Lucratif', objectif: "Alimente la caisse de l'association",
    details: ['Production de pain et pâtisseries', 'Vente sur les marchés locaux (mardi Madina, jeudi Niagara, samedi Sarakatya)', 'Modèle rentable et durable'] },
  { categorie: 'Matériaux de construction', nom: 'Briqueterie', type: 'Lucratif', objectif: 'Production et vente de briques',
    details: ['Production de briques de terre cuite', 'Vente aux particuliers et chantiers locaux', 'Création d\'emplois locaux'] },
  { categorie: 'Merchandising', nom: 'Goodies (mag, crayons, gourdes, t-shirts, stylos, porte-clés)', type: 'Lucratif', objectif: 'Vente de goodies et visibilité',
    details: ['Magazines et crayons', 'Gourdes écologiques', 'T-shirts, stylos, porte-clés'] },
  { categorie: 'Agriculture / Élevage', nom: 'Culture et élevage', type: 'Lucratif', objectif: 'Sécurité alimentaire et revente',
    details: ['Cultures maraîchères', 'Petit bétail', 'Autoconsommation et vente'] },
  { categorie: 'Transport', nom: 'Taxi-moto', type: 'Lucratif', objectif: 'Revenus quotidiens',
    details: ['Flotte de motos', 'Transport urbain', 'Revenus journaliers'] },
  { categorie: 'Eau & Assainissement', nom: "Distribution d'eau potable", type: 'Infrastructure', objectif: 'Raccordement et distribution depuis les 3 forages existants (Bowal, Leybowal, Bambiko)',
    details: ['Réservoir de stockage par localité', 'Réseau de tuyaux PVC vers les maisons', 'Pompe alimentée par 3 panneaux solaires par localité'] },
  { categorie: 'Environnement', nom: 'Reboisement', type: 'Social', objectif: 'Impact écologique local',
    details: ["Plantation d'arbres fruitiers", 'Espèces forestières locales', "Lutte contre l'érosion"] },
  { categorie: 'Infrastructure', nom: 'Panneaux solaires', type: 'Social', objectif: 'Électrification des zones rurales',
    details: ['Mosquée : 3 panneaux', 'Bowal, Bambiko, Leybowal : 3 panneaux chacun', 'Total : 12 points d\'énergie'] },
  { categorie: 'Infrastructure cultuelle', nom: 'Rénovation de la mosquée de Dickoya', type: 'Social', objectif: 'Rénovation et amélioration du lieu de culte',
    details: ['Rénovation et réhabilitation du bâtiment', 'Amélioration des infrastructures intérieures'] },
  { categorie: 'Stratégie commerciale', nom: 'Marchés : boulangerie et ventes', type: 'Information', objectif: 'Où et quand vendre',
    details: ['Mardi, Madina : zone résidentielle, forte demande', 'Jeudi, Niagara : hub principal, plusieurs points de vente ou boulangeries possibles', 'Samedi, Sarakatya : grand marché hebdomadaire, gros volumes'] },
  { categorie: 'Gestion budgétaire', nom: 'Flux entrants et sortants', type: 'Information', objectif: 'Ce qui alimente la caisse et ce qui est investi',
    details: ['Entrées : boulangerie (mar/jeu/sam), briques, goodies, taxi-moto, produits agricoles et élevage',
      'Sorties : 3 réservoirs, réseaux PVC et raccordements, pompes de relevage, 12 panneaux solaires, rénovation de la mosquée de Dickoya, plants et semences, maintenance boulangerie et briqueterie, reboisement'] },
];
