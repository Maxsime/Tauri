import { useEffect, useState, type ReactNode } from "react";
import { useSettings, type Accent } from "../store/settings";
import { useToasts } from "../store/toasts";
import { fr } from "../strings/fr";
import { IconButton, Segmented, Slider } from "./ui";

type Section = "appearance" | "reading" | "pdf" | "annotations" | "security";

const ACCENTS: Array<{ key: Accent; hex: string }> = [
  { key: "blue", hex: "#2f6fde" },
  { key: "violet", hex: "#7451d8" },
  { key: "green", hex: "#1f8a5b" },
  { key: "amber", hex: "#b86e00" },
  { key: "rose", hex: "#c93a6b" },
  { key: "graphite", hex: "#4b5563" },
];

function Pref({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="pref">
      <div className="pref-text">
        <strong>{title}</strong>
        {hint && <span>{hint}</span>}
      </div>
      <div>{children}</div>
    </div>
  );
}

export function Preferences({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const [section, setSection] = useState<Section>("appearance");
  const p = fr.prefs;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const nav: Array<[Section, string]> = [
    ["appearance", p.sectionAppearance],
    ["reading", p.sectionReading],
    ["pdf", p.sectionPdf],
    ["annotations", p.sectionAnnotations],
    ["security", p.sectionSecurity],
  ];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal prefs" role="dialog" aria-modal="true" aria-label={p.title}>
        <div className="prefs-head">
          <h2>{p.title}</h2>
          <IconButton icon="close" label={p.close} onClick={onClose} />
        </div>
        <div className="prefs-body">
          <nav className="prefs-nav">
            {nav.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={section === key ? "on" : ""}
                onClick={() => setSection(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="prefs-section">
            {section === "appearance" && (
              <>
                <Pref title={p.theme} hint={p.themeHint}>
                  <Segmented
                    label={p.theme}
                    value={s.theme}
                    onChange={(theme) => s.update({ theme })}
                    options={[
                      { value: "system", label: fr.theme.system, icon: "monitor" },
                      { value: "light", label: fr.theme.light, icon: "sun" },
                      { value: "dark", label: fr.theme.dark, icon: "moon" },
                    ]}
                  />
                </Pref>
                <Pref title={p.accent} hint={p.accentHint}>
                  <div className="swatches" role="radiogroup" aria-label={p.accent}>
                    {ACCENTS.map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        role="radio"
                        aria-checked={s.accent === a.key}
                        className="swatch accent-dot"
                        style={{ "--swatch": a.hex } as React.CSSProperties}
                        title={p.accents[a.key]}
                        aria-label={p.accents[a.key]}
                        onClick={() => s.update({ accent: a.key })}
                      />
                    ))}
                  </div>
                </Pref>
                <Pref title={p.density} hint={p.densityHint}>
                  <Segmented
                    label={p.density}
                    value={s.density}
                    onChange={(density) => s.update({ density })}
                    options={[
                      { value: "comfortable", label: p.comfortable },
                      { value: "compact", label: p.compact },
                    ]}
                  />
                </Pref>
              </>
            )}
            {section === "reading" && (
              <>
                <Pref title={p.mdFont}>
                  <Segmented
                    label={p.mdFont}
                    value={s.mdFont}
                    onChange={(mdFont) => s.update({ mdFont })}
                    options={[
                      { value: "sans", label: p.sans },
                      { value: "serif", label: p.serif },
                    ]}
                  />
                </Pref>
                <Pref title={p.mdFontSize}>
                  <Slider
                    label={p.mdFontSize}
                    value={s.mdFontSize}
                    min={12}
                    max={24}
                    format={(v) => `${v} px`}
                    onChange={(mdFontSize) => s.update({ mdFontSize })}
                  />
                </Pref>
                <Pref title={p.mdLineHeight}>
                  <Slider
                    label={p.mdLineHeight}
                    value={s.mdLineHeight}
                    min={1.3}
                    max={2.2}
                    step={0.05}
                    format={(v) => v.toFixed(2)}
                    onChange={(mdLineHeight) => s.update({ mdLineHeight })}
                  />
                </Pref>
                <Pref title={p.readingWidth} hint={p.readingWidthHint}>
                  <Slider
                    label={p.readingWidth}
                    value={s.readingWidth}
                    min={50}
                    max={160}
                    step={5}
                    format={(v) => `${v}`}
                    onChange={(readingWidth) => s.update({ readingWidth })}
                  />
                </Pref>
                <Pref title={p.remoteImages} hint={p.remoteImagesHint}>
                  <input
                    type="checkbox"
                    aria-label={p.remoteImages}
                    checked={s.allowRemoteImages}
                    onChange={(e) => s.update({ allowRemoteImages: e.target.checked })}
                  />
                </Pref>
              </>
            )}
            {section === "pdf" && (
              <>
                <Pref title={p.pdfPagesInDark} hint={p.pdfPagesInDarkHint}>
                  <Segmented
                    label={p.pdfPagesInDark}
                    value={s.pdfPagesInDark}
                    onChange={(pdfPagesInDark) => s.update({ pdfPagesInDark })}
                    options={[
                      { value: "normal", label: p.pagesNormal },
                      { value: "dim", label: p.pagesDim },
                      { value: "invert", label: p.pagesInvert },
                    ]}
                  />
                </Pref>
                <Pref title={p.pdfScroll}>
                  <select
                    aria-label={p.pdfScroll}
                    value={s.pdfScrollMode}
                    onChange={(e) =>
                      s.update({ pdfScrollMode: e.target.value as typeof s.pdfScrollMode })
                    }
                  >
                    <option value="vertical">{fr.pdf.scrollVertical}</option>
                    <option value="wrapped">{fr.pdf.scrollWrapped}</option>
                    <option value="page">{fr.pdf.scrollPage}</option>
                  </select>
                </Pref>
                <Pref title={p.pdfSidebar}>
                  <input
                    type="checkbox"
                    aria-label={p.pdfSidebar}
                    checked={s.pdfSidebar}
                    onChange={(e) => s.update({ pdfSidebar: e.target.checked })}
                  />
                </Pref>
                <Pref title={p.pdfAnnotateBar}>
                  <input
                    type="checkbox"
                    aria-label={p.pdfAnnotateBar}
                    checked={s.pdfAnnotateBar}
                    onChange={(e) => s.update({ pdfAnnotateBar: e.target.checked })}
                  />
                </Pref>
              </>
            )}
            {section === "annotations" && (
              <>
                <Pref title={p.author} hint={p.authorHint}>
                  <input
                    type="text"
                    aria-label={p.author}
                    placeholder={p.authorPlaceholder}
                    value={s.annotationAuthor}
                    onChange={(e) => s.update({ annotationAuthor: e.target.value })}
                  />
                </Pref>
                <Pref title={p.highlightOpacity}>
                  <Slider
                    label={p.highlightOpacity}
                    value={Math.round(s.highlightOpacity * 100)}
                    min={10}
                    max={100}
                    step={5}
                    format={(v) => `${v} %`}
                    onChange={(v) => s.update({ highlightOpacity: v / 100 })}
                  />
                </Pref>
                <Pref title={p.highlightRounded} hint={p.highlightRoundedHint}>
                  <input
                    type="checkbox"
                    aria-label={p.highlightRounded}
                    checked={s.highlightRounded}
                    onChange={(e) => s.update({ highlightRounded: e.target.checked })}
                  />
                </Pref>
              </>
            )}
            {section === "security" && (
              <>
                <Pref title={p.confirmLinks} hint={p.confirmLinksHint}>
                  <input
                    type="checkbox"
                    aria-label={p.confirmLinks}
                    checked={s.confirmExternalLinks}
                    onChange={(e) => s.update({ confirmExternalLinks: e.target.checked })}
                  />
                </Pref>
                <Pref title={p.remoteImages} hint={p.remoteImagesHint}>
                  <input
                    type="checkbox"
                    aria-label={p.remoteImages}
                    checked={s.allowRemoteImages}
                    onChange={(e) => s.update({ allowRemoteImages: e.target.checked })}
                  />
                </Pref>
                <ul className="prefs-info">
                  {p.securityInfo.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
        <div className="prefs-foot">
          <button
            type="button"
            className="link muted"
            onClick={() => {
              s.reset();
              useToasts.getState().push({ kind: "info", text: p.resetDone });
            }}
          >
            {p.reset}
          </button>
          <button type="button" className="primary" onClick={onClose}>
            {p.close}
          </button>
        </div>
      </div>
    </div>
  );
}
