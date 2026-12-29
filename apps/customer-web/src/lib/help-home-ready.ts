export const HELP_HOME_READY = 'ecomdy:help-home-ready';

let homeReady = false;

export function markHelpHomeReady() {
  homeReady = true;
  window.dispatchEvent(new Event(HELP_HOME_READY));
}

export function isHelpHomeReady() {
  return homeReady;
}
