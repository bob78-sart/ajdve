import { Injectable, computed, inject, signal } from '@angular/core';
// IMPORTANT : tout vient de '@angular/fire/firestore' (ne pas mélanger avec 'firebase/firestore')
import {
  Firestore,
  WriteBatch,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from '@angular/fire/firestore';
import type { Classeur } from './import-excel';
import { Bilan, Cotisation, Depense, DocumentAsso, Don, FraisBancaire, Membre, ParametresBilan, Projet, ProjetPrevu } from '../models/models';
import { AuthService } from './auth.service';
import { arrondir, norm } from './outils';
import { engagementDe, memePersonne } from './regles';

interface Donnees {
  membres: Membre[]; cotisations: Cotisation[]; dons: Don[]; frais: FraisBancaire[]; depenses: Depense[];
  bilans: Bilan[]; projets: Projet[]; projetsPrevus: ProjetPrevu[]; documents: DocumentAsso[]; parametres: ParametresBilan;
}

export interface Entree { id: string; date: string; uid: string; compte: string; role: string; action: string; detail: string; }

function nettoyer<T extends object>(o: T): Record<string, unknown> {
  // Firestore refuse les valeurs "undefined" et on ne stocke pas l'id dans le document
  return Object.fromEntries(
    Object.entries(o).filter(([k, v]) => v !== undefined && k !== 'id'),
  );
}

@Injectable({ providedIn: 'root' })
export class DonneesService {
  private fs = inject(Firestore);
  private auth = inject(AuthService);

  membres = signal<Membre[]>([]);
  cotisations = signal<Cotisation[]>([]);
  dons = signal<Don[]>([]);
  frais = signal<FraisBancaire[]>([]);
  depenses = signal<Depense[]>([]);
  bilans = signal<Bilan[]>([]);
  projets = signal<Projet[]>([]);
  projetsPrevus = signal<ProjetPrevu[]>([]);
  documents = signal<DocumentAsso[]>([]);
  parametres = signal<ParametresBilan>({ ajustement: 0, soldeBanque: 0, dateBanque: '' });
  avertissementPrevus = signal('');
  chargement = signal(false);
  erreur = signal('');

  // --- Totaux (le solde d'ouverture et le rapprochement bancaire viendront à l'étape suivante)
  totalCotisations = computed(() => arrondir(this.cotisations().reduce((s, x) => s + x.montant, 0)));
  totalDons = computed(() => arrondir(this.dons().reduce((s, x) => s + x.montant, 0)));
  totalFrais = computed(() => arrondir(this.frais().reduce((s, x) => s + x.montant, 0)));
  totalDepenses = computed(() => arrondir(this.depenses().reduce((s, x) => s + x.montant, 0)));
  /** Solde calculé = cotisations + dons − frais − dépenses + fonds non affectés (réglage) */
  solde = computed(() =>
    arrondir(
      this.totalCotisations() + this.totalDons() - this.totalFrais() - this.totalDepenses() + this.parametres().ajustement,
    ),
  );
  /** Écart avec le solde réel du compte LCL : doit être 0 avant de publier */
  ecart = computed(() => arrondir(this.parametres().soldeBanque - this.solde()));

  private async lire<T>(nom: string): Promise<T[]> {
    const snap = await getDocs(collection(this.fs, nom));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
  }

  // --- Cache local : on ne relit toute la base que si un gestionnaire a modifié quelque chose ---
  private static CLE_CACHE = 'ajdve-cache-v1';
  private static AGE_MAX = 3 * 24 * 3600 * 1000; // sécurité : on relit au moins tous les 3 jours

  private lireCache(): { v: number; t: number; d: Donnees } | null {
    try {
      const brut = localStorage.getItem(DonneesService.CLE_CACHE);
      return brut ? JSON.parse(brut) : null;
    } catch {
      return null;
    }
  }

  private sauverCache(v: number): void {
    try {
      const d: Donnees = {
        membres: this.membres(), cotisations: this.cotisations(), dons: this.dons(), frais: this.frais(),
        depenses: this.depenses(), bilans: this.bilans(), projets: this.projets(), projetsPrevus: this.projetsPrevus(),
        documents: this.documents(), parametres: this.parametres(),
      };
      localStorage.setItem(DonneesService.CLE_CACHE, JSON.stringify({ v, t: Date.now(), d }));
    } catch {
      /* stockage plein ou interdit : on fonctionne simplement sans cache */
    }
  }

  /** À appeler à la déconnexion : on ne laisse pas de données sur un téléphone partagé */
  viderCache(): void {
    try { localStorage.removeItem(DonneesService.CLE_CACHE); } catch { /* rien */ }
  }

  /** Numéro de version de la base (1 seule lecture) ; null si illisible */
  private async versionServeur(): Promise<number | null> {
    try {
      const s = await getDoc(doc(this.fs, 'meta', 'version'));
      return s.exists() ? Number((s.data() as { v: number }).v) || 0 : 0;
    } catch {
      return null;
    }
  }

  /** Une modification a eu lieu : on change le numéro de version pour que les autres appareils relisent */
  private async changerVersion(): Promise<void> {
    try {
      const v = Date.now();
      await setDoc(doc(this.fs, 'meta', 'version'), { v });
      this.sauverCache(v); // cet appareil est déjà à jour
    } catch {
      this.viderCache();
    }
  }

  async charger(forcer = false): Promise<void> {
    this.chargement.set(true);
    this.erreur.set('');
    let version: number | null = null;
    try {
      version = await this.versionServeur();
      const c = this.lireCache();
      if (!forcer && version !== null && c && c.v === version && Date.now() - c.t < DonneesService.AGE_MAX) {
        this.membres.set(c.d.membres); this.cotisations.set(c.d.cotisations); this.dons.set(c.d.dons);
        this.frais.set(c.d.frais); this.depenses.set(c.d.depenses); this.bilans.set(c.d.bilans);
        this.projets.set(c.d.projets); this.projetsPrevus.set(c.d.projetsPrevus); this.documents.set(c.d.documents);
        this.parametres.set(c.d.parametres);
        this.chargement.set(false);
        return;
      }
      const [membres, cotisations, dons, frais, depenses, bilans, projets, documents, par, prevus] = await Promise.all([
        this.lire<Membre>('membres'),
        this.lire<Cotisation>('cotisations'),
        this.lire<Don>('dons'),
        this.lire<FraisBancaire>('fraisBancaires'),
        this.lire<Depense>('depenses'),
        this.lire<Bilan>('bilans'),
        this.lire<Projet>('projets'),
        this.lire<DocumentAsso>('documents'),
        getDoc(doc(this.fs, 'parametres', 'general')),
        this.lire<ProjetPrevu>('projetsPrevus').catch((e) => {
          this.avertissementPrevus.set('Lecture de la liste des projets à réaliser impossible (règles Firestore ?) : ' + (e?.message ?? e));
          return [] as ProjetPrevu[];
        }),
      ]);
      this.projetsPrevus.set(prevus.sort((a, b) => a.ordre - b.ordre));
      this.membres.set(membres);
      this.cotisations.set(cotisations);
      this.dons.set(dons);
      this.frais.set(frais);
      this.depenses.set(depenses);
      this.bilans.set(bilans);
      this.projets.set(projets.sort((a, b) => a.ordre - b.ordre));
      this.documents.set(documents.sort((a, b) => a.ordre - b.ordre));
      if (par.exists()) this.parametres.set({ ajustement: 0, soldeBanque: 0, dateBanque: '', ...(par.data() as Partial<ParametresBilan>) });
      if (version !== null) this.sauverCache(version);
    } catch (e: any) {
      this.erreur.set('Impossible de charger les données : ' + (e?.message ?? e));
    } finally {
      this.chargement.set(false);
    }
  }

  /** Journal « qui a fait quoi » : une ligne par action, ajoutée seulement (jamais modifiée ni supprimée) */
  private noter(action: string, detail = ''): void {
    const c = this.auth.compte();
    const u = this.auth.user();
    if (!c || !u) return;
    void this.changerVersion();
    addDoc(collection(this.fs, 'historique'), {
      date: new Date().toISOString(), uid: u.uid, compte: c.nom, role: c.role, action, detail,
    }).catch(() => undefined);
  }

  // --- Membres ---
  async ajouterMembre(m: Membre): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'membres'), nettoyer(m));
    this.membres.update((l) => [...l, { ...m, id: ref.id }]);
    this.noter('Membre ajouté', `${m.prenom} (${m.ville})`);
  }

  async modifierMembre(m: Membre): Promise<void> {
    if (!m.id) return;
    await updateDoc(doc(this.fs, 'membres', m.id), nettoyer(m));
    // Les cotisations gardent une copie du nom : on la met à jour si le prénom a changé
    const aMettreAJour = this.cotisations().filter((c) => c.membreId === m.id && c.membreNom !== m.prenom);
    if (aMettreAJour.length) {
      const batch = writeBatch(this.fs);
      for (const c of aMettreAJour) batch.update(doc(this.fs, 'cotisations', c.id!), { membreNom: m.prenom });
      await batch.commit();
      this.cotisations.update((l) => l.map((c) => (c.membreId === m.id ? { ...c, membreNom: m.prenom } : c)));
    }
    this.membres.update((l) => l.map((x) => (x.id === m.id ? { ...m } : x)));
    this.noter('Membre modifié', `${m.prenom} (${m.ville})`);
  }

  async supprimerMembre(id: string): Promise<void> {
    const nom = this.membres().find((x) => x.id === id)?.prenom ?? id;
    await deleteDoc(doc(this.fs, 'membres', id));
    this.membres.update((l) => l.filter((x) => x.id !== id));
    this.noter('Membre supprimé', nom);
  }

  /**
   * Fusionne deux fiches de la même personne : tous les paiements de `retirer` passent sur `garder`,
   * les informations manquantes de `garder` sont complétées, puis la fiche `retirer` est supprimée.
   */
  async fusionnerMembres(garderId: string, retirerId: string): Promise<{ deplaces: number }> {
    const g = this.membres().find((x) => x.id === garderId);
    const r = this.membres().find((x) => x.id === retirerId);
    if (!g || !r || g.id === r.id) throw new Error('Fiches introuvables');
    const union = (a?: number[], b?: number[]) => [...new Set([...(a ?? []), ...(b ?? [])])].sort((x, y) => x - y);
    const fusion: Membre = {
      ...g,
      tel4: g.tel4 || r.tel4,
      statut: g.statut === 'Actif' || r.statut === 'Actif' ? 'Actif' : 'Inactif',
      engagement: g.engagement ?? r.engagement,
      engagements: g.engagements ?? r.engagements,
      annees: union(g.annees, r.annees),
      anneesNC: union(g.anneesNC, r.anneesNC),
    };
    if (!fusion.engagements) delete fusion.engagements;
    if (fusion.engagement === undefined) delete fusion.engagement;
    const aDeplacer = this.cotisations().filter((c) => c.membreId === retirerId);
    // d'abord on déplace les paiements et on complète la fiche gardée ; la fiche en double n'est supprimée qu'ensuite
    for (let i = 0; i < aDeplacer.length; i += 400) {
      const batch = writeBatch(this.fs);
      for (const c of aDeplacer.slice(i, i + 400)) batch.update(doc(this.fs, 'cotisations', c.id!), { membreId: garderId, membreNom: g.prenom });
      await batch.commit();
    }
    await updateDoc(doc(this.fs, 'membres', garderId), nettoyer(fusion));
    await deleteDoc(doc(this.fs, 'membres', retirerId));
    const ids = new Set(aDeplacer.map((c) => c.id));
    this.cotisations.update((l) => l.map((c) => (ids.has(c.id) ? { ...c, membreId: garderId, membreNom: g.prenom } : c)));
    this.membres.update((l) => l.filter((x) => x.id !== retirerId).map((x) => (x.id === garderId ? fusion : x)));
    this.noter('Fiches fusionnées', `${r.prenom} (${r.ville}) → ${g.prenom} (${g.ville}) · ${aDeplacer.length} paiement(s) déplacé(s)`);
    return { deplaces: aDeplacer.length };
  }

  // --- Cotisations ---
  async ajouterCotisation(c: Cotisation): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'cotisations'), nettoyer(c));
    this.cotisations.update((l) => [...l, { ...c, id: ref.id }]);
    this.noter('Cotisation saisie', `${c.membreNom} · ${c.mois}/${c.annee} · ${c.montant} €`);
  }

  /** Ajoute plusieurs mois d'un coup (règlement d'arriérés, paiement en avance) */
  async ajouterCotisations(liste: Cotisation[]): Promise<void> {
    const ajoutees: Cotisation[] = [];
    for (let i = 0; i < liste.length; i += 450) {
      const batch = writeBatch(this.fs);
      for (const c of liste.slice(i, i + 450)) {
        const ref = doc(collection(this.fs, 'cotisations'));
        batch.set(ref, nettoyer(c));
        ajoutees.push({ ...c, id: ref.id });
      }
      await batch.commit();
    }
    this.cotisations.update((l) => [...l, ...ajoutees]);
    this.noter('Cotisations saisies', `${liste[0]?.membreNom ?? ''} · ${liste.length} mois · ${arrondir(liste.reduce((s, c) => s + c.montant, 0))} €`);
  }

  async modifierCotisation(id: string, montant: number): Promise<void> {
    await updateDoc(doc(this.fs, 'cotisations', id), { montant });
    this.cotisations.update((l) => l.map((x) => (x.id === id ? { ...x, montant } : x)));
    this.noter('Cotisation modifiée', `nouveau montant ${montant} €`);
  }

  /** Modifie le montant de plusieurs paiements d'un coup */
  async modifierCotisations(ids: string[], montant: number): Promise<void> {
    for (let i = 0; i < ids.length; i += 450) {
      const batch = writeBatch(this.fs);
      for (const id of ids.slice(i, i + 450)) batch.update(doc(this.fs, 'cotisations', id), { montant });
      await batch.commit();
    }
    const set = new Set(ids);
    this.cotisations.update((l) => l.map((x) => (set.has(x.id!) ? { ...x, montant } : x)));
    this.noter('Cotisations modifiées', `${ids.length} mois · nouveau montant ${montant} €`);
  }

  /** Supprime plusieurs paiements d'un coup (plage de mois) */
  async supprimerCotisations(ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += 450) {
      const batch = writeBatch(this.fs);
      for (const id of ids.slice(i, i + 450)) batch.delete(doc(this.fs, 'cotisations', id));
      await batch.commit();
    }
    const set = new Set(ids);
    this.cotisations.update((l) => l.filter((x) => !set.has(x.id!)));
    this.noter('Cotisations supprimées', `${ids.length} mois`);
  }

  /** Frais bancaires : saisie manuelle (le solde calculé baisse du montant saisi) */
  async ajouterFrais(f: FraisBancaire): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'fraisBancaires'), nettoyer(f));
    this.frais.update((l) => [...l, { ...f, id: ref.id }]);
    this.noter('Frais bancaire ajouté', `${f.mois}/${f.annee} · ${f.montant} €`);
  }

  /** Frais d'une année = frais mensuels × nombre de mois (remplace ce qui existait pour cette année) */
  async definirFraisAnnee(annee: number, mensuel: number, nbMois: number): Promise<void> {
    const snap = await getDocs(collection(this.fs, 'fraisBancaires'));
    const anciens = snap.docs.filter((x) => (x.data() as FraisBancaire).annee === annee);
    const batch = writeBatch(this.fs);
    for (const x of anciens) batch.delete(x.ref);
    const nouveaux: FraisBancaire[] = [];
    for (let m = 1; m <= Math.min(12, nbMois); m++) {
      if (mensuel <= 0) break;
      const ref = doc(collection(this.fs, 'fraisBancaires'));
      const f = { annee, mois: m, montant: mensuel };
      batch.set(ref, f);
      nouveaux.push({ ...f, id: ref.id });
    }
    await batch.commit();
    this.frais.update((l) => [...l.filter((x) => x.annee !== annee), ...nouveaux]);
    this.noter('Frais bancaires enregistrés', `${annee} · ${mensuel} € × ${nouveaux.length} mois`);
  }

  /** Supprime les frais en double (même année, même mois, même montant) */
  async supprimerDoublonsFrais(): Promise<number> {
    const vus = new Set<string>();
    const aSupprimer: string[] = [];
    for (const f of this.frais()) {
      const k = `${f.annee}-${f.mois}-${f.montant}`;
      if (vus.has(k)) aSupprimer.push(f.id!);
      else vus.add(k);
    }
    for (let i = 0; i < aSupprimer.length; i += 450) {
      const batch = writeBatch(this.fs);
      for (const id of aSupprimer.slice(i, i + 450)) batch.delete(doc(this.fs, 'fraisBancaires', id));
      await batch.commit();
    }
    const set = new Set(aSupprimer);
    this.frais.update((l) => l.filter((x) => !set.has(x.id!)));
    if (aSupprimer.length) this.noter('Doublons de frais supprimés', `${aSupprimer.length} ligne(s)`);
    return aSupprimer.length;
  }

  /** Dernières lignes du journal (lecture à la demande, pas en direct) */
  async lireHistorique(): Promise<Entree[]> {
    const snap = await getDocs(query(collection(this.fs, 'historique'), orderBy('date', 'desc'), limit(300)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Entree);
  }

  async ajouterDepense(x: Depense): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'depenses'), nettoyer(x));
    this.depenses.update((l) => [...l, { ...x, id: ref.id }]);
    this.noter('Dépense ajoutée', `${x.libelle} · ${x.montant} € · T${x.trimestre} ${x.annee}`);
  }

  async supprimerDepense(id: string): Promise<void> {
    const d = this.depenses().find((x) => x.id === id);
    await deleteDoc(doc(this.fs, 'depenses', id));
    this.depenses.update((l) => l.filter((x) => x.id !== id));
    this.noter('Dépense supprimée', d ? `${d.libelle} · ${d.montant} €` : id);
  }

  async supprimerFrais(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'fraisBancaires', id));
    this.frais.update((l) => l.filter((x) => x.id !== id));
    this.noter('Frais bancaire supprimé');
  }

  async supprimerCotisation(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'cotisations', id));
    this.cotisations.update((l) => l.filter((x) => x.id !== id));
    this.noter('Cotisation supprimée');
  }

  // --- Import Excel ---
  /** Même prénom et mêmes 4 chiffres (ou un des deux vide) ; la ville est ignorée car elle change. */
  trouverMembre(prenom: string, _ville: string, tel4: string): Membre | undefined {
    const candidats = this.membres().filter((m) => memePersonne(m, { prenom, tel4 }));
    return candidats.find((m) => m.tel4 === tel4) ?? candidats[0];
  }

  async sauverParametres(p: ParametresBilan): Promise<void> {
    await setDoc(doc(this.fs, 'parametres', 'general'), p);
    this.parametres.set(p);
    this.noter('Solde de la banque mis à jour', `${p.soldeBanque} € au ${p.dateBanque}`);
  }

  anneeDejaImportee(annee: number): boolean {
    return (
      this.cotisations().some((x) => x.annee === annee) ||
      this.dons().some((x) => x.annee === annee) ||
      this.frais().some((x) => x.annee === annee) ||
      this.depenses().some((x) => x.annee === annee)
    );
  }

  async importerAnnee(p: DonneesImport): Promise<ResultatImport> {
    const ops: ((b: WriteBatch) => void)[] = [];
    const ids = new Map<string, string>();
    const cleDe = (m: { prenom: string; ville: string; tel4: string }) => `${norm(m.prenom)}|${norm(m.ville)}|${m.tel4}`;
    const res: ResultatImport = { nouveaux: 0, statutsMisAJour: 0, cotisations: 0, dons: 0, frais: 0, depenses: 0 };

    for (const l of p.membres) {
      const existant = this.trouverMembre(l.prenom, l.ville, l.tel4);
      if (existant?.id) {
        ids.set(cleDe(l), existant.id);
        const maj: Record<string, unknown> = {};
        if (p.majStatut && existant.statut !== l.statut) { maj['statut'] = l.statut; res.statutsMisAJour++; }
        if (!existant.tel4 && l.tel4) maj['tel4'] = l.tel4;
        if (Object.keys(maj).length) ops.push((b) => b.update(doc(this.fs, 'membres', existant.id!), maj));
      } else {
        const ref = doc(collection(this.fs, 'membres'));
        ids.set(cleDe(l), ref.id);
        ops.push((b) => b.set(ref, nettoyer(l)));
        res.nouveaux++;
      }
    }

    if (p.remplacer) {
      const aSupprimer: [string, { id?: string; annee: number }[]][] = [
        ['cotisations', this.cotisations()],
        ['dons', this.dons()],
        ['fraisBancaires', this.frais()],
        ['depenses', this.depenses()],
      ];
      for (const [nom, liste] of aSupprimer)
        for (const x of liste.filter((y) => y.annee === p.annee))
          ops.push((b) => b.delete(doc(this.fs, nom, x.id!)));
    }

    for (const c of p.cotisations) {
      const membreId = ids.get(c.cle);
      if (!membreId) continue;
      const data = { membreId, membreNom: c.prenom, annee: p.annee, mois: c.mois, montant: c.montant };
      ops.push((b) => b.set(doc(collection(this.fs, 'cotisations')), data));
      res.cotisations++;
    }
    for (const x of p.dons) { ops.push((b) => b.set(doc(collection(this.fs, 'dons')), nettoyer(x))); res.dons++; }
    for (const x of p.frais) { ops.push((b) => b.set(doc(collection(this.fs, 'fraisBancaires')), nettoyer(x))); res.frais++; }
    for (const x of p.depenses) { ops.push((b) => b.set(doc(collection(this.fs, 'depenses')), nettoyer(x))); res.depenses++; }
    for (const x of p.bilans) ops.push((b) => b.set(doc(this.fs, 'bilans', `${x.annee}_T${x.trimestre}`), nettoyer(x)));

    for (let i = 0; i < ops.length; i += 450) {
      const batch = writeBatch(this.fs);
      for (const o of ops.slice(i, i + 450)) o(batch);
      await batch.commit();
    }
    await this.charger(true);
    this.noter('Import d\'une année', String(p.annee ?? ''));
    return res;
  }

  // --- Documents (images, PDF, liens) ---
  async ajouterDocument(meta: DocumentAsso, donnees: string | null): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'documents'), nettoyer(meta));
    if (donnees) await setDoc(doc(this.fs, 'documentsContenu', ref.id), { donnees });
    this.documents.update((l) => [...l, { ...meta, id: ref.id }]);
    this.noter('Document ajouté', meta.titre ?? '');
  }

  async lireContenuDocument(id: string): Promise<string | null> {
    const s = await getDoc(doc(this.fs, 'documentsContenu', id));
    return s.exists() ? ((s.data() as { donnees: string }).donnees ?? null) : null;
  }

  async supprimerDocument(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'documentsContenu', id)).catch(() => undefined);
    const t = this.documents().find((x) => x.id === id)?.titre ?? id;
    await deleteDoc(doc(this.fs, 'documents', id));
    this.documents.update((l) => l.filter((x) => x.id !== id));
    this.noter('Document supprimé', t);
  }

  // --- Projets ---
  async creerProjet(nom: string): Promise<void> {
    const p: Projet = { nom, total: 0, ordre: this.projets().length + 1, contributions: [], statut: 'En cours' };
    const ref = await addDoc(collection(this.fs, 'projets'), nettoyer(p));
    this.projets.update((l) => [...l, { ...p, id: ref.id }]);
    this.noter('Projet créé', nom);
  }

  async enregistrerProjet(p: Projet): Promise<void> {
    if (!p.id) return;
    const total = arrondir(p.contributions.reduce((s, x) => s + x.montant, 0));
    const maj = { ...p, total };
    await updateDoc(doc(this.fs, 'projets', p.id), nettoyer(maj));
    this.projets.update((l) => l.map((x) => (x.id === p.id ? maj : x)));
    this.noter('Projet modifié', p.nom);
  }

  // --- Projets à réaliser ---
  async ajouterProjetPrevu(p: Omit<ProjetPrevu, 'id' | 'ordre'>): Promise<void> {
    const info = p.type === 'Information';
    const x: ProjetPrevu = {
      ...p,
      ordre: info
        ? 100 + this.projetsPrevus().filter((y) => y.type === 'Information').length + 1
        : this.projetsPrevus().filter((y) => y.type !== 'Information').length + 1,
    };
    const ref = await addDoc(collection(this.fs, 'projetsPrevus'), nettoyer(x));
    this.projetsPrevus.update((l) => [...l, { ...x, id: ref.id }].sort((a, b) => a.ordre - b.ordre));
    this.noter('Projet à réaliser ajouté', x.nom);
  }

  async modifierProjetPrevu(p: ProjetPrevu): Promise<void> {
    const { id, ...reste } = p;
    await setDoc(doc(this.fs, 'projetsPrevus', id!), nettoyer(reste));
    this.projetsPrevus.update((l) => l.map((x) => (x.id === id ? p : x)));
    this.noter('Projet à réaliser modifié', p.nom);
  }

  async supprimerProjetPrevu(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'projetsPrevus', id));
    const reste = this.projetsPrevus().filter((x) => x.id !== id);
    // on renumérote les projets (1, 2, 3…) ; les encadrés « Information » restent à la fin
    let n = 0;
    let i = 100;
    const maj = reste.map((x) => ({ ...x, ordre: x.type === 'Information' ? ++i : ++n }));
    const batch = writeBatch(this.fs);
    for (const x of maj) batch.update(doc(this.fs, 'projetsPrevus', x.id!), { ordre: x.ordre });
    await batch.commit();
    this.projetsPrevus.set(maj);
    this.noter('Projet à réaliser supprimé');
  }

  /** Ajoute les éléments de la liste de départ qui ne sont pas encore là (même nom = ignoré) */
  async chargerProjetsPrevusInitiaux(liste: Omit<ProjetPrevu, 'id' | 'ordre'>[]): Promise<number> {
    const existants = new Set(this.projetsPrevus().map((x) => norm(x.nom)));
    const aAjouter = liste.filter((x) => !existants.has(norm(x.nom)));
    if (!aAjouter.length) return 0;
    let n = this.projetsPrevus().filter((x) => x.type !== 'Information').length;
    let i = 100 + this.projetsPrevus().filter((x) => x.type === 'Information').length;
    const batch = writeBatch(this.fs);
    const nouveaux: ProjetPrevu[] = aAjouter.map((p) => {
      const ref = doc(collection(this.fs, 'projetsPrevus'));
      const x = { ...p, ordre: p.type === 'Information' ? ++i : ++n };
      batch.set(ref, nettoyer(x));
      return { ...x, id: ref.id };
    });
    await batch.commit();
    this.projetsPrevus.set([...this.projetsPrevus(), ...nouveaux].sort((a, b) => a.ordre - b.ordre));
    return nouveaux.length;
  }

  async supprimerProjet(id: string): Promise<void> {
    const nomP = this.projets().find((x) => x.id === id)?.nom ?? id;
    await deleteDoc(doc(this.fs, 'projets', id));
    this.projets.update((l) => l.filter((x) => x.id !== id));
    this.noter('Projet supprimé', nomP);
  }

  /** Import du fichier complet : remplace cotisations, dons, frais, dépenses, bilans et projets. */
  async importerClasseur(c: Classeur): Promise<{ membres: number; nouveaux: number; cotisations: number }> {
    const ops: ((b: WriteBatch) => void)[] = [];
    const ids = new Map<string, string>();
    let nouveaux = 0;

    // On relit Firestore pour tout effacer (évite les doublons si l'écran n'était pas à jour)
    for (const nom of ['cotisations', 'dons', 'fraisBancaires', 'depenses', 'bilans', 'projets']) {
      const snap = await getDocs(collection(this.fs, nom));
      for (const x of snap.docs) ops.push((b) => b.delete(x.ref));
    }

    for (const m of c.membres) {
      const paiements = c.cotisations.filter((x) => x.cle === m.cle);
      const donnees = {
        prenom: m.prenom,
        ville: m.ville,
        tel4: m.tel4,
        statut: m.statut,
        engagement: engagementDe({ ...m }, paiements),
        annees: m.annees,
        anneesNC: m.anneesNC,
      };
      const existant = this.trouverMembre(m.prenom, m.ville, m.tel4);
      if (existant?.id) {
        ids.set(m.cle, existant.id);
        ops.push((b) => b.set(doc(this.fs, 'membres', existant.id!), { ...donnees, tel4: donnees.tel4 || existant.tel4 }));
      } else {
        const ref = doc(collection(this.fs, 'membres'));
        ids.set(m.cle, ref.id);
        ops.push((b) => b.set(ref, donnees));
        nouveaux++;
      }
    }

    for (const x of c.cotisations) {
      const membreId = ids.get(x.cle);
      if (!membreId) continue;
      const data = { membreId, membreNom: x.prenom, annee: x.annee, mois: x.mois, montant: x.montant };
      ops.push((b) => b.set(doc(collection(this.fs, 'cotisations')), data));
    }
    for (const x of c.dons) ops.push((b) => b.set(doc(collection(this.fs, 'dons')), nettoyer(x)));
    for (const x of c.frais) ops.push((b) => b.set(doc(collection(this.fs, 'fraisBancaires')), nettoyer(x)));
    for (const x of c.depenses) ops.push((b) => b.set(doc(collection(this.fs, 'depenses')), nettoyer(x)));
    for (const x of c.bilans) ops.push((b) => b.set(doc(this.fs, 'bilans', `${x.annee}_T${x.trimestre}`), nettoyer(x)));
    for (const x of c.projets) ops.push((b) => b.set(doc(collection(this.fs, 'projets')), nettoyer(x)));
    ops.push((b) =>
      b.set(doc(this.fs, 'parametres', 'general'), {
        ajustement: c.ajustement,
        soldeBanque: c.soldeBanque ?? 0,
        dateBanque: c.dateBanque,
      }),
    );

    for (let i = 0; i < ops.length; i += 450) {
      const batch = writeBatch(this.fs);
      for (const o of ops.slice(i, i + 450)) o(batch);
      await batch.commit();
    }
    await this.charger(true);
    this.noter('Import Excel', `${c.membres.length} membres · ${c.cotisations.length} cotisations`);
    return { membres: c.membres.length, nouveaux, cotisations: c.cotisations.length };
  }
}

export interface DonneesImport {
  annee: number;
  membres: { prenom: string; ville: string; tel4: string; statut: 'Actif' | 'Inactif' }[];
  cotisations: { cle: string; prenom: string; mois: number; montant: number }[];
  dons: Omit<Don, 'id'>[];
  frais: Omit<FraisBancaire, 'id'>[];
  depenses: Omit<Depense, 'id'>[];
  bilans: Omit<Bilan, 'id'>[];
  remplacer: boolean;
  majStatut: boolean;
}

export interface ResultatImport {
  nouveaux: number;
  statutsMisAJour: number;
  cotisations: number;
  dons: number;
  frais: number;
  depenses: number;
}
