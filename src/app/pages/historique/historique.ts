import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { LIBELLE_ROLE, Role } from '../../core/auth.service';
import { DonneesService, Entree } from '../../core/donnees.service';

/** Journal « qui a fait quoi » : les 300 dernières actions, la plus récente en haut */
@Component({
  selector: 'app-historique',
  imports: [DatePipe, FormsModule, ButtonModule],
  templateUrl: './historique.html',
  styleUrl: './historique.scss',
})
export class Historique implements OnInit {
  private d = inject(DonneesService);
  lignes = signal<Entree[]>([]);
  chargement = signal(false);
  erreur = signal('');
  filtre = signal('');
  libelle = LIBELLE_ROLE;

  comptes = computed(() => [...new Set(this.lignes().map((l) => l.compte))].sort());
  visibles = computed(() => this.lignes().filter((l) => !this.filtre() || l.compte === this.filtre()));

  role(r: string): string {
    return this.libelle[r as Role] ?? r;
  }

  async ngOnInit() {
    await this.actualiser();
  }

  async actualiser() {
    this.chargement.set(true);
    this.erreur.set('');
    try {
      this.lignes.set(await this.d.lireHistorique());
    } catch (e: any) {
      this.erreur.set('Lecture de l’historique impossible : ' + (e?.message ?? e) + ' (vérifiez que les règles Firestore contiennent « historique »).');
    } finally {
      this.chargement.set(false);
    }
  }
}
