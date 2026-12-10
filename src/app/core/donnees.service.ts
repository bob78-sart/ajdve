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
  setDoc,
  updateDoc,
  writeBatch,
} from '@angular/fire/firestore';
import type { Classeur } from './import-excel';
import { Bilan, Cotisation, Depense, DocumentAsso, Don, FraisBancaire, Membre, ParametresBilan, Projet, ProjetPrevu } from '../models/models';
import { arrondir, norm } from './outils';
import { engagementDe, memePersonne } from './regles';

function nettoyer<T extends object>(o: T): Record<string, unknown> {
  // Firestore refuse les valeurs "undefined" et on ne stocke pas l'id dans le document
  return Object.fromEntries(
    Object.entries(o).filter(([k, v]) => v !== undefined && k !== 'id'),
  );
}

@Injectable({ providedIn: 'root' })
export class DonneesService {
  private fs = inject(Firestore);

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

  async charger(): Promise<void> {
    this.chargement.set(true);
    this.erreur.set('');
    try {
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
    } catch (e: any) {
      this.erreur.set('Impossible de charger les données : ' + (e?.message ?? e));
    } finally {
      this.chargement.set(false);
    }
  }

  // --- Membres ---
  async ajouterMembre(m: Membre): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'membres'), nettoyer(m));
    this.membres.update((l) => [...l, { ...m, id: ref.id }]);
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
  }

  async supprimerMembre(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'membres', id));
    this.membres.update((l) => l.filter((x) => x.id !== id));
  }

  // --- Cotisations ---
  async ajouterCotisation(c: Cotisation): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'cotisations'), nettoyer(c));
    this.cotisations.update((l) => [...l, { ...c, id: ref.id }]);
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
  }

  async modifierCotisation(id: string, montant: number): Promise<void> {
    await updateDoc(doc(this.fs, 'cotisations', id), { montant });
    this.cotisations.update((l) => l.map((x) => (x.id === id ? { ...x, montant } : x)));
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
  }

  /** Frais bancaires : saisie manuelle (le solde calculé baisse du montant saisi) */
  async ajouterFrais(f: FraisBancaire): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'fraisBancaires'), nettoyer(f));
    this.frais.update((l) => [...l, { ...f, id: ref.id }]);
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
    return aSupprimer.length;
  }

  async ajouterDepense(x: Depense): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'depenses'), nettoyer(x));
    this.depenses.update((l) => [...l, { ...x, id: ref.id }]);
  }

  async supprimerDepense(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'depenses', id));
    this.depenses.update((l) => l.filter((x) => x.id !== id));
  }

  async supprimerFrais(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'fraisBancaires', id));
    this.frais.update((l) => l.filter((x) => x.id !== id));
  }

  async supprimerCotisation(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'cotisations', id));
    this.cotisations.update((l) => l.filter((x) => x.id !== id));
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
    await this.charger();
    return res;
  }

  // --- Documents (images, PDF, liens) ---
  async ajouterDocument(meta: DocumentAsso, donnees: string | null): Promise<void> {
    const ref = await addDoc(collection(this.fs, 'documents'), nettoyer(meta));
    if (donnees) await setDoc(doc(this.fs, 'documentsContenu', ref.id), { donnees });
    this.documents.update((l) => [...l, { ...meta, id: ref.id }]);
  }

  async lireContenuDocument(id: string): Promise<string | null> {
    const s = await getDoc(doc(this.fs, 'documentsContenu', id));
    return s.exists() ? ((s.data() as { donnees: string }).donnees ?? null) : null;
  }

  async supprimerDocument(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, 'documentsContenu', id)).catch(() => undefined);
    await deleteDoc(doc(this.fs, 'documents', id));
    this.documents.update((l) => l.filter((x) => x.id !== id));
  }

  // --- Projets ---
  async creerProjet(nom: string): Promise<void> {
    const p: Projet = { nom, total: 0, ordre: this.projets().length + 1, contributions: [], statut: 'En cours' };
    const ref = await addDoc(collection(this.fs, 'projets'), nettoyer(p));
    this.projets.update((l) => [...l, { ...p, id: ref.id }]);
  }

  async enregistrerProjet(p: Projet): Promise<void> {
    if (!p.id) return;
    const total = arrondir(p.contributions.reduce((s, x) => s + x.montant, 0));
    const maj = { ...p, total };
    await updateDoc(doc(this.fs, 'projets', p.id), nettoyer(maj));
    this.projets.update((l) => l.map((x) => (x.id === p.id ? maj : x)));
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
  }

  async modifierProjetPrevu(p: ProjetPrevu): Promise<void> {
    const { id, ...reste } = p;
    await setDoc(doc(this.fs, 'projetsPrevus', id!), nettoyer(reste));
    this.projetsPrevus.update((l) => l.map((x) => (x.id === id ? p : x)));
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
    await deleteDoc(doc(this.fs, 'projets', id));
    this.projets.update((l) => l.filter((x) => x.id !== id));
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
    await this.charger();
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
