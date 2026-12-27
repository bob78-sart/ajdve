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

export type Role = 'admin' | 'tresorier' | 'president' | 'secretariat';
export interface Compte { nom: string; role: Role; }

export const LIBELLE_ROLE: Record<Role, string> = {
  admin: 'Administrateur', tresorier: 'Trésorier', president: 'Président', secretariat: 'Secrétariat',
};

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  user = signal<User | null>(null);
  private prete: Promise<void>;

  /**
   * Compte connecté et son rôle. Les rôles se déclarent dans environment.comptes (UID → nom + rôle) ;
   * les anciens `adminUids` restent valables et valent « admin ».
   */
  compte = computed<Compte | null>(() => {
    const u = this.user();
    if (!u) return null;
    const declares = (environment as unknown as { comptes?: Record<string, Compte> }).comptes;
    if (declares?.[u.uid]) return declares[u.uid];
    return environment.adminUids.includes(u.uid) ? { nom: u.email ?? 'Administrateur', role: 'admin' } : null;
  });

  /** Peut saisir et modifier les chiffres : admin, trésoriers, président */
  isAdmin = computed(() => ['admin', 'tresorier', 'president'].includes(this.compte()?.role ?? ''));
  /** Seul le compte admin : import Excel (remplace les données) */
  isSuperAdmin = computed(() => this.compte()?.role === 'admin');
  isSecretariat = computed(() => this.compte()?.role === 'secretariat');
  /** Documents (PV, statuts, règlement, organigramme) : gestion + secrétariat */
  peutDocuments = computed(() => this.isAdmin() || this.isSecretariat());

  /** Membre en simple consultation (connexion anonyme) */
  invite = computed(() => !!this.user() && !this.compte());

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
