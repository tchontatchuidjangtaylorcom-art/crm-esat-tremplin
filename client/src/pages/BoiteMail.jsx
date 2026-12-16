import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../AuthContext.jsx";
import { useSupervision } from "../SupervisionContext.jsx";
import { estAdmin } from "../roles.js";
import { formatDateHeure } from "../constants.js";
import { construireSignature, remplirJetons } from "../mailSignature.js";
import TexteFormate from "../components/TexteFormate.jsx";
import { SuiviAppelDepuisMail } from "../components/SuiviAppel.jsx";
import BanniereSupervision from "../components/BanniereSupervision.jsx";
import SelecteurPersonne from "../components/SelecteurPersonne.jsx";
import { useEspaces } from "../espace.js";

// Boîte mail du CRM (voir server/src/boiteMail.js) : tous les e-mails
// envoyés et reçus au même endroit — lire, répondre, relier un mail inconnu
// à une fiche — sans quitter le CRM. Un agent ne voit que les mails des
// fiches qui lui sont visibles ; les mails « à rattacher » (expéditeur
// inconnu) sont réservés aux administrateurs.

const DOSSIERS = [
  { cle: "non_lus", label: "Non lus", icone: "🔵", compteur: "nonLus", urgent: true },
  { cle: "recus", label: "Boîte de réception", icone: "📥", compteur: "recus" },
  { cle: "suivis", label: "Messages suivis", icone: "⭐", compteur: "suivis" },
  { cle: "en_attente", label: "En attente", icone: "⏳", compteur: "enAttente" },
  { cle: "envoyes", label: "Messages envoyés", icone: "📤", compteur: "envoyes" },
  { cle: "brouillons", label: "Brouillons", icone: "📝", compteur: "brouillons" },
  { cle: "a_rattacher", label: "À rattacher", icone: "❓", admin: true, compteur: "aRattacher", urgent: true },
  { cle: "tous", label: "Tout", icone: "🗂", compteur: "tous" },
];

const champ =
  "w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100";

export default function BoiteMail() {
  const { utilisateur } = useAuth();
  const admin = estAdmin(utilisateur);
  const { agentSupervise } = useSupervision();
  const commeAgentId = admin ? agentSupervise?.id : null;
  const [dossier, setDossier] = useState("non_lus");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [donnees, setDonnees] = useState(null);
  const [selection, setSelection] = useState(null);
  const [composer, setComposer] = useState(false);
  // Brouillon ouvert depuis le dossier « Brouillons » (voir ouvrir ci-dessous) :
  // pré-remplit la fenêtre de composition au lieu d'en ouvrir une vierge.
  const [brouillonEnEdition, setBrouillonEnEdition] = useState(null);
  // Modèles de mail personnels (voir server/src/monCompte.js) : liste à part,
  // pas un "dossier" de GET /api/boite-mail (ce ne sont pas des e-mails) —
  // utiliser un modèle ouvre juste la composition pré-remplie, sans le lier
  // à une fiche ni le marquer comme envoyé.
  const [vueModeles, setVueModeles] = useState(false);
  const [modeles, setModeles] = useState(null);
  const [modeleAUtiliser, setModeleAUtiliser] = useState(null);
  const chargerModeles = () => api.listMesModeles().then(setModeles).catch(() => {});
  useEffect(chargerModeles, []);
  // Élargit la fenêtre « Nouveau message » pendant que l'aperçu du gabarit
  // (large, ~600 px de large chez le destinataire) est ouvert, pour qu'il ne
  // soit pas coupé dans la colonne étroite habituelle de la modale.
  const [apercuLarge, setApercuLarge] = useState(false);
  const [erreur, setErreur] = useState(null);

  const charger = () =>
    api
      .listBoiteMail({ dossier, q, page, commeAgentId })
      .then((d) => {
        setDonnees(d);
        setErreur(null);
      })
      .catch((e) => setErreur(e.message));

  useEffect(() => {
    const t = setTimeout(charger, q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossier, q, page, commeAgentId]);

  // Nouveaux mails : rafraîchi toutes les 60 s.
  useEffect(() => {
    const t = setInterval(charger, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossier, q, page, commeAgentId]);

  async function ouvrir(m) {
    if (m.brouillon) {
      setSelection(null);
      setBrouillonEnEdition(m);
      setComposer(true);
      return;
    }
    setComposer(false);
    setBrouillonEnEdition(null);
    setSelection(m);
    if (!m.lu) {
      await api.marquerMailLu(m.entrepriseId, m.id).catch(() => {});
      setDonnees((d) => d && { ...d, items: d.items.map((x) => (x.id === m.id ? { ...x, lu: true } : x)) });
      if (dossier === "non_lus") setTimeout(charger, 1500);
    }
  }

  // Étoiler/désétoiler depuis la liste ou la lecture (voir DOSSIERS « ⭐
  // Messages suivis ») : mise à jour optimiste, annulée si la requête échoue.
  async function basculerSuivi(m) {
    const nouveauSuivi = !m.suivi;
    setDonnees((d) => d && { ...d, items: d.items.map((x) => (x.id === m.id ? { ...x, suivi: nouveauSuivi } : x)) });
    setSelection((s) => (s?.id === m.id ? { ...s, suivi: nouveauSuivi } : s));
    try {
      await api.basculerSuiviMail(m.entrepriseId, m.id, nouveauSuivi);
      if (dossier === "suivis") setTimeout(charger, 300);
    } catch {
      setDonnees((d) => d && { ...d, items: d.items.map((x) => (x.id === m.id ? { ...x, suivi: !nouveauSuivi } : x)) });
      setSelection((s) => (s?.id === m.id ? { ...s, suivi: !nouveauSuivi } : s));
    }
  }

  const nbPages = donnees ? Math.max(1, Math.ceil(donnees.total / donnees.parPage)) : 1;
  // Renvoyé par le serveur (voir peutVoirARattacher, server/boiteMail.js) : un
  // admin, ou une personne non-admin qui a des mails de l'import historique
  // réservés — jamais déduit côté client pour rester fidèle à ce que le
  // serveur autorise réellement (y compris en Mode Manager).
  const peutGererARattacher = Boolean(donnees?.peutVoirARattacher);

  return (
    <div className="min-h-screen p-4 sm:p-6 lg:pr-2">
      <Link to="/" className="text-sm text-blue-600 hover:underline">
        &larr; Retour au tableau de bord
      </Link>
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-3 mb-4">📬 Boîte mail</h1>
      <BanniereSupervision />
      {erreur && <p className="mb-3 text-sm text-red-600">{erreur}</p>}
      {donnees?.releve && <EtatReleve releve={donnees.releve} onRelevee={charger} />}

      <div className="grid lg:grid-cols-[13rem_minmax(0,24rem)_minmax(0,1fr)] gap-4">
        {/* Dossiers */}
        <nav className="space-y-1">
          {DOSSIERS.filter((d) => !d.admin || peutGererARattacher).map((d) => {
            const compte = donnees?.compteurs?.[d.compteur];
            const actif = dossier === d.cle && !vueModeles;
            return (
              <button
                key={d.cle}
                type="button"
                onClick={() => {
                  setVueModeles(false);
                  setDossier(d.cle);
                  setPage(1);
                  setSelection(null);
                }}
                className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
                  actif ? "bg-marine-800 text-white font-medium" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>
                  {d.icone} {d.label}
                </span>
                {compte > 0 && (
                  <span
                    className={`rounded-full text-[11px] font-bold px-1.5 ${
                      d.urgent ? "bg-red-500 text-white" : actif ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {compte}
                  </span>
                )}
              </button>
            );
          })}
          {/* Modèles de mail personnels : voir vueModeles ci-dessus, pas un
              dossier de mails comme les autres entrées ci-dessus. */}
          <button
            type="button"
            onClick={() => {
              setVueModeles(true);
              setSelection(null);
            }}
            className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
              vueModeles ? "bg-marine-800 text-white font-medium" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <span>📑 Modèles</span>
            {modeles?.length > 0 && (
              <span
                className={`rounded-full text-[11px] font-bold px-1.5 ${
                  vueModeles ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                {modeles.length}
              </span>
            )}
          </button>
        </nav>

        {/* Liste */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col max-h-[calc(100vh-11rem)]">
          <div className="p-2 border-b border-slate-100 dark:border-slate-700 flex gap-2">
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Rechercher (entreprise, adresse, objet, texte)…"
              className={champ}
            />
            <button
              type="button"
              onClick={() => {
                setSelection(null);
                setBrouillonEnEdition(null);
                setModeleAUtiliser(null);
                setComposer(true);
              }}
              title="Écrire à un client sans quitter la boîte mail"
              className="shrink-0 rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-semibold px-3 py-2"
            >
              ✏️ Nouveau
            </button>
          </div>
          {vueModeles ? (
            <ul className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
              {!modeles && <li className="p-4 text-sm text-slate-400">Chargement…</li>}
              {modeles?.length === 0 && (
                <li className="p-4 text-sm text-slate-400">
                  Aucun modèle enregistré — ouvrez « ✏️ Nouveau », rédigez un texte, puis « 💾 Enregistrer comme modèle ».
                </li>
              )}
              {modeles?.map((m) => (
                <li key={m.id} className="px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{m.nom}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Supprimer le modèle « ${m.nom} » ?`)) return;
                        await api.supprimerModele(m.id).catch(() => {});
                        chargerModeles();
                      }}
                      className="shrink-0 text-xs text-rose-600 hover:underline"
                    >
                      Supprimer
                    </button>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{m.objet || "(sans objet)"}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelection(null);
                      setBrouillonEnEdition(null);
                      setModeleAUtiliser(m);
                      setComposer(true);
                    }}
                    className="mt-1 rounded-lg border border-marine-600 text-marine-700 dark:text-marine-300 hover:bg-marine-50 dark:hover:bg-marine-950/40 text-xs font-medium px-2 py-1"
                  >
                    ✏️ Utiliser ce modèle
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <ul className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
                {!donnees && <li className="p-4 text-sm text-slate-400">Chargement…</li>}
                {donnees?.items.length === 0 && <li className="p-4 text-sm text-slate-400">Aucun e-mail ici.</li>}
                {donnees?.items.map((m) => (
                  <li key={m.id} className="relative">
                    <button
                      type="button"
                      onClick={() => ouvrir(m)}
                      className={`w-full text-left px-3 py-2.5 ${m.direction !== "brouillon" ? "pr-9" : ""} ${selection?.id === m.id ? "bg-marine-50 dark:bg-marine-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-700/50"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-sm truncate ${m.lu ? "text-slate-600 dark:text-slate-300" : "font-bold text-slate-900 dark:text-white"}`}>
                          {!m.lu && <span className="inline-block w-2 h-2 rounded-full bg-blue-500 mr-1.5 align-middle" />}
                          {m.direction === "envoye" || m.direction === "brouillon" ? `À : ${m.entrepriseNom || m.a || "?"}` : m.entrepriseNom || m.nomExpediteur || m.de}
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">{formatDateHeure(m.date)}</span>
                      </div>
                      <div className={`text-xs truncate ${m.lu ? "text-slate-500" : "text-slate-800 dark:text-slate-100 font-medium"}`}>
                        {m.objet || (m.direction === "brouillon" ? "(sans objet)" : "")}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {m.direction === "brouillon" ? "📝 Brouillon · " : m.direction === "envoye" ? "📤 " : "📥 "}
                        {m.campagne ? "Campagne · " : ""}
                        {m.aRattacher ? "❓ À rattacher · " : ""}
                        {m.enAttenteJusqua ? `⏳ En attente jusqu'au ${formatDateHeure(m.enAttenteJusqua)} · ` : ""}
                        {m.dernierAppel ? `📞 Appelé le ${new Date(m.dernierAppel).toLocaleDateString("fr-FR")} · ` : ""}
                        {m.desinscription ? "🚫 Désinscription · " : ""}
                        {m.extrait}
                      </div>
                    </button>
                    {m.direction !== "brouillon" && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          basculerSuivi(m);
                        }}
                        title={m.suivi ? "Ne plus suivre" : "Suivre ce mail"}
                        className="absolute right-2 top-2.5 text-lg leading-none text-amber-500 hover:scale-110 transition-transform"
                      >
                        {m.suivi ? "⭐" : "☆"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {nbPages > 1 && (
                <div className="flex items-center justify-between p-2 border-t border-slate-100 dark:border-slate-700 text-xs text-slate-500">
                  <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2 py-1 rounded border disabled:opacity-40">
                    Précédent
                  </button>
                  <span>
                    {page} / {nbPages} · {donnees.total} mails
                  </span>
                  <button type="button" disabled={page >= nbPages} onClick={() => setPage((p) => p + 1)} className="px-2 py-1 rounded border disabled:opacity-40">
                    Suivant
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Lecture */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 max-h-[calc(100vh-11rem)] overflow-y-auto">
          {!selection ? (
            <p className="text-sm text-slate-400">Choisissez un e-mail à gauche, ou « ✏️ Nouveau » pour écrire à un client.</p>
          ) : (
            <Lecture
              key={selection.id}
              mail={selection}
              admin={peutGererARattacher}
              onSuivi={charger}
              onBasculerSuivi={basculerSuivi}
              onMaj={() => {
                setSelection(null);
                charger();
              }}
            />
          )}
        </div>
      </div>

      {composer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setComposer(false);
              setBrouillonEnEdition(null);
              setModeleAUtiliser(null);
              setApercuLarge(false);
            }
          }}
        >
          <div
            className={`bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-h-[90vh] overflow-y-auto p-5 transition-[max-width] ${
              apercuLarge ? "max-w-3xl" : "max-w-lg"
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">✏️ Nouveau message</h2>
              <button
                type="button"
                onClick={() => {
                  setComposer(false);
                  setBrouillonEnEdition(null);
                  setModeleAUtiliser(null);
                  setApercuLarge(false);
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none"
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>
            <NouveauMessage
              commeAgentId={commeAgentId}
              brouillonInitial={brouillonEnEdition}
              modeleInitial={modeleAUtiliser}
              modelesPersonnels={modeles}
              onModeleEnregistre={chargerModeles}
              onApercuChange={setApercuLarge}
              onAnnuler={() => {
                setComposer(false);
                setBrouillonEnEdition(null);
                setModeleAUtiliser(null);
                setApercuLarge(false);
              }}
              onEnvoye={() => {
                setComposer(false);
                setBrouillonEnEdition(null);
                setModeleAUtiliser(null);
                setVueModeles(false);
                setDossier("envoyes");
                setPage(1);
                charger();
              }}
              onBrouillonSupprime={() => {
                setComposer(false);
                setBrouillonEnEdition(null);
                setModeleAUtiliser(null);
                charger();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// Administrateurs : état de la relève de la boîte du pôle (IMAP OVH), pour
// voir tout de suite si les mails reçus arrivent bien dans le CRM.
function EtatReleve({ releve, onRelevee }) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [importEnCours, setImportEnCours] = useState(false);
  const [importResultat, setImportResultat] = useState(null);
  const [importErreur, setImportErreur] = useState(null);
  const [backfillEnCours, setBackfillEnCours] = useState(false);
  const [backfillResultat, setBackfillResultat] = useState(null);
  const [backfillErreur, setBackfillErreur] = useState(null);
  // Mails sans fiche connue trouvés dans l'historique : par défaut ignorés,
  // sauf si l'admin choisit ici une personne à qui les réserver (elle les
  // retrouve ensuite dans son propre dossier « À rattacher »).
  const [personnes, setPersonnes] = useState([]);
  const [pourUtilisateurId, setPourUtilisateurId] = useState("");
  useEffect(() => {
    api.listUtilisateurs().then((l) => setPersonnes(l.filter((u) => u.statut === "valide"))).catch(() => {});
  }, []);
  const heure = (d) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "jamais");
  async function relever() {
    setEnCours(true);
    setErreur(null);
    try {
      await api.releverBoiteMail();
      await onRelevee();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnCours(false);
    }
  }
  async function importerHistorique() {
    const personne = personnes.find((p) => p.id === pourUtilisateurId);
    const messageConfirmation = personne
      ? `Importer les 3 derniers mois (Réception + Envoyés) sur toutes les boîtes configurées ? Les mails liés à une fiche déjà connue seront récupérés ; les autres seront réservés à ${
          personne.prenom || personne.email
        } (dossier « À rattacher »). Ça peut prendre quelques minutes.`
      : "Importer les 3 derniers mois (Réception + Envoyés) sur toutes les boîtes configurées ? Seuls les mails liés à une fiche déjà connue seront récupérés — ça peut prendre quelques minutes.";
    if (!window.confirm(messageConfirmation)) return;
    setImportEnCours(true);
    setImportErreur(null);
    setImportResultat(null);
    try {
      const r = await api.importerHistoriqueBoiteMail(pourUtilisateurId || null);
      setImportResultat(r);
      await onRelevee();
    } catch (e) {
      setImportErreur(e.message);
    } finally {
      setImportEnCours(false);
    }
  }
  async function completerHtml() {
    if (
      !window.confirm(
        "Relire les 3 derniers mois sur toutes les boîtes configurées pour compléter le rendu HTML (logo, boutons…) des mails déjà connus qui ne l'ont pas encore ? Ça peut prendre quelques minutes, sans rien ranger de nouveau."
      )
    )
      return;
    setBackfillEnCours(true);
    setBackfillErreur(null);
    setBackfillResultat(null);
    try {
      const r = await api.backfillHtmlBoiteMail();
      setBackfillResultat(r);
      await onRelevee();
    } catch (e) {
      setBackfillErreur(e.message);
    } finally {
      setBackfillEnCours(false);
    }
  }
  if (!releve.configuree) {
    return (
      <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-sm px-4 py-3">
        ⚠️ <strong>La réception des mails n'est pas branchée</strong> : les réponses arrivent dans la boîte OVH (contact@oeth-fiph.fr) mais
        pas dans le CRM. Sur Render → Environment, ajoutez <code>MAIL_IMAP_HOST</code>, <code>MAIL_USER</code> et <code>MAIL_PASSWORD</code>{" "}
        (serveur IMAP indiqué par OVH pour votre boîte), puis redéployez.
      </div>
    );
  }
  return (
    <div
      className={`mb-4 rounded-lg border text-sm px-4 py-2.5 ${
        releve.derniereErreur
          ? "border-red-300 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200"
          : "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {releve.derniereErreur ? (
            <>
              ❌ <strong>La relève de la boîte mail échoue</strong> : {releve.derniereErreur}
            </>
          ) : (
            <>✅ Relève de la boîte mail active (toutes les minutes) — dernière réussie à {heure(releve.derniereReussite)}</>
          )}
          {erreur && <span className="block text-xs text-red-700">{erreur}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={relever} disabled={enCours} className="rounded-lg border border-current px-3 py-1 text-xs font-medium disabled:opacity-50">
            {enCours ? "Relève…" : "↻ Relever maintenant"}
          </button>
          <SelecteurPersonne
            personnes={personnes}
            valeur={pourUtilisateurId}
            onChange={setPourUtilisateurId}
            optionsSpeciales={[{ valeur: "", label: "Non reconnus : ignorés" }]}
            placeholder="Non reconnus : ignorés"
            titre="Les mails de l'historique sans fiche connue sont ignorés par défaut — choisissez une personne pour les lui réserver plutôt (dossier « À rattacher »)"
            className="px-2.5 py-1 text-xs max-w-[200px]"
          />
          <button
            type="button"
            onClick={importerHistorique}
            disabled={importEnCours}
            title="Récupère les mails des 3 derniers mois déjà présents dans les boîtes (lus ou répondus par un agent hors du CRM), liés à une fiche déjà connue"
            className="rounded-lg border border-current px-3 py-1 text-xs font-medium disabled:opacity-50"
          >
            {importEnCours ? "Import…" : "📜 Importer l'historique (3 mois)"}
          </button>
          <button
            type="button"
            onClick={completerHtml}
            disabled={backfillEnCours}
            title="Complète le rendu HTML (logo, boutons…) des mails déjà connus qui ne l'ont pas encore (captés avant l'ajout de cette fonction) — rien de nouveau n'est rangé"
            className="rounded-lg border border-current px-3 py-1 text-xs font-medium disabled:opacity-50"
          >
            {backfillEnCours ? "Complétion…" : "🖼️ Compléter le rendu HTML"}
          </button>
        </span>
      </div>
      {importErreur && <p className="mt-1.5 text-xs text-red-700">{importErreur}</p>}
      {importResultat && (
        <p className="mt-1.5 text-xs">
          {importResultat.boites.map((b) => (
            <span key={b.nom} className="block">
              {b.erreur
                ? `❌ ${b.nom} : ${b.erreur}`
                : `${b.nom} : ${b.recus} reçu${b.recus > 1 ? "s" : ""}, ${b.envoyes} envoyé${b.envoyes > 1 ? "s" : ""} importé${
                    b.recus + b.envoyes > 1 ? "s" : ""
                  }${b.dossierEnvoyesTrouve ? "" : " (dossier Envoyés introuvable sur cette boîte)"}`}
            </span>
          ))}
        </p>
      )}
      {backfillErreur && <p className="mt-1.5 text-xs text-red-700">{backfillErreur}</p>}
      {backfillResultat && (
        <p className="mt-1.5 text-xs">
          {backfillResultat.boites.map((b) => (
            <span key={b.nom} className="block">
              {b.erreur ? `❌ ${b.nom} : ${b.erreur}` : `${b.nom} : ${b.completes} mail${b.completes > 1 ? "s" : ""} complété${b.completes > 1 ? "s" : ""}`}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

// Construit le document affiché dans l'iframe sandbox pour un mail reçu au
// format HTML d'origine (logo, boutons… — ex. les invitations Mailinblack,
// qui arrivaient jusqu'ici aplaties en texte). `<base target="_blank">` fait
// ouvrir tout lien dans un nouvel onglet plutôt que dans l'iframe (seul
// `allow-popups` est accordé au sandbox : aucun script, aucune navigation de
// la page elle-même) — un clic sur un vrai bouton de mail (ex. « Cliquez
// ici ! ») fonctionne donc normalement, sans rien risquer de plus.
// `allow-popups-to-escape-sandbox` est indispensable en plus : sans lui, le
// nouvel onglet hérite des mêmes restrictions que l'iframe (donc aucun
// script) — une page de destination qui a besoin de JavaScript pour
// s'afficher (ex. le captcha Mailinblack « Vous n'êtes pas un robot ? »)
// s'ouvre alors toute cassée (texte brut {{non traduit}}), alors que le même
// lien cliqué depuis un webmail ordinaire (Zimbra…) s'affiche normalement.
// Les images distantes sont bloquées par défaut (comme Zimbra le fait déjà,
// « Cliquez pour charger ») : un expéditeur malveillant s'en sert parfois
// pour savoir qu'un mail a été ouvert.
function construireSrcDocMail(html, autoriserImages) {
  const csp = autoriserImages
    ? "default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; font-src data:;"
    : "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:;";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"></head><body>${html}</body></html>`;
}

function LectureHtml({ html }) {
  const [imagesAutorisees, setImagesAutorisees] = useState(false);
  return (
    <div>
      {!imagesAutorisees && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs px-3 py-1.5">
          <span>🖼️ Images extérieures bloquées par défaut (un expéditeur malveillant peut s'en servir pour savoir que ce mail a été ouvert).</span>
          <button type="button" onClick={() => setImagesAutorisees(true)} className="shrink-0 font-medium hover:underline">
            Afficher les images
          </button>
        </div>
      )}
      <iframe
        title="Contenu du mail"
        srcDoc={construireSrcDocMail(html, imagesAutorisees)}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        className="w-full h-[32rem] bg-white rounded-lg border border-slate-200 dark:border-slate-700"
      />
    </div>
  );
}

// Images collées/intégrées dans le mail (captures d'écran, logos…) — voir
// GET /api/boite-mail/piece-jointe/:pieceId (boiteMail.js). Avant ça, un
// mail reçu avec une image inline (`cid:`, jamais résolue côté HTML) ne
// montrait qu'un repère texte du genre « [image: capture.png] » sans aucun
// moyen de la voir, le mail.html correspondant étant souvent lui-même absent
// (taille trop grande une fois l'image encodée, voir limiterHtml).
function ImagesRecues({ mail }) {
  const parametres = new URLSearchParams({ mailId: mail.id, ...(mail.entrepriseId ? { entrepriseId: mail.entrepriseId } : {}) });
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {mail.imagesRecues.map((p) => {
        const src = `/api/boite-mail/piece-jointe/${p.id}?${parametres.toString()}`;
        return (
          <a key={p.id} href={src} target="_blank" rel="noreferrer" title={p.nomOriginal}>
            <img src={src} alt={p.nomOriginal} className="h-28 w-28 object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
          </a>
        );
      })}
    </div>
  );
}

function Lecture({ mail, admin, onMaj, onSuivi, onBasculerSuivi }) {
  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{mail.objet}</h2>
        {mail.direction !== "brouillon" && (
          <button
            type="button"
            onClick={() => onBasculerSuivi(mail)}
            title={mail.suivi ? "Ne plus suivre" : "Suivre ce mail"}
            className="shrink-0 text-xl leading-none text-amber-500 hover:scale-110 transition-transform"
          >
            {mail.suivi ? "⭐" : "☆"}
          </button>
        )}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 space-y-0.5">
        <p>
          {mail.direction === "envoye" ? "À" : "De"} :{" "}
          <strong className="text-slate-700 dark:text-slate-200">
            {mail.direction === "envoye" ? mail.a : `${mail.nomExpediteur ? `${mail.nomExpediteur} — ` : ""}${mail.de}`}
          </strong>
          {mail.cc?.length > 0 && ` · Cc : ${mail.cc.join(", ")}`}
        </p>
        <p>{formatDateHeure(mail.date)}</p>
        {mail.entrepriseId && (
          <p>
            Fiche :{" "}
            <Link to={`/entreprise/${mail.entrepriseId}`} className="text-blue-600 hover:underline font-medium">
              {mail.entrepriseNom}
            </Link>
          </p>
        )}
        {mail.desinscription && <p className="text-rose-700 font-medium">🚫 Demande de désinscription : l'adresse a été retirée des campagnes.</p>}
      </div>
      {mail.direction !== "brouillon" && <EnAttente mail={mail} onMaj={onMaj} />}
      <div className="mt-4 text-sm text-slate-700 dark:text-slate-200 border-t border-slate-100 dark:border-slate-700 pt-4">
        {mail.html ? <LectureHtml html={mail.html} /> : <TexteFormate texte={mail.corps} className="leading-relaxed" />}
      </div>
      {mail.imagesRecues?.length > 0 && <ImagesRecues mail={mail} />}
      {mail.aRattacher && admin && <Rattacher mail={mail} onMaj={onMaj} />}
      {mail.direction === "recu" && mail.entrepriseId && <Repondre mail={mail} onMaj={onMaj} />}
      {mail.entrepriseId && <SuiviAppelDepuisMail entrepriseId={mail.entrepriseId} onMaj={onSuivi} />}
    </div>
  );
}

// Reporte un mail à plus tard (« ⏳ En attente », équivalent du Snooze
// Gmail) : disparaît de « Reçus »/« Non lus » jusqu'à la date choisie, puis y
// revient tout seul (voir estEnAttente, server/src/boiteMail.js).
function EnAttente({ mail, onMaj }) {
  const [ouvert, setOuvert] = useState(false);
  const [valeur, setValeur] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function reporter(jusqua) {
    setEnCours(true);
    setErreur(null);
    try {
      await api.reporterMail(mail.entrepriseId, mail.id, jusqua);
      onMaj();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnCours(false);
    }
  }

  if (mail.enAttenteJusqua) {
    return (
      <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
        ⏳ Reporté jusqu'au {formatDateHeure(mail.enAttenteJusqua)} —{" "}
        <button type="button" disabled={enCours} onClick={() => reporter(null)} className="font-medium hover:underline disabled:opacity-40">
          Annuler le report
        </button>
      </p>
    );
  }
  return (
    <div className="mt-2">
      {!ouvert ? (
        <button type="button" onClick={() => setOuvert(true)} className="text-xs text-slate-500 hover:underline">
          ⏳ Reporter à plus tard
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="datetime-local"
            value={valeur}
            onChange={(e) => setValeur(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
          />
          <button
            type="button"
            disabled={!valeur || enCours}
            onClick={() => reporter(new Date(valeur).toISOString())}
            className="rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-xs font-medium px-2.5 py-1 disabled:opacity-40"
          >
            {enCours ? "…" : "Confirmer"}
          </button>
          <button type="button" onClick={() => setOuvert(false)} className="text-xs text-slate-500 hover:underline">
            Annuler
          </button>
        </div>
      )}
      {erreur && <p className="mt-1 text-xs text-red-600">{erreur}</p>}
    </div>
  );
}

function Repondre({ mail, onMaj }) {
  const { utilisateur } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  const [corps, setCorps] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [envoye, setEnvoye] = useState(false);
  // Fiche déjà suivie par un autre agent (voir traiterEnvoiMail côté serveur,
  // erreur enrichie de ficheId/agentNom) : propose de se mettre en binôme
  // plutôt que de laisser l'agent (ou le manager qui lit le mail de son
  // équipe) bloqué sans recours.
  const [blocageBinome, setBlocageBinome] = useState(null);
  const [binomeEnCours, setBinomeEnCours] = useState(false);
  const [binomeFait, setBinomeFait] = useState(false);

  useEffect(() => {
    if (!ouvert || corps) return;
    api
      .getStatutMail()
      .then((s) =>
        setCorps(
          `Bonjour,\n\n\n\n${construireSignature({ statutMail: s, signaturePersonnelle: utilisateur?.signaturePersonnelle, telephonePersonnel: utilisateur?.telephonePersonnel })}`
        )
      )
      .catch(() => setCorps("Bonjour,\n\n"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert]);

  if (envoye) return <p className="mt-4 text-sm text-emerald-700">✓ Réponse envoyée (visible dans « Envoyés » et sur la fiche).</p>;
  if (!ouvert) {
    return (
      <button type="button" onClick={() => setOuvert(true)} className="mt-5 rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-semibold px-4 py-2">
        ↩ Répondre
      </button>
    );
  }
  const objet = /^re\s*:/i.test(mail.objet || "") ? mail.objet : `Re: ${mail.objet || ""}`;
  return (
    <div className="mt-5 space-y-2 border-t border-slate-100 dark:border-slate-700 pt-4">
      <p className="text-xs text-slate-500">
        À : <strong>{mail.de}</strong> · Objet : {objet}
      </p>
      <textarea value={corps} onChange={(e) => setCorps(e.target.value)} rows={10} spellCheck lang="fr" className={`${champ} resize-y`} />
      {erreur && <p className="text-xs text-red-600">{erreur}</p>}
      {blocageBinome && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          <button
            type="button"
            disabled={binomeEnCours}
            onClick={async () => {
              setBinomeEnCours(true);
              try {
                await api.definirBinome(mail.entrepriseId, utilisateur.id);
                setBlocageBinome(null);
                setErreur(null);
                setBinomeFait(true);
              } catch (e) {
                setErreur(e.message);
              } finally {
                setBinomeEnCours(false);
              }
            }}
            className="rounded-lg border border-amber-400 dark:border-amber-700 px-2 py-1 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-40"
          >
            {binomeEnCours ? "…" : `👥 Se mettre en binôme avec ${blocageBinome.agentNom || "cet agent"} pour pouvoir envoyer`}
          </button>
        </p>
      )}
      {binomeFait && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400">
          ✓ Vous êtes maintenant en binôme sur cette fiche — cliquez de nouveau sur Envoyer.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!corps.trim() || enCours}
          onClick={async () => {
            setEnCours(true);
            setErreur(null);
            setBlocageBinome(null);
            try {
              await api.envoyerEmail(mail.entrepriseId, { objet, corps, destinataire: mail.de });
              setEnvoye(true);
              setTimeout(onMaj, 1500);
            } catch (e) {
              setErreur(e.message);
              if (e.ficheId) setBlocageBinome({ agentNom: e.agentNom });
            } finally {
              setEnCours(false);
            }
          }}
          className="rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-semibold px-4 py-2 disabled:opacity-40"
        >
          {enCours ? "Envoi…" : "Envoyer"}
        </button>
        <button type="button" onClick={() => setOuvert(false)} className="text-sm text-slate-500 hover:underline">
          Annuler
        </button>
      </div>
    </div>
  );
}

// Écrire à un client sans partir d'un mail reçu : une fenêtre de composition
// complète dès l'ouverture — À, Cc, Objet, Message, pièces jointes, mise en
// page officielle (même gabarit que sur la fiche, voir
// server/src/emailOfficiel.js) avec aperçu, et brouillon — reprend
// exactement là où MessagerieMail.jsx s'arrête côté fiche, pour ne plus
// obliger à ouvrir la fiche pour écrire. L'adresse tapée en « À » est reliée
// à une fiche automatiquement si elle correspond à un contact déjà connu
// (sinon un petit lien permet de chercher le client par nom) — la mise en
// page officielle, l'aperçu et les brouillons ont besoin de cette fiche pour
// fonctionner (voir ficheLiee ci-dessous) ; sans elle, le mail part quand
// même en texte simple et reste « À rattacher ». `brouillonInitial` : item
// du dossier « Brouillons » (voir ouvrir() dans BoiteMail) — rouvre
// directement le formulaire, déjà lié à sa fiche.
function NouveauMessage({
  commeAgentId,
  brouillonInitial,
  modeleInitial,
  modelesPersonnels,
  onModeleEnregistre,
  onApercuChange,
  onAnnuler,
  onEnvoye,
  onBrouillonSupprime,
}) {
  const { utilisateur } = useAuth();
  const { estOeth, estCee } = useEspaces();
  const formatOfficielDisponible = estOeth || estCee;
  // Même choix que dans MessagerieMail.jsx (réponse depuis une fiche déjà
  // ouverte), mais manquait ici : « Nouveau message » partait toujours sur
  // la boîte générale sans que l'agent puisse la changer, même avec une
  // boîte personnelle déjà configurée par un administrateur.
  const boitePersoDisponible = Boolean(utilisateur?.mail?.configuree);
  const [entreprises, setEntreprises] = useState(null);
  // Modèles de mails partagés (voir server/src/modelesMails.js, panneau
  // "Modèles de mails" côté fiches) et statut de la boîte mail connectée
  // (adresse/téléphone pour la signature) : chargés une fois ici pour que
  // les modèles soient utilisables en un clic directement depuis ce
  // formulaire, sans passer par une fiche. Voir inserer() plus bas.
  const [modelesMails, setModelesMails] = useState(null);
  const [statutMail, setStatutMail] = useState(null);
  useEffect(() => {
    api.getModelesMails().then(setModelesMails).catch(() => {});
    api.getStatutMail().then(setStatutMail).catch(() => {});
  }, []);
  const [rechercheOuverte, setRechercheOuverte] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [fiche, setFiche] = useState(null);
  const [chargementFiche, setChargementFiche] = useState(Boolean(brouillonInitial));
  const [brouillonId, setBrouillonId] = useState(brouillonInitial?.id || null);
  const [destinataire, setDestinataire] = useState(brouillonInitial?.a || "");
  const [cc, setCc] = useState((brouillonInitial?.cc || []).join(", "));
  const [objet, setObjet] = useState(brouillonInitial?.objet ?? modeleInitial?.objet ?? "");
  const [corps, setCorps] = useState(brouillonInitial?.corps ?? modeleInitial?.corps ?? "");
  const [joindrePdf, setJoindrePdf] = useState(brouillonInitial?.joindrePdf || false);
  const [formatOfficiel, setFormatOfficiel] = useState(brouillonInitial ? Boolean(brouillonInitial.formatOfficiel) : true);
  const [depuis, setDepuis] = useState(brouillonInitial?.depuis || "generale");
  const [fichiers, setFichiers] = useState([]);
  const [enCours, setEnCours] = useState(false);
  const [brouillonEnCours, setBrouillonEnCours] = useState(false);
  const [brouillonEnregistre, setBrouillonEnregistre] = useState(false);
  const [modeleEnCours, setModeleEnCours] = useState(false);
  const [modeleEnregistre, setModeleEnregistre] = useState(false);
  const [apercuHtml, setApercuHtml] = useState(null);
  const [apercuEnCours, setApercuEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [envoye, setEnvoye] = useState(false);
  // Adresse tapée qui correspond à une fiche déjà suivie par un autre agent
  // (voir traiterEnvoiMail côté serveur, erreur enrichie de ficheId/agentNom) :
  // propose de se mettre en binôme plutôt que de laisser l'envoi bloqué sans
  // recours.
  const [blocageBinome, setBlocageBinome] = useState(null);
  const [binomeEnCours, setBinomeEnCours] = useState(false);
  const [binomeFait, setBinomeFait] = useState(false);

  // Reprise d'un brouillon : récupère la fiche pour l'en-tête (nom, lien) —
  // les champs du formulaire sont déjà pré-remplis ci-dessus.
  useEffect(() => {
    if (!brouillonInitial) return;
    api
      .getEntreprise(brouillonInitial.entrepriseId)
      .then((e) => setFiche(e))
      .catch((e) => setErreur(e.message))
      .finally(() => setChargementFiche(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api
      .listEntreprises(commeAgentId)
      .then(setEntreprises)
      .catch((e) => setErreur(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commeAgentId]);

  // Liaison automatique : dès que l'adresse tapée correspond à un contact
  // déjà connu (principal ou secondaire), la fiche est reliée sans action
  // de l'agent — la mise en page officielle/l'aperçu/le brouillon
  // s'activent alors tout seuls. Jamais si une fiche a déjà été reliée
  // manuellement ou par reprise de brouillon (on ne la retire pas au fil de
  // la frappe), et jamais tant que le texte reste vide (adresse pas encore finie).
  useEffect(() => {
    if (fiche || brouillonInitial || !entreprises) return;
    const a = destinataire.trim().toLowerCase();
    if (!a) return;
    const trouvee = entreprises.find(
      (e) => e.contact?.email?.toLowerCase() === a || (e.contact?.emailsAlternatifs || []).some((alt) => alt.email?.toLowerCase() === a)
    );
    if (trouvee) setFiche(trouvee);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destinataire, entreprises]);

  // Nouveau message (pas une reprise de brouillon) : une fois relié à une
  // fiche, complète l'adresse si elle n'était pas déjà tapée, et pré-remplit
  // la signature.
  useEffect(() => {
    if (!fiche || brouillonInitial || corps) return;
    if (!destinataire.trim()) setDestinataire(fiche.contact?.email || "");
    api
      .getStatutMail()
      .then((s) =>
        setCorps(
          `Bonjour,\n\n\n\n${construireSignature({ statutMail: s, signaturePersonnelle: utilisateur?.signaturePersonnelle, telephonePersonnel: utilisateur?.telephonePersonnel })}`
        )
      )
      .catch(() => setCorps("Bonjour,\n\n"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fiche]);

  const resultats = useMemo(() => {
    if (!entreprises) return [];
    const t = recherche.trim().toLowerCase();
    if (!t) return [];
    return entreprises
      .filter((e) => `${e.nom} ${e.siret || ""} ${e.ville || ""} ${e.contact?.email || ""}`.toLowerCase().includes(t))
      .slice(0, 8);
  }, [entreprises, recherche]);

  const ccTableau = () => cc.split(/[,;]+/).map((a) => a.trim()).filter(Boolean);

  // Insertion en un clic d'un modèle (partagé ou personnel) : remplace le
  // contenu actuel, comme dans MessagerieMail.jsx — {{ENTREPRISE}} se résout
  // tout de suite si une fiche est déjà reliée, sinon le jeton reste visible
  // tel quel (l'agent n'a alors qu'à le retaper après coup, ou relier la
  // fiche d'abord via la recherche).
  function inserer(modele) {
    const jetons = {
      statutMail,
      collecteur: fiche?.collecteur,
      entreprise: fiche?.nom,
      signaturePersonnelle: utilisateur?.signaturePersonnelle,
      telephonePersonnel: utilisateur?.telephonePersonnel,
    };
    setObjet(remplirJetons(modele.objet, jetons));
    setCorps(remplirJetons(modele.corps, jetons));
  }

  async function enregistrerEnBrouillon() {
    if (!fiche) return;
    setBrouillonEnCours(true);
    setErreur(null);
    try {
      const b = await api.enregistrerBrouillon(fiche.id, {
        id: brouillonId,
        a: destinataire.trim(),
        cc: ccTableau(),
        objet,
        corps,
        formatOfficiel: formatOfficiel && formatOfficielDisponible,
        joindrePdf,
        depuis,
      });
      setBrouillonId(b.id);
      setBrouillonEnregistre(true);
      setTimeout(() => setBrouillonEnregistre(false), 3000);
    } catch (e) {
      setErreur(e.message);
    } finally {
      setBrouillonEnCours(false);
    }
  }

  // Modèle personnel (voir server/src/monCompte.js) : contrairement au
  // brouillon ci-dessus, ne dépend d'aucune fiche — juste l'objet et le
  // corps actuels, réutilisables ensuite pour n'importe quel destinataire.
  async function enregistrerCommeModele() {
    const nom = window.prompt("Nom de ce modèle (pour le retrouver dans « 📑 Modèles ») :", objet || "");
    if (!nom || !nom.trim()) return;
    setModeleEnCours(true);
    setErreur(null);
    try {
      await api.enregistrerModele(nom.trim(), objet, corps);
      onModeleEnregistre?.();
      setModeleEnregistre(true);
      setTimeout(() => setModeleEnregistre(false), 3000);
    } catch (e) {
      setErreur(e.message);
    } finally {
      setModeleEnCours(false);
    }
  }

  async function supprimerBrouillonCourant() {
    if (!fiche || !brouillonId) return;
    if (!window.confirm("Supprimer ce brouillon ?")) return;
    try {
      await api.supprimerBrouillon(fiche.id, brouillonId);
      onBrouillonSupprime();
    } catch (e) {
      setErreur(e.message);
    }
  }

  async function voirApercu() {
    if (!fiche || !corps.trim()) return;
    setApercuEnCours(true);
    setErreur(null);
    try {
      const { html } = await api.apercuEmail(fiche.id, { corps, depuis });
      setApercuHtml(html);
      onApercuChange?.(true);
    } catch (e) {
      setErreur(e.message);
    } finally {
      setApercuEnCours(false);
    }
  }

  function fermerApercu() {
    setApercuHtml(null);
    onApercuChange?.(false);
  }

  // L'aperçu élargit la fenêtre (voir onApercuChange) : la referme si la
  // fenêtre se ferme par un autre chemin (Annuler, envoi réussi…) pour ne
  // pas laisser la modale élargie la prochaine fois qu'elle s'ouvre.
  useEffect(() => () => onApercuChange?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (chargementFiche) return <p className="text-sm text-slate-400">Chargement du brouillon…</p>;
  if (envoye)
    return (
      <p className="text-sm text-emerald-700">
        {fiche
          ? "✓ Message envoyé (visible dans « Envoyés » et sur la fiche)."
          : "✓ Message envoyé — aucune fiche connue pour cette adresse : retrouvez-le dans « À rattacher »."}
      </p>
    );

  return (
    <div className="space-y-2">
      <input
        type="email"
        autoFocus={!brouillonInitial}
        value={destinataire}
        onChange={(e) => {
          setDestinataire(e.target.value);
          if (fiche && !brouillonInitial) setFiche(null);
        }}
        placeholder="À (adresse e-mail du destinataire)"
        className={champ}
      />
      {fiche ? (
        <p className="text-xs text-emerald-700 dark:text-emerald-400">
          ✓ Lié à la fiche <strong>{fiche.nom}</strong>
          {!brouillonInitial && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => {
                  setFiche(null);
                  setDestinataire("");
                }}
                className="text-marine-700 dark:text-marine-300 hover:underline"
              >
                (changer)
              </button>
            </>
          )}
        </p>
      ) : (
        <p className="text-xs text-slate-400">
          Aucune fiche liée à cette adresse pour l'instant : le message partira quand même, en texte simple, et restera dans «
          À rattacher ».{" "}
          <button type="button" onClick={() => setRechercheOuverte((v) => !v)} className="text-marine-700 dark:text-marine-300 hover:underline">
            {rechercheOuverte ? "Fermer la recherche" : "🔍 Chercher le client par nom"}
          </button>
        </p>
      )}
      {!fiche && rechercheOuverte && (
        <div className="space-y-1 rounded-lg border border-slate-200 dark:border-slate-700 p-2">
          <input
            autoFocus
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Nom de l'entreprise, SIRET, ville ou adresse e-mail…"
            className={champ}
          />
          <ul className="space-y-1">
            {resultats.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => {
                    setFiche(e);
                    if (!destinataire.trim()) setDestinataire(e.contact?.email || "");
                    setRechercheOuverte(false);
                  }}
                  className="w-full text-left rounded-lg px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-100">{e.nom}</span>{" "}
                  <span className="text-xs text-slate-400">
                    {[e.contact?.email, e.codePostal, e.ville].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))}
            {entreprises && recherche.trim() && !resultats.length && (
              <li className="text-xs text-slate-400">Aucune fiche trouvée.</li>
            )}
          </ul>
        </div>
      )}
      <input
        value={cc}
        onChange={(e) => setCc(e.target.value)}
        placeholder="Cc (facultatif, séparés par des virgules)"
        className={champ}
      />

      {boitePersoDisponible && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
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

      {(modelesMails?.modeles?.length > 0 || modelesPersonnels?.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {estOeth && fiche?.collecteur === "FIPHFP" && (
            <span className="self-center text-[11px] font-semibold text-violet-700 dark:text-violet-300">🏛 Secteur public (FIPHFP) :</span>
          )}
          {modelesMails?.modeles
            ?.filter((m) => (estOeth && fiche?.collecteur === "FIPHFP" ? m.secteur === "public" : m.secteur !== "public"))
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
          {modelesPersonnels?.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => inserer(m)}
              title="Modèle personnel — voir « 📑 Modèles » à gauche"
              className="text-[11px] px-2 py-1 rounded-full border border-marine-300 dark:border-marine-700 text-marine-700 dark:text-marine-300 hover:bg-marine-50 dark:hover:bg-marine-950/40"
            >
              📑 {m.nom}
            </button>
          ))}
        </div>
      )}

      <input value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Objet" className={champ} />
      <textarea value={corps} onChange={(e) => setCorps(e.target.value)} rows={10} spellCheck lang="fr" className={`${champ} resize-y`} />

      <div className="text-xs text-slate-500 dark:text-slate-400">
        <label className="block mb-1">Pièces jointes (5 maximum, 10 Mo chacune)</label>
        <input
          type="file"
          multiple
          onChange={(e) => setFichiers([...e.target.files].slice(0, 5))}
          className="block w-full text-xs text-slate-500 dark:text-slate-400"
        />
        {fichiers.length > 0 && (
          <ul className="mt-1 space-y-0.5">
            {fichiers.map((f, i) => (
              <li key={i}>
                📎 {f.name} ({(f.size / 1024 / 1024).toFixed(1)} Mo)
              </li>
            ))}
          </ul>
        )}
        {brouillonId && <p className="mt-1">Les pièces jointes ne sont pas conservées dans le brouillon — à rajouter avant l'envoi.</p>}
      </div>

      {estOeth && fiche && (
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <input type="checkbox" checked={joindrePdf} onChange={(e) => setJoindrePdf(e.target.checked)} />
          Joindre la synthèse OETH en PDF (effectif, déficit, contribution estimée) — facultatif
        </label>
      )}
      {formatOfficielDisponible && fiche && (
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <input type="checkbox" checked={formatOfficiel} onChange={(e) => setFormatOfficiel(e.target.checked)} />
          Belle mise en forme (logo, boutons, pied de page)
        </label>
      )}
      {formatOfficielDisponible && fiche && formatOfficiel && (
        <div>
          <button
            type="button"
            onClick={voirApercu}
            disabled={!corps.trim() || apercuEnCours}
            className="rounded-lg border border-marine-300 dark:border-marine-700 text-marine-800 dark:text-marine-200 text-xs px-3 py-1.5 hover:bg-marine-50 dark:hover:bg-marine-950/40 disabled:opacity-40"
          >
            {apercuEnCours ? "Aperçu…" : "👁️ Aperçu"}
          </button>
          {apercuHtml && (
            <div className="mt-2 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-2 py-1 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-500">
                <span>Aperçu du rendu final (largeur réelle chez le destinataire, ≈ 600 px)</span>
                <button type="button" onClick={fermerApercu} className="hover:underline">
                  Fermer
                </button>
              </div>
              {/* Largeur calée sur celle d'un e-mail (≈ 600 px, voir emailOfficiel.js) :
                  défile horizontalement plutôt que d'écraser le gabarit sur un petit écran. */}
              <div className="bg-slate-100 dark:bg-slate-950 overflow-x-auto p-3">
                <iframe title="Aperçu du mail" srcDoc={apercuHtml} sandbox="" className="h-[32rem] bg-white mx-auto" style={{ width: "600px" }} />
              </div>
            </div>
          )}
        </div>
      )}

      {erreur && <p className="text-xs text-red-600">{erreur}</p>}
      {blocageBinome && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          <button
            type="button"
            disabled={binomeEnCours}
            onClick={async () => {
              setBinomeEnCours(true);
              try {
                await api.definirBinome(blocageBinome.ficheId, utilisateur.id);
                setBlocageBinome(null);
                setErreur(null);
                setBinomeFait(true);
              } catch (e) {
                setErreur(e.message);
              } finally {
                setBinomeEnCours(false);
              }
            }}
            className="rounded-lg border border-amber-400 dark:border-amber-700 px-2 py-1 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-40"
          >
            {binomeEnCours ? "…" : `👥 Se mettre en binôme avec ${blocageBinome.agentNom || "cet agent"} pour pouvoir envoyer`}
          </button>
        </p>
      )}
      {binomeFait && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400">
          ✓ Vous êtes maintenant en binôme sur cette fiche — cliquez de nouveau sur Envoyer.
        </p>
      )}
      {brouillonEnregistre && <p className="text-xs text-emerald-700">✓ Brouillon enregistré.</p>}
      {modeleEnregistre && <p className="text-xs text-emerald-700">✓ Modèle enregistré — retrouvez-le dans « 📑 Modèles » à gauche.</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          disabled={!destinataire.trim() || !objet.trim() || !corps.trim() || enCours}
          onClick={async () => {
            setEnCours(true);
            setErreur(null);
            setBlocageBinome(null);
            try {
              if (fiche) {
                await api.envoyerEmail(fiche.id, {
                  objet,
                  corps,
                  destinataire: destinataire.trim(),
                  cc: ccTableau(),
                  formatOfficiel: formatOfficiel && formatOfficielDisponible,
                  joindrePdf,
                  depuis,
                  brouillonId,
                  piecesJointes: fichiers,
                });
              } else {
                await api.envoyerMailDepuisBoite({
                  objet,
                  corps,
                  destinataire: destinataire.trim(),
                  cc: ccTableau(),
                  piecesJointes: fichiers,
                  depuis,
                });
              }
              setEnvoye(true);
              setTimeout(onEnvoye, 1500);
            } catch (e) {
              setErreur(e.message);
              if (e.ficheId) setBlocageBinome({ ficheId: e.ficheId, agentNom: e.agentNom });
            } finally {
              setEnCours(false);
            }
          }}
          className="rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-semibold px-4 py-2 disabled:opacity-40"
        >
          {enCours ? "Envoi…" : "Envoyer"}
        </button>
        {fiche ? (
          <button
            type="button"
            onClick={enregistrerEnBrouillon}
            disabled={brouillonEnCours || (!objet.trim() && !corps.trim() && !destinataire.trim())}
            className="rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-sm font-medium px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/50 disabled:opacity-40"
          >
            {brouillonEnCours ? "Enregistrement…" : "💾 Enregistrer en brouillon"}
          </button>
        ) : (
          <span
            className="text-xs text-slate-400 self-center"
            title="Liez d'abord ce message à une fiche (adresse déjà connue, ou recherche par nom) pour pouvoir l'enregistrer en brouillon"
          >
            💾 Brouillon : liez une fiche d'abord
          </span>
        )}
        {brouillonId && (
          <button type="button" onClick={supprimerBrouillonCourant} className="text-sm text-rose-600 hover:underline">
            🗑 Supprimer le brouillon
          </button>
        )}
        <button
          type="button"
          onClick={enregistrerCommeModele}
          disabled={modeleEnCours || (!objet.trim() && !corps.trim())}
          title="Réutilisable ensuite pour n'importe quel destinataire (voir « 📑 Modèles » à gauche)"
          className="rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-sm font-medium px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/50 disabled:opacity-40"
        >
          {modeleEnCours ? "Enregistrement…" : "📑 Enregistrer comme modèle"}
        </button>
        <button type="button" onClick={onAnnuler} className="text-sm text-slate-500 hover:underline">
          Annuler
        </button>
      </div>
    </div>
  );
}

// Mail d'un expéditeur inconnu : le relier à une fiche (son adresse y est
// ajoutée, les prochains mails arriveront directement sur la fiche).
function Rattacher({ mail, onMaj }) {
  const [entreprises, setEntreprises] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [erreur, setErreur] = useState(null);

  useEffect(() => {
    api
      .listEntreprises()
      .then(setEntreprises)
      .catch((e) => setErreur(e.message));
  }, []);

  // Proposition : fiches dont le site / domaine ressemble à celui de l'expéditeur.
  const domaine = String(mail.de || "").split("@")[1] || "";
  const resultats = useMemo(() => {
    if (!entreprises) return [];
    const t = recherche.trim().toLowerCase();
    const racine = domaine.split(".")[0];
    return entreprises
      .filter((e) =>
        t
          ? `${e.nom} ${e.siret || ""} ${e.ville || ""}`.toLowerCase().includes(t)
          : racine.length > 3 && !/gmail|yahoo|hotmail|outlook|orange|free|wanadoo|laposte|sfr/.test(racine) &&
            `${e.nom} ${e.contact?.email || ""}`.toLowerCase().replace(/[^a-z0-9]/g, "").includes(racine.replace(/[^a-z0-9]/g, ""))
      )
      .slice(0, 8);
  }, [entreprises, recherche, domaine]);

  return (
    <div className="mt-5 border-t border-slate-100 dark:border-slate-700 pt-4 space-y-2">
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">❓ Expéditeur inconnu : à quelle fiche appartient ce mail ?</p>
      <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom de l'entreprise, SIRET ou ville…" className={champ} />
      <ul className="space-y-1">
        {resultats.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">
              {e.nom} <span className="text-xs text-slate-400">{[e.codePostal, e.ville].filter(Boolean).join(" ")}</span>
            </span>
            <button
              type="button"
              onClick={() =>
                api
                  .rattacherMail(mail.id, e.id)
                  .then(onMaj)
                  .catch((err) => setErreur(err.message))
              }
              className="shrink-0 rounded-lg border border-marine-300 text-marine-800 dark:text-marine-200 text-xs px-2.5 py-1 hover:bg-marine-50"
            >
              Rattacher
            </button>
          </li>
        ))}
        {entreprises && !resultats.length && <li className="text-xs text-slate-400">{recherche ? "Aucune fiche trouvée." : "Tapez le nom de l'entreprise."}</li>}
      </ul>
      {erreur && <p className="text-xs text-red-600">{erreur}</p>}
      <button
        type="button"
        onClick={() => window.confirm("Supprimer ce mail (publicité, spam, hors sujet) ?") && api.supprimerMailARattacher(mail.id).then(onMaj)}
        className="text-xs text-rose-600 hover:underline"
      >
        🗑 Supprimer ce mail
      </button>
    </div>
  );
}
