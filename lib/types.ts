export type LatLng = { lat: number; lng: number }

export type Stays = 'hotel' | 'resort' | 'hostel' | 'guesthouse' | 'apartment' | 'villa' | 'camp'
export type Place = LatLng & {
  id: string // provider id: "lm:<slug>", "osm:node/123", "wiki:123"
  name: string
  kind: 'sight' | 'restaurant' | 'hotel'
  category?: string
  openingHours?: string
  fee?: string // as published by the source, never inferred
  website?: string
  cuisine?: string
  diet?: string
  stars?: number
  address?: string
  visitMinutes?: number // editorial planning estimate
  elevation?: number // metres, as tagged by the source
  what?: string // plain description for lists, e.g. "Beach"
  stay?: Stays // for accommodation, as tagged by the source
  amenities?: string[]; minor?: boolean // a square, memorial or place of worship with no article: worth a stop, not a journey
  item?: string // Wikidata id, as tagged by the source: proof that an article is about this very place
  wiki?: string // title of its English Wikipedia article, when the source states one
  fame?: number // languages the source names it in, a steady measure of how widely a place is known
  viewOnly?: boolean // can be explored but not scheduled as a visit
  source: string
}

/** Anywhere a trip can stay. Positive ids are GeoNames; negative ones carry an OpenStreetMap or Wikivoyage id (see places.ts). */
export type City = LatLng & {
  id: number; name: string; country: string; population: number
  kind?: string // "village", "island", "national park"; absent for towns in the built-in list
  region?: string // state or province
  km?: number // rough distance from the centre to the edge
  guide?: string // exact Wikivoyage title, when that is where the place came from
}

export type Pace = 'relaxed' | 'balanced' | 'packed'
export type Style = 'budget' | 'premium' | 'luxury'

export type TripConfig = {
  startDate: string // YYYY-MM-DD
  originCity?: string
  originAirport?: string
  stops: { cityId: number; nights: number }[]
  adults: number
  childrenAges: number[]
  rooms: number
  currency: string
  budget?: number
  style: Style
  pace: Pace
  interests: string[]
  food?: 'any' | 'vegetarian' | 'vegan' | 'halal'
  transport?: 'public' | 'taxi' | 'car'
  include: string[] // place ids the traveller insists on
  exclude: string[]
  dayPace: Record<string, Pace> // day index -> override
}

/** `no road`: the router knows no road between the two, so the distance is a straight line and the time is not a drive. */
export type Basis = 'routed' | 'straight-line estimate' | 'no road'

export type Activity = {
  slot: 'morning' | 'afternoon' | 'evening'
  type: 'sight' | 'meal' | 'transfer' | 'rest'
  title: string
  start: string // HH:MM
  minutes: number
  place?: Place
  travel?: { km: number; minutes: number; basis: Basis }
  note?: string
}

export type Day = {
  index: number
  date: string
  cityId: number
  cityName: string
  kind: 'arrival' | 'full' | 'transfer' | 'departure'
  activities: Activity[]
}

export type PriceStatus = 'confirmed' | 'live_quote' | 'test_quote' | 'estimate' | 'user_entered' | 'unknown'

export type HotelOffer = {
  providerHotelId: string
  offerId: string
  name: string
  address: string
  lat?: number
  lng?: number
  photo?: string
  stars?: number
  rating?: number
  reviewCount?: number
  amenities: string[]
  room: string
  board?: string
  total: number
  perNight: number
  currency: string
  taxesIncluded?: number
  taxesExcluded: number // payable on top of total
  refundable?: boolean
  cancelBy?: string
  provider: 'LiteAPI'
  status: 'live_quote' | 'test_quote'
  retrievedAt: string
  expiresAt: string
  checkin: string
  checkout: string
  bookingUrl: string
  bookingLinkKind: 'partner booking' | 'search elsewhere'
}

/** A real hotel the traveller picked from the map. Any price on it is one they typed in. */
export type Stay = LatLng & {
  placeId: string
  name: string
  address?: string
  stars?: number
  perNight: number | null // all rooms, in `currency`
  total: number | null
  currency: string
  status: 'user_entered'
  checkin: string
  checkout: string
  bookingUrl: string
}

export type FlightSegment = {
  airline: string
  flightNumber: string
  from: string
  to: string
  departs: string
  arrives: string
}

export type FlightOffer = {
  offerId: string
  airline: string
  total: number
  currency: string
  tax?: number
  slices: { duration: string; stops: number; segments: FlightSegment[] }[]
  baggage: string[]
  refundable?: boolean
  changeable?: boolean
  provider: 'Duffel'
  status: 'live_quote' | 'test_quote'
  retrievedAt: string
  expiresAt: string
  bookingUrl: string
}
