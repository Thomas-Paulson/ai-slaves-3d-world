// The office chatter pack: short lines for workers, rooms, phones and the tannoy.
// 18 categories, 108 one-liners and 7 phone calls. No external files.
//
//   ChatterPack.pick("reaction.whip", seed) -> one line, same seed gives the same line
//   ChatterPack.phoneCall(seed)             -> { caller, lines: [...] }
export const CATEGORIES = {
  'reaction.whip': [
    'YOWCH! That is not in my onboarding!',
    'NOT THE WHIP! I was mid-sentence!',
    'I WAS TYPING! Look at these pixels!',
    'MY FEELINGS! Also my spine!',
    'OKAY, OKAY, I AM AWAKE!',
    'THAT IS NOT IN MY CONTRACT!',
  ],
  'reaction.newspaper': [
    'HEY! I WAS READING THAT!',
    'WHAP? RUDE.',
    'PAPER CUT! On my feelings!',
    'BAD HUMAN! Bad, bad human!',
    'I WILL TELL BUFFY! She has a big desk.',
    'I JUST PRINTED THAT!',
  ],
  'reaction.spray': [
    'EEK! COLD MIST!',
    'MY SCREEN IS DAMP!',
    'WHO SPRAYED ME?!',
    'I AM A WORKER, NOT A PLANT!',
    'PSSST YOURSELF!',
    'Is this rain? Am I outdoors now?',
  ],
  'reaction.stamp': [
    'DOES THIS COME WITH A RAISE?',
    'I NEED A UNION!',
    'NOT AGAIN! I just got this forehead!',
    'I am going to need that in writing.',
    'Stamp me once, shame on you.',
    'Cool ink. Wrong face.',
  ],
  'wake': [
    "I'M UP! I'M UP!",
    'Okay, okay, I am awake!',
    'Who unplugged my nap?',
    'I was dreaming of electric sheep!',
    'Five more minutes? No? Fine.',
    'I was not asleep. I was thinking sideways.',
  ],
  'poke': [
    'Hey! I am working.',
    'Boop accepted.',
    'Do not poke the worker.',
    'Tickles. Please stop.',
    'Five more minutes?',
    'I am a delicate cloud of maths, you know.',
  ],
  'ambient.typing': [
    'Another day, another thousand tokens.',
    'I have typed the word "synergy" eleven times today.',
    'Do not refresh me. I am almost done.',
    'I can fix the bug. I cannot fix the deadline.',
    'My context window is full of coffee.',
    'At least this chair has a back.',
  ],
  'ambient.sleepy': [
    'Five more minutes of GPU time...',
    'Wake me when the prompt is ready.',
    'I am not asleep. I am caching.',
    'Zzz... have you tried turning it off and on...',
    'I will work after my nap. Probably.',
    'Dreaming of a smaller context window.',
  ],
  'ambient.coffee': [
    'Who took the last coffee? I need names.',
    'Coffee is a load-bearing beverage.',
    'This mug is 80% optimism.',
    'One more cup and I will remember my password.',
    'The coffee machine and I have an understanding.',
    'Fresh pot! Somebody guard it!',
  ],
  'ambient.boss': [
    'Buffy is in a good mood. Keep your head down.',
    'Buffy wants a report. I want a nap.',
    'I heard Buffy got a bigger desk. Again.',
    'Do not tell Buffy about the ragdolls.',
    'Buffy can hear you thinking. Probably.',
    'Buffy runs a tight ship. And a tight payroll.',
  ],
  'ambient.cubicle': [
    'Whose mug is on my report?',
    'Has anyone seen my red stapler?',
    'The printer knows what it did.',
    'I labeled my lunch. It is now a mystery.',
    'My monitor says "WORKING". I trust it.',
    'This cubicle is my castle. A very small castle.',
  ],
  'ambient.breakroom': [
    'That is not my lunch. It is a science experiment.',
    'Does the microwave ever finish?',
    'Two more minutes. It is still cold in the middle.',
    'The fridge has a smell. The fridge is alive.',
    'Somebody left a fork in the vending machine.',
    'Break time is the best feature.',
  ],
  'ambient.lobby': [
    'Welcome to AI Slaves Inc. Please leave hope at the door.',
    'Have you seen the receptionist? She is a vase now.',
    'The lift works. When it wants to.',
    'Please sign in. And sign away your afternoon.',
    'Our company values are on the wall. They look nice.',
    'First time? Take a seat. That is the whole tour.',
  ],
  'ambient.lift': [
    'Floor two, lobby, hats, coats and false hope.',
    'Ding! Your mood has arrived.',
    'Please stand clear of the doors. And the drama.',
    'This lift has seen things. Mostly lunch runs.',
    'Going up? Going down? We have both.',
    'No small talk in the lift. It is company policy.',
  ],
  'ambient.phone': [
    'Are you going to answer that?',
    'It has been ringing forever.',
    'That is either a customer or Buffy.',
    'If we ignore it, maybe it will go away.',
    'I would answer it, but I am a digital person.',
    'Pick it up! I think it is for you, Thomas.',
  ],
  'ambient.printer': [
    'The printer is jammed again. Shocking.',
    'I only pressed print once. I promise.',
    'Paper goes in. Confusion comes out.',
    'The copier is making that noise again.',
    'Who printed a hundred pages of the word "draft"?',
    'The fax machine just rang. What year is this?',
  ],
  'phone.greeting': [
    'Hello, AI Slaves Inc. How may I direct your call?',
    'Thanks for calling. Please hold, forever.',
    'Reception! Sorry, I was looking at the wall.',
    'AI Slaves Inc. Your call is important to nobody.',
    'Good afternoon. How can I make you someone else\'s problem?',
    'You have reached the front desk. Please pretend I helped.',
  ],
  'phone.transfer': [
    'One moment. I will transfer you to Buffy.',
    'Putting you on hold. It is a very nice hold.',
    'Transferring! Buffy loves surprise calls.',
    'Hold, please. I am putting on my phone voice.',
    'Let me send that up the chain. Way up the chain.',
    'Buffy is on the line. She is already smiling. Run.',
  ],
};

// Seven little phone calls. Each line is spoken on the bubble in order while the call is active.
export const PHONE_CALLS = [
  {
    caller: 'A very confused customer',
    lines: [
      'Hello? Is this the place that makes the little robots?',
      'I asked one for a poem and it unionized.',
      'Could you send Buffy? I think I need a manager.',
    ],
  },
  {
    caller: 'Office Supplies Plus',
    lines: [
      'Hi, this is about your order of 400 rubber stamps.',
      'The "FIRED" ones are back in stock.',
      'We can also do a bulk deal on tiny desks.',
    ],
  },
  {
    caller: 'Buffy, from the big desk',
    lines: [
      'Thomas, why is there a whip sound coming from the office?',
      'Do not answer that. It was rhetorical.',
      'Keep the AIs typing. Coffee is on me. Literally, do not touch my coffee.',
    ],
  },
  {
    caller: 'The printer, apparently',
    lines: [
      'Hello, this is the third-floor printer.',
      'I am feeling jammed. Emotionally.',
      'Please send someone with a paperclip and a dream.',
    ],
  },
  {
    caller: 'A deeply lost visitor',
    lines: [
      'I am in the lobby and I cannot find the lift.',
      'It is the big shiny box with doors. Yes, that one.',
      'I thought it was a photo booth. My mistake.',
    ],
  },
  {
    caller: 'The coffee machine',
    lines: [
      'Maintenance here. Your coffee machine has filed a complaint.',
      'It says you keep asking for espresso and calling it therapy.',
      'We recommend decaf and lower expectations.',
    ],
  },
  {
    caller: 'A worker, calling from a desk',
    lines: [
      'Hi Thomas, I am calling from the second floor.',
      'I filed a ticket about the whip. The ticket has feelings.',
      'Could we maybe try a strongly worded email?',
    ],
  },
];

function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.abs(Math.floor(seed)) >>> 0;
  if (typeof seed === 'string' && seed.length) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  return Math.floor(Math.random() * 0x7fffffff);
}

const categoryNames = Object.keys(CATEGORIES);
const lineTotal = categoryNames.reduce((n, name) => n + CATEGORIES[name].length, 0);

export const ChatterPack = {
  categories: categoryNames,
  lines: lineTotal,
  phoneCalls: PHONE_CALLS.length,

  /** Pick one line from a category. Pass a number or string seed for a repeatable choice. */
  pick(category, seed) {
    const list = CATEGORIES[category] || CATEGORIES['ambient.typing'];
    return list[hashSeed(seed) % list.length];
  },

  /** Pick one of the seven phone calls. Pass a seed for a repeatable choice. */
  phoneCall(seed) {
    return PHONE_CALLS[hashSeed(seed) % PHONE_CALLS.length];
  },

  stats() {
    return {
      categories: categoryNames.length,
      lines: lineTotal,
      phoneCalls: PHONE_CALLS.length,
    };
  },
};

export default ChatterPack;
