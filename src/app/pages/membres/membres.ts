import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { DonneesService } from '../../core/donnees.service';
import { norm } from '../../core/outils';
import { cleNom } from '../../core/regles';
import { Membre } from '../../models/models';

const COULEURS = ['#0d9488', '#f59e0b', '#6366f1', '#e11d48', '#0ea5e9', '#84cc16', '#a855f7', '#f97316'];

@Component({
  selector: 'app-membres',
  imports: [FormsModule, ButtonModule, DialogModule, InputTextModule, SelectModule, TableModule],
  templateUrl: './membres.html',
  styleUrl: './membres.scss',
})
export class Membres {
  d = inject(DonneesService);
  auth = inject(AuthService);
  private route = inject(ActivatedRoute);

  statuts = ['Actif', 'Inactif'];
  engagements = [5, 10, 15, 20, 25, 30];
  anneesChangement = (() => {
    const a = new Date().getFullYear();
    return [a, a + 1, a + 2, a + 3];
  })();
  chgAnnee: number | null = null; // changement de tarif à partir de cette année
  chgMontant: number | null = null;
  recherche = signal('');
  /** Arrivée depuis le tableau de bord : ?statut=Actif ou ?statut=Inactif */
  filtreStatut = signal(['Actif', 'Inactif'].includes(this.route.snapshot.queryParamMap.get('statut') ?? '') ? this.route.snapshot.queryParamMap.get('statut')! : '');

  dialogOuvert = false;
  enCours = signal(false);
  erreur = signal('');
  form: Membre = this.vide();

  liste = computed(() => {
    const q = norm(this.recherche());
    const st = this.filtreStatut();
    return this.d
      .membres()
      .filter((m) => (!st || m.statut === st) && (!q || norm(`${m.prenom} ${m.ville} ${m.tel4}`).includes(q)))
      .sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr'));
  });

  nb(statut: string): number {
    return this.d.membres().filter((m) => m.statut === statut).length;
  }

  initiales(nom: string): string {
    return (nom || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
  }

  couleur(nom: string): string {
    let h = 0;
    for (const c of nom) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return COULEURS[h % COULEURS.length];
  }

  private vide(): Membre {
    return { prenom: '', ville: '', tel4: '', statut: 'Actif' };
  }

  private cle(m: Membre): string {
    return `${norm(m.prenom)}|${norm(m.ville)}|${m.tel4.trim()}`;
  }

  ouvrir(m?: Membre) {
    this.form = m ? { ...m } : this.vide();
    const ch = Object.entries(m?.engagements ?? {}).sort((x, y) => Number(x[0]) - Number(y[0]))[0];
    this.chgAnnee = ch ? Number(ch[0]) : null;
    this.chgMontant = ch ? ch[1] : null;
    this.erreur.set('');
    this.dialogOuvert = true;
  }

  async enregistrer() {
    const f: Membre = {
      ...this.form,
      prenom: this.form.prenom.trim(),
      ville: this.form.ville.trim(),
      tel4: (this.form.tel4 ?? '').trim(),
    };
    if (this.chgAnnee && this.chgMontant) f.engagements = { [String(this.chgAnnee)]: Number(this.chgMontant) };
    else delete f.engagements;
    if (!f.prenom) return this.erreur.set('Le prénom est obligatoire.');
    if (f.tel4 && !/^\d{4}$/.test(f.tel4)) return this.erreur.set('Saisissez exactement 4 chiffres (ou laissez vide).');
    if (f.engagements && !f.engagement) return this.erreur.set('Indiquez aussi la cotisation mensuelle actuelle (5 ou 10 €) avant de programmer un changement.');
    const doublon = this.d.membres().find((x) => x.id !== f.id && this.cle(x) === this.cle(f));
    if (doublon) return this.erreur.set('Ce membre existe déjà (même prénom, ville et 4 chiffres).');

    this.enCours.set(true);
    try {
      if (f.id) await this.d.modifierMembre(f);
      else await this.d.ajouterMembre(f);
      this.dialogOuvert = false;
    } catch (e: any) {
      this.erreur.set('Enregistrement impossible : ' + (e?.message ?? e));
    } finally {
      this.enCours.set(false);
    }
  }

  // --- Fusion de deux fiches de la même personne ---
  fusionOuverte = false;
  source: Membre | null = null; // la fiche en double (celle qui disparaît)
  garderId: string | null = null; // la fiche conservée
  fusionErreur = signal('');

  /** Fiches proposées : celles qui ressemblent (même nom) en premier, puis toutes les autres */
  candidats = computed(() => {
    const s = this.source;
    if (!s) return [];
    const autres = this.d.membres().filter((x) => x.id !== s.id);
    const proches = autres.filter((x) => cleNom(x.prenom) === cleNom(s.prenom));
    const reste = autres.filter((x) => cleNom(x.prenom) !== cleNom(s.prenom));
    return [...proches, ...reste].map((x) => ({
      id: x.id!,
      etiquette: `${x.prenom} · ${x.ville}${x.tel4 ? ' · …' + x.tel4 : ''} (${this.nbPaiements(x.id!)} paiements)`,
    }));
  });

  nbPaiements(id: string): number {
    return this.d.cotisations().filter((c) => c.membreId === id).length;
  }

  /** Mois payés sur les deux fiches : on les signale, ils resteront en double sur la fiche gardée */
  get moisEnDouble(): number {
    if (!this.source || !this.garderId) return 0;
    const a = new Set(this.d.cotisations().filter((c) => c.membreId === this.source!.id).map((c) => c.annee * 100 + c.mois));
    return this.d.cotisations().filter((c) => c.membreId === this.garderId && a.has(c.annee * 100 + c.mois)).length;
  }

  ouvrirFusion(m: Membre) {
    this.source = m;
    const proche = this.d.membres().find((x) => x.id !== m.id && cleNom(x.prenom) === cleNom(m.prenom));
    // par défaut on garde la fiche qui a le plus de paiements
    this.garderId = proche ? (this.nbPaiements(proche.id!) >= this.nbPaiements(m.id!) ? proche.id! : null) : null;
    this.fusionErreur.set('');
    this.fusionOuverte = true;
  }

  async fusionner() {
    if (!this.source?.id || !this.garderId) return this.fusionErreur.set('Choisissez la fiche à conserver.');
    this.enCours.set(true);
    try {
      await this.d.fusionnerMembres(this.garderId, this.source.id);
      this.fusionOuverte = false;
    } catch (e: any) {
      this.fusionErreur.set('Fusion impossible : ' + (e?.message ?? e));
    } finally {
      this.enCours.set(false);
    }
  }

  async supprimer(m: Membre) {
    if (this.d.cotisations().some((c) => c.membreId === m.id)) {
      alert("Ce membre a des cotisations enregistrées : passez-le plutôt en « Inactif » pour garder l'historique.");
      return;
    }
    if (!confirm(`Supprimer ${m.prenom} (${m.ville}) ?`)) return;
    await this.d.supprimerMembre(m.id!);
  }
}
