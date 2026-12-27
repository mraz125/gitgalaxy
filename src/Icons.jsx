import React from 'react'

const bookmark = 'M5 21.5V4a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 19 4v17.5l-7-4.3z'
const star = 'M12 2.2l3.1 6.3 7 1-5.1 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-4.9 7-1z'

const icons = {
  search: <><circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5" /></>,
  clock: <><circle cx="12" cy="12" r="9.5" /><path d="M12 6.5V12l4 2.2" /></>,
  bookmark: <path d={bookmark} />,
  bookmarkFilled: <path d={bookmark} fill="currentColor" />,
  github: (
    <path fill="currentColor" stroke="none" d="M12 1a11 11 0 0 0-3.48 21.44c.55.1.75-.24.75-.53v-2.1c-3.06.67-3.7-1.3-3.7-1.3-.5-1.28-1.22-1.62-1.22-1.62-1-.68.08-.67.08-.67 1.1.08 1.68 1.14 1.68 1.14.98 1.68 2.57 1.2 3.2.92.1-.7.38-1.2.7-1.47-2.44-.28-5-1.22-5-5.44 0-1.2.42-2.19 1.12-2.96-.11-.28-.49-1.4.11-2.92 0 0 .92-.3 3.03 1.13a10.4 10.4 0 0 1 5.5 0c2.09-1.43 3.02-1.13 3.02-1.13.6 1.52.22 2.64.1 2.92.7.77 1.12 1.76 1.12 2.96 0 4.23-2.57 5.15-5.02 5.42.4.34.75 1.01.75 2.04v3.08c0 .3.2.64.76.53A11 11 0 0 0 12 1Z" />
  ),
  tag: <><path d="M3 4v7l10 10 8-8L11 3H4a1 1 0 0 0-1 1Z"/><circle cx="8" cy="8" r="1.25"/></>,
  layers: <path d="m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5" />,
  code: <path d="m6.5 7-5 5 5 5M17.5 7l5 5-5 5M14.5 5l-5 14" />,
  star: <path d={star} />,
  starFilled: <path d={star} fill="currentColor" />,
  chevronDown: <path d="m5.5 9 6.5 6.5L18.5 9" />,
  chevronRight: <path d="m9 5.5 6.5 6.5L9 18.5" />,
  chevronLeft: <path d="M15 5.5 8.5 12l6.5 6.5" />,
  arrowLeft: <path d="M20 12H4m7-7-7 7 7 7" />,
  external: <path d="M5 19 19 5M7 5h12v12" />,
  link: <path d="m9.5 14.5 5-5M8 10l-3.4 3.4a4.25 4.25 0 0 0 6 6L14 16m-4-8 3.4-3.4a4.25 4.25 0 0 1 6 6L16 14" />,
  check: <path d="m4 12 5.3 5.3L20 6.6" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  reset: <path d="M3.5 4v5h5M3.8 9a8.5 8.5 0 1 1 .6 7" />,
  plus: <path d="M4 12h16M12 4v16" />,
  minus: <path d="M4 12h16" />,
  fit: <path d="M8 3H3v5m0-5 6 6m7-6h5v5m0-5-6 6M3 16v5h5m-5 0 6-6m12 1v5h-5m5 0-6-6" />,
  sort: <path d="M7 20V4M3.5 7.5 7 4l3.5 3.5M17 4v16m-3.5-3.5L17 20l3.5-3.5" />,
  mouse: <><rect x="5" y="2" width="14" height="20" rx="7" /><path d="M12 6v4" /></>,
  hand: (
    <path d="M7 12V5.5a1.75 1.75 0 0 1 3.5 0V10 3.75a1.75 1.75 0 0 1 3.5 0V10 5a1.75 1.75 0 0 1 3.5 0v6-3.5a1.75 1.75 0 0 1 3.5 0v6.75C21 19 18 22 13.5 22h-.8c-3.3 0-5.5-1.5-7.2-4.3l-3-5.1a1.8 1.8 0 0 1 3-2L7 12Z" />
  ),
  info: <><circle cx="12" cy="12" r="9.5" /><path d="M12 11v5.5M12 7.5h.01" /></>,
  alert: <path d="M10.3 4a2 2 0 0 1 3.4 0l8 14A2 2 0 0 1 20 21H4a2 2 0 0 1-1.7-3zM12 9v4.5M12 17h.01" />,
  refresh: <path d="M21 4v5h-5M3 20v-5h5M4 9a8.5 8.5 0 0 1 16.5 0M20 15a8.5 8.5 0 0 1-16.5 0" />,
  menu: <path d="M3 5.5h18M3 12h18M3 18.5h18" />,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2" /></>,
}

export function Icon({ name, size = 18, className }) {
  if (!Object.hasOwn(icons, name)) return null
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icons[name]}
    </svg>
  )
}

export function Logo({ size = 36, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="#2585ff" d="M17.6 5.1C10.7 5.7.7 13.3.7 18c0 4.5 10.1.7 15.8-4.1C10.7 17.4 3 20 3 17c0-3.3 8.1-10.8 14.6-11.9Z" />
      <circle cx="18.2" cy="12.5" r="1.9" fill="#2585ff" />
      <path fill="#fff" d="M20.5 2c.5 2.4.8 2.9 3.5 3.5-2.7.6-3 1.1-3.5 3.5-.5-2.4-.8-2.9-3.5-3.5 2.7-.6 3-1.1 3.5-3.5Z" />
    </svg>
  )
}
