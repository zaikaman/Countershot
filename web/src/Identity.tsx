import mark from './mark.svg';

const paths = {
  mail: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 7l9 6 9-6',
  key: 'M9.7 10A6 6 0 1 1 14 14.3L12.3 16H10v3H7v2H3v-4.3zM17 7h.1',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eyeOff: 'M3 3l18 18M10 5.2Q11 5 12 5c6.4 0 10 7 10 7s-.9 1.8-2.7 3.6M6 7C3.4 9 2 12 2 12s3.6 7 10 7q2.7 0 5-1.5M10 10a3 3 0 0 0 4 4',
  folder:'M3 5h7l2 3h9v11H3z',
  events: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2',
  menu: 'M3 6h18M3 12h18M3 18h18',
  discover: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-5-4-2.6 5.4L8 16l2.6-5.4L16 8Z',
  home: 'M3 10 12 3l9 7v10h-6v-7H9v7H3Z',
  library: 'M4 8h16v13H4zM6 5h12M9 2h6M10 12l4 2-4 2z',
  partner: 'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM2 20a6.5 6.5 0 0 1 13 0M16 5a3 3 0 0 1 0 6m1 3q5 .5 5 6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  exit: 'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
  copy: 'M8 8h12v13H8zM4 16V3h11',
  outgoing: 'M4 13v6h16v-6M12 15V3m-5 5 5-5 5 5',
  inbox: 'M3 13 6 5h12l3 8v6H3ZM3 13h5l1.5 3h5L16 13h5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-10-6v6l4 2',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5M12 7.5v.1',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4.5 21a7.5 7 0 0 1 15 0',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  reset: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  swap: 'M3 8h18l-4-4m4 12H3l4 4',
  frames: 'M3 6a2 2 0 0 1 2-2h5v16H5a2 2 0 0 1-2-2zM21 6a2 2 0 0 0-2-2h-5v16h5a2 2 0 0 0 2-2z',
  check: 'M4 12l5 5L20 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  play: 'M6 4v16l14-8Z',
  pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
  sound: 'M11 4 6 9H3v6h3l5 5ZM15 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M11 4 6 9H3v6h3l5 5ZM15 9l6 6m0-6-6 6',
  full: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 4v16M4 12h16',
  camera: 'M3 5h12v14H3zM15 10l6-4v12l-6-4',
  captions: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM10 9.5H8a2 2 0 0 0-2 2v1a2 2 0 0 0 2 2h2m8-5h-2a2 2 0 0 0-2 2v1a2 2 0 0 0 2 2h2',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      className="cs-icon"
      viewBox="0 0 24 24"
      fill={name === 'play' || name === 'pause' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Wordmark() {
  return (
    <p className="cs-wordmark">
      <img src={mark} width="46" height="38" alt="" />
      Countershot
    </p>
  );
}
