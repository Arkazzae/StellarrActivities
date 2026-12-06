import { compareFarmScripts, type ScriptTrialRequest } from './scriptTrial.ts';

self.addEventListener('message', (event: MessageEvent<ScriptTrialRequest>) => {
  try {
    self.postMessage(compareFarmScripts(event.data));
  } catch {
    const error = 'Nie udało się przeprowadzić próby.';
    self.postMessage({ player: { error }, reference: { error } });
  }
});
