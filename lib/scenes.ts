import type { Env } from './environments'

/**
 * How each environment is drawn. Every scene uses the same real terrain, imagery and map data; it changes the light,
 * which real features are brought forward, and how they are coloured. Heights are never exaggerated.
 */
export type Scene = {
  base: 'satellite' | 'map' // imagery resolves about 10 m, so streets and monuments read better as drawn geometry
  light: { sky: string; horizon: string; fog: string; ground: number }
  sat: { saturation: number; contrast: number; min: number; max: number }
  water: string; waterOverSat: number
  behind: string // shown until imagery arrives
  land: string; wood: string; grass: string; sand: string; rock: string; ice: string; park: string
  relief: { shadow: string; highlight: string; strength: number }
  building: [string, string, string, string] // by height: low, 40 m, 150 m, 400 m
  sun: { color: string; intensity: number; position: [number, number, number] }
  show: ('trails' | 'lifts' | 'transit' | 'parks' | 'peaks' | 'reefs' | 'ferries' | 'lots')[]
  legend: [string, string][] // what the drawn lines and tints mean
}
const alpine: Scene['show'] = ['trails', 'lifts', 'peaks']
export const SCENES: Record<Env | 'plain', Scene> = {
  coast: {
    base: 'satellite', light: { sky: '#3f9fdc', horizon: '#d9f3f6', fog: '#c9eef0', ground: 0.85 }, sat: { saturation: 0.22, contrast: 0, min: 0.06, max: 1 },
    water: '#1fb6bd', waterOverSat: 0.16, behind: '#123f59', land: '#f3ead6', wood: '#8fc79b', grass: '#cfe3b4', sand: '#f1dcae', rock: '#d8cfbe', ice: '#ffffff', park: '#9fd0a4',
    relief: { shadow: '#1c4a55', highlight: '#fff6e0', strength: 0.3 }, building: ['#fff6e6', '#f3e2c6', '#e6d5bb', '#d9c7ab'], sun: { color: '#fff3d6', intensity: 0.35, position: [1.3, 200, 35] },
    show: ['reefs', 'ferries', 'peaks'], legend: [['#ff8f7a', 'Coral reef'], ['#0c7fa0', 'Ferry route']],
  },
  mountain: {
    base: 'satellite', light: { sky: '#5b95cf', horizon: '#eef5fb', fog: '#dfeaf4', ground: 0.72 }, sat: { saturation: 0, contrast: -0.12, min: 0.14, max: 1 },
    water: '#3f8fb5', waterOverSat: 0.4, behind: '#5f7262', land: '#eef1ea', wood: '#6f9f83', grass: '#c3d8b2', sand: '#e6dfcb', rock: '#c9ccd0', ice: '#ffffff', park: '#a9cdb0',
    relief: { shadow: '#20344d', highlight: '#ffffff', strength: 0.5 }, building: ['#c79b6d', '#b98b60', '#a97e58', '#9b734f'], sun: { color: '#ffffff', intensity: 0.4, position: [1.4, 315, 40] },
    show: alpine, legend: [['#d4351c', 'Cable car or lift'], ['#7a1f5c', 'Railway'], ['#f2c230', 'Hiking trail']],
  },
  urban: {
    base: 'map', light: { sky: '#6fb2e6', horizon: '#f1f6fa', fog: '#e6eef5', ground: 0.9 }, sat: { saturation: 0, contrast: 0.05, min: 0.06, max: 1 },
    water: '#8cc6e4', waterOverSat: 0.3, behind: '#dfe5ea', land: '#eef1f4', wood: '#a5d3a4', grass: '#cbe6bd', sand: '#efe4c8', rock: '#dcdfe2', ice: '#ffffff', park: '#b4dcae',
    relief: { shadow: '#8896a6', highlight: '#ffffff', strength: 0.15 }, building: ['#dfe5ea', '#bfd0dd', '#8fb2c9', '#5d8fb0'], sun: { color: '#ffffff', intensity: 0.45, position: [1.3, 210, 40] },
    show: ['transit', 'parks', 'ferries', 'lots'], legend: [['#c2410c', 'Metro or light rail'], ['#7a1f5c', 'Railway'], ['#a5d3a4', 'Park']],
  },
  heritage: {
    base: 'map', light: { sky: '#8fbfe0', horizon: '#fbf0df', fog: '#f7ead6', ground: 0.88 }, sat: { saturation: 0.05, contrast: 0.05, min: 0.06, max: 1 },
    water: '#9cc9d6', waterOverSat: 0.3, behind: '#eee3d0', land: '#f8f1e5', wood: '#a9c48f', grass: '#d6e0b8', sand: '#efdfbd', rock: '#ddd3c4', ice: '#ffffff', park: '#c2d6a2',
    relief: { shadow: '#8a745c', highlight: '#fffaf0', strength: 0.25 }, building: ['#e2b58f', '#d39c74', '#c48861', '#b57853'], sun: { color: '#ffe9c4', intensity: 0.45, position: [1.4, 250, 50] },
    show: ['trails', 'parks', 'transit', 'lots'], legend: [['#a8611c', 'Walking street or path'], ['#c2d6a2', 'Garden or park']],
  },
  nature: {
    base: 'satellite', light: { sky: '#6aa8cf', horizon: '#e9f3ea', fog: '#d9e8dc', ground: 0.75 }, sat: { saturation: 0.08, contrast: -0.08, min: 0.1, max: 1 },
    water: '#2f86a3', waterOverSat: 0.35, behind: '#5d7a5c', land: '#eef0e0', wood: '#6fae78', grass: '#bfd9a0', sand: '#ebdfc0', rock: '#cfcdc4', ice: '#ffffff', park: '#94c79a',
    relief: { shadow: '#24392c', highlight: '#fbfff2', strength: 0.4 }, building: ['#d9c5a5', '#cbb592', '#bda683', '#ae9775'], sun: { color: '#fff7e2', intensity: 0.38, position: [1.4, 230, 45] },
    show: ['trails', 'parks', 'peaks'], legend: [['#f2c230', 'Trail'], ['#1c7a3f', 'Protected area']],
  },
  desert: {
    base: 'satellite', light: { sky: '#7fb6db', horizon: '#ffe9c9', fog: '#fbdcb0', ground: 0.7 }, sat: { saturation: -0.3, contrast: 0, min: 0, max: 0.96 },
    water: '#4aa3ad', waterOverSat: 0.45, behind: '#d9b27c', land: '#f6e4c3', wood: '#a8b878', grass: '#d8d69c', sand: '#f2cf94', rock: '#d9b98c', ice: '#ffffff', park: '#d4cf96',
    relief: { shadow: '#7a3d14', highlight: '#fff1d2', strength: 0.6 }, building: ['#e7c9a0', '#d9b88c', '#c9a679', '#b99468'], sun: { color: '#ffd9a0', intensity: 0.5, position: [1.4, 270, 62] },
    show: ['trails', 'parks', 'peaks'], legend: [['#f2c230', 'Track or trail'], ['#1c7a3f', 'Protected area']],
  },
  plain: {
    base: 'satellite', light: { sky: '#6fb0dd', horizon: '#eef4f8', fog: '#e2ebf1', ground: 0.8 }, sat: { saturation: 0, contrast: 0.05, min: 0.06, max: 1 },
    water: '#7dbbd8', waterOverSat: 0.35, behind: '#7d8f84', land: '#f2f3ee', wood: '#a9cfa5', grass: '#d3e4c0', sand: '#efe3c4', rock: '#d8d9d6', ice: '#ffffff', park: '#b9dab2',
    relief: { shadow: '#5b6b7b', highlight: '#ffffff', strength: 0.3 }, building: ['#e3e6e8', '#ccd5dc', '#b0c0cb', '#8fa7b7'], sun: { color: '#ffffff', intensity: 0.4, position: [1.3, 210, 40] },
    show: ['peaks'], legend: [],
  },
}
