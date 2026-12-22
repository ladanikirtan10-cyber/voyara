import type { Place } from './types'

export type Landmark = Place & { slug: string; wiki: string; country: string; city: string; range: number; pitch: number }

// Curated index. Coordinates follow the linked Wikipedia article; `visit` is an editorial planning estimate in minutes.
// slug | name | wikipedia title | country | base city | lat | lng | category | visit | camera range (m) | camera pitch
const ROWS = `
eiffel-tower|Eiffel Tower|Eiffel_Tower|FR|Paris|48.8584|2.2945|architecture|150|900|55
louvre|Louvre Museum|Louvre|FR|Paris|48.8611|2.3364|museum|210|900|55
notre-dame|Notre-Dame de Paris|Notre-Dame_de_Paris|FR|Paris|48.8530|2.3499|religious|75|600|58
arc-de-triomphe|Arc de Triomphe|Arc_de_Triomphe|FR|Paris|48.8738|2.2950|history|60|700|55
colosseum|Colosseum|Colosseum|IT|Rome|41.8902|12.4922|history|150|700|55
trevi-fountain|Trevi Fountain|Trevi_Fountain|IT|Rome|41.9009|12.4833|scenic|30|350|58
st-peters|St. Peter's Basilica|St._Peter's_Basilica|IT|Rome|41.9022|12.4533|religious|120|900|55
tokyo-tower|Tokyo Tower|Tokyo_Tower|JP|Tokyo|35.6586|139.7454|architecture|90|900|58
shibuya-crossing|Shibuya Crossing|Shibuya_Crossing|JP|Tokyo|35.6595|139.7005|shopping|60|600|58
senso-ji|Sensō-ji|Sensō-ji|JP|Tokyo|35.7148|139.7967|religious|90|600|55
mount-fuji|Mount Fuji|Mount_Fuji|JP|Tokyo|35.3606|138.7274|scenic|360|22000|72
fushimi-inari|Fushimi Inari-taisha|Fushimi_Inari-taisha|JP|Kyoto|34.9671|135.7727|religious|150|1200|62
burj-khalifa|Burj Khalifa|Burj_Khalifa|AE|Dubai|25.1972|55.2744|architecture|120|1800|62
palm-jumeirah|Palm Jumeirah|Palm_Jumeirah|AE|Dubai|25.1181|55.1333|scenic|150|9000|45
marina-bay-sands|Marina Bay Sands|Marina_Bay_Sands|SG|Singapore|1.2834|103.8607|architecture|120|1200|60
gardens-by-the-bay|Gardens by the Bay|Gardens_by_the_Bay|SG|Singapore|1.2847|103.8650|scenic|180|900|58
ha-long-bay|Hạ Long Bay|Hạ_Long_Bay|VN|Hanoi|20.9000|107.2000|scenic|480|14000|68
hoan-kiem-lake|Hoàn Kiếm Lake|Hoàn_Kiếm_Lake|VN|Hanoi|21.0288|105.8525|scenic|60|800|55
golden-bridge|Golden Bridge|Golden_Bridge_(Vietnam)|VN|Da Nang|15.9950|107.9965|scenic|240|1500|65
hoi-an|Hội An Ancient Town|Hội_An|VN|Da Nang|15.8770|108.3280|history|240|1100|55
independence-palace|Independence Palace|Independence_Palace|VN|Ho Chi Minh City|10.7770|106.6953|history|90|700|55
cu-chi-tunnels|Củ Chi tunnels|Củ_Chi_tunnels|VN|Ho Chi Minh City|11.0608|106.5286|history|240|1500|55
matterhorn|Matterhorn|Matterhorn|CH|Zermatt|45.9766|7.6585|scenic|300|9000|72
jungfraujoch|Jungfraujoch|Jungfraujoch|CH|Interlaken|46.5472|7.9806|scenic|360|9000|72
chapel-bridge|Chapel Bridge|Kapellbrücke|CH|Luzern|47.0517|8.3075|history|45|600|58
taj-mahal|Taj Mahal|Taj_Mahal|IN|Agra|27.1751|78.0421|history|180|900|58
amber-fort|Amber Fort|Amber_Fort|IN|Jaipur|26.9855|75.8513|history|150|1200|62
statue-of-liberty|Statue of Liberty|Statue_of_Liberty|US|New York City|40.6892|-74.0445|history|240|700|60
golden-gate-bridge|Golden Gate Bridge|Golden_Gate_Bridge|US|San Francisco|37.8199|-122.4783|architecture|90|3000|65
big-ben|Big Ben|Big_Ben|GB|London|51.5007|-0.1246|architecture|45|600|58
tower-of-london|Tower of London|Tower_of_London|GB|London|51.5081|-0.0759|history|180|600|55
sagrada-familia|Sagrada Família|Sagrada_Família|ES|Barcelona|41.4036|2.1744|religious|120|700|58
acropolis|Acropolis of Athens|Acropolis_of_Athens|GR|Athens|37.9715|23.7267|history|150|900|58
machu-picchu|Machu Picchu|Machu_Picchu|PE|Cusco|-13.1631|-72.5450|history|300|2500|68
giza-pyramids|Great Pyramid of Giza|Great_Pyramid_of_Giza|EG|Cairo|29.9792|31.1342|history|210|2000|62
sydney-opera-house|Sydney Opera House|Sydney_Opera_House|AU|Sydney|-33.8568|151.2153|architecture|120|900|60
christ-the-redeemer|Christ the Redeemer|Christ_the_Redeemer_(statue)|BR|Rio de Janeiro|-22.9519|-43.2105|religious|150|1600|66
angkor-wat|Angkor Wat|Angkor_Wat|KH|Siem Reap|13.4125|103.8670|religious|240|2200|58
table-mountain|Table Mountain|Table_Mountain|ZA|Cape Town|-33.9628|18.4098|scenic|210|8000|70
petra|Petra|Petra|JO|Amman|30.3285|35.4444|history|360|2500|62
mutianyu|Great Wall at Mutianyu|Mutianyu|CN|Beijing|40.4380|116.5619|history|240|3500|66
`

export const LANDMARKS: Landmark[] = ROWS.trim().split('\n').map((r) => {
  const [slug, name, wiki, country, city, lat, lng, category, visit, range, pitch] = r.split('|')
  return {
    id: `lm:${slug}`, slug, name, wiki, country, city, lat: +lat, lng: +lng, category, visitMinutes: +visit,
    range: +range, pitch: +pitch, kind: 'sight', source: 'Voyara index, after Wikipedia',
  }
})
export const landmark = (slug: string) => LANDMARKS.find((l) => l.slug === slug)

export const FEATURED = ['JP', 'FR', 'VN', 'CH', 'IT', 'AE', 'SG', 'IN', 'GB', 'ES', 'GR', 'EG', 'AU', 'PE', 'US', 'KH', 'BR', 'ZA', 'JO', 'CN']

// Government (or government-appointed) entry points. Rules change: the traveller must check there.
export const VISA_LINKS: Record<string, string> = {
  JP: 'https://www.mofa.go.jp/j_info/visit/visa/index.html', FR: 'https://france-visas.gouv.fr/', IT: 'https://vistoperitalia.esteri.it/',
  VN: 'https://evisa.gov.vn/', CH: 'https://www.sem.admin.ch/', AE: 'https://u.ae/', SG: 'https://www.ica.gov.sg/',
  IN: 'https://indianvisaonline.gov.in/', US: 'https://travel.state.gov/', GB: 'https://www.gov.uk/check-uk-visa',
  AU: 'https://immi.homeaffairs.gov.au/', EG: 'https://visa2egypt.gov.eg/', KH: 'https://www.evisa.gov.kh/',
  GR: 'https://www.mfa.gr/', ES: 'https://www.exteriores.gob.es/', ZA: 'https://www.dha.gov.za/', BR: 'https://www.gov.br/mre/',
}
