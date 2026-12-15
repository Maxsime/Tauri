// All user-facing text lives here (CLAUDE.md: UI strings centralised, in French).
export const fr = {
  app: {
    name: "Liseuse",
    welcomeTitle: "Aucun document ouvert",
    welcomeHint: "Ouvre un fichier Markdown ou PDF avec Ctrl+O, ou glisse-le dans la fenêtre.",
    open: "Ouvrir…",
    recents: "Fichiers récents",
    noRecents: "Aucun fichier récent.",
    clearRecents: "Vider la liste",
    unsupported: (name: string) => `Format non pris en charge : ${name}`,
    loading: "Chargement…",
  },
  tabs: {
    close: "Fermer l'onglet",
    modified: "Modifié",
  },
  dialogs: {
    openTitle: "Ouvrir un document",
    filterAll: "Documents pris en charge",
    filterMarkdown: "Markdown",
    filterPdf: "PDF",
    unsavedTab: (name: string) =>
      `« ${name} » contient des modifications non enregistrées. Fermer quand même ?`,
    unsavedApp: (count: number) =>
      count === 1
        ? "Un document contient des modifications non enregistrées. Quitter quand même ?"
        : `${count} documents contiennent des modifications non enregistrées. Quitter quand même ?`,
    discard: "Fermer sans enregistrer",
    cancel: "Annuler",
    warning: "Attention",
    error: "Erreur",
    confirm: "Confirmer",
  },
  status: {
    markdown: "Markdown",
    pdf: "PDF",
    line: (n: number) => `Ligne ${n}`,
    page: (n: number, total: number) => `Page ${n} / ${total}`,
    zoom: (pct: number) => `${Math.round(pct)} %`,
    encoding: {
      utf8: "UTF-8",
      "utf8-bom": "UTF-8 avec BOM",
      "utf16-le": "UTF-16 LE",
      "utf16-be": "UTF-16 BE",
    } as Record<string, string>,
    lineEnding: { lf: "LF", crlf: "CRLF" } as Record<string, string>,
  },
  theme: {
    label: "Thème",
    system: "Système",
    light: "Clair",
    dark: "Sombre",
  },
  errors: {
    not_found: "Fichier introuvable.",
    permission_denied:
      "Accès refusé : le fichier est peut-être en lecture seule ou ouvert ailleurs.",
    io: "Erreur de lecture ou d'écriture sur le disque.",
    verify_failed: "La vérification après écriture a échoué : le fichier d'origine est intact.",
    invalid_request: "Requête invalide.",
    watch: "Impossible de surveiller les modifications de ce fichier.",
    session: "Impossible de lire ou d'écrire les préférences.",
    unknown: "Une erreur inattendue est survenue.",
    openFailed: (name: string) => `Impossible d'ouvrir « ${name} ».`,
    saveFailed: (name: string) => `Impossible d'enregistrer « ${name} ».`,
    sessionRestore: "La session précédente n'a pas pu être restaurée entièrement.",
  },
  toast: {
    dismiss: "Fermer",
    saved: (name: string) => `« ${name} » enregistré.`,
    reloaded: (name: string) => `« ${name} » a été modifié sur le disque et rechargé.`,
  },
} as const;
