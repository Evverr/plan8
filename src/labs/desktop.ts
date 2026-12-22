// UI routing only. The local server separately verifies the desktop session.
// A production build, embedded view or regular browser always uses the public route.
export function personalApp(){
  return import.meta.env?.DEV === true && typeof window!=='undefined' && window.top===window &&
    window.location.origin==='http://localhost:5188' &&
    (window as Window & {planDesktop?:{personal?:boolean}}).planDesktop?.personal===true;
}
