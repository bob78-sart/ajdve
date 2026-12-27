import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { AuthService } from '../../core/auth.service';
import { PROJETS_PREVUS_INITIAUX } from '../../core/projets-prevus';
import { DonneesService } from '../../core/donnees.service';
import { arrondir, norm } from '../../core/outils';
import { Projet, ProjetPrevu } from '../../models/models';

@Component({
  selector: 'app-projets',
  imports: [CurrencyPipe, FormsModule, ButtonModule, InputTextModule, SelectModule],
  templateUrl: './projets.html',
  styleUrl: './projets.scss',
})
export class Projets {
  d = inject(DonneesService);
  auth = inject(AuthService);
  vue = signal<'realises' | 'prevus'>('realises');
  recherche = signal('');
  ouvert = signal<string>('');
  nouveauNom = '';
  erreur = signal('');

  // formulaire d'ajout d'une contribution
  choix: string | null = null; // id du membre, ou 'caisse'
  montant: number | null = null;

  liste = computed(() => {
    const q = norm(this.recherche());
    return this.d
      .projets()
      .filter((p) => !q || norm(p.nom).includes(q) || p.contributions.some((c) => norm(c.nom).includes(q)))
      .sort((a, b) => b.ordre - a.ordre); // dernier projet réalisé en premier (l'ordre du fichier est chronologique ; un nouveau projet reçoit le numéro suivant)
  });

  /** Année saisie, sinon une année « 20xx » écrite dans le nom du projet */
  anneeDe(p: Projet): number | null {
    if (p.annee) return p.annee;
    const m = /\b(20\d{2})\b/.exec(p.nom);
    return m ? Number(m[1]) : null;
  }

  async changerAnnee(p: Projet, v: unknown) {
    const n = Number(v);
    await this.d.enregistrerProjet({ ...p, annee: n >= 2000 && n <= 2100 ? n : 0 });
  }

  totalGeneral = computed(() => arrondir(this.d.projets().reduce((s, p) => s + p.total, 0)));
  partCaisse = computed(() =>
    arrondir(this.d.projets().reduce((s, p) => s + p.contributions.filter((c) => c.caisse).reduce((x, c) => x + c.montant, 0), 0)),
  );

  options = computed(() => [
    { label: 'AJDVE (caisse de l\'association)', value: 'caisse' },
    ...this.d
      .membres()
      .slice()
      .sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr'))
      .map((m) => ({ label: `${m.prenom} (${m.ville})`, value: m.id! })),
  ]);

  part(p: Projet): number {
    return arrondir(p.contributions.filter((c) => c.caisse).reduce((s, c) => s + c.montant, 0));
  }

  basculer(p: Projet) {
    this.ouvert.set(this.ouvert() === p.id ? '' : p.id!);
    this.choix = null;
    this.montant = null;
    this.erreur.set('');
  }

  triees(p: Projet) {
    return p.contributions.slice().sort((a, b) => b.montant - a.montant);
  }

  async creer() {
    const nom = this.nouveauNom.trim();
    if (!nom) return;
    try {
      await this.d.creerProjet(nom);
      this.nouveauNom = '';
    } catch (e: any) {
      this.erreur.set('Création impossible : ' + (e?.message ?? e));
    }
  }

  async ajouter(p: Projet) {
    const m = Number(this.montant);
    if (!this.choix || !(m > 0)) return this.erreur.set('Choisissez un contributeur et un montant.');
    const membre = this.d.membres().find((x) => x.id === this.choix);
    const c =
      this.choix === 'caisse' || !membre
        ? { nom: 'AJDVE', ville: '', tel4: '', montant: m, caisse: true }
        : { nom: membre.prenom, ville: membre.ville, tel4: membre.tel4, montant: m, caisse: false };
    try {
      await this.d.enregistrerProjet({ ...p, contributions: [...p.contributions, c] });
      this.choix = null;
      this.montant = null;
      this.erreur.set('');
    } catch (e: any) {
      this.erreur.set('Enregistrement impossible : ' + (e?.message ?? e));
    }
  }

  async retirer(p: Projet, index: number) {
    const c = this.triees(p)[index];
    if (!confirm(`Retirer ${c.nom} (${c.montant} €) de ce projet ?`)) return;
    const reste = p.contributions.filter((x) => x !== c);
    await this.d.enregistrerProjet({ ...p, contributions: reste });
  }

  estEnCours(p: Projet): boolean {
    return p.statut === 'En cours';
  }

  nbEnCours = computed(() => this.d.projets().filter((p) => p.statut === 'En cours').length);

  async basculerStatut(p: Projet) {
    await this.d.enregistrerProjet({ ...p, statut: this.estEnCours(p) ? 'Terminé' : 'En cours' });
  }

  async supprimer(p: Projet) {
    if (!confirm(`Supprimer le projet « ${p.nom} » ?`)) return;
    await this.d.supprimerProjet(p.id!);
  }

  // --- Projets à réaliser ---
  types: ProjetPrevu['type'][] = ['Lucratif', 'Infrastructure', 'Social', 'Information'];
  editId: string | null = null;
  fCategorie = '';
  fNom = '';
  fType: ProjetPrevu['type'] = 'Lucratif';
  fObjectif = '';
  fDetails = '';
  formOuvert = signal(false);

  nouveauPrevu() {
    this.editId = null;
    this.fCategorie = this.fNom = this.fObjectif = this.fDetails = '';
    this.fType = 'Lucratif';
    this.erreur.set('');
    this.formOuvert.set(true);
  }

  modifierPrevu(p: ProjetPrevu) {
    this.editId = p.id!;
    this.fCategorie = p.categorie;
    this.fNom = p.nom;
    this.fType = p.type;
    this.fObjectif = p.objectif;
    this.fDetails = p.details.join('\n');
    this.erreur.set('');
    this.formOuvert.set(true);
  }

  async enregistrerPrevu() {
    if (!this.fNom.trim()) return this.erreur.set('Le nom du projet est obligatoire.');
    const base = {
      categorie: this.fCategorie.trim(),
      nom: this.fNom.trim(),
      type: this.fType,
      objectif: this.fObjectif.trim(),
      details: this.fDetails.split('\n').map((x) => x.trim()).filter(Boolean),
    };
    try {
      if (this.editId) {
        const ancien = this.d.projetsPrevus().find((x) => x.id === this.editId)!;
        await this.d.modifierProjetPrevu({ ...ancien, ...base });
      } else await this.d.ajouterProjetPrevu(base);
      this.formOuvert.set(false);
      this.erreur.set('');
    } catch (e: any) {
      this.erreur.set('Enregistrement impossible : ' + (e?.message ?? e));
    }
  }

  async supprimerPrevu(p: ProjetPrevu) {
    if (!confirm(`Retirer « ${p.nom} » de la liste ?`)) return;
    try { await this.d.supprimerProjetPrevu(p.id!); } catch (e: any) { this.erreur.set('Suppression impossible : ' + (e?.message ?? e)); }
  }

  manquants = computed(() => {
    const ex = new Set(this.d.projetsPrevus().map((x) => norm(x.nom)));
    return PROJETS_PREVUS_INITIAUX.filter((x) => !ex.has(norm(x.nom))).length;
  });

  async chargerListeInitiale() {
    try { await this.d.chargerProjetsPrevusInitiaux(PROJETS_PREVUS_INITIAUX); } catch (e: any) { this.erreur.set('Chargement impossible : ' + (e?.message ?? e)); }
  }
}
