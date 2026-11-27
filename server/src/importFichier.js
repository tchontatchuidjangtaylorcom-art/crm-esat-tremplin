// Import d'un lot d'entreprises depuis un fichier (Excel, CSV, Word…) ou un
// texte collé : le navigateur en extrait les SIREN / SIRET ou, à défaut, les
// noms d'entreprise (voir client/src/extractionEntreprises.js) ; ici chaque
// entrée est retrouvée dans le répertoire Sirene, filtrée, puis créée.
//
// Écartées automatiquement (avec le motif, pour le compte rendu) :
//  - entreprise fermée (cessation dans Sirene) ;
//  - moins de 20 salariés (seuil d'assujettissement OETH) ;
//  - créée il y a moins de 5 ans (période d'exonération des nouvelles
//    entreprises — voir calculerNeutralisation dans oeth.js) ;
//  - déjà présente dans le CRM.
//
// `entree.email`/`telephone`/`contactNom`/`contactFonction` : repris tels
// quels sur la fiche quand le fichier source les fournit déjà (export type
// Kompass/Societeinfo — voir extractionEntreprises.js). Sirene ne donne ni
// téléphone ni contact : sans cette reprise directe, CHAQUE fiche partirait
// en recherche IA pour retrouver une info déjà présente dans le fichier —
// un coût inutile à l'échelle d'un import de plusieurs centaines/milliers de
// lignes (voir l'incident de coût passé sur la recherche IA automatique).
// Seules les fiches encore sans téléphone après cette reprise partent en
// file de recherche IA.
import { nanoid } from "nanoid";
import db from "./db.js";
import { normaliserSiren, rechercherEntrepriseParSiren, rechercherEntreprises } from "./insee.js";
import { equipeDeCreation } from "./equipes.js";
import { espaceCourant } from "./espaces.js";

const TAILLE_MAX_APPEL = 25;
const PAUSE_SIRENE_MS = 300;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Mots significatifs d'un nom (sans accents, ponctuation, formes juridiques
// ni petits mots) : "Onet Propreté & Services" → ["onet", "proprete", "services"].
const MOTS_VIDES = new Set(["sa", "sas", "sasu", "sarl", "eurl", "sci", "snc", "et", "de", "du", "des", "la", "le", "les", "l", "d", "a", "au", "aux", "en", "groupe", "societe", "ste"]);
function motsSignificatifs(nom) {
  return String(nom || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((m) => m.length >= 2 && !MOTS_VIDES.has(m));
}

// Parmi les résultats Sirene d'une recherche par nom, garde le premier dont
// le nom contient TOUS les mots significatifs saisis — évite d'importer une
// entreprise au hasard à partir d'un titre ou d'une ligne de texte du fichier.
function meilleureCorrespondance(nomSaisi, resultats) {
  const mots = motsSignificatifs(nomSaisi);
  if (mots.length === 0) return null;
  return (
    resultats.find((r) => {
      const motsResultat = new Set(motsSignificatifs(`${r.nom} ${r.sigle || ""}`));
      const trouves = mots.filter((m) => motsResultat.has(m)).length;
      // Tous les mots, ou tous sauf un quand le nom saisi en compte 3 ou plus
      // (ex. "Onet Propreté & Services" → "ONET SERVICES").
      return trouves === mots.length || (mots.length >= 3 && trouves >= mots.length - 1 && motsResultat.has(mots[0]));
    }) || null
  );
}

const EMAIL_VALIDE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function creeeIlYaMoinsDe5Ans(dateCreation) {
  if (!dateCreation) return false;
  const d = new Date(dateCreation);
  if (Number.isNaN(d.getTime())) return false;
  const limite = new Date();
  limite.setFullYear(limite.getFullYear() - 5);
  return d > limite;
}

// Nom saisi introuvable dans Sirene (aucune donnée officielle disponible) :
// fiche minimale quand même créée et archivée, plutôt que perdue — mêmes
// raisons que statutForce/motifExclusion sur creerLeadDepuisSiren (voir
// index.js) : pouvoir vérifier/prouver qu'une liste de prospects achetée
// contenait des entrées ne correspondant à aucune entreprise réelle.
function creerFicheIntrouvable({ nomSaisi, email, lot, assigneA, utilisateur }) {
  const emailValide = email && EMAIL_VALIDE.test(email) ? email : "";
  const fiche = {
    id: nanoid(),
    espace: espaceCourant(),
    equipeId: equipeDeCreation({ assigneA, utilisateur }),
    nom: nomSaisi,
    siret: "",
    formeJuridique: "",
    adresse: "",
    codePostal: "",
    ville: "",
    secteurActivite: "",
    secteurPublic: false,
    categorieForcee: null,
    assigneA,
    assignationVue: !assigneA || assigneA === utilisateur?.id,
    dateAssignation: assigneA ? new Date().toISOString() : null,
    dateCreation: null,
    effectif: null,
    effectifBeneficiaire: 0,
    typeContrat: "-",
    esatAssocie: "-",
    statut: "introuvable_sirene",
    lot,
    partManquant: null,
    partDebutOp: null,
    partFinOp: null,
    contact: { nom: "-", fonction: "-", telephone: "", email: emailValide, telephoneInvalide: false },
    dateRappel: null,
    dateRdv: null,
    commentaires: [
      {
        id: nanoid(),
        date: new Date().toISOString(),
        auteur: "Système",
        texte: `Fiche non rattachée au répertoire Sirene (nom saisi : « ${nomSaisi} ») — aucune entreprise correspondante trouvée${
          lot ? ` — ${lot}` : ""
        }. Archivée automatiquement, aucune action requise.`,
      },
    ],
    historiqueAppels: [],
    emails: [],
  };
  db.data.archives.push(fiche);
  return fiche;
}

export function enregistrerRoutesImportFichier(
  app,
  { exigerAdmin, creerLeadDepuisSiren, estDejaConnu, findEntreprise, mettreEnFileRechercheIA }
) {
  app.post("/api/leads/import-fichier", exigerAdmin, async (req, res) => {
    const entrees = Array.isArray(req.body.entrees) ? req.body.entrees : [];
    const lot = String(req.body.lot || "").trim();
    const assigneA = req.body.assigneA || null;
    const rechercheIA = req.body.rechercheIA !== false;
    if (!lot) return res.status(400).json({ error: "Le nom du lot est requis." });
    if (entrees.length === 0) return res.status(400).json({ error: "Aucune entreprise à importer." });
    if (entrees.length > TAILLE_MAX_APPEL) {
      return res.status(400).json({ error: `${TAILLE_MAX_APPEL} entreprises maximum par appel.` });
    }

    const resultats = [];
    const creees = [];
    for (const entree of entrees) {
      const saisie = entree.siren || entree.nom || "";
      try {
        // 1. Retrouver l'entreprise dans Sirene (par numéro ou par nom).
        let donnees = null;
        if (entree.siren) {
          const siren = normaliserSiren(entree.siren);
          if (!siren) {
            resultats.push({ saisie, statut: "ecartee", motif: "numéro SIREN / SIRET invalide" });
            continue;
          }
          donnees = await rechercherEntrepriseParSiren(siren);
        } else if (entree.nom) {
          const resultatsNom = await rechercherEntreprises(String(entree.nom).slice(0, 120), { limite: 5 });
          donnees = meilleureCorrespondance(entree.nom, resultatsNom);
        }
        if (!donnees) {
          // Fiche quand même créée (archivée, statut "introuvable_sirene") :
          // rien n'est perdu silencieusement, voir creerFicheIntrouvable
          // ci-dessus.
          creerFicheIntrouvable({ nomSaisi: saisie, email: entree.email, lot, assigneA, utilisateur: req.utilisateur });
          resultats.push({ saisie, statut: "introuvable", motif: "introuvable dans le répertoire Sirene — fiche créée et archivée" });
          continue;
        }

        const ligne = { saisie, nom: donnees.nom, siren: donnees.siren, ville: donnees.ville };
        // 2. Filtres — une fiche hors champ (moins de 20 salariés, moins de 5
        // ans) est quand même créée et archivée sous un statut dédié plutôt
        // que jetée (statutForce/motifExclusion, voir creerLeadDepuisSiren) ;
        // une entreprise fermée est traitée par le chemin normal ci-dessous,
        // qui l'archive déjà correctement en statut "mort".
        if (estDejaConnu(donnees.siren)) {
          resultats.push({ ...ligne, statut: "existant", motif: "déjà dans le CRM" });
        } else {
          let statutForce = null;
          let motifExclusion = null;
          if ((donnees.effectifEstime || 0) < 20) {
            statutForce = "hors_champ_effectif";
            motifExclusion = `moins de 20 salariés (${donnees.trancheEffectifLabel})`;
          } else if (creeeIlYaMoinsDe5Ans(donnees.dateCreation)) {
            statutForce = "hors_champ_jeune";
            motifExclusion = `créée il y a moins de 5 ans (${donnees.dateCreation})`;
          }
          // 3. Création de la fiche.
          const { existant, liquidation, entreprise } = await creerLeadDepuisSiren(donnees.siren, {
            lot,
            assigneA,
            utilisateur: req.utilisateur,
            statutForce,
            motifExclusion,
          });
          if (existant || !entreprise) {
            resultats.push({ ...ligne, statut: "existant", motif: "déjà dans le CRM" });
          } else if (liquidation) {
            resultats.push({ ...ligne, statut: "ecartee", motif: "liquidation judiciaire (BODACC) — fiche archivée" });
          } else if (statutForce) {
            resultats.push({ ...ligne, statut: "ecartee", motif: `${motifExclusion} — fiche créée et archivée` });
          } else if (!donnees.actif) {
            resultats.push({ ...ligne, statut: "ecartee", motif: "entreprise fermée — fiche créée et archivée" });
          } else {
            const fiche = findEntreprise(entreprise.id);
            if (fiche && donnees.dateCreation) fiche.dateCreation = donnees.dateCreation;
            // Reprise directe des colonnes de contact du fichier (voir note en
            // tête de fichier) — sur une fiche neuve, `contact` est le gabarit
            // vide par défaut (voir creerLeadDepuisSiren), donc écraser
            // email/telephone/nom/fonction ici ne perd jamais une donnée déjà
            // vérifiée par un agent.
            const emailValide = entree.email && EMAIL_VALIDE.test(entree.email) ? entree.email : null;
            if (fiche) {
              if (emailValide) fiche.contact.email = emailValide;
              if (entree.telephone) fiche.contact.telephone = String(entree.telephone).trim();
              if (entree.contactNom) fiche.contact.nom = String(entree.contactNom).trim();
              if (entree.contactFonction) fiche.contact.fonction = String(entree.contactFonction).trim();
              creees.push(fiche);
            }
            resultats.push({
              ...ligne,
              statut: "cree",
              effectif: donnees.trancheEffectifLabel,
              email: Boolean(emailValide),
              telephone: Boolean(entree.telephone),
            });
          }
        }
      } catch (e) {
        if (/Aucune entreprise trouvée/i.test(e.message)) {
          resultats.push({ saisie, statut: "introuvable", motif: "introuvable dans le répertoire Sirene" });
        } else {
          resultats.push({ saisie, statut: "erreur", motif: e.message });
        }
      }
      await attendre(PAUSE_SIRENE_MS);
    }

    if (creees.length) await db.write();
    // Seules les fiches encore sans téléphone partent en recherche IA — celles
    // dont le fichier donnait déjà un téléphone n'ont rien à y gagner (voir
    // note en tête de fichier sur le coût d'une recherche IA inutile).
    const aEnrichir = creees.filter((f) => !f.contact.telephone);
    const avecIA = rechercheIA && aEnrichir.length > 0 && mettreEnFileRechercheIA(aEnrichir);
    res.status(201).json({ lot, resultats, rechercheIA: Boolean(avecIA), nbAvecIA: aEnrichir.length });
  });
}
