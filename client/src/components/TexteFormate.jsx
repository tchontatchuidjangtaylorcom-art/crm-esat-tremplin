// Affiche un commentaire comme dans WhatsApp : retours à la ligne conservés,
// *gras*, _italique_, ~barré~, et lignes « 1. … » alignées en liste
// numérotée (le texte qui passe à la ligne reste aligné après le numéro).
// Les liens http(s) sont rendus cliquables — un mail automatique (ex. lien
// de vérification/déchiffrement MailinBlack à cliquer, qu'on peut suivre
// depuis le webmail Zimbra) arrivait jusqu'ici en texte plat, lien compris,
// impossible à ouvrir depuis le CRM.

// Mise en forme d'une ligne : *gras*, _italique_, ~barré~ (délimiteurs
// collés au texte et en bordure de mot, comme dans WhatsApp — « 3 * 4 » et
// « jean_dupont_rh@… » restent tels quels).
const MOTIF =
  /((?<![\p{L}\p{N}])(?:\*[^\s*](?:[^*\n]*[^\s*])?\*|_[^\s_](?:[^_\n]*[^\s_])?_|~[^\s~](?:[^~\n]*[^\s~])?~)(?![\p{L}\p{N}]))/gu;

// Exclut `)` et `]` du corps du lien (sinon une parenthèse de fin de phrase
// contenant le lien, ex. « (voir https://exemple.fr) », serait avalée dedans).
const URL_MOTIF = /(https?:\/\/[^\s<>"'\]\)]+)/g;

function formaterSegment(segment, cle) {
  const morceaux = segment.split(MOTIF);
  return morceaux.map((m, i) => {
    if (i % 2 === 0) return m;
    const contenu = m.slice(1, -1);
    if (m[0] === "*") return <strong key={`${cle}-${i}`} className="font-semibold text-slate-800 dark:text-slate-100">{contenu}</strong>;
    if (m[0] === "_") return <em key={`${cle}-${i}`}>{contenu}</em>;
    return <s key={`${cle}-${i}`}>{contenu}</s>;
  });
}

function formaterLigne(ligne, cle) {
  const parts = ligne.split(URL_MOTIF);
  return parts.map((part, i) => {
    if (i % 2 === 0) return formaterSegment(part, `${cle}-${i}`);
    // Ponctuation de fin de phrase collée au lien (point, virgule…) : ne
    // fait pas partie de l'adresse, remise après le lien plutôt que perdue.
    const [, url, reste] = part.match(/^(.*?)([.,;:!?]*)$/s);
    return (
      <span key={`${cle}-u-${i}`}>
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 underline break-all">
          {url}
        </a>
        {reste}
      </span>
    );
  });
}

const LIGNE_NUMEROTEE = /^\s*(\d{1,3}[.)])\s+(.*)$/;

export default function TexteFormate({ texte, className = "" }) {
  const lignes = String(texte ?? "").split(/\r?\n/);
  return (
    <div className={`break-words ${className}`}>
      {lignes.map((ligne, i) => {
        const num = ligne.match(LIGNE_NUMEROTEE);
        if (num) {
          return (
            <div key={i} className="flex gap-2">
              <span className="shrink-0 min-w-[1.5rem] text-right tabular-nums">{num[1]}</span>
              <span className="min-w-0">{formaterLigne(num[2], i)}</span>
            </div>
          );
        }
        // Ligne vide : un petit espace, comme un saut de paragraphe.
        if (!ligne.trim()) return <div key={i} className="h-2" />;
        return <div key={i}>{formaterLigne(ligne, i)}</div>;
      })}
    </div>
  );
}
