export type Side = 'left' | 'right';
export type Direction = -1 | 0 | 1;
// The stamps there are to earn (server/stamps.py), numbered as their art, in the order
// the postcard form shows them: flower, heart, dog, snowman, yurt.
export const stamps = [2, 1, 3, 7, 5] as const;
export type Stamp = typeof stamps[number];

export interface Crop { x: number; y: number; zoom: number }
export interface UploadedPhoto { id: string; width: number; height: number; expiresAt?: number }
export interface Photo extends UploadedPhoto { crop: Crop }

export interface Postcard {
  id: number;
  title: string;
  body: string;
  to: string;
  from: string;
  // When it was written: UTC, as 'YYYY-MM-DD HH:MM:SS'.
  date: string;
  stamp: Stamp;
  image: Photo | null;
}

export interface Input {
  seq: number;
  direction: Direction;
  jump: boolean;
}

export interface Motion {
  x: number;
  y: number;
  vy: number;
  jumpChain: number;
  landingTicks: number;
}

export interface Player extends Motion {
  side: Side;
  facing: Direction;
  moving: boolean;
  ack: number;
  // Physics steps the server has applied to this player: the partner playback clock.
  step: number;
  connected: boolean;
  // Tintili.
  coins: number;
  // The stamps they have earned.
  stamps: Stamp[];
  // The clothes they have bought, and the one they have on (clothes.json).
  clothes: string[];
  wearing: string | null;
  carrying: boolean;
  unread: number;
}

/** The left player's dog, simulated by the server. */
export interface Dog {
  x: number;
  y: number;
  // The jump art to show, 1 to 7 (crouch to recover), or 0 when not jumping.
  jumpFrame: number;
  // Playing fetch: shown at full strength even while its owner is away.
  fetching: boolean;
  // Its speed against a player's: its stride quickens with it.
  pace: number;
  // Times it has had to give its toy up when time ran out: it grumbles each time.
  grumbles: number;
  moving: boolean;
  sitting: boolean;
  flipX: boolean;
  // Steps the server has simulated: the playback clock.
  step: number;
}

/** The dog's toy, simulated by the server. */
export interface Toy {
  x: number;
  // Height above lying on the ground: 0 there, negative is up.
  y: number;
  // Spin frame, 0 to 7.
  frame: number;
  step: number;
  // Who has it in hand (or mouth), if anyone.
  holder: Side | 'dog' | null;
}

export type Season = 'autumn' | 'winter' | 'spring' | 'summer';

/** The duck on the foreground trees, simulated by the server (server/duck.py). */
export interface Duck {
  x: number;
  // Height above the ground: negative is up.
  y: number;
  // Sitting on a tree, taking off, flying, landing, or gone (scared off).
  // walk: sitting, but waddling a step or two along the top of its tree.
  pose: 'sit' | 'walk' | 'takeoff' | 'fly' | 'land' | 'away';
  // Its art faces left: flipped, it faces right.
  flipX: boolean;
  step: number;
}

/** Playing catch: passes caught in a row, kept by the server (server/rally.py). */
export interface Rally {
  // Catches in the rally running now; 0 when none is.
  streak: number;
  // The longest there has ever been.
  best: number;
  // How the last rally ended; a new serial is a new ending.
  end: { serial: number; streak: number; best: number; newBest: boolean; x: number };
}

/** Whether a player is asking for the yurt's next step and can pay for it. */
export type YurtMark = 'waiting' | 'ready';

/** The yurt the players build together, kept by the server (server/yurt.py). */
export interface Yurt {
  // Steps built: 0, a pile of logs, to 12, finished.
  step: number;
  // The next step's price for each player, while someone is asking for it.
  ask: ({ price: number } & Record<Side, YurtMark>) | null;
  // Tintili each player has collected from it since the server started.
  taken: Record<Side, number>;
}

export interface WriteRequest {
  type: 'write';
  requestId: string;
  title: string;
  body: string;
  stamp: Stamp;
  to: string;
  from: string;
  imageId: string | null;
  crop: Crop;
}

/** A committed chat line. `remaining`: milliseconds it stays up, from when it was sent to us. */
export interface ChatLine {
  side: Side;
  id: string;
  text: string;
  remaining: number;
}

/** How the server closes the socket, where the client acts on which close it is
 * (server/closes.py): [code, reason]. */
export const closes = {
  signIn: [1008, 'Sign in to play.'],
  resync: [4000, 'Resynchronizing.'],
  replaced: [4001, 'Opened in another window.'],
} as const;

/** Everything the client sends over the game socket, after its 'hello'. */
export type ClientMessage =
  | { type: 'input'; inputs: Input[] }
  // `after`: the last input sent before it, so the server acts where the player stood.
  | { type: 'interact' | 'gallery' | 'stop'; after: number }
  // `requestId`: which grab this is, for the answer to name.
  | { type: 'grab'; requestId: string }
  // Letting go of the toy, where it is, at the hand's speed (vx, vy: units a second).
  | { type: 'throw'; x: number; y: number; vx: number; vy: number }
  // Where the held toy is now. Not sequenced: the server allows for the difference.
  | { type: 'hold'; x: number; y: number }
  // Turning a page of the gallery that is already open.
  | { type: 'gallery'; page: number }
  | { type: 'delete'; id: number; page: number }
  | { type: 'read'; id: number }
  | { type: 'drop' }
  // At the clothes cart. Done, it shows in the next state; `requestId` names a refusal.
  | { type: 'buy'; item: string; requestId: string }
  | { type: 'wear'; item: string; on: boolean; requestId: string }
  | { type: 'say'; requestId: string; text: string }
  // What the player is typing right now; '' once they stop.
  | { type: 'draft'; text: string }
  | WriteRequest;

export type Message =
  | { type: 'welcome'; side: Side; players: Player[]; dog: Dog; toy: Toy; duck: Duck; season: Season; shopOpen: boolean; rally: Rally; yurt: Yurt }
  | { type: 'state'; players: Player[]; dog: Dog; toy: Toy; duck: Duck; season: Season; shopOpen: boolean; rally: Rally; yurt: Yurt }
  // The names on this home's last postcard, to start the next one with.
  | { type: 'compose'; to: string; from: string }
  | { type: 'written'; requestId?: string }
  // The clothes cart's screen opens.
  | { type: 'shop' }
  | { type: 'dropped' }
  | { type: 'mailbox'; postcards: Postcard[] }
  | { type: 'gallery'; postcards: Postcard[]; page: number; hasMore: boolean }
  | { type: 'mailbox_used'; side: Side }
  // The answer to a grab: whether the toy is ours.
  | { type: 'grabbed'; ok: boolean; requestId?: string }
  | { type: 'delivered'; sender: Side; recipient: Side }
  | { type: 'error'; message: string; requestId?: string }
  | { type: 'occupied' }
  // Sent after 'welcome': the chat lines still showing and anything being typed.
  | { type: 'chat'; lines: ChatLine[]; drafts: Record<Side, string> }
  | { type: 'said'; line: ChatLine }
  | { type: 'draft'; side: Side; text: string }
  // Raised by Connection, not the server: this home was opened in another window.
  | { type: 'replaced'; side: Side };
