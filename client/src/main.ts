import Phaser from 'phaser';
import { Connection } from './connection';
import { WorldScene } from './scene';
import { frameTiming } from './local-prediction';
import { UI } from './ui';
import { fontUrl, preloadArt } from './art';
import { loadClothes } from './clothes';
import type { Message, Side } from './protocol';
import world from '../../world.json';
import './style.css';

// iOS Safari ignores the viewport's user-scalable=no for pinches, so stop its
// pinch gesture here: once zoomed in a dialog, the game itself cannot zoom out.
document.addEventListener('gesturestart', event => event.preventDefault());
// Chrome and Edge send a trackpad pinch as a wheel event with ctrlKey. Phaser already
// cancels wheel events on the canvas, so without this a pinch zoomed the page only
// over dialogs. Ctrl +/− and the browser menu still zoom; the photo editor still gets
// the event and zooms the photo.
document.addEventListener('wheel', event => {
  if (event.ctrlKey) event.preventDefault();
}, { passive: false });

// Font and interface art are ready before anything is shown, so no screen fills in
// piece by piece the first time it opens.
const font = new FontFace('GameFont', `url("${fontUrl}")`);
await Promise.all([
  font.load()
    .then(font => document.fonts.add(font))
    .catch(error => console.warn('Font failed to load', error)),
  preloadArt(),
  loadClothes(),
]);

const connection = new Connection(receive, () => ui.disconnected());
const ui = new UI(message => connection.send(message), action => scene.interact(action), connection);
const scene = new WorldScene(connection, ui);

new Phaser.Game({
  // This small sprite scene needs no shaders; Canvas also avoids slow software WebGL.
  type: Phaser.CANVAS,
  parent: 'game',
  // See-through where speech bubbles are cut out, to show them behind (world-view.ts).
  transparent: true,
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.NONE, width: window.innerWidth, height: window.innerHeight },
  scene,
  fps: frameTiming,
  audio: { noAudio: true },
});

/** Every message from the server, to whatever acts on it. */
function receive(message: Message): void {
  switch (message.type) {
    case 'welcome': tried.clear(); scene.receive(message); ui.connected(message.side); break;
    case 'state': scene.receive(message); break;
    case 'grabbed': scene.grabbed(message.ok, message.requestId); break;
    case 'compose': ui.compose(message); break;
    case 'written': ui.written(message.requestId); break;
    case 'shop': ui.openShop(); break;
    case 'dropped': ui.toast('Postcard dropped. Your bag is empty again.'); break;
    case 'mailbox': ui.read(message.postcards); break;
    case 'gallery': ui.gallery(message.postcards, message.page, message.hasMore); break;
    case 'occupied': {
      // Someone is in that home: try the other one, and if both are taken, say so.
      const free = sides.find(side => !tried.has(side));
      if (free) join(free);
      else ui.away('both homes are taken', 'try again', () => joinFirstFree());
      break;
    }
    case 'replaced': ui.away('playing somewhere else', 'play here', () => join(message.side)); break;
    case 'error': ui.error(message.message, message.requestId); break;
    case 'chat': case 'said': case 'draft': ui.chat.receive(message); break;
    case 'mailbox_used': scene.useMailbox(message.side); break;
    case 'delivered':
      if (message.sender === connection.side) {
        ui.toast('Delivered. A little piece of you, safely on the other side.', { x: world.mailboxes[message.recipient], y: 0 });
      } else {
        ui.toast('A postcard arrived in your mailbox.');
      }
      break;
    default: message satisfies never;
  }
}

/** Homes tried since the last one we got into, so an occupied one isn't tried again. */
const sides: readonly Side[] = ['left', 'right'];
const tried = new Set<Side>();

function join(side: Side): void {
  tried.add(side);
  connection.connect(side);
}

/** No home asked for: the left one, or the right if the left is taken. */
function joinFirstFree(): void {
  tried.clear();
  join('left');
}

const home = new URLSearchParams(location.search).get('player') ?? sessionStorage.getItem('letters-side');
if (home === 'left' || home === 'right') join(home);
else joinFirstFree();
