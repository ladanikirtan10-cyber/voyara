// Deep links to sites that show live prices. They carry the traveller's dates and party, and nothing is scraped.

type Party = { checkin: string; checkout: string; adults: number; childrenAges: number[]; rooms: number; currency: string }
export function hotelLink(name: string, city: string, q: Party) {
  const p = new URLSearchParams({ ss: [name, city].filter(Boolean).join(', '), checkin: q.checkin, checkout: q.checkout, group_adults: String(q.adults), group_children: String(q.childrenAges.length), no_rooms: String(q.rooms), selected_currency: q.currency })
  q.childrenAges.forEach((a) => p.append('age', String(a)))
  return `https://www.booking.com/searchresults.html?${p}`
}

/** Other places to look when the map lists nothing, or for homes and rooms it rarely covers. */
export function stayLinks(city: string, q: Party) {
  const guests = String(q.adults), kids = String(q.childrenAges.length)
  return [
    { name: 'Booking.com', url: hotelLink('', city, q) },
    { name: 'Google Hotels', url: `https://www.google.com/travel/search?${new URLSearchParams({ q: `places to stay in ${city}` })}` },
    { name: 'Airbnb', url: `https://www.airbnb.com/s/${encodeURIComponent(city)}/homes?${new URLSearchParams({ checkin: q.checkin, checkout: q.checkout, adults: guests, children: kids })}` },
  ]
}

export function flightLinks(q: { from: string; to: string; depart: string; return?: string; adults: number; childrenAges: number[]; cabin: string }) {
  const kids = q.childrenAges.length, cabin = q.cabin.replace('_', ' ')
  const text = `Flights from ${q.from} to ${q.to} on ${q.depart}${q.return ? ` through ${q.return}` : ' one way'} for ${q.adults} adults${kids ? ` ${kids} children` : ''} ${cabin}`
  return [
    { name: 'Google Flights', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(text)}` },
    { name: 'Kayak', url: `https://www.kayak.com/flights/${q.from}-${q.to}/${q.depart}${q.return ? `/${q.return}` : ''}${q.cabin === 'economy' ? '' : `/${q.cabin === 'premium_economy' ? 'premium' : q.cabin}`}/${q.adults}adults${kids ? `/children-${q.childrenAges.map((a) => (a < 2 ? '1L' : a)).join('-')}` : ''}` },
  ]
}

export const mapsLink = (pts: { lat: number; lng: number }[], mode: 'transit' | 'walking' | 'driving') => {
  const at = (p: { lat: number; lng: number }) => `${p.lat},${p.lng}`
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', origin: at(pts[0]), destination: at(pts.at(-1)!), travelmode: mode })}`
}
