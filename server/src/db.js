import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Low } from "lowdb";
import { DataFile } from "lowdb/node";
import { buildSeedData } from "./seed.js";
import { MODELES_PAR_DEFAUT, CLE_ANCIEN_PREMIER_MODELE } from "./modelesMails.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Emplacement du fichier de données. Sur Render, le disque du conteneur est
// ÉPHÉMÈRE : il est entièrement remplacé à chaque déploiement/redémarrage,
// quel que soit le code d'initialisation ci-dessous (rien côté Node ne peut
// empêcher ça, le fichier est écrasé par la plateforme avant même que ce
// process ne démarre). La seule vraie protection est un disque persistant
// Render monté sur un chemin fixe, indiqué ici via DATA_DIR — sans cette
// variable, le comportement local habituel (dossier "data" du dépôt) est
// inchangé, ce qui reste correct en développement.
//
// Configuration du disque persistant sur Render (plan Starter minimum, les
// disques ne sont pas disponibles sur le plan Free) :
//   1. Dashboard Render > le service > Settings > Disks > "Add Disk"
//      (ex: nom "data", mount path "/var/data", 1 Go suffit largement).
//   2. Variable d'environnement DATA_DIR = /var/data
//   3. Redéployer. Le premier démarrage sur un disque vide amorce les
//      données (seed), puis chaque redémarrage suivant les retrouve intactes.
// Exporté pour que tout autre fichier stockant des données (ex : documents
// envoyés par les clients AcademTrade, voir academtradeDocuments.js) utilise
// le même disque persistant que la base — jamais un dossier temporaire du
// conteneur, effacé lui aussi à chaque redéploiement sans Disk Render.
export const DOSSIER_DONNEES = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const dossierDonnees = DOSSIER_DONNEES;
const file = path.join(dossierDonnees, "db.json");

// Le dossier peut ne pas exister encore (disque tout juste monté, ou premier
// lancement local) — lowdb ne le crée pas lui-même.
fs.mkdirSync(dossierDonnees, { recursive: true });

console.log(
  process.env.DATA_DIR
    ? `[db] Stockage persistant activé : ${file} (survit aux redémarrages/déploiements).`
    : `[db] DATA_DIR non configurée — stockage local ${file} (⚠ non persistant si hébergé sur un disque éphémère type Render sans Disk attaché).`
);

// JSON compact (sans indentation) : fichier ~30 % plus léger, et surtout
// moins de mémoire à chaque écriture — toute la base est sérialisée d'un
// coup (Render : redémarrages pour dépassement de mémoire, octobre 2026).
const adapter = new DataFile(file, { parse: JSON.parse, stringify: (data) => JSON.stringify(data) });
const db = new Low(adapter, { entreprises: [], archives: [], utilisateurs: [], canaux: [], messages: [], presence: [] });

// Écritures regroupées : chaque db.write() sérialise TOUTE la base. Quand
// plusieurs écritures arrivent pendant qu'une autre est en cours (campagne,
// recherche en lot, agents qui enregistrent en même temps), une seule
// écriture supplémentaire les couvre toutes au lieu d'une par appel.
// Aucune donnée n'est perdue : l'écriture suivante part de l'état en mémoire.
{
  const ecrireVraiment = db.write.bind(db);
  let enCours = null;
  let enAttente = null;
  db.write = function () {
    if (enAttente) return enAttente;
    if (!enCours) {
      enCours = ecrireVraiment().finally(() => {
        enCours = null;
      });
      return enCours;
    }
    enAttente = enCours
      .catch(() => {})
      .then(() => {
        enAttente = null;
        return db.write();
      });
    return enAttente;
  };
}

export const CANAL_GENERAL_ID = "general";

export async function initDb() {
  await db.read();
  // Amorce les données UNIQUEMENT si le fichier est réellement vide/absent —
  // jamais si des entreprises existent déjà, pour ne strictement jamais
  // écraser des données réelles (contacts, numéros de téléphone, historique)
  // avec le jeu de démonstration, y compris en cas de redémarrage répété.
  if (!db.data || !db.data.entreprises || db.data.entreprises.length === 0) {
    db.data = buildSeedData();
    await db.write();
  }
  // Migrations douces pour les bases existantes créées avant l'ajout de
  // l'archivage automatique des dossiers "mort", puis des comptes agents —
  // n'ajoutent que les champs manquants, ne touchent jamais aux données déjà
  // présentes.
  let aEcrire = false;
  if (!db.data.archives) {
    db.data.archives = [];
    aEcrire = true;
  }
  if (!db.data.utilisateurs) {
    db.data.utilisateurs = [];
    aEcrire = true;
  }
  if (!db.data.canaux) {
    db.data.canaux = [];
    aEcrire = true;
  }
  if (!db.data.messages) {
    db.data.messages = [];
    aEcrire = true;
  }
  // Suivi de présence (voir presence.js) : la date de mise en service sert
  // à ne jamais signaler d'absence sur des jours antérieurs, pour lesquels
  // il n'existe tout simplement pas de données.
  if (!db.data.presence) {
    db.data.presence = [];
    aEcrire = true;
  }
  // Équipes (bureaux) : sous-découpage par manager à l'intérieur d'un espace
  // (voir equipes.js) — vide tant qu'aucune équipe n'a été créée.
  if (!db.data.equipes) {
    db.data.equipes = [];
    aEcrire = true;
  }
  // Prises de rendez-vous et demandes de démo depuis la page publique
  // "Pilotage handicap" (voir vitrineRdv.js).
  if (!db.data.rendezVousVitrine) {
    db.data.rendezVousVitrine = [];
    aEcrire = true;
  }
  if (!db.data.demandesDemo) {
    db.data.demandesDemo = [];
    aEcrire = true;
  }
  // Sollicitations suspectes transmises pour vérification (page Vigilance).
  if (!db.data.signalementsVigilance) {
    db.data.signalementsVigilance = [];
    aEcrire = true;
  }
  // Demandes d'un manager pour importer un lot par Sirène (coût réel par
  // appel, réservé aux admins — voir importFichier.js) : juste la trace de
  // la demande, l'import ne se lance jamais automatiquement.
  if (!db.data.demandesImportSirene) {
    db.data.demandesImportSirene = [];
    aEcrire = true;
  }
  // Espace AcademTrade (formation trading, voir academtrade.js) : comptes
  // clients finaux (distincts de db.data.utilisateurs, réservé au personnel),
  // leurs positions simulées, et leurs demandes de retrait.
  if (!db.data.comptesAcademtrade) {
    db.data.comptesAcademtrade = [];
    aEcrire = true;
  }
  if (!db.data.positionsAcademtrade) {
    db.data.positionsAcademtrade = [];
    aEcrire = true;
  }
  if (!db.data.demandesRetraitAcademtrade) {
    db.data.demandesRetraitAcademtrade = [];
    aEcrire = true;
  }
  if (!db.data.presenceDebutSuivi) {
    db.data.presenceDebutSuivi = new Date().toISOString();
    aEcrire = true;
  }
  // Contenus édités par un super-administrateur (argumentaire AGEFIPH, script
  // de vente, modèles de mails — voir argumentaire.js/scriptVente.js/
  // modelesMails.js et les routes PUT dans index.js) : chaque champ reste
  // `null` tant que personne n'y a touché, auquel cas le contenu par défaut
  // codé en dur s'applique — évite de dupliquer ce contenu dans db.json tant
  // qu'il n'est pas réellement personnalisé.
  if (!db.data.contenusEditables) {
    db.data.contenusEditables = { argumentaire: null, scriptVente: null, modelesMails: null };
    aEcrire = true;
  }
  // Le premier modèle de mail a été remplacé par « Régularisation DOETH 2026 »
  // (octobre 2026) : une liste déjà personnalisée par un super-administrateur
  // contenait encore l'ancien (clé urgence_ecrit_accueil) — il y est remplacé
  // par le nouveau, les autres modèles personnalisés restent intacts.
  const modelesPerso = db.data.contenusEditables.modelesMails;
  if (Array.isArray(modelesPerso)) {
    const i = modelesPerso.findIndex((m) => m.cle === CLE_ANCIEN_PREMIER_MODELE);
    if (i !== -1) {
      modelesPerso[i] = { ...MODELES_PAR_DEFAUT[0] };
      aEcrire = true;
    }
  }
  // Canal "Infos Générales" : visible de tous implicitement (voir
  // estMembreCanal côté index.js), pas besoin d'y lister chaque agent.
  if (!db.data.canaux.some((c) => c.id === CANAL_GENERAL_ID)) {
    db.data.canaux.push({
      id: CANAL_GENERAL_ID,
      type: "general",
      nom: "Infos Générales",
      membres: null,
      createurId: null,
      dateCreation: new Date().toISOString(),
    });
    aEcrire = true;
  }
  // Octobre 2026 : les entreprises de 1 000 salariés et plus sont retirées du
  // CRM (hors cible : RH injoignables, contribution sans enjeu pour l'ESAT).
  // Une seule fois : elles passent dans les archives (rien n'est supprimé,
  // et leur SIREN y reste connu, donc elles ne sont pas regénérées depuis
  // l'INSEE). Les dossiers en cours (RDV, Client Potentiel, fiche one-shot)
  // restent dans le pipeline.
  if (!db.data.retraitPlus1000) {
    const EN_COURS = new Set(["rdv", "fiche", "fiche_one_shot"]);
    const maintenant = new Date().toISOString();
    const aRetirer = db.data.entreprises.filter((e) => Number(e.effectif) >= 1000 && !EN_COURS.has(e.statut));
    for (const e of aRetirer) {
      e.commentaires = Array.isArray(e.commentaires) ? e.commentaires : [];
      e.commentaires.unshift({
        id: `retrait1000-${e.id}`,
        date: maintenant,
        auteur: "Système",
        texte: "Retirée du CRM : entreprise de 1 000 salariés et plus (hors cible). Conservée dans les archives.",
      });
      e.retireeGrandeEntreprise = maintenant;
      db.data.archives.push(e);
    }
    const ids = new Set(aRetirer.map((e) => e.id));
    db.data.entreprises = db.data.entreprises.filter((e) => !ids.has(e.id));
    const gardees = db.data.entreprises.filter((e) => Number(e.effectif) >= 1000).length;
    db.data.retraitPlus1000 = { date: maintenant, archivees: aRetirer.length, gardeesEnCours: gardees };
    console.log(`[db] Entreprises de 1 000 salariés et plus : ${aRetirer.length} archivée(s), ${gardees} gardée(s) (RDV / CP en cours).`);
    aEcrire = true;
  }
  // Octobre 2026 (suite) : les grandes entreprises reviennent dans le CRM.
  // Une seule fois : celles retirées par le bloc ci-dessus ressortent des
  // archives, avec leur statut d'avant.
  if (!db.data.retourPlus1000) {
    const maintenant = new Date().toISOString();
    const aRemettre = db.data.archives.filter((e) => e.retireeGrandeEntreprise);
    for (const e of aRemettre) {
      delete e.retireeGrandeEntreprise;
      e.commentaires = Array.isArray(e.commentaires) ? e.commentaires : [];
      e.commentaires.unshift({
        id: `retour1000-${e.id}`,
        date: maintenant,
        auteur: "Système",
        texte: "Remise dans le CRM : les entreprises de 1 000 salariés et plus sont de nouveau prospectées.",
      });
      db.data.entreprises.push(e);
    }
    const ids = new Set(aRemettre.map((e) => e.id));
    db.data.archives = db.data.archives.filter((e) => !ids.has(e.id));
    db.data.retourPlus1000 = { date: maintenant, remises: aRemettre.length };
    console.log(`[db] Entreprises de 1 000 salariés et plus : ${aRemettre.length} remise(s) dans le CRM.`);
    aEcrire = true;
  }
  if (aEcrire) await db.write();
  return db;
}

export default db;
