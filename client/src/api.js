const BASE = "/api";

async function handle(res) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // 502/503/504 sans message de notre API : c'est l'hébergeur (Render) qui
    // répond à la place du serveur, le temps qu'il redémarre (déploiement ou
    // relance automatique) — quelques dizaines de secondes en général.
    if (!body.error && [502, 503, 504].includes(res.status)) {
      const erreur = new Error(
        "Le serveur redémarre (mise à jour ou relance automatique) — réessayez dans une trentaine de secondes."
      );
      erreur.code = "SERVEUR_INDISPONIBLE";
      throw erreur;
    }
    const erreur = new Error(body.error || `Erreur HTTP ${res.status}`);
    erreur.code = body.code;
    // Envoi de mail bloqué par une fiche déjà suivie par quelqu'un d'autre
    // (voir traiterEnvoiMail côté serveur) : permet d'afficher "Se mettre en
    // binôme" sans que l'agent ait à retrouver la fiche lui-même.
    if (body.ficheId) {
      erreur.ficheId = body.ficheId;
      erreur.agentId = body.agentId;
      erreur.agentNom = body.agentNom;
    }
    // Crédit de l'API Claude épuisé : affiche le bandeau de recharge
    // (voir AlerteCreditsIA.jsx), quel que soit l'écran qui a déclenché l'appel.
    if (body.lienRecharge) {
      erreur.lienRecharge = body.lienRecharge;
      window.dispatchEvent(new CustomEvent("ia:credits-epuises", { detail: { lien: body.lienRecharge, message: body.error } }));
    }
    throw erreur;
  }
  return res.json();
}

// Requêtes en lecture seule : si le serveur est en train de redémarrer, on
// patiente et on réessaie automatiquement plutôt que d'afficher une erreur.
async function avecReprise(appel, { tentatives = 3, delaiMs = 8000 } = {}) {
  for (let essai = 0; ; essai++) {
    try {
      return await appel();
    } catch (e) {
      if (e.code !== "SERVEUR_INDISPONIBLE" || essai >= tentatives) throw e;
      await new Promise((resolve) => setTimeout(resolve, delaiMs));
    }
  }
}

export const api = {
  listEntreprises: (commeAgentId) =>
    fetch(`${BASE}/entreprises${commeAgentId ? `?commeAgentId=${commeAgentId}` : ""}`).then(handle),

  listCategories: () => fetch(`${BASE}/categories`).then(handle),

  getStatutIA: () => fetch(`${BASE}/ia/statut`).then(handle),

  getModelesDisponiblesIA: () => fetch(`${BASE}/ia/modeles-disponibles`).then(handle),

  getEntreprise: (id) => fetch(`${BASE}/entreprises/${id}`).then(handle),

  getSuiviAppel: (id) => fetch(`${BASE}/entreprises/${id}/suivi-appel`).then(handle),
  enregistrerSuiviAppel: (id, data) =>
    fetch(`${BASE}/entreprises/${id}/suivi-appel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }).then(handle),

  patchEntreprise: (id, data) =>
    fetch(`${BASE}/entreprises/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }).then(handle),

  // `report` : simple report d'un RDV / rappel (pas un nouvel appel dans les KPI).
  enregistrerAppel: (id, { issue, date, details, dureeSecondes, report = false }) =>
    fetch(`${BASE}/entreprises/${id}/appels`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ issue, date, details, dureeSecondes, report }),
    }).then(handle),

  enregistrerSortie: (id, { sortie, details, dureeSecondes, doublonDe }) =>
    fetch(`${BASE}/entreprises/${id}/sortie`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sortie, details, dureeSecondes, doublonDe: doublonDe || null }),
    }).then(handle),

  getDoublons: (id) => fetch(`${BASE}/entreprises/${id}/doublons`).then(handle),

  rechercherContactRhAuto: (id) => fetch(`${BASE}/entreprises/${id}/contact-rh-auto`, { method: "POST" }).then(handle),

  ajouterCommentaire: (id, { texte, auteur }) =>
    fetch(`${BASE}/entreprises/${id}/commentaires`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texte, auteur }),
    }).then(handle),

  rechercherSiren: (siren, lot) =>
    fetch(`${BASE}/leads/siren`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siren, lot: lot || null }),
    }).then(handle),

  importerLot: (lot, sirens, assigneA) =>
    fetch(`${BASE}/leads/siren/lot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lot, sirens, assigneA: assigneA || null }),
    }).then(handle),

  // Recherche seule (rien n'est créé côté serveur) : réessai automatique
  // pendant un redémarrage du serveur.
  rechercherProspectsParSecteur: (categorie, { departement, limite, territoire, taille } = {}) =>
    avecReprise(() =>
      fetch(`${BASE}/leads/secteur/rechercher`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categorie, departement: departement || null, limite, territoire: territoire || null, taille: taille || null }),
      }).then(handle)
    ),

  importerProspectsParSecteur: (categorie, lot, sirens, assigneA, rechercheTelephoneIA = true) =>
    fetch(`${BASE}/leads/secteur/importer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categorie, lot, sirens, assigneA: assigneA || null, rechercheTelephoneIA }),
    }).then(handle),

  // `pourAgentId` : un administrateur demande des fiches pour un agent (Mode Manager).
  getDemandeLeads: (pourAgentId) =>
    fetch(`${BASE}/leads/demande${pourAgentId ? `?pourAgentId=${encodeURIComponent(pourAgentId)}` : ""}`).then(handle),
  demanderLeads: (categorie, departement, territoire, taille, nombre, pourAgentId) =>
    fetch(`${BASE}/leads/demande`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categorie: categorie || null,
        departement: departement || null,
        territoire: territoire || null,
        taille: taille || null,
        nombre: nombre || null,
        pourAgentId: pourAgentId || null,
      }),
    }).then(handle),

  // Rendre des fiches au pool général (voir RendreLeads.jsx) : symétrique de
  // la demande ci-dessus — un agent indisponible rend ses fiches non
  // traitées, elles redeviennent disponibles pour n'importe qui.
  // `pourAgentId` : un administrateur rend les fiches d'un agent (Mode Manager).
  getRendreLeads: (pourAgentId) =>
    fetch(`${BASE}/leads/rendre${pourAgentId ? `?pourAgentId=${encodeURIComponent(pourAgentId)}` : ""}`).then(handle),
  rendreLeads: (statut, pourAgentId) =>
    fetch(`${BASE}/leads/rendre`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statut, pourAgentId: pourAgentId || null }),
    }).then(handle),

  lancerEnrichissementTelephones: (inclureDejaTentees = false) =>
    fetch(`${BASE}/leads/enrichir-telephones`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inclureDejaTentees }),
    }).then(handle),

  getStatutEnrichissementTelephones: () => fetch(`${BASE}/leads/enrichir-telephones/statut`).then(handle),

  listLots: () => fetch(`${BASE}/lots`).then(handle),

  listArchives: (commeAgentId) =>
    fetch(`${BASE}/archives${commeAgentId ? `?commeAgentId=${commeAgentId}` : ""}`).then(handle),

  // Binôme : collègue qui seconde l'agent sur la fiche (elle reste aux deux).
  definirBinome: (id, utilisateurId) =>
    fetch(`${BASE}/entreprises/${id}/binome`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utilisateurId: utilisateurId || null }),
    }).then(handle),

  definirSuperviseur: (id, utilisateurId) =>
    fetch(`${BASE}/entreprises/${id}/superviseur`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utilisateurId: utilisateurId || null }),
    }).then(handle),

  assignerEntreprise: (id, utilisateurId) =>
    fetch(`${BASE}/entreprises/${id}/assigner`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utilisateurId: utilisateurId || null }),
    }).then(handle),

  assignerGroupe: (ids, utilisateurId) =>
    fetch(`${BASE}/entreprises/assigner-groupe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, utilisateurId: utilisateurId || null }),
    }).then(handle),

  changerStatutGroupe: (ids, statut) =>
    fetch(`${BASE}/entreprises/statut-groupe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, statut }),
    }).then(handle),

  assignerLot: (lot, utilisateurId) =>
    fetch(`${BASE}/lots/${encodeURIComponent(lot)}/assigner`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utilisateurId: utilisateurId || null }),
    }).then(handle),

  // Self-service : l'agent connecté se voit proposer les vagues encore
  // disponibles et peut s'en attribuer une en un clic, ou la donner à un
  // collègue (utilisateurId facultatif — voir VaguesDisponibles.jsx).
  listLotsDisponibles: () => fetch(`${BASE}/lots/disponibles`).then(handle),
  sAssignerLot: (lot, utilisateurId) =>
    fetch(`${BASE}/lots/${encodeURIComponent(lot)}/sassigner`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utilisateurId: utilisateurId || null }),
    }).then(handle),

  signalerTelephoneInvalide: (id) =>
    fetch(`${BASE}/entreprises/${id}/telephone-invalide`, { method: "POST" }).then(handle),

  rechercherContactAlternatif: (id) =>
    fetch(`${BASE}/entreprises/${id}/rechercher-contact`, { method: "POST" }).then(handle),

  poserQuestionContactIA: (id, question) =>
    fetch(`${BASE}/entreprises/${id}/question-contact-ia`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }).then(handle),

  genererEmailIA: (id) => fetch(`${BASE}/entreprises/${id}/generer-email`, { method: "POST" }).then(handle),

  // Outil "ESAT Tremplin / TIH" du CRM (voir PanelEsatTremplin.jsx) : barème
  // de contribution par unité manquante, au SMIC actuel — même moteur que le
  // simulateur public et les fiches entreprise.
  getBaremeOeth: () => fetch(`${BASE}/oeth/bareme`).then(handle),

  // Assistant général du CRM (bouton flottant au-dessus du chat d'équipe,
  // voir AssistantDomaineCrm.jsx) : question libre sur l'OETH, la
  // contribution/surcontribution, ESAT Tremplin, TIH, OU sur l'utilisation du
  // CRM — sans lien avec une entreprise précise. `contexte` indique juste si
  // une fiche est ouverte (et son statut), pour adapter la réponse et
  // éventuellement pointer la bonne zone de l'interface.
  demanderAssistantDomaine: (question, contexte) =>
    fetch(`${BASE}/assistant-domaine`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, contexte }),
    }).then(handle),

  corrigerTexte: (texte) =>
    fetch(`${BASE}/ia/corriger-texte`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texte }),
    }).then(handle),

  analyserDicteeIA: (id, transcription) =>
    fetch(`${BASE}/entreprises/${id}/dictee-ia`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcription }),
    }).then(handle),

  getArgumentaireAgefiph: () => fetch(`${BASE}/argumentaire-agefiph`).then(handle),

  // Édition réservée aux super-administrateurs (voir exigerSuperAdmin côté
  // serveur) — les boutons correspondants ne s'affichent que pour ce rôle,
  // mais le serveur revalide de toute façon en cas d'appel direct.
  modifierArgumentaireAgefiph: (contenu) =>
    fetch(`${BASE}/argumentaire-agefiph`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(contenu),
    }).then(handle),

  reinitialiserArgumentaireAgefiph: () => fetch(`${BASE}/argumentaire-agefiph/reinitialiser`, { method: "POST" }).then(handle),

  getScriptVente: () => fetch(`${BASE}/script-vente`).then(handle),

  modifierScriptVente: (sections) =>
    fetch(`${BASE}/script-vente`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sections }),
    }).then(handle),

  reinitialiserScriptVente: () => fetch(`${BASE}/script-vente/reinitialiser`, { method: "POST" }).then(handle),

  getObjectionsVente: () => fetch(`${BASE}/objections-vente`).then(handle),

  getModelesMails: () => fetch(`${BASE}/modeles-mails`).then(handle),
  // Campagnes d'e-mails (super-administrateur, voir server/src/campagnes.js).
  listCampagnes: () => fetch(`${BASE}/campagnes`).then(handle),
  // Recherche des e-mails publiés en lot (payante, voir server/src/emailsEnLot.js).
  statutEmailsEnLot: () => fetch(`${BASE}/campagnes-emails/statut`).then(handle),
  apercuEmailsEnLot: (donnees) =>
    fetch(`${BASE}/campagnes-emails/apercu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  lancerEmailsEnLot: (donnees) =>
    fetch(`${BASE}/campagnes-emails/lancer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  arreterEmailsEnLot: () => fetch(`${BASE}/campagnes-emails/arreter`, { method: "POST" }).then(handle),
  apercuCampagne: (donnees) =>
    fetch(`${BASE}/campagnes/apercu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  testCampagne: (donnees) =>
    fetch(`${BASE}/campagnes/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  creerCampagne: (donnees) =>
    fetch(`${BASE}/campagnes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  // Lecture seule, pour un manager : campagnes de sa propre équipe (voir
  // server/src/campagnes.js, GET /api/mon-equipe/campagnes).
  getCampagnesMonEquipe: () => fetch(`${BASE}/mon-equipe/campagnes`).then(handle),
  // Lecture seule, personnelle : mes propres campagnes, cantonnées à mes
  // fiches assignées (voir server/src/campagnes.js, GET /api/mes-campagnes) —
  // accessible à tout compte, pas seulement aux managers.
  getMesCampagnes: () => fetch(`${BASE}/mes-campagnes`).then(handle),
  actionCampagne: (id, action) => fetch(`${BASE}/campagnes/${id}/${action}`, { method: "POST" }).then(handle),
  reglagesCampagnes: (donnees) =>
    fetch(`${BASE}/campagnes-reglages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  modifierModelesMails: (modeles) =>
    fetch(`${BASE}/modeles-mails`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modeles }),
    }).then(handle),

  reinitialiserModelesMails: () => fetch(`${BASE}/modeles-mails/reinitialiser`, { method: "POST" }).then(handle),

  // Public, sans authentification (landing page /vitrine).
  getVitrine: () => fetch(`${BASE}/vitrine`).then(handle),

  simulerObligationsOeth: (q) => fetch(`${BASE}/vitrine/simulation?q=${encodeURIComponent(q)}`).then(handle),

  // saisie : { effectif, boeth, coutMainOeuvreSousTraitance, nbEcap,
  // depensesDeductibles, aEmployeBoeth4Ans } — voir simulerContributionOeth.
  getReferentielVitrine: () => fetch(`${BASE}/vitrine/referentiel`).then(handle),

  // Page publique "Pilotage handicap" : rendez-vous expert et démo.
  getDisponibilitesRdv: () => fetch(`${BASE}/vitrine/rdv/disponibilites`).then(handle),

  reserverRdv: (donnees) =>
    fetch(`${BASE}/vitrine/rdv`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  getOptionsDemo: () => fetch(`${BASE}/vitrine/demo/options`).then(handle),

  // Prise de rendez-vous depuis le bouton « Parler à un conseiller » d'un
  // e-mail (lien propre à la fiche, voir server/src/vitrineRdv.js).
  // « Confirmer ma fiche » (voir server/src/ficheClient.js).
  envoyerFicheClient: (id, destinataire, cc = []) =>
    fetch(`${BASE}/entreprises/${id}/fiche-client/envoyer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destinataire, cc }),
    }).then(handle),
  lienFicheClient: (id) => fetch(`${BASE}/entreprises/${id}/fiche-client/lien`).then(handle),
  recevoirLienDossier: (email) =>
    fetch(`${BASE}/vitrine/lien-dossier`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }).then(handle),
  getMaFiche: (jeton) => fetch(`${BASE}/vitrine/ma-fiche/${encodeURIComponent(jeton)}`).then(handle),
  calculMaFiche: (jeton, effectif, rqth, depuisZero = "") =>
    fetch(
      `${BASE}/vitrine/ma-fiche/${encodeURIComponent(jeton)}/calcul?effectif=${encodeURIComponent(effectif)}&rqth=${encodeURIComponent(rqth)}&depuisZero=${encodeURIComponent(depuisZero)}`
    ).then(handle),
  confirmerMaFiche: (jeton, donnees) =>
    fetch(`${BASE}/vitrine/ma-fiche/${encodeURIComponent(jeton)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  getRdvClient: (jeton) => fetch(`${BASE}/vitrine/rdv-client/${encodeURIComponent(jeton)}`).then(handle),
  reserverRdvClient: (jeton, donnees) =>
    fetch(`${BASE}/vitrine/rdv-client/${encodeURIComponent(jeton)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  marquerRdvClientVu: (id) => fetch(`${BASE}/entreprises/${id}/rdv-client/vu`, { method: "POST" }).then(handle),

  // Mission de contrôle et de suivi (voir ConfirmerEchangeClient.jsx et
  // server/src/controleRdv.js) : le client confirme, le jour du RDV, que
  // l'échange a bien eu lieu avec le conseiller.
  getControleEchange: (jeton) => fetch(`${BASE}/vitrine/confirmer-echange/${encodeURIComponent(jeton)}`).then(handle),
  confirmerControleEchange: (jeton, donnees) =>
    fetch(`${BASE}/vitrine/confirmer-echange/${encodeURIComponent(jeton)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  marquerControleEchangeVu: (id) => fetch(`${BASE}/entreprises/${id}/controle-echange/vu`, { method: "POST" }).then(handle),

  signalerSollicitation: (donnees) =>
    fetch(`${BASE}/vitrine/vigilance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  demanderDemo: (donnees) =>
    fetch(`${BASE}/vitrine/demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  simulerContributionVitrine: (saisie) =>
    fetch(`${BASE}/vitrine/calculer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(saisie),
    }).then(handle),

  telechargerSyntheseSimulation: async (saisie) => {
    const res = await fetch(`${BASE}/vitrine/synthese-pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(saisie),
    });
    if (!res.ok) await handle(res);
    return res.blob();
  },

  envoyerSyntheseParEmail: (saisie) =>
    fetch(`${BASE}/vitrine/synthese-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(saisie),
    }).then(handle),

  contacterConseillerVitrine: ({ nom, email, telephone, entreprise, message }) =>
    fetch(`${BASE}/vitrine/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom, email, telephone, entreprise, message }),
    }).then(handle),

  // Page publique CEE — serres agricoles (/vitrine/cee-serres) : voir
  // server/src/index.js, POST /api/vitrine/cee-serres.
  demanderContactSerresCee: (donnees) =>
    fetch(`${BASE}/vitrine/cee-serres`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  getStatutMail: () => fetch(`${BASE}/emails/statut`).then(handle),

  getEmailsNonLus: () => fetch(`${BASE}/emails/non-lus`).then(handle),
  // Boîte mail du CRM (voir server/src/boiteMail.js).
  listBoiteMail: ({ dossier, q, page, commeAgentId }) =>
    fetch(
      `${BASE}/boite-mail?${new URLSearchParams({
        dossier,
        q: q || "",
        page: String(page || 1),
        ...(commeAgentId ? { commeAgentId } : {}),
      })}`
    ).then(handle),
  marquerMailLu: (entrepriseId, mailId) =>
    fetch(`${BASE}/boite-mail/lu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entrepriseId, mailId }),
    }).then(handle),
  rattacherMail: (mailId, entrepriseId) =>
    fetch(`${BASE}/boite-mail/a-rattacher/${mailId}/rattacher`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entrepriseId }),
    }).then(handle),
  basculerSuiviMail: (entrepriseId, mailId, suivi) =>
    fetch(`${BASE}/boite-mail/suivi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entrepriseId, mailId, suivi }),
    }).then(handle),
  reporterMail: (entrepriseId, mailId, jusqua) =>
    fetch(`${BASE}/boite-mail/en-attente`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entrepriseId, mailId, jusqua }),
    }).then(handle),
  releverBoiteMail: () => fetch(`${BASE}/boite-mail/relever`, { method: "POST" }).then(handle),
  importerHistoriqueBoiteMail: (pourUtilisateurId) =>
    fetch(`${BASE}/boite-mail/importer-historique`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pourUtilisateurId: pourUtilisateurId || null }),
    }).then(handle),
  backfillHtmlBoiteMail: () => fetch(`${BASE}/boite-mail/backfill-html`, { method: "POST" }).then(handle),
  supprimerMailARattacher: (mailId) => fetch(`${BASE}/boite-mail/a-rattacher/${mailId}`, { method: "DELETE" }).then(handle),

  marquerEmailsLus: (id) => fetch(`${BASE}/entreprises/${id}/emails/lu`, { method: "POST" }).then(handle),

  // Avec `piecesJointes` (tableau de File, 5 maximum) : passe en
  // multipart/form-data — le serveur décode alors cc/booléens depuis du texte
  // (voir avecPiecesJointesMail dans index.js). Sans pièce jointe : JSON
  // classique, inchangé pour les appels existants (Répondre, MessagerieMail.jsx).
  envoyerEmail: (
    id,
    { objet, corps, joindrePdf = false, destinataire, cc = [], formatOfficiel = false, depuis = "generale", testVersMoi = false, brouillonId = null, piecesJointes = [] }
  ) => {
    if (piecesJointes.length > 0) {
      const donnees = new FormData();
      donnees.append("objet", objet);
      donnees.append("corps", corps);
      donnees.append("destinataire", destinataire || "");
      donnees.append("joindrePdf", joindrePdf ? "1" : "0");
      donnees.append("formatOfficiel", formatOfficiel ? "1" : "0");
      donnees.append("depuis", depuis);
      donnees.append("testVersMoi", testVersMoi ? "1" : "0");
      if (brouillonId) donnees.append("brouillonId", brouillonId);
      donnees.append("cc", JSON.stringify(cc));
      for (const f of piecesJointes) donnees.append("piecesJointes", f);
      return fetch(`${BASE}/entreprises/${id}/emails/envoyer`, { method: "POST", body: donnees }).then(handle);
    }
    return fetch(`${BASE}/entreprises/${id}/emails/envoyer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objet, corps, joindrePdf, destinataire, cc, formatOfficiel, depuis, testVersMoi, brouillonId }),
    }).then(handle);
  },

  // Depuis « Nouveau message » dans la Boîte mail quand aucune fiche n'a été
  // liée (adresse tapée directement) : le serveur relie quand même si
  // l'adresse correspond à une fiche connue (voir trouverFicheExpediteur),
  // sinon le mail part en texte simple et reste « À rattacher ».
  envoyerMailDepuisBoite: ({ objet, corps, destinataire, cc = [], piecesJointes = [], depuis = "generale" }) => {
    const donnees = new FormData();
    donnees.append("objet", objet);
    donnees.append("corps", corps);
    donnees.append("destinataire", destinataire || "");
    donnees.append("cc", JSON.stringify(cc));
    donnees.append("depuis", depuis);
    for (const f of piecesJointes) donnees.append("piecesJointes", f);
    return fetch(`${BASE}/boite-mail/envoyer`, { method: "POST", body: donnees }).then(handle);
  },

  apercuEmail: (id, { corps, depuis = "generale" }) =>
    fetch(`${BASE}/entreprises/${id}/emails/apercu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ corps, depuis }),
    }).then(handle),

  enregistrerBrouillon: (id, donnees) =>
    fetch(`${BASE}/entreprises/${id}/brouillons`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  supprimerBrouillon: (id, brouillonId) =>
    fetch(`${BASE}/entreprises/${id}/brouillons/${brouillonId}`, { method: "DELETE" }).then(handle),

  // Modèles de mail personnels (propres au compte connecté, voir
  // server/src/monCompte.js) : à l'inverse d'un brouillon, pas liés à une
  // fiche — réutilisables pour n'importe quel destinataire.
  listMesModeles: () => fetch(`${BASE}/moi/modeles`).then(handle),
  enregistrerModele: (nom, objet, corps) =>
    fetch(`${BASE}/moi/modeles`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom, objet, corps }),
    }).then(handle),
  supprimerModele: (id) => fetch(`${BASE}/moi/modeles/${id}`, { method: "DELETE" }).then(handle),

  soumettreFicheProspection: (id, donnees) =>
    fetch(`${BASE}/entreprises/${id}/fiche-prospection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  getAuthConfig: () => fetch(`${BASE}/auth/config`).then(handle),

  demanderLien: (email, { prenom, nom, espaceSouhaite } = {}) =>
    fetch(`${BASE}/auth/demander-lien`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, prenom: prenom || "", nom: nom || "", espaceSouhaite: espaceSouhaite || "" }),
    }).then(handle),

  connexionMotDePasse: (email, motDePasse) =>
    fetch(`${BASE}/auth/connexion-mot-de-passe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, motDePasse }),
    }).then(handle),

  connexionGoogle: (idToken) =>
    fetch(`${BASE}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    }).then(handle),

  getMoi: () => fetch(`${BASE}/auth/moi`).then(handle),

  deconnexion: () => fetch(`${BASE}/auth/deconnexion`, { method: "POST" }).then(handle),

  // Remplace le mot de passe provisoire reçu à la création du compte (voir
  // ChangerMotDePasseOblige.jsx).
  changerMonMotDePasse: (motDePasse) =>
    fetch(`${BASE}/auth/changer-mot-de-passe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motDePasse }),
    }).then(handle),

  listUtilisateurs: () => fetch(`${BASE}/utilisateurs`).then(handle),

  creerUtilisateur: ({ email, prenom, nom, telephone, siret, role, motDePasse, equipeId, espace }) =>
    fetch(`${BASE}/utilisateurs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        prenom: prenom || "",
        nom: nom || "",
        telephone: telephone || "",
        siret: siret || "",
        role: role || "agent",
        motDePasse: motDePasse || "",
        equipeId: equipeId || null,
        espace: espace || "",
      }),
    }).then(handle),

  definirMotDePasse: (id, motDePasse) =>
    fetch(`${BASE}/utilisateurs/${id}/mot-de-passe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motDePasse: motDePasse || "" }),
    }).then(handle),

  renvoyerLien: (id) => fetch(`${BASE}/utilisateurs/${id}/renvoyer-lien`, { method: "POST" }).then(handle),

  validerUtilisateur: (id, role) =>
    fetch(`${BASE}/utilisateurs/${id}/valider`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    }).then(handle),

  refuserUtilisateur: (id) => fetch(`${BASE}/utilisateurs/${id}/refuser`, { method: "POST" }).then(handle),

  supprimerUtilisateur: (id) => fetch(`${BASE}/utilisateurs/${id}`, { method: "DELETE" }).then(handle),

  // Équipes (bureaux) : voir server/src/equipes.js.
  listEquipes: () => fetch(`${BASE}/equipes`).then(handle),

  // "Mon équipe" (manager, limité à sa propre équipe) : voir
  // server/src/equipes.js, GET/POST /api/mon-equipe…
  getMonEquipe: () => fetch(`${BASE}/mon-equipe`).then(handle),

  creerMembreMonEquipe: ({ prenom, nom, email, telephone }) =>
    fetch(`${BASE}/mon-equipe/membres`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prenom: prenom || "", nom: nom || "", email, telephone: telephone || "" }),
    }).then(handle),

  // Import manuel (manager ou admin, sans Sirène ni IA) et demande
  // d'autorisation pour l'import par Sirène — voir server/src/importFichier.js.
  importerManuel: ({ entrees, lot, assigneA }) =>
    fetch(`${BASE}/leads/import-manuel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entrees, lot, assigneA: assigneA || null }),
    }).then(handle),

  demanderImportSirene: (message) =>
    fetch(`${BASE}/leads/demande-import-sirene`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message || "" }),
    }).then(handle),

  listDemandesImportSirene: () => fetch(`${BASE}/leads/demandes-import-sirene`).then(handle),

  traiterDemandeImportSirene: (id) =>
    fetch(`${BASE}/leads/demandes-import-sirene/${id}/traiter`, { method: "POST" }).then(handle),

  creerEquipe: ({ nom, espace, managerId }) =>
    fetch(`${BASE}/equipes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom, espace, managerId: managerId || null }),
    }).then(handle),

  modifierEquipe: (id, { nom, espace, managerId, actif }) =>
    fetch(`${BASE}/equipes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom, espace, managerId, actif }),
    }).then(handle),

  // `mail: null` retire la boîte propre (l'équipe retombe sur la boîte partagée).
  definirMailEquipe: (id, mail) =>
    fetch(`${BASE}/equipes/${id}/mail`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mail }),
    }).then(handle),

  // Diagnostic « mails reçus manquants » pour le manager de cette équipe
  // (voir server/src/index.js, POST /api/equipes/:id/diagnostiquer-mails) :
  // relit la boîte propre de l'équipe et rattache automatiquement les fiches
  // orphelines (sans équipe ni agent), sans jamais toucher à une fiche d'une
  // autre équipe.
  diagnostiquerMailsEquipe: (id) => fetch(`${BASE}/equipes/${id}/diagnostiquer-mails`, { method: "POST" }).then(handle),

  // Boîte mail propre à un espace (OETH/CEE — domaine dédié) : voir
  // server/src/espaces.js. Même esprit que définirMailEquipe ci-dessus ;
  // `mail: null` retire la boîte propre (l'espace retombe sur la boîte
  // partagée).
  definirMailEspace: (id, mail) =>
    fetch(`${BASE}/espaces/${id}/mail`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mail }),
    }).then(handle),

  // Tous les espaces, y compris désactivés (administration — voir
  // AdminEspaces.jsx et server/src/espaces.js, GET /api/espaces/tous).
  listerEspacesAdmin: () => fetch(`${BASE}/espaces/tous`).then(handle),

  // Création d'un nouvel espace (nouvelle ligne d'activité, sans développeur
  // ni nouveau déploiement) — voir AdminEspaces.jsx.
  creerEspace: (donnees) =>
    fetch(`${BASE}/espaces`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  supprimerEspace: (id) => fetch(`${BASE}/espaces/${id}`, { method: "DELETE" }).then(handle),

  modifierEspace: (id, donnees) =>
    fetch(`${BASE}/espaces/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  // Porte d'entrée publique d'un espace (sans connexion) — voir
  // Connexion.jsx et server/src/espaces.js, GET /api/espaces/porte/:id.
  getPorteEspace: (id) => fetch(`${BASE}/espaces/porte/${id}`).then(handle),

  definirEquipeUtilisateur: (utilisateurId, equipeId) =>
    fetch(`${BASE}/utilisateurs/${utilisateurId}/equipe`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ equipeId: equipeId || null }),
    }).then(handle),

  // Équipes supplémentaires vues par un manager ("manager principal"), en
  // plus de sa propre équipe — remplace toute la liste à chaque appel.
  definirEquipesSuperviseesUtilisateur: (utilisateurId, equipeIds) =>
    fetch(`${BASE}/utilisateurs/${utilisateurId}/equipes-supervisees`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ equipeIds }),
    }).then(handle),

  // Boîte mail personnelle d'un compte — `mail: null` la retire (le compte
  // retombe sur la boîte de son équipe, ou la boîte partagée). Voir
  // server/src/auth.js (mailPersonnel) et le champ `depuis` de
  // POST .../emails/envoyer pour l'utiliser à l'envoi.
  definirMailPersonnel: (utilisateurId, mail) =>
    fetch(`${BASE}/utilisateurs/${utilisateurId}/mail`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mail }),
    }).then(handle),

  listCollegues: () => fetch(`${BASE}/utilisateurs/collegues`).then(handle),

  listCanauxChat: () => fetch(`${BASE}/chat/canaux`).then(handle),

  listMessagesChat: (canalId) => fetch(`${BASE}/chat/canaux/${canalId}/messages`).then(handle),

  envoyerMessageChat: (canalId, texte) =>
    fetch(`${BASE}/chat/canaux/${canalId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texte }),
    }).then(handle),

  marquerCanalLu: (canalId) => fetch(`${BASE}/chat/canaux/${canalId}/lu`, { method: "POST" }).then(handle),

  creerGroupeChat: (nom, membres) =>
    fetch(`${BASE}/chat/groupes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom, membres }),
    }).then(handle),

  ouvrirConversationPrivee: (utilisateurId) =>
    fetch(`${BASE}/chat/prive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utilisateurId }),
    }).then(handle),

  getEcheances: () => fetch(`${BASE}/echeances`).then(handle),

  getNotifications: (commeAgentId) =>
    fetch(`${BASE}/notifications${commeAgentId ? `?commeAgentId=${commeAgentId}` : ""}`).then(handle),

  envoyerBattementPresence: () => fetch(`${BASE}/presence/battement`, { method: "POST" }).then(handle),

  getMesKpisPresence: ({ semaine = 0, commeAgentId } = {}) => {
    const params = new URLSearchParams({ semaine: String(semaine) });
    if (commeAgentId) params.set("commeAgentId", commeAgentId);
    return fetch(`${BASE}/presence/moi?${params}`).then(handle);
  },

  getKpisEquipePresence: ({ semaine = 0 } = {}) =>
    fetch(`${BASE}/presence/equipe?semaine=${semaine}`).then(handle),

  // Espace AcademTrade (formation trading) — côté client final, compte séparé
  // du CRM (voir academtradeAuth.js / academtrade.js).
  academtradeInfosJeton: (jeton) => fetch(`${BASE}/academtrade/definir-mot-de-passe/${encodeURIComponent(jeton)}`).then(handle),
  academtradeDefinirMotDePasse: (jeton, motDePasse) =>
    fetch(`${BASE}/academtrade/definir-mot-de-passe/${encodeURIComponent(jeton)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motDePasse }),
    }).then(handle),
  academtradeConnexion: (email, motDePasse) =>
    fetch(`${BASE}/academtrade/connexion`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, motDePasse }),
    }).then(handle),
  academtradeDeconnexion: () => fetch(`${BASE}/academtrade/deconnexion`, { method: "POST" }).then(handle),
  academtradeMoi: () => fetch(`${BASE}/academtrade/moi`).then(handle),
  academtradeMarche: () => fetch(`${BASE}/academtrade/marche`).then(handle),
  academtradePositions: () => fetch(`${BASE}/academtrade/positions`).then(handle),
  academtradeOuvrirPosition: (donnees) =>
    fetch(`${BASE}/academtrade/positions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  academtradeFermerPosition: (id) => fetch(`${BASE}/academtrade/positions/${id}/fermer`, { method: "POST" }).then(handle),
  academtradeRetraits: () => fetch(`${BASE}/academtrade/retraits`).then(handle),
  academtradeDemanderRetrait: (montant) =>
    fetch(`${BASE}/academtrade/retraits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ montant }),
    }).then(handle),
  academtradeCatalogue: () => fetch(`${BASE}/academtrade/catalogue`).then(handle),
  academtradeMettreAJourProfil: (donnees) =>
    fetch(`${BASE}/academtrade/moi`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  academtradeChangerMotDePasse: (ancien, nouveau) =>
    fetch(`${BASE}/academtrade/mot-de-passe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ancien, nouveau }),
    }).then(handle),
  academtradeEnvoyerDocument: (type, fichier) => {
    const donnees = new FormData();
    donnees.append("type", type);
    donnees.append("fichier", fichier);
    return fetch(`${BASE}/academtrade/documents`, { method: "POST", body: donnees }).then(handle);
  },

  // Espace AcademTrade — côté gestionnaire de compte (CRM).
  academtradeClients: () => fetch(`${BASE}/academtrade/clients`).then(handle),
  academtradeClient: (id) => fetch(`${BASE}/academtrade/clients/${id}`).then(handle),
  academtradeTraiterRetrait: (clientId, retraitId, decision, commentaire) =>
    fetch(`${BASE}/academtrade/clients/${clientId}/retraits/${retraitId}/traiter`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, commentaire }),
    }).then(handle),
  academtradeUrlDocument: (clientId, type) => `${BASE}/academtrade/clients/${clientId}/documents/${type}`,
  academtradeTraiterDocument: (clientId, type, decision, commentaire) =>
    fetch(`${BASE}/academtrade/clients/${clientId}/documents/${type}/statut`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, commentaire }),
    }).then(handle),
  academtradeCreerClientTest: (donnees) =>
    fetch(`${BASE}/academtrade/clients`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),

  // Signature électronique des contrats (onglet Contrats, Super Admin —
  // voir contratsSignature.js côté serveur).
  listContratsModeles: () => fetch(`${BASE}/contrats-modeles`).then(handle),
  sauvegarderContratModele: (code, donnees) =>
    fetch(`${BASE}/contrats-modeles/${code}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  listContrats: () => fetch(`${BASE}/contrats`).then(handle),
  creerContrat: (donnees) =>
    fetch(`${BASE}/contrats`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  renvoyerContrat: (id) => fetch(`${BASE}/contrats/${id}/renvoyer`, { method: "POST" }).then(handle),
  annulerContrat: (id) => fetch(`${BASE}/contrats/${id}/annuler`, { method: "POST" }).then(handle),
  contresignerContrat: (id, donnees) =>
    fetch(`${BASE}/contrats/${id}/contresigner`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(donnees),
    }).then(handle),
  urlPdfContrat: (id) => `${BASE}/contrats/${id}/pdf`,

  // Page publique de signature (sans connexion, jeton du lien reçu par e-mail).
  ouvrirSignaturePublique: (jeton) =>
    fetch(`${BASE}/signature-publique/ouvrir`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jeton }),
    }).then(handle),
  envoyerCodeSignaturePublique: (jeton) =>
    fetch(`${BASE}/signature-publique/envoyer-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jeton }),
    }).then(handle),
  signerSignaturePublique: (jeton, donnees) =>
    fetch(`${BASE}/signature-publique/signer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jeton, ...donnees }),
    }).then(handle),
};
