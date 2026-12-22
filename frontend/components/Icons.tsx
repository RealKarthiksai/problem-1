import React from "react";

type IconProps = { size?: number; className?: string };

const svgBase = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className,
  "aria-hidden": true,
});

export const IconPlus = ({ size = 15, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconSearch = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const IconArrowUp = ({ size = 15, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M12 19V5M5 12l7-7 7 7" />
  </svg>
);

export const IconTrash = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
);

export const IconSun = ({ size = 15, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </svg>
);

export const IconMoon = ({ size = 15, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
  </svg>
);

export const IconMenu = ({ size = 16, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

export const IconX = ({ size = 15, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export const IconChevronDown = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const IconChevronRight = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);

export const IconFileText = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6M8 13h8M8 17h5" />
  </svg>
);

export const IconCopy = ({ size = 13, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const IconCheck = ({ size = 13, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const IconPanelLeft = ({ size = 16, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
  </svg>
);

export const IconChevronsUpDown = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="m7 9 5-5 5 5M7 15l5 5 5-5" />
  </svg>
);

export const IconHome = ({ size = 15, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <rect x="3" y="3" width="7" height="9" rx="1" />
    <rect x="14" y="3" width="7" height="5" rx="1" />
    <rect x="14" y="12" width="7" height="9" rx="1" />
    <rect x="3" y="16" width="7" height="5" rx="1" />
  </svg>
);

export const IconSquarePen = ({ size = 16, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z" />
  </svg>
);

export const IconLock = ({ size = 16, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export const IconEye = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const IconEyeOff = ({ size = 14, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M10.7 5.6A9.5 9.5 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.5 3.3M6.6 6.7C4.2 8.4 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.5 0 2.9-.4 4.1-1" />
    <path d="m3 3 18 18" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </svg>
);

export const IconExternalLink = ({ size = 12, className }: IconProps) => (
  <svg {...svgBase(size, className)}>
    <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </svg>
);
