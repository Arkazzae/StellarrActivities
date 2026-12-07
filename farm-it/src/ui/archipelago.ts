import type { ArchipelagoSnapshot, ArchipelagoView, FarmActions, IslandSnapshot } from './types.ts';
import { el } from './dom.ts';
import { farmIcon, ITEM_LABELS_PL, RESOURCE_ICONS } from './icons.ts';

function islandStatus(island: IslandSnapshot): string {
  if (!island.connected) return 'poza kanałem';
  if (island.mode === null) return 'wchodzi';
  if (island.mode === 'menu') return 'w menu';
  const where = island.mode === 'sandbox' ? 'piaskownica' : 'kampania';
  return island.running ? `${where}, skrypt pracuje` : where;
}

function islandSize(island: IslandSnapshot): string {
  return island.mode === 'campaign' || island.mode === 'sandbox' ? `${island.size}×${island.size}` : '';
}

function islandRow(island: IslandSnapshot, action: HTMLElement | null): HTMLLIElement {
  const row = el('li', {
    className: 'farm-isles__island',
    attrs: { 'data-me': String(island.me), 'data-away': String(!island.connected) },
  }, [
    el('span', { className: 'farm-isles__name', text: island.me ? `${island.name} (ty)` : island.name }),
    el('span', { className: 'farm-isles__size', text: islandSize(island) }),
    el('span', { className: 'farm-isles__status', text: islandStatus(island) }),
  ]) as HTMLLIElement;
  if (action) row.append(action);
  return row;
}

/** The menu's view of the channel: who is here, on which island, and how the order stands. */
export function renderArchipelagoSummary(container: HTMLElement, snapshot: ArchipelagoSnapshot): void {
  const list = el('ul', { className: 'farm-isles__list' });
  for (const island of snapshot.islands) list.append(islandRow(island, null));
  const order = snapshot.order;
  const orderLine = !snapshot.ordersOpen && !order
    ? 'Wspólne zlecenia ruszają, gdy w kampanii są co najmniej dwie osoby z kanału.'
    : order
      ? `Zlecenie ${order.n}: ${Math.round(order.progress * 100)}% dostarczone.`
      : 'Zaraz pojawi się zlecenie.';
  container.replaceChildren(el('section', { className: 'farm-isles farm-isles--menu', attrs: { 'aria-label': 'Archipelag na kanale' } }, [
    el('h2', { className: 'farm-isles__heading', text: 'Archipelag na kanale' }),
    list,
    el('p', { className: 'farm-isles__note', text: orderLine }),
  ]));
}

/** The in-game panel: islands to visit, the shared order with deliveries, and who is watching. */
export function createArchipelagoPanel(root: HTMLElement, actions: FarmActions): ArchipelagoView {
  const panel = el('section', {
    className: 'farm-isles farm-isles--panel',
    id: 'farm-archipelago',
    attrs: { 'aria-label': 'Archipelag' },
  });
  const header = el('header', { className: 'farm-isles__header' }, [
    el('h2', { className: 'farm-isles__heading', text: 'Archipelag' }),
    el('button', {
      type: 'button',
      className: 'farm-isles__close',
      attrs: { 'aria-label': 'Zamknij archipelag', title: 'Zamknij (A)' },
      listeners: { click: () => actions.setArchipelagoOpen(false) },
    }, [farmIcon('close', 18)]),
  ]);
  const islands = el('ul', { className: 'farm-isles__list' });
  const order = el('div', { className: 'farm-isles__order' });
  const watchers = el('p', { className: 'farm-isles__note' });
  panel.append(header, islands, order, watchers);
  root.append(panel);

  let lastKey = '';

  return {
    root: panel,
    render(snap: ArchipelagoSnapshot) {
      // Rebuild only when something visible changed; the controller renders at up to 8 Hz.
      const key = JSON.stringify([snap.islands, snap.order, snap.ordersOpen, snap.canGive, snap.visitors, snap.completed]);
      if (key === lastKey) return;
      lastKey = key;

      islands.replaceChildren(...snap.islands.map(island => {
        const visitable = !island.me && island.connected && (island.mode === 'campaign' || island.mode === 'sandbox');
        const action = island.me ? null : island.visiting
          ? el('button', { type: 'button', className: 'farm-isles__visit', text: 'Wróć', listeners: { click: () => actions.returnHome() } })
          : el('button', {
            type: 'button',
            className: 'farm-isles__visit',
            text: 'Odwiedź',
            attrs: visitable ? {} : { disabled: '', title: 'Ta wyspa jest teraz zamknięta' },
            listeners: { click: () => actions.visitIsland(island.id) },
          });
        return islandRow(island, action);
      }));

      const current = snap.order;
      if (!current) {
        order.replaceChildren(el('p', {
          className: 'farm-isles__note',
          text: snap.ordersOpen
            ? 'Zaraz pojawi się zlecenie.'
            : 'Wspólne zlecenia ruszają, gdy w kampanii są co najmniej dwie osoby z kanału.',
        }));
      } else {
        const lines = el('ul', { className: 'farm-isles__lines' });
        for (const line of current.lines) {
          const label = ITEM_LABELS_PL[line.item];
          const done = line.got >= line.need;
          const give = el('button', {
            type: 'button',
            className: 'farm-isles__give',
            text: done ? 'Komplet' : line.give > 0 ? `Dołóż ${line.give}` : 'Brak w magazynie',
            attrs: done || line.give === 0 ? { disabled: '' } : { 'aria-label': `Dołóż ${line.give} × ${label}` },
            listeners: { click: () => actions.deliverToOrder(line.item) },
          });
          const meter = el('span', { className: 'farm-isles__meter', attrs: { 'aria-hidden': 'true' } });
          meter.style.setProperty('--fill', String(Math.min(1, line.got / line.need)));
          lines.append(el('li', { className: 'farm-isles__line', attrs: { 'data-done': String(done) } }, [
            farmIcon(RESOURCE_ICONS[line.item], 18),
            el('span', { className: 'farm-isles__item', text: label }),
            el('span', { className: 'farm-isles__count', text: `${line.got}/${line.need}` }),
            give,
            meter,
            line.mine > 0 ? el('small', { className: 'farm-isles__mine', text: `od ciebie ${line.mine}` }) : el('small'),
          ]));
        }
        const head = el('div', { className: 'farm-isles__order-head' }, [
          el('h3', { text: `Zlecenie ${current.n}` }),
          el('span', { text: `${Math.round(current.progress * 100)}%` }),
        ]);
        const parts: HTMLElement[] = [head, lines, el('p', {
          className: 'farm-isles__note',
          text: snap.canGive
            ? 'Gdy zlecenie się zamknie, każdy, kto dołożył, dostaje swoje plony z powrotem i połowę więcej.'
            : 'Dostawy idą z kampanii. Z piaskownicy można tylko patrzeć.',
        })];
        if (current.canReroll) {
          parts.push(el('button', {
            type: 'button',
            className: 'farm-isles__reroll',
            text: 'Wylosuj inne zlecenie',
            listeners: { click: () => actions.rerollOrder() },
          }));
        }
        order.replaceChildren(...parts);
      }

      watchers.hidden = snap.visitors.length === 0;
      watchers.textContent = snap.visitors.length > 0 ? `Twoją wyspę oglądają teraz: ${snap.visitors.join(', ')}.` : '';
    },
    dispose() {
      panel.remove();
    },
  };
}
