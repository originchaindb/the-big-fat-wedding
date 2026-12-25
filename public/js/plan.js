// Builds a wedding's starting plan. Pure: no storage, no network, no clock (today is passed in).
import { KINDS, clean } from './schema.js';

const DAY = 864e5, HORIZON = 300, SIDES = { 2: 'both', b: 'bride', g: 'groom' };
const num = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
const day = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const slug = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
const lines = (s) => s.trim().split('\n').map((l) => l.split('|').map((x) => x.trim()));

// off < 0 is days before the ceremony. When time is short, the last 60% of it keeps its normal
// dates and longer lead times are squeezed, in order, into the first 40%.
export function dueFor(date, off, today) {
  if (!date || !Number.isFinite(off)) return null;
  const end = num(date), now = num(today), left = end - now, far = Math.max(HORIZON, -off);
  let lead = -off;
  if (lead > 0 && left < far && lead > left * 0.6) lead = left * 0.6 + (lead - left * 0.6) * (left * 0.4) / (far - left * 0.6);
  return day(Math.max(now, end - Math.round(lead)));
}

// key | name | local name | stage | side | days from the wedding | about | setup
const GENERAL = lines(`
engagement | Engagement | Sagai | engagement | 2 | -120 | The two families agree the match in front of their relatives and bless the couple. | Seats for the couple in front, a table for gifts and sweets, and simple flowers behind.
ring | Ring exchange | | engagement | 2 | -120 | The couple put rings on each other, often on the same day as the engagement. | A small decorated tray for the rings, in a well lit place where everyone can see.
bride-family | Bride's family function | | pre-wedding | b | -4 | The bride's relatives gather for a meal, prayers or blessings before the wedding. | Comfortable chairs for elders and a simple meal at home or in a small hall.
groom-family | Groom's family function | | pre-wedding | g | -4 | The groom's relatives gather for a meal, prayers or blessings before the wedding. | Comfortable chairs for elders and a simple meal at home or in a small hall.
bride-party | Bride's party | | pre-wedding | b | -5 | A relaxed time for the bride with her friends and cousins. | Any place the bride enjoys. Good light for photos and food everyone can eat.
groom-party | Groom's party | | pre-wedding | g | -5 | A relaxed time for the groom with his friends and cousins. | Any place the groom enjoys. Good light for photos and food everyone can eat.
shastra | Family rituals | Shastra | pre-wedding | 2 | -3 | The small rituals each family keeps at home before the wedding. Your elders will know which ones. | A clean, quiet place at home with low seats and space for the elders.
mehendi | Mehendi | | pre-wedding | b | -2 | Henna is put on the bride's hands and feet. Family and friends have some too. | Low seats and cushions, good light, music and a fan. Keep tissues and drinks with straws near the bride.
haldi | Haldi | | pre-wedding | 2 | -1 | Family members put turmeric paste on the bride and the groom with their blessings. | Open space with a low stool, marigolds and a floor sheet. Keep water and towels near.
sangeet | Sangeet | | pre-wedding | 2 | -2 | An evening of songs and dances by both families. | A stage or clear floor, a sound system, lights and seats around the floor.
wedding | Wedding ceremony | | wedding | 2 | 0 | The couple are married in front of their families. | A clear way in for the couple, front seats for parents and elders, and shade, water and fans.
reception | Reception | | post-wedding | 2 | 1 | Family and friends meet the couple, wish them well and eat together. | A stage with seats for the couple, a clear line for guests, and a separate dining area.
send-off | Send-off | Vidaai | send-off | 2 | 0 | The families say goodbye as the couple leave for home. | A decorated car near the exit, with a clear path and space for close family.
`).map(([key, name, localName, stage, side, off, about, setup]) => ({ key, name, localName, stage, side: SIDES[side], off: +off, about, setup }));
const general = Object.fromEntries(GENERAL.map((g) => [g.key, g]));

// H Hindu, J Jain, S Sikh, M Muslim, C Christian, P Parsi, B Buddhist, N anything else or not chosen
// R a civil wedding before a Marriage Officer: a public servant, so no gift, no booking and no other registration
const FAITHS = [['H', /^hindu(?! law)/i], ['J', /^jain/i], ['S', /^sikh/i], ['M', /^(muslim|islam)/i], ['C', /^christian/i], ['P', /^(zoroastrian|parsi)/i], ['B', /^buddhis/i]];
const faithOf = (t) => t?.id === 'civil-court-wedding' ? 'R' : FAITHS.find(([, re]) => re.test(t?.faith || ''))?.[0] || 'N';

// title | side | area | days from ceremony | faiths (blank = all) | notes. "# key" starts a ceremony's list.
// For the whole wedding: +S only when one of the faiths is Sikh, -PR not when every faith is one of these.
// X two ceremonies, L two ceremonies under different marriage laws, T two traditions.
// {food} {decor} {music} {bride} {groom} {ask} are filled from the tradition, {register} from the state.
// Area `after` is for the days after the wedding (the page /after).
const TASKS = `
# *
Agree the budget and who pays for what | 2 | plan | -300 | | Talk openly and early. Write down what each family is happy to spend.
Fix the wedding date with both families | 2 | plan | -300 | | Check exams, leave, festivals and the health of close elders.
Ask the elders which customs to keep | 2 | plan | -270 | | {ask}
Choose one person from each family to lead | 2 | plan | -280 | | They answer questions, so the couple are not called for everything.
Visit and book the wedding venue | 2 | plan | -270 | | Ask about hours, rooms, power backup, parking, outside caterers and the refund rule.
Check the venue is easy for elders and wheelchairs | 2 | plan | -240 | | Look for a ramp, a lift, nearby toilets and chairs with backs.
Book the photographer and video team | 2 | plan | -210 | | Agree the days, hours, album and delivery date in writing.
Book the decorator | 2 | plan | -150 | | {decor}
Book musicians or a DJ | 2 | plan | -120 | | {music}
Ask the venue about sound, fire and crowd permissions | 2 | paperwork | -60 | | The venue or local police station can say what your city needs.
Book the bride's hair and makeup | b | plan | -150 | | Tell the artist about any skin allergy.
Do the bride's makeup trial | b | plan | -40
Book the groom's grooming | g | plan | -20 | -S
Book a turban tier, if wanted | g | plan | -20 | +S
Write the bride's side guest list | b | guests | -210 | | Start with close family, then friends, neighbours and colleagues.
Write the groom's side guest list | g | guests | -210 | | Start with close family, then friends, neighbours and colleagues.
Agree the final guest number with both families | 2 | guests | -150
Choose the invitation design and words | 2 | guests | -100 | | Ask an elder to check the names and their order.
Print the invitations | 2 | guests | -75 | | Check every name, date and address before printing.
Send invitations to all guests | 2 | guests | -40
Call guests who have not replied | 2 | guests | -15
Ask about wheelchairs, baby needs and other help | 2 | guests | -20
Choose return gifts for guests | 2 | shopping | -60
Pack return gifts and keep some extra | 2 | shopping | -7
Shortlist caterers and taste the food | 2 | food | -150
Book the caterer | 2 | food | -120 | | Agree the price per plate, the minimum plates and what happens with extra guests.
Ask both families about their food rules | 2 | food | -110 | | Ask about veg, Jain, halal, fasting days and allergies. Do not guess.
Fix the menu for each ceremony | 2 | food | -60 | | {food}
Arrange soft food for elders and small children | 2 | food | -20
Give the final plate count to the caterer | 2 | food | -7
Buy the bride's wedding outfit | b | shopping | -120 | | {bride}
Get the bride's blouses and outfits stitched | b | shopping | -75
Do the bride's last fitting with shoes and jewellery | b | shopping | -14
Buy the groom's wedding outfit | g | shopping | -100 | | {groom}
Do the groom's last fitting with shoes | g | shopping | -14
Buy clothes for parents and close family | 2 | shopping | -75
Choose the wedding rings and check the sizes | 2 | jewellery | -75
Choose the bride's jewellery | b | jewellery | -120 | | Check old family pieces first. Some may only need polishing.
Choose the groom's jewellery and accessories | g | jewellery | -60
Check the hallmark and bill for each gold piece | 2 | jewellery | -45 | | Look for the six-character HUID and keep every bill.
Decide who will keep the jewellery safe | 2 | jewellery | -10 | | Use a bank locker or one trusted person. Write down what goes out and comes back.
Collect ID, address and age proof for the couple | 2 | paperwork | -90 | | Keep passport photos and copies in the same folder.
Check how to register the marriage | 2 | paperwork | -60 | -PR | Ask the local marriage registrar which form, papers and witnesses you need.
Ask a lawyer about giving notice for a civil marriage | 2 | paperwork | -90 | L | Couples of different faiths often use the Special Marriage Act. It needs a notice of at least 30 days.
Agree the order of the two wedding ceremonies | 2 | plan | -200 | X | Ask both officiants what they allow, and leave time to rest and change clothes.
Explain each other's customs to both families | 2 | plan | -60 | T | A short note helps guests know what will happen and what to wear.
Book rooms for guests from other towns | 2 | travel | -100
Book train or flight tickets for close family | 2 | travel | -90
Collect arrival times from guests | 2 | travel | -15
Arrange pick-up from the station and airport | 2 | travel | -10
Book cars or buses between home, hotel and venue | 2 | travel | -45
Share the venue map and parking details | 2 | travel | -7
Plan the couple's trip, if they want one | 2 | travel | -90
Make a phone list of all vendors and helpers | 2 | plan | -10
Give each cousin or friend one clear job | 2 | plan | -14
Confirm time and place with every vendor | 2 | plan | -4
Keep a first aid box and daily medicines ready | 2 | plan | -3
Make a rain, heat and power cut plan | 2 | plan | -20
Return rented clothes, jewellery and decor | 2 | after | 2 | | Check each piece against the list, and ask for the deposit back.
Put the jewellery back in the locker | 2 | after | 3 | | Count each piece with the person who was keeping it.
Write down every gift and who gave it | 2 | after | 4 | | It makes the thank-you messages easy.
Check final bills and pay the vendors | 2 | after | 5 | | Ask for the last bill in writing, and keep every receipt.
Collect photos from family and friends | 2 | after | 7
Thank guests and helpers | 2 | after | 10
Register the marriage and collect the certificate | 2 | after | 14 | -PR | {register}
Registered? Check that the priest's certificate reached the Registrar, and get a certified copy | 2 | after | 14 | +P | The priest sends the certificate to the Registrar. You do not have to register a second time.
Get certified copies of the certificate | 2 | after | 7 | +R | The certificate you signed is the proof of your marriage. Nothing else has to be registered.
Get extra certified copies of the marriage certificate | 2 | after | 45 | -R | Banks, passports and visas often ask for one.
Choose photos and order the album | 2 | after | 30
Decide together whether anyone wants to change a name | 2 | after | 45 | | Nobody has to. Keeping your own name is just as good. If you do change it, ask the passport office and bank what they need first.
Review nominees for bank accounts and insurance | 2 | after | 60 | | Only if you want to. Your bank and insurer have the forms.
# engagement
Book a place for the engagement | 2 | plan | -40
Invite close family to the engagement | 2 | guests | -20
Choose clothes for the couple's engagement | 2 | shopping | -25
Plan the engagement meal | 2 | food | -15
Sweets, fruit and gift trays | 2 | need | -2
# ring
Try on the rings and check the fit | 2 | jewellery | -7
Ring tray and flowers | 2 | need | -2
# bride-family
Agree the day and place with the bride's elders | b | plan | -20
Call the bride's close relatives | b | guests | -14
Arrange a meal for the bride's relatives | b | food | -7
# groom-family
Agree the day and place with the groom's elders | g | plan | -20
Call the groom's close relatives | g | guests | -14
Arrange a meal for the groom's relatives | g | food | -7
# bride-party
Ask the bride what kind of party she wants | b | plan | -40
Book the place and invite the bride's friends | b | plan | -21
Arrange safe rides home for the bride's friends | b | travel | -3
# groom-party
Ask the groom what kind of party he wants | g | plan | -40
Book the place and invite the groom's friends | g | plan | -21
Arrange safe rides home for the groom's friends | g | travel | -3
# shastra
Ask elders which family rituals to keep | 2 | plan | -30
Items on the elders' list | 2 | need | -7
# mehendi
Book the mehendi artist | b | plan | -90 | | Ask for natural henna. Avoid black henna, which can hurt the skin.
Choose the bride's mehendi clothes | b | shopping | -30 | | Short or loose sleeves are easiest.
Plan finger food for the mehendi | b | food | -10
Henna cones and oil | b | need | -3
Cushions and low seats | b | need | -3
# haldi
Test the turmeric paste on a small patch of skin | 2 | plan | -4
Choose clothes for the haldi that can get stained | 2 | shopping | -20
Turmeric, oil and sandal paste | 2 | need | -3
Marigold flowers and a floor sheet | 2 | need | -1
Old towels and warm water | 2 | need | -1
# sangeet
Choose songs and who will dance | 2 | plan | -45
Practise the dances | 2 | plan | -20
Book sound, lights and a host for the sangeet | 2 | plan | -60
Choose clothes for the sangeet | 2 | shopping | -40
Plan dinner for the sangeet | 2 | food | -20
Playlist and a spare speaker | 2 | need | -2
# wedding
Book the date with the Marriage Officer | 2 | paperwork | -60 | R | Ask which days are free. The wedding must be within three months of the notice.
Pay the official fee and keep the receipt | 2 | paperwork | -45 | R | Pay only the fee on the list of the office. No gift is needed.
Ask three people to be your witnesses | 2 | guests | -30 | R | They sign with you, and bring their own identity papers.
Choose who will lead the ceremony | 2 | plan | -180 | N | This may be an elder, a priest or another person both families trust.
Ask the person leading the ceremony what to bring | 2 | plan | -30 | N
Items asked for by the person leading the ceremony | 2 | need | -5 | N
Gift or fee for the person leading the ceremony | 2 | need | -2 | N
Book the priest | 2 | plan | -180 | H | Ask which language he uses and if he can explain each step to guests.
Confirm the muhurtham with the priest | 2 | plan | -170 | H | The auspicious time. Some families call it muhurat, lagna or shubh ghadi.
Get the puja list from the priest | 2 | plan | -30 | H
Family names and gotra written down for the priest | 2 | need | -7 | HJ | Only what your family uses. Ask the elders to check the spellings.
Clean seats or mats for the priest and parents | 2 | need | -1 | HJ
Dakshina for the priest in an envelope | 2 | need | -2 | HJ
Check that the venue allows a small sacred fire | 2 | paperwork | -90 | HJ
Book the priest or Jain vidhikar | 2 | plan | -180 | J
Confirm the auspicious time | 2 | plan | -170 | J
Tell the caterer about Jain food rules | 2 | food | -90 | J | No root vegetables. Ask elders about eating before sunset.
Book the gurdwara for the Anand Karaj | 2 | plan | -180 | S | Ask what time the ceremony must finish and which papers they need.
Confirm the granthi and ragis with the gurdwara | 2 | plan | -60 | S
Arrange langar with the gurdwara | 2 | food | -45 | S
Tell guests to cover their heads and remove shoes | 2 | guests | -10 | S
Full names of the couple and parents for the granthi | 2 | need | -7 | S
Offering for the gurdwara, granthi and ragis | 2 | need | -2 | S
Book the qazi or imam for the nikah | 2 | plan | -120 | M
Agree the mehr and have it written down | 2 | paperwork | -60 | M | Mehr is the bride's right. She should know and agree the amount.
Prepare the nikahnama and check the names | 2 | paperwork | -30 | M
Confirm the witnesses for the nikah | 2 | guests | -14 | M
Plan prayer times and a clean prayer space | 2 | plan | -10 | M
Names and identity papers ready for the qazi | 2 | need | -7 | M
Table and good pens for signing the nikahnama | 2 | need | -1 | M
Fee or gift for the qazi | 2 | need | -2 | M
Meet the parish priest or pastor and book the church | 2 | plan | -240 | C
Ask the church about a marriage preparation course | 2 | plan | -150 | C
Collect baptism and other church papers | 2 | paperwork | -120 | C
Give the church the details for the banns | 2 | paperwork | -60 | C | Banns are often read on three Sundays. Your church will tell you.
Choose hymns and readings with the church | 2 | plan | -45 | C
Do a short practice at the church | 2 | plan | -3 | C
Witnesses told when to sign the church register | 2 | need | -3 | C
Church fee and a thank-you for the priest or pastor | 2 | need | -7 | C
Book the family priests for the Lagan | 2 | plan | -180 | P
Book the agiary or baug | 2 | plan | -240 | P | Ask who may enter the prayer areas, so guests know before the day.
Items the family priests ask for | 2 | need | -5 | P
Offering for the family priests | 2 | need | -2 | P
Book the monk or officiant | 2 | plan | -150 | B
Offering for the monk or officiant | 2 | need | -2 | B
Offerings, candles and flowers for the shrine | 2 | need | -3 | B
Plan how the groom and his family will arrive | g | travel | -60
Plan who will welcome the groom's family | b | guests | -14
Make a simple time plan for the wedding day | 2 | plan | -14 | | Add extra time for dressing, photos and traffic.
Seats for elders near the front | 2 | need | -2
Bag with spare clothes, medicines and chargers | 2 | need | -1
Breakfast and water for the couple | 2 | food | -1
# reception
Book the reception hall and stage | 2 | plan | -200
Choose clothes for the reception | 2 | shopping | -75
Fix the reception menu and serving style | 2 | food | -45
Make a list for family photos | 2 | plan | -7
Table for gifts, with someone to watch it | 2 | need | -2
# send-off
Decorate the car for the couple | 2 | travel | -2
Pack the bride's bags for her first few days | b | plan | -5
Prepare a warm welcome at the couple's home | 2 | plan | -3
Snacks and water for the journey | 2 | need | -1
`;
const TASK_LIST = [];
for (const line of TASKS.trim().split('\n')) {
  if (line[0] === '#') { TASK_LIST.at = line.slice(2); continue; }
  const [title, side, area, off, faiths = '', notes = ''] = line.split('|').map((x) => x.trim());
  TASK_LIST.push({ at: TASK_LIST.at, title, side: SIDES[side], area, off: +off, faiths, notes });
}

// name | side | for whom | ceremony | notes
const OUTFITS = lines(`
Bride's engagement outfit | b | Bride | engagement
Groom's engagement outfit | g | Groom | engagement
Bride's mehendi outfit | b | Bride | mehendi
Bride's haldi outfit | b | Bride | haldi
Groom's haldi outfit | g | Groom | haldi
Bride's sangeet outfit | b | Bride | sangeet
Groom's sangeet outfit | g | Groom | sangeet
Bride's wedding outfit | b | Bride | wedding | {bride}
Bride's blouse, veil or stole | b | Bride | wedding
Bride's shoes | b | Bride | wedding
Groom's wedding outfit | g | Groom | wedding | {groom}
Groom's shoes | g | Groom | wedding
Bride's outfit for the second ceremony | b | Bride | wedding-2
Groom's outfit for the second ceremony | g | Groom | wedding-2
Bride's reception outfit | b | Bride | reception
Groom's reception outfit | g | Groom | reception
Wedding clothes for the bride's parents | b | Bride's parents | wedding
Wedding clothes for the groom's parents | g | Groom's parents | wedding
`);
// name | side | category | for whom | ceremony | faiths | notes | skip when a ceremony already needs one of these (~ means or)
const SHOPPING = lines(`
Bride's makeup and skin care | b | Beauty | Bride
Groom's grooming kit | g | Beauty | Groom
Invitation cards | 2 | Invitations | Guests
Return gifts | 2 | Return gifts | Guests
Flowers for the wedding | 2 | Decor | | wedding
Puja items from the priest's list | 2 | Puja items | | wedding | H
Puja items from the priest's list | 2 | Puja items | | wedding | J | Ask for the Jain list.
Rumala for the gurdwara, if the family wishes | 2 | Other | | wedding | S | | r[au]mala
Head scarves for guests | 2 | Other | Guests | wedding | S | | head (cover~scar)
Dates or sweets to share after the nikah | 2 | Other | Guests | wedding | M | | \\bdates\\b(?!,)~sweets to share
Bride's bouquet | b | Decor | Bride | wedding | C | | bouquet
Printed order of service | 2 | Invitations | Guests | wedding | C | | programme~booklet~order of service
Suitcases and travel bags | 2 | Home | Bride and groom
Bed sheets and towels for the couple | 2 | Home | Bride and groom
`);
// Many Muslim families do not give gold to men, so the groom's gold is only for the others.
// name | side | metal | ceremony | faiths | skip when the tradition lists one of these (~ means or)
const JEWELS = lines(`
Bride's ring | b | gold | ring | | (?<!(toe~nose~ear~thumb)[ -]?)\\brings?\\b
Groom's ring | g | gold | ring | | (?<!(toe~nose~ear~thumb)[ -]?)\\brings?\\b
Mangalsutra or thali | b | gold | wedding | H | mangal~thali~thaali~tali\\b~minnu~pustelu~dejhoor
Bride's earrings | b | gold | wedding | | earring~jhum~buttalu~kaan~karan~thuriya
Bride's necklace | b | gold | wedding | | necklace~haram~ha+r\\b~ma+la\\b~choker~lacha~\\bset\\b~haram
Bride's bangles | b | gold | wedding | | bangle~cho+da~chud~kangan~bracelet~kada~\\bvala
Groom's chain or brooch | g | gold | wedding | | groom
`);

// Which of a tradition's ceremonies is which general one: [key, stage, sure match, likely match]
const WHOLE_N = /^wedding ceremony/i; // a plan with more than one faith's rites, or an elder-led one, keeps them all under one heading
const WHOLE = /\bnikah\b|anand karaj|anand riti|church wedding|marriage contract|^wedding ceremony/i;
const SAME = [
  ['match', 'match', /./, /./],
  ['engagement', 'engagement', /^(formal )?engagement|betrothal|ring ceremony/i, /^(?!.*(approval|procession|renaming|negotiation|planning|contract|yellow letter)).*/i],
  ['mehendi', 'pre-wedding', /^(?!newer).*(mehend|mehnd|mehand|henna|mylanchi|madaran|madaren)/i],
  ['haldi', 'pre-wedding', /^(turmeric (ceremony|day|days|paste|bath)|haldi(?! kutai))|pellikuthuru|manjha/i, /^(?!.*(pound|grind|making the|kutai|water blessing|nyotna|invitation|offering)).*(turmeric|haldi|halad|nalugu|pithi|arishina)/i],
  ['sangeet', 'pre-wedding', /sangeet|music.*night/i, /^(?!.*(devotional|village|walk|bath|husk|parch|morning|all-night|night of singing|rat[ij]+aga|ratjaga|ratijka)).*(songs|singing|dholki|song evening)/i],
  ['reception', '', /^reception(?! of)|walima|valima/i, /^(?!.*(groom's reception|bride's reception)).*reception(?! of)/i],
  ['send-off', 'send-off', /farewell|send-off|departure|entrusting/i, /bride|new home/i],
  ['welcome-home', 'post-wedding', /gr[iu]ha?prave|new home|groom's (home|house)|welcome home/i],
];
// Rites two traditions of one faith often share, so they are listed once
const RITES = [['kashi', /ka[sy]h?i\b/i], ['stars', /arundhati/i], ['tie', /tying.*(thali|mangalsutra|necklace|mangalya)|mangalsutra dharana/i], ['fire', /\bphera\b|\bphere\b|rounds of the|saptapadi/i], ['give', /kanyad/i], ['garlands', /garland|varmala|jaimala/i], ['bath', /\bbath\b/i], ['canopy', /canopy|auspicious pole/i], ['arrival', /baraa?t\b|groom's procession/i]];
const GUESS = { match: -180, engagement: -120, 'pre-wedding': -3, wedding: 0, 'send-off': 0, 'post-wedding': 1 };
const text = (c) => `${c.name} ${c.localName}`;

// The rite that is the marriage itself, for each faith, the surest words first. It becomes the wedding of the plan, so no made-up ceremony stands beside it.
const FIRE_ROUNDS = /(rounds of the (sacred )?fire|circling the fire|around the fire|fire rounds|phere\b|phera\b)/i;
const MAIN = {
  H: [/^(father )?(tying|ties) .*(thali|mangals|mangala|mangaly|kazhuthuru|marriage necklace|wedding necklace)/i, /main (wedding|marriage) rite|^marriage rites/i, FIRE_ROUNDS, /seven (steps|rounds)|saptapadi|\brounds\b/i, /\bfire\b/i, /joining (of )?hands|pouring (of )?(holy )?water|garland/i],
  J: [FIRE_ROUNDS, /\brounds\b/i], S: [/anand/i], M: [/nikah/i],
  C: [/church (wedding|service)/i, /tying the minnu/i, /consent and vows|solemnisation/i],
  P: [/ashirv?w?ad/i], B: [/main marriage rite|marriage rite|^wedding at/i, /\bvows\b/i, /blessing|prayers for the couple/i], R: [/declaration/i],
  N: [/^(the )?main (marriage|wedding)? ?(rite|ceremony)|^wedding rites|^marriage (ceremony|before)|joining hands and seven rounds|^vows at|^declaration|^synagogue wedding/i, /^tying the mangalya|^blessing the couple \(muhurtha|^blessings, wine and ring/i, /\brounds\b|^(garlands and |oil and )?sindoor|^vermilion ceremony/i, /^blessing the couple$|^joining and blessing|^rings or|^final agreement|^post of agreement|uncles' covenant|^blessing at|^village gathering, blessing/i],
};
function mainRite(list, f, faith) {
  if (/two faiths/i.test(faith || '')) return null;   // several marriages: the wedding is the day that holds them
  const all = list.filter((c) => c.stage === 'wedding' && !c.key);
  for (const can of [all.filter((c) => !c.off), all]) for (const re of MAIN[f] || []) { const hit = can.find((c) => re.test(c.name)) || (f === 'N' ? null : can.find((c) => re.test(c.localName))); if (hit) return hit; }
  return null;
}
// Notes about the sources in the traditions never reach a family: "We did not find...", "(not confirmed)", "the source says".
const ASIDE = /(did|could) not find|(was|were) not found|we found no|no clear source|written source|opened source|sources? (opened|differ|describe|name|itself)|to be confirmed|not (been )?confirmed|to confirm\)|must be confirmed|in the sources|(in|other|different) sources|one account|source (account|describes|places|puts|itself)|\baccount (comes|places)|researchers note|research institute|not recorded for|not documented/i;
const said = (text) => (text || '').replace(/\s*\([^()]*\)/g, (p) => (ASIDE.test(p) || /suggestion|in the source|local name/i.test(p) ? '' : p)).replace(/\b(planning |design )?suggestion: */gi, '').replace(/described by the source as past practice/gi, 'An older custom')
  .split(/(?<=[.!?;])\s+|\n/).filter((s) => !ASIDE.test(s)).map((s) => s.trim()).filter(Boolean).join(' ').replace(/;$/, '.').replace(/^./, (x) => x.toUpperCase());
const ASK_THEM = 'Ask the family what is usual.';

function readTradition(t) {
  const list = (t?.ceremonies || []).filter((c) => c?.name && KINDS.ceremony.f.stage.o.includes(c.stage)).map((c) => {
    const localName = /not (confirmed|found|recorded|given|known|stated)/i.test(c.localName || '') ? '' : said(c.localName);
    return { name: c.name, localName, stage: c.stage, side: ['bride', 'groom'].includes(c.side) ? c.side : 'both', off: Number.isInteger(c.daysFromWedding) ? c.daysFromWedding : null, about: said(c.what), setup: said(c.setup), needs: (c.needs || []).filter((n) => typeof n === 'string' && n.trim() && !/^((no|none|nothing)\b|to be confirmed|only if the family)/i.test(n.trim())), key: '', own: true };
  });
  for (const [key, stage, sure, likely] of SAME) {
    const can = list.filter((c) => !c.key && (!stage || c.stage === stage));
    const hit = can.find((c) => sure.test(c.name) || sure.test(c.localName)) || (likely && can.find((c) => likely.test(text(c))));
    if (hit) { hit.key = key; hit.off ??= general[key]?.off ?? null; }
  }
  const f = faithOf(t), whole = list.find((c) => c.stage === 'wedding' && !c.key && (f === 'N' ? WHOLE_N.test(c.name) : WHOLE.test(c.name) || WHOLE.test(c.localName))) || mainRite(list, f, t?.faith);
  if (whole) { whole.key = 'wedding'; whole.off = 0; }
  else {
    const at = list.findIndex((c) => c.stage === 'wedding');
    list.splice(at < 0 ? list.length : at, 0, { ...general.wedding, needs: [], own: true });
  }
  const used = new Set(list.map((c) => c.key));
  for (const c of list) {
    if (c.key) continue;
    c.extra = true;
    c.rite = RITES.find(([, re]) => re.test(text(c)))?.[0];
    let k = slug(c.name), n = 2;
    while (used.has(k)) k = `${slug(c.name)}-${n++}`;
    used.add(c.key = k);
  }
  return list;
}

const uniq = (list, by) => { const seen = new Set(); return list.filter((x) => { const k = slug(by(x)); return k && !seen.has(k) && seen.add(k); }); };
const joinNames = (a, b) => uniq([a.localName, b.localName || b.name].flatMap((n) => (n || '').split(' / ')), (n) => n.replace(/\(.*?\)/g, '')).join(' / ');

function merge(first, second, sameFaith, t1, t2) {
  const out = first.map((c) => ({ ...c })), taken = new Set();
  for (const c of second) {
    const twin = out.find((o) => o.own && !taken.has(o) && (
      (!c.extra && o.key === c.key && (c.key !== 'wedding' || sameFaith))
      || (c.stage === o.stage && c.extra && o.extra && (slug(c.name) === slug(o.name) || (c.localName && slug(c.localName) === slug(o.localName)) || (sameFaith && c.rite && c.rite === o.rite)))));
    if (twin) {
      taken.add(twin);
      Object.assign(twin, { localName: twin.key === 'wedding' && !c.localName ? twin.localName : joinNames(twin, c), needs: uniq([...twin.needs, ...c.needs], (n) => n), side: twin.side === c.side ? c.side : 'both', off: twin.off ?? c.off });
      if (c.about && c.about !== twin.about) twin.about += `\n\n${t2.name}: ${c.about}`;
      continue;
    }
    let key = c.key === 'wedding' ? 'wedding-2' : c.key;
    for (let n = 2; out.some((o) => o.key === key); n++) key = `${c.key}-${n}`;
    out.push({ ...c, key, second: true });
  }
  if (!sameFaith) for (const [k, t] of [['wedding', t1], ['wedding-2', t2]]) {
    const c = out.find((o) => o.key === k);
    if (c && c.name !== t.name) { c.localName ||= c.name === general.wedding.name ? '' : c.name; c.name = t.name; }
  }
  const order = KINDS.ceremony.f.stage.o;
  return out.map((c, i) => [c, i]).sort(([a, i], [b, j]) => order.indexOf(a.stage) - order.indexOf(b.stage) || i - j).map(([c]) => c);
}

const same = (a, b) => a && b && (a === b || (a.id && a.id === b.id));

// Every ceremony a family can pick from. `on` = in the plan unless they say otherwise.
export function ceremonyChoices(tradition, second) {
  if (!tradition && second) [tradition, second] = [second, null];
  if (same(tradition, second)) second = null;
  if (!tradition) return GENERAL.map((g) => ({ ...g, needs: [], on: true }));
  let list = readTradition(tradition);
  if (second) list = merge(list, readTradition(second), faithOf(tradition) === faithOf(second) && faithOf(tradition) !== 'N', tradition, second);
  list = list.map((c) => ({ ...c, on: true }));
  for (const g of GENERAL) {
    if (list.some((c) => c.key === g.key) || g.key === 'ring' || g.key === 'shastra') continue;
    const at = list.findLastIndex((c) => KINDS.ceremony.f.stage.o.indexOf(c.stage) <= KINDS.ceremony.f.stage.o.indexOf(g.stage));
    list.splice(at + 1, 0, { ...g, localName: '', needs: [], on: g.key === 'reception' || (g.key === 'engagement' && !list.some((c) => c.stage === 'engagement')) });
  }
  return list;
}

// Keeps exactly the ones asked for, by our keys or a tradition's ceremony names. The wedding itself always stays.
function pick(choices, wanted) {
  const want = new Set((wanted || []).filter((x) => typeof x === 'string').map(slug));
  const names = (c) => [c.key, slug(c.name), slug(c.localName)].filter(Boolean);
  if (!choices.some((c) => names(c).some((n) => want.has(n)))) return choices.filter((c) => c.on);
  return choices.filter((c) => /^wedding(-2)?$/.test(c.key) || names(c).some((n) => want.has(n)));
}

const FRESH = /flower|petal|garland|jasmine|marigold|leaf|leaves|milk|curd|yogh?urt|sweet|fruit|banana|food|meal|snack|refreshment|sherbet|bouquet|cake|water\b/i;
const EARLY = /\bring|necklace|bangle|mangals|mangaly|thali\b|minnu|jewel|gold|silver|cloth(es|ing)|sari|saree|dhoti|outfit|turban|sehra|sherwani|veil|identity|papers|document|certificate|goldsmith/i;
const BOOK = /booking|booked|licen[cs]ed|musician|\bband\b|\bdhol\b|artist|nadaswaram|singer|horse|mare\b|\bcar\b|transport|priest$|qazi|caterer|\bhall\b|permission|ragis|choir/i;
const COVERED = /^(the )?(priest|priests?'? ?booking|caterer|hall|venue|wedding hall|dinner|church booking|gurdwara booking|qazi( booked in advance| or maulvi)?|fire permission|items the priest lists|puja items|agreed mehr|written mehr amount|mehr agreed and written down|mehr|mahr \(often gold\)|nikahnama|nikahnama and identity papers|qazi or imam|kazi|maulana|mahr|qazi, maulvi or maulana of the family's school|witnesses|minister|pastor|officiant|(small )?church booking|family priest|stage|none)$/i;
const needOff = (n) => (BOOK.test(n) ? -45 : EARLY.test(n) ? -30 : FRESH.test(n) ? -1 : -5);
const upper = (s) => s.trim().replace(/^./, (x) => x.toUpperCase());
const bad = /dowry|dahej/i, familyChoice = /alcohol|liquor|\bbeer\b|\bwine\b|toddy|\bfeni\b|rice beer|handia|\bmeat|mutton|chicken/i; // left to each family's own menu

const FIRE = /\bfire\b|homa|havan|\bhom\b|\bagni/i, TIED = /mangals|mangaly|\bthaa?li ?(kettu|on|\(|tie|tying|thread)|(tying|ties|tie) the thaa?li|gold thaa?li|\btaali\b|thirumang|pustelu/i;

// An undated ceremony gets a fraction as `off`: it says where it belongs in the order, never a date. Whole numbers are real days.
function placed(list) {
  return list.map((c) => ({ ...c })).map((c, i, all) => {
    if (c.off !== null) return c;
    const before = all[i - 1], after = all.slice(i + 1).find((x) => x.off !== null && x.stage === c.stage);
    c.off = before?.stage === c.stage ? before.off + 0.01 : Math.min(after ? after.off : 400, GUESS[c.stage]) - 0.5;
    c.off = Math.round(c.off * 100) / 100;
    return c;
  });
}
// Oldest first, with undated ceremonies where they belong. Takes plain rows or { data }.
export function inOrder(ceremonies, weddingDate) {
  const of = (c) => c.data || c, main = weddingDate || of(ceremonies.find((c) => of(c).key === 'wedding') || {}).date, zero = main ? num(main) : 0;
  const at = (c) => { const { date, off, stage } = of(c); return date && main ? num(date) - zero : Math.floor(off ?? GUESS[stage] ?? 0); };
  return [...ceremonies].sort((a, b) => at(a) - at(b) || (of(a).time || '99').localeCompare(of(b).time || '99') || (a.id < b.id ? -1 : 1));
}

// state | task | area | days from the wedding | notes. Sources: public/data/legal.json for Goa; southandaman.nic.in marriage registration page.
const PLACES = lines(`
Andaman and Nicobar Islands | Ask the resort about beach permission in writing | paperwork | -120 | Ask which part of the beach you may use, and about lights, litter and turtle nesting.
Andaman and Nicobar Islands | Plan ferries for guests, with a spare day | travel | -100 | Rain from May to September can stop the ferries. December to February is the busiest time.
Andaman and Nicobar Islands | Check the stay rule before registering the marriage here | paperwork | -150 | The South Andaman office asks both people for proof of more than 30 days in the district. You may prefer to register at home.
Andaman and Nicobar Islands | Keep an indoor place ready in case of wind or rain | plan | -30
Goa | Start the civil registration with the Goa registrar | paperwork | -75 | It takes two visits, with a wait of about 15 days between them, and asks about residence in Goa. Visiting couples can ask if it is simpler to register at home.
`).map(([state, title, area, off, notes = '']) => [state, title, area, +off, notes]);

// How long each state gives to register, from public/data/legal.json (checked December 2026). States that are not here gave no clear limit.
// state | days after the wedding | faiths (blank = all) | notes
const REGISTER = lines(`
Kerala | 45 | | Go to the local body of the place where the wedding was held.
Maharashtra | 90 | HMSJB | Three witnesses come with you.
Tamil Nadu | 30 | S | This is for an Anand Karaj under the state's 2026 rules.
Tamil Nadu | 90
Puducherry | 30 | S | This is for an Anand Karaj under the 2025 rules.
Rajasthan | 30
Uttarakhand | 60 | | You can apply on ucc.uk.gov.in. Scheduled Tribes are exempt from this code, so ask the registrar which rule applies to you.
Gujarat | 60 | | A new law gives this limit. Ask if it has started. Scheduled Tribes are exempt from this code, so ask the registrar which rule applies to you.
Assam | 60 | | A new law is reported to give this limit. Ask if it has started. Scheduled Tribes are exempt from this code, so ask the registrar which rule applies to you.
Meghalaya | 60 | | Later than that there is a fine.
Delhi | 60 | | Ask the SDM office.
Punjab | 90 | S | This is for an Anand Karaj.
Haryana | 30 | S | This is for an Anand Karaj.
Jammu and Kashmir | 30 | M | This is for a nikah. Ask if it is still the working rule.
Goa | | | In Goa the civil registration is the legal marriage, and part of it comes before the wedding. If that is finished, collect your certificate.
`);
function registerNote(state, faiths) {
  const [, days, , more = ''] = REGISTER.find(([s, , f = '']) => s === state && (!f || faiths.every((x) => f.includes(x)))) || [];
  return [days ? `In ${state} the time limit we found is ${days} days after the wedding.` : more ? '' : 'Go in the first weeks. Many states have a time limit.', more, 'Take age and address proof, photos, the invitation and your witnesses. Rules change, so check with your registrar.'].filter(Boolean).join(' ');
}

export function buildPlan({ wedding = {}, tradition = null, second = null, today }) {
  if (!tradition && second) [tradition, second] = [second, null];
  if (same(tradition, second)) second = null;
  const items = [], date = wedding.date || null, ids = {};
  const trads = [tradition, second].filter(Boolean), faiths = trads.length ? [...new Set(trads.map(faithOf))] : ['N'];
  const push = (kind, data) => {
    // The database lists by id, so ids that count up keep the ceremonies of one day in their natural order.
    const f = KINDS[kind].f, id = items.length.toString(16).padStart(4, '0') + crypto.randomUUID().slice(4);
    for (const k in data) {
      const max = f[k].max || 60;
      if (typeof data[k] === 'string' && data[k].length > max) data[k] = data[k].slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
    }
    items.push({ id, kind, data: clean(kind, data).data });
    return id;
  };
  const each = (get, label = true, none = '') => uniq(trads.map((t) => ({ t, v: said(get(t)) || (get(t) ? none : '') })).filter((x) => x.v), (x) => x.v).map((x, _, all) => (label && all.length > 1 ? `${x.t.name}: ${x.v}` : x.v)).join('\n');
  const few = (list, n) => (Array.isArray(list) ? list.slice(0, n).join(', ') : '');
  const asks = (list) => uniq(list.flatMap((t) => t.askElders || []), (q) => q).join('\n');
  const flowers = (t) => (t.decor?.flowers || []).map(said).filter(Boolean);
  const fills = {
    ask: asks(trads),
    food: each((t) => [t.food?.style, few(t.food?.dishes, 12) && `Dishes to think about: ${few(t.food.dishes, 12)}`].filter(Boolean).join('. ').replace('..', '.')),
    decor: each((t) => [t.decor?.mandap, t.decor?.entrance, few(flowers(t), 6) && `Flowers: ${few(flowers(t), 6)}.`].filter(Boolean).join(' ')),
    music: each((t) => few((t.music || []).map(said).filter(Boolean), 6)),
    register: registerNote(wedding.state, faiths),
    bride: each((t) => t.attire?.bride, true, ASK_THEM), groom: each((t) => t.attire?.groom, true, ASK_THEM),
  };
  const fill = (s = '') => s.replace(/\{(\w+)\}/g, (_, k) => fills[k] || '');

  const chosen = placed(pick(ceremonyChoices(tradition, second), wedding.ceremonies)), bases = {};
  const words = (t) => JSON.stringify([t.ceremonies, t.jewellery]), says = (f, re) => trads.some((t) => f.includes(faithOf(t)) && re.test(words(t)));
  for (const c of chosen) {
    const main = c.key === 'wedding' || c.key === 'wedding-2';
    const at = Number.isInteger(c.off) ? dueFor(date, c.off, today) : null;
    bases[c.key] = dueFor(date, c.off, today);
    ids[c.key] = push('ceremony', { name: c.name, localName: c.localName, stage: c.stage, key: c.key, side: c.side, off: c.off, date: at, about: bad.test(c.about) ? '' : c.about, setup: c.setup, ask: main ? asks(chosen.some((x) => x.key === 'wedding-2') ? [c.key === 'wedding' ? tradition : second] : trads) : '' });
  }
  const two = 'wedding-2' in ids, mains = [['wedding', faithOf(tradition)], ...(two ? [['wedding-2', faithOf(second)]] : [])];
  // In Kargil the nikah is read well before the wedding day, so its tasks go there.
  const early = chosen.find((c) => c.stage === 'engagement' && /\bnikah\b/i.test(c.localName) && /contract/i.test(c.name));
  const ledAt = (k, f) => (f === 'M' && early && !!early.second === (k === 'wedding-2') ? early.key : k);
  const mainKey = (f) => ledAt(mains.find(([, x]) => x === f)?.[0] || 'wedding', f);
  const books = {};
  for (const [k, f] of mains) {
    if (f === 'R') continue;
    const t = k === 'wedding-2' ? second : tradition, [role, name] = leader(t);
    const led = chosen.filter((c) => c.key === ledAt(k, f) || (two ? c.key === k || (c.stage === 'wedding' && !!c.second === (k === 'wedding-2')) : c.stage === 'wedding') || (f !== 'N' && !!c.second === (k === 'wedding-2') && c.needs.some((n) => PRIEST.test(n.trim()))));
    books[k] = push('booking', { name, role, ceremonies: led.map((c) => ids[c.key]).slice(0, 60), status: 'looking' });
  }
  const bookOf = (c) => books[c.second && two ? 'wedding-2' : 'wedding'];
  const seen = new Set();
  const task = (at, title, side, area, off, notes = '', booking = null) => {
    const k = `${at} ${slug(title)}`;
    if (seen.has(k) || bad.test(title)) return;
    seen.add(k);
    push('task', { title, ceremony: ids[at] || null, side, area, off, due: dueFor(at === '*' ? date : bases[at], off, today), notes, ...(booking && { booking }) });
  };
  for (const c of chosen) for (const n of c.needs) {
    if (familyChoice.test(n)) continue;
    if (COVERED.test(n.trim()) && (c.key.startsWith('wedding') || c.key === 'reception' || c.stage === 'wedding')) continue;
    if (PRIEST.test(n.trim())) { task(c.key, 'Ask the priest to come for this ceremony', c.side, 'need', -30, '', bookOf(c)); continue; }
    task(c.key, upper(n), c.side, 'need', needOff(n), '', ASKED.test(n) ? bookOf(c) : null);
  }
  const byKey = Object.fromEntries(chosen.map((c) => [c.key, c]));
  for (const t of TASK_LIST) {
    if (t.at !== '*' && !ids[t.at]) continue;
    if (date && /^Fix the wedding date/.test(t.title)) continue;
    if (t.area === 'need' && t.at !== 'wedding' && byKey[t.at]?.needs.length) continue;
    if (t.faiths === 'X' ? !two : t.faiths === 'L' ? !two || mains.every(([, f]) => 'HJSB'.includes(f)) || faiths.includes('R') : t.faiths === 'T' ? trads.length < 2 : false) continue;
    const wide = /^([XLT]?$|[+-])/.test(t.faiths), some = t.faiths.slice(1);
    if (t.faiths[0] === '+' && !faiths.some((f) => some.includes(f))) continue;
    if (t.faiths[0] === '-' && faiths.every((f) => some.includes(f))) continue;
    if (/sacred fire/.test(t.title) && !says('HJ', FIRE)) continue;
    const at = wide ? [t.at] : mains.filter(([, f]) => t.faiths.includes(f)).map(([k]) => k);
    for (const k of at) task(ledAt(k, /M/.test(t.faiths) && 'M'), t.title, t.side, t.area, t.off, fill(t.notes), t.area === 'need' && !wide ? books[k] : null);
  }
  for (const [state, title, area, off, notes] of PLACES) if (state === wedding.state) task('*', title, 'both', area, off, notes);

  for (const [name, side, forWhom, at, notes = ''] of OUTFITS) if (ids[at]) push('outfit', { name, side: SIDES[side], forWhom, ceremony: ids[at], notes: fill(notes) });
  for (const [name, side, category, forWhom, at = '', only = '', notes = '', have = ''] of SHOPPING) {
    if ((at && !ids[at]) || (only && !faiths.includes(only))) continue;
    if (have && chosen.some((c) => c.needs.some((n) => new RegExp(have.replaceAll('~', '|'), 'i').test(n)))) continue;
    push('item', { name, side: SIDES[side], category, forWhom, ceremony: ids[only ? mainKey(only) : at] || null, notes });
  }
  const jewels = uniq(trads.flatMap((t) => (t.jewellery || []).filter((j) => j?.name && !bad.test(j.note || '')).map((j) => ({ ...j, f: faithOf(t) }))), (j) => j.name);
  const muslim = faiths.includes('M'), ringsAt = faiths.every((f) => 'HJSM'.includes(f)) && ids.engagement ? 'engagement' : 'wedding', many = jewels.filter((j) => j.who === 'bride').length > 2;
  for (const [name, side, metal, at, only = '', have = ''] of JEWELS) {
    if (only ? !says(only, TIED) : many && /^Bride's (earrings|necklace|bangles)/.test(name)) continue; // many regions have no mangalsutra
    const re = new RegExp(have.replaceAll('~', '|'), 'i');
    if ((only ? jewels.filter((j) => j.f === only) : jewels).some((j) => re.test(have === 'groom' ? j.who || '' : only ? `${j.name} ${j.note || ''}` : j.name))) continue;
    if (muslim && /^Groom's chain/.test(name)) continue;
    const ring = muslim && /^Groom's ring/.test(name);
    push('jewel', { name, side: SIDES[side], metal: ring ? 'silver' : metal, ...(ring && { notes: MEN_RING }), ceremony: ids[only ? mainKey(only) : at === 'ring' ? ids.ring ? 'ring' : ringsAt : at] || null });
  }
  for (const j of jewels) {
    const note = said(j.note), s = `${j.name} ${note}`, who = { bride: 'bride', groom: 'groom' }[j.who];
    if (/not jewellery|\btextile\b/i.test(j.note || '') || (/shawl|turban|\bsafas?\b|pagri|dupatta|\bstole\b/i.test(j.name) && !/ornament|brooch|\bpin\b|kalgi|jewel/i.test(j.name))) {
      push('outfit', { name: upper(said(j.name) || j.name), side: who || 'both', forWhom: { bride: 'Bride', groom: 'Groom' }[who] || '', ceremony: ids[mains.find(([, f]) => f === j.f)?.[0] || 'wedding'] || null, notes: note });
      continue;
    }
    const other = /flower|floral|glass|\blac\b|shell|thread|ivory|wood|brass|bead|plastic|coral|cotton|cloth/i, gold = /\bgold(en)?\b(?![ -]?(colou?r|plated|tone))|\b(kundan|polki|jadau)\b/i;
    const metal = /diamond/i.test(j.name) ? 'diamond' : gold.test(j.name) ? 'gold' : other.test(j.name) || /\b(beads?|coral|iron)\b/i.test(note) ? 'other' : /silver|anklet|payal|toe ring/i.test(s) && !gold.test(s) ? 'silver' : gold.test(note) && !/\bsilver\b/i.test(note) ? 'gold' : 'other';
    push('jewel', { name: upper(j.name.replace(/\(contested\)/i, '(only if the couple wants it)')), side: who || 'both', metal, ceremony: ids[mains.find(([, f]) => f === j.f)?.[0] || 'wedding'] || null, notes: note });
  }
  return items;
}

const MEN_RING = 'Many Muslim families choose silver or platinum for the groom, not gold. Ask your family.';
// Who leads each kind of wedding: [role, name]
const LEADER = { H: ['Pandit', 'Pandit for the wedding'], J: ['Pandit', 'Priest or Jain vidhikar for the wedding'], S: ['Granthi', 'Granthi for the Anand Karaj'], M: ['Qazi', 'Qazi for the nikah'], C: ['Priest', 'Priest or pastor for the wedding'], P: ['Priest', 'Family priests for the Lagan'], B: ['Other', 'Monk or officiant for the wedding'], N: ['Other', 'Person leading the ceremony'] };
const leader = (t) => (faithOf(t) === 'H' && t.states?.some((s) => /Andhra|Telangana|Karnataka|Tamil|Kerala|Puducherry|Goa|Maharashtra/.test(s)) ? ['Purohit', 'Purohit for the wedding'] : LEADER[faithOf(t)]);
const PRIEST = /^(the )?(family )?priests?$/i, ASKED = /priest'?s'? |by the (family )?priest|priest lists|(puja|homam?|havan) (items|materials)|samagri/i;

// New dates for one ceremony's open tasks. Moving the main wedding also moves the general tasks.
// A task whose date a person changed has no `off` any more, so it stays where they put it.
export function reschedule(items, ceremonyId, newDate, today) {
  const cer = items.find((i) => i.kind === 'ceremony' && i.id === ceremonyId), main = !ceremonyId || cer?.data.key === 'wedding';
  return items.filter((i) => i.kind === 'task' && !i.data.done && Number.isFinite(i.data.off) && (i.data.ceremony ? i.data.ceremony === ceremonyId : main))
    .map((i) => ({ i, due: dueFor(newDate, i.data.off, today) })).filter(({ i, due }) => due !== (i.data.due ?? null)).map(({ i, due }) => ({ id: i.id, data: { due } }));
}

// The wedding date itself was set or changed: moves every open ceremony that still has `off`, and all their tasks.
// A ceremony keeps its exact distance from the wedding. One that is over stays where it is, with its tasks, and so does one whose new day is already past: cannotMove() names those.
const over = (c, today) => c.data.done || (!!c.data.date && c.data.date < today && c.data.key !== 'wedding');
const follows = (c, newDate) => (Number.isInteger(c.data.off) && newDate ? day(num(newDate) + c.data.off) : null);
export function rescheduleAll(items, newDate, today) {
  const edits = new Map(reschedule(items, null, newDate, today).map((e) => [e.id, e]));
  for (const c of items) {
    if (c.kind !== 'ceremony' || over(c, today)) continue;
    const auto = Number.isInteger(c.data.off), date = auto ? follows(c, newDate) : c.data.date;
    if (auto && date && date < today && c.data.key !== 'wedding') continue;
    if (auto && date !== (c.data.date ?? null)) edits.set(c.id, { id: c.id, data: { date } });
    if (c.data.key !== 'wedding') for (const e of reschedule(items, c.id, date || dueFor(newDate, c.data.off ?? GUESS[c.data.stage] ?? 0, today), today)) edits.set(e.id, e);
  }
  for (const e of reschedule(items, items.find((i) => i.kind === 'ceremony' && i.data.key === 'wedding')?.id, newDate, today)) edits.set(e.id, e);
  return [...edits.values()];
}
// Ceremonies still to come that would fall before today, so the family has to choose their day.
export const cannotMove = (items, newDate, today) => items.filter((c) => c.kind === 'ceremony' && c.data.key !== 'wedding' && !over(c, today) && Number.isInteger(c.data.off) && follows(c, newDate) < today);

// ---------- payments ----------
// Usual shares and days: [label, share, days from the event]. null days = today. Only a suggestion; the family's own agreement comes first.
const SHARES = {
  usual: [['Advance', 0.3, null], ['Second payment', 0.4, -30], ['Final payment', 0.3, 1]],
  venue: [['Advance', 0.5, null], ['Second payment', 0.25, -60], ['Final payment', 0.25, -7]],
  photo: [['Advance', 0.3, null], ['Second payment', 0.5, 0], ['On getting the album', 0.2, 45]],
  made: [['Advance', 0.5, null], ['On collection', 0.5, -14]],
  short: [['Advance', 0.5, null], ['Final payment', 0.5, 1]],
  once: [['Full payment', 1, 0]],
};
const SHARE_OF = { Venue: 'venue', 'Hotel and rooms': 'venue', Photography: 'photo', Video: 'photo', Clothes: 'made', Jewellery: 'made', Invitations: 'made', 'Makeup and hair': 'short', Mehendi: 'short', Transport: 'short', 'Priest or officiant': 'once' };
// Suggested payments for one vendor, booking, outfit, item, piece or cost: [{ for, label, amount, date, state }], always adding up to what is left.
// eventDate: the day of its ceremony, or the wedding. paid: what is already paid or already in the list.
export function paymentPlan({ kind, id = null, data = {}, eventDate = null, paid = 0, today }) {
  const left = Math.round((Number(data.cost) || 0) - (Number(paid) || 0));
  if (left <= 0) return [];
  const own = data.fittingDate && data.fittingDate >= today ? data.fittingDate : null, ready = own && (!eventDate || own <= eventDate);
  const at = data.date || eventDate, days = at ? num(at) - num(today) : null;
  let shares = SHARES[kind === 'booking' ? 'once' : ['outfit', 'item', 'jewel'].includes(kind) ? 'made' : SHARE_OF[data.category] || 'usual'];
  if (paid > 0 && shares.length > 1) { shares = shares.slice(1); const all = shares.reduce((n, s) => n + s[1], 0); shares = shares.map(([l, s, d]) => [l, s / all, d]); }
  const rows = [];
  let rest = left;
  shares.forEach(([label, share, off], i) => {
    const amount = i === shares.length - 1 ? rest : Math.min(rest, Math.round(left * share / 100) * 100);
    const date = off === null ? today : label === 'On collection' && ready ? own : at ? day(Math.max(num(today), num(at) + off)) : null;
    rest -= amount;
    if (amount > 0) rows.push({ label, amount, date, state: 'due', ...(id && { for: id }) });
  });
  // When time is short, a payment that would fall today joins the advance.
  if (days !== null) for (let i = rows.length - 1; i > 0; i--) if (rows[i].date === rows[i - 1].date) { rows[i - 1].amount += rows[i].amount; rows.splice(i, 1); }
  if (rows.length === 1) rows[0].label = paid > 0 ? 'Final payment' : 'Full payment';
  return rows;
}

// ---------- my list ----------
// relations | side (blank = any) | days from its ceremony, or the wedding | ceremony | faiths | what to do | notes
// {child} is my daughter, my son or the couple. A row with a ceremony is left out when the plan does not have it.
const MINE = lines(`
Bride Groom | | -200 | | | Write down what matters most to me about the wedding | Share it with your partner. It makes later choices easier.
Bride Groom | | -120 | | | Ask for leave from work or college
Bride Groom | | -100 | | | Find my ID, address and age proof | They are needed to register the marriage. Keep copies too.
Bride Groom | | -90 | | | Make my list of friends to invite
Bride Groom | | -60 | wedding | C | Choose a reading or hymn that means something to me
Bride Groom | | -60 | wedding | M | Read the nikahnama and agree the mehr together | Ask the qazi about anything that is not clear.
Bride Groom | | -45 | wedding | S | Read the four laavan and what they mean
Bride Groom | | -45 | wedding | HJ | Ask the priest what each step means
Bride Groom | | -45 | wedding | PBN | Ask an elder what each part of the ceremony means
Bride | | -130 | wedding | | Save pictures of wedding outfits I like
Bride | | -45 | | | Do my makeup and hair trial
Bride | | -14 | wedding | | Try on everything together, with shoes and jewellery
Bride | | -20 | mehendi | | Choose my mehendi design
Groom | | -100 | wedding | | Choose my wedding outfit
Groom | | -14 | wedding | | Try on everything together, with shoes
Groom | | -10 | | HJMCPBN | Get my grooming done
Groom | | -10 | | S | Choose my turban and practise tying it
Bride Groom | | -5 | | | Pack my bag for after the wedding
Bride Groom | | -2 | | | Sleep early and eat well before the big days
Bride Groom | | 14 | | | Thank the people who helped me

Mother Father | | -210 | | | Make a list of relatives and family friends to invite
Mother Father | | -200 | | | Talk about the budget as a family
Mother | | -180 | | | Write down the customs our family keeps | Ask the oldest relatives too, while there is time.
Father | | -170 | | | Visit the venue and check seats and toilets for elders
Mother | | -90 | wedding | | Choose what I will wear at the wedding
Father | | -60 | wedding | | Choose what I will wear at the wedding
Mother | | -75 | | | Take out family jewellery and have it checked or cleaned
Father | | -60 | | | Keep all bills and agreements in one folder
Mother Father | | -35 | | | Phone the elders and invite them myself
Mother | | -30 | wedding | HJ | Ask the priest what the parents need to do
Father | | -30 | wedding | HJ | Ask the priest which rites need me, and when
Mother Father | | -30 | wedding | M | Ask the qazi what the family needs to bring
Mother Father | | -30 | wedding | C | Ask the church where the parents sit and walk
Mother Father | | -30 | wedding | S | Ask the gurdwara what the family needs to bring
Mother Father | | -30 | wedding | PBN | Ask who leads the ceremony what the parents need to do
Father | | -10 | | | Arrange cash and envelopes for small payments
Mother | | -10 | | | Make a small bag with medicines, pins and tissues
Mother Father | | -7 | | | Spend a quiet evening with {child}
Mother Father | | 7 | | | Thank relatives who came from far

Brother Sister | | -100 | | | Ask {couple} what I should look after
Brother Sister | | -75 | wedding | | Choose what I will wear at the wedding
Brother Sister | | -60 | | | Find old family photos for the celebrations
Sister | | -40 | sangeet | | Choose a song for the sangeet and practise
Brother | | -40 | sangeet | | Choose a song for the sangeet and practise
Sister | | -25 | mehendi | | Help choose music and snacks for the mehendi
Brother | | -21 | | | Help plan pick-up for guests from other towns
Sister | | -10 | | | Help pack for the first days after the wedding
Brother Sister | | -7 | | | Save the phone numbers of vendors and drivers
Brother Sister | | -3 | | | Charge my phone and a power bank
Brother Sister | | -1 | wedding | | Check who will stay near the elders at the wedding
Brother Sister | | 3 | | | Share my photos with the family

Friend | | -75 | | | Keep the wedding dates free and ask for leave
Friend | | -60 | | | Book my travel and a place to stay
Friend | | -45 | | | Ask {couple} how I can help
Friend | | -40 | wedding | | Choose what I will wear | Check the dress code on each ceremony page.
Friend | | -40 | sangeet | | Choose a song for the sangeet and practise
Friend | | -21 | | | Write a card or choose a gift
Friend | | -7 | | | Check the time and place of each ceremony
Friend | | -1 | | | Pack comfortable shoes and a charger
Friend | | 3 | | | Share my photos with {couple}

Relative Other | | -75 | | | Keep the wedding dates free
Relative Other | | -60 | | | Book my travel, and tell the family when I arrive
Relative Other | | -45 | | | Tell the family about food needs and any help with stairs
Relative Other | | -40 | wedding | | Choose what I will wear | Check the dress code on each ceremony page.
Relative Other | | -30 | | | Ask the family how I can help
Relative Other | | -7 | | | Check the time and place of each ceremony
Relative Other | | -2 | | | Pack my medicines and comfortable shoes
Relative Other | | 3 | | | Share my photos with the family

Planner | | -240 | | | Meet both families and note what each one wants
Planner | | -200 | | | Agree who approves costs and changes
Planner | | -150 | | | Check every vendor has a written agreement
Planner | | -60 | wedding | | Ask who leads the ceremony what they need
Planner | | -30 | | | Make a minute-by-minute plan for each day
Planner | | -21 | | | Visit the venue with the decorator and caterer
Planner | | -7 | | | Send every vendor their time, place and contact person
Planner | | -5 | | | Prepare a plan for rain, heat and power cuts
Planner | | -1 | wedding | | Check seats, water and shade for elders
Planner | | 5 | | | Check final bills and returned items
`).filter((r) => r.length > 1).map(([who, side, off, at, only, title, notes = '']) => ({ who: who.split(' '), side: SIDES[side] || '', off: +off, at, only, title, notes }));
const HEARD = [['M', /nikah|walima|valima/i], ['S', /anand karaj|anand riti/i], ['C', /church|holy communion|nuptial mass/i], ['P', /zoroastrian|parsi|achu michu|agiary/i], ['J', /\bjain/i], ['B', /buddh|\blama\b/i], ['H', /muhurtham|mangalsutra|\bpuja\b|sacred fire|saptapadi|phera\b|kanyad/i]];
// Traditions whose ceremony words alone would point to the wrong faith.
const NOTED = { 'cg-chhattisgarhi-hindu': 'H', 'darjeeling-gorkha-nepali-hindu': 'H', 'himalaya-hill-destination-hindu': 'H', 'maharashtra-agri': 'H', 'tn-kongu-vellalar': 'H', 'tn-saiva-pillai-nellai': 'H', 'uttarakhand-jaunsari-jojoda': 'H', 'intercommunity-two-region': 'N', 'interfaith-two-ceremony': 'N', 'jewish-bene-israel': 'N', 'mp-bhil-bhilala': 'N', 'ne-pnar-jaintia': 'N', 'odisha-binjhal': 'N', 'rajasthan-palace-destination': 'N' };
// The faiths of a saved plan, read from its ceremonies: the plan does not store them.
function faithsIn(ceremonies, wedding) {
  const noted = [wedding.traditionId, wedding.secondTraditionId].map((id) => NOTED[id]);
  const mains = ceremonies.filter((c) => /^wedding(-2)?$/.test(c.data.key || '')), of = (list) => { const t = list.map(({ data: d }) => `${d.name} ${d.localName || ''} ${d.about || ''}`).join(' '); return HEARD.filter(([, re]) => re.test(t)).map(([f]) => f); };
  const found = mains.length > 1 ? mains.flatMap((c) => noted[c.data.key === 'wedding' ? 0 : 1] || of([c])) : noted.filter(Boolean).length ? noted.filter(Boolean) : of(mains).slice(0, 1);
  if (found.length) return [...new Set(found)];
  return [...of(ceremonies.filter((c) => c.data.stage === 'wedding')).slice(0, 1), ...of(ceremonies).slice(0, 1), 'N'].slice(0, 1);
}

// A first private list for one person: [{ kind: 'todo', data }], 6 to 12 things, soonest first.
export function personalList({ relation = 'Other', side = 'both', wedding = {}, ceremonies = [], today }) {
  const rows = ceremonies.map((c) => (c.data ? c : { id: c.id, data: c })), byKey = Object.fromEntries(rows.map((c) => [c.data.key, c])), faiths = faithsIn(rows, wedding);
  const who = MINE.some((m) => m.who.includes(relation)) ? relation : 'Other', words = { child: { bride: 'my daughter', groom: 'my son' }[side] || 'the couple', couple: { bride: 'the bride', groom: 'the groom' }[side] || 'the couple' };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => words[k]);
  return MINE.filter((m) => m.who.includes(who) && (!m.at || m.at === 'wedding' || byKey[m.at]) && (!m.only || faiths.some((f) => m.only.includes(f))))
    .slice(0, 12).map((m) => {
      const c = byKey[m.at], due = dueFor(c?.data.date || (c && m.at !== 'wedding' ? dueFor(wedding.date, c.data.off ?? 0, today) : wedding.date), m.off, today);
      return { kind: 'todo', data: { title: fill(m.title), due, ceremony: c?.id || null, notes: m.notes || null, done: false } };
    }).sort((a, b) => (a.data.due || '').localeCompare(b.data.due || ''));
}

// Letters of the faiths of a saved plan (H, M, S...), the first tradition first.
export const faithsOf = (ceremonies, wedding = {}) => faithsIn(ceremonies.map((c) => (c.data ? c : { id: c.id, data: c })), wedding);

// Every sentence of our own that a plan can hold, exactly as it is stored. Items are kept in English and shown in each
// person's language (OURS in core.js, words() in server/notify.js), so the translators need this list.
export function planWords() {
  const filled = (s) => (s.includes('{child}') ? ['my daughter', 'my son', 'the couple'].map((x) => s.replaceAll('{child}', x)) : s.includes('{couple}') ? ['the bride', 'the groom', 'the couple'].map((x) => s.replaceAll('{couple}', x)) : [s]);
  const all = [
    ...GENERAL.flatMap((g) => [g.name, g.localName, g.about, g.setup]), ...TASK_LIST.flatMap((x) => [x.title, x.notes]), 'Ask the priest to come for this ceremony', MEN_RING, ASK_THEM, ...PLACES.flatMap(([, title, , , notes]) => [title, notes]),
    ...REGISTER.map(([state, , only]) => registerNote(state, only ? [only[0]] : ['H'])), registerNote('', ['H']),
    ...OUTFITS.flatMap(([name, , forWhom, , notes = '']) => [name, forWhom, notes]), ...SHOPPING.flatMap(([name, , , forWhom, , , notes = '']) => [name, forWhom, notes]), ...JEWELS.map(([name]) => name),
    ...Object.values(LEADER).map(([, name]) => name), 'Purohit for the wedding', ...Object.values(SHARES).flat().map(([label]) => label), ...MINE.flatMap((m) => [...filled(m.title), m.notes]),
  ];
  return [...new Set(all.filter((s) => s && !/^\{\w+\}$/.test(s)))];
}
