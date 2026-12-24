// Each backdrop is a sky plus the light that goes with it. Pairs are [dusk, dawn]:
// the page moves from the first to the second as you scroll.
export const BACKDROPS = {
  dawn: {
    label: 'Misty dawn', swatch: ['#6f93ab', '#e9c8bd'],
    top: ['#1f2d3c', '#7fa3b8'], low: ['#536a7a', '#e3c3bd'],
    glow: ['#73899a', '#fff0d2'], glowAt: [0.5, 0.28], glowSize: [0.35, 0.5], disc: 0,
    mist: [0.75, 0.42], shafts: [0, 0.16], foliage: 0, stars: 0, wall: 0, grain: 0,
    key: ['#a9c4e0', '#ffe2bd'], keyPower: [1.5, 3.3], rim: ['#7fa6cf', '#ffb072'], rimPower: [1.7, 3.6],
    ambient: ['#5d7690', '#a9b9c4'], bounce: ['#28323a', '#7d6650'], ambientPower: [0.75, 1.15],
    motes: '#ffe3b8', moteGlow: [0.12, 0.55], text: ['#dfe8ec', '#2a3140'],
  },
  night: {
    label: 'Moonlit garden', swatch: ['#141a3c', '#cdd6f2'],
    top: ['#080b18', '#151c3a'], low: ['#1a2036', '#474f7a'],
    glow: ['#39447a', '#aebdf0'], glowAt: [0.56, 0.3], glowSize: [0.3, 0.42], disc: 1,
    mist: [0.4, 0.36], shafts: [0, 0.05], foliage: 0.35, stars: 1, wall: 0, grain: 0,
    key: ['#8ea6ea', '#cfdcff'], keyPower: [1.3, 2.9], rim: ['#6d86e6', '#a8beff'], rimPower: [2.0, 3.8],
    ambient: ['#2a3568', '#5767a8'], bounce: ['#0d1024', '#2a2850'], ambientPower: [0.8, 1.15],
    motes: '#ffd97a', moteGlow: [0.15, 1.6], text: ['#dbe2ff', '#eef1ff'],
  },
  plate: {
    label: 'Botanical plate', swatch: ['#a9b8b4', '#dfe3da'],
    top: ['#8c9f9f', '#cdd6cf'], low: ['#a7b6b2', '#dde1d8'],
    glow: ['#b4c1bc', '#eceee6'], glowAt: [-0.3, 0.35], glowSize: [0.6, 0.8], disc: 0,
    mist: [0.06, 0], shafts: [0, 0], foliage: 0, stars: 0, wall: 0.42, grain: 1,
    key: ['#e6f0f2', '#fff6e6'], keyPower: [2.7, 3.7], rim: ['#c4d6dc', '#fff0da'], rimPower: [0.6, 0.9],
    ambient: ['#a9b8bc', '#d2d8d2'], bounce: ['#66706c', '#9a988a'], ambientPower: [1.0, 1.25],
    motes: '#ffffff', moteGlow: [0, 0], text: ['#22302d', '#22302d'],
  },
};
export const DEFAULT_BACKDROP = 'dawn';
