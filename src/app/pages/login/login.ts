import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, ButtonModule, InputTextModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private auth = inject(AuthService);
  private router = inject(Router);

  email = '';
  motDePasse = '';
  voir = signal(false);
  enCours = signal(false);
  message = signal('');
  ok = signal(false);
  uidNonAutorise = signal('');

  async connecter() {
    this.message.set('');
    this.uidNonAutorise.set('');
    this.ok.set(false);
    this.enCours.set(true);
    try {
      await this.auth.login(this.email.trim(), this.motDePasse);
      if (this.auth.isAdmin()) {
        await this.router.navigateByUrl('/');
      } else {
        this.uidNonAutorise.set(this.auth.user()?.uid ?? '');
      }
    } catch {
      this.message.set('Adresse e-mail ou mot de passe incorrect.');
    } finally {
      this.enCours.set(false);
    }
  }

  async consulter() {
    this.message.set('');
    this.enCours.set(true);
    try {
      await this.auth.loginInvite();
      await this.router.navigateByUrl('/');
    } catch (e: any) {
      this.message.set('Consultation impossible : ' + (e?.message ?? e));
    } finally {
      this.enCours.set(false);
    }
  }

  async oublie() {
    if (!this.email.trim()) {
      this.message.set("Saisissez d'abord votre adresse e-mail.");
      return;
    }
    try {
      await this.auth.motDePasseOublie(this.email.trim());
      this.ok.set(true);
      this.message.set('Un e-mail de réinitialisation vous a été envoyé.');
    } catch {
      this.ok.set(false);
      this.message.set("Impossible d'envoyer l'e-mail. Vérifiez l'adresse.");
    }
  }

  async deconnecter() {
    await this.auth.logout();
    this.uidNonAutorise.set('');
  }
}
