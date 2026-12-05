// Tabler Icons, distributed by Iconify (MIT). See docs/licenses/tabler-icons.txt.
const paths = {
  "share": [
    "M13 4v4c-6.575 1.028 -9.02 6.788 -10 12c-.037 .206 5.384 -5.962 10 -6v4l8 -7l-8 -7"
  ],
  "stats": [
    "M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -6",
    "M15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -10",
    "M9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -14",
    "M4 20h14"
  ],
  "close": [
    "M18 6l-12 12",
    "M6 6l12 12"
  ],
  "back": [
    "M5 12l14 0",
    "M5 12l6 6",
    "M5 12l6 -6"
  ],
  "download": [
    "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2",
    "M7 11l5 5l5 -5",
    "M12 4l0 12"
  ]
} as const;
export function ResultIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {paths[name].map(d => <path key={d} d={d} />)}
    </svg>
  );
}
