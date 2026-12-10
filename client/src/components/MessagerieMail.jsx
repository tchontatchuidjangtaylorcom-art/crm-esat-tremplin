import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useContenuAide } from "../useContenuAide.js";
import { formatDateHeure } from "../constants.js";
import { construireSignature, remplirJetons } from "../mailSignature.js";
import BoutonCorrection from "./BoutonCorrection.jsx";
import { useAuth } from "../AuthContext.jsx";
import { estAdmin } from "../roles.js";
import { ecouterPointeurAssistant, pointerElement } from "../assistantActions.js";
import { useEspaces } from "../espace.js";

// Fil de messagerie mail réel avec le contact de l'entreprise (boîte IMAP/SMTP
// du pôle — voir server/src/mail.js). Reste utilisable même sans boîte
// connectée : affiche juste un message explicatif et masque l'envoi.
// Toutes les adresses connues pour cette entreprise (principale + alternatifs
// gérés dans "Informations structure" — voir GestionEmails.jsx), pour le
// sélecteur de destinataire ci-dessous.
const AUTRE_ADRESSE = "__autre__";
const EMAIL_VALIDE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function destinatairesDisponibles(entreprise) {
  const contact = entreprise.contact || {};
  const liste = [];
  if (contact.email) liste.push({ email: contact.email, label: "Principal" });
  for (const alt of contact.emailsAlternatifs || []) {
    if (alt.email) liste.push({ email: alt.email, label: alt.note || "Autre" });
  }
  return liste;
}

export default function MessagerieMail({ entreprise, onMaj }) {
  // Rédaction par l'IA (payante) réservée aux administrateurs.
  const { utilisateur } = useAuth();
  const iaAutorisee = estAdmin(utilisateur);
  // Génération IA et synthèse PDF : bâties autour des données/textes OETH —
  // masquées hors de cet espace (voir espaces.js). Modèles et mise en page
  // officielle ont désormais un équivalent CEE (voir modelesMails.js et
  // emailOfficiel.js) : plus besoin de les masquer.
  const { estOeth, estCee, espace } = useEspaces();
  // Mise en page officielle disponible pour OETH et CEE (voir
  // server/src/emailOfficiel.js) — à étendre ici quand un nouvel espace en a une.
  const formatOfficielDisponible = estOeth || estCee;
  // « M'envoyer un test » : visible du super-administrateur uniquement.
  const testAutorise = utilisateur?.role === "super_admin";
  // Repliée par défaut (une seule ligne) : remontée en haut de la fiche (voir
  // EntrepriseDetail.jsx), elle ne doit pas occuper une pleine section tant
  // qu'aucun mail n'est en cours de rédaction — un clic déplie le fil complet
  // + le formulaire, et l'envoi replie automatiquement pour regagner l'espace.
  // Fiche PDN (pas de numéro) ou Anglais (entreprise anglophone) : le mail
  // est le seul canal, boîte ouverte d'office.
  const estProspectionMail = entreprise.statut === "pdn" || entreprise.statut === "anglais";
  const [ouvert, setOuvert] = useState(estProspectionMail);
  useEffect(() => {
    if (estProspectionMail) setOuvert(true);
  }, [estProspectionMail]);
  // L'assistant général du CRM ("comment envoyer un mail ?") peut ouvrir la
  // boîte directement plutôt que de se contenter de l'expliquer en texte.
  useEffect(
    () =>
      ecouterPointeurAssistant("ecrire_mail", () => {
        setOuvert(true);
        setTimeout(() => pointerElement("assistant-mail"), 50);
      }),
    []
  );
  const [statutMail, setStatutMail] = useState(null);
  const [objet, setObjet] = useState("");
  const [corps, setCorps] = useState("");
  // Synthèse PDF optionnelle : décochée par défaut (les montants sont
  // présentés au téléphone), l'agent la coche s'il veut la joindre.
  const [joindrePdf, setJoindrePdf] = useState(false);
  // Mise en page officielle (voir server/src/emailOfficiel.js) et envoi de
  // test à l'adresse du compte connecté, sans rien inscrire sur la fiche.
  const [formatOfficiel, setFormatOfficiel] = useState(true);
  // Boîte générale (par défaut) ou boîte mail personnelle du compte connecté
  // (voir server/src/auth.js, mailPersonnel) — réglable seulement si l'admin
  // en a configuré une pour ce compte (page « Gestion des accès »). Utile
  // par exemple pour qu'un manager reprenne un dossier en direct : à partir
  // de ce premier envoi personnel, les réponses du client arrivent dans sa
  // boîte, plus dans la boîte générale.
  const boitePersoDisponible = Boolean(utilisateur?.mail?.configuree);
  const [depuis, setDepuis] = useState("generale");
  const [testEnCours, setTestEnCours] = useState(false);
  const [testEnvoye, setTestEnvoye] = useState(null);
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  // Envoi bloqué car la fiche est déjà suivie par un autre agent (voir
  // traiterEnvoiMail côté serveur, erreur enrichie de ficheId/agentNom) :
  // propose de se mettre en binôme plutôt que de laisser l'agent bloqué
  // sans recours (voir seMettreEnBinome ci-dessous).
  const [blocageBinome, setBlocageBinome] = useState(null);
  const [binomeEnCours, setBinomeEnCours] = useState(false);
  const [binomeFait, setBinomeFait] = useState(false);
  const [toastEnvoi, setToastEnvoi] = useState(null);
  const [iaConfiguree, setIaConfiguree] = useState(null);
  const [generationEnCours, setGenerationEnCours] = useState(false);
  const [erreurGeneration, setErreurGeneration] = useState(null);
  const destinataires = destinatairesDisponibles(entreprise);
  const [destinataire, setDestinataire] = useState(entreprise.contact?.email || destinataires[0]?.email || "");
  // Adresse tapée directement ici (fiche sans e-mail, ou « Autre adresse… ») :
  // enregistrée sur la fiche à l'envoi, sans repasser par "Informations
  // structure".
  const [autreAdresse, setAutreAdresse] = useState("");
  const saisieLibre = destinataires.length === 0 || destinataire === AUTRE_ADRESSE;
  const destinataireEffectif = saisieLibre ? autreAdresse.trim() : destinataire;
  // « Confirmer ma fiche » (voir server/src/ficheClient.js) : envoi en un clic
  // pendant l'appel, et ouverture de la page client pour la tester.
  const [ficheClientEnCours, setFicheClientEnCours] = useState(false);
  const [ficheClientInfo, setFicheClientInfo] = useState(null);
  // Lien de la page client préparé dès l'ouverture de la boîte mail : un vrai
  // lien (et non un bouton qui ouvre un onglet après coup) s'ouvre toujours,
  // sans être bloqué par le navigateur.
  const [lienPageClient, setLienPageClient] = useState(null);
  useEffect(() => {
    // Fiche client (effectif + bénéficiaires RQTH) : propre à OETH.
    if (!ouvert || lienPageClient || !estOeth) return;
    api
      .lienFicheClient(entreprise.id)
      .then(({ url }) => setLienPageClient(new URL(url).pathname))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, entreprise.id]);
  // Copie (CC) : autres adresses de la fiche cochées + adresses saisies
  // (données par l'interlocuteur), séparées par des virgules.
  const [copiesCochees, setCopiesCochees] = useState([]);
  const [copiesSaisies, setCopiesSaisies] = useState("");
  const copies = [
    ...copiesCochees.filter((a) => a !== destinataireEffectif && destinataires.some((d) => d.email === a)),
    ...copiesSaisies.split(/[\s,;]+/).map((a) => a.trim()).filter(Boolean),
  ];
  const [adressesEnregistrees, setAdressesEnregistrees] = useState(null);

  // Reste sur l'adresse choisie tant qu'elle existe toujours dans la liste ;
  // ne revient sur la principale que si elle a disparu (fiche changée,
  // adresse retirée dans "Informations structure" pendant que ce fil est ouvert).
  useEffect(() => {
    if (destinataire !== AUTRE_ADRESSE && !destinataires.some((d) => d.email === destinataire)) {
      setDestinataire(entreprise.contact?.email || destinataires[0]?.email || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entreprise.id, entreprise.contact?.email, entreprise.contact?.emailsAlternatifs]);

  // Le toast se referme tout seul après quelques secondes — pas besoin d'une
  // action de l'agent pour le faire disparaître.
  useEffect(() => {
    if (!toastEnvoi) return;
    const id = setTimeout(() => setToastEnvoi(null), 4000);
    return () => clearTimeout(id);
  }, [toastEnvoi]);
  const { data: modeles } = useContenuAide("modeles-mails", api.getModelesMails);

  useEffect(() => {
    // Un échec passager (réseau mobile) ne doit plus bloquer le bouton
    // Envoyer jusqu'au rechargement de la page : on réessaie, et sans
    // réponse le bouton reste utilisable (le serveur refusera s'il le faut).
    let essais = 0;
    const lireStatut = () =>
      api
        .getStatutMail()
        .then(setStatutMail)
        .catch(() => {
          if (++essais < 4) setTimeout(lireStatut, 3000 * essais);
        });
    lireStatut();
    api
      .getStatutIA()
      .then((r) => setIaConfiguree(r.configuree))
      .catch(() => setIaConfiguree(false));
  }, []);

  // Marque les mails reçus comme lus dès que ce fil est affiché (= la fiche
  // est ouverte), pour faire disparaître la notification globale.
  useEffect(() => {
    const nonLus = (entreprise.emails || []).some((m) => m.direction === "recu" && !m.lu);
    if (nonLus) {
      api.marquerEmailsLus(entreprise.id).then(onMaj).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entreprise.id]);

  function inserer(modele) {
    const jetons = {
      statutMail,
      collecteur: entreprise.collecteur,
      espace: espace?.id,
      nomEspace: espace?.nom,
      signaturePersonnelle: utilisateur?.signaturePersonnelle,
      telephonePersonnel: utilisateur?.telephonePersonnel,
    };
    setObjet(remplirJetons(modele.objet, jetons));
    setCorps(remplirJetons(modele.corps, jetons));
  }

  // Génération sur demande (jamais automatique) : l'agent déclenche
  // explicitement la rédaction, l'IA s'appuie sur les données déjà connues
  // du CRM (secteur, chiffres OETH, interlocuteur, historique d'échange —
  // voir server/src/rechercheContact.js) pour proposer un brouillon
  // personnalisé, qui ne fait que pré-remplir le formulaire comme un modèle
  // classique : l'agent relit et clique lui-même sur "Envoyer".
  async function genererEmail() {
    setGenerationEnCours(true);
    setErreurGeneration(null);
    try {
      const resultat = await api.genererEmailIA(entreprise.id);
      setObjet(resultat.objet);
      setCorps(
        resultat.corps.replaceAll(
          "{{SIGNATURE}}",
          construireSignature({ statutMail, signaturePersonnelle: utilisateur?.signaturePersonnelle, telephonePersonnel: utilisateur?.telephonePersonnel })
        )
      );
    } catch (e) {
      setErreurGeneration(e.message);
    } finally {
      setGenerationEnCours(false);
    }
  }

  async function appelEnvoi(corpsRequete) {
    const res = await fetch(`/api/entreprises/${entreprise.id}/emails/envoyer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpsRequete),
    });
    const donnees = await res.json().catch(() => ({}));
    if (!res.ok) {
      const erreur = new Error(donnees.error || `Erreur HTTP ${res.status}`);
      // Fiche déjà suivie par quelqu'un d'autre (voir traiterEnvoiMail côté
      // serveur) : permet de proposer "Se mettre en binôme" juste en dessous.
      if (donnees.ficheId) {
        erreur.binomePossible = true;
        erreur.agentNom = donnees.agentNom;
      }
      throw erreur;
    }
    return donnees;
  }

  async function envoyerTest() {
    if (!objet.trim() || !corps.trim() || testEnCours) return;
    setTestEnCours(true);
    setErreur(null);
    setTestEnvoye(null);
    try {
      const r = await appelEnvoi({ objet, corps, joindrePdf: joindrePdf && estOeth, formatOfficiel: formatOfficiel && formatOfficielDisponible, testVersMoi: true, depuis });
      setTestEnvoye(r.destinataire);
    } catch (e) {
      setErreur(e.message);
    } finally {
      setTestEnCours(false);
    }
  }

  async function envoyer(ev) {
    ev.preventDefault();
    if (!objet.trim() || !corps.trim() || !destinataireEffectif) return;
    const invalide = [destinataireEffectif, ...copies].find((a) => !EMAIL_VALIDE.test(a));
    if (invalide) return setErreur(`Adresse invalide : ${invalide}`);
    setEnvoiEnCours(true);
    setErreur(null);
    setBlocageBinome(null);
    try {
      const updated = await appelEnvoi({
        objet,
        corps,
        joindrePdf: joindrePdf && estOeth,
        destinataire: destinataireEffectif,
        formatOfficiel: formatOfficiel && formatOfficielDisponible,
        cc: copies,
        depuis,
      });
      onMaj(updated);
      setToastEnvoi(
        `E-mail envoyé à ${destinataireEffectif}${copies.length ? ` (+ ${copies.length} en copie)` : ""} — adresses enregistrées sur la fiche.`
      );
      setDestinataire(destinataireEffectif);
      setAutreAdresse("");
      setObjet("");
      setCorps("");
      setCopiesCochees([]);
      setCopiesSaisies("");
      setOuvert(false);
    } catch (e) {
      setErreur(e.message);
      if (e.binomePossible) setBlocageBinome({ agentNom: e.agentNom });
    } finally {
      setEnvoiEnCours(false);
    }
  }

  // "Se mettre en binôme" proposé juste après un envoi bloqué (voir
  // blocageBinome ci-dessus) : la fiche reste aussi à l'agent titulaire, mais
  // devient visible et envoyable par celui qui vient de cliquer — premier
  // arrivé, premier servi tant qu'elle n'a pas déjà un binôme (voir la route
  // POST .../binome côté serveur).
  async function seMettreEnBinome() {
    setBinomeEnCours(true);
    try {
      await api.definirBinome(entreprise.id, utilisateur.id);
      setBlocageBinome(null);
      setErreur(null);
      setBinomeFait(true);
    } catch (e) {
      setErreur(e.message);
    } finally {
      setBinomeEnCours(false);
    }
  }

  // Enregistre sur la fiche les adresses tapées ici (destinataire + copies),
  // sans envoyer : la première devient l'adresse principale si la fiche n'en
  // a pas encore, les autres vont dans les adresses secondaires.
  async function enregistrerAdresses() {
    const contact = { ...(entreprise.contact || {}) };
    const connues = new Set(destinataires.map((d) => d.email.toLowerCase()));
    const nouvelles = [...(saisieLibre ? [destinataireEffectif] : []), ...copiesSaisies.split(/[\s,;]+/).map((a) => a.trim())]
      .filter(Boolean)
      .filter((a, i, l) => l.findIndex((b) => b.toLowerCase() === a.toLowerCase()) === i)
      .filter((a) => !connues.has(a.toLowerCase()));
    if (nouvelles.length === 0) return setErreur("Aucune nouvelle adresse à enregistrer.");
    const invalide = nouvelles.find((a) => !EMAIL_VALIDE.test(a));
    if (invalide) return setErreur(`Adresse invalide : ${invalide}`);
    const restantes = [...nouvelles];
    if (!contact.email) contact.email = restantes.shift();
    contact.emailsAlternatifs = [
      ...(contact.emailsAlternatifs || []),
      ...restantes.map((email) => ({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${email}`,
        email,
        note: "Ajoutée depuis la boîte mail",
        dateAjout: new Date().toISOString(),
      })),
    ];
    setErreur(null);
    try {
      const updated = await api.patchEntreprise(entreprise.id, { contact });
      onMaj(updated);
      if (saisieLibre) setDestinataire(destinataireEffectif);
      setAutreAdresse("");
      setCopiesCochees((l) => [...l, ...nouvelles.filter((a) => a !== destinataireEffectif)]);
      setCopiesSaisies("");
      setAdressesEnregistrees(nouvelles.length);
    } catch (e) {
      setErreur(e.message);
    }
  }

  async function envoyerFicheClient() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinataireEffectif || "")) {
      return setFicheClientInfo({ erreur: "Indiquez d'abord l'adresse e-mail du client (Destinataire)." });
    }
    setFicheClientEnCours(true);
    setFicheClientInfo(null);
    try {
      const maj = await api.envoyerFicheClient(entreprise.id, destinataireEffectif, copies);
      onMaj(maj);
      setFicheClientInfo({ ok: `Fiche à confirmer envoyée à ${destinataireEffectif}.` });
      if (saisieLibre) {
        setDestinataire(destinataireEffectif);
        setAutreAdresse("");
      }
    } catch (e) {
      setFicheClientInfo({ erreur: e.message });
    } finally {
      setFicheClientEnCours(false);
    }
  }

  async function voirPageClient() {
    // Onglet ouvert tout de suite (sinon bloqué par le navigateur), puis dirigé
    // vers le lien une fois obtenu.
    const onglet = window.open("", "_blank");
    try {
      const { url } = await api.lienFicheClient(entreprise.id);
      const local = new URL(url);
      const cible = `${window.location.origin}${local.pathname}`;
      if (onglet) onglet.location.href = cible;
      else window.open(cible, "_blank");
    } catch (e) {
      onglet?.close();
      setFicheClientInfo({ erreur: e.message });
    }
  }

  const emails = entreprise.emails || [];

  return (
    <>
      {toastEnvoi && (
        <div
          role="status"
          className="fixed top-6 right-6 z-50 flex items-start gap-2.5 rounded-xl bg-emerald-600 text-white text-sm font-medium px-4 py-3 shadow-lg animate-toast-in"
        >
          <span className="text-lg leading-none">✓</span>
          <span>{toastEnvoi}</span>
        </div>
      )}
      <div id="assistant-mail" className="bg-white dark:bg-slate-800 rounded-xl border border-marine-200/70 dark:border-marine-900/40 shadow-sm p-5">
      <button
        type="button"
        onClick={() => setOuvert((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <h2 className="font-semibold text-slate-800 dark:text-slate-100">
          ✉️ Boîte mail — {estOeth ? (entreprise.collecteur === "FIPHFP" ? "Pôle FIPHFP" : "Pôle OETH/AGEFIPH") : estCee ? "Eco Smart France" : espace?.nom || "cet espace"}
          {emails.length > 0 && (
            <span className="ml-2 text-xs font-normal text-slate-400 dark:text-slate-500">
              {emails.length} échange{emails.length > 1 ? "s" : ""}
            </span>
          )}
        </h2>
        {/* Fil replié : on indique clairement qu'il contient les mails reçus et
            envoyés (pas seulement « écrire »), avec les non lus en rouge. */}
        <span className="shrink-0 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          {!ouvert && emails.some((m) => m.direction === "recu" && !m.lu) && (
            <span className="rounded-full bg-red-500 text-white font-bold px-2 py-0.5">
              {emails.filter((m) => m.direction === "recu" && !m.lu).length} non lu
              {emails.filter((m) => m.direction === "recu" && !m.lu).length > 1 ? "s" : ""}
            </span>
          )}
          {ouvert ? "▲ Réduire" : emails.length > 0 ? "▼ Voir les mails reçus / envoyés et écrire" : "▼ Écrire un mail"}
        </span>
      </button>

      {ouvert && estProspectionMail && (
        <p
          className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
            entreprise.statut === "anglais"
              ? "border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300"
              : "border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300"
          }`}
        >
          {entreprise.statut === "anglais"
            ? entreprise.rechercheEmailAutoEnCours
              ? "🔎 Anglais — recherche de l'adresse e-mail en cours… elle s'ajoutera ici automatiquement."
              : entreprise.contact?.email
                ? "✉️ Anglais — entreprise anglophone : se prospecte par mail, pas par téléphone."
                : "✉️ Anglais — aucune adresse e-mail trouvée : saisissez-en une ci-dessous si vous la connaissez."
            : entreprise.rechercheEmailAutoEnCours
              ? "🔎 PDN — recherche de l'adresse e-mail en cours… elle s'ajoutera ici automatiquement."
              : entreprise.contact?.email
                ? "✉️ PDN — pas de numéro : cette entreprise se prospecte par mail."
                : "✉️ PDN — aucune adresse e-mail trouvée : saisissez-en une ci-dessous si vous la connaissez."}
        </p>
      )}

      {ouvert && (
      <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2 mb-4 text-xs text-slate-500 dark:text-slate-400">
        <span>Destinataire</span>
        {destinataires.length > 0 && (
          <select
            value={destinataire}
            onChange={(e) => setDestinataire(e.target.value)}
            className="flex-1 min-w-[12rem] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            {destinataires.map((d) => (
              <option key={d.email} value={d.email}>
                {d.email} — {d.label}
              </option>
            ))}
            <option value={AUTRE_ADRESSE}>✏️ Autre adresse (la taper)…</option>
          </select>
        )}
        {saisieLibre && (
          <input
            type="email"
            value={autreAdresse}
            onChange={(e) => setAutreAdresse(e.target.value)}
            placeholder="Adresse du destinataire (ex : contact@entreprise.fr)"
            autoFocus={destinataires.length > 0}
            className="flex-1 min-w-[14rem] rounded-lg border border-marine-300 dark:border-marine-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          />
        )}
      </div>
      {boitePersoDisponible && (
        <div className="flex flex-wrap items-center gap-2 mb-4 -mt-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Depuis</span>
          <select
            value={depuis}
            onChange={(e) => setDepuis(e.target.value)}
            title="Boîte générale : réponses visibles de toute l'équipe. Boîte personnelle : à partir de cet envoi, les réponses du client arrivent uniquement dans votre boîte."
            className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="generale">Boîte générale</option>
            <option value="personnelle">Ma boîte personnelle{utilisateur?.mail?.from ? ` (${utilisateur.mail.from})` : ""}</option>
          </select>
          {depuis === "personnelle" && (
            <span className="text-amber-700 dark:text-amber-400">
              À partir de cet envoi, les réponses du client arriveront dans votre boîte, plus dans la boîte générale.
            </span>
          )}
        </div>
      )}
      {(
        <div className="mb-4 -mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span>Copie (CC)</span>
          {destinataires
            .filter((d) => d.email !== destinataireEffectif)
            .map((d) => (
              <label key={d.email} className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={copiesCochees.includes(d.email)}
                  onChange={(e) =>
                    setCopiesCochees((l) => (e.target.checked ? [...l, d.email] : l.filter((a) => a !== d.email)))
                  }
                />
                {d.email}
              </label>
            ))}
          <input
            type="text"
            value={copiesSaisies}
            onChange={(e) => setCopiesSaisies(e.target.value)}
            placeholder="Autres adresses, séparées par une virgule"
            className="min-w-[14rem] flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          />
          <span className="w-full flex flex-wrap items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
            Les nouvelles adresses sont enregistrées sur la fiche à l'envoi.
            {((saisieLibre && destinataireEffectif) || copiesSaisies.trim()) && (
              <button
                type="button"
                onClick={enregistrerAdresses}
                className="rounded-full border border-marine-300 dark:border-marine-700 px-2 py-0.5 text-marine-700 dark:text-marine-300 hover:bg-marine-50 dark:hover:bg-marine-900/40"
              >
                💾 Les enregistrer maintenant, sans envoyer
              </button>
            )}
            {adressesEnregistrees && (
              <span className="text-emerald-600 dark:text-emerald-400">
                ✓ {adressesEnregistrees} adresse{adressesEnregistrees > 1 ? "s" : ""} enregistrée{adressesEnregistrees > 1 ? "s" : ""}.
              </span>
            )}
          </span>
        </div>
      )}

      {/* Pendant l'appel : le client donne son e-mail, un clic lui envoie sa
          fiche à confirmer (effectif, bénéficiaires, estimation) — propre à
          OETH, pas de notion équivalente côté CEE pour l'instant. */}
      {estOeth && (
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs">
        <button
          type="button"
          onClick={envoyerFicheClient}
          disabled={ficheClientEnCours || statutMail?.configuree === false}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-3 py-1.5 disabled:opacity-50"
        >
          {ficheClientEnCours ? "Envoi…" : "📋 Envoyer la fiche à confirmer"}
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              const { url } = await api.lienFicheClient(entreprise.id);
              await navigator.clipboard.writeText(url);
              setFicheClientInfo({ ok: "Lien copié : collez-le dans un SMS ou un message au client." });
            } catch (e) {
              setFicheClientInfo({ erreur: e.message || "Copie impossible." });
            }
          }}
          className="rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 px-3 py-1.5 hover:bg-white dark:hover:bg-emerald-900/40"
        >
          🔗 Copier le lien
        </button>
        {lienPageClient ? (
          <a
            href={lienPageClient}
            target="_blank"
            rel="noopener"
            className="rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 px-3 py-1.5 hover:bg-white dark:hover:bg-emerald-900/40"
          >
            👁 Voir la page client
          </a>
        ) : (
          <button
            type="button"
            onClick={voirPageClient}
            className="rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 px-3 py-1.5 hover:bg-white dark:hover:bg-emerald-900/40"
          >
            👁 Voir la page client
          </button>
        )}
        {entreprise.confirmationClient ? (
          <span className="text-emerald-800 dark:text-emerald-300">
            ✅ Confirmée par {entreprise.confirmationClient.nom} le {formatDateHeure(entreprise.confirmationClient.date)}
          </span>
        ) : (
          <span className="text-slate-500 dark:text-slate-400">Le client confirme son effectif et ses bénéficiaires RQTH en une minute.</span>
        )}
        {ficheClientInfo?.ok && <span className="w-full text-emerald-700 dark:text-emerald-400">✓ {ficheClientInfo.ok}</span>}
        {ficheClientInfo?.erreur && <span className="w-full text-red-600 dark:text-red-400">{ficheClientInfo.erreur}</span>}
      </div>
      )}

      {statutMail && !statutMail.configuree && (
        <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 rounded-lg p-2 mb-4">
          Boîte mail non connectée pour l'instant
          {estOeth ? ` — utilisez les modèles à copier-coller depuis le panneau "Modèles de mails" en haut de l'écran.` : "."}
        </p>
      )}

      <ul className="space-y-3 max-h-80 overflow-y-auto mb-4">
        {emails.map((m) => (
          <li
            key={m.id}
            className={`rounded-lg p-3 text-sm ${
              m.direction === "recu"
                ? "bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                : "bg-marine-50 dark:bg-marine-950/30 border border-marine-100 dark:border-marine-900/40"
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {m.direction === "recu" ? `De : ${m.de}` : `Envoyé à ${m.a || entreprise.contact?.email || "?"}${m.cc?.length ? ` (cc : ${m.cc.join(", ")})` : ""}`}
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500">{formatDateHeure(m.date)}</span>
            </div>
            <p className="font-semibold text-slate-800 dark:text-slate-100 mb-1">{m.objet}</p>
            <p className="text-slate-600 dark:text-slate-300 whitespace-pre-line">{m.corps}</p>
            {m.piecesJointes?.length > 0 && (
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1.5">
                📎 {m.piecesJointes.map((p) => p.nom).join(", ")}
              </p>
            )}
            {/* Images collées/intégrées dans un mail reçu (captures d'écran, logos…)
                — voir enregistrerImagesRecues, server/src/piecesJointesMailRecu.js. */}
            {m.imagesRecues?.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {m.imagesRecues.map((p) => {
                  const src = `/api/boite-mail/piece-jointe/${p.id}?mailId=${m.id}&entrepriseId=${entreprise.id}`;
                  return (
                    <a key={p.id} href={src} target="_blank" rel="noreferrer" title={p.nomOriginal}>
                      <img src={src} alt={p.nomOriginal} className="h-16 w-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                    </a>
                  );
                })}
              </div>
            )}
          </li>
        ))}
        {emails.length === 0 && (
          <li className="text-sm text-slate-400 dark:text-slate-500">
            Aucun mail échangé avec ce contact pour l'instant.
          </li>
        )}
      </ul>

      {/* Le formulaire de composition reste visible même sans destinataire connu :
          la génération IA doit justement s'activer dans ce cas précis (contact
          sans e-mail renseigné, ou qui ne répond pas) — seul "Envoyer" reste
          désactivé tant qu'aucune adresse n'est disponible (voir le disabled
          plus bas). */}
      <form onSubmit={envoyer} className="space-y-2 pt-3 border-t border-marine-100 dark:border-marine-900/30">
          {destinataires.length === 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 rounded-lg p-2">
              Aucun e-mail connu pour ce contact : tapez son adresse dans « Destinataire » ci-dessus, elle sera
              enregistrée sur la fiche à l'envoi.
            </p>
          )}
          {modeles?.modeles?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-1">
              {/* Fiche publique (FIPHFP) : modèles du public uniquement ;
                  sinon, ceux du privé (AGEFIPH / URSSAF) — sans objet côté CEE
                  (pas de distinction public/privé), le filtre laisse alors
                  passer tous les modèles CEE. */}
              {estOeth && entreprise.collecteur === "FIPHFP" && (
                <span className="self-center text-[11px] font-semibold text-violet-700 dark:text-violet-300">🏛 Secteur public (FIPHFP) :</span>
              )}
              {modeles.modeles
                .filter((m) => (estOeth && entreprise.collecteur === "FIPHFP" ? m.secteur === "public" : m.secteur !== "public"))
                .map((m) => (
                <button
                  key={m.cle}
                  type="button"
                  onClick={() => inserer(m)}
                  className="text-[11px] px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600"
                >
                  {m.titre}
                </button>
              ))}
            </div>
          )}

          {estOeth && iaAutorisee && iaConfiguree !== false && (
            <div className="mb-1">
              <button
                type="button"
                onClick={genererEmail}
                disabled={generationEnCours}
                title="Particulièrement utile si ce contact n'a pas répondu à un e-mail précédent, ou si aucun e-mail n'était disponible jusqu'ici"
                className="text-[11px] px-2.5 py-1.5 rounded-full bg-marine-100 dark:bg-marine-950/50 text-marine-800 dark:text-marine-300 hover:bg-marine-200 dark:hover:bg-marine-900 disabled:opacity-40 font-medium"
              >
                {generationEnCours ? "✨ Génération…" : "✨ Générer un e-mail de relance/proposition (IA)"}
              </button>
              {erreurGeneration && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{erreurGeneration}</p>
              )}
            </div>
          )}

          <input
            type="text"
            placeholder="Objet"
            value={objet}
            onChange={(e) => setObjet(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />
          <textarea
            placeholder="Votre message…"
            value={corps}
            onChange={(e) => setCorps(e.target.value)}
            rows={5}
            spellCheck
            lang="fr"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />
          <BoutonCorrection texte={corps} onCorrige={setCorps} />
          {estOeth && (
            <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <input type="checkbox" checked={joindrePdf} onChange={(e) => setJoindrePdf(e.target.checked)} />
              Joindre la synthèse OETH en PDF (effectif, déficit, contribution estimée) — facultatif
            </label>
          )}
          {formatOfficielDisponible && (
            <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <input type="checkbox" checked={formatOfficiel} onChange={(e) => setFormatOfficiel(e.target.checked)} />
              {estOeth
                ? "Mise en page officielle (bandeau du pôle + bouton « Calculer ma contribution » : le client met à jour son dossier puis choisit un créneau, vous êtes prévenu)"
                : "Mise en page professionnelle (bandeau Eco Smart France + bouton « Parler à un conseiller » : le client choisit un créneau, vous êtes prévenu)"}
            </label>
          )}
          {testEnvoye && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              ✓ Test envoyé à {testEnvoye} (objet précédé de [TEST]) — rien n'a été enregistré sur la fiche.
            </p>
          )}
          {erreur && <p className="text-xs text-red-600 dark:text-red-400">{erreur}</p>}
          {blocageBinome && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              <button
                type="button"
                onClick={seMettreEnBinome}
                disabled={binomeEnCours}
                className="rounded-lg border border-amber-400 dark:border-amber-700 px-2 py-1 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-40"
              >
                {binomeEnCours
                  ? "…"
                  : `👥 Se mettre en binôme avec ${blocageBinome.agentNom || "cet agent"} pour pouvoir envoyer`}
              </button>
            </p>
          )}
          {binomeFait && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              ✓ Vous êtes maintenant en binôme sur cette fiche — cliquez de nouveau sur Envoyer.
            </p>
          )}
          {testAutorise && (
            <button
              type="button"
              onClick={envoyerTest}
              disabled={!objet.trim() || !corps.trim() || testEnCours || envoiEnCours || statutMail?.configuree === false}
              className="mr-2 rounded-lg border border-marine-300 dark:border-marine-700 text-marine-800 dark:text-marine-200 text-sm px-3 py-2 hover:bg-marine-50 dark:hover:bg-marine-950/40 disabled:opacity-40"
              title="Envoie cet e-mail à votre propre adresse, pour vérifier le rendu"
            >
              {testEnCours ? "Envoi du test…" : "M'envoyer un test"}
            </button>
          )}
          {/* Fiche sans adresse : champ répété juste au-dessus du bouton (sur
              téléphone, celui du haut du formulaire est hors de l'écran). */}
          {destinataires.length === 0 && (
            <input
              type="email"
              value={autreAdresse}
              onChange={(e) => setAutreAdresse(e.target.value)}
              placeholder="✉️ Adresse du destinataire (obligatoire)"
              className="w-full mb-2 rounded-lg border-2 border-marine-300 dark:border-marine-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200"
            />
          )}
          {!envoiEnCours && (!objet.trim() || !corps.trim() || !destinataireEffectif) && (
            <p className="text-xs text-amber-700 dark:text-amber-400 mb-1">
              {!destinataireEffectif
                ? "Pour envoyer : indiquez l'adresse du destinataire."
                : !objet.trim()
                  ? "Pour envoyer : ajoutez un objet."
                  : "Pour envoyer : écrivez le texte du mail."}
            </p>
          )}
          <button
            type="submit"
            disabled={!objet.trim() || !corps.trim() || !destinataireEffectif || envoiEnCours || statutMail?.configuree === false}
            className="rounded-lg bg-marine-600 hover:bg-marine-700 text-white text-sm font-medium px-4 py-2 disabled:opacity-40"
          >
            {envoiEnCours
              ? "Envoi…"
              : `Envoyer (signé ${estOeth ? (entreprise.collecteur === "FIPHFP" ? "Pôle FIPHFP" : "Pôle OETH / AGEFIPH") : estCee ? "Eco Smart France" : espace?.nom || "cet espace"})`}
          </button>
      </form>
      </div>
      )}
      </div>
    </>
  );
}
