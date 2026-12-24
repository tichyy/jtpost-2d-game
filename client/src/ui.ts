import { stamps, type ClientMessage, type Postcard, type Side, type Stamp } from './protocol';
import type { Connection } from './connection';
import { ChatUI } from './chat-ui';
import { artPixels, paintBubble, tailHeight, tipInset } from './bubble-art';
import { CoinTally, changeText } from './coin-tally';
import { PhotoEditor } from './photo-editor';
import { PostcardOutbox } from './postcard-outbox';
import { ShopUI, shopHtml, type Shopper } from './shop-ui';
import { GalleryPaging } from './gallery-paging';
import { pinchedWidth, scrollAround } from './card-zoom';
import { lockedStampArt, postcardArt, stampArt } from './art';
import world from '../../world.json';
import { onInputModeChange, usingTouch } from './input-mode';

/** A date as it is written on the card, in the viewer's time zone: 26. 11. 2026. */
const postcardDate = (date: Date) => `${date.getDate()}. ${date.getMonth() + 1}. ${date.getFullYear()}`;
const postcardTime = (date: Date) => `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
/** How long a built world waits for the server to place us before showing anyway. */
const placeTimeout = 5000;

interface LibraryPages {
  previous?: () => boolean;
  next?: () => boolean;
  remove: (id: number, index: number) => boolean;
}

/** A change in tintili: the coin turns (two turns, style.css), and as it stops the
    number takes the change in; after this rest the change fades away. */
const COIN_REST_MS = 300;
/** The two turns, timed here only where reduced motion leaves the coin still. */
const COIN_SPIN_MS = 1440;
/** A notice anchored at this height is just over the head of a player standing there. */
export const overHead = 28;
/** How long an error in the postcard form shows before it fades away. */
const FORM_ERROR_MS = 4000;

export class UI {
  readonly gameplay: HTMLElement;
  readonly chat: ChatUI;
  private panel = document.createElement('dialog');
  private hint: HTMLButtonElement;
  private galleryButton: HTMLButtonElement;
  private dropButton: HTMLButtonElement;
  private dropTimer?: number;
  private notice: HTMLElement;
  /** The tintili counter, in the top corner on your own side. */
  private coins: HTMLElement;
  private coinTally = new CoinTally();
  private coinRest?: number;
  private formErrorTimer?: number;
  /** A change is showing and not yet in the number. */
  private coinChanging = false;
  private toastTimer?: number;
  private toastAnimation?: Animation;
  private noticeWorldPosition?: () => { x: number; y: number };
  /** Horizontal shift that kept the message on screen when it appeared, in CSS pixels. */
  private noticeShift?: number;
  private noticeLift?: number;
  private events = new EventTarget();
  private outbox: PostcardOutbox;
  private photo?: PhotoEditor;
  private side?: Side;
  private updateCompose?: () => void;
  private ownStamps: Stamp[] = [];
  private shop?: ShopUI;
  private shopper?: Shopper;
  private caretCleanup?: () => void;
  private scaleCleanup?: () => void;
  /** Rescale the text side now, not after the next layout, once the card's width is set. */
  private rescaleText?: () => void;
  private zoomCleanup?: () => void;
  private measureContext?: CanvasRenderingContext2D;
  private readonly paging = new GalleryPaging();
  private galleryFront = true;
  private libraryReader?: (cards: Postcard[], start: number, pages: LibraryPages) => void;
  /** The loading screen stays until the world is built and we know our place in it. */
  private worldBuilt = false;
  private worldPlaced = false;
  private worldShown = false;
  /** The loading screen is over the world, back from it or not yet gone. */
  private covered = true;
  /** The loading screen is waiting for its button (away): the world stays behind it. */
  private waitingForPlay = false;
  /** The loading screen's way out, once it has started: called off if we go away. */
  private revealTimers: number[] = [];
  /** Keeps the away bubble the size of its text, which changes with --font-pixel. */
  private sayResize?: ResizeObserver;
  // The open compose dialog is locked while its postcard waits for the server.
  private get submitting(): boolean {
    return this.panel.open && this.panel.dataset.kind === 'compose' && this.outbox.waiting;
  }

  private readonly send: (message: ClientMessage) => boolean;
  private readonly requestInteraction: (type?: 'interact' | 'gallery') => void;
  private readonly connection: Connection;

  constructor(
    send: (message: ClientMessage) => boolean,
    requestInteraction: (type?: 'interact' | 'gallery') => void,
    connection: Connection,
  ) {
    this.send = send;
    this.requestInteraction = requestInteraction;
    this.connection = connection;
    this.outbox = new PostcardOutbox(send);
    const root = document.querySelector<HTMLElement>('#interface')!;
    root.innerHTML = `
      <div id="notice" role="status" aria-live="polite"></div>
      <div id="coins" class="coins" role="status" popover="manual">
        <span class="coin-art" aria-hidden="true"></span>
        <span class="coin-amount"><span class="coin-count">0</span><span class="coin-change" hidden></span></span>
      </div>
      <div id="gameplay">
        <div class="bottom">
          <button id="interact" class="interaction" hidden></button>
          <button id="gallery" class="interaction" hidden>Received postcards</button>
          <button id="drop" class="interaction" hidden></button>
        </div>
        <div class="touch-controls" aria-label="Movement controls">
          <div class="movement-controls">
            <button type="button" data-control="left" aria-label="Walk left">
              <span class="control-art" aria-hidden="true"></span>
            </button>
            <button type="button" data-control="right" aria-label="Walk right">
              <span class="control-art" aria-hidden="true"></span>
            </button>
          </div>
          <button type="button" id="chat-button" class="interaction">chat</button>
          <button type="button" data-control="jump" aria-label="Jump">
            <span class="control-art" aria-hidden="true"></span>
          </button>
        </div>
      </div>`;
    this.gameplay = root.querySelector('#gameplay')!;
    this.hint = root.querySelector('#interact')!;
    this.galleryButton = root.querySelector('#gallery')!;
    this.dropButton = root.querySelector('#drop')!;
    this.notice = root.querySelector('#notice')!;
    this.coins = root.querySelector('#coins')!;
    this.coins.querySelector('.coin-art')!.addEventListener('animationend', event => {
      if ((event as AnimationEvent).animationName === 'coin-spin') this.coinStopped();
    });
    const change = this.coins.querySelector<HTMLElement>('.coin-change')!;
    change.addEventListener('animationend', event => {
      if (event.animationName !== 'coin-change-out') return;
      change.hidden = true;
      delete change.dataset.leaving;
    });
    this.setCoins(0, true);
    this.chat = new ChatUI(document.getElementById('game')!, send, () => this.events.dispatchEvent(new Event('capturechange')), usingTouch);
    root.append(this.panel);
    // A click leaves no focus on a button: the next key, to walk, would outline it.
    this.gameplay.addEventListener('mousedown', event => event.preventDefault());
    const chatButton = root.querySelector<HTMLButtonElement>('#chat-button')!;
    // Keep the chat field focused through the tap, so the button can close it too.
    chatButton.addEventListener('pointerdown', event => event.preventDefault());
    chatButton.onclick = () => this.chat.toggle();
    // The game canvas takes no focus, so tapping it wouldn't end typing by itself.
    document.getElementById('game')?.addEventListener('pointerdown', () => this.chat.close());
    this.hint.onclick = () => this.interact();
    // Played by touch, there are no keyboard shortcuts to show.
    const label = () => {
      this.galleryButton.textContent = usingTouch() ? 'Received postcards' : 'F Received postcards';
      this.dropButton.textContent = usingTouch() ? 'Hold to drop postcard' : 'Hold Q to drop postcard';
    };
    label();
    onInputModeChange(label);
    this.galleryButton.onclick = () => this.openLibrary();
    this.dropButton.addEventListener('pointerdown', event => {
      if (event.button === 0) this.holdDrop(true);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
      this.dropButton.addEventListener(type, () => this.holdDrop(false));
    }
    this.panel.addEventListener('close', () => {
      if (this.panel.open) return;
      this.releasePanel();
      this.syncGameplay();
    });
    this.panel.addEventListener('cancel', event => {
      if (this.submitting) event.preventDefault();
    });
    this.panel.addEventListener('click', event => {
      if (event.target === this.panel && !this.submitting) {
        this.panel.close();
      }
    });
  }

  /** A dialog is open: the game behind it is hidden. */
  get blocked(): boolean { return this.panel.open; }

  /** The keyboard (or the screen) belongs to a dialog or the chat, not the game. */
  get captured(): boolean { return this.panel.open || this.chat.open || this.covered; }

  /**
   * The world is built. It shows once the server has also placed us in it (or asked
   * where home is): shown any earlier, the camera would start at the world's left edge
   * and jump to our home when the server answers. If the server doesn't answer, the
   * world shows anyway after a while, at our home, while the connection keeps trying.
   */
  worldReady(): void {
    this.worldBuilt = true;
    setTimeout(() => this.placed(), placeTimeout);
    this.revealWorld();
  }

  /** We know where we are: the server welcomed us. */
  private placed(): void {
    this.worldPlaced = true;
    this.revealWorld();
  }

  /** Show the world and its controls together, once both it and our place are ready. */
  private revealWorld(): void {
    if (!this.worldBuilt || !this.worldPlaced || this.worldShown || this.waitingForPlay) return;
    this.worldShown = true;
    const loader = document.getElementById('loader');
    const show = () => {
      delete document.body.dataset.loading;
      this.cover(false);
    };
    if (!loader) { show(); return; }
    // The dog greets every visit, even a cached one. Its toy is thrown in, and two
    // strides later the dog leaps to catch it (index.html times the flight). The
    // leap comes at least three strides after the dog starts running, and always at
    // the end of a stride so the run and jump frames join up.
    const run = loader.querySelector('.dog')?.getAnimations()[0];
    const stride = Number(run?.effect?.getTiming().duration) || 0;
    const played = Number(run?.currentTime) || 0;
    const lead = 2 * stride;
    const leap = stride ? Math.ceil(Math.max(3 * stride, played + lead) / stride - 1e-6) * stride : 0;
    this.revealTimers.push(window.setTimeout(() => {
      loader.dataset.leaving = '';
      // Kept, hidden, for coming back to (away).
      const gone = (event: AnimationEvent) => {
        if (event.target !== loader || event.animationName !== 'loader-out') return;
        loader.removeEventListener('animationend', gone);
        loader.hidden = true;
        delete loader.dataset.leaving;
      };
      loader.addEventListener('animationend', gone);
      // The world fades in once the dog has caught its toy, at the top of its leap.
      if (stride) this.revealTimers.push(window.setTimeout(show, lead + 250));
      else show();
    }, Math.max(0, leap - lead - played)));
  }

  /**
   * Leave the world for the loading screen: it fades in over it, and the dog sits
   * there saying `text`, beside a button saying `button`. Pressed, the dog runs as
   * when loading, `play` reconnects, and once we are back in the world the dog
   * catches its toy and the world fades in, as on the first visit.
   */
  away(text: string, button: string, play: () => void): void {
    const loader = document.getElementById('loader');
    if (!loader) return;
    if (this.panel.open) this.panel.close();
    this.chat.close();
    if (this.coins.matches(':popover-open')) this.coins.hidePopover();
    this.worldPlaced = this.worldShown = false;
    // Still loading, the world may have been on its way in (placeTimeout): not now.
    this.waitingForPlay = true;
    for (const timer of this.revealTimers.splice(0)) clearTimeout(timer);
    this.cover(true);
    loader.querySelectorAll('.say, .play').forEach(element => element.remove());
    loader.hidden = false;
    delete loader.dataset.leaving;
    // The leaving animation may have started: the toy goes back out of its mouth.
    loader.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
    loader.dataset.returning = '';
    loader.dataset.away = '';
    loader.setAttribute('aria-label', text);
    // A button to press: the pointer shows again (it is hidden while loading).
    delete document.body.dataset.loading;

    const say = Object.assign(document.createElement('div'), { className: 'say' });
    const art = document.createElement('canvas');
    say.append(art, Object.assign(document.createElement('span'), { textContent: text }));
    const press = Object.assign(document.createElement('button'), {
      type: 'button', className: 'play', textContent: button,
    });
    loader.querySelector('.stage')!.append(say);
    loader.append(press);

    // The loader draws the dog at 4 CSS pixels to its art pixel; the bubble's art
    // pixels are the same, its tail's tip just over the sitting dog's head.
    const artPixel = 4;
    const head = { x: 22.5 * artPixel, y: 15 * artPixel };
    // Painted again whenever its text changes size: opened while the game is still
    // loading, the letters grow once the game sets their size.
    const paint = () => {
      const ratio = devicePixelRatio;
      const unit = Math.round(artPixel * ratio);
      const width = say.offsetWidth, height = say.offsetHeight;
      const deviceWidth = Math.round(width * ratio);
      paintBubble(art, deviceWidth, Math.round(height * ratio), unit, 'left');
      art.style.width = `${art.width / ratio}px`;
      art.style.height = `${art.height / ratio}px`;
      say.style.left = `${head.x - tipInset(artPixels(deviceWidth, unit)) * unit / ratio}px`;
      say.style.top = `${head.y - tailHeight * artPixel - height}px`;
    };
    paint();
    this.sayResize?.disconnect();
    this.sayResize = new ResizeObserver(paint);
    this.sayResize.observe(say);

    press.onclick = () => {
      this.sayResize?.disconnect();
      this.waitingForPlay = false;
      say.remove();
      press.remove();
      // Faded in by now; left on, its animation would stand in for the leaving one.
      delete loader.dataset.away;
      delete loader.dataset.returning;
      loader.setAttribute('aria-label', 'Loading');
      document.body.dataset.loading = '';
      play();
    };
  }

  /** The loading screen comes over the world, or goes: the game takes no keys under it. */
  private cover(covered: boolean): void {
    if (this.covered === covered) return;
    this.covered = covered;
    this.events.dispatchEvent(new Event('capturechange'));
  }

  /** Called when a dialog or the chat opens or closes (see `captured`). */
  onCaptureChange(listener: () => void): () => void {
    this.events.addEventListener('capturechange', listener);
    return () => this.events.removeEventListener('capturechange', listener);
  }

  private syncGameplay(): void {
    if (this.blocked) this.chat.close();
    this.gameplay.hidden = this.blocked;
    this.events.dispatchEvent(new Event('capturechange'));
  }

  // Called every frame: only touch the page when something changed, or the browser
  // works out its styles again each frame.
  /** What the interact key would do here ('' for nothing): the key is named only
   * for a keyboard. */
  setHint(text: string): void {
    const label = usingTouch() || !text ? text : `E ${text}`;
    if (this.hint.hidden !== !text) this.hint.hidden = !text;
    if (this.hint.textContent !== label) this.hint.textContent = label;
  }

  setGalleryAvailable(available: boolean): void {
    if (this.galleryButton.hidden !== !available) this.galleryButton.hidden = !available;
  }

  setDropAvailable(available: boolean): void {
    if (available === !this.dropButton.hidden) return;
    this.dropButton.hidden = !available;
    if (!available) this.holdDrop(false);
  }

  get noticeAnchor(): { x: number; y: number } | undefined {
    return this.notice.textContent ? this.noticeWorldPosition?.() : undefined;
  }

  positionNotice(x: number, y: number): void {
    const bounds = this.notice.parentElement!.getBoundingClientRect();
    const halfWidth = this.notice.offsetWidth / 2;
    const height = this.notice.offsetHeight;
    const left = x - bounds.left;
    // Fit the message on screen where it appears, then keep that shift so it stays
    // with its object and slides off with it as the player walks away.
    this.noticeShift ??= Math.max(halfWidth + 16, Math.min(bounds.width - halfWidth - 16, left)) - left;
    this.notice.style.left = `${left + this.noticeShift}px`;
    this.noticeLift ??= this.liftOverChat(y - height, y);
    const top = y - this.noticeLift - bounds.top;
    this.notice.style.top = `${Math.max(height + 16, Math.min(bounds.height - 16, top))}px`;
  }

  /** How far up the notice, between `top` and `bottom`, has to go to clear the speech
   * bubbles it would cover. */
  private liftOverChat(top: number, bottom: number): number {
    const { left, right } = this.notice.getBoundingClientRect();
    let lift = 0;
    for (const bubble of document.querySelectorAll('.chat-bubble')) {
      const box = bubble.getBoundingClientRect();
      if (!box.height || box.right <= left || box.left >= right || box.top >= bottom || box.bottom <= top) continue;
      lift = Math.max(lift, bottom - box.top + 8);
    }
    return lift;
  }

  openLibrary(): void {
    if (this.captured || this.galleryButton.hidden) return;
    this.paging.open();
    this.galleryFront = true;
    this.requestInteraction('gallery');
  }

  interact(): void {
    if (!this.captured) this.requestInteraction();
  }

  /** Dropping discards the card, so it takes a deliberate one-second hold. */
  holdDrop(held: boolean): void {
    clearTimeout(this.dropTimer);
    const holding = held && !this.captured && !this.dropButton.hidden;
    this.dropButton.toggleAttribute('data-holding', holding);
    if (!holding) return;
    this.dropTimer = window.setTimeout(() => {
      this.dropButton.removeAttribute('data-holding');
      this.send({ type: 'drop' });
    }, 1000);
  }

  /** `anchor`: where it stands in the world, asked again each frame if it moves; `overChat`: raised clear of speech there.
   * It shows for `shownFor` ms before it fades. */
  toast(text: string, anchor?: { x: number; y: number } | (() => { x: number; y: number }), { shownFor = 4500, overChat = false } = {}): void {
    clearTimeout(this.toastTimer);
    const opacity = getComputedStyle(this.notice).opacity;
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;
    this.toastAnimation?.cancel();
    this.noticeWorldPosition = typeof anchor === 'object' ? () => anchor : anchor;
    this.noticeShift = undefined;
    this.noticeLift = overChat ? undefined : 0;
    if (!anchor) {
      this.notice.style.left = '';
      this.notice.style.top = '';
    }
    this.notice.textContent = text;
    this.toastAnimation = this.notice.animate([{ opacity }, { opacity: 1 }], {
      duration, easing: 'ease-out', fill: 'forwards',
    });
    this.toastTimer = window.setTimeout(() => {
      this.toastAnimation?.cancel();
      const fade = this.toastAnimation = this.notice.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration, easing: 'ease-in', fill: 'forwards',
      });
      void fade.finished.then(() => {
        if (this.toastAnimation === fade) this.notice.textContent = '';
      }).catch(() => {}); // A replacement message cancels the outgoing fade.
    }, shownFor);
  }

  compose(address: { to: string; from: string }): void {
    const draft = this.outbox.readDraft();
    const form = this.postcard(draft.body, draft.stamp, true);
    const title = form.querySelector<HTMLInputElement>('.postcard-title')!;
    const to = form.querySelector<HTMLInputElement>('[name="to"]')!;
    const from = form.querySelector<HTMLInputElement>('[name="from"]')!;
    title.value = draft.title;
    to.value = draft.to ?? address.to;
    from.value = draft.from ?? address.from;
    form.querySelector('.postcard-date')!.textContent = postcardDate(new Date());
    this.fitPostcardText(form);
    const textarea = form.querySelector('textarea')!;
    const fields = [title, textarea, to, from];
    for (const field of fields) this.limitPostcardText(field);
    this.trackInsertion(form);
    this.pinchToZoom(form);
    const pack = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    const preview = form.querySelector<HTMLElement>('.postcard-stamp')!;
    const stampInputs = [...form.querySelectorAll<HTMLInputElement>('[name="stamp"]')];
    const update = () => {
      for (const input of stampInputs) {
        const value = Number(input.value) as Stamp;
        const locked = !this.ownStamps.includes(value);
        // A draft can hold a stamp from before stamps were earned.
        if (locked) input.checked = false;
        input.disabled = locked || this.submitting;
        input.toggleAttribute('data-locked', locked);
        input.style.backgroundImage = `url('${locked ? lockedStampArt : stampArt[value]}')`;
        input.setAttribute('aria-label', locked ? 'Locked stamp' : `Stamp ${value}`);
      }
      const selected = form.querySelector<HTMLInputElement>('[name="stamp"]:checked');
      const stamp = selected ? Number(selected.value) as Stamp : null;
      this.outbox.saveDraft({ title: title.value, body: textarea.value, stamp, to: to.value, from: from.value });
      if (stamp) {
        preview.style.backgroundImage = `url('${stampArt[stamp]}')`;
        preview.setAttribute('aria-label', `Stamp ${stamp}`);
        preview.hidden = false;
      } else {
        preview.hidden = true;
        preview.style.backgroundImage = '';
      }
      // Waiting for the server, the buttons look just as they did: a refusal ("You need
      // 5 tintili...") must not make them blink. Their handlers ignore them meanwhile.
      pack.disabled = !photo.ready || !textarea.value.trim() || !selected;
      for (const field of fields) field.readOnly = this.submitting;
      photo.locked = this.submitting;
      photo.render();
    };
    const photo = this.photo = new PhotoEditor(form, this.connection, update, this.outbox.photoDraftKey);
    this.updateCompose = update;
    update();
    photo.restore();
    form.oninput = update;
    form.addEventListener('compositionend', update);
    form.onreset = event => {
      event.preventDefault();
      if (this.submitting) return;
      if (form.dataset.side === 'front') photo.reset();
      else {
        title.value = '';
        textarea.value = '';
        title.style.fontSize = textarea.style.fontSize = '';
        for (const input of stampInputs) input.checked = false;
      }
      this.hideFormError();
      update();
    };
    form.onsubmit = event => {
      event.preventDefault();
      const selected = form.querySelector<HTMLInputElement>('[name="stamp"]:checked');
      if (this.submitting || !photo.ready || !textarea.value.trim() || !selected || !this.side) return;
      const sent = this.outbox.submit({
        title: title.value.trim(), body: textarea.value.trim(),
        to: to.value.trim(), from: from.value.trim(),
        stamp: Number(selected.value) as Stamp, imageId: photo.photo?.id ?? null,
        crop: photo.photo ? { ...photo.photo.crop } : { x: 0.5, y: 0.5, zoom: 1 },
      });
      if (!sent) {
        this.formError('Connection lost. Your draft is saved; try again when connected.');
        return;
      }
      update();
    };
    if (!usingTouch()) textarea.focus();
  }

  /** The stamps you have earned, from each state: an open postcard form offers them. */
  setStamps(earned: Stamp[]): void {
    if (earned.join() === this.ownStamps.join()) return;
    this.ownStamps = earned;
    this.updateCompose?.();
  }

  /** You as the clothes cart sees you, from each state; `fresh` after (re)connecting. */
  setShopper(shopper: Shopper, fresh: boolean): void {
    this.shopper = shopper;
    this.shop?.update(shopper, fresh);
  }

  /** The clothes cart's screen. */
  openShop(): void {
    // Something else may have opened while the server answered.
    if (this.captured || !this.shopper) return;
    this.open('shop', shopHtml);
    this.shop = new ShopUI(this.panel.querySelector<HTMLElement>('.shop')!, this.shopper, message => {
      if (this.send(message)) return true;
      this.panel.close();
      this.toast('Connection lost. Please try again when connected.');
      return false;
    });
  }

  /**
   * How many tintili you have, from each state. A change shows beside the number
   * while the coin turns ("12 +1"), then joins it. `fresh`: just connected, so
   * the count is only set.
   */
  setCoins(amount: number, fresh: boolean): void {
    if (this.coinTally.update(amount, fresh)) this.showCoinChange();
    // Joining, or a change taken back before it joined: just the count, at once.
    else if (fresh || (this.coinChanging && this.coinTally.change === 0)) this.resetCoins();
  }

  /** "12 +1", and the coin turns from the start (again, if it was turning). */
  private showCoinChange(): void {
    window.clearTimeout(this.coinRest);
    this.coinChanging = true;
    const change = this.coins.querySelector<HTMLElement>('.coin-change')!;
    const art = this.coins.querySelector<HTMLElement>('.coin-art')!;
    change.textContent = changeText(this.coinTally.change);
    change.dataset.kind = this.coinTally.change > 0 ? 'gain' : 'cost';
    delete change.dataset.leaving;
    // Shown again, so its entrance plays again.
    change.hidden = true;
    this.coins.removeAttribute('data-spinning');
    void change.offsetWidth;
    change.hidden = false;
    this.coins.toggleAttribute('data-spinning', true);
    if (getComputedStyle(art).animationName === 'none') {
      this.coinRest = window.setTimeout(() => this.coinStopped(), COIN_SPIN_MS);
    }
  }

  /** The coin stops and the number takes the change in; then the change fades away. */
  private coinStopped(): void {
    this.coins.removeAttribute('data-spinning');
    this.coinChanging = false;
    this.coinTally.settle();
    this.showCoins();
    window.clearTimeout(this.coinRest);
    this.coinRest = window.setTimeout(() => {
      this.coins.querySelector<HTMLElement>('.coin-change')!.dataset.leaving = '';
    }, COIN_REST_MS);
  }

  private resetCoins(): void {
    window.clearTimeout(this.coinRest);
    this.coinChanging = false;
    this.coinTally.settle();
    this.coins.removeAttribute('data-spinning');
    const change = this.coins.querySelector<HTMLElement>('.coin-change')!;
    change.hidden = true;
    delete change.dataset.leaving;
    this.showCoins();
  }

  private showCoins(): void {
    const shown = this.coinTally.shown;
    this.coins.querySelector('.coin-count')!.textContent = String(shown);
    this.coins.setAttribute('aria-label', `${shown} tintili`);
  }

  connected(side: Side): void {
    this.side = side;
    this.coins.dataset.side = side;
    this.raiseCoins();
    this.placed();
    this.chat.connected(side);
    this.outbox.resume(side);
  }

  written(requestId?: string): void {
    if (!this.outbox.settle(requestId)) return;
    if (this.panel.dataset.kind === 'compose') this.panel.close();
    this.toast('Postcard packed. Deliver it to the other mailbox.',
      this.side ? { x: world.desks[this.side], y: 0 } : undefined);
  }

  gallery(cards: Postcard[], page: number, hasMore: boolean): void {
    const start = this.paging.arrived(cards, page);
    if (start < 0) {
      if (this.libraryReader) this.panel.close();
      this.toast('Nothing to see here yet...',
        this.side ? { x: world.desks[this.side], y: overHead } : undefined);
      return;
    }
    const turnPage = (target: number): boolean => {
      if (this.send({ type: 'gallery', page: target })) return true;
      this.toast('Connection lost. Reopen your library when connected.');
      return false;
    };
    this.read(cards, start, {
      previous: page > 0 ? () => turnPage(this.paging.previous()) : undefined,
      next: hasMore ? () => turnPage(this.paging.next()) : undefined,
      remove: (id, index) => {
        if (!this.send({ type: 'delete', id, page })) {
          this.toast('Connection lost. Please try again when connected.');
          return false;
        }
        this.paging.removing(index);
        return true;
      },
    });
  }

  read(cards: Postcard[], start = 0, pages?: LibraryPages): void {
    if (!cards[start]) return;
    if (pages && this.libraryReader) {
      this.libraryReader(cards, start, pages);
      return;
    }
    const form = this.postcard(cards[start].body, cards[start].stamp, false);
    const photo = this.photo = new PhotoEditor(form, this.connection, () => {});
    const previous = form.querySelector<HTMLButtonElement>('.postcard-previous')!;
    const next = form.querySelector<HTMLButtonElement>('.postcard-next')!;
    let remove: HTMLButtonElement | undefined;
    if (pages) {
      remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'postcard-delete';
      remove.setAttribute('aria-label', 'Delete postcard');
      form.querySelector('.postcard-stage')!.append(remove);
      remove.onclick = () => {
        if (!loading && current && pages?.remove(current.id, index)) {
          remove!.disabled = previous.disabled = next.disabled = true;
        }
      };
    }
    let index = -1;
    let current: Postcard | undefined;
    let loading = false;
    const markCurrent = () => !current || this.send({ type: 'read', id: current.id });
    const show = async (target: number) => {
      if (!this.panel.open || loading) return;
      if (!markCurrent()) {
        this.panel.close();
        this.toast('Connection lost. Reopen your mailbox when connected.');
        return;
      }
      if (target < 0 || target >= cards.length) {
        const turnPage = target < 0 ? pages?.previous : pages?.next;
        if (turnPage?.()) previous.disabled = next.disabled = true;
        return;
      }
      const card = cards[target];
      if (!pages && form.dataset.side === 'front') form.querySelector<HTMLButtonElement>('.postcard-turn')!.click();
      loading = true;
      previous.disabled = next.disabled = true;
      if (remove) remove.disabled = true;
      const loaded = await photo.show(card.image ?? null, !!pages);
      loading = false;
      if (remove) remove.disabled = false;
      if (!this.panel.open || this.photo !== photo) return;
      if (pages && !loaded && current) {
        previous.disabled = index < 0 || (index === 0 && !pages.previous);
        next.disabled = index < 0 || (index === cards.length - 1 && !pages.next);
        this.toast('Could not load this postcard. Please try again.');
        return false;
      }
      index = target;
      current = card;
      form.classList.add('has-card');
      form.classList.toggle('no-photo', !card.image);
      this.showPostcardArt(form);
      form.querySelector<HTMLInputElement>('.postcard-title')!.value = card.title;
      form.querySelector('textarea')!.value = card.body;
      form.querySelector<HTMLInputElement>('[name="to"]')!.value = card.to;
      form.querySelector<HTMLInputElement>('[name="from"]')!.value = card.from;
      // The server stores UTC as "YYYY-MM-DD HH:MM:SS"; show it in the reader's own time.
      const sent = new Date(`${card.date.replace(' ', 'T')}Z`);
      form.querySelector('.postcard-date')!.textContent = postcardDate(sent);
      form.querySelector('.postcard-blank-date')!.textContent = `${postcardDate(sent)}\n${postcardTime(sent)}`;
      this.fitPostcardText(form);
      const stamp = form.querySelector<HTMLElement>('.postcard-stamp')!;
      stamp.style.backgroundImage = `url('${stampArt[card.stamp]}')`;
      stamp.setAttribute('aria-label', `Stamp ${card.stamp}`);
      previous.disabled = index === 0 && !pages?.previous;
      next.disabled = index === cards.length - 1 && !pages?.next;
      return true;
    };
    previous.onclick = () => show(index - 1);
    next.onclick = () => show(index + 1);
    this.panel.onclose = () => {
      if (this.panel.open) return;
      if (this.panel.dataset.kind === 'postcard' && current) {
        markCurrent();
      }
      this.panel.onclose = null;
    };
    if (pages) {
      this.libraryReader = async (nextCards, nextStart, nextPages) => {
        const saved = { cards, pages, index };
        cards = nextCards;
        pages = nextPages;
        index = -1;
        if (!await show(nextStart) && this.panel.open && this.photo === photo) {
          ({ cards, pages, index } = saved);
          previous.disabled = index === 0 && !pages?.previous;
          next.disabled = index === cards.length - 1 && !pages?.next;
        }
      };
    }
    void show(start);
    if (pages) {
      const turn = form.querySelector<HTMLButtonElement>('.postcard-turn')!;
      turn.addEventListener('click', () => { this.galleryFront = form.dataset.side === 'front'; });
      if (this.galleryFront) turn.click();
    }
  }

  private postcard(body: string, stamp: Stamp | null, writing: boolean): HTMLFormElement {
    this.open(writing ? 'compose' : 'postcard', `
      <form class="postcard-editor" data-side="back">
        <div class="postcard-stage">
          <img class="postcard-art" src="${postcardArt.back}" alt="Postcard" draggable="false">
          <div class="postcard-photo" role="group" aria-label="Postcard photo" hidden>
            <img alt="Photo on the front of the postcard" draggable="false" hidden>
          </div>
          <div class="postcard-blank" aria-hidden="true"><span class="postcard-blank-date"></span></div>
          <div class="postcard-back">
            <input class="postcard-title" name="title" aria-label="Postcard title"
              maxlength="60" autocomplete="off" ${writing ? 'placeholder="A little title..."' : 'readonly'}>
            <textarea class="postcard-message" name="message" aria-label="Postcard message"
              maxlength="1000" ${writing ? 'placeholder="Write a little note..."' : 'readonly'}></textarea>
            <label class="postcard-address postcard-to">To:<input name="to" maxlength="30" autocomplete="off" ${writing ? 'placeholder="{recipient}"' : 'readonly'}></label>
            <label class="postcard-address postcard-from">From:<input name="from" maxlength="30" autocomplete="off" ${writing ? 'placeholder="{sender}"' : 'readonly'}></label>
            <span class="postcard-address postcard-date"></span>
            <span class="postcard-stamp" role="img" aria-label="Stamp ${stamp}"
              ${stamp ? `style="background-image: url('${stampArt[stamp]}')"` : 'hidden'}></span>
          </div>
          <button type="button" class="postcard-turn" aria-label="Turn postcard over" aria-pressed="false"></button>
          ${writing ? `<button type="reset" class="postcard-reset" aria-label="Reset message side"></button>
            <button type="submit" class="postcard-pack" aria-label="Put postcard in backpack" disabled></button>` : ''}
        </div>
        <input class="postcard-photo-input" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" hidden ${writing ? '' : 'disabled'}>
        <p class="postcard-photo-status" role="status" aria-live="polite" hidden></p>
        ${writing ? `<div class="postcard-stamps" role="group" aria-label="Choose a stamp">
          ${stamps.map(value => `<input type="radio" name="stamp" value="${value}"
            ${value === stamp ? 'checked' : ''}>`).join('')}
        </div><p id="form-error" role="alert"></p>` : `<div class="postcard-navigation" aria-label="Mailbox navigation">
          <button type="button" class="postcard-previous" aria-label="Previous postcard" disabled></button>
          <button type="button" class="postcard-next" aria-label="Next postcard" disabled></button>
        </div>`}
      </form>`);
    const form = this.panel.querySelector('form')!;
    this.scaleText(form);
    form.querySelector('textarea')!.value = body;
    if (!writing) this.readLarger(form);
    const turn = form.querySelector<HTMLButtonElement>('.postcard-turn')!;
    turn.onclick = () => {
      const front = form.dataset.side !== 'front';
      form.dataset.side = front ? 'front' : 'back';
      this.showPostcardArt(form);
      form.querySelector<HTMLElement>('.postcard-back')!.hidden = front;
      form.querySelector<HTMLElement>('.postcard-photo')!.hidden = !front;
      form.querySelector<HTMLElement>('.postcard-photo-status')!.hidden = !front;
      const stamps = form.querySelector<HTMLElement>('.postcard-stamps');
      if (stamps) stamps.inert = front;
      const reset = form.querySelector<HTMLButtonElement>('.postcard-reset');
      reset?.setAttribute('aria-label', front ? 'Reset photo side' : 'Reset message side');
      this.photo?.render();
      if (!front) {
        // The card may have been resized while the text side was hidden.
        this.rescaleText?.();
        this.fitPostcardText(form);
      }
      turn.setAttribute('aria-pressed', String(front));
    };
    return form;
  }

  /** Show the art for the side `form` is turned to: a delivered card without a photo has a blank photo side. */
  private showPostcardArt(form: HTMLFormElement): void {
    const art = form.dataset.side !== 'front' ? postcardArt.back
      : form.classList.contains('no-photo') ? postcardArt.blank : postcardArt.front;
    form.querySelector<HTMLImageElement>('.postcard-art')!.src = art;
  }

  /** Scale the text side, laid out at the desktop card's width, to the card on screen. */
  private scaleText(form: HTMLFormElement): void {
    const stage = form.querySelector<HTMLElement>('.postcard-stage')!;
    const back = form.querySelector<HTMLElement>('.postcard-back')!;
    // A hidden text side has no width to scale from: keep the last scale until it shows.
    const update = () => {
      if (back.offsetWidth) stage.style.setProperty('--postcard-scale', String(stage.clientWidth / back.offsetWidth));
    };
    const resize = new ResizeObserver(update);
    resize.observe(stage);
    update();
    this.rescaleText = update;
    this.scaleCleanup = () => resize.disconnect();
  }

  /**
   * Touch screens show the card small, so two fingers on its message side zoom it,
   * up to 2.5x its full size, until it is pinched back, turned over or closed. The
   * card is laid out in percentages of its width and its text side rescales with it
   * (scaleText), so only the width changes. The photo side keeps pinch for its crop.
   */
  private pinchToZoom(form: HTMLFormElement): void {
    if (!matchMedia('(pointer: coarse)').matches) return;
    const margin = 8;
    const panel = this.panel;
    const events = new AbortController();
    const options = { signal: events.signal };
    const zoomed = () => panel.hasAttribute('data-zoomed');
    const setWidth = (width: number | null) => {
      const zoom = width !== null && width > panel.clientWidth + 1;
      panel.toggleAttribute('data-zoomed', zoom);
      form.style.width = zoom ? `${width}px` : '';
      this.rescaleText?.();
      if (!zoom) panel.scrollLeft = 0;
    };

    // While zoomed, keep the typing position in view as it moves and as the keyboard
    // comes and goes.
    let frame = 0;
    let pinch: { distance: number; width: number; x: number; y: number } | undefined;
    const reveal = () => {
      frame = 0;
      const caret = form.querySelector<HTMLElement>('.postcard-insertion');
      if (!zoomed() || pinch || !caret || caret.hidden) return;
      const view = panel.getBoundingClientRect();
      const mark = caret.getBoundingClientRect();
      if (mark.bottom > view.bottom - margin) panel.scrollTop += mark.bottom - view.bottom + margin;
      else if (mark.top < view.top + margin) panel.scrollTop -= view.top + margin - mark.top;
      // Show the field's whole width when it fits, so lines aren't cut at their start;
      // zoomed further, just keep the typing position on screen.
      const field = document.activeElement;
      const box = (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && form.contains(field)
        && field.getBoundingClientRect().width <= view.width - 2 * margin ? field.getBoundingClientRect() : mark;
      if (box.right > view.right - margin) panel.scrollLeft += box.right - view.right + margin;
      if (box.left < view.left + margin) panel.scrollLeft -= view.left + margin - box.left;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(reveal);
    };

    // Two fingers resize the card around the point between them and pan it as they move.
    const fingers = (event: TouchEvent) => {
      const [a, b] = [event.touches[0], event.touches[1]];
      const view = panel.getBoundingClientRect();
      return {
        distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        x: (a.clientX + b.clientX) / 2 - view.left - panel.clientLeft,
        y: (a.clientY + b.clientY) / 2 - view.top - panel.clientTop,
      };
    };
    panel.addEventListener('touchstart', event => {
      if (event.touches.length !== 2 || form.dataset.side !== 'back') return;
      event.preventDefault();
      pinch = { ...fingers(event), width: form.offsetWidth };
    }, { ...options, passive: false });
    panel.addEventListener('touchmove', event => {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const { distance, x, y } = fingers(event);
      const from = { width: form.offsetWidth, height: form.offsetHeight };
      const width = pinchedWidth(pinch.width, pinch.distance, distance, panel.clientWidth);
      setWidth(width);
      panel.scrollLeft = scrollAround(panel.scrollLeft + pinch.x - x, x, from.width, form.offsetWidth);
      panel.scrollTop = scrollAround(panel.scrollTop + pinch.y - y, y, from.height, form.offsetHeight);
      pinch.x = x;
      pinch.y = y;
    }, { ...options, passive: false });
    const release = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = undefined;
    };
    panel.addEventListener('touchend', release, options);
    panel.addEventListener('touchcancel', release, options);

    // After the turn button's own handler, which flips data-side.
    form.querySelector('.postcard-turn')!.addEventListener('click', () => {
      if (form.dataset.side === 'front') setWidth(null);
    }, options);
    form.addEventListener('input', schedule, options);
    document.addEventListener('selectionchange', schedule, options);
    // The keyboard changes the visible height; turning the phone changes the width.
    window.visualViewport?.addEventListener('resize', () => {
      if (!zoomed()) return;
      setWidth(Math.max(form.offsetWidth, panel.clientWidth));
      schedule();
    }, options);
    this.zoomCleanup = () => {
      events.abort();
      cancelAnimationFrame(frame);
      panel.removeAttribute('data-zoomed');
    };
  }

  private trackInsertion(form: HTMLFormElement): void {
    const back = form.querySelector<HTMLElement>('.postcard-back')!;
    const highlight = document.createElement('span');
    highlight.className = 'postcard-insertion';
    highlight.setAttribute('aria-hidden', 'true');
    const mirror = document.createElement('div');
    mirror.className = 'postcard-text-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    back.append(highlight, mirror);
    const events = new AbortController();
    let composing = false;
    const update = () => {
      const field = document.activeElement;
      highlight.hidden = true;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
          || !back.contains(field) || field.readOnly || composing
          || field.selectionStart === null || field.selectionStart !== field.selectionEnd) return;
      const style = getComputedStyle(field);
      const size = parseFloat(style.fontSize);
      Object.assign(mirror.style, {
        width: `${field.clientWidth}px`, fontFamily: style.fontFamily, fontSize: style.fontSize,
        fontWeight: style.fontWeight, fontStyle: style.fontStyle, lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        whiteSpace: field instanceof HTMLInputElement ? 'pre' : 'pre-wrap',
      });
      const index = field.selectionStart;
      const codePoint = field.value.codePointAt(index);
      const character = codePoint === undefined ? '' : String.fromCodePoint(codePoint);
      // At a line's end, a zero-width space marks the spot: it fits on a full line,
      // where a visible character would wrap with the word before it onto the next.
      const atLineEnd = !character || character === '\n';
      const marker = document.createElement('span');
      marker.textContent = atLineEnd ? '\u200b' : character;
      const before = document.createTextNode(field.value.slice(0, index));
      mirror.replaceChildren(before, marker, document.createTextNode(field.value.slice(index + character.length)));
      // Measured on screen, where the text side is scaled; placed in its own layout.
      const side = back.getBoundingClientRect();
      const scale = side.width / back.offsetWidth || 1;
      const origin = mirror.getBoundingClientRect();
      // Relative to the text side, not the offset parent: a name field sits in its label.
      const box = field.getBoundingClientRect();
      const fieldLeft = (box.left - side.left) / scale;
      const fieldTop = (box.top - side.top) / scale;
      let cell: { left: number; top: number; width: number } = marker.getBoundingClientRect();
      const width = atLineEnd ? this.spaceWidth(style) : cell.width / scale;
      // Spaces typed at the end of the last line hang past its edge, and the spot after
      // them would wrap below the field: mark it at the end of that last line instead.
      const previous = field.value.slice(0, index).match(/[^]$/u)?.[0];
      if ((cell.top - origin.top) / scale + size > field.clientHeight + 1 && previous && previous !== '\n') {
        const range = document.createRange();
        range.setStart(before, index - previous.length);
        range.setEnd(before, index);
        const rects = range.getClientRects();
        const last = rects[rects.length - 1];
        if (last) cell = { left: last.right, top: last.top, width: cell.width };
      }
      // After the last letter of a full line the mark starts at the field's edge and
      // extends past it; pulling it inside would cover that letter.
      const x = Math.max(0, Math.min((cell.left - origin.left) / scale, field.clientWidth));
      const inset = field instanceof HTMLInputElement ? (field.clientHeight - size) / 2 : 0;
      Object.assign(highlight.style, {
        left: `${Math.round(fieldLeft + x - field.scrollLeft)}px`,
        top: `${Math.round(fieldTop + inset + (cell.top - origin.top) / scale + size * 0.3125 - field.scrollTop)}px`,
        width: `${Math.max(2, Math.round(width))}px`, height: `${Math.round(size * 0.5)}px`,
      });
      highlight.hidden = false;
    };
    for (const event of ['focusin', 'focusout', 'keyup', 'pointerup', 'select', 'scroll']) {
      form.addEventListener(event, update, { capture: true, signal: events.signal });
    }
    // After the field's own listener, which takes back text that no longer fits.
    form.addEventListener('input', update, { signal: events.signal });
    form.addEventListener('reset', () => queueMicrotask(update), { signal: events.signal });
    form.addEventListener('compositionstart', () => { composing = true; update(); }, { signal: events.signal });
    form.addEventListener('compositionend', () => { composing = false; update(); }, { signal: events.signal });
    document.addEventListener('selectionchange', update, { signal: events.signal });
    const resize = new ResizeObserver(update);
    resize.observe(form);
    this.caretCleanup = () => { events.abort(); resize.disconnect(); };
    update();
  }

  /**
   * Page zoom is blocked (a zoomed dialog left the game stuck zoomed in), and the
   * card's text shrinks to fit a small area. Tapping it shows it in large type.
   */
  private readLarger(form: HTMLFormElement): void {
    const title = form.querySelector<HTMLInputElement>('.postcard-title')!;
    const message = form.querySelector('textarea')!;
    const reader = document.createElement('div');
    reader.className = 'postcard-reader';
    reader.tabIndex = -1;
    reader.hidden = true;
    const heading = document.createElement('h2');
    const body = document.createElement('p');
    reader.append(heading, body);
    form.append(reader);
    const open = () => {
      heading.textContent = title.value;
      heading.hidden = !title.value;
      body.textContent = message.value;
      reader.hidden = false;
      reader.scrollTop = 0;
      reader.focus();
    };
    const close = () => { reader.hidden = true; };
    for (const field of [title, message] as HTMLElement[]) {
      field.addEventListener('click', open);
      field.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); open(); }
      });
    }
    reader.addEventListener('click', close);
    // Escape closes the large text first, then the postcard.
    const cancel = (event: Event) => {
      if (!reader.isConnected) this.panel.removeEventListener('cancel', cancel);
      else if (!reader.hidden) { event.preventDefault(); close(); }
    };
    this.panel.addEventListener('cancel', cancel);
  }

  private spaceWidth(style: CSSStyleDeclaration): number {
    const context = (this.measureContext ??= document.createElement('canvas').getContext('2d')!);
    context.font = `${style.fontSize} ${style.fontFamily}`;
    return context.measureText('\u00a0').width;
  }

  private textOverflows(field: HTMLInputElement | HTMLTextAreaElement): boolean {
    return field.scrollHeight > field.clientHeight + 1 || field.scrollWidth > field.clientWidth + 1;
  }

  private fitPostcardText(form: HTMLFormElement): void {
    for (const field of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.postcard-back :is(input, textarea)')) {
      if (!field.clientWidth) continue;
      field.style.fontSize = '';
      // Keep older, longer postcards readable inside the same fixed area.
      for (let size = parseFloat(getComputedStyle(field).fontSize); this.textOverflows(field) && size > 6; size -= 0.75) {
        field.style.fontSize = `${size - 0.75}px`;
      }
      field.scrollTop = field.scrollLeft = 0;
    }
  }

  private limitPostcardText(field: HTMLInputElement | HTMLTextAreaElement): void {
    let value = field.value;
    let start = 0;
    let end = 0;
    field.onbeforeinput = event => {
      if (event.isComposing) return;
      value = field.value;
      start = field.selectionStart ?? 0;
      end = field.selectionEnd ?? start;
    };
    const limit = (event: Event) => {
      if (event instanceof InputEvent && event.isComposing) return;
      if (this.textOverflows(field)) {
        field.value = value;
        field.setSelectionRange(start, end);
      }
      value = field.value;
      field.scrollTop = field.scrollLeft = 0;
    };
    field.addEventListener('input', limit);
    field.addEventListener('compositionend', limit);
    // A word still being composed (as phone keyboards type) is only checked once it is
    // done: keep the field on its first lines meanwhile, never scrolled to a 9th.
    field.addEventListener('scroll', () => { field.scrollTop = field.scrollLeft = 0; });
  }

  /** A server error: with the postcard it refuses, or else as a toast. */
  error(text: string, requestId?: string): void {
    if (requestId && this.outbox.fail(requestId)) {
      this.formError(text);
      return;
    }
    // A toast would be behind the shop: close it to say why.
    if (requestId && this.shop?.refused(requestId)) this.panel.close();
    // A refused chat line: the chat takes it back out of the bubble.
    if (requestId) this.chat.fail(requestId);
    this.toast(text);
  }

  /** In the compose dialog, if it is open; else as a toast. */
  private formError(text: string): void {
    // The compose dialog's update() recomputes its buttons, photo readiness included.
    this.updateCompose?.();
    const error = this.panel.querySelector<HTMLElement>('#form-error');
    if (!this.panel.open || !error) {
      this.toast(text);
      return;
    }
    // It fades in under the stamps, in a line kept free for it (style.css), and
    // fades away again after a while.
    error.textContent = text;
    error.toggleAttribute('data-shown', true);
    window.clearTimeout(this.formErrorTimer);
    this.formErrorTimer = window.setTimeout(() => this.hideFormError(), FORM_ERROR_MS);
  }

  /** Fades the form's error away; its text goes once it has. */
  private hideFormError(): void {
    window.clearTimeout(this.formErrorTimer);
    const error = this.panel.querySelector<HTMLElement>('#form-error');
    if (!error?.hasAttribute('data-shown')) return;
    error.removeAttribute('data-shown');
    error.addEventListener('transitionend', () => {
      if (!error.hasAttribute('data-shown')) error.textContent = '';
    }, { once: true });
  }

  disconnected(): void {
    if (this.submitting) this.toast('Connection interrupted. Your postcard will retry when connected.');
  }

  /** Let go of everything the current dialog's content set up. */
  private releasePanel(): void {
    this.caretCleanup?.();
    this.caretCleanup = undefined;
    this.scaleCleanup?.();
    this.scaleCleanup = undefined;
    this.rescaleText = undefined;
    this.zoomCleanup?.();
    this.zoomCleanup = undefined;
    this.libraryReader = undefined;
    this.photo?.dispose();
    this.photo = undefined;
    this.updateCompose = undefined;
    this.shop = undefined;
  }

  private open(kind: string, html: string): void {
    this.releasePanel();
    if (this.panel.open) this.panel.close();
    this.panel.dataset.kind = kind;
    this.panel.innerHTML = html;
    this.panel.showModal();
    // Your tintili stay in sight over every postcard screen.
    this.raiseCoins();
    this.syncGameplay();
  }

  /**
   * Shows the counter, over everything: a popover, in the top layer like the
   * dialogs, shown again after each one opens so it lies on top of it.
   */
  private raiseCoins(): void {
    if (!this.coins.dataset.side) return;
    if (this.coins.matches(':popover-open')) this.coins.hidePopover();
    this.coins.showPopover();
  }
}
