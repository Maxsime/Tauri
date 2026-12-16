import type { ReactNode } from "react";

// Line icons drawn for Liseuse: 24×24 grid, 1.8 px stroke, round joins.
// One consistent set instead of emoji, so toolbars look the same everywhere.

const paths = {
  sidebar: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
    </>
  ),
  chevronLeft: <path d="M15 6l-6 6 6 6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  rotateLeft: (
    <>
      <path d="M4 5v5h5" />
      <path d="M4.6 14a8 8 0 1 0 1.9-7.3L4 10" />
    </>
  ),
  rotateRight: (
    <>
      <path d="M20 5v5h-5" />
      <path d="M19.4 14a8 8 0 1 1-1.9-7.3L20 10" />
    </>
  ),
  printer: (
    <>
      <path d="M7 9V3h10v6" />
      <rect x="3" y="9" width="18" height="8" rx="2" />
      <path d="M7 14h10v7H7z" />
    </>
  ),
  layout: (
    <>
      <rect x="3" y="4" width="8" height="16" rx="1.5" />
      <rect x="13" y="4" width="8" height="16" rx="1.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  redo: (
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
    </>
  ),
  save: (
    <>
      <path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
      <path d="M8 3v5h7V3M8 21v-7h8v7" />
    </>
  ),
  cursor: <path d="M5 3l14 7.5-6.2 1.7L10 19z" />,
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  pen: (
    <>
      <path d="M15.5 4.5l4 4L8 20H4v-4z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  marker: (
    <>
      <path d="M9 15l-3 3v2h5l2-2" />
      <path d="M8.5 14.5l7-11 4.5 4.5-11 7z" />
      <path d="M4 22h16" opacity="0.5" />
    </>
  ),
  highlight: (
    <>
      <rect
        x="3"
        y="8"
        width="18"
        height="9"
        rx="3"
        opacity="0.35"
        fill="currentColor"
        stroke="none"
      />
      <path d="M7 15l3-7h1l3 7M8.2 12.5h4.6M16.5 9v6" />
    </>
  ),
  underline: (
    <>
      <path d="M7 4v6a5 5 0 0 0 10 0V4" />
      <path d="M5 20h14" />
    </>
  ),
  strike: (
    <>
      <path d="M16 6.5C15 5 13.7 4.5 12 4.5c-2.5 0-4 1.3-4 3 0 1.3.8 2.2 2.4 2.8" />
      <path d="M4 12h16" />
      <path d="M8 17.5c1 1.4 2.4 2 4.2 2 2.6 0 4.3-1.3 4.3-3.2 0-.9-.3-1.6-.9-2.2" />
    </>
  ),
  squiggly: (
    <>
      <path d="M8 4v5a4 4 0 0 0 8 0V4" />
      <path d="M3 18c1.5-2 3-2 4.5 0s3 2 4.5 0 3-2 4.5 0 3 2 4.5 0" />
    </>
  ),
  square: <rect x="4" y="5" width="16" height="14" rx="1.5" />,
  ellipse: <ellipse cx="12" cy="12" rx="8.5" ry="6.5" />,
  line: <path d="M5 19L19 5" />,
  arrow: (
    <>
      <path d="M5 19L19 5" />
      <path d="M10 5h9v9" />
    </>
  ),
  note: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7l-5 4v-4H6a2 2 0 0 1-2-2z" />
      <path d="M8 8h8M8 12h5" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="9" cy="9.5" r="1.8" />
      <path d="M21 16l-5.5-5.5L6 20" />
    </>
  ),
  signature: (
    <>
      <path d="M3 17c3-1 4.5-9 7-9 2 0-1 8 1 8 1.5 0 2-3 3.5-3s1 2.5 2.5 2.5c1 0 2-1 2.5-1.5" />
      <path d="M3 21h18" opacity="0.5" />
    </>
  ),
  redact: (
    <>
      <rect x="3" y="9" width="18" height="6" rx="1" fill="currentColor" />
      <path d="M5 5h9M5 19h12" opacity="0.5" />
    </>
  ),
  redactApply: (
    <>
      <rect x="3" y="5" width="13" height="5" rx="1" fill="currentColor" />
      <path d="M12 16l3 3 6-7" />
      <path d="M3 15h5" opacity="0.5" />
    </>
  ),
  retouch: (
    <>
      <path d="M4 20l9.5-9.5M15 4l1 2.5L18.5 7.5 16 8.5 15 11l-1-2.5L11.5 7.5 14 6.5z" />
      <path d="M19 13l.6 1.4 1.4.6-1.4.6L19 17l-.6-1.4L17 15l1.4-.6z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5l1.6 2.3 2.7-.7.7 2.7 2.6 1-.9 2.6 1.8 2.1-2 1.9.5 2.7-2.7.6-1 2.6-2.6-.9L12 21.5l-1.6-2.3-2.7.7-.7-2.7-2.6-1 .9-2.6L3.5 11.5l2-1.9L5 6.9l2.7-.6 1-2.6 2.6.9z" />
    </>
  ),
  folderOpen: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1" />
      <path d="M3 7v11a1 1 0 0 0 1 1h13.5a1.5 1.5 0 0 0 1.4-1l2.1-6.2a1 1 0 0 0-1-1.3H8a1.5 1.5 0 0 0-1.4 1L3 19" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16z" />
      <path d="M13 7l4 4" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  exportFile: (
    <>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <path d="M14 3v6h6M12 18v-6M9 14.5l3-3 3 3" />
    </>
  ),
  toc: <path d="M4 6h16M4 12h11M4 18h14" />,
  pages: (
    <>
      <rect x="7" y="3" width="13" height="15" rx="2" />
      <path d="M4 7v12a2 2 0 0 0 2 2h10" />
    </>
  ),
  bookmark: <path d="M6 3h12v18l-6-4.5L6 21z" />,
  annotations: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14l-4-3H6a2 2 0 0 1-2-2z" />
      <path d="M8 8h8M8 11.5h6" />
    </>
  ),
  thumbnails: (
    <>
      <rect x="4" y="3" width="7" height="8" rx="1.5" />
      <rect x="13" y="3" width="7" height="8" rx="1.5" />
      <rect x="4" y="13" width="7" height="8" rx="1.5" />
      <rect x="13" y="13" width="7" height="8" rx="1.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  file: (
    <>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <path d="M14 3v6h6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
