import type { ClientMessage, Player } from './protocol';
import { clothesFor, type Piece } from './clothes';
import { clothesIcons, shopArt } from './art';

/** What the shop needs to know about you, from each state. */
export type Shopper = Pick<Player, 'side' | 'coins' | 'clothes' | 'wearing'>;

export type Offer = { does: 'buy'; price: number; enough: boolean } | { does: 'wear' | 'take off' };

/** What the shop's button does for a piece: sell it, or once it is yours, put it on or
 * take it off. */
export function offer({ item, price }: Piece, { coins, clothes, wearing }: Shopper): Offer {
  if (!clothes.includes(item)) return { does: 'buy', price, enough: coins >= price };
  return { does: wearing === item ? 'take off' : 'wear' };
}

export const shopHtml = `
  <div class="shop" tabindex="-1" autofocus>
    <img class="shop-card" src="${shopArt}" alt="" draggable="false">
    <div class="shop-pieces" role="group" aria-label="Clothes"></div>
    <button type="button" class="shop-button"><span class="shop-coin" aria-hidden="true"></span><span class="shop-label"></span></button>
  </div>`;

/** The piece the shop opens on: the one worn, or else the first. */
export function openOn(pieces: Piece[], wearing: string | null): number {
  return Math.max(0, pieces.findIndex(({ item }) => item === wearing));
}

/** The pieces stand in rows of this many (style.css). */
const columns = 3;

/** Where the arrow keys (and WASD) go from piece `index` of `count`: round to the other
 * side at an edge. Undefined for any other key. */
export function moveTo(code: string, index: number, count: number): number | undefined {
  const by = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1, ArrowUp: -columns, KeyW: -columns, ArrowDown: columns, KeyS: columns }[code];
  return by === undefined ? undefined : (index + by + count) % count;
}

/** The clothes cart's screen: every piece it sells you, and a button to buy the
 * chosen one. */
export class ShopUI {
  private index: number;
  private requests = 0;
  /** The request the server hasn't answered: nothing else is asked for meanwhile. */
  private waiting?: string;
  private shopper: Shopper;
  private pieces: Piece[];
  private button: HTMLButtonElement;
  private tiles: HTMLButtonElement[];

  private send: (message: ClientMessage) => boolean;

  constructor(root: HTMLElement, shopper: Shopper, send: (message: ClientMessage) => boolean) {
    this.send = send;
    this.shopper = shopper;
    this.pieces = clothesFor[shopper.side];
    this.index = openOn(this.pieces, shopper.wearing);
    this.button = root.querySelector('.shop-button')!;
    this.tiles = this.pieces.map(({ item }, index) => {
      const tile = Object.assign(document.createElement('button'), { type: 'button', className: 'shop-piece' });
      tile.setAttribute('aria-label', item.replaceAll('-', ' '));
      const icon = document.createElement('span');
      icon.style.backgroundImage = `url('${clothesIcons[shopper.side]}')`;
      icon.style.backgroundSize = `${this.pieces.length * 100}% 100%`;
      icon.style.backgroundPosition = `${index / (this.pieces.length - 1) * 100}% 0`;
      tile.append(icon);
      tile.onclick = () => this.choose(index);
      return tile;
    });
    root.querySelector('.shop-pieces')!.append(...this.tiles);
    this.button.onclick = () => this.press();
    // A click leaves no focus behind: Enter is always the button's, unless tabbed away.
    root.addEventListener('mousedown', event => event.preventDefault());
    root.addEventListener('keydown', event => this.key(event));
    this.render();
  }

  /** You, from each state; `fresh` after reconnecting, when no answer is coming. */
  update(shopper: Shopper, fresh: boolean): void {
    const key = ({ coins, clothes, wearing }: Shopper) => [coins, clothes, wearing].join('|');
    const had = this.shopper;
    this.shopper = shopper;
    if (fresh || [had.clothes, had.wearing].join('|') !== [shopper.clothes, shopper.wearing].join('|')) this.waiting = undefined;
    if (fresh || key(had) !== key(shopper)) this.render();
  }

  /** Whether the server's refusal of `requestId` is ours. */
  refused(requestId: string): boolean {
    return requestId === this.waiting;
  }

  private get piece(): Piece { return this.pieces[this.index]; }

  private choose(index: number): void {
    this.index = index;
    this.render();
  }

  private key(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const next = moveTo(event.code, this.index, this.pieces.length);
    if (next !== undefined) this.choose(next);
    // On one of the buttons, Enter presses that one by itself.
    else if (event.code === 'Enter' && !event.repeat && !(event.target instanceof HTMLButtonElement)) this.press();
    else return;
    event.preventDefault();
  }

  private press(): void {
    const { item } = this.piece;
    const now = offer(this.piece, this.shopper);
    if (this.waiting || (now.does === 'buy' && !now.enough)) return;
    const requestId = `shop-${++this.requests}`;
    const sent = this.send(now.does === 'buy'
      ? { type: 'buy', item, requestId }
      : { type: 'wear', item, on: now.does === 'wear', requestId });
    if (sent) this.waiting = requestId;
  }

  private render(): void {
    const now = offer(this.piece, this.shopper);
    const buying = now.does === 'buy';
    const label = buying ? String(now.price) : now.does === 'wear' ? 'Wear' : 'Take off';
    const name = this.piece.item.replaceAll('-', ' ');
    this.button.querySelector('.shop-label')!.textContent = label;
    this.button.querySelector<HTMLElement>('.shop-coin')!.hidden = !buying;
    this.button.setAttribute('aria-label', buying ? `Buy ${name} for ${now.price} tintili` : `${label} ${name}`);
    this.tiles.forEach((tile, index) => tile.setAttribute('aria-pressed', String(index === this.index)));
    this.button.disabled = buying && !now.enough;
  }
}
