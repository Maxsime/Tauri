import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

// Small shared controls: icon buttons, drop-down panels, segmented choices
// and colour swatches. Styles live in base.css.

export interface IconButtonProps {
  icon: IconName;
  label: string;
  onClick?: () => void;
  pressed?: boolean;
  disabled?: boolean;
  /** Visual emphasis for the main action (Save when there are changes). */
  primary?: boolean;
  /** Text next to the icon. */
  text?: string;
  /** Keep the text selection when clicked (markup tools). */
  keepSelection?: boolean;
  role?: "radio";
}

export function IconButton(p: IconButtonProps) {
  return (
    <button
      type="button"
      className={`icon-btn${p.pressed ? " pressed" : ""}${p.primary ? " primary" : ""}${p.text ? " with-text" : ""}`}
      title={p.label}
      aria-label={p.label}
      role={p.role}
      aria-checked={p.role === "radio" ? !!p.pressed : undefined}
      aria-pressed={p.role === "radio" || p.pressed === undefined ? undefined : p.pressed}
      disabled={p.disabled}
      onMouseDown={p.keepSelection ? (e) => e.preventDefault() : undefined}
      onClick={p.onClick}
    >
      <Icon name={p.icon} />
      {p.text && <span>{p.text}</span>}
    </button>
  );
}

/** A button that opens a floating panel; closes on outside click or Escape. */
export function Dropdown({
  icon,
  label,
  text,
  align = "left",
  children,
}: {
  icon: IconName;
  label: string;
  text?: string;
  align?: "left" | "right";
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <div className="dropdown" ref={root}>
      <button
        type="button"
        className={`icon-btn${open ? " pressed" : ""}${text ? " with-text" : ""}`}
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name={icon} />
        {text && <span>{text}</span>}
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <div className={`dropdown-panel align-${align}`} role="dialog" aria-label={label}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string; icon?: IconName }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? "on" : ""}
          onClick={() => onChange(o.value)}
          title={o.label}
        >
          {o.icon && <Icon name={o.icon} size={16} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Swatches({
  colors,
  value,
  onChange,
  label,
  customLabel,
}: {
  colors: Array<{ hex: string; name: string }>;
  value: string;
  onChange: (hex: string) => void;
  label: string;
  customLabel: string;
}) {
  const known = colors.some((c) => c.hex.toLowerCase() === value.toLowerCase());
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button
          key={c.hex}
          type="button"
          role="radio"
          aria-checked={c.hex.toLowerCase() === value.toLowerCase()}
          className="swatch"
          style={{ "--swatch": c.hex } as React.CSSProperties}
          title={c.name}
          aria-label={c.name}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(c.hex)}
        />
      ))}
      <label
        className={`swatch custom${known ? "" : " on"}`}
        title={customLabel}
        style={{ "--swatch": value } as React.CSSProperties}
      >
        <input
          type="color"
          aria-label={customLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

/** Labelled range input showing its value. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  format = (v) => String(v),
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="slider" title={label}>
      <span className="slider-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="slider-value">{format(value)}</span>
    </label>
  );
}
