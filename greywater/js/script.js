// Every spoken line and every note of THE ALL CLEAR. Audio files are audio/vo/<id>.mp3. tag = acting direction for the recording only.
// who: R Ruth (radio), W Wren (you), T Teddy, K the clock keeper, A army officer. via: 'radio' | 'self' | 'pa' (loudspeakers) | 'near' (in the world)
const L = (who, text, tag = '', via) => ({ who, text, tag, via: via || { R: 'radio', W: 'self', T: 'near', K: 'near', A: 'near' }[who] });
export const NAMES = { R: 'Ruth', W: 'Wren', T: 'Teddy', K: 'The clock keeper', A: 'Officer' };
export const LINES = {
  // 1 Call-Out
  r1_hello: L('R', 'City exchange, this is Ruth. Is that the repairman? Oh, thank goodness.', 'warmly, bright old fashioned telephone operator'),
  w1_where: L('W', 'Uh, hi. Wren Calder. Where is everybody?', 'groggy, unsure'),
  r1_waiting: L('R', "Waiting on you, dear. Wren with a W? I'll put you down.", 'warmly, pleased'),
  w1_teddy: L('W', "My foreman's gone. Teddy Orrin. Have you heard from him?", 'worried'),
  r1_teddy: L('R', "He went on ahead. He left you red lights to follow, wasn't that kind? Four boxes, dear, and then the bridge will open.", 'warmly'),
  w1_windows: L('W', "There are people in the windows. They're just... standing there.", 'quietly uneasy'),
  r1_windows: L('R', "They do like to look out, dear. Leave them be.", 'gently'),
  r1_queue: L('R', "Mind the queue, dear. It's not their turn yet.", 'whispers, kindly'),
  w1_sorry: L('W', 'Sorry. Excuse me. Sorry.', 'whispers, frightened'),
  r1_one: L('R', "There we are! I can see your light from here. Well done.", 'delighted'),
  w1_gap: L('W', "They moved. Ruth, they moved. They made a space.", 'trembling voice'),
  r1_gap: L('R', "That's good manners, that is.", 'warmly, completely sincere'),
  r1_car: L('R', "There's a car just there with its lights blinking. Mind you put some gas in it.", 'helpfully'),
  // 2 No Basements
  w2_stall: L('W', "No, no, no. Come on. Ruth, the car's dead.", 'frustrated'),
  r2_houses: L('R', "You'll have to cut through the houses, then. Nobody will mind.", 'gently'),
  w2_hands: L('W', "Something's moving down there. When I put the light on them they stop.", 'nervous, whispering'),
  w2_bolts: L('W', "Eleven bolts. Why would you put eleven bolts on a basement?", 'slowly, uneasy'),
  r2_hush: L('R', "Hush now, dear. He's only listening.", 'whispers'),
  r2_there: L('R', "Wren? Are you still there, dear?", 'loudly, bright and warm'),
  w2_run: L('W', "Oh god. Oh god. Go, go, go.", 'breathless, panicking'),
  r2_two: L('R', "That's two. Did you hear that door? That'll be the system waking up.", 'delighted'),
  w2_door: L('W', "That didn't sound like a system.", 'quietly'),
  // 3 Quiet Hour
  w3_clock: L('W', "The clock's stopped. Ten past nine.", 'quietly'),
  r3_clock: L('R', "We used to count by it. Then one day it just stopped. It was very hard to sleep after that.", 'softly, a little sad'),
  w3_hole: L('W', "Something came up through the ground. And that's Teddy's jacket.", 'horrified, whispering'),
  r3_counting: L('R', "They're only counting heads, dear. Don't let them count you twice.", 'whispers'),
  w3_passenger: L('W', "Don't look away. Don't look away. Don't look away.", 'whispers, terrified'),
  r3_three: L('R', "Three! Oh, you are good. Everyone's so pleased.", 'overjoyed'),
  w3_who: L('W', "Who's everyone?", 'afraid'),
  r3_come: L('R', "Come in out of the rain, Wren. Your Teddy's down here with us.", 'warmly, inviting'),
  // 4 Three Nights
  w4_windows: L('W', "Somebody painted windows. They painted the sky.", 'quietly, sad'),
  w4_beds: L('W', "These people are breathing. They're asleep. That's this week's newspaper.", 'whispers'),
  r4_lull: L('R', "She'll hum you off, if you let her. Sixty years and she's never sat down.", 'whispers, fondly'),
  w4_teddy: L('W', "Teddy. Teddy, wake up. Please wake up.", 'whispers, pleading'),
  t4_photo: L('T', "Wren. I knew her voice. I was six when they sent me over the bridge. I'm going down to tell her it's me. Ruth Orrin. My mum.", 'old man, soft, full of love'),
  w4_what: L('W', "Ruth. What did I turn on?", 'very quietly, dread'),
  r4_clear: L('R', "You gave us the all clear, dear. It's only three nights. You'll be relieved.", 'warmly, gently'),
  w4_no: L('W', "How long have you been down here?", 'trembling voice'),
  r4_three: L('R', "This is the third night.", 'softly, certain'),
  r4_eyes: L('R', "Eyes on the top, dear. Don't look down.", 'gently'),
  // 5 Forty-One
  w5_lit: L('W', "The whole city's lit up. I did that.", 'quietly, guilty'),
  r5_nice: L('R', "Is it still a nice town? Do they still have the band in the park?", 'wistfully'),
  w5_band: L('W', "Ruth... I don't think they ever went back for you.", 'gently, sad'),
  r5_silly: L('R', "Don't be silly, dear. They promised.", 'warmly, a tiny crack of doubt'),
  k5_list: L('K', "I could not get them to open it. So I wrote down all three hundred and twelve, in case somebody kinder ever calls the roll. One I never learned. She only ever said, City exchange, this is Ruth.", 'old man, ashamed, quiet'),
  r5_second: L('R', "Wren? Are you there, dear?", 'brightly, warmly', 'near'),
  r5_echo: L('R', "Wren? Are you there, dear?", 'brightly, warmly'),
  w5_start: L('W', "Start. Start. Please start.", 'panicking, breathless'),
  // 6 The Last Box
  w6_gate: L('W', "Ruth. If I put this one in, they all come up. Don't they.", 'quietly'),
  r6_gate: L('R', "It's their turn, dear. Fair's fair.", 'gently'),
  r6_next: L('R', "Next relief. Wren Calder. Wren with a W.", 'clear gentle announcement, kindly', 'pa'),
  w6_run: L('W', "Move. Move!", 'shouting, out of breath'),
  r6_look: L('R', "Oh, Wren. Look at all of them.", 'soft wonder'),
  w6_dark: L('W', "I'm sorry. I'm so sorry.", 'crying, whispers'),
  w6_roll: L('W', "Alma Reyes. Your watch is over. George Pell. Your watch is over. Ida and Thomas Crane. Your watch is over.", 'loudspeaker announcement, voice shaking then steady', 'pa'),
  w6_roll2: L('W', "Samuel Okoro. Nell Whitlock. Joseph Marsh. Your watch is over. You can sit down now.", 'loudspeaker announcement, gentle, tearful', 'pa'),
  r6_me: L('R', "I don't believe you've called mine, dear.", 'small, uncertain', 'near'),
  w6_ruth: L('W', "Ruth Orrin. Your boy got over the bridge. Your watch is over.", 'gently, crying', 'pa'),
  r6_thanks: L('R', "Oh. ... Thank you, dear. City exchange, closing.", 'very softly, relieved, near tears', 'near'),
  a6_form: L('A', "Sign here, please. Just the one box.", 'flat, tired, official'),
  t6_wake: L('T', "Wren? Did you... did she...?", 'old man, waking, hopeful'),
};
// style: 'paper' | 'typed' | 'poster' | 'photo' | 'plate' | 'hand'
export const NOTES = {
  card1: { style: 'plate', title: 'SHELTER RULES', body: 'Nobody leaves until relieved.\nWhen the lamp over your door lights, come up.' },
  ordinance: { style: 'typed', title: 'ORDINANCE 12', body: 'No home in Greywater shall have a room below the street.\nExisting rooms are to be sealed by the owner.\nDo not ask at the town hall.' },
  fridge: { style: 'hand', title: '', body: "If you hear them, put the radio on.\nDon't knock back.\nDad knocked back once, to be polite, and we had it every night until spring." },
  quiet: { style: 'poster', title: 'QUIET HOUR', body: '9 November\nAll lights off, 9 to 10\nRemember the fever' },
  auto: { style: 'typed', title: 'GOOD NEWS FROM THE CITY', body: 'Our new street lamps are fully automatic!\nNobody will have to turn them off by hand again.' },
  keeper: { style: 'hand', title: '', body: 'You asked me to stop the bell, as they were using it to count the days.\nI have stopped it.\nThe knocking sounded so tired when it lost its place.' },
  card2: { style: 'plate', title: 'SHELTER RULES', body: 'Red light means danger. Stand back.\nWhen your name is read from the roll, your watch is over.' },
  relief: { style: 'hand', title: 'RELIEF LIST', body: 'Mr A. Dunn\nMrs P. Dunn\nCpl. Hayes\nT. Orrin\nWren Calder' },
  vote: { style: 'typed', title: 'SHALL THE MATTER BE CLOSED?', body: 'Yes   9,212\nNo         41' },
  photo: { style: 'photo', title: '', body: "Wren, I knew her voice.\nI was six when they sent me over the bridge.\nI'm going down to tell her it's me.\nRuth Orrin. My mum.", vo: 't4_photo' },
  roll: { style: 'hand', title: 'ALL 312', body: 'I could not get them to open it.\nSo I wrote down all 312, in case somebody kinder ever calls the roll.\nOne I never learned. She only ever said, "City exchange, this is Ruth."', vo: 'k5_list' },
  orders: { style: 'typed', title: 'STANDING ORDER', body: 'The fever is back.\nLet no one else out until the all clear.' },
  form: { style: 'typed', title: 'SHALL THE MATTER BE CLOSED?', body: '[   ] Yes' },
};
// What each monster notices. Shown once, the first time you learn it.
export const RULES = {
  line: 'The queue notices your light.', tenants: 'The Tenants notice being stared at.', knuckles: 'The hands stop in the light.', listener: 'The Listener only hears. Crouch.', warden: 'The Wardens notice what their light touches.', smiler: 'The Smiler moves when you look away.', scuttle: 'The Scuttle follows the dark. Stay by the lamps.', lull: 'Lull hears you when she stops to breathe.', periscope: 'The Periscope notices when you look at it.', bell: 'The Bell notices movement.', choir: 'The Choir notices your voice.', palm: 'The Palm follows light.', mourner: 'The Mourner cannot hear you while she cries.', cathedral: 'The Cathedral makes room.',
};
export const CHAPTERS = [
  { n: 1, title: 'Call-Out', file: 'ch1' }, { n: 2, title: 'No Basements', file: 'ch2' }, { n: 3, title: 'Quiet Hour', file: 'ch3' },
  { n: 4, title: 'Three Nights', file: 'ch4' }, { n: 5, title: 'Forty-One', file: 'ch5' }, { n: 6, title: 'The Last Box', file: 'ch6' },
];
