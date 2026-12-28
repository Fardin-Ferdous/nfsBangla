export type PieceKind = 'lime' | 'lemon' | 'orange' | 'ice' | 'leaf' | 'bean' | 'choc' | 'pistachio' | 'mango' | 'pod' | 'shard'

export type Drink = {
  id: string
  /** Two halves: one sits on each side of the can. */
  name: [string, string]
  line: string
  caffeine: number
  calories: number
  oz: number
  taste: [string, string]
  notes: [string, string]
  /** Hero colour, then the "inside the can" colour, then the taste colour. Each has its text colour. */
  field: string; ink: string
  deep: string; deepInk: string
  alt: string; altInk: string
  liquid: string
  tab: string
  metal: string
  pieces: PieceKind[]
}

// Caffeine and calories are the per-can figures on monsterenergy.com (en-us), read on 27 Dec 2026.
export const DRINKS: Drink[] = [
  {
    id: 'original', name: ['Original', 'Green'], line: 'The one that started it. Sweet, a little salty, and louder than your alarm.',
    caffeine: 160, calories: 230, oz: 16, taste: ['Sweet', 'Salty'], notes: ['Bright citrus candy hits first.', 'A salty edge keeps you reaching back.'],
    field: '#74d11c', ink: '#0b1006', deep: '#0e1a08', deepInk: '#b9f24a', alt: '#f0f6cf', altInk: '#1d4a0c',
    liquid: '#d6e84a', tab: '#5fd112', metal: '#dfe4e8', pieces: ['lime', 'shard'],
  },
  {
    id: 'ultra', name: ['Zero', 'Ultra'], line: 'The white can. Light, crisp and zero sugar, for people who hate syrup.',
    caffeine: 150, calories: 10, oz: 16, taste: ['Crisp', 'Citrus'], notes: ['Pale grapefruit, barely sweet.', 'Finishes clean, like cold air.'],
    field: '#86c5ea', ink: '#0b1a26', deep: '#14293a', deepInk: '#dff1fb', alt: '#eef5f8', altInk: '#1b5b86',
    liquid: '#eef8ff', tab: '#2b3238', metal: '#eef2f5', pieces: ['lemon', 'ice'],
  },
  {
    id: 'zero', name: ['Zero', 'Sugar'], line: 'All of the original flavour. None of the sugar. Nobody can tell.',
    caffeine: 160, calories: 10, oz: 16, taste: ['Sharp', 'Sweet'], notes: ['The green-can taste you know.', 'A drier, quicker finish.'],
    field: '#1a2411', ink: '#bdf03a', deep: '#7fd321', deepInk: '#0d1405', alt: '#d8f58a', altInk: '#24480b',
    liquid: '#cfe64a', tab: '#6fd01c', metal: '#a9dc5a', pieces: ['lime', 'ice'],
  },
  {
    id: 'vanilla', name: ['Vanilla', 'Shot'], line: 'The original, rounded off with a smooth pour of vanilla.',
    caffeine: 160, calories: 220, oz: 16, taste: ['Smooth', 'Vanilla'], notes: ['Cream soda on the way in.', 'Warm vanilla on the way out.'],
    field: '#eccf86', ink: '#1c1508', deep: '#23190a', deepInk: '#f3dc9f', alt: '#fff3d3', altInk: '#855a12',
    liquid: '#f1dc9c', tab: '#e3a92c', metal: '#e6dcc4', pieces: ['pod', 'leaf'],
  },
  {
    id: 'mango', name: ['Mango', 'Loco'], line: 'A street party in a can. Ripe mango with the volume all the way up.',
    caffeine: 150, calories: 250, oz: 16, taste: ['Ripe', 'Mango'], notes: ['Real juice, thick and sunny.', 'Tropical, then gone too fast.'],
    field: '#ff9416', ink: '#08202e', deep: '#06293d', deepInk: '#ffb04a', alt: '#19b3f2', altInk: '#06222f',
    liquid: '#ffae2e', tab: '#1ba6df', metal: '#dfe7ee', pieces: ['mango', 'orange', 'leaf'],
  },
  {
    id: 'rehab', name: ['Tea +', 'Lemonade'], line: 'Iced tea, lemonade and no bubbles. For the morning after the night before.',
    caffeine: 160, calories: 25, oz: 15.5, taste: ['Lemon', 'Iced tea'], notes: ['Black tea, brewed strong.', 'Lemonade, no fizz at all.'],
    field: '#8a3413', ink: '#ffe02e', deep: '#1a120a', deepInk: '#ffe02e', alt: '#ffdc1c', altInk: '#6e2a0c',
    liquid: '#c9731c', tab: '#eeb111', metal: '#d9dcdf', pieces: ['lemon', 'leaf', 'ice'],
  },
  {
    id: 'dubai', name: ['Dubai', 'Chocolate'], line: 'Pistachio and chocolate, poured over coffee. Dessert that works nights.',
    caffeine: 200, calories: 220, oz: 15, taste: ['Pistachio', 'Cocoa'], notes: ['Toasted nuts and milk chocolate.', 'Coffee holds the whole thing down.'],
    field: '#4a2a1b', ink: '#d3e884', deep: '#c3dc76', deepInk: '#2c170d', alt: '#efe3b0', altInk: '#5e3a17',
    liquid: '#8a5a36', tab: '#2c2f33', metal: '#dcbf83', pieces: ['pistachio', 'choc'],
  },
  {
    id: 'meanbean', name: ['Mean', 'Bean'], line: 'Coffee, cream and vanilla with an engine bolted on.',
    caffeine: 200, calories: 220, oz: 15, taste: ['Roast', 'Cream'], notes: ['Dark beans up front.', 'Vanilla cream right behind.'],
    field: '#c98244', ink: '#1f100a', deep: '#2a1710', deepInk: '#eccb93', alt: '#f0dab2', altInk: '#6b3a1a',
    liquid: '#9a6a42', tab: '#2c2f33', metal: '#dcbf83', pieces: ['bean', 'pod'],
  },
]

export const byId = (id: string) => DRINKS.find((d) => d.id === id)!
export const fullName = (d: Drink) => d.name.join(' ')
