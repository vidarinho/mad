// Setup wizard rules (011). Pure: no DOM. main.js decides when to ask; views.js draws the steps.

export const WIZARD_STEPS = 2;

// The wizard is about the two lists only: with no players and no games there is nothing to score.
export const isSetupEmpty = (state) => state.participants.length === 0 && state.activities.length === 0;

// Statuses that mean the data on this phone is what the group has (or the app runs local-only).
// null (no reply yet) and 'offline' (cached data that may be old) never open the wizard.
const KNOWN = new Set(['synced', 'unsaved', 'local']);

// status: the sync status (null until the first reply from the server).
// open: the wizard is already open on this phone, so it stays open until Start or Skip setup.
// skipped: this phone chose Skip setup since the page was loaded.
export function shouldShowWizard({ state, status, open = false, skipped = false }) {
  if (open) return true;
  if (skipped) return false;
  return KNOWN.has(status) && isSetupEmpty(state);
}

// What stops Next (step 1) or Start (step 2): 'players' (none yet), 'games' (none yet) or null.
// Start needs both lists, so it can point back to step 1 if the players went away.
export function wizardBlocker(step, state) {
  if (state.participants.length === 0) return 'players';
  if (step === WIZARD_STEPS && state.activities.length === 0) return 'games';
  return null;
}
