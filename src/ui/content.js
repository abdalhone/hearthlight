// Written content for the interface: requests, jobs, Lyra's answers, quick
// replies, the How to play page. Pure data + small pure pickers (unit-tested).

// The "Ask <companion>" bar (round 14b: whoever walks with you, Lyra or anyone, DESIGN
// §34.4). Every button is a request they weigh: Lyra runs game.actions.run(action, args,
// 'player') through her consent gate; a villager answers through their duty
// (game.party.ask). `key` is its hotkey: Alt (Option) + the digit, since the plain number
// row casts weaves (§22.4).
export const COMMANDS = [
  { id: 'follow', label: 'Follow', icon: 'boots', key: 'Alt 1', action: 'follow', args: { target: 'player' }, hint: 'Ask them to walk with you' },
  { id: 'stay', label: 'Wait', icon: 'flag', key: 'Alt 2', action: 'stay', args: {}, hint: 'Ask them to wait here' },
  { id: 'attack', label: 'Fight', icon: 'sword', key: 'Alt 3', action: 'set_combat_mode', args: { value: 'attack' }, hint: 'Ask them to fight anything that is not a friend' },
  { id: 'defend', label: 'Defend', icon: 'shield', key: 'Alt 4', action: 'set_combat_mode', args: { value: 'defend' }, hint: 'Ask them to fight only what threatens you both' },
  { id: 'passive', label: 'Hold back', icon: 'feather', key: 'Alt 5', action: 'set_combat_mode', args: { value: 'passive' }, hint: 'Ask them to stay out of fights' },
];

// Asking her to travel with you again, once she is apart or has left (§16.3).
export const REJOIN = { id: 'rejoin', label: 'Ask her to come back', short: 'Ask back', icon: 'heart_arcane', action: 'rejoin', hint: 'Ask her to travel with you again', fallbackMessage: 'Will you travel with me again?' };

export const JOBS = [
  { id: 'chop_wood', label: 'Chop wood', icon: 'axe', amount: 5, note: 'Oaks and pines in the Whisperwood' },
  { id: 'gather_herbs', label: 'Gather herbs', icon: 'feather', amount: 4, note: 'Moonpetals too, after dark' },
  { id: 'fish', label: 'Fish', icon: 'rain', amount: 3, note: 'The dock at Mirror Lake' },
  { id: 'mine_ore', label: 'Mine ore', icon: 'gear', amount: 4, note: 'Stone and iron at the quarry' },
  { id: 'forage', label: 'Forage', icon: 'heart', amount: 5, note: 'Berries and wild herbs' },
  { id: 'cook', label: 'Cook', icon: 'sun', amount: 2, note: 'Needs a campfire or hearth' },
  { id: 'collect_loot', label: 'Collect loot', icon: 'coin', amount: null, note: 'Sweeps up nearby drops' },
];

export const DELIVER_OPTIONS = [
  { id: 'player', label: 'To you' },
  { id: 'chest', label: 'To the chest' },
  { id: 'keep', label: 'She keeps it' },
];

// Quick replies under the chat field: things you might say to a friend, not commands.
export const CHIPS = ['How are you?', 'Will you come with me?', "What's on your mind?", 'What do you think of me?', 'Tell me about Maren', 'What are your plans today?'];

// What she says when she agrees to a request and the action itself returned no
// words. She agrees because she chooses to: never "yes, master".
export const ACK_LINES = {
  follow: ["All right, I'll walk with you.", "Lead on. I'll say so if I don't like where we're going.", "Fine. Two pairs of eyes beat one.", 'Coming. Try not to walk into anything.'],
  stay: ["I'll wait here. Not forever.", "Fine. I'll keep this spot warm.", "I'll stay. Call if you need me.", 'Here, then. Be quick about it.'],
  attack: ["All right. Anything unfriendly is fair game.", "If it isn't a friend, it answers to my bolts.", "Gloves off, then. I'll pull back if it turns ugly."],
  defend: ["I'll fight what comes at us. Nothing more.", 'Defensive suits me. I fight only what threatens us.', "I'll cover us both."],
  passive: ["Good. I'd rather not fight at all. I'll keep my healing ready.", 'No bolts, then. I can live with that.', "Peaceful it is. I'll still patch you up."],
  job: ["I'll do it. My share of it is mine, mind.", "Honest work. I don't mind that.", "All right. It's not as if the wood chops itself.", "Fine. Call it a favor you owe me."],
  stop_job: ["Putting it down.", 'Done for now. My arms thank you.', 'Fine by me.'],
  rejoin: ["All right. Let's try this again.", "I'll walk with you. Don't make me regret it."],
  give: ['Here. Take care of it.', "Fine, it's yours. You owe me one.", 'Catch.'],
  use: ['Thank you. I needed that.', "Don't mind if I do."],
  counter: ['Good. That I can do.', 'See? We can agree on things.'],
  // Only when a refusal arrives without words of its own.
  refused: ['No. Not this time.', "I'd rather not.", 'Not today.', "That's a no from me."],
  failed: ["I can't, not right now.", "That isn't going to work from here.", "I tried. It won't happen."],
};

const lastAck = new Map();
// Pick a line, never the same one twice in a row. `rand` is 0..1.
export function pickAck(kind, rand = Math.random()) {
  const list = ACK_LINES[kind];
  if (!list || !list.length) return '';
  let i = Math.floor(rand * list.length) % list.length;
  if (list.length > 1 && lastAck.get(kind) === i) i = (i + 1) % list.length;
  lastAck.set(kind, i);
  return list[i];
}

// One icon for each place you can go, the same on the title, in the menu and on the HUD
// (DESIGN §24). 'spellbook' is the Spellbook's own painted icon (weave_icons.js).
export const MENU_ICONS = Object.freeze({
  resume: 'send',
  continue: 'send',
  newGame: 'sun',
  prologue: 'star',
  book: 'book',
  pastLives: 'flame',
  settings: 'gear',
  howTo: 'hand',
  spellbook: 'spellbook',
  missions: 'scroll',
  lyra: 'mind',
  people: 'mind',
  character: 'shield',
  inventory: 'bag',
  village: 'people',
  map: 'flag',
  home: 'home',
  save: 'feather',
  quit: 'moon',
});

// The controls, once, for every device (DESIGN §22.4, §24). How to play shows them for
// the device in hand (Touch, Keyboard & mouse or Gamepad); Settings → Controls links
// there instead of repeating them. `null`: that device has no way to do it.
export const CONTROL_DEVICES = [
  { id: 'touch', label: 'Touch' },
  { id: 'keys', label: 'Keyboard & mouse' },
  { id: 'pad', label: 'Gamepad' },
];

export const CONTROLS = [
  { id: 'move', what: 'Move', keys: 'WASD or the arrow keys', pad: 'Left stick or d-pad', touch: 'Put your left thumb down anywhere on the left side and slide' },
  { id: 'sword', what: 'Sword', keys: 'Left click (toward the mouse), J or Space', pad: 'A', touch: 'The sword button; drag it to aim the swing' },
  { id: 'dodge', what: 'Dodge roll', keys: 'K or Shift', pad: 'B', touch: 'The swirl button beside the sword' },
  { id: 'weave', what: 'Cast a weave', keys: '1 – 6 toward the mouse, or a click on its slot (at the nearest foe; hold and drag out to aim): tap to cast, hold to charge it stronger and let go (a beam pours while held). You stand still to weave: WASD only turns you; roll to break off', pad: 'RT, aimed with the right stick: tap, or hold to charge; you stand while you weave, roll to break off', touch: 'Tap a weave button to cast at the nearest foe; hold it to charge it stronger; drag from it to aim, let go to cast, drag back onto it to cancel. You stand still to weave: the stick only turns you; roll to break off' },
  // (Round 16: on mouse and keys nothing chooses a weave — each has its own number key and
  // slot; the gamepad's one trigger casts the weave LT / RB chose.)
  { id: 'choose', what: 'Choose a weave', keys: null, pad: 'LT / RB choose the weave RT casts', touch: 'No choosing: every round button is one weave (its name on it, its mana on its corner)' },
  { id: 'lock', what: 'Lock on', keys: 'Middle click on someone (an empty spot lets go), or G for the nearest in front; the wheel then moves the lock', pad: 'R3 (press the right stick)', touch: 'Hold the sword button still; swipe across it to move the lock' },
  { id: 'spellbook', what: 'Spellbook', keys: 'B', pad: 'Start, then Spellbook', touch: 'Menu → Spellbook, or the + New weave button' },
  { id: 'interact', what: 'Use, open, trade (E)', keys: 'E', pad: 'X', touch: 'The round button above the sword: it says what it does (Talk to Bram, Open…)' },
  { id: 'listen', what: 'Listen in', keys: 'L', pad: null, touch: 'Tap “Listen in” when two villagers talk nearby' },
  { id: 'talk', what: 'Talk to whoever is nearest in front of you: T or Enter · pad Y · the Talk button (nobody near: say it aloud to everyone)', keys: 'T or Enter', pad: 'Y', touch: 'The round button above the sword: "Talk to Bram" beside someone, Talk when nobody is near' },
  { id: 'ask', what: 'Ask your companion for help', keys: 'Alt + 1 – 5, or Ask in People', pad: null, touch: 'Tap their portrait: the Ask row is at the top' },
  { id: 'mind', what: 'People', keys: 'Tab or M, or a click on your companion’s portrait', pad: 'Back', touch: 'Tap your companion’s portrait, or Menu → People' },
  { id: 'inventory', what: 'Bag', keys: 'I', pad: 'LB', touch: 'Menu → Bag' },
  { id: 'help', what: 'Call for help when you fall', keys: 'E or H', pad: 'X', touch: 'The Call for help button' },
  { id: 'notices', what: 'Notices (everything the game told you)', keys: 'H, or the bell top right (not while you are down: H calls for help then)', pad: null, touch: 'The bell, top right' },
  { id: 'menu', what: 'Menu (pause)', keys: 'Esc', pad: 'Start', touch: 'The Menu button, top right' },
  { id: 'close', what: 'Close a panel', keys: 'Esc, the ✕, or a click beside it', pad: 'B', touch: 'The ✕, a tap beside it, or your phone’s back gesture' },
];

// The rows of CONTROLS one device can use, as [what, how].
export function controlsFor(device) {
  const out = [];
  for (const c of CONTROLS) if (c[device]) out.push([c.what, c[device]]);
  return out;
}

// How to play: what the game is about. The first section is the controls table above.
export const HOW_TO_PLAY = [
  {
    id: 'god',
    title: 'You are a god',
    text:
      'You are not the stranger any more. You are something old that slept for a thousand years under a ruined shrine in Whisperwood, and has just woken. You have no body and no hands: you look down on the land and act only through people. Click a grown man or woman and give them a share of your power: a bolt of lightning, fire, a ward, a bind, or a gift of the body (strength, speed, sight in the dark, healing). You choose how much: 5%, 10%, 25%, 50% or 100% of it; the more you give, the harder it strikes and the more often. Your own power is small for now (30% in all, 10% to anyone), so you can only give a little; it grows as you rise. You can take it back at any time, part of it or all. The people you touch feel it: some in awe, some afraid, some only startled, and they may tell someone. They use what you gave them when danger comes: at night foes come out of the dark toward the village. Lyra lives her own life in Hearthvale; she has never met you. Children are never given power.',
  },
  {
    id: 'god_controls',
    title: 'Controls (the god)',
    rows: [
      ['W A S D, arrows', 'Look around (or hold the mouse at a screen edge, or drag with any mouse button).'],
      ['Mouse wheel, + and -', 'Zoom in and out.'],
      ['Click', 'A person: their card (what they are doing, their mood, your gift, their household and bonds). A house: the family who lives there. A place, or the shrine: what it is and who is there.'],
      ['G', 'Give a power to the person whose card is open (or change it).'],
      ['X', 'Signs: choose one, then click where it falls (a statue, a person, a place) inside the ring of your reach. Esc cancels.'],
      ['M', 'A miracle of your own (at the highest level).'],
      ['Card: Send against…', 'Send a follower who carries your power against a great one (send as many as you like: they go together); the Hunts list (top left) opens the hunt. Each button shows the great one\'s level (on the same scale as a person\'s: level 5 is an even fight for one person of level 5 with one whole fighting power and your healing touch) and how it looks to them alone: in their favour, even, hard, hopeless. Alone, they go when the odds say they win (your healing counts if you can pay for it, reach the lair, and they trust it); otherwise they ask friends, who come over first.'],
      ['Card: Raise my stones', 'When your stones have been burned: ask a follower to raise them again. One follower is enough (others help for the bond); in a dream, "raise my stones" asks it too.'],
      ['Card: Call to the stones', 'Order someone who carries your power to come to the stones. They feel the pull and decide (a follower nearly always comes; night, a raid, a great one by the road, work, a small child to mind, wounds or doubt hold them back). Asleep, they hear it as a dream. Anyone can be called in a dream ("come to my shrine"). When they arrive they wait a while so you can speak to them. Never a child.'],
      ['Card: Make them stronger, Add another gift', 'Lay a level on someone for might; give someone a second (third…) power beside the first. Every gift control stays on the card wherever the person is, at the stones too.'],
      ['Card: Make them my servant', 'A grown follower who loves you (faith 70 or more) can be bound to you: one servant at a time, never a child, never Lyra. Their card gets order buttons (Kill…, Spread my word, Bring…, Praise, Release) and a box to speak to them: they hear you anywhere. Type "go and tell people about me", "kill Corran", "bring Bram to my stones". Kill… and Bring…: then click a grown person.'],
      ['Looking into you', 'Under your people: the seekers, who are trying to find out what the stones are. Click one for their card.'],
      ['Settings → Minds: Gemma', 'To have Gemma think for everyone: get a key at aistudio.google.com (sign in, "Get API key", "Create API key"), open Settings (Esc), Minds, "Gemma, with your Google AI Studio key", paste it and press Save key, then Find models and Test key. It works when you play from your own computer (update.bat, then play.bat), not on the claude.ai link. What you wait for (your words at the stones, dreams, orders, the raid chat) is tried up to five times: the model twice, the other model twice, then the weakest (a Flash-Lite, the "Last try" box). Settings show the order, and the card shows each try. Only then Claude, then the offline mind.'],
      ['Speak to the raid', 'On the red raid box (or a raider\'s card): one message to everyone in the raid; each answers once.'],
      ['L', 'The village talking: whole conversations, grouped, with what each one changed. Choose a person or a topic to see only those. A person\'s card shows who they lately talked with and how it changed them.'],
      ['P', 'The village as it grows: the people by household, who is with child and when it is due, births and deaths of late, every building going up and what holds it up, and the village\'s size over time.'],
      ['Click a building site', 'The project: its stages (marked ground, frame, walls, roof), who is building and what holds it up.'],
      ['Zoom in, or point at a house', 'Its roof fades so you can see inside.'],
      ['F', 'Follow the person whose card is open; again to let go.'],
      ['Home', 'Back to the shrine.'],
      ['H', 'Notices: everything the game told you, newest first.'],
      ['V', 'Hearthvale today: who is missing, who has a problem, everyone\'s errands.'],
      ['B', 'The village\'s bonds: who is close to whom and who is at odds (click a name for their card).'],
      ['Space', 'Pause, and go on.'],
      ['1, 2, 3', 'Time at x1, x2 and x4.'],
      ['Esc', 'Close the card; with nothing open, the menu.'],
    ],
  },
  {
    id: 'god_faith',
    title: 'Faith, prayers and dreams',
    text:
      'People come to believe in you: a gift felt, a story told, a neighbour seen throwing lightning at a wolf. Each card shows their faith and where they stand. When someone believes enough they decide for themselves whether to follow you; the faithful lean toward it, the fearful away (Lyra is one of them like anyone). Each follower makes your power grow by 5%. Followers walk to the shrine in the afternoon and pray aloud; the curious go once to look. While someone stands at the shrine you can speak to them from the stones: type on their card and they answer as themselves, and kind or harsh words move their faith (kind words only so far in one day). At night you can send a dream to someone asleep, anywhere (a few a night; the Asleep now list shows who); they wake with it in the morning, and some come to the shrine to look. The beasts of Whisperwood leave pilgrims on the old Crown path alone. What you do is talked of in the village, and hearing it moves faith too. Children are never part of it.',
  },
  {
    id: 'god_power',
    title: 'Rising: levels, signs, offerings, miracles',
    text:
      'You woke weak. You have a level (it starts at 1) and it rises as the world remembers you: faith gained, prayers heard, offerings taken, and the deeds of the people who carry your power. The bar under your power shows how far to the next level and what it brings. At level 1 you can only do tiny things at the stones: turn or move one of the old statues, light the candles, send a wind through the clearing; and give a little (10%, to three people at most). Each level reaches farther from the stones (the ring you see when you choose where a sign falls), lets you give a bigger share to more people, sends more dreams a night, and opens bigger signs: crows over a house, a light over the shrine at night, a healing touch, blessed fields, a mark on a door, a bolt from the sky on anything you point at (a person, a raider, a great one, a house, a tree, the ground), the dead well by the stones running again. Signs cost might (the second bar), which prayers, offerings and faith refill. People who see a sign think about it and talk about it at the Kettle; some signs move faith, the dark ones frighten (the card shows fear too). Pilgrims may leave offerings on the altar: bread, a coin, a candle, a lock of hair, a hen, something precious. Accept one (it feeds your might; a hen from a poor house costs them, and you will see it in their mood) or refuse it (they feel that). Some ask for something with it: healing someone, a good harvest, the beasts kept off. Answer it with a sign or a gift and their faith grows and the village hears; leave it two days and it fades. No one ever offers a child or a person. There is no top: your level keeps rising, and with it your pool, until you can give the whole of a power to many people. From level 5 you can make a power of your own, in no book: a shape, one or two essences, up to two twists (the Weave names it, as the Spellbook names a weave), a colour and a glyph (M). It is rare: it costs much might and must rest three days. Give it like any other power, and those who see it are struck by it.',
  },
  {
    id: 'god_hunts',
    title: 'The great ones: hunts, vessels, raids',
    text:
      'The great ones live in their own ground: the camp on the hill, the den, the quarry pools, the lake, the crypt behind the ruins gate, and the far three. Each walks its ground, rests, and turns back at its edge; whoever comes onto that ground as its enemy (sent by you or not) it fights, and anyone who strikes it starts the fight. When nobody is left it stops where it stands and walks on, still wounded (it mends only slowly, over days). Send your people: open a follower\'s card and choose a great one under "Send against…", or name it to them at the stones or in a dream. They weigh its danger against their strength: alone and weak, nobody goes; they ask friends to come (the strongest and dearest first) until they are enough, and send as many as you like, they go together. They walk there on the real roads; for the Bone Warden they open the ruins gate (with the key from the bandit chest once Varek\'s ground is safe, or by forcing the old lock). There is no hidden strength in a fight: a person is as strong as their level (it rises with every fight, most with a great one, and you can lay levels on them for might), the gifts you gave them (several at once) and what they carry. A healer stays behind the fight and heals the hurt; a ward-carrier shields the most pressed; fighters go to the front; and everyone learns: a blow they have seen wound up before, they may step out of. Left lying alone in its ground, the fallen die. A great one is killed outright (Varek yields): no soul is taken. What it leaves (a weapon, armour, a trophy, coin, a relic with a little of you in it) the ones who fought it carry home. Each great one they help kill makes them a bigger vessel (the gold bar). Raids come out of the great ones\' lands: the warning wakes the village, those who carry your power choose to stand or to get clear, the raiders march into the village square and then on to what they came for. Send anyone to the raid from their card, and speak to everyone in it at once ("Speak to the raid"): a raider may break at your words, a defender take heart. Children are never sent, never a great one\'s foe, never in a raid\'s fight, never vessels.',
  },
  {
    id: 'god_danger',
    title: 'Warnings, betrayal, and the stones burned',
    text:
      'The truth about you is hidden in the world, in only three places, well hidden: a dead priest\'s notes under a flag in the chapel floor, bones with your mark in a hollow off the Crown path, and a waystone by the way below that the Bone Warden guards. Ordinary people never go looking and almost never stumble on one. A few, by their nature, set out to find out what you are: the seekers (the list "Looking into you" under your people, and their card: "Trying to find out what the stones are"). They search those places now and then, and a search may turn up nothing. What they find they weigh against what they have seen you do: a warning alone only makes them wary; a harm they know of decides them against you; help you give them and theirs wins them over. They tell only those close to them. You see a notice and the "Warnings found" list (click a row to look), but you cannot stop it. Kind words at the stones, a kind dream, a gift or a wonder can ease that fear; hard words and ominous signs prove it. Every grown person has their own story (open "Who they are" on their card): the desperate, the devout, the proud, the afraid, the ambitious. A strong follower who is ambitious, afraid of you or has learned the warnings may plan to kill you and keep your power. You will never see the plan, only the tells: a dream they refuse, warm words at the stones that move nothing, visits to the warnings, quiet talk with others, a ward at their neck on their card. On some night they come to the stones. The red box top left shows it: take back what you gave them, call your people to stand (Call your people: each weighs faith against their bond with the one at the stones; some will strike even a friend, some will refuse), and use the signs within reach (a bolt, a statue, crows that scatter their friends, the light). A weak betrayer tires and fails; if a strong one breaks the stones with you in them, you are gone and the story ends. If enough of the village believes the warnings, they gather at the chapel with torches and march on the stones (the red box again): your people can stand in the way, signs can break their nerve, kind words can send one of them home. If the stones fall you live on as a god with no shrine: held at level 2, a smaller pool, no pilgrims, no words, no signs, dreams only. Win back a place: a follower may raise you a new altar by their door (a dream can ask it), you can claim the statue on the green or by the chapel (its card, for might), or your people can raise the stones again (the broken stones\' card). Children are never part of any of it.',
  },
  {
    id: 'god_servant',
    title: 'Your servant',
    text:
      'A grown follower who loves you can be made your servant (their card: "Make them my servant"). They accept gladly, hear you wherever they are, always obey, and want to please you: their card shows how eager they are, and their thoughts ("Did I do well?"). Praise warms them; silence after a deed cools them. Give orders with the buttons or in words (the game reads your words into the same orders; with Claude online, Claude words their answers). Kill…: click a grown person; your servant finds them and fights them; they may fight back or run for the watch, and the watch, kin and the bold may come to help. If your servant kills, the village answers as it does any killing: those who saw it cry murder, the body is found and mourned, the watch hears and hunts your servant, takes them (or kills them if they will not be taken), and the Moot tries them; a servant found guilty of a killing is hanged. People blame you only if they know whose servant it was (your servant spoke of you to them, or said so at the trial) and know of the deed. Spread my word: they go round the village speaking of you; people believe more by their nature and what they have seen, and someone who knows a harm you did calls them a liar. Bring…: click a grown person; your servant asks them up to your stones; they weigh it as they weigh your call, and if they agree they walk up together and wait for your words. Release frees them. Children are never servants, never targets, never sent.',
  },
  {
    id: 'god_body',
    title: 'Taking a body',
    text:
      'This is what you wanted all along, and nobody must know it: to take a living body and live as them. You can try any follower: their card offers "Take this body" and shows the risk. A full vessel (someone who has helped kill all eight great ones: the gold Vessel bar at 100%) can hold all of you; below it, the less of a vessel they are, the likelier you are thrown out, or their body breaks under you and they die. You pour yourself into them (the world holds still for a moment) and the game decides: you get in only if they believe in you wholly (they follow you, their faith is whole, they are not afraid of you, the warnings have put no doubt in them, they mean you no harm) and nothing they carry wards them (a betrayer\'s iron and salt, a charm a sharp follower sews into a hem once they know what the stones are, Mother Aveline\'s blessing; their card shows it under Carries). If you get in, you watch the dawn come up in their home, and then "Live as them": you wake in their body with the old controls (W A S D to walk, a click or J to swing, 1 for the gift you gave them, now at your full strength, C for the sheet, T to talk). The god\'s view and powers are gone and the shrine is quiet. Their family and friends notice over the days, the ones who know the warnings soonest: they say so to your face, and talk to you as the one you wear. If they do not believe wholly, or something wards them, you are thrown out: you tear your power back out of them at once, they know what you are now, and they come for your stones (or first tell the village what you are, and the village may come with torches). Call your people, send your followers after them from their card (each decides whether to go), and use the signs within reach (a bolt on the road counts too). If they break the stones with you in them, your story ends. Children are never taken, sent or drawn in.',
  },
  {
    id: 'god_houses',
    title: 'Houses and families',
    text:
      'Everyone in Hearthvale lives under a family flame, in a real house: click a house to see its household. You see who lives there and what they are to each other (the head of the house, a spouse, a child, someone taken under their flame as Pip is under Elda\'s, the old and the sick who depend on the rest), what the house has (its purse, food in the larder, firewood, the roof) and what it needs this week, and how they are getting by: comfortable, getting by, struggling or desperate. Each morning a house eats, burns its wood, earns a little from its work and buys what it is short of; a desperate house sends someone up to the stones to ask. Families feel things together: give a father power and his wife and children are proud of him, or afraid of what gave it; a death grieves the house and everyone who loved them, the flame passes on, and a child left with no grown kin is taken under someone else\'s flame; one who follows you while their kin fear you divides the family; a sick child sends a parent to the stones to ask for healing (a healing touch answers it). Every house carries a few family threads (a quarrel, a match being made, a debt, a secret, a grief): they heat and cool by themselves, and at the turning points (a quarrel flares or mends, two join flames, a debt is called in, a secret comes out) someone chooses, and you hear of it. A person\'s card shows their household and their bonds (kin, love, friends, rivals, enemies, debts: how warm, how much trust). Press B for the whole village\'s bonds. Bonds decide whom people tell a warning, who goes with them on a hunt, who stands with a betrayer, who grieves, and who would notice if someone they love were not themselves.',
  },
  {
    id: 'god_work',
    title: 'Work and trade',
    text:
      'Everyone who works has a trade, and each working day runs by itself, step by step, where you can watch it: Oswin Tolley the woodcutter wakes, takes his axe from home, walks to the nearest stand that still has trees (the near coppice at the edge of Whisperwood, then the far coppice out in the hem, then the near wilds past the wood\'s north edge), stands at a tree, swings his axe and fells it, one tree after another (each leaves a stump that grows back in four days), carries the wood to Garrick\'s shop, sells it at today\'s price, brings the coin home, pays the rent on rent day (every seventh day) and buys food for his family. Bram works the forge, Tobias the field, Corran the lake, Hess the deep wood, Elda the Kettle, and so on. Any step can fail for a real reason: the axe was lent, the trees are all cut, it is raining hard, a raid has closed the road, Greyjaw\'s pack is in the far wood, the forge has no charcoal because there is no wood in the village, the buyer is away, the price has fallen. Then the person stops and thinks (in their own words; with Claude online, Claude is their mind for that moment, and it can only choose what the game offers): find out why, go farther, borrow one, sell to someone else, sell something else, hold the goods, wait, ask a neighbour, ask at the stones. They also think at real turns of their working life: a short purse on rent day (a debt, selling the family\'s things, asking for time), a trade that keeps failing (a second job, a new trade), a good price (work longer), a child to send to learn a safe trade. A person\'s card shows their trade, what they are doing now, the step they are on, why it stopped and their last thought. Press E for the village\'s work and trade: today\'s prices and which way they are going, who is struggling and why, and the work being done right now. Prices follow what is in the village and what it needs: a week without the woodcutter makes wood dear, the forge goes cold and the Kettle cooks less; a raid on the stores makes food dear. Your acts touch it: bless the fields and there is more to harvest, give someone strength and they bring in more. Children never do a trade\'s dangerous work.',
  },
  {
    id: 'god_grow',
    title: 'Births, building and the village growing',
    text:
      'The village can grow. A couple (husband and wife, or two who joined flames, both people you can see and click: a child is never born to one person alone; Nell Tolley, Oswin\'s wife, walks the village like everyone else) may decide to have a child: they weigh their purse and larder, how full the house is, her age and health, grief in the house, fear of raids and the great ones, the children they have, and how full the whole village is; with Claude online, Claude can be their mind for that, but only among the choices the game offers. A follower may go up to the stones and ask for a child: you cannot make one, only bless them (take their offering, or lay a healing touch on either of them) and it comes sooner and easier. A couple where neither can carry a child may take in a foundling from Brindlecombe or Saltmere; the child\'s card says who took them in and where they came from, never that they were born here. A pregnancy lasts three quarters of a year (nine days in a twelve-day year) and shows on both their cards and the house card. On the day, the healer (Mira, or old Petra the midwife, or a neighbour) goes to the house, and about midday the baby is born: a new villager with a name the parents choose, a cradle, a place in the household and kin, and both parents named on the cards and in the village view (P). A baby is drawn small: a swaddled bundle asleep in the cradle, or awake in a parent\'s arms at midday and in the evening. The house pays for the lying-in and the mother rests from work for a few days (a long labour leaves her weak for longer; a healing touch helps). Babies grow up with the calendar into small children (about half a grown person\'s height), children (smaller and slighter), youths (near grown, like Tansy) and grown people, and are drawn at their size. Building runs the same way as work: someone decides it is needed (a grown child with a partner who wants a roof of their own, a house too crowded, a burned house, a roof falling in, a newcomer lodging at the Kettle, the Moot, followers who want a statue for you or your burned stones raised again), they find free land (inside the village first, then the edge of the vale and the near wilds; never on anything that stands there), put the coin together, buy wood at the market, fetch stone from the quarry, buy thatch from the Tolleys, find builders (their own family, and neighbours who help for coin or friendship) and the building rises on the map: marked ground, the frame, the walls, the roof. Any step can stop for a real reason (no land, no coin, no wood for sale, the quarry unsafe while the Mother of Slimes lives, no thatch, nobody to build, a builder hurt, rain, a raid, the Wellstone bearing no more flames), and then they think and choose what to do. A household moves into a finished house, or into an empty one (the Wayhouse first). Raiders can burn a house; the family lodges with kin and rebuilds. People come and go: a newcomer from the wider world now and then when there is room (they keep threshold night under the chapel roof), and when the village is too full someone goes down to Brightwater. Blessing the fields, driving off raids and giving a builder strength all help it grow. Press P to see it all. Babies and children are never given power, sent, offered, taken, put in a fight, or harmed by anything.',
  },
  {
    id: 'god_talk',
    title: 'The village talking',
    text:
      'When two people meet and one of them has something on their mind, they stop and talk: a few lines each, over their heads, one at a time. The game chooses what about from their real lives: the house short of food or coin, work that went wrong today, a baby or a child on the way, a house going up, a death, a raid or a great one, you and what you do, a warning found in the world, someone\'s power, love, a quarrel or a debt, a secret. With Claude online, a close friend\'s or kin\'s talk about something that matters may be written by Claude (a few a day), but what comes of it is always one of the things the game offers. Talk changes things: friends grow warmer or cooler, news passes from one to another (and grows a little in the telling, until someone who saw it puts it right), faith in you rises or falls, a warning about you spreads, a plan is made and carried out (lending coin, bringing food, helping build, going up to the stones together, joining a hunt, keeping apart), a quarrel starts or is made up, two grow fond. A betrayer may try to win a friend to the plot: the friend may join, or refuse, or come up to the stones and tell you. People remember what mattered and bring it up later; they keep or tell secrets. In the evening the Ember Kettle fills, and three or more talk together: a toast, an argument, a speech for you or against you. You cannot join in: you watch. Follow someone (F) to see a whole conversation; press L for every conversation with what came of it, and choose a person or a topic; a card shows who they lately talked with. What you do (a sign, a dream, an answered offering, a bolt) is talked about within hours. Children talk too, of play and chores and the great ones, but nobody draws a child into a plot, a plan or a secret. Babies do not talk.',
  },
  { id: 'controls', title: "Controls in the stranger's story (old saves)", controls: true },
  {
    id: 'weaving',
    title: 'Weaving',
    text:
      'You can do something no one in Hearthvale can: shape raw Drift with your hands. The village calls it weaving. A weave is a shape (how it leaves your hands), up to two essences (what it is made of: fire, frost, storm…) and up to two twists (how it behaves: split, bounce, homing…). You start with a small bolt of raw weave; every new shape, essence and twist is found through people who need a hand and the great foes around the valley. Make and name weaves in the Spellbook (Menu → Spellbook): 1 pick a shape, 2 add essences, 3 add twists; every change is saved onto your weave buttons at once. A cast costs mana, the blue bar, which fills again by itself. Hold a weave instead of tapping it and it gathers: let go and it flies up to two and a half times as strong and a little bigger, for up to two and a half times the mana (three times with the Charge twist; a beam pours instead, and the charge twist gathers twice as fast and hits harder still). You stand still to weave: while a weave gathers or pours the stick only turns you, and every cast plants your feet for a heartbeat as it leaves your hands; roll to break off. After a cast each weave needs a moment before it comes again, longer for the big ones: its button darkens, counts down the seconds and flashes when it is ready. To try every part before you have found it, Settings → Game → Try all magic; to spend your stat points again, Reset stat points beside it.',
  },
  {
    id: 'lyra',
    title: 'Lyra lives for herself',
    text:
      'Lyra and Hess carried you down off the Hollowcrown; you slept eighty-one days. When you woke, Lyra took the hearthwatch for reasons of her own: the stipend, a second blade for the ruins, and whatever ties you to Maren, the teacher who walked into the Sunken Ruins and never came back. She travels with you because she chooses to, while it is good for her. She weighs everything you ask, and she watches what you do. Treat her well and she will trust you. Hurt her, frighten her or harm the people she loves, and she will stop you, run to her people or shout for help. Hearthvale is her home: she never leaves it, and the village stands with her. She is not the only one who can walk with you: ask any grown man or woman of the village to travel with you, and they decide by their own mind (children stay at home). One companion at a time; you can also walk alone.',
  },
  {
    id: 'talking',
    title: 'Talking',
    text:
      'Open the chat and say anything: ask how she feels, what she thinks of someone, what she remembers. Ask for help in plain words, like "would you chop some wood?" or "stay here and keep watch", and offer her a fair share if you want a yes. The "To:" row at the top of the chat lets you speak to anyone within earshot the same way, or to Everyone nearby at once (say it aloud; a shout carries farther). T, or the Talk button, talks to whoever is in front of you; a tap or click on someone never opens talk. Put an act between asterisks (*bows*, *hugs her*) and they see you do it. Whatever someone feels about you, they always hear you, and answer as they feel: even silence is an answer. Small tags under her replies show what she remembered while she answered.',
  },
  {
    id: 'asking',
    title: 'Asking your companion for help',
    rows: [
      ['Follow', 'Ask them to walk with you.'],
      ['Wait', 'Ask them to wait where they are.'],
      ['Fight', 'Ask them to engage every creature nearby that is not a friend. Not everyone is a fighter: some will only defend.'],
      ['Defend', 'Ask them to fight only what threatens you or them.'],
      ['Hold back', 'Ask them to keep out of fights. Lyra still heals.'],
      ['Jobs', 'Lyra only: chopping, gathering, fishing, mining, foraging, cooking or collecting loot, delivered to you or the cottage chest.'],
    ],
  },
  {
    id: 'village',
    title: 'The village',
    text:
      'Of the hundred and fifty people in Hearthvale, eighteen are yours to know, and they live their own lives: they work, eat at the Kettle, talk to each other, gossip, and remember what you do. Walk up to anyone to talk; when two of them are talking nearby, you can listen in. In the morning, "While you slept" tells you what went on in the village overnight. Villagers with a gold ! over their heads have work for you; the Missions journal keeps track of it.',
  },
  {
    id: 'mind',
    title: 'People',
    text:
      'People shows you and everyone you have met, Lyra first while she matters most to you. Under You: how Hearthvale sees you, the talk about you and each villager’s view. For each person: what is between you, how they see you, and their life as far as you know it. What Lyra tells you, shows you or cites stays visible; what she keeps to herself is only counted, and her diary pages show once you have read them. Nobody’s soul is yours to edit. Settings → Minds → Back up saves her whole mind to a file.',
  },
  {
    id: 'falling',
    title: 'Falling, and death',
    text:
      'At no health you fall and lie bleeding: the ring under you counts the seconds you have left, and your heart races as it closes. Call for help: Lyra and anyone in earshot may come, help you up or carry you to Mira in time (the gold ring shows how far along they are). You can crawl a little, but it opens the wound. If nobody comes, you die, and unless Sister Aveline keeps a flame for you at the chapel, your story ends for good: the save moves to Past lives. Coming back costs everything you carried: your coins stay where you fell, in a ring of embers. Walk back and press E (or the hand button) to take them; die again before you get there and they are gone. If you have earned and taken up the Last Stand, you rise instead for one burning minute, and then you die for good. You can carry the fallen too. Settings → Game can soften death to waking at home.',
  },
  {
    id: 'days',
    title: 'Days and nights',
    text:
      'A day lasts about fifteen minutes. Wolves grow bolder at night and moonpetals only open after dark. Sleep in your bed (in the Wayhouse; Menu → Home shows the way) at any hour to wake the next morning healed, unless a fight is near; Lyra writes in her diary while you rest, and the game saves. Sit on any chair, stool or bench with the use button; move to stand up. She sleeps in the spare bed only while she trusts you; otherwise she keeps her old room at the Ember Kettle.',
  },
  {
    id: 'saving',
    title: 'Saving',
    text:
      'The game saves on its own every minute, when you sleep and when missions move forward; Menu → Save saves right away. When played on claude.ai it can also keep a copy in your account, so your journey follows you between devices.',
  },
];

export const TITLE_TAGLINES = [
  'Something old wakes under the shrine in Whisperwood. Give a little of it away.',
  'A tale of Hearthvale, and of a friend who walks beside you by choice.',
  'Some lights are carried. Some walk beside you.',
  'The ruins are quiet. Lyra is not.',
];

// Lines for the reset confirmation and data tab, kept here with the rest of the voice.
export const RESET_WARNING =
  'She will forget everything: every memory, every person, every diary page, and how she feels about you. This cannot be undone. Export her mind first if you might want her back.';
