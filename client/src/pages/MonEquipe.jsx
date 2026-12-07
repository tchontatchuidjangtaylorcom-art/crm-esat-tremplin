import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { formatDate, formatDateHeure } from "../constants.js";
import { libelleRole } from "../roles.js";
import { extraireDepuisFichier, extraireDepuisTexte } from "../extractionEntreprises.js";

const LIBELLES_STATUT_COMPTE = {
  en_attente: { label: "En attente", classe: "bg-amber-100 text-amber-700 border-amber-300" },
  valide: { label: "Validé", classe: "bg-emerald-100 text-emerald-700 border-emerald-300" },
  refuse: { label: "Refusé", classe: "bg-red-100 text-red-700 border-red-300" },
};

const LIBELLE_STATUT_CAMPAGNE = {
  en_cours: { label: "En cours", classe: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  en_pause: { label: "En pause", classe: "bg-amber-100 text-amber-800 border-amber-300" },
  terminee: { label: "Terminée", classe: "bg-slate-100 text-slate-700 border-slate-300" },
  annulee: { label: "Annulée", classe: "bg-rose-100 text-rose-700 border-rose-300" },
};

const champInput =
  "mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm";

// Import manuel (sans Sirène ni IA) : même plafond par fichier que l'import
// admin (ImportLot.jsx) — pas de raison technique de l'augmenter ici, c'est
// juste pour garder chaque appel léger.
const MAX_ENTREES_IMPORT_MANUEL = 300;

// Version restreinte, pour un manager, de "Gestion des accès" + "KPIs
// équipe" + "Campagnes" + "Importer un lot" : seulement sa propre équipe
// (voir estManager, server/src/equipes.js) — jamais les autres équipes,
// jamais la promotion ou la suppression de comptes. Le serveur revalide de
// toute façon le rôle manager et l'equipeId à chaque appel.
//
// Import : un manager importe SES PROPRES fichiers directement (sans
// recherche Sirène ni IA, sans coût — voir server/src/importFichier.js) ;
// l'import par Sirène reste réservé à l'administrateur, un manager ne peut
// que lui en demander l'autorisation (demande du fondateur, 2026-11-30).
// Campagnes : un manager peut désormais composer et lancer sa propre
// campagne, strictement cantonnée aux fiches de sa propre équipe (voir
// server/src/campagnes.js, managerOuSuperAdmin).
export default function MonEquipe() {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState(null);

  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [telephone, setTelephone] = useState("");
  const [creation, setCreation] = useState(false);
  const [erreurCreation, setErreurCreation] = useState(null);
  const [confirmationCreation, setConfirmationCreation] = useState(null);

  // Campagnes.
  const [campagnes, setCampagnes] = useState(null);
  const [erreurCampagnes, setErreurCampagnes] = useState(null);
  const [etat, setEtat] = useState(null);
  const [statutsCiblables, setStatutsCiblables] = useState(null);
  const [statutsChoisis, setStatutsChoisis] = useState(null);
  const [nomCampagne, setNomCampagne] = useState("");
  const [objet, setObjet] = useState("");
  const [corps, setCorps] = useState("");
  const [formatOfficiel, setFormatOfficiel] = useState(true);
  const [apercu, setApercu] = useState(null);
  const [enCoursCampagne, setEnCoursCampagne] = useState(null);
  const [erreurComposeur, setErreurComposeur] = useState(null);
  const [infoCampagne, setInfoCampagne] = useState(null);

  // Import manuel.
  const [ouvertImport, setOuvertImport] = useState(false);
  const [lotImport, setLotImport] = useState("");
  const [assigneAImport, setAssigneAImport] = useState("");
  const [fichiersImport, setFichiersImport] = useState([]);
  const [texteImport, setTexteImport] = useState("");
  const [lectureImport, setLectureImport] = useState(false);
  const [enImport, setEnImport] = useState(false);
  const [resultatImport, setResultatImport] = useState(null);
  const [erreurImport, setErreurImport] = useState(null);
  const [demandeSirene, setDemandeSirene] = useState(false);
  const [confirmationSirene, setConfirmationSirene] = useState(null);

  function charger() {
    api
      .getMonEquipe()
      .then(setDonnees)
      .catch((e) => setErreur(e.message));
  }

  function chargerCampagnes() {
    api
      .getCampagnesMonEquipe()
      .then((d) => {
        setCampagnes(d.campagnes);
        setEtat(d.etat);
        setStatutsCiblables(d.statutsCiblables);
        setStatutsChoisis((s) => s || d.statutsParDefaut);
      })
      .catch((e) => setErreurCampagnes(e.message));
  }

  useEffect(() => {
    charger();
    chargerCampagnes();
  }, []);

  // Aperçu de la cible à chaque changement de statuts choisis.
  const cleStatuts = JSON.stringify(statutsChoisis);
  useEffect(() => {
    if (!statutsChoisis) return;
    const t = setTimeout(() => {
      api
        .apercuCampagne({ filtres: { statuts: statutsChoisis } })
        .then(setApercu)
        .catch(() => setApercu(null));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleStatuts]);

  async function ajouterMembre(ev) {
    ev.preventDefault();
    if (!prenom.trim() || !nom.trim() || !email.trim()) return;
    setCreation(true);
    setErreurCreation(null);
    setConfirmationCreation(null);
    try {
      const { utilisateur, mailEnvoye, motDePasseProvisoire } = await api.creerMembreMonEquipe({
        prenom: prenom.trim(),
        nom: nom.trim(),
        email: email.trim(),
        telephone: telephone.trim(),
      });
      setConfirmationCreation(
        mailEnvoye
          ? `Compte créé pour ${utilisateur.email} — un mail avec le lien de connexion et le mot de passe provisoire (${motDePasseProvisoire}) lui a été envoyé.`
          : `Compte créé pour ${utilisateur.email}. Envoi automatique du mail indisponible : communiquez-lui l'adresse du CRM et le mot de passe provisoire : ${motDePasseProvisoire}`
      );
      setPrenom("");
      setNom("");
      setEmail("");
      setTelephone("");
      charger();
    } catch (e) {
      setErreurCreation(e.message);
    } finally {
      setCreation(false);
    }
  }

  async function agirCampagne(cle, fn) {
    setEnCoursCampagne(cle);
    setErreurComposeur(null);
    setInfoCampagne(null);
    try {
      await fn();
    } catch (e) {
      setErreurComposeur(e.message);
    } finally {
      setEnCoursCampagne(null);
    }
  }

  const basculerStatut = (s) =>
    setStatutsChoisis((liste) => (liste.includes(s) ? liste.filter((x) => x !== s) : [...liste, s]));

  const pretACampagner = nomCampagne.trim() && objet.trim() && corps.trim() && apercu?.nombre > 0;

  // ---- Import manuel (sans Sirène ni IA) ----
  const entreesImport = fichiersImport.length ? fichiersImport.flatMap((f) => f.entrees) : extraireDepuisTexte(texteImport);

  async function lireFichiersImport(ev) {
    const liste = Array.from(ev.target.files || []);
    ev.target.value = "";
    if (!liste.length) return;
    setLectureImport(true);
    setErreurImport(null);
    setResultatImport(null);
    try {
      const lus = [];
      for (const fichier of liste) {
        const lues = await extraireDepuisFichier(fichier);
        if (lues.length > MAX_ENTREES_IMPORT_MANUEL) {
          throw new Error(
            `${fichier.name} : ${lues.length} entreprises détectées, ${MAX_ENTREES_IMPORT_MANUEL} maximum par fichier — découpez-le.`
          );
        }
        lus.push({ nom: fichier.name, entrees: lues });
      }
      if (!lus.some((f) => f.entrees.length)) {
        throw new Error("Aucune entreprise trouvée dans ce(s) fichier(s) (nom d'entreprise ou e-mail attendu).");
      }
      setFichiersImport(lus);
      if (!lotImport.trim()) {
        setLotImport(lus.length === 1 ? lus[0].nom.replace(/\.[^.]+$/, "") : `Import ${new Date().toLocaleDateString("fr-FR")}`);
      }
    } catch (e) {
      setErreurImport(e.message);
    } finally {
      setLectureImport(false);
    }
  }

  async function soumettreImport(ev) {
    ev.preventDefault();
    if (!lotImport.trim()) {
      setErreurImport("Merci de nommer ce lot (ex : « Fichier Massi — novembre »).");
      return;
    }
    if (entreesImport.length === 0) {
      setErreurImport("Ajoutez un fichier, ou collez une liste (une entreprise par ligne).");
      return;
    }
    if (entreesImport.length > MAX_ENTREES_IMPORT_MANUEL) {
      setErreurImport(`${entreesImport.length} entreprises détectées : ${MAX_ENTREES_IMPORT_MANUEL} maximum par import, découpez la liste.`);
      return;
    }
    setEnImport(true);
    setErreurImport(null);
    setResultatImport(null);
    try {
      const reponse = await api.importerManuel({
        entrees: entreesImport,
        lot: lotImport.trim(),
        assigneA: assigneAImport || null,
      });
      setResultatImport(reponse.resultats);
      setFichiersImport([]);
      setTexteImport("");
      charger();
    } catch (e) {
      setErreurImport(e.message);
    } finally {
      setEnImport(false);
    }
  }

  async function envoyerDemandeSirene() {
    setDemandeSirene(true);
    setConfirmationSirene(null);
    try {
      await api.demanderImportSirene();
      setConfirmationSirene("Votre demande a bien été reçue par l'administrateur, il va vous répondre.");
    } catch (e) {
      setConfirmationSirene(`Erreur : ${e.message}`);
    } finally {
      setDemandeSirene(false);
    }
  }

  const compteursImport = resultatImport?.reduce((acc, r) => ({ ...acc, [r.statut]: (acc[r.statut] || 0) + 1 }), {});

  return (
    <div className="min-h-screen p-4 sm:p-6 max-w-4xl mx-auto">
      <Link to="/" className="text-sm text-blue-600 hover:underline">
        &larr; Retour au tableau de bord
      </Link>
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-3">
        👥 Mon équipe{donnees?.equipe ? ` — ${donnees.equipe.nom}` : ""}
      </h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
        Les membres, l'import et les campagnes de votre équipe uniquement. Pour les autres réglages (boîte mail de
        l'équipe, autres équipes…), voyez un administrateur.
      </p>

      {erreur && (
        <p className="mb-4 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm px-3 py-2">{erreur}</p>
      )}

      {!donnees ? (
        <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>
      ) : (
        <>
          {/* Import manuel : sans Sirène ni IA, voir server/src/importFichier.js. */}
          <div className="mb-8 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm">
            <button
              onClick={() => setOuvertImport((o) => !o)}
              className="w-full text-left px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center justify-between"
            >
              <span>+ Importer des entreprises (fichier déjà en votre possession)</span>
              <span className="text-slate-400 dark:text-slate-500">{ouvertImport ? "▲" : "▼"}</span>
            </button>

            {ouvertImport && (
              <form onSubmit={soumettreImport} className="px-4 pb-4 space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Les entreprises sont créées telles quelles, directement dans votre équipe — aucune recherche Sirène ni IA
                  (pas de vérification de l'effectif, de l'ancienneté ni du numéro de téléphone). Besoin de cette
                  vérification officielle automatique ? <button type="button" onClick={envoyerDemandeSirene} disabled={demandeSirene} className="text-marine-700 dark:text-marine-300 underline underline-offset-2 disabled:opacity-40">{demandeSirene ? "Envoi…" : "Demander l'autorisation à l'administrateur"}</button>.
                </p>
                {confirmationSirene && <p className="text-sm text-emerald-600 dark:text-emerald-400">{confirmationSirene}</p>}

                <div className="flex flex-wrap gap-3">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">
                    Nom du lot
                    <input
                      type="text"
                      placeholder="Ex : Fichier Massi — novembre"
                      value={lotImport}
                      onChange={(e) => setLotImport(e.target.value)}
                      className="mt-1 w-full max-w-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm"
                    />
                  </label>
                  {donnees.membres.length > 0 && (
                    <label className="block text-xs text-slate-500 dark:text-slate-400">
                      Assigner à (optionnel)
                      <select value={assigneAImport} onChange={(e) => setAssigneAImport(e.target.value)} className={`${champInput} w-56`}>
                        <option value="">Non assigné (à distribuer plus tard)</option>
                        {donnees.membres.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.prenom || m.email}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 px-3 py-2.5">
                  <label className="inline-flex items-center gap-2 cursor-pointer rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-medium px-3 py-1.5">
                    📄 Choisir un ou plusieurs fichiers
                    <input type="file" multiple accept=".xlsx,.xlsm,.xls,.ods,.csv,.txt,.tsv,.docx" onChange={lireFichiersImport} className="hidden" />
                  </label>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {lectureImport
                      ? "Lecture du/des fichier(s)…"
                      : fichiersImport.length
                        ? `${fichiersImport.length} fichier(s) : ${entreesImport.length} entreprise(s) détectée(s)`
                        : "Excel, CSV, Word ou texte — nom d'entreprise, e-mail, téléphone, contact."}
                  </span>
                  {fichiersImport.length > 0 && (
                    <button type="button" onClick={() => setFichiersImport([])} className="text-xs text-slate-500 hover:text-red-600">
                      Retirer
                    </button>
                  )}
                </div>

                {fichiersImport.length === 0 && (
                  <label className="block text-xs text-slate-500 dark:text-slate-400">
                    … ou collez une liste (une entreprise par ligne, colonnes séparées par ; ou tabulation)
                    <textarea
                      value={texteImport}
                      onChange={(e) => setTexteImport(e.target.value)}
                      placeholder={"Entreprise Exemple;contact@exemple.fr;0123456789"}
                      rows={4}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm font-mono"
                    />
                  </label>
                )}

                <button
                  type="submit"
                  disabled={enImport || lectureImport || entreesImport.length === 0}
                  className="rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium px-4 py-2 disabled:opacity-40"
                >
                  {enImport ? "Import en cours…" : `Importer ${entreesImport.length || ""} entreprise${entreesImport.length > 1 ? "s" : ""}`}
                </button>

                {erreurImport && <p className="text-sm text-red-600 dark:text-red-400">{erreurImport}</p>}

                {resultatImport && (
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {compteursImport.cree || 0} fiche{(compteursImport.cree || 0) > 1 ? "s" : ""} créée
                      {(compteursImport.cree || 0) > 1 ? "s" : ""}
                    </strong>{" "}
                    · {compteursImport.existant || 0} déjà dans le CRM
                    {compteursImport.erreur ? ` · ${compteursImport.erreur} erreur${compteursImport.erreur > 1 ? "s" : ""}` : ""}
                  </p>
                )}
              </form>
            )}
          </div>

          {/* Campagnes : composer + lancer, cantonné à l'équipe (voir
              server/src/campagnes.js, managerOuSuperAdmin). */}
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Campagnes de votre équipe</h2>
          {erreurCampagnes && (
            <p className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm px-3 py-2">
              {erreurCampagnes}
            </p>
          )}
          {!erreurCampagnes && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 mb-4 space-y-3">
              {etat && !etat.envoiConfigure && (
                <p className="rounded-lg bg-amber-50 text-amber-800 text-sm px-3 py-2">
                  L'envoi d'e-mails n'est pas configuré : aucune campagne ne partira.
                </p>
              )}
              <div>
                <p className="text-xs text-slate-500 mb-1">Fiches de votre équipe à cibler (statut)</p>
                <div className="flex flex-wrap gap-1.5">
                  {statutsCiblables &&
                    statutsChoisis &&
                    Object.entries(statutsCiblables).map(([cle, label]) => {
                      const actif = statutsChoisis.includes(cle);
                      return (
                        <button
                          key={cle}
                          type="button"
                          onClick={() => basculerStatut(cle)}
                          className={`rounded-full border px-2.5 py-0.5 text-xs ${
                            actif ? "bg-marine-700 text-white border-marine-700" : "border-slate-300 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                </div>
              </div>
              {apercu && (
                <div className="rounded-lg bg-marine-50 dark:bg-marine-950/30 border border-marine-200 dark:border-marine-900/50 px-3 py-2 text-sm">
                  <strong className="text-marine-800 dark:text-marine-200">{apercu.nombre} fiche{apercu.nombre > 1 ? "s" : ""}</strong>{" "}
                  de votre équipe recevront le mail
                  {apercu.nombre > 0 && etat ? ` — environ ${apercu.joursEstimes} jour${apercu.joursEstimes > 1 ? "s" : ""} ouvré${apercu.joursEstimes > 1 ? "s" : ""} au rythme actuel` : ""}.
                </div>
              )}
              <input value={nomCampagne} onChange={(e) => setNomCampagne(e.target.value)} placeholder="Nom de la campagne" className={champInput} />
              <input value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Objet du mail" className={champInput} />
              <textarea value={corps} onChange={(e) => setCorps(e.target.value)} rows={8} placeholder="Texte du mail" className={`${champInput} resize-y`} />
              <p className="text-[11px] text-slate-400">
                Remplacés pour chaque entreprise : {"{{ENTREPRISE}}"} (nom), {"{{ANNEE}}"}, {"{{ANNEE_SUIVANTE}}"}, {"{{SIGNATURE}}"}.
              </p>
              <label className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={formatOfficiel} onChange={(e) => setFormatOfficiel(e.target.checked)} className="mt-1" />
                Mise en page officielle (bandeau du pôle + lien de désinscription)
              </label>
              {erreurComposeur && <p className="text-sm text-red-600 dark:text-red-400">{erreurComposeur}</p>}
              {infoCampagne && <p className="text-sm text-emerald-600 dark:text-emerald-400">{infoCampagne}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={!objet.trim() || !corps.trim() || enCoursCampagne}
                  onClick={() =>
                    agirCampagne("test", async () => {
                      const r = await api.testCampagne({ objet, corps, formatOfficiel, entrepriseId: apercu?.exemples?.[0]?.id });
                      setInfoCampagne(`Test envoyé à ${r.destinataire}.`);
                    })
                  }
                  className="rounded-lg border border-marine-300 text-marine-800 dark:text-marine-200 text-sm px-3 py-2 disabled:opacity-40"
                >
                  {enCoursCampagne === "test" ? "Envoi…" : "M'envoyer un test"}
                </button>
                <button
                  type="button"
                  disabled={!pretACampagner || enCoursCampagne}
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Lancer « ${nomCampagne} » vers ${apercu.nombre} entreprise(s) de votre équipe ?\n\nLes mails partiront progressivement, vous pourrez mettre en pause à tout moment.`
                      )
                    )
                      return;
                    agirCampagne("lancer", async () => {
                      await api.creerCampagne({ nom: nomCampagne, objet, corps, formatOfficiel, filtres: { statuts: statutsChoisis } });
                      setInfoCampagne(`Campagne « ${nomCampagne} » lancée.`);
                      setNomCampagne("");
                      chargerCampagnes();
                    });
                  }}
                  className="rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-semibold px-4 py-2 disabled:opacity-40"
                >
                  {enCoursCampagne === "lancer" ? "Lancement…" : `🚀 Lancer la campagne${apercu?.nombre ? ` (${apercu.nombre})` : ""}`}
                </button>
              </div>
            </div>
          )}
          {campagnes === null && !erreurCampagnes && <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>}
          {campagnes && campagnes.length === 0 && (
            <p className="text-sm text-slate-400 dark:text-slate-500">Aucune campagne pour votre équipe pour l'instant.</p>
          )}
          {campagnes && campagnes.length > 0 && (
            <div className="space-y-3">
              {campagnes.map((c) => {
                const s = LIBELLE_STATUT_CAMPAGNE[c.statut] || { label: c.statut, classe: "" };
                return (
                  <div key={c.id} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                    <div className="flex flex-wrap items-center gap-2 justify-between">
                      <div className="min-w-0">
                        <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold mr-2 ${s.classe}`}>
                          {s.label}
                        </span>
                        <strong className="text-slate-800 dark:text-slate-100">{c.nom}</strong>
                        <span className="block text-xs text-slate-500 truncate">lancée le {formatDateHeure(c.dateCreation)}</span>
                      </div>
                      <div className="flex gap-2">
                        {c.statut === "en_cours" && (
                          <BoutonAction onClick={() => agirCampagne(c.id, async () => { await api.actionCampagne(c.id, "pause"); chargerCampagnes(); })}>
                            ⏸ Pause
                          </BoutonAction>
                        )}
                        {c.statut === "en_pause" && (
                          <BoutonAction onClick={() => agirCampagne(c.id, async () => { await api.actionCampagne(c.id, "reprendre"); chargerCampagnes(); })}>
                            ▶ Reprendre
                          </BoutonAction>
                        )}
                        {(c.statut === "en_cours" || c.statut === "en_pause") && (
                          <BoutonAction
                            onClick={() =>
                              window.confirm(`Annuler « ${c.nom} » ? Les ${c.restants} mails restants ne partiront pas.`) &&
                              agirCampagne(c.id, async () => {
                                await api.actionCampagne(c.id, "annuler");
                                chargerCampagnes();
                              })
                            }
                          >
                            ✕ Annuler
                          </BoutonAction>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5">
                      <strong className="text-emerald-700">{c.envoyes} envoyés</strong> · {c.restants} restants · {c.erreurs} erreurs · {c.ignores} écartés · {c.total} au total
                    </p>
                    {c.motifPause && <p className="text-xs text-amber-700 mt-1">{c.motifPause}</p>}
                    {c.derniersEnvois?.length > 0 && (
                      <details className="mt-2 text-xs text-slate-500">
                        <summary className="cursor-pointer">Derniers envois</summary>
                        <ul className="mt-1 space-y-0.5">
                          {c.derniersEnvois.map((e, i) => (
                            <li key={i}>
                              {formatDateHeure(e.date)} — {e.nom} ({e.email}) :{" "}
                              <span className={e.statut === "envoye" ? "text-emerald-700" : e.statut === "erreur" ? "text-red-600" : "text-slate-500"}>
                                {e.statut === "envoye" ? "envoyé" : e.statut === "erreur" ? `erreur — ${e.erreur}` : `écarté — ${e.erreur}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <form
            onSubmit={ajouterMembre}
            className="mb-6 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">+ Ajouter un agent à mon équipe</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Le compte est créé avec le rôle agent, dans votre équipe — la personne reçoit un mail avec un lien de connexion
              et un mot de passe provisoire qu'elle devra remplacer à sa première connexion.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                Prénom
                <input type="text" required value={prenom} onChange={(e) => setPrenom(e.target.value)} className={`${champInput} w-36`} />
              </label>
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                Nom
                <input type="text" required value={nom} onChange={(e) => setNom(e.target.value)} className={`${champInput} w-36`} />
              </label>
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                E-mail
                <input
                  type="email"
                  required
                  placeholder="prenom.nom@exemple.fr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`${champInput} w-64`}
                />
              </label>
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                Téléphone (optionnel)
                <input type="tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} className={`${champInput} w-40`} />
              </label>
              <button
                type="submit"
                disabled={creation || !prenom.trim() || !nom.trim() || !email.trim()}
                className="rounded-lg bg-marine-800 hover:bg-marine-900 dark:bg-marine-200 dark:hover:bg-marine-300 text-white dark:text-marine-900 text-sm font-medium px-4 py-2 disabled:opacity-40"
              >
                {creation ? "Création…" : "Ajouter"}
              </button>
            </div>
            {erreurCreation && <p className="text-sm text-red-600 dark:text-red-400">{erreurCreation}</p>}
            {confirmationCreation && <p className="text-sm text-emerald-600 dark:text-emerald-400">{confirmationCreation}</p>}
          </form>

          <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Membres de l'équipe</h2>
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-x-auto mb-8">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide">
                  <th className="px-4 py-3 text-left">Prénom</th>
                  <th className="px-4 py-3 text-left">Nom</th>
                  <th className="px-4 py-3 text-left">Email</th>
                  <th className="px-4 py-3 text-left">Rôle</th>
                  <th className="px-4 py-3 text-left">Statut</th>
                  <th className="px-4 py-3 text-left">Depuis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {donnees.membres.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 text-slate-800 dark:text-slate-100">{m.prenom || "-"}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{m.nom || "-"}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{m.email}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{libelleRole(m.role)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${
                          LIBELLES_STATUT_COMPTE[m.statut]?.classe || ""
                        }`}
                      >
                        {LIBELLES_STATUT_COMPTE[m.statut]?.label || m.statut}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400 dark:text-slate-500">{formatDate(m.dateCreation)}</td>
                  </tr>
                ))}
                {donnees.membres.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">
                      Aucun membre pour l'instant.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function BoutonAction({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="rounded-lg border border-slate-300 dark:border-slate-600 text-xs px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-700">
      {children}
    </button>
  );
}
