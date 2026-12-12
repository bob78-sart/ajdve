import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Auth,
  User,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
} from '@angular/fire/auth';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  user = signal<User | null>(null);
  private prete: Promise<void>;

  isAdmin = computed(() => {
    const u = this.user();
    return !!u && environment.adminUids.includes(u.uid);
  });

  /** Membre en simple consultation (connexion anonyme) */
  invite = computed(() => !!this.user() && !this.isAdmin());

  constructor() {
    this.prete = new Promise<void>((resolve) => {
      onAuthStateChanged(this.auth, (u) => {
        this.user.set(u);
        resolve();
      });
    });
  }

  /** Attend que Firebase ait vérifié si quelqu'un est déjà connecté */
  attendre(): Promise<void> {
    return this.prete;
  }

  login(email: string, motDePasse: string) {
    return signInWithEmailAndPassword(this.auth, email, motDePasse);
  }

  /** Lecture seule : aucun e-mail ni mot de passe */
  loginInvite() {
    return signInAnonymously(this.auth);
  }

  motDePasseOublie(email: string) {
    return sendPasswordResetEmail(this.auth, email);
  }

  logout() {
    return signOut(this.auth);
  }
}
