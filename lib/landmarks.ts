import type { Place } from './types'

export type Landmark = Place & { slug: string; wiki: string; country: string; city: string; range: number; pitch: number }

// Curated index. Coordinates follow the linked Wikipedia article, or OpenStreetMap where that is too rounded; `visit` is an editorial planning estimate in minutes.
// A visit of 0 means the place takes a multi-day trek: it can be explored, never scheduled as a day visit.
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
male-friday-mosque|Malé Friday Mosque|Malé_Friday_Mosque|MV|Male|4.1781|73.5125|religious|45|600|55
hulhumale|Hulhumalé|Hulhumalé|MV|Male|4.2125|73.5400|scenic|120|4000|60
uluwatu-temple|Uluwatu Temple|Uluwatu_Temple|ID|Denpasar|-8.8289|115.0853|religious|120|1800|66
tanah-lot|Tanah Lot|Tanah_Lot|ID|Denpasar|-8.6211|115.0872|religious|90|1500|64
mount-batur|Mount Batur|Mount_Batur|ID|Ubud|-8.2389|115.3775|scenic|300|14000|70
ubud-monkey-forest|Ubud Monkey Forest|Ubud_Monkey_Forest|ID|Ubud|-8.5188|115.2584|scenic|90|900|58
phang-nga-bay|Phang Nga Bay|Phang_Nga_Bay|TH|Phuket|8.2833|98.6000|scenic|360|14000|68
maya-bay|Ko Phi Phi Le|Ko_Phi_Phi_Le|TH|Phuket|7.6789|98.7650|scenic|240|6000|66
vallee-de-mai|Vallée de Mai|Vallée_de_Mai|SC|Victoria|-4.3292|55.7375|scenic|150|3000|62
la-digue|La Digue|La_Digue|SC|Victoria|-4.3800|55.8467|scenic|300|9000|62
bom-jesus|Basilica of Bom Jesus|Basilica_of_Bom_Jesus|IN|Panaji|15.5009|73.9115|religious|60|700|55
fort-aguada|Fort Aguada|Fort_Aguada|IN|Panaji|15.4880|73.7630|history|75|1600|62
chapora-fort|Chapora Fort|Chapora_Fort|IN|Panaji|15.6061|73.7364|history|60|1500|64
oia|Oia|Oia,_Greece|GR|Firá|36.4617|25.3753|scenic|150|1800|66
akrotiri|Akrotiri|Akrotiri_(prehistoric_city)|GR|Firá|36.3514|25.4036|history|90|1200|58
staubbach-falls|Staubbach Falls|Staubbach_Falls|CH|Lauterbrunnen|46.5896|7.9055|scenic|60|2200|72
everest|Mount Everest|Mount_Everest|NP|Namche Bazar|27.9883|86.9253|scenic|0|15000|74
tengboche|Tengboche Monastery|Tengboche_Monastery|NP|Namche Bazar|27.8364|86.7640|religious|0|4000|72
boudhanath|Boudhanath|Boudhanath|NP|Kathmandu|27.7214|85.3619|religious|75|600|55
swayambhunath|Swayambhunath|Swayambhunath|NP|Kathmandu|27.7150|85.2900|religious|90|900|60
dal-lake|Dal Lake|Dal_Lake|IN|Srinagar|34.1200|74.8700|scenic|150|7000|70
shalimar-bagh|Shalimar Bagh|Shalimar_Bagh,_Srinagar|IN|Srinagar|34.1489|74.8730|history|75|1500|66
gulmarg|Gulmarg|Gulmarg|IN|Srinagar|34.0500|74.3800|scenic|300|7000|72
tre-cime|Tre Cime di Lavaredo|Tre_Cime_di_Lavaredo|IT|Cortina d'Ampezzo|46.6167|12.3000|scenic|300|6000|74
lake-braies|Lake Braies|Pragser_Wildsee|IT|Cortina d'Ampezzo|46.6947|12.0844|scenic|120|3500|70
marmolada|Marmolada|Marmolada|IT|Cortina d'Ampezzo|46.4347|11.8508|scenic|240|9000|74
kinkaku-ji|Kinkaku-ji|Kinkaku-ji|JP|Kyoto|35.0395|135.7285|religious|75|700|58
kiyomizu-dera|Kiyomizu-dera|Kiyomizu-dera|JP|Kyoto|34.9950|135.7850|religious|90|800|60
nijo-castle|Nijō Castle|Nijō_Castle|JP|Kyoto|35.0142|135.7475|history|90|1000|55
hagia-sophia|Hagia Sophia|Hagia_Sophia|TR|Istanbul|41.0083|28.9800|religious|90|800|58
topkapi-palace|Topkapı Palace|Topkapı_Palace|TR|Istanbul|41.0130|28.9840|history|180|1200|58
blue-mosque|Blue Mosque|Blue_Mosque,_Istanbul|TR|Istanbul|41.0053|28.9769|religious|60|800|58
goreme-open-air-museum|Göreme Open Air Museum|Churches_of_Göreme|TR|Göreme|38.6391|34.8456|history|120|900|60
derinkuyu|Derinkuyu Underground City|Derinkuyu_underground_city|TR|Göreme|38.3736|34.7351|history|90|700|55
grand-bazaar|Grand Bazaar|Grand_Bazaar,_Istanbul|TR|Istanbul|41.0106|28.9679|shopping|120|800|55
hawa-mahal|Hawa Mahal|Hawa_Mahal|IN|Jaipur|26.9239|75.8267|architecture|60|600|58
central-park|Central Park|Central_Park|US|New York City|40.7822|-73.9653|scenic|150|4500|58
times-square|Times Square|Times_Square|US|New York City|40.7575|-73.9858|shopping|60|900|62
empire-state-building|Empire State Building|Empire_State_Building|US|New York City|40.7483|-73.9856|architecture|90|1200|62
meeting-of-waters|Meeting of Waters|Meeting_of_Waters|BR|Manaus|-3.1367|-59.9047|scenic|240|14000|55
amazon-theatre|Amazon Theatre|Amazon_Theatre|BR|Manaus|-3.1303|-60.0233|architecture|75|700|55
skogafoss|Skógafoss|Skógafoss|IS|Selfoss|63.5321|-19.5111|scenic|60|2500|70
seljalandsfoss|Seljalandsfoss|Seljalandsfoss|IS|Selfoss|63.6158|-19.9928|scenic|60|2500|70
gullfoss|Gullfoss|Gullfoss|IS|Selfoss|64.3261|-20.1211|scenic|60|2500|68
geysir|Geysir|Geysir|IS|Selfoss|64.3137|-20.2995|scenic|75|1800|62
hallgrimskirkja|Hallgrímskirkja|Hallgrímskirkja|IS|Reykjavík|64.1417|-21.9266|religious|45|800|58
maasai-mara|Maasai Mara|Maasai_Mara|KE|Narok|-1.4900|35.1400|scenic|480|24000|66
nairobi-national-park|Nairobi National Park|Nairobi_National_Park|KE|Nairobi|-1.3733|36.8589|scenic|300|14000|62
lake-nakuru|Lake Nakuru|Lake_Nakuru|KE|Nakuru|-0.3667|36.0833|scenic|300|14000|66
arenal-volcano|Arenal Volcano|Arenal_Volcano|CR|La Fortuna|10.4625|-84.7033|scenic|240|9000|72
monteverde|Monteverde Cloud Forest Reserve|Monteverde_Cloud_Forest_Reserve|CR|La Fortuna|10.3025|-84.7956|scenic|240|8000|68
dubai-desert-reserve|Dubai Desert Conservation Reserve|Dubai_Desert_Conservation_Reserve|AE|Dubai|24.8270|55.6410|scenic|240|14000|66
erg-chebbi|Erg Chebbi|Erg_Chebbi|MA|Arfoud|31.1667|-3.9833|scenic|300|14000|70
ait-benhaddou|Aït Benhaddou|Aït_Benhaddou|MA|Ouarzazat|31.0472|-7.1289|history|150|1600|66
jaisalmer-fort|Jaisalmer Fort|Jaisalmer_Fort|IN|Jaisalmer|26.9127|70.9126|history|150|1200|62
hue-imperial-city|Imperial City of Huế|Imperial_City_of_Huế|VN|Huế|16.4697|107.5778|history|180|2200|56
`

export const LANDMARKS: Landmark[] = ROWS.trim().split('\n').map((r) => {
  const [slug, name, wiki, country, city, lat, lng, category, visit, range, pitch] = r.split('|')
  return {
    id: `lm:${slug}`, slug, name, wiki, country, city, lat: +lat, lng: +lng, category, visitMinutes: +visit || undefined, viewOnly: !+visit || undefined,
    range: +range, pitch: +pitch, kind: 'sight', source: 'Voyara index, after Wikipedia',
  }
})
export const landmark = (slug: string) => LANDMARKS.find((l) => l.slug === slug)

export const FEATURED = ['JP', 'FR', 'VN', 'CH', 'IT', 'AE', 'SG', 'IN', 'GB', 'ES', 'GR', 'EG', 'AU', 'PE', 'US', 'KH', 'BR', 'ZA', 'JO', 'CN', 'MV', 'ID', 'TH', 'SC', 'NP', 'TR', 'IS', 'KE', 'CR', 'MA']

// Government (or government-appointed) entry points. Rules change: the traveller must check there.
export const VISA_LINKS: Record<string, string> = {
  JP: 'https://www.mofa.go.jp/j_info/visit/visa/index.html', FR: 'https://france-visas.gouv.fr/', IT: 'https://vistoperitalia.esteri.it/',
  VN: 'https://evisa.gov.vn/', CH: 'https://www.sem.admin.ch/', AE: 'https://u.ae/', SG: 'https://www.ica.gov.sg/',
  IN: 'https://indianvisaonline.gov.in/', US: 'https://travel.state.gov/', GB: 'https://www.gov.uk/check-uk-visa',
  AU: 'https://immi.homeaffairs.gov.au/', EG: 'https://visa2egypt.gov.eg/', KH: 'https://www.evisa.gov.kh/',
  GR: 'https://www.mfa.gr/', ES: 'https://www.exteriores.gob.es/', ZA: 'https://www.dha.gov.za/', BR: 'https://www.gov.br/mre/',
}
