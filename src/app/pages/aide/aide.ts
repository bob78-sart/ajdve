import { Component, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth.service';

interface Etape { n: string; titre: string; temps: string; visuel: 'solde' | 'frais' | 'cotis' | 'ecart' | 'envoi'; points: string[]; astuce?: string; }

const CLE = 'ajdve-aide-liste';

/** Page « Aide » : mode d'emploi du mois pour la trésorière / le secrétariat, et pour les membres */
@Component({
  selector: 'app-aide',
  templateUrl: './aide.html',
  styleUrl: './aide.scss',
})
export class Aide {
  auth = inject(AuthService);

  etapes: Etape[] = [
    { n: '1', titre: 'Reporter le solde de la banque', temps: '≈ 30 secondes', visuel: 'solde',
      points: ['Sur le Tableau de bord, cliquez sur « Mise à jour du mois ».', 'Saisissez le solde du relevé LCL.', 'Choisissez la date du relevé.'],
      astuce: 'Ne changez pas les fonds non affectés, sauf consigne du président.' },
    { n: '2', titre: 'Saisir les frais bancaires', temps: '≈ 30 secondes', visuel: 'frais',
      points: ['Dans le même panneau, repérez « Frais bancaires de » l’année.', 'Indiquez les frais par mois et le nombre de mois écoulés.', 'Cliquez sur « Enregistrer » : un seul bouton enregistre le solde et les frais.'],
      astuce: 'Janvier = 1 mois, février = 2 mois… jusqu’à 12.' },
    { n: '3', titre: 'Saisir les cotisations reçues', temps: '3 à 5 minutes', visuel: 'cotis',
      points: ['Ouvrez l’onglet Cotisations.', 'Sur la ligne du membre qui a payé, cliquez sur « Saisir ».', 'Choisissez « Du mois » et « Au mois » : le montant se calcule seul.'],
      astuce: 'Une erreur ? « Modifier » ou « Supprimer » sur la même ligne.' },
    { n: '✓', titre: 'Vérifier que l’écart est à 0', temps: 'contrôle', visuel: 'ecart',
      points: ['Revenez au Tableau de bord.', 'Regardez la pastille sous le solde : « écart 0 » veut dire que tout est saisi.'],
      astuce: 'Écart différent de 0 ? Il manque une cotisation, des frais ou une dépense, ou une ligne est en double.' },
    { n: '4', titre: 'Envoyer au groupe', temps: '≈ 1 minute', visuel: 'envoi',
      points: ['Sur le Tableau de bord, cliquez sur « Préparer » dans le bandeau jaune.', 'Choisissez le message « Cotisations » (les trois tableaux et le total dû).', 'Enregistrez l’image ou le PDF, puis envoyez-le dans le groupe WhatsApp.'],
      astuce: 'Le « Point financier » se publie de la même façon, si besoin.' },
  ];

  occasionnel = [
    ['Nouveau membre', 'Membres : ajouter avec prénom, ville, 4 derniers chiffres et cotisation prévue.'],
    ['Changement de cotisation', 'Membres : choisir l’année de départ et le nouveau montant.'],
    ['Membre inactif', 'Membres : passer le statut en inactif ; il sort des retards.'],
    ['Dépense', 'Bilan annuel : choisir l’année et le trimestre, puis libellé et montant.'],
    ['Historique des frais', 'Bilan annuel : tableau des frais bancaires depuis 2020.'],
    ['Projet à réaliser', 'Projets : ajouter ou modifier, puis l’envoyer au groupe.'],
  ];

  liste = ['Mise à jour du mois : solde LCL et date', 'Frais bancaires : par mois × nombre de mois', 'Cotisations : « Saisir » pour chaque paiement', 'Écart à 0 sur le tableau de bord', 'Envoyer au groupe : Cotisations'];
  coches = signal<boolean[]>(this.lire());

  private lire(): boolean[] {
    try {
      const v = JSON.parse(localStorage.getItem(CLE) ?? '[]');
      if (Array.isArray(v) && v.length === this.liste?.length) return v;
    } catch { /* stockage indisponible */ }
    return [false, false, false, false, false];
  }

  basculer(i: number) {
    const c = [...this.coches()];
    c[i] = !c[i];
    this.maj(c);
  }

  toutDecocher() { this.maj(this.liste.map(() => false)); }

  private maj(c: boolean[]) {
    this.coches.set(c);
    try { localStorage.setItem(CLE, JSON.stringify(c)); } catch { /* ignoré */ }
  }
}
