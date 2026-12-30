import React from 'react';

const paths={
  tasks:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l2 2 5-5',
  projects:'M3 7V5h6l2 2h10v13H3z',
  plus:'M12 5v14M5 12h14',
  search:'M16 16l4 4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
  open:'M5 12h14m-6-6 6 6-6 6',
  edit:'M13.5 6.5l4 4M4 20l5-1 11-11a2.8 2.8 0 0 0-4-4L5 15z',
  close:'m6 6 12 12M18 6 6 18',
  logout:'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',
  menu:'M4 6h16M4 12h16M4 18h16',
  up:'m6 15 6-6 6 6',
  down:'m6 9 6 6 6-6',
  trash:'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',
  result:'M5 12l4 4L19 6',
  cancel:'M5 5l14 14m2-7a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  comment:'M4 5h16v12H9l-5 4zm4 5h8m-8 3h5',
  incident:'M12 3 2 20h20zM12 9v4m0 3h.01',
  upload:'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
  members:'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm3-4a4 4 0 0 1 0 8',
};

export function Icon({name}) {
  return <svg className="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}
