import type { Env } from './environments'

/** Kinds of place each environment is known for, defined once for both OpenStreetMap services. */
export type ThemeId = 'beach' | 'island' | 'resort' | 'peak' | 'cablecar' | 'station' | 'village' | 'viewpoint' | 'lake' | 'park' | 'shopping' | 'museum' | 'worship' | 'monument' | 'waterfall' | 'reserve' | 'dune' | 'oasis' | 'camp' | 'fort' | 'more'
type Theme = { label: string; one: string; tags: [string, string[]][]; wikidata?: boolean; kind?: 'hotel'; category?: string; visit?: number; viewOnly?: boolean; order?: 'ele'; rich?: boolean; km?: number }
export const THEMES: Record<ThemeId, Theme> = {
  beach: { label: 'Beaches', one: 'Beach', tags: [['natural', ['beach']]], category: 'scenic', visit: 120 },
  island: { label: 'Islands', one: 'Island', tags: [['place', ['island', 'islet']]], category: 'scenic', visit: 180, km: 25 },
  resort: { label: 'Resorts', one: 'Resort', tags: [['leisure', ['resort']], ['tourism', ['resort']]], kind: 'hotel', km: 25 },
  peak: { label: 'Peaks', one: 'Peak', tags: [['natural', ['peak', 'volcano']]], viewOnly: true, order: 'ele', km: 15 },
  cablecar: { label: 'Cable cars', one: 'Cable car station', tags: [['aerialway', ['station']]], category: 'scenic', visit: 90, km: 15 },
  station: { label: 'Railway stations', one: 'Railway station', tags: [['railway', ['station', 'halt']]], viewOnly: true, km: 10 },
  village: { label: 'Villages', one: 'Village', tags: [['place', ['village', 'town']]], category: 'scenic', visit: 90, km: 20 },
  viewpoint: { label: 'Viewpoints', one: 'Viewpoint', tags: [['tourism', ['viewpoint']]], category: 'scenic', visit: 45, km: 15 },
  lake: { label: 'Lakes', one: 'Lake', tags: [['water', ['lake', 'reservoir', 'lagoon']]], category: 'scenic', visit: 90, km: 20 },
  park: { label: 'Parks', one: 'Park', tags: [['leisure', ['park', 'garden']]], wikidata: true, category: 'scenic', visit: 75 },
  shopping: { label: 'Shopping', one: 'Shopping', tags: [['shop', ['mall', 'department_store']], ['amenity', ['marketplace']]], category: 'shopping', visit: 90 },
  museum: { label: 'Museums', one: 'Museum', tags: [['tourism', ['museum', 'gallery']]], category: 'museum', visit: 120 },
  worship: { label: 'Temples and churches', one: 'Place of worship', tags: [['amenity', ['place_of_worship']]], wikidata: true, category: 'religious', visit: 60 },
  monument: { label: 'Monuments and ruins', one: 'Historic site', tags: [['historic', ['monument', 'ruins', 'archaeological_site', 'castle', 'fort', 'palace', 'city_gate']]], wikidata: true, category: 'history', visit: 75 },
  waterfall: { label: 'Waterfalls', one: 'Waterfall', tags: [['waterway', ['waterfall']]], category: 'scenic', visit: 60, km: 25 },
  reserve: { label: 'Parks and wildlife', one: 'Protected area', tags: [['boundary', ['national_park']], ['leisure', ['nature_reserve']]], category: 'scenic', visit: 240, km: 25 },
  dune: { label: 'Dunes', one: 'Dunes', tags: [['natural', ['dune', 'sand', 'desert']]], category: 'scenic', visit: 120, km: 25 },
  oasis: { label: 'Oases and springs', one: 'Water in the desert', tags: [['natural', ['oasis', 'spring']], ['water', ['oasis']]], category: 'scenic', visit: 60, km: 25 },
  camp: { label: 'Desert camps', one: 'Camp', tags: [['tourism', ['camp_site', 'camp_pitch', 'wilderness_hut']]], kind: 'hotel', km: 25 },
  // For villages and remote areas, where few places have a Wikidata entry: anything worth a visit that has a name.
  more: { label: 'Everything named', one: 'Place', rich: true, km: 25, tags: [['tourism', ['attraction', 'museum', 'gallery', 'viewpoint', 'zoo', 'aquarium', 'theme_park']], ['historic', ['castle', 'ruins', 'archaeological_site', 'monument', 'memorial', 'fort', 'church', 'monastery', 'lighthouse']], ['natural', ['beach', 'cave_entrance', 'hot_spring', 'geyser', 'arch']], ['waterway', ['waterfall']], ['leisure', ['nature_reserve', 'park', 'garden']], ['boundary', ['national_park']], ['amenity', ['place_of_worship']], ['man_made', ['lighthouse']]] },
  fort: { label: 'Forts', one: 'Fort', tags: [['historic', ['fort', 'castle', 'kasbah']]], category: 'history', visit: 90, km: 25 },
}
const BY_ENV: Record<Env, ThemeId[]> = {
  coast: ['beach', 'island', 'resort', 'viewpoint'],
  mountain: ['peak', 'cablecar', 'viewpoint', 'lake', 'village', 'station'],
  urban: ['park', 'shopping', 'museum', 'station'],
  heritage: ['worship', 'monument', 'museum'],
  nature: ['waterfall', 'reserve', 'viewpoint', 'lake'],
  desert: ['dune', 'oasis', 'camp', 'fort', 'viewpoint'],
}
/** All of the dominant environment's themes, then the two most telling ones of each secondary environment. */
export const themesFor = (envs: Env[]): ThemeId[] => [...new Set(envs.flatMap((e, i) => (i ? BY_ENV[e].slice(0, 2) : BY_ENV[e])))].slice(0, 8)
export const radiusFor = (kind: string, fallback: number) => Math.max(fallback, (THEMES[kind as ThemeId]?.km ?? 0) * 1000)
