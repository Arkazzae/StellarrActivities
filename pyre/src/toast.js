// Short notices at the bottom of the stage ("Usunięto…", "Zrzut zapisany…"),
// each with at most one action. They never cover the middle of the chamber.
import { icon } from './icons.js';

                                                           

let region                     = null;

export function toast(message        , options                                                            = {}) {
  region ??= document.getElementById('toasts');
  if (!region) return;
  const item = document.createElement('div');
  item.className = 'toast';
  item.setAttribute('role', 'status');
  if (options.icon) item.insertAdjacentHTML('beforeend', icon(options.icon, 17));
  const text = document.createElement('span');
  text.textContent = message;
  item.append(text);
  const close = () => {
    item.classList.add('leaving');
    setTimeout(() => item.remove(), 180);
  };
  if (options.action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = options.action.label;
    button.onclick = () => { close(); options.action .run(); };
    item.append(button);
  }
  region.append(item);
  // Keep at most three on screen; the oldest goes first.
  while (region.children.length > 3) region.firstElementChild .remove();
  setTimeout(close, options.timeout ?? 6000);
}
