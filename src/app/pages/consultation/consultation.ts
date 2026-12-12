import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

/** Lien à donner aux membres : connexion automatique en lecture seule */
@Component({
  selector: 'app-consultation',
  templateUrl: './consultation.html',
  styleUrl: './consultation.scss',
})
export class Consultation {
  private auth = inject(AuthService);
  private router = inject(Router);
  erreur = signal('');

  constructor() {
    this.entrer();
  }

  async entrer() {
    this.erreur.set('');
    try {
      await this.auth.attendre();
      if (!this.auth.user()) await this.auth.loginInvite();
      await this.router.navigateByUrl('/tableau');
    } catch (e: any) {
      this.erreur.set("Connexion en consultation impossible : " + (e?.message ?? e));
    }
  }
}
