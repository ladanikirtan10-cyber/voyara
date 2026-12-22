/** One line-drawn set, so every control in the product shares a hand. */
const D = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14m9 16-4-4',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6-6-6 6 6 6',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  plane: 'M10.5 13.5 3 11l1-2 8 .5L16.5 5c1.2-1.2 2.7-1.4 3.2-1s.2 2-1 3.200L14.500 11.500 15 19.500l-2 1-2.500-7-3.500 3.500.300 2.200-1.300 1.300-1.500-3-3-1.500 1.300-1.300 2.200.300z',
  bed: 'M3 19V6m0 9h18v4m0-4v-2a3 3 0 0 0-3-3h-7v5M7 12.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3',
  map: 'M9 4 3.500 6v14L9 18l6 2 5.500-2V4L15 6zm0 0v14m6-12v14',
  spark: 'M12 3c.800 5 3 7.200 8 8-5 .800-7.200 3-8 8-.800-5-3-7.200-8-8 5-.800 7.200-3 8-8m7 13.500c.200 1.600.900 2.300 2.500 2.500-1.600.200-2.300.900-2.500 2.500-.200-1.600-.900-2.300-2.500-2.500 1.600-.200 2.300-.900 2.500-2.500',
  pin: 'M12 21s7-6.300 7-11.500a7 7 0 1 0-14 0C5 14.700 12 21 12 21m0-9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5',
  layers: 'm12 4 9 5-9 5-9-5zm-9 9.500 9 5 9-5',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m3.500 5.500-2 5-5 2 2-5z',
  left: 'M4 12a8 8 0 1 0 2.600-5.900M4 4v5h5',
  right: 'M20 12a8 8 0 1 1-2.600-5.900M20 4v5h-5',
  up: 'M4 18h16M7 14l5-9 5 9',
  down: 'M4 6h16M7 10l5 9 5-9',
  play: 'M8 5.500v13l11-6.500z',
  pause: 'M8.500 5v14m7-14v14',
  camera: 'M4 8h3.500L9 5.500h6L16.500 8H20v11H4zm8 8.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7',
  fork: 'M7 3v7a2.500 2.500 0 0 0 5 0V3M9.500 3v18M17 21v-7h-2.500V7c0-2.500 1.200-4 2.500-4z',
  route: 'M6 21a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5m12-13a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M8.500 18.500H15a3.500 3.500 0 0 0 0-7H9a3.500 3.500 0 0 1 0-6h6.500',
  wallet: 'M4 7.500V18a2 2 0 0 0 2 2h14V9H5.500A1.500 1.500 0 0 1 4 7.500 2.500 2.500 0 0 1 6.500 5H18v4m-1.500 5.500h.010',
  heart: 'M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.400 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10',
  chat: 'M4 5h16v11H11l-4.500 4v-4H4z',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c5 5.500 5 12.500 0 18-5-5.500-5-12.500 0-18',
  menu: 'M4 8h16M4 16h16',
} as const
export type IconName = keyof typeof D
export const iconSvg = (n: IconName) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${D[n]}"/></svg>`
export const Icon = ({ name, className = 'size-5' }: { name: IconName; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}><path d={D[name]} /></svg>
)
