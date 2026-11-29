// Stellarr connection. A Stellarr instance (and `stellarr dev`) serves its SDK
// to the activity at /_stellarr/sdk/v1.js; the npm package only provides the
// types and the development CLI, so Pyre still ships without a runtime
// dependency. Outside a Stellarr frame Pyre runs solo and never asks for it.
                                                               

                                                        

const SDK_PATH = '/_stellarr/sdk/v1.js';

/** True when Pyre is framed, the only way Stellarr ever opens an activity. */
export function framed() {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

/**
 * Connect to the surrounding Stellarr session, or resolve to null when Pyre
 * runs on its own (local dev server, a plain static host) or the handshake
 * fails, so the chamber always stays playable solo.
 */
export async function joinStellarr(initialState                = {})                                  {
  if (!framed()) return null;
  try {
    const sdk                                 = await import(SDK_PATH);
    return await sdk.connect({ initialState });
  } catch (error) {
    console.warn('Pyre: no Stellarr session, playing solo.', error);
    return null;
  }
}
