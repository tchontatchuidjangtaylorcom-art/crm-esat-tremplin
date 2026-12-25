import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../AuthContext.jsx";
import { formatDateHeure } from "../constants.js";
import PadSignature from "../components/PadSignature.jsx";

// Signature électronique des contrats (super-administrateur uniquement pour
// l'instant, voir server/src/contratsSignature.js) : modèles de contrats,
// envoi d'un lien de signature au signataire, puis contresignature une fois
// qu'il a signé. Tant qu'aucune identité légale n'est configurée côté
// serveur (contratsIdentite.js) ou qu'aucun modèle actif n'existe, la
// création de contrat reste bloquée — c'est volontaire, voir les messages
// d'erreur du serveur.
export default function Contrats() {
  const { utilisateur } = useAuth();
  const [onglet, setOnglet] = useState("contrats");

  if (utilisateur?.role !== "super_admin") {
    return (
      <div className="p-6 max-w-3xl mx-auto text-sm text-slate-600 dark:text-slate-300">
        Page réservée au super-administrateur. <Link to="/" className="text-blue-600 hover:underline">Retour</Link>
      </div>
    );
  }

  const bouton = (cle, libelle) => (
    <button
      type="button"
      onClick={() => setOnglet(cle)}
      className={`px-4 py-2 text-sm font-medium rounded-lg ${
        onglet === cle ? "bg-marine-700 text-white" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
      }`}
    >
      {libelle}
    </button>
  );

  return (
    <div className="min-h-screen p-4 sm:p-6 max-w-6xl mx-auto">
      <Link to="/" className="text-sm text-blue-600 hover:underline">
        &larr; Retour au tableau de bord
      </Link>
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-3 mb-4">✍️ Contrats</h1>
      <div className="flex gap-2 mb-4">
        {bouton("contrats", "📄 Contrats")}
        {bouton("modeles", "🧾 Modèles")}
      </div>
      {onglet === "contrats" ? <ListeContrats /> : <Modeles />}
    </div>
  );
}

const champ =
  "rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm w-full";

const LIBELLE_STATUT = {
  envoye: { label: "Envoyé, en attente", classe: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  signe: { label: "Signé, à contresigner", classe: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300" },
  contresigne: { label: "Contresigné", classe: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  annule: { label: "Annulé", classe: "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
};

function BadgeStatut({ statut }) {
  const info = LIBELLE_STATUT[statut] || { label: statut, classe: "bg-slate-100 text-slate-600" };
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${info.classe}`}>{info.label}</span>;
}

// -------------------------------------------------------------- Contrats
function ListeContrats() {
  const [contrats, setContrats] = useState(null);
  const [modeles, setModeles] = useState([]);
  const [erreur, setErreur] = useState(null);
  const [formulaireOuvert, setFormulaireOuvert] = useState(false);
  const [contresignatureId, setContresignatureId] = useState(null);

  function recharger() {
    api.listContrats().then(setContrats).catch((e) => setErreur(e.message));
  }

  useEffect(() => {
    recharger();
    api.listContratsModeles().then(setModeles).catch(() => {});
  }, []);

  async function renvoyer(id) {
    setErreur(null);
    try {
      await api.renvoyerContrat(id);
      recharger();
    } catch (e) {
      setErreur(e.message);
    }
  }

  async function annuler(id) {
    if (!confirm("Annuler ce contrat ? Le lien envoyé au signataire ne fonctionnera plus.")) return;
    setErreur(null);
    try {
      await api.annulerContrat(id);
      recharger();
    } catch (e) {
      setErreur(e.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {modeles.length === 0 ? "Aucun modèle de contrat actif pour l'instant — créez-en un dans l'onglet « Modèles »." : `${modeles.filter((m) => m.actif).length} modèle(s) actif(s).`}
        </p>
        <button
          type="button"
          onClick={() => setFormulaireOuvert(true)}
          disabled={modeles.filter((m) => m.actif).length === 0}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-marine-700 hover:bg-marine-800 text-white disabled:opacity-40"
        >
          + Nouveau contrat
        </button>
      </div>

      {erreur && <p className="text-sm text-red-600 dark:text-red-400">{erreur}</p>}

      {formulaireOuvert && (
        <NouveauContrat
          modeles={modeles.filter((m) => m.actif)}
          onFermer={() => setFormulaireOuvert(false)}
          onCree={() => {
            setFormulaireOuvert(false);
            recharger();
          }}
        />
      )}

      {contresignatureId && (
        <Contresignature
          contrat={contrats.find((c) => c.id === contresignatureId)}
          onFermer={() => setContresignatureId(null)}
          onFait={() => {
            setContresignatureId(null);
            recharger();
          }}
        />
      )}

      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm overflow-x-auto">
        {contrats === null ? (
          <p className="p-4 text-sm text-slate-500 dark:text-slate-400">Chargement…</p>
        ) : contrats.length === 0 ? (
          <p className="p-4 text-sm text-slate-500 dark:text-slate-400">Aucun contrat pour l'instant.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                <th className="py-2 pl-4 pr-3">Numéro</th>
                <th className="py-2 pr-3">Titre</th>
                <th className="py-2 pr-3">Signataire</th>
                <th className="py-2 pr-3">Statut</th>
                <th className="py-2 pr-3">Envoyé le</th>
                <th className="py-2 pr-4">Actions</th>
              </tr>
            </thead>
            <tbody>
              {contrats.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 dark:border-slate-700/50 align-top">
                  <td className="py-2 pl-4 pr-3 font-mono text-xs">{c.numero}</td>
                  <td className="py-2 pr-3">{c.titre}</td>
                  <td className="py-2 pr-3">
                    <div>{c.signataireNom}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{c.signataireEmail}</div>
                  </td>
                  <td className="py-2 pr-3"><BadgeStatut statut={c.statut} /></td>
                  <td className="py-2 pr-3 text-xs text-slate-500 dark:text-slate-400">{formatDateHeure(c.envoyeLe)}</td>
                  <td className="py-2 pr-4">
                    <div className="flex flex-wrap gap-2">
                      {c.statut === "envoye" && (
                        <>
                          <button type="button" onClick={() => renvoyer(c.id)} className="text-xs font-semibold text-marine-600 dark:text-marine-300 hover:underline">
                            Renvoyer
                          </button>
                          <button type="button" onClick={() => annuler(c.id)} className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline">
                            Annuler
                          </button>
                        </>
                      )}
                      {c.statut === "signe" && (
                        <button type="button" onClick={() => setContresignatureId(c.id)} className="text-xs font-semibold text-marine-600 dark:text-marine-300 hover:underline">
                          Contresigner
                        </button>
                      )}
                      {c.statut === "contresigne" && (
                        <a href={api.urlPdfContrat(c.id)} target="_blank" rel="noreferrer" className="text-xs font-semibold text-marine-600 dark:text-marine-300 hover:underline">
                          Télécharger le PDF
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const VARIABLES_AUTO = new Set(["nom_signataire", "email_signataire", "telephone_signataire", "date_contrat"]);

function variablesDuModele(corps) {
  const trouvees = new Set();
  for (const m of String(corps || "").matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi)) {
    if (!VARIABLES_AUTO.has(m[1])) trouvees.add(m[1]);
  }
  return [...trouvees];
}

function NouveauContrat({ modeles, onFermer, onCree }) {
  const [modeleCode, setModeleCode] = useState(modeles[0]?.code || "");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [telephone, setTelephone] = useState("");
  const [message, setMessage] = useState("");
  const [variables, setVariables] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);

  const modele = modeles.find((m) => m.code === modeleCode);
  const champsVariables = useMemo(() => variablesDuModele(modele?.corps), [modele]);

  async function soumettre(ev) {
    ev.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try {
      await api.creerContrat({
        modeleCode,
        signataire: { nom: nom.trim(), email: email.trim(), telephone: telephone.trim() },
        variables,
        message: message.trim() || undefined,
      });
      onCree();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100">Nouveau contrat</h2>
        <button type="button" onClick={onFermer} className="text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">✕ Fermer</button>
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Modèle</label>
        <select value={modeleCode} onChange={(e) => setModeleCode(e.target.value)} className={champ}>
          {modeles.map((m) => (
            <option key={m.code} value={m.code}>{m.titre}</option>
          ))}
        </select>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-sm font-medium mb-1">Nom du signataire</label>
          <input value={nom} onChange={(e) => setNom(e.target.value)} required className={champ} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">E-mail</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={champ} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Téléphone (optionnel)</label>
          <input value={telephone} onChange={(e) => setTelephone(e.target.value)} className={champ} />
        </div>
      </div>

      {champsVariables.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-3">
          {champsVariables.map((cle) => (
            <div key={cle}>
              <label className="block text-sm font-medium mb-1">{cle.replace(/_/g, " ")}</label>
              <input
                value={variables[cle] || ""}
                onChange={(e) => setVariables((v) => ({ ...v, [cle]: e.target.value }))}
                className={champ}
              />
            </div>
          ))}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-1">Message d'accompagnement (optionnel)</label>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} className={champ} />
      </div>

      {erreur && <p className="text-sm text-red-600 dark:text-red-400">{erreur}</p>}
      <button type="submit" disabled={envoi} className="px-4 py-2 text-sm font-semibold rounded-lg bg-marine-700 hover:bg-marine-800 text-white disabled:opacity-40">
        {envoi ? "Envoi…" : "Créer et envoyer le lien de signature"}
      </button>
    </form>
  );
}

function Contresignature({ contrat, onFermer, onFait }) {
  const { utilisateur } = useAuth();
  const [nom, setNom] = useState(utilisateur?.prenom || "");
  const [signaturePng, setSignaturePng] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);

  if (!contrat) return null;

  async function soumettre(ev) {
    ev.preventDefault();
    if (!signaturePng) return setErreur("Tracez votre signature.");
    setEnvoi(true);
    setErreur(null);
    try {
      await api.contresignerContrat(contrat.id, { signaturePng, nom: nom.trim() });
      onFait();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100">Contresigner — {contrat.numero}</h2>
        <button type="button" onClick={onFermer} className="text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">✕ Fermer</button>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {contrat.signataireNom} a signé le {formatDateHeure(contrat.signeLe)}. En contresignant, le PDF final sera envoyé automatiquement au signataire.
      </p>
      <div>
        <label className="block text-sm font-medium mb-1">Votre nom (figurera sur le contrat)</label>
        <input value={nom} onChange={(e) => setNom(e.target.value)} className={champ} />
      </div>
      <div>
        <label className="block text-sm font-medium mb-1">Votre signature</label>
        <PadSignature onChange={setSignaturePng} />
      </div>
      {erreur && <p className="text-sm text-red-600 dark:text-red-400">{erreur}</p>}
      <button type="submit" disabled={envoi} className="px-4 py-2 text-sm font-semibold rounded-lg bg-marine-700 hover:bg-marine-800 text-white disabled:opacity-40">
        {envoi ? "Enregistrement…" : "Contresigner"}
      </button>
    </form>
  );
}

// -------------------------------------------------------------- Modèles
function Modeles() {
  const [modeles, setModeles] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [edition, setEdition] = useState(null); // objet modèle en cours d'édition, ou {} pour un nouveau

  function recharger() {
    api.listContratsModeles().then(setModeles).catch((e) => setErreur(e.message));
  }

  useEffect(recharger, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Variables disponibles dans le corps : écrire <code className="font-mono">{"{{nom_variable}}"}</code>. <code className="font-mono">nom_signataire</code>, <code className="font-mono">email_signataire</code>, <code className="font-mono">telephone_signataire</code> et <code className="font-mono">date_contrat</code> sont remplies automatiquement.
        </p>
        <button type="button" onClick={() => setEdition({})} className="px-4 py-2 text-sm font-semibold rounded-lg bg-marine-700 hover:bg-marine-800 text-white">
          + Nouveau modèle
        </button>
      </div>

      {erreur && <p className="text-sm text-red-600 dark:text-red-400">{erreur}</p>}

      {edition && (
        <EditionModele
          modele={edition}
          onFermer={() => setEdition(null)}
          onEnregistre={() => {
            setEdition(null);
            recharger();
          }}
        />
      )}

      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm divide-y divide-slate-100 dark:divide-slate-700/50">
        {modeles === null ? (
          <p className="p-4 text-sm text-slate-500 dark:text-slate-400">Chargement…</p>
        ) : modeles.length === 0 ? (
          <p className="p-4 text-sm text-slate-500 dark:text-slate-400">Aucun modèle pour l'instant.</p>
        ) : (
          modeles
            .slice()
            .sort((a, b) => a.ordre - b.ordre)
            .map((m) => (
              <div key={m.code} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-100">
                    {m.titre} {!m.actif && <span className="text-xs text-slate-400">(inactif)</span>}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{m.code} — {m.description || "sans description"}</div>
                </div>
                <button type="button" onClick={() => setEdition(m)} className="text-xs font-semibold text-marine-600 dark:text-marine-300 hover:underline shrink-0">
                  Modifier
                </button>
              </div>
            ))
        )}
      </div>
    </div>
  );
}

function EditionModele({ modele, onFermer, onEnregistre }) {
  const [code, setCode] = useState(modele.code || "");
  const [titre, setTitre] = useState(modele.titre || "");
  const [description, setDescription] = useState(modele.description || "");
  const [corps, setCorps] = useState(modele.corps || "");
  const [actif, setActif] = useState(modele.actif !== undefined ? modele.actif : true);
  const [enregistrement, setEnregistrement] = useState(false);
  const [erreur, setErreur] = useState(null);

  const estNouveau = !modele.code;

  async function soumettre(ev) {
    ev.preventDefault();
    setEnregistrement(true);
    setErreur(null);
    try {
      await api.sauvegarderContratModele(code.trim(), { titre: titre.trim(), description: description.trim(), corps, actif });
      onEnregistre();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnregistrement(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100">{estNouveau ? "Nouveau modèle" : `Modifier — ${modele.titre}`}</h2>
        <button type="button" onClick={onFermer} className="text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">✕ Fermer</button>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium mb-1">Code technique (lettres minuscules, chiffres, _)</label>
          <input value={code} onChange={(e) => setCode(e.target.value)} disabled={!estNouveau} required className={champ} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Titre</label>
          <input value={titre} onChange={(e) => setTitre(e.target.value)} required className={champ} />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Description (usage interne)</label>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className={champ} />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Corps du contrat</label>
        <textarea value={corps} onChange={(e) => setCorps(e.target.value)} rows={14} required className={`${champ} font-mono`} />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={actif} onChange={(e) => setActif(e.target.checked)} />
        Actif (utilisable pour créer de nouveaux contrats)
      </label>

      {erreur && <p className="text-sm text-red-600 dark:text-red-400">{erreur}</p>}
      <button type="submit" disabled={enregistrement} className="px-4 py-2 text-sm font-semibold rounded-lg bg-marine-700 hover:bg-marine-800 text-white disabled:opacity-40">
        {enregistrement ? "Enregistrement…" : "Enregistrer"}
      </button>
    </form>
  );
}
