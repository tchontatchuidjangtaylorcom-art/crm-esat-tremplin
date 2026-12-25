import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { nanoid } from "nanoid";
import db, { initDb, CANAL_GENERAL_ID } from "./db.js";
import {
  calculerObligationOeth,
  simulerContributionOeth,
  exercicesDisponibles,
  exerciceParDefaut,
  smicPourExercice,
  baremeParUnite,
} from "./oeth.js";
import { classifierSecteur, listerCategories, determinerCollecteur, CATEGORIES } from "./secteurs.js";
import {
  estSirenValide,
  normaliserSiren,
  rechercherEntrepriseParSiren,
  rechercherEntreprisesParSecteur,
  rechercherEntreprises,
} from "./insee.js";
import { getArgumentaireAgefiph, trouverLigneBareme } from "./argumentaire.js";
import { getScriptVente, getObjectionsVente } from "./scriptVente.js";
import { getModelesMails } from "./modelesMails.js";
import {
  estSmtpConfigure,
  estResendConfigure,
  estEnvoiConfigure,
  estImapConfigure,
  relaverBoiteMail,
  importerHistoriqueBoiteMail,
  envoyerMail,
  signatureMail,
  adresseMailPole,
  telephonePole,
  verifierConnexionSMTP,
} from "./mail.js";
import { genererSynthesePdf, genererSimulationPdf } from "./pdfSynthese.js";
import { genererEmailOfficielHtml, genererEmailOfficielHtmlCee } from "./emailOfficiel.js";
import { enregistrerRoutesVitrineRdv, lienRendezVousClient, destinataireAlerteRdvClient } from "./vitrineRdv.js";
import { enregistrerRoutesRechercheNumeros } from "./rechercheNumerosFiche.js";
import { enregistrerRoutesImportFichier } from "./importFichier.js";
import { enregistrerRoutesDistributionEquipe } from "./distributionEquipe.js";
import { enregistrerRoutesAnnulationDistribution } from "./annulationDistribution.js";
import { enregistrerRoutesDistributionEquipes } from "./distributionEquipes.js";
import { enregistrerRoutesDistributionBinome } from "./distributionBinome.js";
import { installerJournal, enregistrerRoutesSupervision } from "./journalAudit.js";
import { enregistrerRoutesContrats } from "./contratsSignature.js";
import { enregistrerRoutesFicheClient, lienFicheClient } from "./ficheClient.js";
import { enregistrerRoutesSuiviAppel, rappelDuSuivi } from "./suiviAppel.js";
import { avecModelesPublic } from "./modelesMailsPublic.js";
import { tailleEffectif, dansTaille } from "./taillesEffectif.js";
import { demarrerRecyclageNrp } from "./recyclageNrp.js";
import {
  enregistrerRoutesControleRdv,
  preparerControleEchange,
  envoyerConfirmationRdv,
  demarrerControleRdv,
  controlesEchangePour,
  marquerControleEchangeVu,
} from "./controleRdv.js";
import { installerAcademtrade } from "./academtrade.js";
import { demarrerMarcheAcademtrade } from "./academtradeMarche.js";
import { demarrerSwapQuotidienAcademtrade } from "./academtradePositions.js";
import { enregistrerRoutesStockEquipe } from "./stockEquipe.js";
import { enregistrerRoutesMonCompte } from "./monCompte.js";
import { enregistrerRoutesCampagnes, demarrerCampagnes, estDesinscrit, remplirTexte } from "./campagnes.js";
import { enregistrerRoutesEmailsEnLot } from "./emailsEnLot.js";
import { enregistrerRoutesBoiteMail, rangerMailRecu, rangerMailHistorique, completerHtmlMail, etatReleve, trouverFicheExpediteur } from "./boiteMail.js";
import { enregistrerRoutesAppelsAgents, ajouterAppelsAuxKpi, compterAppelStatut } from "./appelsAgents.js";
import { servirFrontend } from "./seo.js";
import compression from "compression";
import { enregistrerDemandeSiteSansEchec } from "./leadsSite.js";
import { genererRapportPdf } from "./pdfRapport.js";
import {
  estRechercheIaConfiguree,
  estRechercheContactIaConfiguree,
  rechercherContactAlternatif,
  poserQuestionContact,
  analyserDictee,
  corrigerTexte,
  genererEmailProspection,
  repondreQuestionDomaine,
  listerModelesDisponibles,
  detailErreur as detailErreurIa,
  nettoieEmail,
} from "./rechercheContact.js";
import {
  trouverOuCreerUtilisateur,
  trouverUtilisateurParId,
  creerUtilisateurParAdmin,
  definirMotDePasse,
  changerMotDePasseObligatoire,
  verifierMotDePasse,
  envoyerLienMagique,
  envoyerConfirmationAcces,
  verifierLienMagique,
  creerCookieSession,
  optionsCookie,
  NOM_COOKIE,
  exigerAuth,
  exigerAdmin,
  exigerSuperAdmin,
  estAdmin,
  mailPersonnel,
  mailPersoPourEnvoi,
  utilisateurABoitePropre,
  definirMailPersonnel,
} from "./auth.js";
import { googleConfigure, verifierIdTokenGoogle } from "./googleAuth.js";
import { enregistrerBattement, calculerKpiAgent, calculerKpiEquipe, alertesAbsenceEquipe } from "./presence.js";
import { reparerChampsContact, estNumeroTelephone } from "./telephone.js";
import { territoireDe, territoireValide, nomTerritoire } from "./territoires.js";
import { installerEspaces, espaceDe, aAccesEspace, espaceCourant, espaceDeRequete, listeEspaces, mailDeEspace, espaceABoitePropre } from "./espaces.js";
import { installerEquipes, estManager, estVisibleParEquipe, equipeDeCreation, listeEquipes, equipeParId, equipeABoitePropre, mailDeFiche, mailDeEquipe, classerFicheMailEquipe } from "./equipes.js";
import { verifierProcedureCollective } from "./bodacc.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Build de production du frontend React (généré par `npm run build` côté
// client). N'existe pas en développement local (Vite sert le frontend
// séparément sur le port 5173) — uniquement en production (Render).
const distClient = path.join(__dirname, "..", "..", "client", "dist");
// URL publique du CRM telle qu'accédée par un navigateur — sert à construire
// les liens de connexion envoyés par mail. Doit pointer vers le service
// Render en production (voir server/.env.example).
const APP_URL = process.env.APP_URL || "http://localhost:5173";

const app = express();
// Compression gzip de toutes les réponses texte (HTML, JS, CSS, JSON) :
// divise par ~3 à 4 le poids transféré (Core Web Vitals).
app.use(compression());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieParser());
// Espaces de travail (OETH, CEE…) : voir espaces.js.
installerEspaces(app, { exigerAuth, exigerAdmin });
// Équipes (bureaux, ex: Cameroun/Paris) : voir equipes.js.
installerEquipes(app, { exigerAdmin, exigerAuth });
// Journal d'activité (voir journalAudit.js) : avant toutes les routes /api,
// pour voir chaque écriture réussie et l'état de la fiche avant / après.
installerJournal(app, {
  trouverUtilisateurParId,
  estAdmin,
  libelleStatut: (s) =>
    ISSUES_APPEL[s] ||
    SORTIES_DOSSIER[s] ||
    { nouveau: "Nouveau", a_relancer: "À relancer", numero_invalide: "Numéro invalide", pdn: "PDN (pas de numéro)", anglais: "Anglais (prospection par mail)" }[s] ||
    s,
});
enregistrerRoutesSupervision(app, { exigerSuperAdmin, trouverUtilisateurParId });
// Signature électronique des contrats (voir contratsSignature.js) : réservée
// au Super Admin pour l'instant (option d'ouverture à certains managers
// prévue par la fiche de portage, pas encore câblée).
enregistrerRoutesContrats(app, { exigerSuperAdmin, trouverUtilisateurParId });

await initDb();

// Répare une fois au démarrage les fiches dont les champs de contact sont
// mélangés (e-mail saisi comme numéro, numéro saisi comme nom — voir
// telephone.js) ; les nouvelles saisies sont corrigées à chaque PATCH.
{
  const reparees = [...db.data.entreprises, ...db.data.archives].filter((e) => reparerChampsContact(e.contact));
  if (reparees.length) {
    await db.write();
    console.log(`[contacts] ${reparees.length} fiche(s) réparée(s) (e-mail/numéro/nom remis à leur place).`);
  }
}

// Rattrapage ponctuel (24/12/2026) : 27 fiches dont le mail RH/recrutement
// trouvé par l'agent d'enrichissement de VMarket a été mis en principal
// avant l'ajout du champ contact.emailNote — leur note (la source de
// l'adresse) a donc été perdue au moment de la promotion. Voir
// journal_repasse_mails(_2).txt. Remise en place une seule fois : ne touche
// une fiche que si son e-mail principal correspond encore exactement à ce
// qui avait été promu et qu'elle n'a pas déjà de note (idempotent, sans
// danger si la fiche a été modifiée depuis).
{
  const RATTRAPAGE_NOTES_MAILS_PROMUS = [
    { id: "o6l1c-BTjnmpd4jXR_Yhd", email: "recrutement@lechambard.fr", note: "RH/recrutement — lechambard.fr, offres d'emploi" },
    { id: "zlTudAKqNz-UnzQJ0Noon", email: "recrutement@adsgroup-security.com", note: "RH/recrutement — publications officielles ADS Group Security (réseaux sociaux) — à confirmer" },
    { id: "HdUzossmb-oLOxc_OKftw", email: "rrh@mvo-h.fr", note: "RH/recrutement — mvo-h.fr, page recrutement" },
    { id: "AwDP8sz_Lbu09U9FpvgK8", email: "recrutement@40.cerfrance.fr", note: "RH/recrutement — publications officielles Cerfrance Adour Océan (réseaux sociaux) — à confirmer" },
    { id: "HcExjlWrpQQO0fdZ3ow7e", email: "rh@saferna.fr", note: "RH/recrutement — offres d'emploi SAFER Nouvelle-Aquitaine" },
    { id: "UjSjpd8e4Q_byn5pV98dp", email: "welcome@simon-transports.fr", note: "RH/recrutement — publications recrutement Transports Simon — à confirmer" },
    { id: "oZJZeqOWjdrYwYWFmM8Vh", email: "compta.direction@groupltg.com", note: "RH/direction — publication recrutement groupe LTG — à confirmer" },
    { id: "GMkXWwV3jKwpw2Ap8sZXs", email: "recrutement@g-f-g.fr", note: "RH/recrutement — annonces de recrutement Groupe Georgelin — à confirmer" },
    { id: "ceo4IXNbwEfCEgVx54_uZ", email: "rh@mayennecommunaute.fr", note: "RH — publications de l'organisme trouvées via Google" },
    { id: "hI9F5xl1C_scKrowzr7GT", email: "dcgs@ccvhs.fr", note: "Direction générale des services — publications de l'organisme trouvées via Google" },
    { id: "Pb2jY5m-I49IKAQcTk8Pd", email: "rh@tourouvreauperche.fr", note: "RH — publications de l'organisme trouvées via Google" },
    { id: "4jSaaZ6eAcMaD_gE3w15g", email: "rh@nouesdesienne.fr", note: "RH — publications de l'organisme trouvées via Google" },
    { id: "Jvkm4uV0a60VjQAUm0HoI", email: "rh@ccdombes.fr", note: "RH — ccdombes.fr/votre-communaute-de-communes/offres-demploi" },
    { id: "8Yr_vBGrXoEYSzUDb2qc_", email: "rh@ville-saintflorentin.fr", note: "RH — saint-florentin.fr/emploi + services municipaux" },
    { id: "ponm4Q8byflNe2IaPkrM5", email: "candidatures-rh@qc.bzh", note: "RH/recrutement — questembert-communaute.fr/la-communaute-de-communes/recrutement" },
    { id: "OXdFI7i1eFI5S72TCkDkj", email: "drh@lafertemace.fr", note: "DRH — lafertemace.fr/emploi-2 + services-municipaux" },
    { id: "TXTn5BGXvKSloisIvfFTD", email: "recrutement@comcom-csm.fr", note: "RH/recrutement — combrailles-sioule-morge.fr offres d'emploi" },
    { id: "X_LGRfDOlyLVXydgmtgsr", email: "recrutement@cc-volvestre.fr", note: "RH/recrutement — volvestre.fr/nous-recrutons" },
    { id: "aIeId2oR5XktI3OGt9MUr", email: "rh@bretagneromantique.fr", note: "RH — bretagneromantique.fr organigramme + offres d'emploi" },
    { id: "IzMZCSZGfjZAB8iQrOcVi", email: "rh@vexin-sur-epte.fr", note: "RH — vexin-sur-epte.fr/emploi" },
    { id: "3h8NYUvKKewkoxscRsNXD", email: "rh@mairie-mamers.fr", note: "RH — mairie-mamers.fr services municipaux + contact" },
    { id: "fcSZ-rcjLtIOYsXXFdFtw", email: "rh@soultz68.fr", note: "RH — ville-soultz.fr/sinformer/offres-demploi" },
    { id: "uLzQI8zWWg_a5idwb-926", email: "recrutement@lacanau.fr", note: "RH/recrutement — lacanau.fr/ma-mairie-en-action/recrutement" },
    { id: "MhEzdFBX-XWKB8AxC3Wsp", email: "ressourceshumaines@laverpilliere.fr", note: "RH — laverpilliere.fr/la-mairie/recrutement" },
    { id: "pOhRlqmyEbcdBv2AN0khu", email: "pole-rh@ville-labenne.fr", note: "Pôle RH — ville-labenne.fr offres d'emploi" },
    { id: "dQ3AfeG1Lcoqc9K5O9Avq", email: "rh@mairie-lepouliguen.fr", note: "RH — lepouliguen.fr annuaire des services" },
    { id: "sY3bvn1_quVQznJW8wZuG", email: "ressources-humaines@mairie-ceret.fr", note: "Ressources humaines — ceret.fr offre d'emploi saison 2027" },
  ];
  const toutesLesFiches = [...db.data.entreprises, ...db.data.archives];
  let rattrapees = 0;
  for (const { id, email, note } of RATTRAPAGE_NOTES_MAILS_PROMUS) {
    const e = toutesLesFiches.find((x) => x.id === id);
    if (e?.contact?.email && e.contact.email.toLowerCase() === email.toLowerCase() && !e.contact.emailNote) {
      e.contact.emailNote = note;
      rattrapees++;
    }
  }
  if (rattrapees) {
    await db.write();
    console.log(`[contacts] ${rattrapees} note(s) de mail RH rattrapée(s) (voir journal_repasse_mails).`);
  }
}

// Liste des agents autorisés sur CEE en plus de l'OETH (demande de Taylor,
// 2026-11-05) ; tous les autres agents restent limités à l'OETH. La liste
// elle-même (adresses personnelles) vit dans la variable d'environnement
// AGENTS_CEE_AUTORISES (adresses séparées par des virgules) plutôt que dans
// le code, pour ne pas publier ces e-mails dans l'historique Git. Un drapeau
// n'applique ce réglage qu'une fois, pour qu'un ajustement fait ensuite
// depuis Gestion des accès ne soit pas écrasé à chaque redémarrage.
const listeAgentsCeeEnv = String(process.env.AGENTS_CEE_AUTORISES || "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
if (listeAgentsCeeEnv.length && !db.data.migrationCeeListeRestreinte) {
  const agentsAutorisesCee = new Set(listeAgentsCeeEnv);
  for (const u of db.data.utilisateurs) {
    if (estAdmin(u)) continue;
    u.espaces = agentsAutorisesCee.has(String(u.email || "").toLowerCase()) ? ["oeth", "cee"] : ["oeth"];
  }
  db.data.migrationCeeListeRestreinte = true;
  await db.write();
  console.log("[espaces] accès CEE limité à la liste autorisée, le reste des agents repassé sur OETH seul.");
}

// ---- Libellés des issues d'appel / sorties de dossier (source de vérité) ----
const ISSUES_APPEL = {
  // NRP 1 : personne ne décroche, même pas l'accueil / le standard.
  // NRP 2 : l'accueil a répondu et transféré aux RH, tombé sur la messagerie.
  nrp: "NRP 1 (pas de réponse à l'accueil)",
  nrp2: "NRP 2 (accueil passé, messagerie des RH)",
  me_rappelle: "Me rappelle",
  a_rappeler: "À rappeler",
  rdv: "RDV",
  mail: "Mail",
  // Décline pour l'instant : la fiche reste active (≠ Refus, dossier clos).
  pas_interesse: "Pas intéressé",
  autre: "Autre",
};

const SORTIES_DOSSIER = {
  fiche: "Client Potentiel (CP)",
  fiche_one_shot: "Fiche one-shot → atelier",
  conforme: "Conforme — dossier réglé",
  refus: "Refus (dossier clos)",
  mort: "Mort (dossier clos)",
  doublon: "Doublon (même entreprise qu'une autre fiche)",
};

// Sorties qui font quitter le pipeline actif : le dossier est archivé
// automatiquement (voir `archiver()`) — que ce soit un succès (déjà en
// conformité, plus rien à prospecter), un refus explicite du prospect, ou
// une entreprise injoignable/radiée. On distingue volontairement "conforme"
// de "mort"/"refus" pour ne pas mélanger un dossier réglé avec un échec de
// prospection dans les statistiques.
// "doublon" : même entreprise qu'une autre fiche (même standard, même
// numéro) — retirée du pipeline mais conservée dans les archives, avec le
// lien vers la fiche d'origine (doublonDe).
const SORTIES_ARCHIVANTES = new Set(["conforme", "refus", "mort", "doublon"]);

// Cherche dans les dossiers actifs puis dans les archives, pour que les
// fiches archivées (dossiers "mort") restent consultables via les mêmes
// routes GET/PATCH sans dupliquer d'endpoints.
function findEntreprise(id) {
  return db.data.entreprises.find((e) => e.id === id) || db.data.archives.find((e) => e.id === id);
}

// Les fiches ne stockent que le SIRET : le SIREN en est les 9 premiers chiffres.
function sirenDe(entreprise) {
  return entreprise.siren || (entreprise.siret ? entreprise.siret.slice(0, 9) : null);
}

// Par espace : une même entreprise peut être prospectée pour OETH et pour
// les CEE (une fiche dans chaque espace).
function estDejaConnu(siren) {
  const espace = espaceCourant();
  const meme = (e) => espaceDe(e) === espace && e.siret && e.siret.slice(0, 9) === siren;
  return db.data.entreprises.find(meme) || db.data.archives.find(meme);
}

// Purge automatique du pipeline actif : dès qu'un dossier passe "mort", il
// est déplacé vers `archives` plutôt que supprimé, pour alléger le tableau de
// bord sans perdre l'historique.
function archiver(entreprise) {
  const idx = db.data.entreprises.findIndex((e) => e.id === entreprise.id);
  if (idx !== -1) db.data.entreprises.splice(idx, 1);
  if (!db.data.archives.some((e) => e.id === entreprise.id)) db.data.archives.push(entreprise);
}

// Ajoute les champs calculés (obligation OETH, catégorie de secteur) sans les
// persister : ils sont toujours recalculés à partir des données brutes.
function enrichir(entreprise) {
  const assigne = entreprise.assigneA ? trouverUtilisateurParId(entreprise.assigneA) : null;
  return {
    ...entreprise,
    emails: entreprise.emails || [],
    brouillons: entreprise.brouillons || [],
    // Recherche d'e-mail PDN/Anglais en cours (voir rechercherEmailAuto) :
    // l'interface recharge la fiche jusqu'à ce qu'elle se termine.
    rechercheEmailAutoEnCours: rechercheEmailAutoEnCours(entreprise),
    oeth: calculerObligationOeth(entreprise),
    categorie: classifierSecteur(entreprise.secteurActivite, {
      secteurPublic: entreprise.secteurPublic,
      categorieForcee: entreprise.categorieForcee,
    }),
    collecteur: determinerCollecteur(entreprise),
    ligneBareme: trouverLigneBareme(entreprise.effectif),
    assigneANom: assigne ? assigne.prenom || assigne.email : null,
    superviseurNom: nomUtilisateur(entreprise.superviseurId),
    binomeNom: nomUtilisateur(entreprise.binomeId),
  };
}

// Version allégée pour les LISTES (tableau de bord, archives) : seulement ce
// que la liste affiche — dernier commentaire, sorties de dossier (objectif du
// mois), dernière demande du site. Le texte des mails, tout l'historique et
// tous les commentaires restent chargés à l'ouverture de la fiche
// (GET /api/entreprises/:id). Avant, chaque chargement du tableau de bord
// envoyait toutes les fiches complètes, pour chaque personne connectée :
// la mémoire du serveur Render débordait.
function enrichirPourListe(entreprise) {
  const e = enrichir(entreprise);
  return {
    ...e,
    commentaires: (e.commentaires || []).slice(0, 1),
    historiqueAppels: (e.historiqueAppels || []).filter((h) => h.type === "sortie"),
    emails: [],
    nbEmails: (entreprise.emails || []).length,
    demandesSite: (e.demandesSite || []).slice(0, 1),
    // Barème complet (identique pour toutes les fiches) et argumentaire du
    // secteur : seulement sur la fiche.
    oeth: e.oeth ? { ...e.oeth, bareme: undefined } : e.oeth,
    categorie: e.categorie ? { cle: e.categorie.cle, label: e.categorie.label } : e.categorie,
  };
}

function nomUtilisateur(id) {
  const u = id ? trouverUtilisateurParId(id) : null;
  return u ? u.prenom || u.email : null;
}

// Superviseur : travaille comme un agent (ses fiches), et peut en plus
// prendre en charge le lead d'un agent (superviseurId) — en particulier les
// Clients Potentiels qu'aucun superviseur ne suit encore.
function estSuperviseur(utilisateur) {
  return utilisateur?.role === "superviseur";
}

// Un agent ne voit/traite que les dossiers qui lui sont assignés ;
// l'administrateur garde une vue et un accès globaux sur tout le pipeline.
function estVisiblePar(entreprise, utilisateur) {
  // Jamais une fiche d'un espace auquel le compte n'a pas accès (voir espaces.js).
  if (!aAccesEspace(utilisateur, espaceDe(entreprise))) return false;
  return (
    estAdmin(utilisateur) ||
    entreprise.assigneA === utilisateur.id ||
    entreprise.superviseurId === utilisateur.id ||
    // Binôme : collègue à qui l'agent a confié aussi la fiche.
    entreprise.binomeId === utilisateur.id ||
    // File des Clients Potentiels à prendre : visible de tous les superviseurs.
    (estSuperviseur(utilisateur) && entreprise.statut === "fiche" && !entreprise.superviseurId) ||
    // Manager de bureau (voir equipes.js) : tout le stock de sa propre
    // équipe, pas seulement ce qui lui est assigné personnellement.
    estVisibleParEquipe(entreprise, utilisateur)
  );
}

// Attache req.entreprise si elle existe ET est visible par l'utilisateur
// connecté, sinon répond 404 (dossier introuvable) ou 403 (existe mais pas
// assigné à cet agent) — utilisé par toutes les routes /api/entreprises/:id/*.
function chargerEntrepriseAutorisee(req, res, next) {
  const entreprise = findEntreprise(req.params.id);
  if (!entreprise) return res.status(404).json({ error: "Entreprise introuvable" });
  if (!estVisiblePar(entreprise, req.utilisateur)) {
    return res.status(403).json({ error: "Ce dossier est assigné à un autre agent." });
  }
  req.entreprise = entreprise;
  next();
}

// Retrouve l'entreprise (active ou archivée) dont l'adresse mail de contact
// correspond à l'expéditeur d'un message reçu.
function trouverEntrepriseParEmail(adresse) {
  const cherche = (adresse || "").toLowerCase();
  if (!cherche) return null;
  return (
    db.data.entreprises.find((e) => (e.contact?.email || "").toLowerCase() === cherche) ||
    db.data.archives.find((e) => (e.contact?.email || "").toLowerCase() === cherche) ||
    null
  );
}

// ---- Authentification (lien magique + Google, validation admin) ----
//
// Toutes les routes /api/entreprises, /api/leads, /api/lots et /api/emails
// exigent désormais une session valide (exigerAuth) — nécessaire pour
// l'assignation des dossiers aux agents (voir estVisiblePar/
// chargerEntrepriseAutorisee ci-dessus) : sans authentification, impossible
// de savoir qui demande quoi, donc impossible de filtrer par agent.

app.get("/api/auth/config", (req, res) => {
  res.json({ mailConfigure: estEnvoiConfigure(), googleConfigure: googleConfigure(), googleClientId: process.env.GOOGLE_CLIENT_ID || null });
});

app.post("/api/auth/demander-lien", async (req, res) => {
  const email = String(req.body.email || "").trim();
  if (!email || !email.includes("@")) {
    return res.status(400).json({ error: "Adresse mail invalide." });
  }

  // prenom/nom : renseignés par le formulaire "Créer un compte" de la page
  // de connexion (voir Connexion.jsx) — ignorés sans effet si le compte
  // existe déjà (voir trouverOuCreerUtilisateur), donc sans risque à
  // toujours les transmettre même sur une simple reconnexion.
  const prenom = String(req.body.prenom || "").trim();
  const nom = String(req.body.nom || "").trim();
  // espaceSouhaite : porte d'entrée empruntée (/oeth, /cee — voir
  // Connexion.jsx), validée ici contre les espaces réels avant d'être
  // transmise ; comme prenom/nom, sans effet si le compte existe déjà.
  const espaceDemande = String(req.body.espaceSouhaite || "").trim();
  const espaceSouhaite = listeEspaces().some((e) => e.id === espaceDemande) ? espaceDemande : "";
  const utilisateur = await trouverOuCreerUtilisateur(email, { prenom, nom, espaceSouhaite });

  if (utilisateur.statut === "refuse") {
    return res.status(403).json({ error: "Accès non autorisé pour cette adresse. Contactez l'administrateur." });
  }
  if (utilisateur.statut === "en_attente") {
    return res.json({
      statut: "en_attente",
      message: "Votre demande d'accès a été transmise à l'administrateur. Vous recevrez un lien dès validation.",
    });
  }

  try {
    await envoyerLienMagique(utilisateur, APP_URL);
  } catch (e) {
    const statutHttp = e.code === "MAIL_NON_CONFIGURE" ? 503 : 502;
    return res.status(statutHttp).json({ error: e.message });
  }
  res.json({ statut: "lien_envoye", message: "Un lien de connexion vient de vous être envoyé par mail." });
});

// Connexion directe par e-mail + mot de passe — uniquement pour les comptes
// où un administrateur en a défini un (voir /api/utilisateurs/:id/mot-de-passe
// ci-dessous) ; les autres restent sur le lien magique.
app.post("/api/auth/connexion-mot-de-passe", async (req, res) => {
  const email = String(req.body.email || "").trim();
  const motDePasse = String(req.body.motDePasse || "");
  if (!email || !motDePasse) {
    return res.status(400).json({ error: "Adresse mail et mot de passe requis." });
  }

  try {
    const utilisateur = await verifierMotDePasse(email, motDePasse);
    creerCookieSession(res, utilisateur);
    res.json({
      statut: "connecte",
      utilisateur: { email: utilisateur.email, prenom: utilisateur.prenom, nom: utilisateur.nom, role: utilisateur.role },
    });
  } catch (e) {
    const statutHttp = e.code === "MOT_DE_PASSE_NON_DEFINI" ? 400 : 401;
    res.status(statutHttp).json({ error: e.message, code: e.code });
  }
});

// Lien cliqué depuis le mail : vérifie le jeton, ouvre la session, puis
// redirige vers l'application (jamais une réponse JSON, c'est une navigation
// de navigateur).
app.get("/api/auth/verifier", (req, res) => {
  try {
    const utilisateur = verifierLienMagique(String(req.query.token || ""));
    creerCookieSession(res, utilisateur);
    res.redirect(`${APP_URL}/`);
  } catch {
    res.redirect(`${APP_URL}/connexion?erreur=lien_invalide`);
  }
});

app.post("/api/auth/google", async (req, res) => {
  try {
    const { email, prenom, nom } = await verifierIdTokenGoogle(req.body.idToken);
    const utilisateur = await trouverOuCreerUtilisateur(email, { prenom, nom });

    if (utilisateur.statut === "refuse") {
      return res.status(403).json({ error: "Accès non autorisé pour cette adresse." });
    }
    if (utilisateur.statut === "en_attente") {
      return res.json({ statut: "en_attente", message: "Votre demande d'accès a été transmise à l'administrateur." });
    }

    creerCookieSession(res, utilisateur);
    res.json({ statut: "connecte", utilisateur: { email: utilisateur.email, prenom: utilisateur.prenom, nom: utilisateur.nom, role: utilisateur.role } });
  } catch (e) {
    const statutHttp = e.code === "GOOGLE_NON_CONFIGURE" ? 503 : 400;
    res.status(statutHttp).json({ error: e.message });
  }
});

app.get("/api/auth/moi", exigerAuth, (req, res) => {
  const { id, email, prenom, nom, role, doitChangerMotDePasse, signaturePersonnelle, telephonePersonnel } = req.utilisateur;
  // `mail` (sans mot de passe) : le sélecteur « Depuis » de MessagerieMail.jsx
  // s'en sert pour savoir si ce compte a une boîte personnelle utilisable.
  res.json({
    id,
    email,
    prenom,
    nom,
    role,
    doitChangerMotDePasse: Boolean(doitChangerMotDePasse),
    mail: sansMotDePasse(req.utilisateur).mail,
    // Ligne personnelle (nom/fonction) ajoutée sous la signature officielle du
    // pôle (voir construireSignature, mailSignature.js) — `null` tant que
    // l'agent ne l'a jamais enregistrée via « Mon compte » (voir monCompte.js) :
    // le client affiche alors son nom de profil par défaut, sans le figer.
    signaturePersonnelle: signaturePersonnelle || null,
    // Numéro personnel qui remplace celui du pôle dans la signature de cet
    // agent uniquement (voir construireSignature, mailSignature.js et
    // monCompte.js) — `null` tant qu'il ne l'a jamais réglé lui-même.
    telephonePersonnel: telephonePersonnel || null,
  });
});

app.post("/api/auth/deconnexion", (req, res) => {
  res.clearCookie(NOM_COOKIE, optionsCookie());
  res.json({ ok: true });
});

// Remplace le mot de passe provisoire reçu à la création du compte (voir
// creerUtilisateurParAdmin dans auth.js) — bloquant tant que ce n'est pas
// fait (voir ChangerMotDePasseOblige.jsx côté client, qui masque le reste du
// CRM). Contrairement à /api/utilisateurs/:id/mot-de-passe (admin uniquement),
// ici l'utilisateur change son propre mot de passe.
app.post("/api/auth/changer-mot-de-passe", exigerAuth, async (req, res) => {
  try {
    await changerMotDePasseObligatoire(req.utilisateur.id, String(req.body.motDePasse || ""));
    res.json({ ok: true });
  } catch (e) {
    const statutHttp = e.code === "MOT_DE_PASSE_TROP_COURT" ? 400 : e.code === "UTILISATEUR_INTROUVABLE" ? 404 : 500;
    res.status(statutHttp).json({ error: e.message });
  }
});

// Ne renvoie jamais motDePasseHash ni le mot de passe de la boîte mail
// personnelle au frontend — seule l'existence du premier (booléen) est utile
// côté UI, et le reste des champs de `mail` (non sensibles) permet au
// formulaire d'administration de les préremplir sans écraser le mot de passe
// à chaque enregistrement (même logique que equipeSansSecrets dans equipes.js).
function sansMotDePasse(utilisateur) {
  const { motDePasseHash, ...reste } = utilisateur;
  return {
    ...reste,
    aUnMotDePasse: Boolean(motDePasseHash),
    mail: reste.mail
      ? {
          configuree: true,
          user: reste.mail.user || null,
          from: reste.mail.from || null,
          replyTo: reste.mail.replyTo || null,
          smtpHost: reste.mail.smtpHost || null,
          smtpPort: reste.mail.smtpPort || null,
          imapHost: reste.mail.imapHost || null,
          imapPort: reste.mail.imapPort || null,
        }
      : null,
  };
}

// Administration des accès (réservé aux comptes "admin")
app.get("/api/utilisateurs", exigerAdmin, (req, res) => {
  res.json(db.data.utilisateurs.map(sansMotDePasse));
});

// Retrouve l'entreprise déjà suivie dans le CRM (active ou archivée) dont le
// SIRET correspond — utilisé pour lier un nouveau compte à son "entreprise
// partenaire OETH" à la création (voir /api/utilisateurs ci-dessous). Repli
// sur le SIREN (les 9 premiers chiffres) si le SIRET exact ne matche pas
// (l'admin a pu saisir un autre établissement de la même entreprise, ou le
// SIREN seul) : mieux vaut une entreprise correctement identifiée qu'aucune.
function trouverEntrepriseParSiret(siretBrut) {
  const chiffres = String(siretBrut || "").replace(/\D/g, "");
  if (!chiffres) return null;
  const toutes = [...db.data.entreprises, ...db.data.archives];
  return (
    toutes.find((e) => e.siret === chiffres) ||
    toutes.find((e) => e.siret && e.siret.slice(0, 9) === chiffres.slice(0, 9)) ||
    null
  );
}

// Création directe d'un accès agent par l'admin (voir creerUtilisateurParAdmin
// dans auth.js) : contrairement à /valider ci-dessous qui traite une demande
// déjà déposée par l'agent, ici il n'y a pas encore de demande — l'admin
// crée le compte à l'avance, déjà validé, à partir des champs du formulaire
// "Gestion des accès" (nom/e-mail obligatoires, téléphone/SIRET optionnels).
// Un mot de passe provisoire est toujours défini (celui saisi par l'admin,
// sinon généré automatiquement) : le compte devra le changer à sa première
// connexion (doitChangerMotDePasse, voir creerUtilisateurParAdmin).
app.post("/api/utilisateurs", exigerAdmin, async (req, res) => {
  try {
    const siretSaisi = String(req.body.siret || "").trim();
    const entrepriseLiee = siretSaisi ? trouverEntrepriseParSiret(siretSaisi) : null;
    // Résolu ici (pas dans auth.js, qui ne peut pas importer espaces.js sans
    // import circulaire — voir espaceDuCompte dans auth.js) : fixe l'espace du
    // nouveau compte et l'habillage du mail d'invitation (voir marqueCompte /
    // genererEmailCreationCompteHtml, emailOfficiel.js).
    const espaceChoisi = listeEspaces().find((e) => e.id === String(req.body.espace || "").trim()) || null;

    const { utilisateur, mailEnvoye, motDePasseProvisoire } = await creerUtilisateurParAdmin(req.body.email, {
      prenom: String(req.body.prenom || "").trim(),
      nom: String(req.body.nom || "").trim(),
      telephone: String(req.body.telephone || "").trim(),
      siret: siretSaisi,
      entrepriseLieeId: entrepriseLiee?.id || null,
      role: ["admin", "super_admin", "superviseur", "manager"].includes(req.body.role) ? req.body.role : "agent",
      equipeId: req.body.equipeId || null,
      espace: espaceChoisi,
      appUrl: APP_URL,
      motDePasse: req.body.motDePasse ? String(req.body.motDePasse) : null,
    });
    res.status(201).json({
      utilisateur: sansMotDePasse(utilisateur),
      mailEnvoye,
      motDePasseProvisoire,
      entrepriseLieeNom: entrepriseLiee?.nom || null,
      siretSansCorrespondance: Boolean(siretSaisi && !entrepriseLiee),
    });
  } catch (e) {
    const statutHttp =
      e.code === "EMAIL_INVALIDE" ||
      e.code === "PRENOM_REQUIS" ||
      e.code === "NOM_REQUIS" ||
      e.code === "MOT_DE_PASSE_TROP_COURT"
        ? 400
        : e.code === "COMPTE_EXISTANT"
        ? 409
        : 500;
    res.status(statutHttp).json({ error: e.message });
  }
});

// Définit, change ou retire (motDePasse vide) le mot de passe d'un compte
// existant, admin ou agent — même règle de longueur qu'à la création (voir
// auth.js). Une chaîne vide/absente retire le mot de passe : le compte
// retombe alors sur le lien magique uniquement.
app.post("/api/utilisateurs/:id/mot-de-passe", exigerAdmin, async (req, res) => {
  try {
    const utilisateur = await definirMotDePasse(req.params.id, req.body.motDePasse ? String(req.body.motDePasse) : "");
    res.json(sansMotDePasse(utilisateur));
  } catch (e) {
    const statutHttp =
      e.code === "UTILISATEUR_INTROUVABLE" ? 404 : e.code === "MOT_DE_PASSE_TROP_COURT" ? 400 : 500;
    res.status(statutHttp).json({ error: e.message });
  }
});

// Boîte mail personnelle d'un compte — même esprit que PUT /api/equipes/:id/mail
// (equipes.js) : champs sensibles, route séparée, réservée à l'admin.
// `mail: null` dans le corps retire entièrement la boîte propre.
app.put("/api/utilisateurs/:id/mail", exigerAdmin, async (req, res) => {
  try {
    const utilisateur = await definirMailPersonnel(req.params.id, req.body.mail);
    res.json(sansMotDePasse(utilisateur));
  } catch (e) {
    const statutHttp = e.code === "UTILISATEUR_INTROUVABLE" ? 404 : 500;
    res.status(statutHttp).json({ error: e.message });
  }
});

// Renvoie manuellement le lien de connexion (mail) à un compte déjà validé —
// utile quand l'agent l'a perdu/pas reçu, sans attendre qu'il le redemande
// lui-même depuis /connexion. Si l'envoi échoue (Resend suspendu, quota...),
// l'admin le voit ici et peut basculer sur le mot de passe temporaire
// (POST /api/utilisateurs/:id/mot-de-passe) comme filet de secours.
app.post("/api/utilisateurs/:id/renvoyer-lien", exigerAdmin, async (req, res) => {
  const utilisateur = trouverUtilisateurParId(req.params.id);
  if (!utilisateur) return res.status(404).json({ error: "Utilisateur introuvable." });
  if (utilisateur.statut !== "valide") {
    return res.status(400).json({ error: "Ce compte n'est pas encore validé — validez-le d'abord." });
  }
  try {
    await envoyerLienMagique(utilisateur, APP_URL);
    res.json({ ok: true });
  } catch (e) {
    const statutHttp = e.code === "MAIL_NON_CONFIGURE" ? 503 : 502;
    res.status(statutHttp).json({ error: e.message });
  }
});

app.post("/api/utilisateurs/:id/valider", exigerAdmin, async (req, res) => {
  // Même garde-fou que la suppression ci-dessous : un admin qui se
  // rétrograde lui-même (ex. "Repasser agent" sur sa propre ligne) pourrait
  // se retrouver verrouillé hors de cette page s'il était le seul admin —
  // déjà vécu par le passé avec le bootstrap "premier compte = admin".
  if (req.params.id === req.utilisateur.id) {
    return res.status(400).json({ error: "Vous ne pouvez pas modifier le rôle de votre propre compte." });
  }
  const utilisateur = trouverUtilisateurParId(req.params.id);
  if (!utilisateur) return res.status(404).json({ error: "Utilisateur introuvable." });
  const etaitEnAttente = utilisateur.statut === "en_attente";
  utilisateur.statut = "valide";
  utilisateur.role = ["admin", "super_admin", "superviseur", "manager"].includes(req.body.role) ? req.body.role : "agent";
  if (req.body.equipeId !== undefined) utilisateur.equipeId = req.body.equipeId || null;
  utilisateur.dateValidation = new Date().toISOString();
  await db.write();

  // Confirmation best-effort : seulement pour une demande qui attendait
  // réellement une validation (pas quand l'admin repasse un compte déjà
  // valide sur un autre rôle) — un échec d'envoi ne doit jamais faire
  // échouer la validation, qui a déjà réussi côté base à ce stade.
  let mailEnvoye = false;
  if (etaitEnAttente && estEnvoiConfigure()) {
    try {
      await envoyerConfirmationAcces(utilisateur, APP_URL);
      mailEnvoye = true;
    } catch (e) {
      console.error(`[auth] Échec d'envoi de la confirmation d'accès à ${utilisateur.email} : ${e.message}`);
    }
  }

  res.json({ ...sansMotDePasse(utilisateur), mailEnvoye });
});

app.post("/api/utilisateurs/:id/refuser", exigerAdmin, async (req, res) => {
  const utilisateur = trouverUtilisateurParId(req.params.id);
  if (!utilisateur) return res.status(404).json({ error: "Utilisateur introuvable." });
  utilisateur.statut = "refuse";
  await db.write();
  res.json(sansMotDePasse(utilisateur));
});

// Suppression définitive d'un compte — distincte de "Refuser" (qui bloque
// l'accès mais garde une trace). Un admin ne peut pas se supprimer
// lui-même : ça évite un verrouillage accidentel du seul compte connecté
// capable d'administrer les accès (déjà vécu par le passé avec le bootstrap
// "premier compte = admin", voir ADMIN_EMAILS dans auth.js). Les dossiers
// encore assignés à ce compte sont libérés plutôt que laissés orphelins.
app.delete("/api/utilisateurs/:id", exigerAdmin, async (req, res) => {
  if (req.params.id === req.utilisateur.id) {
    return res.status(400).json({ error: "Vous ne pouvez pas supprimer votre propre compte." });
  }
  const index = db.data.utilisateurs.findIndex((u) => u.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: "Utilisateur introuvable." });

  db.data.utilisateurs.splice(index, 1);
  for (const entreprise of db.data.entreprises) {
    if (entreprise.assigneA === req.params.id) entreprise.assigneA = null;
  }
  await db.write();
  res.json({ ok: true });
});

// ---- Routes ----

app.get("/api/categories", (req, res) => {
  res.json(listerCategories());
});

// Indique si la recherche IA (Claude / Anthropic) est configurée, pour
// afficher/masquer côté frontend l'option d'enrichissement automatique du
// téléphone à l'import par secteur (voir plus bas) et l'espace IA de la
// fiche entreprise.
app.get("/api/ia/statut", (req, res) => {
  res.json({ configuree: estRechercheIaConfiguree() });
});

// Aide-mémoire agent (affiche officielle du pôle AGEFIPH) : argumentaire,
// dates clés et barème des unités bénéficiaires. Contenu par défaut codé en
// dur, sauf s'il a été personnalisé par un super-administrateur (voir les
// routes PUT plus bas, réservées à exigerSuperAdmin) — auquel cas la version
// de db.data.contenusEditables prévaut.
app.get("/api/argumentaire-agefiph", (req, res) => {
  res.json(getArgumentaireAgefiph(db.data.contenusEditables?.argumentaire));
});

// Script de vente et modèles de mails : même principe que l'argumentaire
// AGEFIPH ci-dessus. `exigerAuth` nécessaire ici (contrairement à
// l'argumentaire ci-dessus) : req.utilisateur n'est posé que par ce
// middleware, or espaceDeRequete() en a besoin pour savoir quel espace
// (OETH/CEE) l'agent a choisi — sans lui, l'espace retombait toujours sur
// "oeth" par défaut, même connecté et sur l'espace CEE.
app.get("/api/script-vente", exigerAuth, (req, res) => {
  res.json(getScriptVente(db.data.contenusEditables?.scriptVente, espaceDeRequete(req)));
});

// Objections clients CEE : outil séparé du script d'appel (voir
// scriptVente.js) — `exigerAuth` nécessaire pour la même raison que
// /api/script-vente ci-dessus (espaceDeRequete en a besoin).
app.get("/api/objections-vente", exigerAuth, (req, res) => {
  res.json(getObjectionsVente(espaceDeRequete(req)));
});

// `exigerAuth` nécessaire pour que espaceDeRequete() connaisse l'espace
// affiché (OETH/CEE) — même raison que /api/script-vente ci-dessus.
app.get("/api/modeles-mails", exigerAuth, (req, res) => {
  const espace = espaceDeRequete(req);
  const resultat = getModelesMails(espace, db.data.contenusEditables?.modelesMails);
  // + modèles du secteur public (FIPHFP), proposés pour les fiches publiques
  // OETH uniquement — sans rapport avec l'espace CEE.
  res.json(espace === "oeth" ? avecModelesPublic(resultat) : resultat);
});

// Édition des 3 contenus ci-dessus — réservée aux super-administrateurs (voir
// exigerSuperAdmin dans auth.js) : ce contenu est vu par TOUS les agents,
// une erreur de frappe ou une suppression malheureuse les impacterait tous.
// Chaque route valide juste la FORME générale (tableaux/champs attendus),
// jamais le contenu métier lui-même — un super-admin reste responsable de ce
// qu'il écrit, exactement comme pour n'importe quel contenu éditorial.
app.put("/api/argumentaire-agefiph", exigerSuperAdmin, async (req, res) => {
  const { quiSommesNous, objectif, pourquoiObligation, chronologie, devise } = req.body;
  if (!objectif || !devise || !Array.isArray(pourquoiObligation) || !Array.isArray(chronologie)) {
    return res.status(400).json({ error: "Champs manquants ou invalides (objectif, devise, pourquoiObligation[], chronologie[])." });
  }
  db.data.contenusEditables.argumentaire = { quiSommesNous, objectif, pourquoiObligation, chronologie, devise };
  await db.write();
  res.json(getArgumentaireAgefiph(db.data.contenusEditables.argumentaire));
});

app.post("/api/argumentaire-agefiph/reinitialiser", exigerSuperAdmin, async (req, res) => {
  db.data.contenusEditables.argumentaire = null;
  await db.write();
  res.json(getArgumentaireAgefiph(null));
});

app.put("/api/script-vente", exigerSuperAdmin, async (req, res) => {
  const { sections } = req.body;
  if (!Array.isArray(sections) || sections.some((s) => !s.titre || !Array.isArray(s.lignes))) {
    return res.status(400).json({ error: "sections doit être un tableau de { titre, lignes[] }." });
  }
  db.data.contenusEditables.scriptVente = sections;
  await db.write();
  res.json(getScriptVente(db.data.contenusEditables.scriptVente));
});

app.post("/api/script-vente/reinitialiser", exigerSuperAdmin, async (req, res) => {
  db.data.contenusEditables.scriptVente = null;
  await db.write();
  res.json(getScriptVente(null));
});

app.put("/api/modeles-mails", exigerSuperAdmin, async (req, res) => {
  const { modeles } = req.body;
  if (!Array.isArray(modeles) || modeles.some((m) => !m.titre || !m.objet || !m.corps)) {
    return res.status(400).json({ error: "modeles doit être un tableau de { titre, objet, corps }." });
  }
  const avecCles = modeles.map((m, i) => ({ cle: m.cle || `modele_${i}_${nanoid(6)}`, titre: m.titre, objet: m.objet, corps: m.corps }));
  db.data.contenusEditables.modelesMails = avecCles;
  await db.write();
  res.json(getModelesMails("oeth", db.data.contenusEditables.modelesMails));
});

app.post("/api/modeles-mails/reinitialiser", exigerSuperAdmin, async (req, res) => {
  db.data.contenusEditables.modelesMails = null;
  await db.write();
  res.json(getModelesMails("oeth", null));
});

// Résout le filtre d'agent effectif pour une requête : normalement
// l'utilisateur connecté (estVisiblePar), sauf si un admin consulte le
// pipeline "comme si" il était un agent donné (Mode Manager — voir
// commeAgentId, réservé à req.utilisateur.role === "admin" pour qu'un agent
// ne puisse jamais usurper la vue d'un autre en devinant l'ID).
function resoudreCibleSupervision(req) {
  if (!estAdmin(req.utilisateur) || !req.query.commeAgentId) return null;
  return trouverUtilisateurParId(req.query.commeAgentId);
}

// ---- Site vitrine public (aucune authentification) ----
//
// Alimente la landing page publique (/vitrine côté frontend) : des
// statistiques agrégées calculées depuis les VRAIES données du portefeuille,
// et une liste d'entreprises nommément citées. Deux garde-fous volontaires :
//  1. Une entreprise n'apparaît NOMMÉE que si `consentementAffichagePublic`
//     a été explicitement activé sur son dossier (jamais par défaut) — on ne
//     divulgue pas publiquement le statut de conformité OETH d'un tiers sans
//     son accord, même si le calcul sous-jacent est exact.
//  2. Le mapping ci-dessous est une liste blanche stricte : aucun champ
//     interne (contact, commentaires, historique, agent assigné...) n'est
//     jamais exposé, même par erreur d'un futur enrichissement de `entreprise`.
function toutesEntreprises() {
  return [...db.data.entreprises, ...db.data.archives];
}

app.get("/api/vitrine", (req, res) => {
  const toutes = toutesEntreprises().map((e) => ({ ...e, oeth: calculerObligationOeth(e) }));
  const assujetties = toutes.filter((e) => e.oeth.assujetti);
  const conformes = assujetties.filter((e) => e.oeth.conforme);

  const nbBeneficiairesInseres = conformes.reduce((somme, e) => somme + (e.oeth.beneficiairesRecrutes || 0), 0);
  const tauxConformite = assujetties.length ? Math.round((conformes.length / assujetties.length) * 100) : 0;
  // "Économies réalisées" : estimation de la contribution qui serait due par
  // les entreprises conformes si elles n'avaient recruté personne (calcul
  // hypothétique à effectifBeneficiaire=0), c'est-à-dire le montant que leur
  // démarche de recrutement direct leur évite réellement.
  const economiesRealisees = conformes.reduce((somme, e) => {
    const hypothetique = calculerObligationOeth({ effectif: e.effectif, effectifBeneficiaire: 0, dateCreation: e.dateCreation });
    return somme + (hypothetique.montantEstime || 0);
  }, 0);

  const vues = new Set();
  const entreprisesPubliques = [];
  for (const e of conformes) {
    if (!e.consentementAffichagePublic) continue;
    const siren = e.siret ? e.siret.slice(0, 9) : e.id;
    if (vues.has(siren)) continue;
    vues.add(siren);
    entreprisesPubliques.push({
      id: e.id,
      nom: e.nom,
      ville: e.ville || null,
      secteur: classifierSecteur(e.secteurActivite, { secteurPublic: e.secteurPublic, categorieForcee: e.categorieForcee })?.label || null,
      siteWeb: e.siteWeb || null,
      beneficiairesRecrutes: e.oeth.beneficiairesRecrutes,
      unitesRequises: e.oeth.unitesRequises,
    });
  }

  res.json({
    statistiques: {
      nbEntreprisesConformes: conformes.length,
      nbBeneficiairesInseres,
      tauxConformite,
      economiesRealisees,
    },
    entreprises: entreprisesPubliques,
  });
});

// Simulateur public d'obligations OETH (module "Estimer vos obligations" de
// la landing page) : un visiteur tape un nom d'entreprise ou un SIREN, on
// interroge le répertoire Sirene (public, gratuit) et on calcule l'obligation
// pour chaque résultat avec le même moteur que le CRM (calculerObligationOeth)
// — mais en lecture seule : rien n'est créé/stocké, aucune donnée du CRM
// n'est exposée ni consultée. Faute de connaître le nombre réel de
// travailleurs handicapés déjà employés, le calcul suppose 0 (scénario
// indicatif le plus défavorable, clairement annoncé côté client) : un agent
// affine ensuite le vrai chiffre au téléphone.
app.get("/api/vitrine/simulation", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q || q.length < 2) {
    return res.status(400).json({ error: "Indiquez un nom d'entreprise ou un SIREN (2 caractères minimum)." });
  }

  try {
    const resultats = await rechercherEntreprises(q, { limite: 5 });
    res.json({
      resultats: resultats.map((r) => {
        const oeth = calculerObligationOeth({
          effectif: r.effectifEstime,
          effectifBeneficiaire: 0,
          dateCreation: r.dateCreation,
        });
        return {
          siren: r.siren,
          nom: r.nom,
          ville: r.ville,
          codePostal: r.codePostal,
          secteurActivite: r.secteurActivite,
          trancheEffectifLabel: r.trancheEffectifLabel,
          // Bruts, pour pré-remplir les champs éditables du simulateur
          // manuel (voir SimulateurOeth.jsx) — `oeth` ci-dessous reste
          // fourni tel quel (bénéficiaires=0) comme aperçu immédiat dans la
          // liste de résultats, avant que le visiteur n'affine ses propres
          // chiffres dans les champs.
          effectifEstime: r.effectifEstime,
          anneeTrancheEffectif: r.anneeTrancheEffectif || null,
          dateCreation: r.dateCreation,
          actif: r.actif,
          // Employeur public (INSEE : administration ou catégorie juridique
          // 7xxx) : relève du FIPHFP, pas de la DSN / URSSAF.
          secteurPublic: Boolean(r.secteurPublic),
          formeJuridique: r.formeJuridique || null,
          oeth,
        };
      }),
    });
  } catch (e) {
    res.status(e.code === "INSEE_INDISPONIBLE" ? 502 : 500).json({ error: e.message });
  }
});

// Calcul direct (module "Simulateur Gratuit OETH / DOETH" — saisie manuelle
// de l'effectif et des bénéficiaires, voir SimulateurOeth.jsx) : même moteur
// que /api/vitrine/simulation et que le CRM (calculerObligationOeth), lecture
// seule, rien n'est stocké. Séparé de /simulation ci-dessus parce qu'ici
// l'effectif ET les bénéficiaires viennent du visiteur lui-même (donc plus
// fiables que l'estimation par tranche INSEE) et doivent rester éditables en
// direct sans repasser par une recherche d'entreprise.
// Le simulateur complet (déductions sous-traitance, ECAP, dépenses, règle des
// 4 ans) utilise simulerContributionOeth — mêmes constantes que le CRM.
function lireSaisieSimulation(body = {}) {
  const nombre = (v) => (v === "" || v === null || v === undefined ? 0 : Number(v));
  const ouiNon = (v) => (v === true ? true : v === false ? false : null);
  const saisie = {
    effectif: nombre(body.effectif),
    boeth: nombre(body.boeth),
    coutMainOeuvreSousTraitance: nombre(body.coutMainOeuvreSousTraitance),
    nbEcap: nombre(body.nbEcap),
    // Dépenses déductibles ventilées par code DSN (062, 063, 064, 072) ; leur
    // somme est plafonnée globalement à 10 % de la contribution brute.
    depAccessibilite: nombre(body.depAccessibilite),
    depMaintien: nombre(body.depMaintien),
    depAccompagnement: nombre(body.depAccompagnement),
    depPartenariats: nombre(body.depPartenariats),
    aEmployeBoeth4Ans: ouiNon(body.aEmployeBoeth4Ans),
    sousTraitance4Ans: ouiNon(body.sousTraitance4Ans),
    montantSousTraitance4Ans: nombre(body.montantSousTraitance4Ans),
    accordAgree: ouiNon(body.accordAgree),
    surcontributionDeclaree: ouiNon(body.surcontributionDeclaree),
    // Exercice choisi par le visiteur : le SMIC retenu en découle, toujours
    // côté serveur (liste fermée, jamais un montant fourni par le client).
    annee: exercicesDisponibles().some((e) => e.annee === Number(body.annee)) ? Number(body.annee) : exerciceParDefaut(),
    // Étape obligatoire "Votre situation" : assujettissement (5 ans au-dessus
    // du seuil de 20 salariés) — année entre 1987 et l'année en cours.
    anneeSeuil20:
      Number.isInteger(Number(body.anneeSeuil20)) && Number(body.anneeSeuil20) >= 1987 && Number(body.anneeSeuil20) <= new Date().getFullYear()
        ? Number(body.anneeSeuil20)
        : null,
    moinsDe20: body.moinsDe20 === true,
  };
  saisie.smicHoraire = smicPourExercice(saisie.annee);
  saisie.depensesDeductibles =
    saisie.depAccessibilite + saisie.depMaintien + saisie.depAccompagnement + saisie.depPartenariats ||
    nombre(body.depensesDeductibles);
  const invalide = [
    "effectif",
    "boeth",
    "coutMainOeuvreSousTraitance",
    "nbEcap",
    "depensesDeductibles",
    "depAccessibilite",
    "depMaintien",
    "depAccompagnement",
    "depPartenariats",
    "montantSousTraitance4Ans",
  ].some(
    (k) => !Number.isFinite(saisie[k]) || saisie[k] < 0
  );
  return invalide ? null : saisie;
}

// Exercices proposés au simulateur et SMIC retenu pour chacun (calculés
// d'après la date du jour et l'historique REVALORISATIONS_SMIC).
app.get("/api/vitrine/referentiel", (req, res) => {
  res.json({ exercices: exercicesDisponibles(), parDefaut: exerciceParDefaut() });
});

app.post("/api/vitrine/calculer", (req, res) => {
  const saisie = lireSaisieSimulation(req.body);
  if (!saisie) return res.status(400).json({ error: "Valeurs invalides." });
  res.json({ simulation: simulerContributionOeth(saisie) });
});

// Synthèse PDF de la simulation, générée à la volée (rien n'est stocké).
app.post("/api/vitrine/synthese-pdf", async (req, res) => {
  const saisie = lireSaisieSimulation(req.body);
  if (!saisie) return res.status(400).json({ error: "Valeurs invalides." });
  try {
    const nomEntreprise = String(req.body.nomEntreprise || "").trim().slice(0, 120);
    const pdf = await genererSimulationPdf({
      saisie,
      simulation: simulerContributionOeth(saisie),
      nomEntreprise,
      poleInfo: { email: adresseMailPole(), telephone: telephonePole() },
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="simulation-oeth-${saisie.annee}.pdf"`);
    res.send(pdf);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Plantage de l'interface du CRM (voir EchecChargement dans client/src/App.jsx) :
// inscrit l'erreur dans les journaux Render, pour la corriger sans avoir à
// demander une capture de la console à l'agent. Comptes connectés seulement.
app.post("/api/erreur-client", exigerAuth, (req, res) => {
  const b = req.body || {};
  const court = (v, max) => String(v ?? "").slice(0, max);
  console.error(
    `[erreur-client] ${req.utilisateur.email} (${req.utilisateur.role}) sur ${court(b.page, 200)} : ${court(b.message, 500)}\n` +
      `${court(b.pile, 2500)}\n${court(b.composants, 1500)}\nNavigateur : ${court(req.headers["user-agent"], 200)}`
  );
  res.status(204).end();
});

// Envoi de la synthèse PDF par e-mail au visiteur (étape "résultats" du
// simulateur). L'adresse ne sert qu'à cet envoi : rien n'est enregistré.
// Limite simple par IP (5 envois / heure) pour éviter tout usage du
// formulaire comme relais d'envoi vers des adresses tierces.
const envoisSyntheseParIp = new Map();
app.post("/api/vitrine/synthese-email", async (req, res) => {
  const email = String(req.body.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
    return res.status(400).json({ error: "Adresse e-mail invalide." });
  }
  const saisie = lireSaisieSimulation(req.body);
  if (!saisie) return res.status(400).json({ error: "Valeurs invalides." });
  if (!estEnvoiConfigure()) {
    return res.status(503).json({ error: "L'envoi par e-mail est momentanément indisponible : téléchargez le PDF." });
  }
  // Derrière Cloudflare puis Render : l'IP réelle est dans les en-têtes.
  const ip =
    String(req.headers["cf-connecting-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0]).trim() ||
    req.ip ||
    "inconnue";
  const maintenant = Date.now();
  const recents = (envoisSyntheseParIp.get(ip) || []).filter((t) => maintenant - t < 3600_000);
  if (recents.length >= 5) {
    return res.status(429).json({ error: "Trop d'envois depuis cette connexion. Réessayez plus tard ou téléchargez le PDF." });
  }
  envoisSyntheseParIp.set(ip, [...recents, maintenant]);
  try {
    const nomEntreprise = String(req.body.nomEntreprise || "").trim().slice(0, 120);
    const simulation = simulerContributionOeth(saisie);
    const pdf = await genererSimulationPdf({
      saisie,
      simulation,
      nomEntreprise,
      poleInfo: { email: adresseMailPole(), telephone: telephonePole() },
    });
    await envoyerMail({
      to: email,
      subject: `Votre simulation OETH ${saisie.annee}${nomEntreprise ? ` — ${nomEntreprise}` : ""}`,
      text:
        `Bonjour,\n\n` +
        `Vous trouverez en pièce jointe la synthèse de votre simulation de contribution OETH pour l'exercice ${saisie.annee} ` +
        `(résultats, détail du calcul et récapitulatif DSN).\n\n` +
        `Il s'agit d'une estimation indicative : seule l'URSSAF (ou la MSA) calcule et recouvre la contribution.\n\n` +
        `Pour en parler avec un expert : ${adresseMailPole()} — ${telephonePole()}.\n\n` +
        `Pôle OETH / AGEFIPH / FIPHFP`,
      replyTo: adresseMailPole(),
      attachments: [{ filename: `simulation-oeth-${saisie.annee}.pdf`, content: pdf, contentType: "application/pdf" }],
    });
    // Le visiteur a laissé son e-mail : fiche « Demandes site web » (admins).
    await enregistrerDemandeSiteSansEchec({
      type: "simulation",
      email,
      entreprise: nomEntreprise,
      effectif: saisie.effectif,
      beneficiaires: saisie.boeth,
      siret: String(req.body.siret || "").trim().slice(0, 20),
      details: [
        `Simulation ${saisie.annee} : effectif ${saisie.effectif}, bénéficiaires ${saisie.boeth ?? 0}, ` +
          `${simulation.manque ?? "?"} unité(s) manquante(s), contribution estimée ${Math.round(simulation.contributionNette || 0).toLocaleString("fr-FR")} €.`,
      ],
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: "L'envoi a échoué. Téléchargez le PDF ou réessayez plus tard." });
  }
});

// Prise de contact publique depuis la landing page (bouton "Contacter un
// conseiller" du simulateur, ou tout autre formulaire de contact vitrine) :
// envoie simplement un mail à la boîte du pôle déjà configurée (aucune
// écriture en base, aucune création de lead automatique — un conseiller
// qualifie ensuite manuellement, comme n'importe quelle demande entrante).
// Page "Pilotage handicap" : rendez-vous expert et demandes de démo.
enregistrerRoutesVitrineRdv(app);
// Mission de contrôle et de suivi : confirmation client de l'échange le jour
// du RDV, relances automatiques, alerte à l'agent principal (voir controleRdv.js).
enregistrerRoutesControleRdv(app);
demarrerControleRdv();
// Espace AcademTrade (formation trading) : compte client séparé, marché
// simulé, positions et retraits pédagogiques (voir academtrade.js).
installerAcademtrade(app, { exigerAuth, exigerAdmin });
demarrerMarcheAcademtrade();
demarrerSwapQuotidienAcademtrade();
// Remplissage du stock de fiches de l'équipe (admin, sans recherche Claude).
enregistrerRoutesStockEquipe(app, { exigerAdmin, creerLeadDepuisSiren, CATEGORIES, sirenDe });
// « Mon compte » : nom, e-mail de connexion et mot de passe de chacun.
enregistrerRoutesMonCompte(app, { exigerAuth });
// Campagnes d'e-mails en nombre (super-administrateur), envoyées au rythme
// d'une montée en charge progressive, avec désinscription en un clic.
enregistrerRoutesCampagnes(app, { exigerSuperAdmin, exigerAuth });
demarrerCampagnes();
// Recherche sur le web des e-mails publiés des fiches d'une cible (payante,
// lancée à la main par le super-administrateur, nombre de fiches plafonné).
enregistrerRoutesEmailsEnLot(app, { exigerSuperAdmin, ajouterEmailFiche, appliquerContactRhIa });
// Boîte mail du CRM : envoyés + reçus (relève IMAP) au même endroit.
enregistrerRoutesBoiteMail(app, {
  exigerAuth,
  exigerAdmin,
  estAdmin,
  estVisiblePar,
  ajouterEmailFiche,
  releverMaintenant: () => relevePeriodiqueBoiteMail(),
});
// NRP 1 / NRP 2 remis en « Nouveau » chez le même agent 24 h après le dernier essai.
demarrerRecyclageNrp();
// « Confirmer ma fiche » : lien envoyé au client pendant l'appel (voir ficheClient.js).
const ficheClient = enregistrerRoutesFicheClient(app, {
  exigerAuth,
  chargerEntrepriseAutorisee,
  findEntreprise,
  enrichir,
  ajouterEmailFiche,
  trouverUtilisateurParId,
  estAdmin,
});
enregistrerRoutesRechercheNumeros(app, {
  exigerAuth,
  exigerAdmin,
  chargerEntrepriseAutorisee,
  findEntreprise,
  // Recherche automatique à l'ouverture d'une fiche sans numéro : e-mails
  // enregistrés comme pour le lot, et marque "déjà recherchée" commune.
  ajouterEmailFiche,
  marquerRechercheTelephone,
  dejaRecherchee: (e) => estDejaTenteeSansSucces(e) || e.rechercheTelephoneIA?.resultat === "trouve",
});
enregistrerRoutesDistributionEquipe(app, {
  exigerAdmin,
  estAdmin,
  ordreFiches: ordreFichesAAttribuer,
  libelleStatut: (s) => ISSUES_APPEL[s] || { a_relancer: "À relancer", nouveau: "Nouveau", pdn: "PDN (pas de numéro)", anglais: "Anglais (prospection par mail)" }[s] || s,
  apresAttribution: (utilisateurId, fiches) => rechercherNumerosAttribues(utilisateurId, fiches),
});
enregistrerRoutesAnnulationDistribution(app, {
  exigerAdmin,
  libelleStatut: (s) => ISSUES_APPEL[s] || { a_relancer: "À relancer", nouveau: "Nouveau", pdn: "PDN (pas de numéro)", anglais: "Anglais (prospection par mail)" }[s] || s,
});
enregistrerRoutesDistributionEquipes(app, { exigerAdmin, ordreFiches: ordreFichesAAttribuer });
enregistrerRoutesDistributionBinome(app, { exigerAdmin, estManager, estAdmin });
enregistrerRoutesAppelsAgents(app, { exigerAuth, chargerEntrepriseAutorisee });

// Correction orthographique d'un mail rédigé à la main (boîte mail de la fiche).
app.post("/api/ia/corriger-texte", exigerAdmin, async (req, res) => {
  const texte = String(req.body.texte || "");
  if (!texte.trim()) return res.status(400).json({ error: "Texte vide." });
  if (texte.length > 12000) return res.status(400).json({ error: "Texte trop long (12 000 caractères maximum)." });
  try {
    res.json({ texte: await corrigerTexte(texte) });
  } catch (e) {
    res.status(e.code === "IA_NON_CONFIGUREE" ? 503 : 502).json({ error: e.message });
  }
});
// Import de fichier (Excel, CSV, Word…) : fiches filtrées puis recherche IA
// des numéros et du contact RH, dans la même file que les autres imports.
enregistrerRoutesImportFichier(app, {
  exigerAdmin,
  exigerAuth,
  creerLeadDepuisSiren,
  estDejaConnu,
  findEntreprise,
  mettreEnFileRechercheIA: (fiches) => {
    if (!estRechercheContactIaConfiguree()) return false;
    fileEnrichissementImport = fileEnrichissementImport
      .then(() => enrichirTelephonesViaIA(fiches))
      .catch((e) => console.error("[ia] Échec de l'enrichissement (import de fichier) :", e.message));
    return true;
  },
});

app.post("/api/vitrine/contact", async (req, res) => {
  const nom = String(req.body.nom || "").trim();
  const email = String(req.body.email || "").trim();
  const telephone = String(req.body.telephone || "").trim();
  const entreprise = String(req.body.entreprise || "").trim();
  const message = String(req.body.message || "").trim();

  if (!nom || !email || !email.includes("@")) {
    return res.status(400).json({ error: "Nom et adresse mail valide requis." });
  }

  // La demande arrive d'abord dans le CRM (fiche entreprise, lot "Demandes
  // site web", notification admin) : elle n'est donc jamais perdue, même si
  // l'envoi d'e-mails n'est pas configuré.
  await enregistrerDemandeSiteSansEchec({ type: "contact", nom, email, telephone, entreprise, message });
  if (!estEnvoiConfigure()) {
    return res.json({ ok: true });
  }

  try {
    await envoyerMail({
      to: adresseMailPole(),
      subject: `Nouvelle demande de contact — simulateur OETH (${entreprise || nom})`,
      text:
        `Nouvelle demande de contact via le simulateur OETH de la landing page publique.\n\n` +
        `Nom : ${nom}\n` +
        `Entreprise : ${entreprise || "-"}\n` +
        `E-mail : ${email}\n` +
        `Téléphone : ${telephone || "-"}\n\n` +
        `Message :\n${message || "(aucun message)"}`,
      replyTo: email,
      fromName: "Simulateur OETH — landing page",
    });
    // Accusé de réception au visiteur, envoyé depuis la boîte du pôle
    // (contact@oeth-fiph.fr) ; un échec ici n'annule pas la demande, déjà
    // transmise au pôle.
    try {
      await envoyerMail({
        to: email,
        subject: "Nous avons bien reçu votre demande — Pôle OETH / AGEFIPH",
        text:
          `Bonjour ${nom},\n\n` +
          `Merci pour votre message${entreprise ? ` concernant ${entreprise}` : ""}. Un conseiller du pôle vous répond rapidement.\n\n` +
          `Pour toute précision, répondez simplement à cet e-mail${telephonePole() ? ` ou appelez-nous au ${telephonePole()}` : ""}.\n\n` +
          `— Pôle OETH / AGEFIPH\n✉️ ${adresseMailPole()}${telephonePole() ? `\n📞 ${telephonePole()}` : ""}`,
        fromName: "Pôle OETH / AGEFIPH",
      });
    } catch (e) {
      console.error("[vitrine] Accusé de réception impossible :", e.message);
    }
    res.json({ ok: true });
  } catch (e) {
    // La demande est déjà enregistrée dans le CRM : on ne la fait pas échouer
    // côté visiteur pour un simple incident d'envoi d'e-mail.
    console.error("[vitrine] Notification e-mail du pôle impossible :", e.message);
    res.json({ ok: true });
  }
});

// Demande de contact depuis la page publique CEE — serres agricoles
// (/vitrine/cee-serres) : mêmes principes que /api/vitrine/contact, mais
// fiche créée dans l'espace CEE (voir espaces.js) et avec les champs serre
// repris du formulaire (mêmes forme/types que InfosSerreCee.jsx). Aucun
// calcul ni chiffre d'économie annoncé ici : un conseiller vérifie
// l'éligibilité du dossier et rappelle le visiteur (voir server/src/scriptVente.js,
// SECTIONS_CEE, section 8 — garde-fous de conformité).
app.post("/api/vitrine/cee-serres", async (req, res) => {
  const b = req.body || {};
  if (b.siteWeb) return res.json({ ok: true }); // champ piège anti-robots

  const nom = String(b.nom || "").trim();
  const entreprise = String(b.entreprise || "").trim();
  const email = String(b.email || "").trim();
  const telephone = String(b.telephone || "").trim();
  const commune = String(b.commune || "").trim();
  const message = String(b.message || "").trim();
  const emailValide = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  if (!nom || (!emailValide && !telephone)) {
    return res.status(400).json({ error: "Nom et (e-mail valide ou téléphone) requis pour être recontacté." });
  }
  // Consentement à être recontacté par téléphone : obligatoire (case à
  // cocher du formulaire, voir FormulaireSerresCee.jsx) — revalidé ici au cas
  // où le formulaire serait contourné (appel direct à l'API).
  if (!b.consentementAppel) {
    return res.status(400).json({ error: "Le consentement à être recontacté par téléphone est obligatoire." });
  }

  await enregistrerDemandeSiteSansEchec({
    type: "serres",
    espace: "cee",
    nom,
    email,
    telephone,
    entreprise,
    message,
    details: commune ? [`Commune / adresse indiquée : ${commune}`] : [],
    nombreSerres: b.nombreSerres,
    surfaceSerres: b.surfaceSerres,
    cultures: b.cultures,
    serreChauffee: typeof b.serreChauffee === "boolean" ? b.serreChauffee : null,
    energieChauffage: b.energieChauffage,
    depenseEnergieMensuelle: b.depenseEnergieMensuelle,
    consentementAppel: Boolean(b.consentementAppel),
  });

  res.json({ ok: true });
});

// Vue filtrée par rôle : un agent ne reçoit que ses dossiers assignés,
// l'administrateur reçoit tout le pipeline (voir estVisiblePar ci-dessus).
app.get("/api/entreprises", exigerAuth, (req, res) => {
  const cible = resoudreCibleSupervision(req);
  // Seulement l'espace affiché (OETH, CEE…).
  const espace = espaceDeRequete(req);
  const visibles = (cible
    ? db.data.entreprises.filter((e) => e.assigneA === cible.id || e.binomeId === cible.id)
    : db.data.entreprises.filter((e) => estVisiblePar(e, req.utilisateur))
  ).filter((e) => espaceDe(e) === espace);
  res.json(visibles.map(enrichirPourListe));
});

app.get("/api/entreprises/:id", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  // L'agent assigné "prend connaissance" du dossier en l'ouvrant — éteint
  // l'alerte "nouveau lead assigné" du centre de notifications.
  if (req.entreprise.assigneA === req.utilisateur.id && req.entreprise.assignationVue === false) {
    req.entreprise.assignationVue = true;
    await db.write();
  }
  if (req.entreprise.binomeId === req.utilisateur.id && req.entreprise.binomeVue === false) {
    req.entreprise.binomeVue = true;
    await db.write();
  }
  // Demande reçue du site web : éteinte dès qu'un administrateur ou l'agent
  // assigné ouvre la fiche.
  if (req.entreprise.demandeSiteNonVue && (estAdmin(req.utilisateur) || req.entreprise.assigneA === req.utilisateur.id)) {
    req.entreprise.demandeSiteNonVue = false;
    await db.write();
  }
  // Rendez-vous réservé par le client depuis l'e-mail : vu dès que l'agent
  // prévenu ouvre la fiche.
  if (req.entreprise.rdvClient?.nonVu && !(req.entreprise.rdvClient.vuPar || []).includes(req.utilisateur.id)) {
    req.entreprise.rdvClient.vuPar = [...(req.entreprise.rdvClient.vuPar || []), req.utilisateur.id];
    await db.write();
  }
  // Fiche confirmée par le client : vue (pour cette personne) à l'ouverture.
  if (ficheClient.marquerVue(req.entreprise, req.utilisateur)) await db.write();
  res.json(enrichir(req.entreprise));
});

// Dossiers "mort" archivés automatiquement (consultation seule, hors pipeline actif).
app.get("/api/archives", exigerAuth, (req, res) => {
  const cible = resoudreCibleSupervision(req);
  const espace = espaceDeRequete(req);
  const visibles = (cible
    ? db.data.archives.filter((e) => e.assigneA === cible.id)
    : db.data.archives.filter((e) => estVisiblePar(e, req.utilisateur))
  ).filter((e) => espaceDe(e) === espace);
  res.json(visibles.map(enrichirPourListe));
});

// Vagues de prospection (lots) déjà utilisées, pour alimenter le filtre du
// tableau de bord — limité aux dossiers visibles par l'utilisateur connecté.
app.get("/api/lots", exigerAuth, (req, res) => {
  const espace = espaceDeRequete(req);
  const visibles = db.data.entreprises.filter((e) => espaceDe(e) === espace && estVisiblePar(e, req.utilisateur));
  const lots = new Set(visibles.map((e) => e.lot).filter(Boolean));
  res.json([...lots].sort());
});

// Vagues encore disponibles, pour que l'agent connecté s'en attribue une en
// un clic (voir POST .../sassigner ci-dessous) — contrairement à "Demander
// des fiches" (tirage aléatoire filtré par secteur/taille/territoire), ici
// l'agent choisit directement une vague précise déjà constituée (import
// groupé, ex. une liste achetée ciblée). Expose volontiers des fiches SANS
// agent que l'agent ne verrait pas autrement (voir estVisiblePar) : c'est le
// but recherché, pas une fuite.
app.get("/api/lots/disponibles", exigerAuth, (req, res) => {
  const espace = espaceDeRequete(req);
  const compteurs = new Map();
  for (const e of db.data.entreprises) {
    if (e.assigneA || !e.lot || espaceDe(e) !== espace) continue;
    compteurs.set(e.lot, (compteurs.get(e.lot) || 0) + 1);
  }
  const vagues = [...compteurs.entries()].map(([lot, total]) => ({ lot, total })).sort((a, b) => b.total - a.total);
  res.json(vagues);
});

// Crée un lead qualifié à partir d'un SIREN : déduplication (actifs + archivés),
// enrichissement INSEE, classification public/privé, et purge immédiate en
// archives si l'entreprise est déjà radiée. Réutilisée par la recherche unitaire
// et par l'import par lot.
// `statutForce`/`motifExclusion` : import en lot d'une fiche hors champ OETH
// (moins de 20 salariés, créée il y a moins de 5 ans — voir importFichier.js)
// — la fiche est quand même créée avec toutes ses données Sirene plutôt que
// silencieusement jetée, mais directement archivée sous ce statut avec la
// vraie raison en commentaire (demande du fondateur 2026-11-27 : pouvoir
// vérifier/prouver, fiche par fiche, qu'une liste de prospects achetée
// contenait des entreprises hors champ, plutôt que de perdre la trace).
async function creerLeadDepuisSiren(siren, { lot = null, categorieForcee = null, assigneA = null, utilisateur, statutForce = null, motifExclusion = null } = {}) {
  // Tolère un SIRET (14 chiffres) collé à la place d'un SIREN : n'en garde
  // que les 9 premiers chiffres plutôt que de rejeter l'entreprise (voir
  // normaliserSiren dans insee.js).
  siren = normaliserSiren(siren);
  if (!estSirenValide(siren)) {
    const erreur = new Error("SIREN invalide (9 chiffres, ou 14 pour un SIRET, attendus).");
    erreur.code = "SIREN_INVALIDE";
    throw erreur;
  }

  const existante = estDejaConnu(siren);
  if (existante) {
    // Le SIREN existe déjà dans le CRM mais est assigné à un autre agent :
    // on confirme juste la duplication, sans exposer ses données (contact,
    // historique...) à quelqu'un qui n'y a pas accès.
    if (utilisateur && !estVisiblePar(existante, utilisateur)) {
      return { existant: true, archive: !db.data.entreprises.includes(existante), entreprise: null };
    }
    return { existant: true, archive: !db.data.entreprises.includes(existante), entreprise: enrichir(existante) };
  }

  const donnees = await rechercherEntrepriseParSiren(siren);
  // Sirene laisse "active" une société en liquidation tant qu'elle n'est pas
  // radiée : on consulte aussi le BODACC. Meilleur effort — une panne du
  // BODACC ne bloque pas la création, le balayage périodique repassera.
  let procedure;
  if (donnees.actif) {
    try {
      procedure = await verifierProcedureCollective(siren);
    } catch (e) {
      console.warn(`[bodacc] Vérification impossible pour ${siren} : ${e.message}`);
    }
  }

  const nouvelle = {
    id: nanoid(),
    espace: espaceCourant(),
    // Équipe d'origine (bureau Cameroun/Paris...) — voir equipes.js. `null`
    // tant qu'aucune équipe n'existe ou que l'agent n'en a pas : la fiche
    // reste alors visible comme aujourd'hui (assignation directe, admin).
    equipeId: equipeDeCreation({ assigneA, utilisateur }),
    nom: donnees.nom,
    siret: donnees.siret,
    formeJuridique: donnees.formeJuridique,
    adresse: donnees.adresse,
    codePostal: donnees.codePostal,
    ville: donnees.ville,
    secteurActivite: donnees.secteurActivite,
    secteurPublic: donnees.secteurPublic,
    categorieForcee,
    assigneA,
    // Vu d'office si l'agent se l'assigne lui-même en le créant (recherche
    // ponctuelle) — sinon (import en lot affecté par un admin à un autre
    // agent) déclenche l'alerte "nouveau lead assigné" côté notifications.
    assignationVue: !assigneA || assigneA === utilisateur?.id,
    dateAssignation: assigneA ? new Date().toISOString() : null,
    dateCreation: null,
    effectif: donnees.effectifEstime,
    effectifBeneficiaire: 0,
    typeContrat: "-",
    esatAssocie: "-",
    statut: donnees.actif ? "nouveau" : "mort",
    lot,
    partManquant: null,
    partDebutOp: null,
    partFinOp: null,
    contact: { nom: "-", fonction: "-", telephone: "", email: "", telephoneInvalide: false },
    dateRappel: null,
    dateRdv: null,
    commentaires: [
      {
        id: nanoid(),
        date: new Date().toISOString(),
        auteur: "Système",
        texte: donnees.actif
          ? `Lead créé automatiquement par SIREN (source : répertoire Sirene INSEE)${
              lot ? ` — ${lot}` : ""
            }${categorieForcee && CATEGORIES[categorieForcee] ? `, catégorie assignée : ${CATEGORIES[categorieForcee].label}` : ""}. Effectif indicatif : ${donnees.trancheEffectifLabel} — à confirmer avec le client. Coordonnées de contact non fournies par l'INSEE : à compléter manuellement.`
          : `Entreprise radiée d'après le répertoire Sirene (fermeture le ${donnees.dateFermeture || "date inconnue"}) — dossier archivé automatiquement, aucune action requise.`,
      },
    ],
    historiqueAppels: [],
    emails: [],
  };

  if (procedure !== undefined) appliquerProcedureCollective(nouvelle, procedure);
  if (statutForce && nouvelle.statut !== "mort") {
    nouvelle.statut = statutForce;
    nouvelle.commentaires.unshift({
      id: nanoid(),
      date: new Date().toISOString(),
      auteur: "Système",
      texte: `Fiche hors champ OETH : ${motifExclusion} — archivée automatiquement, aucune action requise.`,
    });
  }
  const archivee = !donnees.actif || nouvelle.statut === "mort" || Boolean(statutForce);
  if (archivee) {
    db.data.archives.push(nouvelle);
  } else {
    db.data.entreprises.push(nouvelle);
  }
  await db.write();
  return {
    existant: false,
    archive: archivee,
    liquidation: nouvelle.procedureCollective?.type === "liquidation",
    entreprise: enrichir(nouvelle),
  };
}

// ---- Procédures collectives (BODACC) ----
// Une fiche en CP a déjà un interlocuteur engagé : on la signale sans la
// sortir du pipeline, c'est à l'agent de décider.
const STATUTS_PROTEGES_LIQUIDATION = new Set(["fiche", "fiche_one_shot"]);
// Une fiche n'est revérifiée au BODACC qu'au-delà de ce délai.
const DELAI_REVERIFICATION_BODACC_MS = 7 * 24 * 3600 * 1000;
const PAUSE_BODACC_MS = 300;

const LIBELLES_PROCEDURE = {
  liquidation: "liquidation judiciaire",
  redressement: "redressement judiciaire",
  sauvegarde: "procédure de sauvegarde",
};

// Applique le résultat d'une vérification BODACC à une fiche (sans écrire en
// base) : mémorise la procédure, ajoute un commentaire système quand elle
// est nouvelle, et passe la fiche en "mort" si elle est en liquidation — à
// l'appelant de la déplacer vers les archives (voir archiver()).
// Renvoie "archivee", "signalee" ou null.
function appliquerProcedureCollective(entreprise, procedure) {
  const precedente = entreprise.procedureCollective || null;
  entreprise.bodaccVerifieLe = new Date().toISOString();
  entreprise.procedureCollective = procedure;
  if (!procedure) return null;

  const nouvelle =
    !precedente || precedente.type !== procedure.type || precedente.dateJugement !== procedure.dateJugement;
  const liquidation = procedure.type === "liquidation";
  const aArchiver = liquidation && !STATUTS_PROTEGES_LIQUIDATION.has(entreprise.statut);
  if (!nouvelle && !aArchiver) return null;

  const quand = procedure.dateJugement ? ` (jugement du ${procedure.dateJugement})` : "";
  const ou = procedure.tribunal ? ` — ${procedure.tribunal}` : "";
  let texte = `BODACC : ${procedure.nature}${quand}${ou}.`;
  if (aArchiver) texte += " Entreprise en liquidation judiciaire — dossier archivé automatiquement, aucune action requise.";
  else if (liquidation) texte += " Entreprise en liquidation judiciaire : fiche en CP conservée, à vérifier par l'agent.";
  else texte += ` Entreprise en ${LIBELLES_PROCEDURE[procedure.type]} : toujours en activité, mais prudence sur l'engagement.`;

  entreprise.commentaires = entreprise.commentaires || [];
  entreprise.commentaires.push({ id: nanoid(), date: new Date().toISOString(), auteur: "Système", texte });
  if (aArchiver) entreprise.statut = "mort";
  return aArchiver ? "archivee" : "signalee";
}

// Balayage des fiches actives au BODACC, en tâche de fond : au démarrage
// puis toutes les 6 heures (fiches non vérifiées depuis 7 jours), ou à la
// demande d'un administrateur (toutes les fiches actives).
const etatBalayageBodacc = {
  enCours: false,
  total: 0,
  traites: 0,
  archivees: [],
  signalees: 0,
  erreurs: 0,
  derniereErreur: null,
  demarre: null,
  termine: null,
};

async function balayerProceduresCollectives({ toutes = false } = {}) {
  if (etatBalayageBodacc.enCours) return false;
  const limite = Date.now() - DELAI_REVERIFICATION_BODACC_MS;
  const cibles = db.data.entreprises.filter(
    (e) => sirenDe(e) && (toutes || !e.bodaccVerifieLe || Date.parse(e.bodaccVerifieLe) < limite)
  );
  Object.assign(etatBalayageBodacc, {
    enCours: true,
    total: cibles.length,
    traites: 0,
    archivees: [],
    signalees: 0,
    erreurs: 0,
    derniereErreur: null,
    demarre: new Date().toISOString(),
    termine: null,
  });

  try {
    for (const entreprise of cibles) {
      // La fiche a pu être archivée/supprimée entre-temps.
      if (!db.data.entreprises.includes(entreprise)) continue;
      try {
        const procedure = await verifierProcedureCollective(sirenDe(entreprise));
        const resultat = appliquerProcedureCollective(entreprise, procedure);
        if (resultat === "archivee") {
          archiver(entreprise);
          etatBalayageBodacc.archivees.push({ id: entreprise.id, nom: entreprise.nom, nature: procedure.nature, dateJugement: procedure.dateJugement });
          console.log(`[bodacc] ${entreprise.nom} (${sirenDe(entreprise)}) en liquidation judiciaire — archivée.`);
        } else if (resultat === "signalee") {
          etatBalayageBodacc.signalees += 1;
        }
        await db.write();
      } catch (e) {
        etatBalayageBodacc.erreurs += 1;
        etatBalayageBodacc.derniereErreur = e.message;
        // API saturée : inutile d'insister, le prochain passage reprendra là.
        if (e.code === "BODACC_SATURE") break;
      } finally {
        etatBalayageBodacc.traites += 1;
      }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_BODACC_MS));
    }
  } finally {
    etatBalayageBodacc.enCours = false;
    etatBalayageBodacc.termine = new Date().toISOString();
    if (etatBalayageBodacc.archivees.length) {
      console.log(`[bodacc] Balayage terminé : ${etatBalayageBodacc.archivees.length} fiche(s) en liquidation archivée(s).`);
    }
  }
  return true;
}

// Lance un balayage complet de toutes les fiches actives (bouton admin).
app.post("/api/leads/verifier-liquidations", exigerAdmin, (req, res) => {
  if (etatBalayageBodacc.enCours) {
    return res.status(409).json({ error: "Une vérification BODACC est déjà en cours.", ...etatBalayageBodacc });
  }
  balayerProceduresCollectives({ toutes: true }).catch((e) => console.error("[bodacc] Échec du balayage :", e.message));
  res.status(202).json(etatBalayageBodacc);
});

app.get("/api/leads/verifier-liquidations/statut", exigerAdmin, (req, res) => {
  res.json(etatBalayageBodacc);
});

setTimeout(() => {
  balayerProceduresCollectives().catch((e) => console.error("[bodacc] Échec du balayage :", e.message));
  setInterval(() => {
    balayerProceduresCollectives().catch((e) => console.error("[bodacc] Échec du balayage :", e.message));
  }, 6 * 3600 * 1000);
}, 60_000);

// Module d'automatisation des leads par SIREN : déduplication, puis
// enrichissement + qualification automatique via le répertoire Sirene (INSEE).
// Recherche ponctuelle et personnelle (l'agent est en train de qualifier ce
// prospect) : assignée directement à qui la déclenche, admin ou agent.
//
// Import manuel = demande explicite (ex. l'entreprise a demandé à recevoir
// le mail) : aucune limite de taille, et
//  - fiche déjà dans les ARCHIVES (retirée, refus, mort…) : ressortie dans
//    le pipeline, en « Nouveau », attribuée à qui la demande ;
//  - fiche déjà suivie par un AUTRE agent : la personne qui la demande est
//    ajoutée en binôme (la fiche reste à l'agent, visible des deux).
app.post("/api/leads/siren", exigerAuth, async (req, res) => {
  // Espaces, points, espaces insécables… ignorés (SIRET copié d'un site).
  const siren = String(req.body.siren || "").replace(/\D/g, "");
  try {
    const resultat = await creerLeadDepuisSiren(siren, {
      lot: req.body.lot || null,
      assigneA: req.utilisateur.id,
      utilisateur: req.utilisateur,
    });
    const u = req.utilisateur;
    const nomU = u.prenom || u.email;
    const existante = resultat.existant ? estDejaConnu(normaliserSiren(siren)) : null;
    if (existante && !db.data.entreprises.includes(existante)) {
      const i = db.data.archives.indexOf(existante);
      if (i !== -1) db.data.archives.splice(i, 1);
      existante.statut = "nouveau";
      existante.assigneA = u.id;
      existante.assignationVue = true;
      existante.dateAssignation = new Date().toISOString();
      delete existante.retireeGrandeEntreprise;
      existante.commentaires = Array.isArray(existante.commentaires) ? existante.commentaires : [];
      existante.commentaires.unshift({
        id: nanoid(),
        date: new Date().toISOString(),
        auteur: "Système",
        texte: `📥 Ressortie des archives par ${nomU} (import manuel par SIRET) et remise en « Nouveau ».`,
      });
      db.data.entreprises.push(existante);
      await db.write();
      return res.json({ existant: true, restauree: true, archive: false, entreprise: enrichir(existante) });
    }
    if (existante && !estVisiblePar(existante, u)) {
      const agent = nomUtilisateur(existante.assigneA);
      if (!existante.binomeId) {
        existante.binomeId = u.id;
        existante.dateBinome = new Date().toISOString();
        existante.commentaires = Array.isArray(existante.commentaires) ? existante.commentaires : [];
        existante.commentaires.unshift({
          id: nanoid(),
          date: new Date().toISOString(),
          auteur: "Système",
          texte: `👥 ${nomU} a importé cette entreprise par SIRET alors qu'elle était déjà suivie${agent ? ` par ${agent}` : ""} : ajouté(e) en binôme.`,
        });
        await db.write();
        return res.json({ existant: true, binome: true, agent, archive: false, entreprise: enrichir(existante) });
      }
      return res.status(409).json({
        error: `Cette entreprise est déjà suivie par ${agent || "un autre agent"} (avec un binôme) : demandez-lui ou à un administrateur.`,
      });
    }
    res.status(resultat.existant ? 200 : 201).json(resultat);
  } catch (e) {
    const statutHttp = e.code === "SIREN_INVALIDE" ? 400 : e.code === "SIREN_INTROUVABLE" ? 404 : 502;
    res.status(statutHttp).json({ error: e.message });
  }
});

// Import d'une vague (lot) de SIREN en une fois, pour alimenter la
// prospection en continu sans surcharger le tableau de bord. Réservé aux
// administrateurs : c'est une action de constitution de pipeline, pas une
// qualification individuelle — les fiches restent non assignées (visibles
// seulement des admins) jusqu'à distribution explicite à un agent, sauf si
// `assigneA` est fourni pour assigner la vague dès l'import.
app.post("/api/leads/siren/lot", exigerAdmin, async (req, res) => {
  const sirens = Array.isArray(req.body.sirens) ? req.body.sirens : [];
  const lot = String(req.body.lot || "").trim();
  const assigneA = req.body.assigneA || null;
  if (!lot) return res.status(400).json({ error: "Le nom du lot est requis." });
  if (sirens.length === 0) return res.status(400).json({ error: "Aucun SIREN fourni." });
  if (sirens.length > 100) return res.status(400).json({ error: "100 SIREN maximum par lot (limite anti-abus de l'API publique)." });

  const resultats = [];
  for (const brut of sirens) {
    const siren = normaliserSiren(brut);
    if (!siren) continue;
    try {
      const { existant, archive, entreprise } = await creerLeadDepuisSiren(siren, { lot, assigneA, utilisateur: req.utilisateur });
      resultats.push({
        siren,
        statut: existant ? "existant" : archive ? "radiee" : "cree",
        nom: entreprise?.nom || "(déjà assigné à un autre agent)",
        // Fiche déjà connue : laquelle (et si elle est aux archives), pour
        // l'afficher avec un lien sous le résultat de l'import.
        id: entreprise?.id || null,
        archivee: Boolean(existant && archive),
        agent: existant && entreprise ? nomUtilisateur(entreprise.assigneA) : null,
      });
    } catch (e) {
      resultats.push({ siren, statut: "erreur", erreur: e.message });
    }
    // Petite pause polie entre deux appels à l'API publique Sirene.
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  res.status(201).json({ lot, resultats });
});

// Enrichissement automatique du téléphone via Claude/Anthropic (recherche
// web), pour les fiches fraîchement créées par un import par secteur : l'API
// Sirene ne fournit aucun contact, ce qui laisse jusqu'ici les fiches
// inexploitables au Power Dialer tant qu'un agent ne les complète pas à la
// main. Lancé APRÈS l'envoi de la réponse HTTP (voir
// /api/leads/secteur/importer), sans attendre sa fin : un lot de 100 SIREN à
// raison de plusieurs secondes par appel IA dépasserait largement les délais
// des proxys si on bloquait la requête d'import dessus. Meilleur effort
// volontairement silencieux côté résultat d'import : une fiche non enrichie
// (échec IA, rien trouvé) reste simplement à compléter manuellement comme
// avant cette fonctionnalité — pas d'écriture de numéro halluciné,
// rechercherContactAlternatif renvoie déjà null plutôt qu'inventer une valeur.
//
// Espacement des appels : Anthropic applique des limites de débit selon le
// palier de compte — ce délai réduit la fréquence des appels pour rester
// large en dessous, le retry/backoff dédié dans rechercheContact.js absorbant
// déjà les 429 isolés.
const DELAI_ENTRE_APPELS_IA_MS = Number(process.env.ANTHROPIC_ENRICHISSEMENT_DELAI_MS) || 1000;
// Au-delà de ce nombre d'échecs consécutifs, on arrête le lot plutôt que de
// continuer à égrener silencieusement des échecs : ça sent l'erreur de
// configuration (clé/modèle Anthropic invalide, crédit épuisé) plutôt qu'un
// raté ponctuel sur une fiche — mieux vaut le signaler clairement que de
// laisser tourner un lot de 100 fiches pour zéro résultat.
const ECHECS_CONSECUTIFS_MAX = 5;

// Dépenses IA : seuls les administrateurs déclenchent des appels à Claude
// (routes IA en exigerAdmin) ; les recherches automatiques ne portent que sur
// les nouvelles fiches (imports, fiches générées depuis Sirene). Les
// recherches automatiques liées à l'activité des agents (ouverture du tableau
// de bord, attribution, distribution) sont coupées.
const RECHERCHE_IA_DECLENCHEE_PAR_LES_AGENTS = false;

// Corps JSON d'une erreur IA renvoyée au frontend : `lienRecharge` (crédit
// Anthropic épuisé, voir rechercheContact.js) déclenche côté client le
// bandeau "Recharger les crédits".
function corpsErreurIa(e) {
  return { error: e.message, code: e.code, ...(e.lienRecharge ? { lienRecharge: e.lienRecharge } : {}) };
}

// File des enrichissements déclenchés par /api/leads/secteur/importer : un
// seul tourne à la fois (voir la note à l'appel).
let fileEnrichissementImport = Promise.resolve();

// Trace, sur la fiche, la dernière recherche IA de téléphone — pour que
// l'enrichissement en lot ne repasse pas indéfiniment sur les mêmes fiches
// introuvables (voir estDejaTenteeSansSucces) et se concentre sur les
// nouvelles.
// Incrémenté quand la méthode de recherche change nettement : les fiches
// marquées "introuvables" par une version précédente sont alors retentées.
const VERSION_RECHERCHE_TELEPHONE = 2;

function marquerRechercheTelephone(entreprise, resultat, erreur = null) {
  const precedente = entreprise.rechercheTelephoneIA || {};
  entreprise.rechercheTelephoneIA = {
    date: new Date().toISOString(),
    resultat,
    version: VERSION_RECHERCHE_TELEPHONE,
    erreurs: resultat === "erreur" ? (precedente.erreurs || 0) + 1 : 0,
    ...(erreur ? { derniereErreur: erreur } : {}),
  };
}

// ---- Statuts "prospection par mail" (PDN, Anglais) ----
// Posés À LA MAIN par l'agent — PDN après une recherche Google infructueuse
// (pas de numéro trouvé), Anglais pour une entreprise anglophone qu'on ne
// démarche pas par téléphone. Dans les deux cas, la fiche n'est plus
// prospectable au téléphone, elle se travaille par mail : l'e-mail est
// cherché aussitôt (recherche IA en tâche de fond) si la fiche n'en a pas
// déjà un. Une seule recherche par fiche.
const STATUTS_PROSPECTION_MAIL = {
  pdn: {
    label: "PDN",
    question:
      "Aucun numéro de téléphone n'a été trouvé pour cette entreprise. Trouve l'adresse e-mail la plus utile pour la " +
      "prospecter : idéalement celle du ou de la DRH / responsable RH / recrutement / référent handicap, sinon l'adresse " +
      "RH ou recrutement générique, sinon l'adresse de contact générale. Uniquement une adresse réellement publiée.",
  },
  anglais: {
    label: "Anglais",
    question:
      "Cette entreprise est anglophone (siège ou équipe RH ne parlant pas français) et se prospecte par e-mail, pas par " +
      "téléphone. Trouve l'adresse e-mail la plus utile pour la contacter : idéalement celle du/de la HR manager / " +
      "recruiter / disability officer, sinon l'adresse RH ou recrutement générique, sinon l'adresse de contact générale. " +
      "Uniquement une adresse réellement publiée.",
  },
};

function aUnNumeroUtilisable(entreprise) {
  const contact = entreprise.contact || {};
  const principal = String(contact.telephone || "").replace(/\D/g, "").length >= 9 && !contact.telephoneInvalide;
  return principal || (contact.telephonesAlternatifs || []).length > 0;
}

// Fiches dont la recherche d'e-mail tourne (mémoire du processus) : un
// "en_cours" persisté par un serveur redémarré en pleine recherche n'est
// donc jamais pris pour une recherche active.
const recherchesEmailAutoEnCours = new Set();

function rechercheEmailAutoEnCours(entreprise) {
  return recherchesEmailAutoEnCours.has(entreprise.id);
}

// Lancée sans attendre par les routes de changement de statut : la
// recherche IA prend 30 s à 2 min. L'interface interroge la fiche tant que
// `rechercheEmailAuto.resultat` vaut "en_cours".
async function rechercherEmailAuto(entreprise, auteur, statut) {
  const config = STATUTS_PROSPECTION_MAIL[statut];
  if (!config) return;
  if (recherchesEmailAutoEnCours.has(entreprise.id)) return;
  const contact = (entreprise.contact ||= {});
  const maintenant = () => new Date().toISOString();
  const noter = (texte) => {
    entreprise.commentaires = Array.isArray(entreprise.commentaires) ? entreprise.commentaires : [];
    entreprise.commentaires.unshift({ id: nanoid(), date: maintenant(), auteur: "Assistant IA", texte });
  };

  if (contact.email) {
    entreprise.rechercheEmailAuto = { date: maintenant(), resultat: "deja_connu" };
    return;
  }
  if (
    entreprise.rechercheEmailAuto &&
    entreprise.rechercheEmailAuto.resultat !== "erreur" &&
    entreprise.rechercheEmailAuto.resultat !== "en_cours"
  ) {
    return; // déjà cherché une fois sans succès : pas de dépense répétée
  }
  if (!estRechercheIaConfiguree()) {
    noter(`Fiche passée en ${config.label} par ${auteur} — recherche d'e-mail automatique indisponible (IA non configurée) : à compléter à la main.`);
    return;
  }

  recherchesEmailAutoEnCours.add(entreprise.id);
  entreprise.rechercheEmailAuto = { date: maintenant(), resultat: "en_cours" };
  try {
    const reponse = await poserQuestionContact(entreprise, config.question);
    const fiche = findEntreprise(entreprise.id) || entreprise;
    if (reponse.contact?.nom) appliquerContactRhIa(fiche, reponse);
    const email = nettoieEmail(reponse.contact?.email);
    if (email) ajouterEmailFiche(fiche.contact, email, `Trouvé par l'IA (recherche e-mail ${config.label})`);
    fiche.rechercheEmailAuto = { date: maintenant(), resultat: fiche.contact.email ? "trouve" : "introuvable" };
    if (!fiche.contact.email) {
      noter(`Fiche passée en ${config.label} par ${auteur} — aucune adresse e-mail publiée trouvée : à compléter à la main.`);
    } else if (!reponse.contact?.nom) {
      noter(`Fiche passée en ${config.label} par ${auteur} — e-mail trouvé : ${fiche.contact.email}. Prospection par mail.`);
    }
  } catch (e) {
    console.error(`[ia] Échec de la recherche d'e-mail ${config.label} pour ${entreprise.nom} :`, e.message);
    entreprise.rechercheEmailAuto = { date: maintenant(), resultat: "erreur", erreur: e.message };
    noter(`Recherche d'e-mail (${config.label}) en échec : ${e.message}`);
  } finally {
    recherchesEmailAutoEnCours.delete(entreprise.id);
    await db.write().catch(() => {});
  }
}

const EMAIL_VALIDE_NRP = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Relance NRP auto-envoyée (modèle OETH "relance_nrp", voir modelesMails.js)
// dès qu'une fiche passe en NRP 1, UNIQUEMENT si une adresse mail est déjà
// connue sur la fiche — jamais de recherche d'adresse ici, demande du
// fondateur (2026-11-09) : ne pas deviner, utiliser ce que l'agent a déjà.
// Pas encore pour CEE : aucun modèle équivalent (MODELES_PAR_DEFAUT_CEE
// toujours vide, voir modelesMails.js). Un seul envoi par fiche
// (`relanceNrpEnvoyee`) pour ne pas la répéter à chaque cycle
// NRP → recyclage → NRP (voir recyclageNrp.js).
async function envoyerRelanceNrpAuto(entreprise, utilisateur) {
  if (espaceDe(entreprise) !== "oeth" || entreprise.relanceNrpEnvoyee) return;
  const email = String(entreprise.contact?.email || "").trim();
  if (!EMAIL_VALIDE_NRP.test(email) || estDesinscrit(email)) return;
  const { modeles } = getModelesMails("oeth", db.data.contenusEditables?.modelesMails);
  const modele = modeles.find((m) => m.cle === "relance_nrp");
  if (!modele) return;

  const objet = remplirTexte(modele.objet, entreprise);
  const corps = remplirTexte(modele.corps, entreprise);
  const mailEnvoi = mailDeFiche(entreprise);
  const rendezVous = lienRendezVousClient(entreprise);
  const dossier = lienFicheClient(entreprise);
  const html = genererEmailOfficielHtml({
    entreprise,
    corps,
    poleInfo: { email: adresseMailPole(mailEnvoi), telephone: telephonePole() },
    lienRendezVous: rendezVous.url,
    lienDossier: dossier.url,
  });
  const fromName = determinerCollecteur(entreprise) === "FIPHFP" ? "Pôle FIPHFP" : "Pôle OETH / AGEFIPH";

  await envoyerMail({
    to: email,
    subject: objet,
    text:
      `${corps}\n\nCalculer ma contribution et mettre à jour mon dossier OETH : ${dossier.url}` +
      `\nVous préférez en parler de vive voix ? Choisir un créneau avec un conseiller : ${rendezVous.url}`,
    html,
    fromName,
    listeDiffusion: true,
    mailEquipe: mailEnvoi,
  });

  entreprise.relanceNrpEnvoyee = true;
  const date = new Date().toISOString();
  entreprise.emails = entreprise.emails || [];
  entreprise.emails.unshift({ id: nanoid(), direction: "envoye", de: adresseMailPole(mailEnvoi), a: email, objet, corps, date, lu: true });
  entreprise.commentaires = Array.isArray(entreprise.commentaires) ? entreprise.commentaires : [];
  entreprise.commentaires.unshift({
    id: nanoid(),
    date,
    auteur: "Système",
    texte: `📨 Relance NRP envoyée automatiquement à ${email} (fiche mise en NRP par ${utilisateur.prenom || utilisateur.email}).`,
  });
  await db.write();
}

// Appelée après un changement de statut : passage en PDN/Anglais → recherche
// e-mail ; passage en NRP 1 (avec mail connu) → relance automatique.
function apresPassageStatut(entreprise, ancienStatut, utilisateur) {
  if (entreprise.statut === ancienStatut) return;
  if (STATUTS_PROSPECTION_MAIL[entreprise.statut]) {
    rechercherEmailAuto(entreprise, utilisateur.prenom || utilisateur.email, entreprise.statut).catch((e) =>
      console.error("[ia] Recherche e-mail automatique :", e.message)
    );
  }
  if (entreprise.statut === "nrp") {
    envoyerRelanceNrpAuto(entreprise, utilisateur).catch((e) => console.error("[nrp] Relance automatique :", e.message));
  }
}

// Une fiche est ignorée par le lot si Claude n'a rien trouvé, ou si la
// recherche a échoué au moins ERREURS_AVANT_ABANDON fois (une seule erreur
// peut être passagère : panne, limite de débit, clé mal configurée).
const ERREURS_AVANT_ABANDON = 2;
function estDejaTenteeSansSucces(entreprise) {
  const r = entreprise.rechercheTelephoneIA;
  if (!r || (r.version || 1) < VERSION_RECHERCHE_TELEPHONE) return false;
  return r.resultat === "introuvable" || (r.resultat === "erreur" && r.erreurs >= ERREURS_AVANT_ABANDON);
}

// Écrit sur la fiche ce que la recherche IA a trouvé : le 1er numéro devient
// le numéro principal, les suivants vont dans les numéros alternatifs (même
// format que GestionTelephones.jsx), et le contact RH devient le contact
// principal s'il n'y en a pas encore, sinon un contact alternatif.
// Ajoute une adresse e-mail à la fiche si elle n'y est pas déjà : adresse
// principale s'il n'y en a pas, sinon adresse secondaire avec une note.
function ajouterEmailFiche(contact, email, note) {
  if (!email) return false;
  const connues = [contact.email, ...(contact.emailsAlternatifs || []).map((e) => e.email)]
    .filter(Boolean)
    .map((e) => e.toLowerCase());
  if (connues.includes(email.toLowerCase())) return false;
  if (!contact.email) {
    contact.email = email;
    contact.emailNote = note || "";
  } else {
    contact.emailsAlternatifs = [
      ...(contact.emailsAlternatifs || []),
      { id: nanoid(), email, note, dateAjout: new Date().toISOString() },
    ];
  }
  return true;
}

// Étiquette de provenance réelle (voir rechercheContact.js, champ `outil`) :
// l'étape 0 (annuaireAdministration.js) n'est pas de l'IA — un numéro trouvé
// dans l'annuaire officiel de l'administration ne doit jamais être présenté
// à l'agent comme "trouvé par l'IA".
function libelleOutilRecherche(resultat) {
  return resultat.outil === "annuaire_administration" ? "l'annuaire officiel de l'administration" : "l'IA";
}

function appliquerResultatRechercheIA(entreprise, resultat) {
  const contact = entreprise.contact;
  const maintenant = new Date().toISOString();
  const outil = libelleOutilRecherche(resultat);
  const [principal, ...autres] = resultat.telephones;
  contact.telephone = principal.numero;
  contact.telephoneInvalide = false;

  const connus = new Set(
    [contact.telephone, ...(contact.telephonesAlternatifs || []).map((t) => t.numero)].map((n) => String(n).replace(/\D/g, ""))
  );
  const nouveaux = autres
    .filter((t) => !connus.has(t.numero.replace(/\D/g, "")))
    .map((t) => ({ id: nanoid(), numero: t.numero, note: `Trouvé par ${outil}${t.libelle ? ` — ${t.libelle}` : ""}`, dateAjout: maintenant }));
  if (nouveaux.length) contact.telephonesAlternatifs = [...(contact.telephonesAlternatifs || []), ...nouveaux];

  const rh = resultat.contactRH;
  if (rh) {
    const sansNom = !contact.nom || contact.nom === "-";
    const dejaConnu = [contact.nom, ...(contact.contactsAlternatifs || []).map((c) => c.nom)].some(
      (n) => n && n.toLowerCase() === rh.nom.toLowerCase()
    );
    if (sansNom) {
      contact.nom = rh.nom;
      contact.fonction = rh.fonction || "-";
    } else if (!dejaConnu) {
      contact.contactsAlternatifs = [
        ...(contact.contactsAlternatifs || []),
        { id: nanoid(), nom: rh.nom, fonction: rh.fonction || "", dateAjout: maintenant },
      ];
    }
    // Contact RH déjà trouvé : pas besoin de la recherche RH à l'ouverture.
    entreprise.rechercheContactRH = { date: maintenant, resultat: "trouve" };
  }
  // E-mails RH publiés : celui de la personne, ou l'adresse RH/recrutement.
  if (rh?.email) ajouterEmailFiche(contact, rh.email, `RH — ${rh.nom} (trouvé par ${outil})`);
  if (resultat.emailRH) ajouterEmailFiche(contact, resultat.emailRH, `Adresse RH / recrutement (trouvée par ${outil})`);
  if (resultat.emailGeneral) ajouterEmailFiche(contact, resultat.emailGeneral, `Adresse de contact (trouvée par ${outil})`);

  const lignes = resultat.telephones.map(
    (t, i) => `n°${i + 1} ${t.numero}${t.libelle ? ` (${t.libelle})` : ""}${t.source ? ` — ${t.source}` : ""}`
  );
  if (rh) lignes.push(`contact : ${rh.nom}${rh.fonction ? `, ${rh.fonction}` : ""}${rh.email ? ` (${rh.email})` : ""}${rh.source ? ` — ${rh.source}` : ""}`);
  if (resultat.emailRH && resultat.emailRH !== rh?.email) lignes.push(`e-mail RH : ${resultat.emailRH}`);
  entreprise.commentaires.unshift({
    id: nanoid(),
    date: maintenant,
    auteur: resultat.outil === "annuaire_administration" ? "Annuaire de l'administration" : "Assistant IA",
    texte: `Trouvé automatiquement via ${outil} (confiance ${resultat.confiance}) : ${lignes.join(" ; ")}. À vérifier au premier appel.`,
  });
}

// Recherche automatique du contact RH à l'ouverture d'une fiche qui n'a pas
// encore de nom de contact (voir EntrepriseDetail.jsx) : même assistant que
// "Qui contacter pour les RH ?", résultat enregistré directement sur la fiche
// (nom + fonction en contact principal, e-mail et ligne directe s'ils sont
// publiés). Une seule tentative par fiche (rechercheContactRH), jamais deux
// recherches simultanées sur la même fiche.
const QUESTION_CONTACT_RH =
  "Qui est le ou la DRH, responsable des ressources humaines, chargé(e) de recrutement ou référent handicap de " +
  "cette entreprise (idéalement pour cet établissement) ? Donne son nom, sa fonction, et son e-mail professionnel " +
  "et sa ligne directe uniquement s'ils sont publiés.";
const recherchesContactRhEnCours = new Set();

function appliquerContactRhIa(entreprise, resultat) {
  const c = resultat.contact;
  if (!c?.nom) return false;
  const contact = entreprise.contact || (entreprise.contact = {});
  const maintenant = new Date().toISOString();
  const sansNom = !contact.nom || contact.nom === "-";
  const dejaConnu = [contact.nom, ...(contact.contactsAlternatifs || []).map((x) => x.nom)].some(
    (n) => n && n.toLowerCase() === c.nom.toLowerCase()
  );
  if (sansNom) {
    contact.nom = c.nom;
    contact.fonction = c.role || "-";
  } else if (!dejaConnu) {
    contact.contactsAlternatifs = [
      ...(contact.contactsAlternatifs || []),
      { id: nanoid(), nom: c.nom, fonction: c.role || "", dateAjout: maintenant },
    ];
  }
  const email = nettoieEmail(c.email);
  if (email) ajouterEmailFiche(contact, email, `RH — ${c.nom} (trouvé par l'IA)`);
  const direct = c.telephone && estNumeroTelephone(String(c.telephone).trim()) ? String(c.telephone).trim() : null;
  if (direct) {
    const chiffres = direct.replace(/\D/g, "");
    const connus = [contact.telephone, ...(contact.telephonesAlternatifs || []).map((t) => t.numero)]
      .filter(Boolean)
      .map((n) => String(n).replace(/\D/g, ""));
    if (!connus.includes(chiffres)) {
      contact.telephonesAlternatifs = [
        ...(contact.telephonesAlternatifs || []),
        { id: nanoid(), numero: direct, note: `Ligne directe RH — ${c.nom} (IA)`, dateAjout: maintenant },
      ];
    }
  }
  entreprise.commentaires = Array.isArray(entreprise.commentaires) ? entreprise.commentaires : [];
  entreprise.commentaires.unshift({
    id: nanoid(),
    date: maintenant,
    auteur: "Assistant IA",
    texte:
      `Contact RH trouvé automatiquement (confiance ${resultat.confiance}) : ${c.nom}${c.role ? `, ${c.role}` : ""}` +
      `${email ? ` — ${email}` : ""}${direct ? ` — ligne directe ${direct}` : ""}` +
      `${resultat.source ? ` — source : ${resultat.source}` : ""}. À vérifier au premier appel.`,
  });
  return true;
}

app.post("/api/entreprises/:id/contact-rh-auto", exigerAdmin, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  const aDejaUnNom = entreprise.contact?.nom && entreprise.contact.nom !== "-";
  if (aDejaUnNom || entreprise.rechercheContactRH || recherchesContactRhEnCours.has(entreprise.id) || !estRechercheIaConfiguree()) {
    return res.json({ lance: false, entreprise: enrichir(entreprise) });
  }
  recherchesContactRhEnCours.add(entreprise.id);
  try {
    const resultat = await poserQuestionContact(entreprise, QUESTION_CONTACT_RH);
    const trouve = appliquerContactRhIa(entreprise, resultat);
    entreprise.rechercheContactRH = { date: new Date().toISOString(), resultat: trouve ? "trouve" : "introuvable" };
    await db.write();
    res.json({ lance: true, trouve, contact: resultat.contact, entreprise: enrichir(entreprise) });
  } catch (e) {
    // Échec passager (surcharge, crédit…) : pas de marque, nouvel essai à la
    // prochaine ouverture de la fiche.
    console.error(`[ia] Échec de la recherche du contact RH pour ${entreprise.nom} :`, JSON.stringify(detailErreurIa(e)));
    const statutHttp = e.code === "IA_NON_CONFIGUREE" ? 503 : e.code === "TIMEOUT_MANUEL" ? 504 : 502;
    res.status(statutHttp).json(corpsErreurIa(e));
  } finally {
    recherchesContactRhEnCours.delete(entreprise.id);
  }
});

async function enrichirTelephonesViaIA(entreprises, { onProgres } = {}) {
  let echecsConsecutifs = 0;
  let interrompu = null;
  let lienRecharge = null;
  for (const entreprise of entreprises) {
    let trouve = false;
    let erreurMessage = null;
    let erreurCredits = null;
    try {
      const resultat = await rechercherContactAlternatif(entreprise);
      marquerRechercheTelephone(entreprise, resultat.telephone ? "trouve" : "introuvable");
      if (resultat.telephone) {
        appliquerResultatRechercheIA(entreprise, resultat);
        trouve = true;
      }
      await db.write();
      echecsConsecutifs = 0;
    } catch (e) {
      erreurMessage = e.message;
      echecsConsecutifs += 1;
      if (e.code === "CREDITS_IA_EPUISES") erreurCredits = e;
      // Pas de trace si l'IA n'est pas configurée ou le crédit épuisé : ce
      // n'est pas la fiche qui pose problème (elle sera retentée ensuite).
      if (e.code !== "IA_NON_CONFIGUREE" && e.code !== "CREDITS_IA_EPUISES") {
        marquerRechercheTelephone(entreprise, "erreur", e.message);
        await db.write().catch(() => {});
      }
      console.error(
        `[ia] Échec de recherche automatique de téléphone pour ${entreprise.nom} :`,
        JSON.stringify(detailErreurIa(e))
      );
    }
    onProgres?.({ trouve, erreur: erreurMessage });

    // Crédit épuisé : inutile de continuer, chaque fiche suivante
    // échouerait de la même façon.
    if (erreurCredits) {
      interrompu = `${erreurCredits.message} Rechargez le compte puis relancez l'enrichissement.`;
      lienRecharge = erreurCredits.lienRecharge;
      console.error(`[ia] Enrichissement en lot interrompu : ${interrompu}`);
      break;
    }

    if (echecsConsecutifs >= ECHECS_CONSECUTIFS_MAX) {
      interrompu = /Délai de recherche IA dépassé/.test(erreurMessage)
        ? `Interrompu après ${echecsConsecutifs} recherches trop lentes d'affilée (${erreurMessage}) — essayez un modèle plus rapide dans ANTHROPIC_MODEL (claude-sonnet-5 conseillé).`
        : `Interrompu après ${echecsConsecutifs} échecs consécutifs (dernière erreur : ${erreurMessage}) — vérifiez la configuration Anthropic (ANTHROPIC_API_KEY / ANTHROPIC_MODEL) ou le crédit disponible.`;
      console.error(`[ia] Enrichissement en lot interrompu : ${interrompu}`);
      break;
    }

    await new Promise((resolve) => setTimeout(resolve, DELAI_ENTRE_APPELS_IA_MS));
  }
  return { interrompu, lienRecharge };
}

// État du dernier/actuel enrichissement téléphone en lot, par utilisateur
// (voir /api/leads/enrichir-telephones ci-dessous) — mémoire process
// uniquement, pas persisté en base : sert seulement à bloquer un double
// lancement et à exposer une progression au frontend (polling de /statut).
const ETAT_ENRICHISSEMENT_VIDE = {
  enCours: false,
  enAttente: false,
  total: 0,
  traites: 0,
  trouves: 0,
  erreurs: 0,
  derniereErreur: null,
  interrompu: null,
  demarre: null,
  termine: null,
};
const etatsEnrichissement = new Map();
// Fiches déjà programmées dans un lot (en file ou en cours) : un admin et un
// agent qui lancent en même temps ne font jamais chercher deux fois la même.
const fichesEnEnrichissement = new Set();
// Un agent ne lance la recherche que sur ses propres fiches, par paquets
// raisonnables : chaque fiche consomme des crédits Claude.
const MAX_FICHES_ENRICHISSEMENT_AGENT = 30;

function etatEnrichissement(utilisateurId) {
  return etatsEnrichissement.get(utilisateurId) || ETAT_ENRICHISSEMENT_VIDE;
}

// Périmètre de recherche : tout le pipeline pour un admin, ses propres
// fiches pour un agent.
function fichesSansTelephone(utilisateur) {
  // Scopé à l'espace affiché (voir espaceCourant/espaces.js) : sans ce
  // filtre, un admin lançait l'enrichissement téléphone (appels IA facturés,
  // voir estRechercheIaConfiguree) sur TOUTES les fiches de TOUS les
  // espaces, même en consultant l'espace CEE.
  const espace = espaceCourant();
  return db.data.entreprises.filter(
    (e) => espaceDe(e) === espace && !e.contact?.telephone && (estAdmin(utilisateur) || e.assigneA === utilisateur.id)
  );
}

// Enrichit en lot les fiches déjà présentes dans le CRM (actives, hors
// archives) qui n'ont toujours aucun numéro de téléphone — typiquement des
// leads importés par secteur avant l'ajout de la recherche automatique à
// l'import (voir /api/leads/secteur/importer), ou dont la recherche
// automatique n'a rien trouvé à l'époque. Action explicite (bouton) plutôt
// qu'automatique : chaque fiche déclenche des appels IA facturés. Un admin
// couvre tout le pipeline ; un agent, ses propres fiches (30 au plus par
// lancement). Tous les lots passent par la même file que l'enrichissement à
// l'import : un seul à la fois, jamais de rafale de requêtes vers Anthropic.
app.post("/api/leads/enrichir-telephones", exigerAdmin, async (req, res) => {
  const utilisateur = req.utilisateur;
  if (!estRechercheContactIaConfiguree()) {
    return res.status(503).json({ error: "Recherche IA non configurée (renseignez ANTHROPIC_API_KEY ou GEMINI_API_KEY)." });
  }
  const precedent = etatEnrichissement(utilisateur.id);
  if (precedent.enCours) {
    return res.status(409).json({ error: "Un enrichissement est déjà en cours.", ...precedent });
  }

  // Par défaut, seules les fiches jamais cherchées (ou en échec passager)
  // sont traitées, les plus récentes d'abord ; `inclureDejaTentees` relance
  // aussi celles où Claude n'avait rien trouvé.
  const inclureDejaTentees = req.body?.inclureDejaTentees === true;
  let cibles = fichesSansTelephone(utilisateur)
    .filter((e) => !fichesEnEnrichissement.has(e.id) && (inclureDejaTentees || !estDejaTenteeSansSucces(e)))
    .reverse();
  if (!estAdmin(utilisateur)) cibles = cibles.slice(0, MAX_FICHES_ENRICHISSEMENT_AGENT);
  if (cibles.length === 0) {
    return res.json({
      ...precedent,
      total: 0,
      message: "Aucune nouvelle fiche à enrichir : toutes les fiches sans numéro ont déjà été recherchées (ou sont en cours).",
    });
  }

  const etat = { ...ETAT_ENRICHISSEMENT_VIDE, enCours: true, enAttente: true, total: cibles.length, demarre: new Date().toISOString(), lotsEnCours: 1 };
  etatsEnrichissement.set(utilisateur.id, etat);
  for (const e of cibles) fichesEnEnrichissement.add(e.id);
  res.status(202).json(etat);

  fileEnrichissementImport = fileEnrichissementImport
    .then(() => {
      etat.enAttente = false;
      return enrichirTelephonesViaIA(cibles, {
        onProgres: ({ trouve, erreur }) => {
          etat.traites += 1;
          if (trouve) etat.trouves += 1;
          if (erreur) {
            etat.erreurs += 1;
            etat.derniereErreur = erreur;
          }
        },
      });
    })
    .then((resultat) => {
      if (resultat?.interrompu) etat.interrompu = resultat.interrompu;
      if (resultat?.lienRecharge) etat.lienRecharge = resultat.lienRecharge;
    })
    .catch((e) => console.error("[ia] Échec de l'enrichissement en lot :", e.message))
    .finally(() => {
      for (const e of cibles) fichesEnEnrichissement.delete(e.id);
      etat.lotsEnCours -= 1;
      if (etat.lotsEnCours <= 0) {
        etat.enCours = false;
        etat.enAttente = false;
        etat.termine = new Date().toISOString();
      }
    });
});

// Suivi de progression de l'enrichissement en lot ci-dessus — le frontend
// interroge cette route toutes les quelques secondes pendant qu'un
// enrichissement tourne, pour afficher une barre de progression. Compteurs
// calculés sur le périmètre de l'utilisateur (tout le pipeline pour un
// admin, ses fiches pour un agent).
app.get("/api/leads/enrichir-telephones/statut", exigerAuth, (req, res) => {
  rechercheAutomatiqueAgent(req.utilisateur);
  const sansTelephone = fichesSansTelephone(req.utilisateur);
  const dejaTentees = sansTelephone.filter(estDejaTenteeSansSucces).length;
  res.json({
    ...etatEnrichissement(req.utilisateur.id),
    aTraiter: sansTelephone.length - dejaTentees,
    dejaTentees,
    maxParLancement: estAdmin(req.utilisateur) ? null : MAX_FICHES_ENRICHISSEMENT_AGENT,
  });
});

// Génération d'une vague de prospects par secteur : recherche de candidats
// RÉELS dans le répertoire Sirene (INSEE), filtrés par code NAF (précis —
// voir la note dans insee.js sur pourquoi une recherche par mots-clés a été
// écartée) — délibérément PAS de génération par un modèle de langage ici :
// un LLM invente des identifiants d'entreprise à l'échelle (SIREN,
// adresses...) au lieu de les retrouver, ce qui pollue le CRM de leads
// fictifs utilisés ensuite pour de vrais appels commerciaux. Étape de
// PRÉVISUALISATION seulement : rien n'est créé en base, voir
// /api/leads/secteur/importer.
app.post("/api/leads/secteur/rechercher", exigerAdmin, async (req, res) => {
  const cle = String(req.body.categorie || "");
  const categorie = CATEGORIES[cle];
  if (!categorie) return res.status(400).json({ error: "Catégorie inconnue." });

  // Territoire (métropole, La Réunion, Guadeloupe…) : un département
  // d'outre-mer sert de filtre Sirene ; on ne garde ensuite que les
  // entreprises dont le SIÈGE est dans le territoire (Sirene retient aussi
  // celles qui y ont un simple établissement), d'où une recherche plus large.
  const territoire = territoireValide(req.body.territoire) ? req.body.territoire : null;
  const departement = req.body.departement
    ? String(req.body.departement).trim()
    : territoire && territoire !== "metropole"
      ? territoire
      : null;
  const limite = Math.min(Number(req.body.limite) || 100, 300);
  const taille = tailleEffectif(req.body.taille) || tailleEffectif("20+");

  try {
    const candidats = (
      await rechercherEntreprisesParSecteur(
        { nafCodes: categorie.nafCodes, estAdministration: categorie.estAdministration },
        { departement, limite: territoire ? Math.min(limite * 3, 300) : limite, tranches: taille.tranches }
      )
    )
      .filter((c) => !territoire || territoireDe(c.codePostal) === territoire)
      .slice(0, limite);
    const connus = new Set([...db.data.entreprises, ...db.data.archives].map(sirenDe));
    const nouveaux = candidats.filter((c) => !connus.has(c.siren));
    res.json({ categorie: cle, categorieLabel: categorie.label, tailleLabel: taille.label, total: nouveaux.length, entreprises: nouveaux });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// Importe la vague prévisualisée ci-dessus (liste de SIREN déjà filtrée côté
// frontend) et assigne directement la catégorie choisie à chaque fiche créée
// (categorieForcee) — même limite anti-abus que l'import manuel par lot.
// Réservé aux administrateurs (constitution de pipeline, pas qualification
// individuelle) ; `assigneA` optionnel pour distribuer la vague dès l'import.
app.post("/api/leads/secteur/importer", exigerAdmin, async (req, res) => {
  const cle = String(req.body.categorie || "");
  const categorie = CATEGORIES[cle];
  if (!categorie) return res.status(400).json({ error: "Catégorie inconnue." });

  const sirens = Array.isArray(req.body.sirens) ? req.body.sirens : [];
  const lot = String(req.body.lot || "").trim();
  const assigneA = req.body.assigneA || null;
  if (!lot) return res.status(400).json({ error: "Le nom du lot est requis." });
  if (sirens.length === 0) return res.status(400).json({ error: "Aucun SIREN fourni." });
  if (sirens.length > 100) {
    return res.status(400).json({ error: "100 SIREN maximum par vague (limite anti-abus de l'API publique)." });
  }

  // rechercheTelephoneIA : option activée par défaut (voir ImportLot.jsx) —
  // l'agent peut la décocher pour un import purement Sirene, plus rapide.
  const rechercheTelephoneIA = req.body.rechercheTelephoneIA !== false;

  const resultats = [];
  const creeesPourIa = [];
  for (const brut of sirens) {
    const siren = normaliserSiren(brut);
    if (!siren) continue;
    try {
      const { existant, archive, entreprise } = await creerLeadDepuisSiren(siren, {
        lot,
        categorieForcee: cle,
        assigneA,
        utilisateur: req.utilisateur,
      });
      resultats.push({
        siren,
        statut: existant ? "existant" : archive ? "radiee" : "cree",
        nom: entreprise?.nom || "(déjà assigné à un autre agent)",
        // Fiche déjà connue : laquelle (et si elle est aux archives), pour
        // l'afficher avec un lien sous le résultat de l'import.
        id: entreprise?.id || null,
        archivee: Boolean(existant && archive),
        agent: existant && entreprise ? nomUtilisateur(entreprise.assigneA) : null,
      });
      if (!existant && !archive && entreprise) creeesPourIa.push(entreprise);
    } catch (e) {
      resultats.push({ siren, statut: "erreur", erreur: e.message });
    }
    // Petite pause polie entre deux appels à l'API publique Sirene.
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  const enrichissementTelephoneIA = rechercheTelephoneIA && estRechercheContactIaConfiguree() && creeesPourIa.length > 0;
  res.status(201).json({ lot, categorie: cle, resultats, enrichissementTelephoneIA });

  // Volontairement après res.json ci-dessus et sans await : voir
  // enrichirTelephonesViaIA pour le détail (ne doit pas bloquer la réponse).
  // Mis en file : le frontend importe une vague en plusieurs petits appels,
  // lancer un enrichissement parallèle par appel multiplierait les requêtes
  // simultanées vers Anthropic (limites de débit).
  if (enrichissementTelephoneIA) {
    fileEnrichissementImport = fileEnrichissementImport
      .then(() => enrichirTelephonesViaIA(creeesPourIa))
      .catch((e) => console.error("[ia] Échec de l'enrichissement téléphone en lot :", e.message));
  }
});

// Demande de leads en libre-service par un agent : évite qu'un agent reste
// sans fiches quand aucun manager n'est disponible pour lui en assigner.
// 1) on lui attribue des fiches existantes non assignées du secteur choisi ;
// 2) s'il en manque, on génère le complément depuis Sirene (mêmes critères
//    que la vague par secteur, entreprises de 20 salariés et plus), en
//    arrière-plan — plusieurs dizaines de secondes, trop long pour bloquer
//    la requête HTTP (voir les 502 rencontrés sur les imports longs).
// Garde-fou : pas de nouvelle demande tant que l'agent a encore
// SEUIL_NOUVEAUX_DEMANDE fiches "nouveau" jamais traitées.
// Nombre de fiches demandées, au choix de l'agent : 50, 100 ou 150. Les
// nouvelles fiches générées (recherche Claude des numéros, payante) sont
// plafonnées par demande ; le reste vient des fiches existantes et des NRP.
const NOMBRES_DEMANDE_LEADS = [50, 100, 150];
const TAILLE_DEMANDE_LEADS = NOMBRES_DEMANDE_LEADS[0];
const MAX_GENERATION_DEMANDE = 50;
// Nouvelle demande possible tant qu'il reste moins de 50 fiches « Nouveau »
// (avant : 10 — trop bloquant avec les NRP remis en Nouveau chaque jour).
const SEUIL_NOUVEAUX_DEMANDE = 50;
// Fiches NRP sans nouvelle tentative depuis ce délai : recyclées avant
// toute génération de nouvelles fiches (voir traiterDemandeLeads). NRP 2
// (l'accueil a décroché, les RH non) : 48 h ; NRP 1 : 24 h.
const DELAI_RECYCLAGE_NRP_HEURES = { nrp: 24, nrp2: 48 };
// Suivi par agent (mémoire process, comme l'enrichissement en lot).
const demandesLeads = new Map();

function nouveauxNonTraites(utilisateurId) {
  // Scopé à l'espace affiché : sinon un agent avec des fiches "nouveau" dans
  // un autre espace pouvait se voir bloquer (ou autoriser à tort) une
  // demande de fiches CEE à cause de son compteur OETH.
  const espace = espaceCourant();
  return db.data.entreprises.filter((e) => espaceDe(e) === espace && e.assigneA === utilisateurId && e.statut === "nouveau").length;
}

function etatDemandeLeads(utilisateurId) {
  const nouveaux = nouveauxNonTraites(utilisateurId);
  return {
    taille: TAILLE_DEMANDE_LEADS,
    choix: NOMBRES_DEMANDE_LEADS,
    seuil: SEUIL_NOUVEAUX_DEMANDE,
    nouveauxNonTraites: nouveaux,
    peutDemander: nouveaux < SEUIL_NOUVEAUX_DEMANDE,
    ...(demandesLeads.get(utilisateurId) || { enCours: false }),
  };
}

function correspondDepartement(entreprise, departement) {
  if (!departement) return true;
  const cp = String(entreprise.codePostal || "");
  if (/^2[AB]$/i.test(departement)) return cp.startsWith("20");
  return cp.startsWith(departement);
}

// Un administrateur peut demander des fiches POUR un agent (Mode Manager :
// `pourAgentId`) ; sinon la demande est pour soi.
function cibleDemandeLeads(req) {
  const id = req.query.pourAgentId || req.body?.pourAgentId;
  if (!id || id === req.utilisateur.id || !estAdmin(req.utilisateur)) return req.utilisateur;
  const agent = trouverUtilisateurParId(id);
  return agent && agent.statut === "valide" ? agent : null;
}

app.get("/api/leads/demande", exigerAuth, (req, res) => {
  const cible = cibleDemandeLeads(req);
  if (!cible) return res.status(404).json({ error: "Agent introuvable." });
  res.json(etatDemandeLeads(cible.id));
});

// Toute erreur imprévue renvoie un message clair : sans ce filet, une
// exception dans une route async n'était que journalisée, la requête restait
// sans réponse et l'agent voyait "Erreur HTTP 502" (délai du proxy Render).
app.post("/api/leads/demande", exigerAuth, async (req, res) => {
  try {
    await traiterDemandeLeads(req, res);
  } catch (e) {
    console.error("[demande-leads] Échec :", e?.stack || e);
    const suivi = demandesLeads.get(cibleDemandeLeads(req)?.id || req.utilisateur.id);
    if (suivi?.enCours) {
      suivi.enCours = false;
      suivi.erreur = e.message;
      suivi.termine = new Date().toISOString();
    }
    if (!res.headersSent) {
      res.status(500).json({ error: `La demande de fiches a échoué (${e.message}). Réessayez ; si le problème persiste, prévenez un administrateur.` });
    }
  }
});

async function traiterDemandeLeads(req, res) {
  const utilisateur = cibleDemandeLeads(req);
  if (!utilisateur) return res.status(404).json({ error: "Agent introuvable." });
  const pourAutrui = utilisateur.id !== req.utilisateur.id;
  const nomDemandeur = req.utilisateur.prenom || req.utilisateur.email;
  const nombre = NOMBRES_DEMANDE_LEADS.includes(Number(req.body.nombre)) ? Number(req.body.nombre) : TAILLE_DEMANDE_LEADS;
  const etat = etatDemandeLeads(utilisateur.id);
  if (etat.enCours) return res.status(409).json({ error: "Une demande est déjà en cours.", ...etat });
  if (!etat.peutDemander) {
    return res.status(409).json({
      error: `Vous avez encore ${etat.nouveauxNonTraites} fiches « Nouveau » à traiter : une nouvelle demande est possible sous ${SEUIL_NOUVEAUX_DEMANDE}.`,
      ...etat,
    });
  }

  const cle = req.body.categorie ? String(req.body.categorie) : null;
  const categorie = cle ? CATEGORIES[cle] : null;
  if (cle && !categorie) return res.status(400).json({ error: "Catégorie inconnue." });
  // Territoire choisi (métropole, La Réunion…) : pour un DOM, vaut filtre de
  // département ; pour la métropole, exclut les fiches d'outre-mer.
  const territoire = territoireValide(req.body.territoire) ? req.body.territoire : null;
  const departement = req.body.departement
    ? String(req.body.departement).trim().toUpperCase()
    : territoire && territoire !== "metropole"
      ? territoire
      : null;
  const dansTerritoire = (e) => !territoire || territoireDe(e.codePostal) === territoire;
  // Taille d'entreprise ciblée (voir taillesEffectif.js) : "" = toutes.
  const taille = tailleEffectif(req.body.taille);
  if (departement && !/^(\d{2,3}|2[AB])$/.test(departement)) {
    return res.status(400).json({ error: "Département invalide (ex : 75, 69, 2A, 971)." });
  }

  const maintenant = new Date().toISOString();
  const nomAgent = utilisateur.prenom || utilisateur.email;

  // 1) Fiches existantes non assignées : les entreprises assujetties
  // (20 salariés et plus) et celles qui ont déjà un numéro d'abord.
  const pool = db.data.entreprises
    .filter(
      (e) =>
        !e.assigneA &&
        espaceDe(e) === espaceDeRequete(req) &&
        e.statut === "nouveau" &&
        correspondDepartement(e, departement) &&
        dansTerritoire(e) &&
        (dansTaille(e, taille) || e.effectif == null || e.effectif === "") &&
        (!cle ||
          classifierSecteur(e.secteurActivite, { secteurPublic: e.secteurPublic, categorieForcee: e.categorieForcee }).cle === cle)
    )
    .sort(ordreFichesAAttribuer)
    .slice(0, nombre);

  for (const e of pool) {
    e.assigneA = utilisateur.id;
    e.assignationVue = true;
    e.dateAssignation = maintenant;
    // Certaines fiches anciennes n'ont pas de liste de commentaires.
    e.commentaires = Array.isArray(e.commentaires) ? e.commentaires : [];
    e.commentaires.unshift({
      id: nanoid(),
      date: maintenant,
      auteur: "Système",
      texte: `Fiche attribuée automatiquement à ${nomAgent}, ${pourAutrui ? `à la demande de ${nomDemandeur}` : "à sa demande"}.`,
    });
  }
  // 1 bis) Pas assez de fiches « Nouveau » : on recycle des fiches NRP 1 /
  // NRP 2 d'autres agents restées sans nouvelle tentative depuis 24 h (NRP 1)
  // ou 48 h (NRP 2), avec un numéro, remises en « Nouveau »
  // chez le demandeur — un autre agent retente, sans aucun coût. On ne
  // génère de nouvelles fiches (recherche Claude des numéros, payante) que
  // s'il en manque encore ensuite. Même trace que la distribution, pour
  // pouvoir l'annuler (voir annulationDistribution.js).
  const derniereActivite = (e) => new Date(e.historiqueAppels?.[0]?.date || e.dateAssignation || 0).getTime();
  const assezAncienne = (e) => derniereActivite(e) < Date.now() - DELAI_RECYCLAGE_NRP_HEURES[e.statut] * 3600 * 1000;
  // Tourne entre les agents : jamais rendue à quelqu'un qui l'a déjà eue.
  const dejaEue = (e) =>
    (e.commentaires || []).some(
      (c) =>
        c.auteur === "Système" &&
        (String(c.texte || "").startsWith(`Fiche attribuée à ${nomAgent} `) ||
          String(c.texte || "").startsWith(`Fiche attribuée automatiquement à ${nomAgent},`) ||
          String(c.texte || "").includes(` chez ${nomAgent},`))
    );
  const recyclees = db.data.entreprises
    .filter(
      (e) =>
        (e.statut === "nrp" || e.statut === "nrp2") &&
        espaceDe(e) === espaceDeRequete(req) &&
        aAccesEspace(utilisateur, espaceDe(e)) &&
        e.assigneA !== utilisateur.id &&
        estNumeroTelephone(String(e.contact?.telephone || "").trim()) &&
        assezAncienne(e) &&
        !dejaEue(e) &&
        correspondDepartement(e, departement) &&
        dansTerritoire(e) &&
        (dansTaille(e, taille) || e.effectif == null || e.effectif === "") &&
        (!cle ||
          classifierSecteur(e.secteurActivite, { secteurPublic: e.secteurPublic, categorieForcee: e.categorieForcee }).cle === cle)
    )
    .sort((a, b) => ordreFichesAAttribuer(a, b) || derniereActivite(a) - derniereActivite(b))
    .slice(0, nombre - pool.length);
  for (const e of recyclees) {
    const ancienStatut = e.statut;
    const ancienAgent = e.assigneA && db.data.utilisateurs.find((u) => u.id === e.assigneA);
    e.assigneA = utilisateur.id;
    e.assignationVue = true;
    e.dateAssignation = maintenant;
    e.statut = "nouveau";
    e.dateRappel = null;
    e.dateRdv = null;
    e.commentaires = Array.isArray(e.commentaires) ? e.commentaires : [];
    e.commentaires.unshift({
      id: nanoid(),
      date: maintenant,
      auteur: "Système",
      texte:
        `Fiche attribuée à ${nomAgent} (distribution par ${nomDemandeur}) : ${ISSUES_APPEL[ancienStatut] || ancienStatut}${
          ancienAgent ? ` chez ${ancienAgent.prenom || ancienAgent.email}` : ""
        }, remise en Nouveau.`,
    });
  }
  if (pool.length || recyclees.length) await db.write();

  const manquants = Math.min(nombre - pool.length - recyclees.length, MAX_GENERATION_DEMANDE);
  // Sans secteur choisi, on ne génère pas : on ne sait pas quoi chercher.
  const generer = manquants > 0 && Boolean(categorie);

  demandesLeads.set(utilisateur.id, {
    enCours: generer,
    attribues: pool.length + recyclees.length,
    recyclees: recyclees.length,
    generes: 0,
    aGenerer: generer ? manquants : 0,
    categorieLabel: categorie?.label || null,
    erreur: null,
    message:
      manquants > 0 && !categorie
        ? "Plus assez de fiches disponibles sans secteur précis : choisissez un secteur pour lancer la génération de nouvelles fiches."
        : null,
    demarre: maintenant,
    termine: generer ? null : maintenant,
  });
  res.status(202).json(etatDemandeLeads(utilisateur.id));
  // Fiches existantes remises : plus de recherche Claude (coût) — seules les
  // fiches nouvellement créées ci-dessous sont cherchées automatiquement.
  if (!generer) return;

  // 2) Génération du complément, en arrière-plan.
  const suivi = demandesLeads.get(utilisateur.id);
  const lieu = departement && departement !== territoire ? departement : nomTerritoire(territoire);
  const lot = `Demande ${nomAgent} — ${categorie.label}${lieu ? ` (${lieu})` : ""} — ${maintenant.slice(0, 10)}`;
  const creees = [];
  try {
    const connus = new Set([...db.data.entreprises, ...db.data.archives].map(sirenDe));
    // Un peu plus que nécessaire : certaines fiches peuvent être radiées
    // entre la recherche et la création.
    // Le filtre "departement" de Sirene retient les entreprises ayant UN
    // établissement dans le département, alors que la fiche reprend l'adresse
    // du siège : on ne garde que celles dont le siège y est, pour qu'une
    // demande "78" donne bien des fiches dans le 78 (d'où une recherche plus
    // large quand un département est demandé).
    const candidats = (
      await rechercherEntreprisesParSecteur(
        { nafCodes: categorie.nafCodes, estAdministration: categorie.estAdministration },
        {
          departement,
          limite: departement ? manquants * 4 : territoire ? manquants * 2 : manquants + 5,
          effectifMin20: !categorie.estAdministration,
          tranches: taille?.tranches || null,
          exclure: connus,
        }
      )
    ).filter((c) => correspondDepartement(c, departement) && dansTerritoire(c));
    for (const candidat of candidats) {
      if (creees.length >= manquants) break;
      try {
        const { existant, archive, entreprise } = await creerLeadDepuisSiren(candidat.siren, {
          lot,
          categorieForcee: cle,
          assigneA: utilisateur.id,
          utilisateur,
        });
        if (!existant && !archive && entreprise) {
          creees.push(db.data.entreprises.find((e) => e.id === entreprise.id));
          suivi.generes = creees.length;
        }
      } catch (e) {
        console.error(`[demande-leads] Échec création ${candidat.siren} :`, e.message);
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    if (creees.length < manquants) {
      suivi.message = `Seulement ${creees.length} nouvelle(s) fiche(s) trouvée(s) pour ${categorie.label}${
        departement ? ` dans le ${departement}` : ""
      } : essayez un autre secteur ou département.`;
    }
  } catch (e) {
    suivi.erreur = e.message;
  } finally {
    suivi.enCours = false;
    suivi.termine = new Date().toISOString();
  }

  // Numéros de téléphone des fiches créées : même recherche Claude.
  rechercherNumerosDemande(suivi, creees);
}

// ---- Rendre des fiches au pool général ----
// Symétrique de "Demander des fiches" ci-dessus : un agent qui ne va pas
// travailler (congé, absence) ne doit pas garder des fiches sur lui — il les
// rend, elles redeviennent disponibles pour n'importe qui. Hors Client
// Potentiel (CP)/Fiche one-shot (déjà qualifiées, un lien avec un
// interlocuteur précis existe) et hors sorties archivées. Même logique que
// la redistribution d'équipe (distributionEquipe.js) : une fiche qui change
// de mains repart en Nouveau, sans historique d'un lien déjà créé avec
// l'ancien agent.
const STATUTS_RENDABLES = [
  "nouveau",
  "a_relancer",
  "nrp",
  "nrp2",
  "me_rappelle",
  "a_rappeler",
  "numero_invalide",
  "pdn",
  "anglais",
  "rdv",
  "mail",
  "pas_interesse",
  "autre",
];

function libelleStatutRendu(s) {
  return (
    ISSUES_APPEL[s] ||
    { nouveau: "Nouveau", a_relancer: "À relancer", numero_invalide: "Numéro invalide", pdn: "PDN (pas de numéro)", anglais: "Anglais (prospection par mail)" }[
      s
    ] ||
    s
  );
}

// Aperçu : les fiches de l'agent (ou de pourAgentId en Mode Manager), par
// statut rendable, pour choisir lesquelles renvoyer.
app.get("/api/leads/rendre", exigerAuth, (req, res) => {
  const cible = cibleDemandeLeads(req);
  if (!cible) return res.status(404).json({ error: "Agent introuvable." });
  const espace = espaceCourant();
  const parStatut = STATUTS_RENDABLES.map((statut) => ({
    statut,
    label: libelleStatutRendu(statut),
    total: db.data.entreprises.filter((e) => espaceDe(e) === espace && e.assigneA === cible.id && e.statut === statut).length,
  })).filter((s) => s.total > 0);
  res.json({ parStatut });
});

// Rend au pool général (sans agent, remises en Nouveau) les fiches de
// l'agent dans le statut choisi.
app.post("/api/leads/rendre", exigerAuth, async (req, res) => {
  const cible = cibleDemandeLeads(req);
  if (!cible) return res.status(404).json({ error: "Agent introuvable." });
  const statut = String(req.body.statut || "");
  if (!STATUTS_RENDABLES.includes(statut)) return res.status(400).json({ error: "Statut invalide." });

  const auteur = req.utilisateur.prenom || req.utilisateur.email;
  const nomAgent = cible.prenom || cible.email;
  const pourAutrui = cible.id !== req.utilisateur.id;
  const maintenant = new Date().toISOString();
  const espace = espaceCourant();
  const fiches = db.data.entreprises.filter((e) => espaceDe(e) === espace && e.assigneA === cible.id && e.statut === statut);
  const libelle = libelleStatutRendu(statut);

  for (const e of fiches) {
    e.assigneA = null;
    e.statut = "nouveau";
    e.dateRappel = null;
    e.dateRdv = null;
    e.commentaires = Array.isArray(e.commentaires) ? e.commentaires : [];
    e.commentaires.unshift({
      id: nanoid(),
      date: maintenant,
      auteur: "Système",
      texte: `Fiche rendue au pool général par ${auteur}${pourAutrui ? ` (pour ${nomAgent})` : ""} : ${libelle}, remise en Nouveau.`,
    });
  }
  if (fiches.length) await db.write();
  res.json({ rendues: fiches.length, statut: libelle });
});

// Recherche Claude des numéros manquants sur les fiches remises à un agent
// par "Demander 20 fiches" (existantes comme nouvellement créées), avec une
// progression visible dans le bloc de demande (suivi.numeros). Passe par la
// même file que les autres recherches (une à la fois) et ignore les fiches
// déjà cherchées sans succès ou déjà programmées ailleurs.
function rechercherNumerosDemande(suivi, fiches) {
  if (!suivi || !estRechercheContactIaConfiguree()) return;
  const cibles = fiches.filter(
    (e) => e && !e.contact?.telephone && !estDejaTenteeSansSucces(e) && !fichesEnEnrichissement.has(e.id)
  );
  if (cibles.length === 0) return;
  suivi.numeros = suivi.numeros || { total: 0, traites: 0, trouves: 0, lotsEnCours: 0, enCours: false };
  suivi.numeros.total += cibles.length;
  suivi.numeros.lotsEnCours += 1;
  suivi.numeros.enCours = true;
  for (const e of cibles) fichesEnEnrichissement.add(e.id);
  fileEnrichissementImport = fileEnrichissementImport
    .then(() =>
      enrichirTelephonesViaIA(cibles, {
        onProgres: ({ trouve }) => {
          suivi.numeros.traites += 1;
          if (trouve) suivi.numeros.trouves += 1;
        },
      })
    )
    .then((resultat) => {
      if (resultat?.interrompu) suivi.numeros.interrompu = resultat.interrompu;
    })
    .catch((e) => console.error("[ia] Échec de l'enrichissement téléphone (demande de leads) :", e.message))
    .finally(() => {
      for (const e of cibles) fichesEnEnrichissement.delete(e.id);
      suivi.numeros.lotsEnCours -= 1;
      suivi.numeros.enCours = suivi.numeros.lotsEnCours > 0;
    });
}

// Ordre dans lequel les fiches libres sont remises aux agents ("Demander 20
// fiches", distribution à l'équipe) : entreprises assujetties (20 salariés et
// plus) d'abord, puis celles qui ont un numéro, puis celles que Claude n'a
// pas encore cherchées ; celles où il n'a rien trouvé passent en dernier, pour
// que l'agent ne reçoive pas des fiches impossibles à appeler.
function rangTelephone(e) {
  if (e.contact?.telephone) return 2;
  return estDejaTenteeSansSucces(e) ? 0 : 1;
}
function ordreFichesAAttribuer(a, b) {
  return ((b.effectif || 0) >= 20) - ((a.effectif || 0) >= 20) || rangTelephone(b) - rangTelephone(a);
}

// Fiches attribuées à un agent (par un administrateur, une distribution, ou
// automatiquement à l'ouverture de son tableau de bord) : Claude cherche les
// numéros manquants en arrière-plan, et ils s'ajoutent aux fiches au fur et
// à mesure. La progression s'affiche dans le bandeau "Trouver les numéros"
// de l'agent (même état que /api/leads/enrichir-telephones). Une seule
// recherche à la fois sur le serveur (même file que les autres lots) ; les
// fiches déjà cherchées sans succès ou déjà programmées sont ignorées.
function rechercherNumerosAttribues(utilisateurId, fiches) {
  // Désactivée (coût) : attribuer ou distribuer des fiches existantes ne lance
  // plus de recherche Claude ; seules les nouvelles fiches sont cherchées
  // automatiquement, et l'administrateur garde le lancement manuel.
  if (RECHERCHE_IA_DECLENCHEE_PAR_LES_AGENTS !== true) return 0;
  if (!utilisateurId || !estRechercheContactIaConfiguree()) return 0;
  const cibles = fiches.filter(
    (e) => e && !e.contact?.telephone && !estDejaTenteeSansSucces(e) && !fichesEnEnrichissement.has(e.id)
  );
  if (cibles.length === 0) return 0;

  let etat = etatsEnrichissement.get(utilisateurId);
  if (etat?.enCours) {
    etat.total += cibles.length;
  } else {
    etat = { ...ETAT_ENRICHISSEMENT_VIDE, enCours: true, enAttente: true, total: cibles.length, demarre: new Date().toISOString(), automatique: true };
    etatsEnrichissement.set(utilisateurId, etat);
  }
  etat.lotsEnCours = (etat.lotsEnCours || 0) + 1;
  for (const e of cibles) fichesEnEnrichissement.add(e.id);

  fileEnrichissementImport = fileEnrichissementImport
    .then(() => {
      etat.enAttente = false;
      return enrichirTelephonesViaIA(cibles, {
        onProgres: ({ trouve, erreur }) => {
          etat.traites += 1;
          if (trouve) etat.trouves += 1;
          if (erreur) {
            etat.erreurs += 1;
            etat.derniereErreur = erreur;
          }
        },
      });
    })
    .then((resultat) => {
      if (resultat?.interrompu) etat.interrompu = resultat.interrompu;
      if (resultat?.lienRecharge) etat.lienRecharge = resultat.lienRecharge;
    })
    .catch((e) => console.error("[ia] Échec de la recherche des numéros (fiches attribuées) :", e.message))
    .finally(() => {
      for (const e of cibles) fichesEnEnrichissement.delete(e.id);
      etat.lotsEnCours -= 1;
      if (etat.lotsEnCours <= 0) {
        etat.enCours = false;
        etat.enAttente = false;
        etat.termine = new Date().toISOString();
      }
    });
  return cibles.length;
}

// Ouverture du tableau de bord d'un agent : s'il lui reste des fiches sans
// numéro jamais cherchées, la recherche démarre d'elle-même (par paquets de
// MAX_FICHES_ENRICHISSEMENT_AGENT, le paquet suivant au prochain passage).
// Pas de relance automatique pendant une heure après une interruption
// (crédit épuisé, panne) : l'agent ou l'administrateur relance à la main.
function rechercheAutomatiqueAgent(utilisateur) {
  // Désactivée : déclenchée à chaque affichage du tableau de bord d'un agent,
  // elle consommait des crédits Claude en continu. Les numéros sont cherchés
  // automatiquement à l'arrivée des nouvelles fiches (imports, fiches générées
  // depuis Sirene) ; un administrateur peut lancer une recherche à la main.
  if (RECHERCHE_IA_DECLENCHEE_PAR_LES_AGENTS !== true) return;
  if (estAdmin(utilisateur) || !estRechercheContactIaConfiguree()) return;
  const etat = etatsEnrichissement.get(utilisateur.id);
  if (etat?.enCours) return;
  if (etat?.interrompu && Date.now() - new Date(etat.termine || 0).getTime() < 60 * 60 * 1000) return;
  const cibles = fichesSansTelephone(utilisateur)
    .filter((e) => !fichesEnEnrichissement.has(e.id) && !estDejaTenteeSansSucces(e))
    .slice(0, MAX_FICHES_ENRICHISSEMENT_AGENT);
  rechercherNumerosAttribues(utilisateur.id, cibles);
}

app.patch("/api/entreprises/:id", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;

  const champsAutorises = [
    "statut",
    "dateRappel",
    "dateRdv",
    "nom",
    "adresse",
    "codePostal",
    "ville",
    "contact",
    "siteWeb",
    "consentementAffichagePublic",
    "effectif",
    "effectifBeneficiaire",
    "typeContrat",
    "esatAssocie",
    "dateCreation",
    "secteurPublic",
    "lot",
    "categorieForcee",
    // Fiche en statut "mail" dont le contact doit AUSSI rappeler (ex. RH à
    // qui l'interlocuteur transmet les coordonnées) : comptée aussi dans
    // "Me rappelle" (sans date ni alerte). Sans effet hors statut mail.
    "aussiMeRappelle",
    // Espace CEE (voir espaces.js) : informations serre, référencées en
    // direct pendant l'appel (voir le script de vente CEE, section
    // "Informations à confirmer dans le CRM"). Sans effet hors CEE.
    "nombreSerres",
    "surfaceSerres",
    "cultures",
    "serreChauffee",
    "energieChauffage",
    "depenseEnergieMensuelle",
    // consentementAppelCee volontairement absent de cette liste : log factuel
    // daté (voir leadsSite.js), jamais modifiable depuis le CRM.
  ];
  const ancienStatut = entreprise.statut;
  for (const champ of champsAutorises) {
    if (champ in req.body) entreprise[champ] = req.body[champ];
  }
  if ("contact" in req.body) reparerChampsContact(entreprise.contact);
  // Fiche PDN à laquelle on vient d'ajouter un numéro : elle redevient
  // prospectable au téléphone.
  if ("contact" in req.body && !("statut" in req.body) && entreprise.statut === "pdn" && aUnNumeroUtilisable(entreprise)) {
    entreprise.statut = "nouveau";
    entreprise.commentaires = Array.isArray(entreprise.commentaires) ? entreprise.commentaires : [];
    entreprise.commentaires.unshift({
      id: nanoid(),
      date: new Date().toISOString(),
      auteur: "Système",
      texte: `Numéro ajouté par ${req.utilisateur.prenom || req.utilisateur.email} — fiche sortie de PDN, remise en Nouveau.`,
    });
  }
  if (req.body.dateRappel || req.body.dateRdv) entreprise.echeanceProgrammeePar = req.utilisateur.id;
  apresPassageStatut(entreprise, ancienStatut, req.utilisateur);

  await db.write();
  res.json(enrichir(entreprise));
});

// Assignation d'un dossier à un agent — réservé aux administrateurs (une
// route dédiée plutôt qu'un champ PATCH ouvert : c'est une décision de
// répartition du pipeline, pas une correction de fiche par l'agent qui la
// traite). `utilisateurId: null` retire l'assignation ; le dossier redevient
// alors visible uniquement des admins, en attente de redistribution.
app.post("/api/entreprises/:id/assigner", exigerAdmin, async (req, res) => {
  const entreprise = findEntreprise(req.params.id);
  if (!entreprise) return res.status(404).json({ error: "Entreprise introuvable" });

  const utilisateurId = req.body.utilisateurId || null;
  let cible = null;
  if (utilisateurId) {
    cible = trouverUtilisateurParId(utilisateurId);
    if (!cible || cible.statut !== "valide") {
      return res.status(400).json({ error: "Agent introuvable ou compte non validé." });
    }
  }
  // Nouvelle affectation à un agent différent : déclenche l'alerte "nouveau
  // lead assigné" (voir /api/notifications) jusqu'à ce qu'il ouvre la fiche.
  if (utilisateurId && utilisateurId !== entreprise.assigneA) {
    entreprise.assignationVue = utilisateurId === req.utilisateur.id; // s'assigner soi-même : pas d'alerte
    entreprise.dateAssignation = new Date().toISOString();
    // Ré-attribution à un agent d'une autre équipe : la fiche suit son
    // nouvel agent (mails envoyés depuis la fiche, visibilité d'équipe)
    // plutôt que de garder indéfiniment l'équipe de son tout premier agent.
    if (cible?.equipeId && cible.equipeId !== entreprise.equipeId) {
      entreprise.equipeId = cible.equipeId;
    }
  }
  // Trace dans l'historique de la fiche (qui l'avait, qui l'a maintenant).
  if ((utilisateurId || null) !== (entreprise.assigneA || null)) {
    const nomDe = (uid) => {
      const u = uid && trouverUtilisateurParId(uid);
      return u ? u.prenom || u.email : null;
    };
    const avant = nomDe(entreprise.assigneA);
    const apres = nomDe(utilisateurId);
    entreprise.commentaires = Array.isArray(entreprise.commentaires) ? entreprise.commentaires : [];
    entreprise.commentaires.unshift({
      id: nanoid(),
      date: new Date().toISOString(),
      auteur: "Système",
      texte: `${apres ? `Fiche attribuée à ${apres}` : "Fiche retirée"}${avant ? ` (auparavant : ${avant})` : ""} par ${
        req.utilisateur.prenom || req.utilisateur.email
      }.`,
    });
  }
  entreprise.assigneA = utilisateurId;
  await db.write();
  res.json(enrichir(entreprise));
  rechercherNumerosAttribues(utilisateurId, [entreprise]);
});

// Superviseur d'un lead (lead partagé avec l'agent, qui reste assigné) :
// un superviseur se l'attribue (« Prendre ce lead ») ou le rend ; un
// administrateur désigne n'importe quel superviseur. Noté dans l'historique.
app.post("/api/entreprises/:id/superviseur", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  const u = req.utilisateur;
  const cible = req.body.utilisateurId || null;
  if (!estAdmin(u)) {
    if (!estSuperviseur(u)) return res.status(403).json({ error: "Réservé aux superviseurs et aux administrateurs." });
    if (cible && cible !== u.id) return res.status(403).json({ error: "Un superviseur ne peut prendre un lead que pour lui-même." });
    if (!cible && entreprise.superviseurId !== u.id) return res.status(403).json({ error: "Ce lead n'est pas suivi par vous." });
    if (cible && entreprise.superviseurId && entreprise.superviseurId !== u.id) {
      return res.status(409).json({ error: `Ce lead est déjà suivi par ${nomUtilisateur(entreprise.superviseurId)}.` });
    }
  }
  if (cible) {
    const s = trouverUtilisateurParId(cible);
    if (!s || s.statut !== "valide" || !(estSuperviseur(s) || estAdmin(s))) {
      return res.status(400).json({ error: "Choisissez un superviseur (ou un administrateur)." });
    }
  }
  if ((entreprise.superviseurId || null) !== cible) {
    const avant = nomUtilisateur(entreprise.superviseurId);
    const agent = nomUtilisateur(entreprise.assigneA);
    entreprise.commentaires = Array.isArray(entreprise.commentaires) ? entreprise.commentaires : [];
    entreprise.commentaires.unshift({
      id: nanoid(),
      date: new Date().toISOString(),
      auteur: "Système",
      texte: cible
        ? `🤝 Lead pris en charge par le superviseur ${nomUtilisateur(cible)}${agent ? ` (agent : ${agent})` : ""}${
            avant ? ` — auparavant suivi par ${avant}` : ""
          }${cible !== u.id ? `, désigné par ${u.prenom || u.email}` : ""}.`
        : `🤝 ${avant || "Le superviseur"} ne suit plus ce lead (${u.prenom || u.email}).`,
    });
    entreprise.superviseurId = cible;
    entreprise.dateSupervision = cible ? new Date().toISOString() : null;
    await db.write();
  }
  res.json(enrichir(entreprise));
});

// Binôme d'une fiche : l'agent assigné (ou un administrateur) confie AUSSI
// la fiche à un collègue (agent, superviseur ou admin) — agent occupé ou
// indisponible, lead à faire suivre. La fiche reste aux deux : l'agent la
// garde, le binôme la voit, appelle et reçoit les alertes, et reçoit aussi
// les mails qui reviennent (voir estVisiblePar : binomeId compte comme
// assigneA pour la visibilité). Le binôme peut se retirer lui-même. Noté
// dans les commentaires de la fiche.
// Pas de chargerEntrepriseAutorisee ici : un manager (visible via son
// équipe) ou même un agent extérieur qui vient de se faire bloquer à
// l'envoi d'un mail (voir traiterEnvoiMail, ficheId/agentNom dans l'erreur)
// doit pouvoir SE proposer comme binôme sans déjà avoir accès à la fiche —
// premier arrivé, premier servi, tant qu'elle n'a pas encore de binôme.
app.post("/api/entreprises/:id/binome", exigerAuth, async (req, res) => {
  const entreprise = findEntreprise(req.params.id);
  if (!entreprise) return res.status(404).json({ error: "Entreprise introuvable" });
  const u = req.utilisateur;
  const cible = req.body.utilisateurId || null;
  const estProprietaire = estAdmin(u) || entreprise.assigneA === u.id;
  const seRetire = entreprise.binomeId === u.id && !cible;
  const seDeclareBinome = !estProprietaire && cible === u.id && !entreprise.binomeId;
  if (!estProprietaire && !seRetire && !seDeclareBinome) {
    if (!estVisiblePar(entreprise, u)) return res.status(403).json({ error: "Ce dossier est assigné à un autre agent." });
    return res.status(403).json({
      error: "Seul l'agent assigné à la fiche (ou un administrateur) peut choisir le binôme — vous pouvez vous ajouter vous-même si elle n'en a pas encore.",
    });
  }
  if (cible) {
    const b = trouverUtilisateurParId(cible);
    if (!b || b.statut !== "valide") return res.status(400).json({ error: "Collègue introuvable ou compte non validé." });
    if (cible === entreprise.assigneA) return res.status(400).json({ error: "Cette personne est déjà l'agent assigné à la fiche." });
  }
  if ((entreprise.binomeId || null) !== cible) {
    const avant = nomUtilisateur(entreprise.binomeId);
    const agent = nomUtilisateur(entreprise.assigneA);
    entreprise.commentaires = Array.isArray(entreprise.commentaires) ? entreprise.commentaires : [];
    entreprise.commentaires.unshift({
      id: nanoid(),
      date: new Date().toISOString(),
      auteur: "Système",
      texte: cible
        ? `👥 Fiche confiée aussi à ${nomUtilisateur(cible)} (binôme${agent ? ` de ${agent}` : ""})${
            avant ? ` — remplace ${avant}` : ""
          }, par ${u.prenom || u.email}.`
        : `👥 ${avant || "Le binôme"} ne seconde plus cette fiche (${u.prenom || u.email}).`,
    });
    entreprise.binomeId = cible;
    entreprise.dateBinome = cible ? new Date().toISOString() : null;
    // Le binôme est prévenu comme pour une nouvelle fiche assignée.
    if (cible && cible !== u.id) entreprise.binomeVue = false;
    await db.write();
  }
  res.json(enrichir(entreprise));
});

// Assignation en masse de toute une vague (lot) de prospection à un agent —
// réservé aux administrateurs. Le nom du lot arrive encodé dans l'URL (les
// noms de lot contiennent souvent des espaces/tirets).
app.post("/api/lots/:lot/assigner", exigerAdmin, async (req, res) => {
  const lot = req.params.lot; // déjà décodé par Express (routing sur path-to-regexp)
  const utilisateurId = req.body.utilisateurId || null;
  if (utilisateurId) {
    const cible = trouverUtilisateurParId(utilisateurId);
    if (!cible || cible.statut !== "valide") {
      return res.status(400).json({ error: "Agent introuvable ou compte non validé." });
    }
  }
  const cibles = db.data.entreprises.filter((e) => e.lot === lot);
  for (const e of cibles) {
    if (utilisateurId && utilisateurId !== e.assigneA) {
      e.assignationVue = utilisateurId === req.utilisateur.id;
      e.dateAssignation = new Date().toISOString();
    }
    e.assigneA = utilisateurId;
  }
  await db.write();
  res.json({ lot, nbAssignees: cibles.length, entreprises: cibles.map(enrichir) });
  rechercherNumerosAttribues(utilisateurId, cibles);
});

// Self-service, symétrique de GET .../disponibles ci-dessus : l'agent
// connecté attribue en un clic TOUTES les fiches encore libres d'une vague —
// à lui-même par défaut, ou à un collègue de son choix (voir
// /api/utilisateurs/collegues, même source que le sélecteur de binôme) —
// premier arrivé, premier servi. Contrairement à /api/lots/:lot/assigner
// (admin, redistribue même les fiches déjà prises par quelqu'un d'autre),
// celle-ci ne touche jamais une fiche déjà assignée : si une autre agent a
// pris la vague entre-temps, elle ne contient simplement plus rien à prendre.
app.post("/api/lots/:lot/sassigner", exigerAuth, async (req, res) => {
  const lot = req.params.lot;
  const espace = espaceDeRequete(req);
  let cible = req.utilisateur;
  if (req.body.utilisateurId && req.body.utilisateurId !== req.utilisateur.id) {
    const b = trouverUtilisateurParId(req.body.utilisateurId);
    if (!b || b.statut !== "valide") return res.status(400).json({ error: "Collègue introuvable ou compte non validé." });
    cible = b;
  }
  const cibles = db.data.entreprises.filter((e) => e.lot === lot && espaceDe(e) === espace && !e.assigneA);
  if (cibles.length === 0) {
    return res.status(409).json({ error: "Cette vague n'a plus de fiche disponible — quelqu'un vient sans doute de la prendre." });
  }
  const maintenant = new Date().toISOString();
  for (const e of cibles) {
    e.assigneA = cible.id;
    e.assignationVue = cible.id === req.utilisateur.id;
    e.dateAssignation = maintenant;
  }
  await db.write();
  res.json({ lot, nbAssignees: cibles.length, cibleNom: cible.id === req.utilisateur.id ? null : nomUtilisateur(cible.id) });
  rechercherNumerosAttribues(cible.id, cibles);
});

// Enregistre une nouvelle issue d'appel (module AGIR) et met à jour le statut
app.post("/api/entreprises/:id/appels", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;

  const { issue, date, details, dureeSecondes } = req.body;
  if (!ISSUES_APPEL[issue]) {
    return res.status(400).json({ error: "Issue d'appel inconnue" });
  }

  const entree = {
    id: nanoid(),
    date: new Date().toISOString(),
    type: "appel",
    issue,
    issueLabel: ISSUES_APPEL[issue],
    details: details || null,
    dateProgrammee: date || null,
    dureeSecondes: Number.isFinite(dureeSecondes) ? dureeSecondes : null,
  };

  entreprise.historiqueAppels.unshift(entree);
  entreprise.statut = issue;
  if (issue === "a_rappeler" || issue === "me_rappelle") entreprise.dateRappel = date || null;
  if (issue === "rdv") entreprise.dateRdv = date || null;
  // Qui a programmé l'échéance : seul destinataire de l'alerte si la fiche
  // n'est assignée à personne (voir /api/echeances).
  if (date) entreprise.echeanceProgrammeePar = req.utilisateur.id;
  // Résultat d'appel = un appel dans les KPI (voir appelsAgents.js) — sauf
  // le simple report d'un RDV / rappel déjà prévu (`report`).
  if (!req.body.report) compterAppelStatut(req.utilisateur.id, entreprise, issue);

  // Mission de contrôle et de suivi : prépare le suivi du RDV posé par
  // l'agent (le jour J, le client sera invité à confirmer l'échange).
  const controle = issue === "rdv" ? preparerControleEchange(entreprise) : null;

  await db.write();
  if (controle?.nouveau) {
    envoyerConfirmationRdv(entreprise).catch((e) => console.error("[controle-rdv] Confirmation RDV impossible :", e.message));
  }
  res.json(enrichir(entreprise));
});

// Enregistre une sortie de dossier (Fiche / Fiche one-shot / Mort)
app.post("/api/entreprises/:id/sortie", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;

  const { sortie, details, dureeSecondes } = req.body;
  if (!SORTIES_DOSSIER[sortie]) {
    return res.status(400).json({ error: "Sortie de dossier inconnue" });
  }

  const entree = {
    id: nanoid(),
    date: new Date().toISOString(),
    type: "sortie",
    issue: sortie,
    issueLabel: SORTIES_DOSSIER[sortie],
    details: details || null,
    dateProgrammee: null,
    dureeSecondes: Number.isFinite(dureeSecondes) ? dureeSecondes : null,
  };

  entreprise.historiqueAppels.unshift(entree);
  entreprise.statut = sortie;
  // CP, Refus, Mort… = un appel dans les KPI (pas Doublon, voir appelsAgents.js).
  compterAppelStatut(req.utilisateur.id, entreprise, sortie);
  if (sortie === "doublon" && req.body.doublonDe && req.body.doublonDe !== entreprise.id && findEntreprise(req.body.doublonDe)) {
    entreprise.doublonDe = req.body.doublonDe;
  }

  // Purge automatique du pipeline actif : un dossier "mort" est déplacé vers
  // les archives plutôt que laissé dans la liste active des entreprises.
  const archive = SORTIES_ARCHIVANTES.has(sortie);
  if (archive) archiver(entreprise);

  await db.write();
  res.json({ archive, entreprise: enrichir(entreprise) });
});

// Numéro comparable quel que soit le format ("+33 1 71 13 39 43",
// "01.71.13.39.43" → "171133943").
function chiffresTelephoneComparables(numero) {
  let d = String(numero || "").replace(/\D/g, "");
  if (d.startsWith("0033")) d = d.slice(4);
  else if (d.startsWith("33") && d.length === 11) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  return d;
}

function numerosDeFiche(e) {
  return [e.contact?.telephone, ...(e.contact?.telephonesAlternatifs || []).map((t) => t.numero)].filter(Boolean);
}

// Doublons probables d'une fiche : autres fiches (actives ou archivées) qui
// partagent un numéro de téléphone (principal ou alternatif — ex. même
// standard pour deux sociétés d'un même groupe) ou le même SIREN.
app.get("/api/entreprises/:id/doublons", exigerAuth, chargerEntrepriseAutorisee, (req, res) => {
  const e = req.entreprise;
  const mesNumeros = new Map();
  for (const n of numerosDeFiche(e)) {
    const d = chiffresTelephoneComparables(n);
    if (d.length >= 8) mesNumeros.set(d, n);
  }
  const siren = sirenDe(e);
  const idsArchives = new Set(db.data.archives.map((a) => a.id));
  const doublons = [];
  for (const autre of [...db.data.entreprises, ...db.data.archives]) {
    if (autre.id === e.id) continue;
    const raisons = [];
    if (siren && sirenDe(autre) === siren) raisons.push("même SIREN");
    const numeroCommun = numerosDeFiche(autre).find((n) => mesNumeros.has(chiffresTelephoneComparables(n)));
    if (numeroCommun) raisons.push(`même numéro ${mesNumeros.get(chiffresTelephoneComparables(numeroCommun))}`);
    if (raisons.length === 0) continue;
    doublons.push({
      id: autre.id,
      nom: autre.nom,
      ville: autre.ville || null,
      codePostal: autre.codePostal || null,
      statut: autre.statut,
      archivee: idsArchives.has(autre.id),
      raisons,
      accessible: estVisiblePar(autre, req.utilisateur),
    });
  }
  res.json(doublons.slice(0, 10));
});

// ---- Actions groupées (sélection multiple dans le tableau de bord) ----

// Assignation en masse d'une sélection LIBRE d'entreprises (contrairement à
// /api/lots/:lot/assigner qui vise toute une vague) — réservée aux
// administrateurs, même règle que l'assignation individuelle ci-dessus.
app.post("/api/entreprises/assigner-groupe", exigerAdmin, async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  const utilisateurId = req.body.utilisateurId || null;
  if (ids.length === 0) return res.status(400).json({ error: "Aucune entreprise sélectionnée." });
  if (utilisateurId) {
    const cible = trouverUtilisateurParId(utilisateurId);
    if (!cible || cible.statut !== "valide") {
      return res.status(400).json({ error: "Agent introuvable ou compte non validé." });
    }
  }

  const cibles = db.data.entreprises.filter((e) => ids.includes(e.id));
  for (const e of cibles) {
    if (utilisateurId && utilisateurId !== e.assigneA) {
      e.assignationVue = utilisateurId === req.utilisateur.id;
      e.dateAssignation = new Date().toISOString();
    }
    e.assigneA = utilisateurId;
  }
  await db.write();
  res.json({ nbAssignees: cibles.length, entreprises: cibles.map(enrichir) });
  rechercherNumerosAttribues(utilisateurId, cibles);
});

// Statuts que le changement groupé accepte en plus des issues d'appel et
// sorties de dossier ci-dessus : deux statuts "de repos" sans issue d'appel
// dédiée, utiles pour remettre en masse un lot de dossiers en file d'attente
// (ex. après une réorganisation d'équipe) sans forcer une fausse issue d'appel.
// "numero_invalide" est normalement posé automatiquement par
// /telephone-invalide, mais reste sélectionnable ici (badge de statut
// cliquable, changement groupé) pour qu'un agent puisse aussi le lever/poser
// manuellement sans repasser par le bouton dédié.
const STATUTS_DIRECTS_AUTORISES = new Set(["nouveau", "a_relancer", "numero_invalide", "pdn", "anglais"]);

function libelleStatutGroupe(statut) {
  return ISSUES_APPEL[statut] || SORTIES_DOSSIER[statut] || (STATUTS_DIRECTS_AUTORISES.has(statut) ? statut : null);
}

// Changement de statut en masse sur une sélection libre — ouvert à tout agent
// (pas juste l'admin) mais limité à ce qu'il peut déjà voir/traiter un par un
// (estVisiblePar), donc sans élargir ses droits : juste plus rapide sur un
// lot que de rouvrir chaque fiche. Une seule valeur de statut pour toute la
// sélection ; si elle correspond à une sortie archivante (mort/refus/
// conforme), TOUTE la sélection est archivée d'un coup (même logique que la
// sortie individuelle ci-dessus).
app.post("/api/entreprises/statut-groupe", exigerAuth, async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  const statut = String(req.body.statut || "");
  const libelle = libelleStatutGroupe(statut);
  if (!libelle) return res.status(400).json({ error: "Statut inconnu." });
  if (ids.length === 0) return res.status(400).json({ error: "Aucune entreprise sélectionnée." });

  const estIssueAppel = Boolean(ISSUES_APPEL[statut]);
  const estSortie = Boolean(SORTIES_DOSSIER[statut]);
  const archive = estSortie && SORTIES_ARCHIVANTES.has(statut);

  const entreprisesTouchees = [];
  for (const id of ids) {
    const entreprise = db.data.entreprises.find((e) => e.id === id);
    if (!entreprise || !estVisiblePar(entreprise, req.utilisateur)) continue;

    entreprise.historiqueAppels.unshift({
      id: nanoid(),
      date: new Date().toISOString(),
      type: estIssueAppel ? "appel" : estSortie ? "sortie" : "statut",
      issue: statut,
      issueLabel: `${libelle} (changement groupé)`,
      details: null,
      dateProgrammee: null,
      dureeSecondes: null,
    });
    const ancienStatut = entreprise.statut;
    entreprise.statut = statut;
    // Statut changé sur UNE fiche (menu de statut de la liste ou de la
    // fiche) = un appel dans les KPI ; pas un changement groupé.
    if (ids.length === 1) compterAppelStatut(req.utilisateur.id, entreprise, statut);
    if (archive) archiver(entreprise);
    apresPassageStatut(entreprise, ancienStatut, req.utilisateur);
    entreprisesTouchees.push(enrichir(entreprise));
  }

  if (entreprisesTouchees.length === 0) {
    return res.status(404).json({ error: "Aucune des entreprises sélectionnées n'est accessible." });
  }

  await db.write();
  res.json({ nbTraitees: entreprisesTouchees.length, archive, entreprises: entreprisesTouchees });
});

// Numérisation de la "Fiche de Suivi Prospect" papier : soumise par l'agent
// une fois le prospect qualifié comme prêt à finaliser. Fait basculer
// automatiquement le dossier sur le statut "fiche" (réétiqueté "Fiche
// Potentielle" — voir constants.js côté client et SORTIES_DOSSIER.fiche
// ci-dessus, qui reprend un statut secondaire déjà existant plutôt que d'en
// ajouter un nouveau). N'archive PAS le dossier (contrairement à "conforme/
// refus/mort") : il doit rester visible dans le pipeline actif pour que
// l'administrateur puisse encore agir dessus. La fiche complète est
// conservée (fichesProspection) pour trace/consultation ultérieure.
app.post("/api/entreprises/:id/fiche-prospection", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  const {
    prenom,
    date,
    numeroDossier,
    personneEnChargeNom,
    personneEnChargeFonction,
    nombreTravailleursHandicapes,
    montantTaxesAnnonce,
    montantAFaire,
    remarques,
    unitesManquantes,
    contactEmail,
  } = req.body;

  const fiche = {
    id: nanoid(),
    dateCreation: new Date().toISOString(),
    agentId: req.utilisateur.id,
    agentNom: req.utilisateur.prenom || req.utilisateur.nom || req.utilisateur.email,
    prenom: String(prenom || "").trim(),
    date: date || new Date().toISOString(),
    numeroDossier: String(numeroDossier || "").trim(),
    personneEnChargeNom: String(personneEnChargeNom || "").trim(),
    personneEnChargeFonction: String(personneEnChargeFonction || "").trim(),
    nombreTravailleursHandicapes: Number(nombreTravailleursHandicapes) || 0,
    montantTaxesAnnonce: Number(montantTaxesAnnonce) || 0,
    montantAFaire: Number(montantAFaire) || 0,
    remarques: String(remarques || "").trim(),
    unitesManquantes: Number.isFinite(Number(unitesManquantes)) ? Number(unitesManquantes) : null,
    contactEmail: String(contactEmail || "").trim(),
  };

  entreprise.fichesProspection = entreprise.fichesProspection || [];
  entreprise.fichesProspection.unshift(fiche);
  entreprise.statut = "fiche";

  entreprise.historiqueAppels.unshift({
    id: nanoid(),
    date: new Date().toISOString(),
    type: "sortie",
    issue: "fiche",
    issueLabel: SORTIES_DOSSIER.fiche,
    details:
      `Client Potentiel (CP) qualifié par ${fiche.agentNom}` +
      (fiche.numeroDossier ? ` (dossier n°${fiche.numeroDossier})` : "") +
      ` — ${fiche.nombreTravailleursHandicapes} travailleur(s) handicapé(s)` +
      (fiche.unitesManquantes != null ? `, ${fiche.unitesManquantes} unité(s) manquante(s)` : "") +
      `, contribution estimée ${fiche.montantTaxesAnnonce} €` +
      (fiche.montantAFaire ? `, solution EA/ESAT/TIH ≈ ${fiche.montantAFaire} € HT` : "") +
      (fiche.contactEmail ? `, dossier à envoyer à ${fiche.contactEmail}` : "") +
      "." +
      (fiche.remarques ? ` Remarques : ${fiche.remarques}` : ""),
    dateProgrammee: null,
    dureeSecondes: null,
  });

  await db.write();
  res.status(201).json(enrichir(entreprise));
});

// Ajoute un commentaire libre (messagerie / historique)
app.post("/api/entreprises/:id/commentaires", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;

  const { texte, auteur } = req.body;
  if (!texte || !texte.trim()) {
    return res.status(400).json({ error: "Le commentaire ne peut pas être vide" });
  }

  const commentaire = {
    id: nanoid(),
    date: new Date().toISOString(),
    auteur: auteur || "Philippe",
    texte: texte.trim(),
  };

  entreprise.commentaires.unshift(commentaire);
  await db.write();
  res.json(enrichir(entreprise));
});

// Suivi d'appel (appelé, à rappeler, à jour, personne à recontacter).
enregistrerRoutesSuiviAppel(app, { exigerAuth, chargerEntrepriseAutorisee, enrichir });

// Espace IA (assistant de correction de contact) : un agent signale un
// numéro non attribué/invalide. Faute d'API de téléphonie payante (Pappers)
// configurée, l'assistant ne devine pas un numéro : il flague le contact,
// bascule le statut du dossier sur "numero_invalide" (visible immédiatement
// dans le tableau — voir STATUTS côté client) et journalise l'anomalie dans
// l'historique, pendant que le frontend déclenche une recherche IA de
// substitution et propose des pistes de recherche externes prêtes à cliquer.
app.post("/api/entreprises/:id/telephone-invalide", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;

  const ancienNumero = entreprise.contact?.telephone || "(aucun)";
  entreprise.contact = { ...entreprise.contact, telephoneInvalide: true };
  entreprise.statut = "numero_invalide";
  entreprise.historiqueAppels.unshift({
    id: nanoid(),
    date: new Date().toISOString(),
    type: "statut",
    issue: "numero_invalide",
    issueLabel: "Numéro invalide",
    details: `Numéro signalé non attribué/invalide (${ancienNumero}).`,
    dateProgrammee: null,
    dureeSecondes: null,
  });
  entreprise.commentaires.unshift({
    id: nanoid(),
    date: new Date().toISOString(),
    auteur: "Assistant IA",
    texte: `Numéro signalé non attribué/invalide (${ancienNumero}). Recherche d'un contact alternatif recommandée — voir les pistes proposées dans la fiche.`,
  });

  await db.write();
  res.json(enrichir(entreprise));
});

// Recherche IA (Claude / Anthropic + recherche web) d'un numéro/contact
// alternatif ET d'une catégorie de secteur suggérée, quand le numéro
// enregistré a été signalé invalide. Optionnelle (ANTHROPIC_API_KEY) et
// protégée par une session valide même si les autres routes
// /api/entreprises ne le sont pas ici : chaque appel déclenche un appel
// facturé à l'API Anthropic, à ne pas laisser accessible sans authentification.
// Renvoie une PROPOSITION seulement — voir rechercheContact.js : rien n'est
// écrit en base ici, l'agent doit valider via le formulaire existant
// (numéro : POST .../telephone-invalide puis PATCH ; catégorie : PATCH
// categorieForcee) avant que ça n'affecte la fiche.
app.post("/api/entreprises/:id/rechercher-contact", exigerAdmin, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;

  if (!estRechercheContactIaConfiguree()) {
    return res.status(503).json({ error: "Recherche IA non configurée (renseignez ANTHROPIC_API_KEY ou GEMINI_API_KEY)." });
  }

  try {
    const resultat = await rechercherContactAlternatif(entreprise);
    const morceaux = [];
    if (resultat.telephone) {
      morceaux.push(
        `numéro proposé ${resultat.telephone}${resultat.contact ? ` (contact : ${resultat.contact})` : ""} — confiance ${resultat.confiance}${resultat.source ? `, source : ${resultat.source}` : ""}`
      );
    }
    if (resultat.secteurCategorieLabel) {
      morceaux.push(`catégorie suggérée : ${resultat.secteurCategorieLabel}`);
    }
    const estAnnuaireAdmin = resultat.outil === "annuaire_administration";
    entreprise.commentaires.unshift({
      id: nanoid(),
      date: new Date().toISOString(),
      auteur: estAnnuaireAdmin ? "Annuaire de l'administration" : "Assistant IA",
      texte: morceaux.length
        ? `${estAnnuaireAdmin ? "Annuaire officiel de l'administration" : "Recherche IA"} : ${morceaux.join(" ; ")}. À valider avant application.`
        : "Recherche IA : aucune information fiable trouvée.",
    });
    await db.write();
    res.json(resultat);
  } catch (e) {
    console.error(`[ia] Échec de recherche de contact pour ${entreprise.nom} :`, JSON.stringify(detailErreurIa(e)));
    const statutHttp = e.code === "IA_NON_CONFIGUREE" ? 503 : e.code === "TIMEOUT_MANUEL" ? 504 : 502;
    res.status(statutHttp).json(corpsErreurIa(e));
  }
});

// Assistant conversationnel "Contact nominatif" (chatbot de l'Espace IA) :
// l'agent pose une question libre ("Qui contacter pour la comptabilité ?")
// et reçoit une réponse nominative si une source fiable en confirme une.
// Ne persiste RIEN ici — voir poserQuestionContact : c'est une simple
// consultation, l'enregistrement (commentaire + association du contact) se
// fait via les routes existantes /commentaires et PATCH une fois l'agent
// satisfait de la réponse, pour ne jamais écrire une identité non validée.
app.post("/api/entreprises/:id/question-contact-ia", exigerAdmin, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  const question = String(req.body.question || "").trim();
  if (!question) return res.status(400).json({ error: "Question vide." });
  if (question.length > 500) return res.status(400).json({ error: "Question trop longue (500 caractères maximum)." });

  if (!estRechercheIaConfiguree()) {
    return res.status(503).json({ error: "Recherche IA non configurée (renseignez ANTHROPIC_API_KEY)." });
  }

  try {
    const resultat = await poserQuestionContact(entreprise, question);
    res.json(resultat);
  } catch (e) {
    console.error(`[ia] Échec de la question contact pour ${entreprise.nom} :`, JSON.stringify(detailErreurIa(e)));
    const statutHttp = e.code === "IA_NON_CONFIGUREE" ? 503 : e.code === "TIMEOUT_MANUEL" ? 504 : 502;
    res.status(statutHttp).json(corpsErreurIa(e));
  }
});

// Barème de contribution "par unité manquante" au SMIC actuel — alimente
// l'outil interne "ESAT Tremplin / TIH" du CRM (voir PanelEsatTremplin.jsx) :
// mêmes tranches et mêmes montants que le simulateur public et les fiches
// (calculerObligationOeth), pour qu'un agent cite toujours le bon chiffre en
// appel sans calculatrice ni risque d'écart avec le reste du CRM.
app.get("/api/oeth/bareme", exigerAuth, (req, res) => {
  res.json(baremeParUnite());
});

// Assistant général du CRM (AssistantDomaineCrm.jsx, bouton flottant au-dessus
// du chat d'équipe) : question libre de connaissance métier OETH /
// contribution / surcontribution / ESAT Tremplin / TIH, OU question sur
// l'utilisation du CRM lui-même ; sans lien avec une entreprise précise (le
// contexte envoyé n'indique que si une fiche est ouverte et son statut, pour
// adapter la réponse) — voir repondreQuestionDomaine (chiffres toujours issus
// de oeth.js, jamais inventés par le modèle).
// Assistance (Assist) : ouverte à TOUS les comptes depuis octobre 2026, à la
// demande du responsable — mais plafonnée à QUOTA_ASSIST_JOUR questions par
// agent et par jour (les administrateurs sans limite) : chaque question est
// un appel Claude payant (petit : pas de recherche web), et un incident de
// coût a déjà eu lieu avec des appels déclenchés par les agents.
const QUOTA_ASSIST_JOUR = 30;
const questionsAssistParJour = new Map();

app.post("/api/assistant-domaine", exigerAuth, async (req, res) => {
  const question = String(req.body.question || "").trim();
  if (!question) return res.status(400).json({ error: "Question vide." });
  if (question.length > 500) return res.status(400).json({ error: "Question trop longue (500 caractères maximum)." });
  if (!estAdmin(req.utilisateur)) {
    const cleJour = `${req.utilisateur.id}:${new Date().toISOString().slice(0, 10)}`;
    const deja = questionsAssistParJour.get(cleJour) || 0;
    if (deja >= QUOTA_ASSIST_JOUR) {
      return res.status(429).json({
        error: `Limite de ${QUOTA_ASSIST_JOUR} questions par jour atteinte. Elle se remet à zéro demain ; en attendant, consultez l'Argumentaire ou le Script de vente.`,
      });
    }
    questionsAssistParJour.set(cleJour, deja + 1);
  }

  if (!estRechercheIaConfiguree()) {
    return res.status(503).json({ error: "Recherche IA non configurée (renseignez ANTHROPIC_API_KEY)." });
  }

  const contexteBrut = req.body.contexte && typeof req.body.contexte === "object" ? req.body.contexte : {};
  const contexte = {
    ficheOuverte: Boolean(contexteBrut.ficheOuverte),
    statutFiche: typeof contexteBrut.statutFiche === "string" ? contexteBrut.statutFiche.slice(0, 40) : null,
  };

  try {
    const resultat = await repondreQuestionDomaine(question, contexte);
    res.json(resultat);
  } catch (e) {
    console.error(`[ia] Échec de l'assistant domaine :`, JSON.stringify(detailErreurIa(e)));
    const statutHttp = e.code === "IA_NON_CONFIGUREE" ? 503 : e.code === "TIMEOUT_MANUEL" ? 504 : 502;
    res.status(statutHttp).json(corpsErreurIa(e));
  }
});

// Dictaphone IA (compte-rendu d'appel) : la transcription est faite côté
// client (Web Speech API, voir DicteeCommentaire.jsx) — cette route ne fait
// qu'analyser le TEXTE déjà transcrit pour en tirer un compte-rendu propre
// et d'éventuels contacts nominatifs cités pendant l'appel. Aucun outil de
// recherche web (voir analyserDictee) : jamais de recherche internet à
// partir du contenu d'un appel privé. Ne persiste RIEN — l'agent valide et
// enregistre explicitement (commentaire + association du contact) via les
// routes existantes une fois satisfait du résultat.
app.post("/api/entreprises/:id/dictee-ia", exigerAdmin, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  const transcription = String(req.body.transcription || "").trim();
  if (!transcription) return res.status(400).json({ error: "Dictée vide." });
  if (transcription.length > 4000) {
    return res.status(400).json({ error: "Dictée trop longue (4000 caractères maximum)." });
  }

  if (!estRechercheIaConfiguree()) {
    return res.status(503).json({ error: "Recherche IA non configurée (renseignez ANTHROPIC_API_KEY)." });
  }

  try {
    const resultat = await analyserDictee(entreprise, transcription);
    res.json(resultat);
  } catch (e) {
    console.error(`[ia] Échec d'analyse de dictée pour ${entreprise.nom} :`, JSON.stringify(detailErreurIa(e)));
    const statutHttp = e.code === "IA_NON_CONFIGUREE" ? 503 : e.code === "TIMEOUT_MANUEL" ? 504 : 502;
    res.status(statutHttp).json(corpsErreurIa(e));
  }
});

// Génération d'un e-mail de relance/prospection sur demande explicite de
// l'agent (bouton dédié dans MessagerieMail.jsx) — jamais automatique.
// Personnalise le brouillon avec les données déjà connues du CRM (secteur,
// chiffres OETH, interlocuteur, historique d'échange) : pas d'appel à
// l'outil de recherche web ici, voir rechercheContact.js. Renvoie une
// PROPOSITION (objet + corps) qui pré-remplit le formulaire d'envoi
// existant côté client ; rien n'est envoyé ni journalisé par cette route,
// l'agent relit et clique lui-même sur "Envoyer".
app.post("/api/entreprises/:id/generer-email", exigerAdmin, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = enrichir(req.entreprise);

  // Le prompt (construirePromptEmail) est bâti sur les données et le ton
  // OETH : hors de cet espace, il produirait un texte hors sujet tout en
  // consommant du crédit IA pour rien (voir le même garde-fou sur
  // fichesSansTelephone).
  if (espaceDe(entreprise) !== "oeth") {
    return res.status(400).json({ error: "Génération d'e-mail par IA non disponible pour cet espace." });
  }

  if (!estRechercheIaConfiguree()) {
    return res.status(503).json({ error: "Recherche IA non configurée (renseignez ANTHROPIC_API_KEY)." });
  }

  try {
    const resultat = await genererEmailProspection(entreprise);
    res.json(resultat);
  } catch (e) {
    console.error(`[ia] Échec de génération d'e-mail pour ${entreprise.nom} :`, JSON.stringify(detailErreurIa(e)));
    const statutHttp = e.code === "IA_NON_CONFIGUREE" ? 503 : e.code === "TIMEOUT_MANUEL" ? 504 : 502;
    res.status(statutHttp).json(corpsErreurIa(e));
  }
});

// Diagnostic admin : la liste des modèles Anthropic réellement disponibles
// pour ANTHROPIC_API_KEY. À utiliser si ANTHROPIC_MODEL tombe en erreur
// "not found" après une dépréciation de modèle : plutôt que deviner un
// nouveau nom, on demande directement à l'API la valeur exacte à mettre
// dans ANTHROPIC_MODEL sur Render.
app.get("/api/ia/modeles-disponibles", exigerAdmin, async (req, res) => {
  try {
    const modeles = await listerModelesDisponibles();
    res.json({ modeles });
  } catch (e) {
    const statutHttp = e.code === "IA_NON_CONFIGUREE" ? 503 : 502;
    res.status(statutHttp).json(corpsErreurIa(e));
  }
});

// Rapport PDF téléchargeable depuis la fiche entreprise (bouton "Télécharger
// le rapport PDF") — indicateurs OETH + statut/historique de prospection.
// Document DISTINCT du PDF joint aux mails (pdfSynthese.js) : celui-ci
// contient un suivi interne (issues d'appel, notes) à ne jamais envoyer
// automatiquement au prospect lui-même — voir la note en tête de
// pdfRapport.js. Streamé directement, rien n'est stocké côté serveur.
app.get("/api/entreprises/:id/rapport-pdf", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = enrichir(req.entreprise);
  try {
    const pdf = await genererRapportPdf({
      entreprise,
      oeth: entreprise.oeth,
      categorie: entreprise.categorie,
      poleInfo: { email: adresseMailPole(), telephone: telephonePole() },
      genereParNom: req.utilisateur.prenom || req.utilisateur.nom || req.utilisateur.email,
    });
    const nomFichier = `rapport-${(entreprise.nom || "entreprise").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${nomFichier}"`);
    res.send(pdf);
  } catch (e) {
    console.error(`[pdf] Échec de génération du rapport pour ${entreprise.nom} :`, e.message);
    res.status(500).json({ error: "Impossible de générer le rapport PDF." });
  }
});

// Boîte mail connectée (IMAP/SMTP) : indique si elle est configurée, et
// l'adresse du pôle pour l'affichage côté frontend. Pas de exigerAuth ici
// (appelé aussi depuis la vitrine publique, non connectée) : on lit
// directement l'en-tête X-Espace (posé par installerEnteteEspace côté
// client, voir espace.js) plutôt que d'utiliser espaceDeRequete, qui
// renverrait toujours l'espace par défaut sans req.utilisateur. Un espace
// avec sa propre boîte (voir mailDeEspace, espaces.js — ex: Eco Smart
// France pour CEE) l'affiche à la place de la boîte partagée du pôle.
app.get("/api/emails/statut", (req, res) => {
  const espace = listeEspaces().find((e) => e.id === String(req.get("x-espace") || req.query.espace || "").trim());
  const mailEspace = espace ? mailDeEspace(espace.id) : undefined;
  res.json({
    configuree: estEnvoiConfigure(mailEspace),
    adresse: adresseMailPole(mailEspace),
    signature: signatureMail(),
    telephone: telephonePole(),
  });
});

// Notification globale (nombre de mails non lus par entreprise), pour
// afficher un badge/pop-up dans le CRM sans avoir à ouvrir chaque fiche —
// limitée aux dossiers visibles par l'utilisateur connecté ET à l'espace
// affiché (sinon un compte admin verrait ses mails OETH comptés dans le
// badge pendant qu'il consulte l'espace CEE, et inversement).
app.get("/api/emails/non-lus", exigerAuth, (req, res) => {
  const espace = espaceDeRequete(req);
  const parEntreprise = [];
  let total = 0;
  for (const e of db.data.entreprises) {
    if (espaceDe(e) !== espace || !estVisiblePar(e, req.utilisateur)) continue;
    const nonLus = (e.emails || []).filter((m) => m.direction === "recu" && !m.lu).length;
    if (nonLus > 0) {
      parEntreprise.push({ id: e.id, nom: e.nom, count: nonLus });
      total += nonLus;
    }
  }
  res.json({ total, parEntreprise });
});

// Marque comme lus tous les mails reçus d'une entreprise (à l'ouverture du fil).
app.post("/api/entreprises/:id/emails/lu", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  for (const m of entreprise.emails || []) {
    if (m.direction === "recu") m.lu = true;
  }
  await db.write();
  res.json(enrichir(entreprise));
});

// Pièces jointes libres sur un mail (voir « Nouveau message » dans la Boîte
// mail) : jamais écrites sur disque, seulement gardées en mémoire le temps de
// l'envoi (la synthèse PDF, plus bas, fonctionne déjà ainsi) — un brouillon
// ne les conserve donc pas (voir POST .../brouillons), la base lowdb
// sérialise tout le fichier à chaque écriture et des pièces jointes en
// base64 l'alourdiraient beaucoup trop.
const uploadPiecesJointesMail = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
}).array("piecesJointes", 5);
// Erreur multer (fichier/nombre trop grand) renvoyée proprement au lieu de
// planter la requête ; sur un corps JSON classique (MessagerieMail.jsx),
// multer ne reconnaît pas le Content-Type et appelle next() sans y toucher.
function avecPiecesJointesMail(req, res, next) {
  uploadPiecesJointesMail(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || "Pièce jointe invalide (5 maximum, 10 Mo chacune)." });
    next();
  });
}

// Décodage de champs communs aux deux routes d'envoi ci-dessous — un corps
// JSON classique les a déjà au bon type, un multipart/form-data (pièces
// jointes) les livre en texte brut.
const EMAIL_VALIDE_MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const aBooleenMail = (v) => v === true || v === "true" || v === "1" || v === "on";
const tableauCcMail = (v) => {
  if (Array.isArray(v)) return v;
  if (typeof v !== "string" || !v.trim()) return [];
  try {
    const parse = JSON.parse(v);
    return Array.isArray(parse) ? parse : [v];
  } catch {
    return v.split(/[,;]/).map((a) => a.trim()).filter(Boolean);
  }
};

// Bandeau du pôle (voir emailOfficiel.js) : utilisé à l'envoi réel ET pour
// l'aperçu (voir .../emails/apercu ci-dessous) — jamais deux implémentations
// à garder synchronisées. `rendezVous`/`dossier` : liens réels de la fiche
// (jeton créé au premier appel, voir lienRendezVousClient/lienFicheClient),
// à enregistrer par l'appelant si `.cree`.
function construireMiseEnPageOfficielle({ entreprise, corps, espaceEntreprise, mailEnvoi, joindrePdf }) {
  const rendezVous = lienRendezVousClient(entreprise);
  const dossier = espaceEntreprise === "oeth" ? lienFicheClient(entreprise) : null;
  const html =
    espaceEntreprise === "oeth"
      ? genererEmailOfficielHtml({
          entreprise,
          corps,
          poleInfo: { email: adresseMailPole(mailEnvoi), telephone: telephonePole() },
          lienRendezVous: rendezVous.url,
          lienDossier: dossier.url,
          avecPdf: Boolean(joindrePdf),
        })
      : genererEmailOfficielHtmlCee({
          entreprise,
          corps,
          poleInfo: { email: adresseMailPole(mailEnvoi), telephone: telephonePole() },
          lienRendezVous: rendezVous.url,
        });
  return { html, rendezVous, dossier };
}

// Envoie un mail réel au contact de l'entreprise depuis l'adresse unique du
// pôle (contact@oeth-fiph.fr), avec une signature qui engage nommément
// l'agent connecté, journalise l'envoi dans le fil de messagerie ET dans
// l'historique du dossier, et bascule son statut sur "Mail". Accepte un
// corps JSON classique (MessagerieMail.jsx, fiche déjà ouverte) ou un
// multipart/form-data avec pièces jointes (« Nouveau message » dans la
// Boîte mail) — dans ce second cas les champs arrivent en texte brut
// (booléens/tableaux à re-décoder, voir aBooleenMail/tableauCcMail
// ci-dessus). Extrait en fonction nommée : POST .../envoyer ci-dessous
// l'appelle directement une fois `req.entreprise` déjà fixé (fiche connue),
// et POST /api/boite-mail/envoyer (sans fiche choisie à l'avance) la
// réutilise telle quelle dès qu'il en a trouvé une pour l'adresse tapée.
async function traiterEnvoiMail(req, res) {
  const entreprise = req.entreprise;
  // Qui peut ENVOYER un mail sur cette fiche : l'agent assigné, son binôme,
  // son superviseur, un administrateur — ou tout le monde si personne n'est
  // assigné. Un manager qui ne fait que VOIR la fiche grâce à la visibilité
  // d'équipe (voir estVisibleParEquipe) n'est volontairement PAS inclus ici :
  // s'il veut répondre à la place de l'agent, il doit se faire ajouter comme
  // binôme (geste visible, tracé sur la fiche) plutôt que d'écrire au client
  // en silence sans que l'agent titulaire ne le sache.
  const u = req.utilisateur;
  if (!estAdmin(u) && entreprise.assigneA && entreprise.assigneA !== u.id && entreprise.binomeId !== u.id && entreprise.superviseurId !== u.id) {
    const agent = nomUtilisateur(entreprise.assigneA);
    // Champs structurés (pas seulement le texte) pour que le client propose
    // directement "Se mettre en binôme" (voir POST .../binome ci-dessus) sans
    // que l'agent ait à retrouver la fiche lui-même.
    return res.status(403).json({
      error: `Cette fiche est suivie par ${
        agent || "un autre agent"
      } : mettez-vous en binôme pour pouvoir envoyer un mail sur ce dossier, ou passez par un administrateur.`,
      ficheId: entreprise.id,
      agentId: entreprise.assigneA,
      agentNom: agent,
    });
  }
  // La synthèse PDF de contribution n'a de sens que dans l'espace OETH. La
  // mise en page officielle existe aussi pour CEE (voir emailOfficiel.js,
  // genererEmailOfficielHtmlCee) mais avec un bandeau/mentions différents :
  // imposé ici indépendamment de ce qu'envoie le client, pour qu'aucun envoi
  // ne puisse porter les mentions d'un autre espace par erreur.
  const espaceEntreprise = espaceDe(entreprise);
  const ESPACES_AVEC_FORMAT_OFFICIEL = new Set(["oeth", "cee"]);

  const corpsRequete = req.body || {};
  // Synthèse PDF : optionnelle, jointe seulement si l'agent coche la case.
  const {
    objet,
    corps,
    destinataire,
    // "generale" (par défaut) : boîte de l'équipe de la fiche, ou boîte
    // partagée du pôle si l'équipe n'en a pas de propre (voir mailDeEquipe).
    // "personnelle" : boîte mail propre à l'agent connecté (voir mailPersonnel
    // dans auth.js) — ex. un manager qui reprend un dossier en direct ; à
    // partir de cet envoi, les réponses du client arrivent dans SA boîte, plus
    // dans la boîte générale (comportement normal du mail : la réponse suit
    // l'adresse qui a envoyé le dernier message, pas un réglage à part).
    depuis = "generale",
  } = corpsRequete;
  const joindrePdfDemande = aBooleenMail(corpsRequete.joindrePdf);
  const formatOfficielDemande = aBooleenMail(corpsRequete.formatOfficiel);
  const testVersMoi = aBooleenMail(corpsRequete.testVersMoi);
  const cc = tableauCcMail(corpsRequete.cc);
  const joindrePdf = joindrePdfDemande && espaceEntreprise === "oeth";
  const formatOfficiel = formatOfficielDemande && ESPACES_AVEC_FORMAT_OFFICIEL.has(espaceEntreprise);
  if (!objet?.trim() || !corps?.trim()) {
    return res.status(400).json({ error: "Objet et corps du mail requis." });
  }
  // « M'envoyer un test » : réservé au super-administrateur (les agents et
  // administrateurs cliquaient dessus par erreur au lieu d'Envoyer).
  if (testVersMoi && req.utilisateur.role !== "super_admin") {
    return res.status(403).json({ error: "L'envoi de test est réservé au super-administrateur." });
  }

  // Le destinataire choisi côté agent (voir le sélecteur dans MessagerieMail.jsx)
  // doit être une adresse réellement connue pour cette entreprise — principale
  // ou parmi les alternatifs gérés dans "Informations structure" (voir
  // GestionEmails.jsx) — jamais une adresse arbitraire non liée au dossier.
  const emailsConnus = [
    entreprise.contact?.email,
    ...(entreprise.contact?.emailsAlternatifs || []).map((a) => a.email),
  ].filter(Boolean);
  // `testVersMoi` : aperçu réel envoyé à l'adresse du compte connecté
  // (jamais une adresse arbitraire), sans rien inscrire sur la fiche.
  // Adresse tapée par l'agent dans la boîte mail (fiche sans e-mail, ou
  // « Autre adresse… ») : acceptée si son format est correct, puis
  // enregistrée sur la fiche après l'envoi (principale si la fiche n'en a
  // pas, sinon secondaire).
  const EMAIL_VALIDE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const saisie = typeof destinataire === "string" ? destinataire.trim() : "";
  const nouvelleAdresse =
    saisie && EMAIL_VALIDE.test(saisie) && !emailsConnus.some((e) => e.toLowerCase() === saisie.toLowerCase()) ? saisie : null;
  const destinataireFinal = testVersMoi
    ? req.utilisateur.email
    : destinataire && emailsConnus.includes(destinataire)
      ? destinataire
      : nouvelleAdresse || (EMAIL_VALIDE.test(entreprise.contact?.email || "") ? entreprise.contact.email : null);
  if (!destinataireFinal) {
    return res.status(400).json({ error: "Aucune adresse mail connue pour ce contact." });
  }
  // Adresse désinscrite (lien « Se désinscrire » d'une campagne) : on ne lui
  // écrit plus, même à la main.
  if (!testVersMoi && estDesinscrit(destinataireFinal)) {
    return res.status(400).json({ error: `${destinataireFinal} s'est désinscrit de nos e-mails : contactez-le par téléphone.` });
  }

  // Copie (CC) : autres adresses de la fiche, ou adresses données par
  // l'interlocuteur et saisies par l'agent (format vérifié, 5 au plus). Les
  // nouvelles sont ajoutées à la fiche après l'envoi. Jamais en copie d'un
  // envoi de test.
  const copies = [];
  for (const brute of Array.isArray(cc) ? cc : []) {
    const adresse = String(brute || "").trim();
    if (!adresse) continue;
    if (!EMAIL_VALIDE.test(adresse)) return res.status(400).json({ error: `Adresse en copie invalide : ${adresse}` });
    const deja = [destinataireFinal, ...copies].some((a) => a.toLowerCase() === adresse.toLowerCase());
    if (!deja) copies.push(adresse);
  }
  if (copies.length > 5) return res.status(400).json({ error: "5 adresses en copie au maximum." });
  const copiesEnvoi = testVersMoi ? [] : copies;

  // Nom d'expéditeur normalisé et uniforme sur tous les envois : uniquement
  // l'identité générale du pôle, jamais le nom de l'agent (voir mailSignature.js
  // côté client pour le même bloc dans le corps du mail). L'adresse d'envoi
  // reste celle de la boîte partagée du pôle, SAUF si l'équipe de cette
  // fiche a sa propre boîte configurée (voir equipes.js, mailDeEquipe), ou si
  // l'agent a choisi d'envoyer depuis sa boîte personnelle (`depuis`
  // ci-dessus, voir mailPersonnel dans auth.js) — dans ces cas l'envoi et les
  // réponses du client passent par cette boîte-là, pas celle du pôle.
  // Hors OETH (espace CEE) : nom confirmé par le partenaire le 2026-10-27
  // (voir scriptVente.js, SECTIONS_CEE), celui utilisé par les agents au
  // téléphone sur ce dossier.
  const mailPerso = mailPersoPourEnvoi(req.utilisateur, depuis);
  if (depuis === "personnelle" && !mailPersonnel(req.utilisateur)) {
    return res.status(400).json({
      error: "Aucune boîte mail personnelle n'est configurée pour votre compte — demandez à un administrateur de la configurer (page « Gestion des accès »).",
    });
  }
  const mailEnvoi = mailPerso || mailDeFiche(entreprise);
  const nomExpediteur =
    espaceEntreprise === "oeth"
      ? determinerCollecteur(entreprise) === "FIPHFP"
        ? "Pôle FIPHFP"
        : "Pôle OETH / AGEFIPH"
      : "Eco Smart France";

  // PDF de synthèse OETH (voir pdfSynthese.js), joint seulement quand l'agent
  // coche la case : les montants sont d'abord présentés au téléphone. Vient
  // s'ajouter aux pièces jointes libres déposées dans le formulaire (voir
  // avecPiecesJointesMail ci-dessus), 5 au total, jamais écrites sur disque.
  const piecesJointes = [];
  const piecesJointesEnvoi = [];
  if (joindrePdf) {
    const pdf = await genererSynthesePdf({
      entreprise,
      oeth: calculerObligationOeth(entreprise),
      poleInfo: { email: adresseMailPole(mailEnvoi), telephone: telephonePole() },
    });
    const nomFichier = `synthese-oeth-${(entreprise.nom || "entreprise").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`;
    piecesJointesEnvoi.push({ filename: nomFichier, content: pdf, contentType: "application/pdf" });
    piecesJointes.push({ nom: nomFichier, taille: pdf.length });
  }
  for (const f of req.files || []) {
    piecesJointesEnvoi.push({ filename: f.originalname, content: f.buffer, contentType: f.mimetype });
    piecesJointes.push({ nom: f.originalname, taille: f.size });
  }

  // Mise en page officielle (voir emailOfficiel.js et construireMiseEnPageOfficielle
  // ci-dessus) : bandeau du pôle et bouton « Parler à un conseiller », qui
  // mène à la page de prise de rendez-vous de cette fiche (voir vitrineRdv.js)
  // — le client choisit un créneau et l'agent est prévenu. Le texte brut
  // reste envoyé en version alternative, avec le même lien.
  const { html, rendezVous, dossier } = formatOfficiel
    ? construireMiseEnPageOfficielle({ entreprise, corps, espaceEntreprise, mailEnvoi, joindrePdf })
    : { html: undefined, rendezVous: null, dossier: null };

  try {
    await envoyerMail({
      to: destinataireFinal,
      cc: copiesEnvoi,
      subject: testVersMoi ? `[TEST] ${objet}` : objet,
      text: rendezVous
        ? dossier
          ? `${corps}\n\nCalculer ma contribution et mettre à jour mon dossier OETH : ${dossier.url}` +
            `\nVous préférez en parler de vive voix ? Choisir un créneau avec un conseiller : ${rendezVous.url}`
          : `${corps}\n\nVous préférez en parler de vive voix ? Choisir un créneau avec un conseiller : ${rendezVous.url}`
        : corps,
      html,
      fromName: nomExpediteur,
      attachments: piecesJointesEnvoi,
      // Mail de prospection vers une entreprise externe (pas un mail
      // transactionnel de compte) : ajoute l'en-tête List-Unsubscribe
      // attendu par Gmail/Yahoo pour ce type d'envoi (voir mail.js).
      listeDiffusion: true,
      mailEquipe: mailEnvoi,
    });
  } catch (e) {
    const statutHttp = e.code === "MAIL_NON_CONFIGURE" ? 503 : 502;
    return res.status(statutHttp).json({ error: e.message });
  }
  if (testVersMoi) {
    // Lien du test valable lui aussi : le jeton créé doit survivre à un redémarrage.
    if (rendezVous?.cree) await db.write();
    return res.json({ test: true, destinataire: destinataireFinal });
  }
  // Qui prévenir si le client réserve (fiche non assignée), et à quelle
  // adresse lui confirmer son rendez-vous.
  if (rendezVous) {
    entreprise.rdvClient.envoyePar = req.utilisateur.id;
    entreprise.rdvClient.email = destinataireFinal;
    entreprise.rdvClient.dateEnvoi = new Date().toISOString();
  }

  entreprise.emails = entreprise.emails || [];
  entreprise.emails.unshift({
    id: nanoid(),
    direction: "envoye",
    de: adresseMailPole(mailEnvoi),
    a: destinataireFinal,
    ...(copiesEnvoi.length ? { cc: copiesEnvoi } : {}),
    objet,
    corps,
    piecesJointes,
    date: new Date().toISOString(),
    lu: true,
  });

  // Suivi des réponses : journalise l'envoi dans l'historique du dossier
  // (même mécanisme que les issues d'appel) et bascule le statut sur "Mail"
  // pour que le dossier ressorte dans les relances à suivre.
  entreprise.historiqueAppels = entreprise.historiqueAppels || [];
  entreprise.historiqueAppels.unshift({
    id: nanoid(),
    date: new Date().toISOString(),
    type: "mail",
    issue: "mail",
    issueLabel: ISSUES_APPEL.mail,
    details: objet,
    dateProgrammee: null,
    dureeSecondes: null,
  });
  entreprise.statut = "mail";
  entreprise.contact = entreprise.contact || {};
  if (nouvelleAdresse) ajouterEmailFiche(entreprise.contact, nouvelleAdresse, "Ajoutée depuis la boîte mail");
  for (const adresse of copiesEnvoi) ajouterEmailFiche(entreprise.contact, adresse, "Ajoutée en copie d'un mail");
  // Un envoi réussi depuis un brouillon le fait disparaître (voir POST/DELETE
  // .../brouillons plus bas) — jamais sur un simple test à soi-même.
  if (corpsRequete.brouillonId) {
    entreprise.brouillons = (entreprise.brouillons || []).filter((b) => b.id !== corpsRequete.brouillonId);
  }

  await db.write();
  res.json(enrichir(entreprise));
}

app.post("/api/entreprises/:id/emails/envoyer", exigerAuth, chargerEntrepriseAutorisee, avecPiecesJointesMail, traiterEnvoiMail);

// Envoi depuis la Boîte mail quand l'agent tape directement une adresse
// sans être passé par la recherche de fiche (voir NouveauMessage côté
// client) : si elle correspond déjà à une fiche visible par l'agent
// (voir trouverFicheExpediteur), même traitement complet que ci-dessus
// (gabarit, PDF, historique…). Si la fiche existe mais n'est assignée à
// personne, l'agent se l'attribue automatiquement en envoyant (premier
// arrivé, premier servi) plutôt que de rester bloqué sur un prospect que
// personne ne suit. Si aucune fiche ne correspond, le mail part quand même,
// en texte brut (le gabarit et la synthèse PDF ont besoin d'une fiche
// réelle), et reste dans « À rattacher » — réservé à l'agent qui vient de
// l'envoyer (voir peutGererNonRattache, boiteMail.js) pour le relier à une
// fiche plus tard.
app.post("/api/boite-mail/envoyer", exigerAuth, avecPiecesJointesMail, async (req, res) => {
  const destinataire = String((req.body || {}).destinataire || "").trim();
  if (!EMAIL_VALIDE_MAIL.test(destinataire)) {
    return res.status(400).json({ error: "Adresse du destinataire invalide." });
  }
  const fiche = trouverFicheExpediteur(destinataire);
  if (fiche && db.data.entreprises.includes(fiche)) {
    // Fiche existante mais sans agent : premier arrivé, premier servi — elle
    // devient celle de l'agent qui vient d'écrire, plutôt que de rester
    // bloquée sur un prospect que personne ne suit. Si elle appartient déjà
    // à quelqu'un d'autre, c'est traiterEnvoiMail ci-dessous qui bloque
    // l'envoi (même règle que pour un mail composé depuis la fiche ouverte).
    if (!fiche.assigneA) {
      fiche.assigneA = req.utilisateur.id;
      fiche.assignationVue = true;
      fiche.dateAssignation = new Date().toISOString();
      fiche.commentaires = Array.isArray(fiche.commentaires) ? fiche.commentaires : [];
      fiche.commentaires.unshift({
        id: nanoid(),
        date: new Date().toISOString(),
        auteur: "Système",
        texte: `Fiche attribuée automatiquement à ${
          req.utilisateur.prenom || req.utilisateur.email
        } suite à l'envoi d'un mail depuis la Boîte mail (adresse sans agent).`,
      });
    }
    req.entreprise = fiche;
    return traiterEnvoiMail(req, res);
  }

  // Aucune fiche ne correspond : envoi simple, sans gabarit ni synthèse PDF.
  const corpsRequete = req.body || {};
  const objet = corpsRequete.objet;
  const corps = corpsRequete.corps;
  if (!objet?.trim() || !corps?.trim()) {
    return res.status(400).json({ error: "Objet et corps du mail requis." });
  }
  if (estDesinscrit(destinataire)) {
    return res.status(400).json({ error: `${destinataire} s'est désinscrit de nos e-mails : contactez-le par téléphone.` });
  }
  const cc = [];
  for (const brute of tableauCcMail(corpsRequete.cc)) {
    const adresse = String(brute || "").trim();
    if (!adresse) continue;
    if (!EMAIL_VALIDE_MAIL.test(adresse)) return res.status(400).json({ error: `Adresse en copie invalide : ${adresse}` });
    if (!cc.some((a) => a.toLowerCase() === adresse.toLowerCase()) && adresse.toLowerCase() !== destinataire.toLowerCase()) cc.push(adresse);
  }
  if (cc.length > 5) return res.status(400).json({ error: "5 adresses en copie au maximum." });

  const depuis = corpsRequete.depuis === "personnelle" ? "personnelle" : "generale";
  if (depuis === "personnelle" && !mailPersonnel(req.utilisateur)) {
    return res.status(400).json({
      error: "Aucune boîte mail personnelle n'est configurée pour votre compte — demandez à un administrateur de la configurer (page « Gestion des accès »).",
    });
  }

  const piecesJointesEnvoi = (req.files || []).map((f) => ({ filename: f.originalname, content: f.buffer, contentType: f.mimetype }));
  const piecesJointes = (req.files || []).map((f) => ({ nom: f.originalname, taille: f.size }));
  const espace = espaceDeRequete(req);
  // Aucune fiche connue pour cette adresse (voir plus haut) : pas de
  // `mailDeFiche` possible ici (rien à rattacher), mais l'envoi doit quand
  // même passer par la boîte choisie par l'agent (ou, à défaut, celle de son
  // équipe) avant de retomber sur la boîte partagée de l'espace — sinon un
  // compte dont la boîte propre (personnelle ou d'équipe) est justement là
  // pour ne JAMAIS utiliser la boîte générale d'une autre équipe (domaine
  // d'envoi vérifié à part, SPF/DKIM) la contournerait dès qu'il écrit à un
  // contact encore inconnu du CRM — voir mailPersoPourEnvoi, auth.js.
  const mailEnvoi = mailPersoPourEnvoi(req.utilisateur, depuis) || mailDeEquipe(req.utilisateur.equipeId) || mailDeEspace(espace);
  const nomExpediteur = espace === "oeth" ? "Pôle OETH / AGEFIPH" : espace === "cee" ? "Eco Smart France" : "CRM";

  try {
    await envoyerMail({
      to: destinataire,
      cc,
      subject: objet,
      text: corps,
      fromName: nomExpediteur,
      attachments: piecesJointesEnvoi,
      listeDiffusion: true,
      mailEquipe: mailEnvoi,
    });
  } catch (e) {
    const statutHttp = e.code === "MAIL_NON_CONFIGURE" ? 503 : 502;
    return res.status(statutHttp).json({ error: e.message });
  }

  db.data.mailsNonRattaches = db.data.mailsNonRattaches || [];
  db.data.mailsNonRattaches.unshift({
    id: nanoid(),
    direction: "envoye",
    de: adresseMailPole(mailEnvoi),
    a: destinataire,
    ...(cc.length ? { cc } : {}),
    objet,
    corps,
    piecesJointes,
    date: new Date().toISOString(),
    lu: true,
    espaceId: espace,
    pourUtilisateurId: req.utilisateur.id,
  });
  await db.write();
  res.json({ ok: true, destinataire, aRattacher: true });
});

// Aperçu de la mise en page officielle (voir emailOfficiel.js), sans rien
// envoyer ni enregistrer sur la fiche — utilisé par le bouton « 👁️ Aperçu »
// de la fenêtre de composition. Les liens réels de la fiche (rendez-vous,
// dossier client) sont bien ceux qui partiraient à l'envoi (voir
// construireMiseEnPageOfficielle), au cas où l'agent les copie depuis l'aperçu.
app.post("/api/entreprises/:id/emails/apercu", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  const espaceEntreprise = espaceDe(entreprise);
  if (!new Set(["oeth", "cee"]).has(espaceEntreprise)) {
    return res.status(400).json({ error: "Mise en page officielle non disponible pour cet espace." });
  }
  const { corps, depuis = "generale" } = req.body;
  if (!corps?.trim()) return res.status(400).json({ error: "Texte du message requis pour l'aperçu." });
  const mailPerso = mailPersoPourEnvoi(req.utilisateur, depuis);
  const mailEnvoi = mailPerso || mailDeFiche(entreprise);
  const { html, rendezVous, dossier } = construireMiseEnPageOfficielle({ entreprise, corps, espaceEntreprise, mailEnvoi, joindrePdf: false });
  if (rendezVous?.cree || dossier?.cree) await db.write();
  res.json({ html });
});

// Brouillons de mail (voir « Nouveau message » dans la Boîte mail) : stockés
// sur la fiche elle-même, donc visibles/modifiables par toute l'équipe qui
// voit déjà cette fiche (même règle que les mails envoyés/reçus) — jamais de
// pièce jointe conservée ici (voir avecPiecesJointesMail plus haut), à
// rajouter au moment de l'envoi réel. `id` fourni dans le corps : met à jour
// ce brouillon au lieu d'en créer un nouveau.
app.post("/api/entreprises/:id/brouillons", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  const { id, a = "", cc = [], objet = "", corps = "", formatOfficiel = false, joindrePdf = false, depuis = "generale" } = req.body;
  entreprise.brouillons = entreprise.brouillons || [];
  const champs = {
    a: String(a || "").trim(),
    cc: Array.isArray(cc) ? cc.filter(Boolean) : [],
    objet: String(objet || ""),
    corps: String(corps || ""),
    formatOfficiel: Boolean(formatOfficiel),
    joindrePdf: Boolean(joindrePdf),
    depuis: depuis === "personnelle" ? "personnelle" : "generale",
    auteurId: req.utilisateur.id,
    dateMaj: new Date().toISOString(),
  };
  const i = id ? entreprise.brouillons.findIndex((b) => b.id === id) : -1;
  const brouillon = i !== -1 ? Object.assign(entreprise.brouillons[i], champs) : { id: nanoid(), ...champs };
  if (i === -1) entreprise.brouillons.unshift(brouillon);
  await db.write();
  res.json(brouillon);
});

app.delete("/api/entreprises/:id/brouillons/:brouillonId", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  const entreprise = req.entreprise;
  entreprise.brouillons = (entreprise.brouillons || []).filter((b) => b.id !== req.params.brouillonId);
  await db.write();
  res.json({ ok: true });
});

// ---- Chat interne (Groupes / Privés) + centre de notifications ----
//
// Un canal "général" (voir CANAL_GENERAL_ID, amorcé dans db.js) est visible
// de tous implicitement. Les groupes d'équipe et les conversations privées
// sont des canaux normaux avec une liste `membres` explicite. Par choix de
// confidentialité : un administrateur ne devient PAS automatiquement membre
// des groupes/privés des agents (il ne peut pas lire leurs messages) — le
// "Mode Manager" ne lui donne accès qu'à des COMPTEURS (non-lus, leads,
// RDV), jamais au contenu des conversations d'un agent qu'il superviserait.
// Seul le super-administrateur lit toutes les conversations, en lecture
// seule et tracée (page Supervision, voir journalAudit.js).

function estMembreCanal(canal, utilisateurId) {
  return canal.type === "general" || (canal.membres || []).includes(utilisateurId);
}

function compterNonLus(canal, utilisateur) {
  const dernierLu = utilisateur.lecturesChat?.[canal.id];
  const msgs = db.data.messages.filter((m) => m.canalId === canal.id);
  if (!dernierLu) return msgs.length;
  return msgs.filter((m) => new Date(m.date) > new Date(dernierLu)).length;
}

// Pour un canal privé, affiche le nom de L'AUTRE participant plutôt qu'un
// nom générique — chaque membre voit donc un nom différent pour le même canal.
function nomAfficheCanal(canal, utilisateurId) {
  if (canal.type !== "prive") return canal.nom;
  const autreId = (canal.membres || []).find((id) => id !== utilisateurId);
  const autre = autreId ? trouverUtilisateurParId(autreId) : null;
  return autre ? autre.prenom || autre.email : "Conversation";
}

function enrichirCanal(canal, utilisateur) {
  const msgs = db.data.messages
    .filter((m) => m.canalId === canal.id)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const dernier = msgs[msgs.length - 1] || null;
  return {
    id: canal.id,
    type: canal.type,
    nom: nomAfficheCanal(canal, utilisateur.id),
    membres: canal.membres || null,
    dernierMessage: dernier ? { texte: dernier.texte, date: dernier.date, auteurId: dernier.auteurId } : null,
    nonLus: compterNonLus(canal, utilisateur),
  };
}

app.get("/api/chat/canaux", exigerAuth, (req, res) => {
  const mesCanaux = db.data.canaux.filter((c) => estMembreCanal(c, req.utilisateur.id));
  res.json(mesCanaux.map((c) => enrichirCanal(c, req.utilisateur)));
});

app.get("/api/chat/canaux/:id/messages", exigerAuth, (req, res) => {
  const canal = db.data.canaux.find((c) => c.id === req.params.id);
  if (!canal) return res.status(404).json({ error: "Canal introuvable." });
  if (!estMembreCanal(canal, req.utilisateur.id)) {
    return res.status(403).json({ error: "Vous n'êtes pas membre de ce canal." });
  }
  const msgs = db.data.messages
    .filter((m) => m.canalId === canal.id)
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map((m) => {
      const auteur = trouverUtilisateurParId(m.auteurId);
      return { ...m, auteurNom: auteur ? auteur.prenom || auteur.email : "?" };
    });
  res.json(msgs);
});

app.post("/api/chat/canaux/:id/messages", exigerAuth, async (req, res) => {
  const canal = db.data.canaux.find((c) => c.id === req.params.id);
  if (!canal) return res.status(404).json({ error: "Canal introuvable." });
  if (!estMembreCanal(canal, req.utilisateur.id)) {
    return res.status(403).json({ error: "Vous n'êtes pas membre de ce canal." });
  }
  const texte = String(req.body.texte || "").trim();
  if (!texte) return res.status(400).json({ error: "Le message ne peut pas être vide." });

  const message = {
    id: nanoid(),
    canalId: canal.id,
    auteurId: req.utilisateur.id,
    texte,
    date: new Date().toISOString(),
  };
  db.data.messages.push(message);
  // L'auteur d'un message vient implicitement de lire son propre canal —
  // évite qu'il se compte lui-même comme "non lu" après son propre envoi.
  req.utilisateur.lecturesChat = req.utilisateur.lecturesChat || {};
  req.utilisateur.lecturesChat[canal.id] = message.date;
  await db.write();
  res.status(201).json({ ...message, auteurNom: req.utilisateur.prenom || req.utilisateur.email });
});

app.post("/api/chat/canaux/:id/lu", exigerAuth, async (req, res) => {
  const canal = db.data.canaux.find((c) => c.id === req.params.id);
  if (!canal || !estMembreCanal(canal, req.utilisateur.id)) {
    return res.status(404).json({ error: "Canal introuvable." });
  }
  req.utilisateur.lecturesChat = req.utilisateur.lecturesChat || {};
  req.utilisateur.lecturesChat[canal.id] = new Date().toISOString();
  await db.write();
  res.json({ ok: true });
});

// Groupe d'équipe : accessible à tout agent (pas seulement un "team leader"
// dédié — aucun rôle de ce type n'existe encore dans le modèle d'accès, voir
// auth.js) ; le créateur choisit librement ses membres.
app.post("/api/chat/groupes", exigerAuth, async (req, res) => {
  const nom = String(req.body.nom || "").trim();
  const membresChoisis = Array.isArray(req.body.membres) ? req.body.membres.filter(Boolean) : [];
  if (!nom) return res.status(400).json({ error: "Le nom du groupe est requis." });

  const membres = [...new Set([req.utilisateur.id, ...membresChoisis])];
  const canal = {
    id: nanoid(),
    type: "groupe",
    nom,
    membres,
    createurId: req.utilisateur.id,
    dateCreation: new Date().toISOString(),
  };
  db.data.canaux.push(canal);
  await db.write();
  res.status(201).json(enrichirCanal(canal, req.utilisateur));
});

// Conversation privée : trouve-ou-crée, id déterministe (paire triée) pour
// que deux agents qui s'écrivent pour la première fois retombent toujours
// sur le même canal sans avoir à le chercher au préalable.
app.post("/api/chat/prive", exigerAuth, async (req, res) => {
  const autre = req.body.utilisateurId ? trouverUtilisateurParId(req.body.utilisateurId) : null;
  if (!autre) return res.status(400).json({ error: "Destinataire introuvable." });
  if (autre.id === req.utilisateur.id) {
    return res.status(400).json({ error: "Impossible de démarrer une conversation avec soi-même." });
  }

  const idCanal = "prive:" + [req.utilisateur.id, autre.id].sort().join("_");
  let canal = db.data.canaux.find((c) => c.id === idCanal);
  if (!canal) {
    canal = {
      id: idCanal,
      type: "prive",
      nom: null,
      membres: [req.utilisateur.id, autre.id],
      createurId: req.utilisateur.id,
      dateCreation: new Date().toISOString(),
    };
    db.data.canaux.push(canal);
    await db.write();
  }
  res.json(enrichirCanal(canal, req.utilisateur));
});

// Annuaire minimal (prénom/nom/email), accessible à tout agent authentifié —
// contrairement à /api/utilisateurs (liste complète + statuts de compte,
// réservée aux admins) : sert juste à choisir un destinataire de message ou
// un membre de groupe.
app.get("/api/utilisateurs/collegues", exigerAuth, (req, res) => {
  const collegues = db.data.utilisateurs
    .filter((u) => u.statut === "valide" && u.id !== req.utilisateur.id)
    .map((u) => ({ id: u.id, prenom: u.prenom, nom: u.nom, email: u.email, role: u.role }));
  res.json(collegues);
});

// Centre de notifications : messages non lus (tous canaux dont je suis
// membre), nouveaux leads qui me sont assignés (voir assignationVue plus
// haut), et rendez-vous planifiés dans les prochaines 48h.
const FENETRE_RDV_HEURES = 48;

// `espace` : espace affiché par le navigateur (voir espaceDeRequete) — sans
// ce filtre, un admin ou un agent multi-espaces verrait ses alertes (leads,
// RDV, confirmations client…) de TOUS les espaces mélangées, quel que soit
// celui actuellement ouvert.
function calculerNotifications(utilisateur, espace) {
  const mesCanaux = db.data.canaux.filter((c) => estMembreCanal(c, utilisateur.id));
  const messagesNonLus = mesCanaux.reduce((somme, c) => somme + compterNonLus(c, utilisateur), 0);

  const mesEntreprises = (estAdmin(utilisateur) ? db.data.entreprises : db.data.entreprises.filter((e) => estVisiblePar(e, utilisateur))).filter(
    (e) => espaceDe(e) === espace
  );

  const nouveauxLeads = mesEntreprises
    .filter(
      (e) =>
        (e.assigneA === utilisateur.id && e.assignationVue === false) ||
        // Fiche confiée en binôme par un collègue.
        (e.binomeId === utilisateur.id && e.binomeVue === false)
    )
    .map((e) => ({ id: e.id, nom: e.nom, dateAssignation: e.binomeId === utilisateur.id ? e.dateBinome : e.dateAssignation }));

  const maintenant = Date.now();
  const limite = maintenant + FENETRE_RDV_HEURES * 3600 * 1000;
  const rdvAVenir = mesEntreprises
    .filter((e) => e.dateRdv && new Date(e.dateRdv).getTime() >= maintenant && new Date(e.dateRdv).getTime() <= limite)
    .map((e) => ({ id: e.id, nom: e.nom, dateRdv: e.dateRdv }))
    .sort((a, b) => new Date(a.dateRdv) - new Date(b.dateRdv));

  // Alerte prioritaire : prospects "chauds" dont la Fiche de Suivi a été
  // soumise par un agent et qui attendent un appel de finalisation. Reste
  // visible tant que le statut n'a pas été changé (pas de flag "vu" séparé :
  // le dossier sort naturellement de cette liste dès qu'il est traité).
  // Pour un admin, mesEntreprises = tout le pipeline, donc cette liste couvre
  // les fiches soumises par n'importe quel agent, pas seulement les siennes.
  const fichesPotentielles = mesEntreprises
    .filter((e) => e.statut === "fiche")
    .map((e) => ({
      id: e.id,
      nom: e.nom,
      dateFiche: e.fichesProspection?.[0]?.dateCreation || null,
      soumisePar: e.fichesProspection?.[0]?.agentNom || null,
    }))
    .sort((a, b) => new Date(b.dateFiche || 0) - new Date(a.dateFiche || 0));

  // Suivi de présence (voir presence.js) : l'agent est prévenu s'il n'a
  // enregistré aucune activité le jour ouvré précédent ; le manager voit
  // la même alerte pour chaque agent de l'équipe concerné.
  const alertePresence = calculerKpiAgent(utilisateur).alerteAbsence;
  const alertesPresenceEquipe =
    estAdmin(utilisateur)
      ? alertesAbsenceEquipe(db.data.utilisateurs.filter((u) => u.statut === "valide" && u.id !== utilisateur.id))
      : [];

  // Demandes reçues du site public (rendez-vous, démo, contact, vigilance) :
  // les admins voient toutes les demandes non traitées, un agent seulement
  // celles des fiches qui lui sont assignées.
  const demandesSite = mesEntreprises
    .filter((e) => e.demandeSiteNonVue)
    .map((e) => ({ id: e.id, nom: e.nom, type: e.demandesSite?.[0]?.libelle || "Demande site web", date: e.demandesSite?.[0]?.date || null }))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  // Rendez-vous réservés par un client depuis le lien de l'e-mail (voir
  // vitrineRdv.js) : alerte (fenêtre + son) chez l'agent qui suit la fiche —
  // à défaut celui qui a envoyé l'e-mail, à défaut les administrateurs.
  const rdvClients = db.data.entreprises
    .filter((e) => {
      if (espaceDe(e) !== espace || !e.rdvClient?.nonVu || (e.rdvClient.vuPar || []).includes(utilisateur.id)) return false;
      const destinataire = destinataireAlerteRdvClient(e);
      return estAdmin(utilisateur) || destinataire === utilisateur.id || e.superviseurId === utilisateur.id || e.binomeId === utilisateur.id;
    })
    .map((e) => {
      const r = e.rdvClient.reservations?.[0] || {};
      return { id: e.id, nom: e.nom, dateRdv: e.dateRdv, contact: r.nom || "", telephone: r.telephone || "", date: r.dateCreation || null };
    })
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  // Tous les rendez-vous à venir pris par des clients depuis le lien de
  // l'e-mail (vus ou non) : liste de la barre verte « RDV clients »
  // (AlerteRdvClient.jsx) — les nouveaux y sont signalés, sans fenêtre.
  const debutJour = new Date();
  debutJour.setHours(0, 0, 0, 0);
  const rdvClientsAVenir = db.data.entreprises
    .filter((e) => {
      if (espaceDe(e) !== espace || !e.rdvClient?.reservations?.length || e.statut !== "rdv" || !e.dateRdv) return false;
      if (new Date(e.dateRdv) < debutJour) return false;
      const destinataire = destinataireAlerteRdvClient(e);
      return estAdmin(utilisateur) || destinataire === utilisateur.id || e.superviseurId === utilisateur.id || e.binomeId === utilisateur.id;
    })
    .map((e) => {
      const r = e.rdvClient.reservations[0] || {};
      return {
        id: e.id,
        nom: e.nom,
        dateRdv: e.dateRdv,
        contact: r.nom || "",
        telephone: r.telephone || "",
        date: r.dateCreation || null,
        nouveau: Boolean(e.rdvClient.nonVu) && !(e.rdvClient.vuPar || []).includes(utilisateur.id),
        agent: nomUtilisateur(e.assigneA),
      };
    })
    .sort((a, b) => new Date(a.dateRdv) - new Date(b.dateRdv));

  const confirmationsClient = ficheClient.confirmationsPour(utilisateur, espace);
  // Mission de contrôle et de suivi : UNIQUEMENT l'agent principal et les
  // administrateurs, jamais le superviseur (voir controleRdv.js).
  const controlesEchange = controlesEchangePour(utilisateur, estAdmin, espace);
  return {
    rdvClientsAVenir,
    messagesNonLus,
    nouveauxLeads,
    rdvAVenir,
    fichesPotentielles,
    alertePresence,
    alertesPresenceEquipe,
    demandesSite,
    rdvClients,
    confirmationsClient,
    controlesEchange,
  };
}

// L'agent a vu l'alerte "le client a réservé un rendez-vous".
app.post("/api/entreprises/:id/rdv-client/vu", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  if (req.entreprise.rdvClient?.nonVu && !(req.entreprise.rdvClient.vuPar || []).includes(req.utilisateur.id)) {
    req.entreprise.rdvClient.vuPar = [...(req.entreprise.rdvClient.vuPar || []), req.utilisateur.id];
    await db.write();
  }
  res.json({ ok: true });
});

// L'agent principal a vu la réponse du client à la mission de contrôle et de suivi.
app.post("/api/entreprises/:id/controle-echange/vu", exigerAuth, chargerEntrepriseAutorisee, async (req, res) => {
  if (marquerControleEchangeVu(req.entreprise, req.utilisateur)) await db.write();
  res.json({ ok: true });
});

// Rappels et rendez-vous à venir (ou manqués) de l'utilisateur, pour l'alerte
// sonore à l'heure prévue (voir client/src/components/RappelsEcheances.jsx) :
// ses propres fiches, plus les fiches non assignées pour un admin (celui qui
// les traite lui-même). Seules comptent les échéances encore d'actualité :
// statut toujours "RDV" / "À rappeler" / "Me rappelle" — dès que l'agent
// enregistre l'issue de l'appel, l'échéance disparaît. Les dates sont
// renvoyées telles que saisies ("AAAA-MM-JJTHH:MM", heure locale de l'agent) :
// c'est le navigateur qui calcule l'instant exact ; la fenêtre large ci-dessous
// absorbe le décalage horaire du serveur (UTC).
app.get("/api/echeances", exigerAuth, (req, res) => {
  const utilisateur = req.utilisateur;
  const espace = espaceDeRequete(req);
  const maintenant = Date.now();
  const debut = maintenant - 14 * 3600 * 1000;
  const fin = maintenant + 26 * 3600 * 1000;
  const echeances = [];
  for (const e of db.data.entreprises) {
    if (espaceDe(e) !== espace) continue;
    // L'alerte ne sonne que chez l'agent assigné ; fiche non assignée : chez
    // la personne qui a programmé le RDV / rappel. Jamais chez toute l'équipe
    // (avant, tous les administrateurs la recevaient pour les fiches non
    // assignées et les Clients Potentiels).
    // Lead partagé : l'alerte sonne aussi chez le superviseur qui le suit
    // et chez le binôme.
    const concernee =
      (e.assigneA ? e.assigneA === utilisateur.id : e.echeanceProgrammeePar === utilisateur.id) ||
      e.superviseurId === utilisateur.id ||
      e.binomeId === utilisateur.id;
    if (!concernee) continue;
    // "Me rappelle" (et Mail + "doit aussi me rappeler") n'a pas de date :
    // l'entreprise rappelle quand elle veut, donc pas d'alerte — une date
    // restée d'un ancien "À rappeler" ne doit pas faire sonner l'alarme.
    const dateStatut = e.statut === "rdv" ? e.dateRdv : e.statut === "a_rappeler" || e.statut === "fiche" ? e.dateRappel : null;
    // Rappel noté dans le suivi d'appel d'une fiche d'un autre statut.
    const date = dateStatut || rappelDuSuivi(e);
    const instant = date ? new Date(date).getTime() : NaN;
    if (!Number.isFinite(instant) || instant < debut || instant > fin) continue;
    echeances.push({
      id: e.id,
      nom: e.nom,
      type: dateStatut ? e.statut : "suivi",
      date,
      telephone: e.contact?.telephone || null,
      contactNom: e.contact?.nom && e.contact.nom !== "-" ? e.contact.nom : null,
      contactFonction: e.contact?.fonction && e.contact.fonction !== "-" ? e.contact.fonction : null,
    });
  }
  echeances.sort((a, b) => new Date(a.date) - new Date(b.date));
  res.json(echeances);
});

// `commeAgentId` (admin uniquement) : calcule les notifications d'un AUTRE
// agent pour le Mode Manager — uniquement des compteurs/listes de leads et
// RDV, jamais le contenu d'un message privé (voir plus haut).
app.get("/api/notifications", exigerAuth, (req, res) => {
  let cible = req.utilisateur;
  if (estAdmin(req.utilisateur) && req.query.commeAgentId) {
    const agent = trouverUtilisateurParId(req.query.commeAgentId);
    if (!agent) return res.status(404).json({ error: "Agent introuvable." });
    cible = agent;
  }

  // Demandes d'accès en attente (voir POST /api/auth/demander-lien et la
  // page "Créer un compte" de Connexion.jsx) : toujours basées sur le rôle
  // RÉEL du compte connecté, pas sur `cible` — un admin en Mode Manager (qui
  // consulte le tableau de bord "comme" un agent) doit continuer à voir ces
  // demandes, une préoccupation d'administration indépendante de l'agent
  // consulté.
  const demandesAcces =
    estAdmin(req.utilisateur)
      ? db.data.utilisateurs
          .filter((u) => u.statut === "en_attente")
          .map((u) => ({ id: u.id, email: u.email, prenom: u.prenom, nom: u.nom, dateCreation: u.dateCreation }))
          .sort((a, b) => new Date(a.dateCreation) - new Date(b.dateCreation))
      : [];

  res.json({ ...calculerNotifications(cible, espaceDeRequete(req)), demandesAcces });
});

// Suivi du temps de travail (voir presence.js et client/src/PresenceContext.jsx).
// Le battement est toujours crédité au compte réellement connecté — y
// compris un admin en Mode Manager : c'est lui qui travaille, pas l'agent
// qu'il consulte.
app.post("/api/presence/battement", exigerAuth, (req, res) => {
  const jour = enregistrerBattement(req.utilisateur.id);
  res.json({ jour: jour.jour, secondesActives: jour.secondesActives });
});

function lireDecalageSemaines(req) {
  const n = Number.parseInt(req.query.semaine, 10);
  return Number.isFinite(n) && n >= 0 && n <= 52 ? n : 0;
}

// `commeAgentId` (admin uniquement) : KPIs d'un agent en Mode Manager.
app.get("/api/presence/moi", exigerAuth, (req, res) => {
  let cible = req.utilisateur;
  if (estAdmin(req.utilisateur) && req.query.commeAgentId) {
    const agent = trouverUtilisateurParId(req.query.commeAgentId);
    if (!agent) return res.status(404).json({ error: "Agent introuvable." });
    cible = agent;
  }
  res.json({
    utilisateur: { id: cible.id, prenom: cible.prenom, nom: cible.nom, role: cible.role },
    ...ajouterAppelsAuxKpi(calculerKpiAgent(cible, { decalageSemaines: lireDecalageSemaines(req) }), cible.id),
  });
});

// Accessible aussi à un manager (en plus d'un admin), mais alors limité aux
// membres de SA PROPRE équipe (equipeId tiré de req.utilisateur, jamais d'un
// paramètre client) — demande du fondateur 2026-11-10, même principe que
// /api/mon-equipe (equipes.js) et /api/mon-equipe/campagnes (campagnes.js).
app.get("/api/presence/equipe", exigerAuth, (req, res) => {
  if (!estAdmin(req.utilisateur) && !estManager(req.utilisateur)) {
    return res.status(403).json({ error: "Réservé aux administrateurs et aux managers d'équipe." });
  }
  const utilisateurs = estAdmin(req.utilisateur)
    ? db.data.utilisateurs.filter((u) => u.statut === "valide")
    : db.data.utilisateurs.filter((u) => u.statut === "valide" && u.equipeId === req.utilisateur.equipeId);
  const equipe = calculerKpiEquipe(utilisateurs, { decalageSemaines: lireDecalageSemaines(req) });
  // Appels de chaque membre (voir appelsAgents.js).
  equipe.membres = equipe.membres.map((m) => ajouterAppelsAuxKpi(m, m.utilisateur.id));
  res.json(equipe);
});

// Relève périodique de la boîte mail du pôle (aucun effet si MAIL_* non
// configuré dans server/.env — voir mail.js). Chaque mail reçu est rattaché
// à l'entreprise dont l'adresse de contact correspond à l'expéditeur ; les
// autres sont journalisés côté serveur mais ignorés (pas de boîte "non
// triée" pour cette première version).
// Une relève lente (boîte OVH qui répond mal) ne doit jamais en chevaucher
// une autre : sinon les connexions IMAP s'empilent toutes les 60 s jusqu'à
// saturer la mémoire du conteneur Render.
let releveEnCours = false;

// Verrou SÉPARÉ du précédent pour le diagnostic équipe ci-dessous : lui ne
// range jamais de nouveau mail (juste une relecture + réattribution de
// equipeId sur des fiches déjà connues), donc aucune raison de partager le
// verrou de la relève automatique (qui tourne toutes les 60 s) — sinon ce
// diagnostic, déclenché à la main, perd presque toujours la course contre
// elle et semble bloqué indéfiniment (409 en boucle).
let diagnosticEquipeEnCours = false;

// Boîte partagée par défaut, puis une boîte séparée pour chaque espace ayant
// sa PROPRE boîte IMAP distincte (voir espaces.js, espaceABoitePropre — ex :
// domaine CEE dédié), chaque équipe ayant sa PROPRE boîte IMAP distincte (voir
// equipes.js, equipeABoitePropre) et chaque compte ayant sa propre boîte
// personnelle (voir auth.js, utilisateurABoitePropre — ex. un manager qui a
// choisi « boîte personnelle » à l'envoi, voir le champ `depuis` plus haut) —
// un espace, une équipe ou un compte qui n'a configuré qu'une adresse
// d'expédition personnalisée (façon alias OVH) reste relevé via la boîte
// partagée ci-dessus, jamais deux fois la même boîte. Partagée par la relève
// périodique ci-dessous et par l'import historique ponctuel (voir
// /api/boite-mail/importer-historique).
function listeBoitesMail() {
  return [
    { equipeId: null, espaceId: null, mailEquipe: undefined, nom: "boîte partagée" },
    ...listeEspaces()
      .filter(espaceABoitePropre)
      .map((e) => ({ equipeId: null, espaceId: e.id, mailEquipe: e.mail, nom: `espace ${e.nom}` })),
    ...listeEquipes()
      .filter(equipeABoitePropre)
      .map((e) => ({ equipeId: e.id, espaceId: null, mailEquipe: e.mail, nom: `équipe ${e.nom}` })),
    ...db.data.utilisateurs
      .filter(utilisateurABoitePropre)
      .map((u) => ({ equipeId: u.equipeId || null, espaceId: null, mailEquipe: u.mail, nom: `boîte perso. ${u.prenom || u.email}` })),
  ];
}

async function relevePeriodiqueBoiteMail() {
  if (releveEnCours) return;
  releveEnCours = true;
  etatReleve.derniereTentative = new Date().toISOString();
  const boites = listeBoitesMail();
  const erreurs = [];
  let uneReussite = false;
  for (const boite of boites) {
    try {
      // Rangé sur la fiche de l'expéditeur, sinon gardé « à rattacher » dans
      // la Boîte mail du CRM (voir boiteMail.js) — plus jamais ignoré.
      await relaverBoiteMail(async (mail) => {
        const entreprise = rangerMailRecu(mail, { equipeId: boite.equipeId, espaceId: boite.espaceId, mailEquipe: boite.mailEquipe });
        if (!entreprise) console.log(`Mail reçu de ${mail.de} (${boite.nom}) — aucune fiche correspondante : gardé « à rattacher ».`);
        await db.write();
      }, boite.mailEquipe);
      uneReussite = true;
    } catch (e) {
      erreurs.push(`${boite.nom} : ${[e.message, e.responseText].filter(Boolean).join(" — ")}`);
      console.error(`Erreur lors de la relève de la boîte mail (${boite.nom}) :`, e.message);
    }
  }
  if (uneReussite) etatReleve.derniereReussite = new Date().toISOString();
  etatReleve.derniereErreur = erreurs.join(" | ") || null;
  releveEnCours = false;
}

// Import ponctuel (déclenché à la main par un administrateur, voir Boîte mail)
// de l'historique des 3 derniers mois sur toutes les boîtes configurées, pas
// seulement les mails non lus relevés automatiquement — récupère ainsi les
// échanges d'avant la mise en place de cette relève, ou répondus directement
// depuis Outlook/le webmail par un agent. Un expéditeur/destinataire qui ne
// correspond à aucune fiche connue est ignoré, sauf si `pourUtilisateurId` est
// fourni : ces mails-là sont alors gardés « à rattacher », réservés à cette
// personne (voir rangerMailHistorique, pourUtilisateurId).
app.post("/api/boite-mail/importer-historique", exigerAdmin, async (req, res) => {
  if (releveEnCours) return res.status(409).json({ error: "Une relève est déjà en cours, réessayez dans une minute." });
  const pourUtilisateurId = req.body?.pourUtilisateurId || null;
  if (pourUtilisateurId && !trouverUtilisateurParId(pourUtilisateurId)) {
    return res.status(400).json({ error: "Personne introuvable." });
  }
  releveEnCours = true;
  const depuis = new Date();
  depuis.setMonth(depuis.getMonth() - 3);
  const resultats = [];
  try {
    for (const boite of listeBoitesMail()) {
      try {
        const r = await importerHistoriqueBoiteMail(
          async (mail) => rangerMailHistorique(mail, { pourUtilisateurId }),
          boite.mailEquipe,
          { depuis }
        );
        resultats.push({ nom: boite.nom, ...r });
      } catch (e) {
        resultats.push({ nom: boite.nom, erreur: [e.message, e.responseText].filter(Boolean).join(" — ") });
      }
    }
    await db.write();
  } finally {
    releveEnCours = false;
  }
  res.json({ depuis: depuis.toISOString(), boites: resultats });
});

// Complète le HTML d'origine (logo, boutons…) des mails déjà en base captés
// avant son ajout (voir completerHtmlMail, boiteMail.js) — relit la même
// fenêtre que l'import historique, mais sans rien ranger de nouveau ni rien
// écraser : seuls les mails déjà connus (par messageId) et encore sans html
// sont complétés. Un clic ponctuel après ce déploiement, pas une tâche
// récurrente (voir /api/boite-mail/importer-historique pour la même logique
// de parcours des boîtes).
app.post("/api/boite-mail/backfill-html", exigerAdmin, async (req, res) => {
  if (releveEnCours) return res.status(409).json({ error: "Une relève est déjà en cours, réessayez dans une minute." });
  releveEnCours = true;
  const depuis = new Date();
  depuis.setMonth(depuis.getMonth() - 3);
  const resultats = [];
  try {
    for (const boite of listeBoitesMail()) {
      try {
        const r = await importerHistoriqueBoiteMail(async (mail) => completerHtmlMail(mail), boite.mailEquipe, { depuis });
        resultats.push({ nom: boite.nom, completes: r.recus + r.envoyes });
      } catch (e) {
        resultats.push({ nom: boite.nom, erreur: [e.message, e.responseText].filter(Boolean).join(" — ") });
      }
    }
    await db.write();
  } finally {
    releveEnCours = false;
  }
  res.json({ boites: resultats });
});

// Diagnostic « mails reçus manquants » d'un manager (demande du fondateur,
// 2026-12-08 : « j'ai un problème ici avec le mail parce que le CRM a bien
// relevé 30 retours de mail pour Massi, mais Adib ne voit que 12 ») —
// relit la boîte propre de CETTE équipe (comme l'import historique, 3 mois)
// et classe chaque mail reçu (voir classerFicheMailEquipe, equipes.js) sans
// jamais rien ranger de nouveau : seules les fiches « orphelines » (sans
// équipe ni agent assigné) sont corrigées, en leur attribuant cette équipe —
// jamais une fiche qui appartient déjà, à tort ou à raison, à une autre
// équipe ou à l'un de ses agents (listée à part, pour décision manuelle).
app.post("/api/equipes/:id/diagnostiquer-mails", exigerAdmin, async (req, res) => {
  const equipe = equipeParId(req.params.id);
  if (!equipe) return res.status(404).json({ error: "Équipe introuvable." });
  if (!equipeABoitePropre(equipe)) {
    return res.status(400).json({ error: "Cette équipe n'a pas sa propre boîte mail — rien à diagnostiquer ici." });
  }
  if (diagnosticEquipeEnCours) return res.status(409).json({ error: "Un diagnostic est déjà en cours, réessayez dans une minute." });
  diagnosticEquipeEnCours = true;
  const depuis = new Date();
  depuis.setMonth(depuis.getMonth() - 3);
  const compteurs = { visible: 0, orpheline: 0, autre_equipe: 0, archivee: 0, sans_fiche: 0 };
  const fichesAttribuees = [];
  const fichesAutreEquipe = [];
  try {
    await importerHistoriqueBoiteMail(
      async (mail) => {
        if (mail.direction !== "recu") return false;
        const fiche = trouverFicheExpediteur(mail.de);
        if (!fiche) {
          compteurs.sans_fiche++;
          return false;
        }
        const enArchive = !db.data.entreprises.includes(fiche);
        const categorie = classerFicheMailEquipe(fiche, enArchive, equipe);
        compteurs[categorie]++;
        if (categorie === "orpheline") {
          fiche.equipeId = equipe.id;
          if (!fichesAttribuees.some((f) => f.id === fiche.id)) fichesAttribuees.push({ id: fiche.id, nom: fiche.nom });
        } else if (categorie === "autre_equipe") {
          if (!fichesAutreEquipe.some((f) => f.id === fiche.id)) {
            fichesAutreEquipe.push({ id: fiche.id, nom: fiche.nom, agent: nomUtilisateur(fiche.assigneA) });
          }
        }
        // Jamais compté par importerHistoriqueBoiteMail elle-même (recus/envoyes) :
        // ce diagnostic a ses propres compteurs, et ne range jamais de nouveau mail.
        return false;
      },
      equipe.mail,
      { depuis }
    );
    await db.write();
  } finally {
    diagnosticEquipeEnCours = false;
  }
  res.json({ equipeId: equipe.id, equipeNom: equipe.nom, compteurs, fichesAttribuees, fichesAutreEquipe });
});

// Filet de sécurité : une promesse rejetée sans catch quelque part (tâche de
// fond, enrichissement IA, relève...) est journalisée au lieu de faire
// tomber tout le serveur — un bug ponctuel dans une tâche annexe ne doit pas
// rendre le CRM et la vitrine injoignables (502 Render).
process.on("unhandledRejection", (raison) => {
  console.error("[process] Promesse rejetée non gérée :", raison?.stack || raison);
});

// Envoi et réception (IMAP) sont vérifiés et activés indépendamment — voir
// mail.js pour le détail des noms de variables acceptés. L'envoi via l'API
// Resend est prioritaire sur le SMTP direct : Render (et la plupart des PaaS)
// bloque le trafic SMTP sortant au niveau réseau, quel que soit le plan.
if (estResendConfigure()) {
  console.log(`[mail] Envoi via l'API Resend activé pour ${adresseMailPole()}.`);
} else if (estSmtpConfigure()) {
  // Vérifie immédiatement l'authentification SMTP au démarrage — le moyen le
  // plus rapide de voir dans les logs Render si le mot de passe OVH est
  // accepté, sans attendre qu'un agent déclenche un envoi.
  verifierConnexionSMTP().then((resultat) => {
    if (resultat.ok) {
      console.log(`[mail] Connexion SMTP vérifiée avec succès pour ${adresseMailPole()}.`);
    } else {
      console.error(
        `[mail] ÉCHEC de connexion SMTP pour ${adresseMailPole()} : ${resultat.raison}` +
          `${resultat.code ? ` [code: ${resultat.code}]` : ""}`
      );
      console.error(
        "[mail] Si l'erreur est un ETIMEDOUT/ECONNREFUSED : l'hébergeur bloque le port SMTP en sortie " +
          "(cas fréquent sur Render, même en payant) — configurez RESEND_API_KEY pour envoyer via API HTTP à la place."
      );
    }
  });
} else {
  console.log(
    "[mail] Envoi non configuré (renseignez RESEND_API_KEY, ou à défaut MAIL_SMTP_HOST/MAIL_HOST + MAIL_USER + MAIL_PASSWORD) — lien magique et mails agents désactivés."
  );
}

if (
  estImapConfigure() ||
  listeEspaces().some(espaceABoitePropre) ||
  listeEquipes().some(equipeABoitePropre) ||
  db.data.utilisateurs.some(utilisateurABoitePropre)
) {
  relevePeriodiqueBoiteMail();
  setInterval(relevePeriodiqueBoiteMail, 60_000);
  console.log("[mail] Boîte(s) de réception connectée(s) : relève automatique toutes les 60 secondes.");
} else {
  console.log("[mail] Réception non configurée (MAIL_IMAP_HOST absent) — pas de relève automatique du courrier entrant.");
}

// Sert le frontend React buildé et gère le routage côté client (React
// Router) : toute route qui n'est pas une route API renvoie index.html,
// pour que /entreprise/:id fonctionne aussi en accès direct ou au rechargement.
// Balises SEO par page, robots.txt, sitemap.xml et cache : voir seo.js.
if (fs.existsSync(distClient)) {
  servirFrontend(app, distClient);
} else {
  console.warn(
    `Build client introuvable (${distClient}) — le frontend n'est pas servi. ` +
      "Lancez `npm run build` à la racine du projet avant `npm start` en production."
  );
}

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`API CRM OETH/AGEFIPH démarrée sur http://localhost:${PORT}`);
});
