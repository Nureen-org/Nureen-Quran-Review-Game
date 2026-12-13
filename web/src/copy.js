// Every line of English the game shows, in one place.

// How to play, in Bayan's words (Feedback doc, revised 9 December, 13:50).
export const HOW_TO_PLAY = [
  {
    img: "/assets/ui/lantern_icon.png",
    title: "Welcome to Nureen's world!",
    text: "Nureen Lanterns live in the desert. Help them build it up into a town. Fog lies at the edge of the land, and a lantern that wanders too close gets lost in it. Recite surahs to build a bridge through the fog and bring her home. Each time she comes home, you earn stars and the fog lifts from more land to build on!",
  },
  {
    img: "/assets/props/house2.png",
    title: "Building",
    text: "Pick a building or item from the bar at the bottom and click on the ground to put it there. Each item costs stars. The shovel takes an item away and gives you back half of what it cost. Use the hand to pick things up and move them. Start by digging up a few rocks and trees to make space to build your town!",
  },
  {
    img: "/assets/props/water1.png",
    title: "The fog",
    text: "A lantern that wanders too near the edge gets lost in the fog and waits on a little island. Then it is time for a Quran challenge! Recite a whole surah, one ayah at a time. Each ayah you get right blows some fog away and lays a stone of a bridge to her island. When the bridge is finished, she walks home. Then you get stars, and the fog lifts from new land to build on. Want another round? You can press Start a Quran challenge whenever you like!",
  },
  {
    img: "/assets/ui/star.png",
    title: "Discover new surahs",
    text: "Two surahs you have recited before, or one new surah, finish the bridge. New surahs give double practice rewards: a longer stretch of bridge and twice the stars! You get stars for how long your surah is, whether it is new, and how well you recite it. Use the stars to build your village. Each time you recite a surah with 90% or more right, its practice rewards decrease: double, normal, half. Then its practice rewards will reset after 5 other surahs, or the next day.",
  },
  {
    img: "/assets/fx/buff_6.png",
    title: "Recitation",
    text: "The words of each ayah start hidden. Recite from memory, and see how well you do: green if you got it right, red if not, grey if you missed it. Stuck on a word? Ask for a Hint! It opens the next hidden word and shows it in Arabic, with the sounds written in English letters under it. An ayah only lays a stone if at least half its words are right without a Hint.",
    next: "Let's build",
  },
];

export const TUTORIAL_HELP = "How to play";

// Bayan's new start (11 December): one welcome panel when a game begins, a line
// about earning stars the first time they run short, and a panel the first time
// the darkness attacks. Each shows once for each game (kept in the save).
export const WELCOME = {
  title: "Welcome to Nureen's world!",
  text: "Nureen Lanterns live in the desert. Help them build it up into a town. Fog lies at the edge of the land, and a lantern that wanders too close gets lost in it. Recite surahs to build a bridge through the fog and bring her home. Each time she comes home, you earn stars and the fog lifts from more land to build on!",
  start: "Start!",
};
export const STARS_HINT = "You can earn more stars with a Quran challenge, or by collecting and selling things with the shovel.";
export const FIRST_BATTLE = {
  title: "Bring Nureen home!",
  text: "Nureen is waiting on a little island in the fog. Recite surahs to build her a bridge home! New surahs give double practice rewards. A surah you recite often gives less for a while, then its rewards reset. If you get stuck, ask for a hint! Every challenge takes one to three surahs.",
  ok: "OK",
};
export const TUTORIAL_NEXT = "Next";

export const TABS = { buildings: "Buildings", nature: "Nature", props: "Props" };
// the worlds' tabs above them, once a new world has land (Bayan, 10 December 22:53)
export const WORLD_TABS = { desert: "Desert", mushroom: "Mushroom", shipwreck: "Autumn" };

// shovelOn and moveOn show only the first time (main.js, firstTime)
export const MSG = {
  noStars: "Not enough stars.",
  dark: "That land is still in the fog.",
  taken: "Something is there.",
  // more lanterns than a prayer space holds (Bayan, 13 December 12:14)
  spaceFull: "The prayer space is full: clear room around it.",
  // the box at the first prayer in a world with no prayer space (Bayan, 13 December 14:58)
  spaceTip: "Nureen would love a prayer space! Clear a space from trees and rocks and buy a prayer space.",
  spaceTipOk: "OK",
  // an item put on another world's land, and a world's tab while none of its land is in view
  wrongWorld: (name) => `This goes on ${name} land.`,
  worldLocked: (name) => `Look at the ${name} land to build there.`,
  nothingToDig: "Nothing to dig up there.",
  refund: (n) => `+${n} ${n === 1 ? "star" : "stars"}`,
  shovelOn: "Tap a thing to dig it up.",
  // the first tap on a placed thing with the hand off (Bayan, 13 December 14:58)
  handOff: "Tap the hand to move things.",
  moveOn: (name) => `Tap where the ${name.toLowerCase()} goes.`,
  undone: "Undone.",
  undoTaken: "Something is in the way.",
  undoStars: "Not enough stars.",
  undoGone: "Cannot undo that now.",
  reached: "The fog drifts over to a lantern!",
  warning: "Careful, the fog is close.",
  captured: "A lantern has wandered into the fog!",
  noLanterns: "Every lantern is safe at home.",
  // the land grew and the town has a new lantern (Bayan, game doc 10 December)
  newLantern: (n) => (n === 1 ? "A new lantern!" : "New lanterns!"),
  // more Nureens than room in the houses (Karim and Bayan, 13 December 15:47)
  needHouse: (n) => `${n === 1 ? "A Nureen needs" : `${n} Nureens need`} a home. Build a house!`,
  // how many can live in a house, in its name on hover
  roomFor: (n) => `Room for ${n} ${n === 1 ? "Nureen" : "Nureens"}`,
};

export const BATTLE = {
  pick: "Pick a surah",
  pickAgain: "One more surah!",
  // the surah list in groups by practice rewards (Bayan, 9 December 23:34; Salim's
  // words, 12 December); a recital at 90% or more takes a step: double, normal, half, reset
  groups: { new: "Double practice rewards", normal: "Normal practice rewards", half: "Half practice rewards", spent: "Rewards reset" },
  tagSpent: (n) => `${n} ${n === 1 ? "surah" : "surahs"} or tomorrow`,
  progress: (n) => `${n} ${n === 1 ? "ayah" : "ayahs"}`,
  progressFrom: (from, n) => `From ayah ${from} of ${n}`,
  popup: "Recite the whole surah. Hint shows the next word.",
  record: "Recite the surah",
  recordFrom: (n) => `Recite from ayah ${n}`,
  stop: "Stop and check",
  recording: "Listening...",
  listening: "Listening...",
  checking: "Checking...",
  right: "Well done!",
  done: "You finished the surah!",
  weak: (ayahs) => {
    const list = ayahs.length === 1 ? `Ayah ${ayahs[0]}` : `Ayahs ${ayahs.slice(0, -1).join(", ")} and ${ayahs.at(-1)}`;
    return `${list}: not enough words right.`;
  },
  rightWithMistakes: (n) => `Well done! ${n === 1 ? "1 word" : `${n} words`} not right.`,
  goOn: (n, wrong) =>
    `${wrong ? `${wrong === 1 ? "1 word" : `${wrong} words`} not right. ` : ""}Keep going from ayah ${n}.`,
  notHeard: "No words heard.",
  tooShort: "Too short.",
  noMic: "No microphone. Let the browser use it.",
  noChecker: "Could not check. Try again.",
  leave: "Leave",
  // the challenge after one left part way: no leaving until it is won (Bayan, 12 December 09:14)
  leaveLocked: "Finish this bridge to bring her home",
  win: (stars, doubled, tripled) => `You earned ${stars} stars${bonus(doubled, tripled)}. The fog lifted from new land!`,
  winTop: (stars, doubled, tripled) => `You earned ${stars} stars${bonus(doubled, tripled)}.`,
  // the surah of the day (Bayan, 10 December): its own spot at the top of the
  // list, with how many of its 10 goes today are left, and a small x3 for its
  // three times the stars (Bayan, 10 December 18:40: "Don't write it all out")
  today: "Daily recitation bonus",
  todayTimes: "x3",
  todayLeft: (n) => `${n} left`,
  newTimes: "x2",
  starsAlt: "stars",
};

// what the win line says about extra stars: x3 for the surah of the day, x2
// for a new surah (three times replaces double when both)
function bonus(doubled, tripled) {
  return tripled ? " (x3)" : doubled ? " (x2)" : "";
}

// Manage surahs: which surahs the battle list shows (Bayan, 9 December late evening).
export const MANAGE = {
  button: "Manage surahs",
  title: "Manage surahs",
  intro: "Tick the surahs for Quran challenges.",
  groups: { fatihah: "Al-Fatihah", baqarah: "Al-Baqarah", juz30: "Juz 30" },
  all: "All of juz 30",
  keepOne: "Keep one ticked.",
  done: "Done",
};

export const SOUND = { on: "Sound on", off: "Sound off" };

// The challenge button in the bar: Resume challenge while a round left part way waits.
export const BATTLE_BUTTON = { start: "Start a Quran challenge", resume: "Resume challenge" };

// Prayer times (Bayan, 11 December): few words, for children. The game has English
// text only, so the names are given in English and Arabic (logic/prayer.js).
export const PRAYER = {
  ask: {
    title: "Prayer times",
    text: "Where are you? Nureen can tell you when it is time to pray. Your place stays on this device.",
    yes: "Yes",
    no: "No thanks",
  },
  find: "Prayer times",
  // when the browser cannot give the place, or to change it: a town typed in, found in a list kept in the game (GeoNames)
  place: {
    title: "Where do you live?",
    change: "Change place",
    text: "Type the name of your town or country.",
    none: "No town found.",
    gps: "Use my location",
    close: "Close",
    loading: "Loading towns...",
    saved: (label) => `Prayer times for ${label}`,
  },
  // Bayan, 11 December evening: the Nureens pray until Finished praying. 12 December 14:50: "Don't give options
  // when it is time to pray. Just put the notification it is time to pray, pray along with Nureen. When they finish
  // they can turn it off." So the notice has no choices; 19:30: Finished praying only in the bar.
  now: "Pray now",
  // 12 December 20:38: the button names the prayer, so the child knows which one it is
  nowNamed: (name) => (name ? `Pray ${name} now` : "Pray now"),
  finished: "Finished praying",
  panel: {
    title: (name) => `Time for ${name}`,
    // a voluntary prayer, between Shuruq and Dhuhr, when no prayer is due (Bayan, 13 December 09:10, after Karim)
    free: "Time to pray",
    text: "It is time to pray. Pray along with Nureen.",
  },
  clock: (name) => `Next prayer: ${name}`,
  // after Fajr the countdown is to Shuruq, which is not a prayer
  shuruq: (name) => `Fajr ends at ${name}`,
};

// The tutorial, every panel's words in one place (Bayan's text of 12 December,
// second version, a draft for her review): the welcome, then the panels the
// game shows the first time something happens, each once for each game, all
// with the welcome's look and the speaker to read them aloud. An empty title
// shows no title.
export const TUTORIAL = {
  // when the game opens for the first time
  welcome: {
    title: "Welcome to Nureen's world!",
    text: "Nureen Lanterns live in the desert. Help them build a town! Fog lies at the edge of the land. A lantern that wanders too close gets lost in it. Bring her home by reciting surahs. Each time she comes home, you earn stars and the fog lifts from more land.",
    button: "Start!",
  },
  // the first time a spot is full, or the stars run low (the shovel blinks)
  full: {
    title: "",
    text: "Something is in the way! Tap the shovel, then tap a tree or a rock to collect it.",
    button: "OK",
  },
  // after the first tree or rock is collected, with the stars it really gave (the challenge button blinks)
  cleared: {
    title: "Well done!",
    text: (n) => `You just earned ${n} ${n === 1 ? "star" : "stars"} and cleared space to build! You can also earn stars with a Quran challenge.`,
    button: "OK",
  },
  // the first time a tree or a rock is tapped without the shovel or the hand (the hand blinks)
  move: {
    title: "",
    text: "Trees and rocks can move! Tap the hand, then drag one to a new spot.",
    button: "OK",
  },
  // the first time a lantern is lost in the fog
  rescue: {
    title: "Bring Nureen home!",
    text: "Nureen is waiting on a little island in the fog. Recite surahs to build her a bridge home! If you get stuck, ask for a hint. Every Quran challenge takes one to three surahs.",
    button: "Start!",
  },
};
