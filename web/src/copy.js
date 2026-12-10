// Every line of English the game shows, in one place.

// How to play, in Bayan's words (Feedback doc, revised 9 December, 13:50).
export const TUTORIAL = [
  {
    img: "/assets/ui/lantern_icon.png",
    title: "Welcome to Nureen's world!",
    text: "Nureen Lanterns live in the desert. Help them build it up into a town. Darkness lurks at the edge of the land and tries snatching Nureens that get too close!",
    next: "Start",
  },
  {
    img: "/assets/props/house2.png",
    title: "Building",
    text: "Pick a building or item from the bar at the bottom and click on the ground to put it there. Each item costs stars. The shovel takes an item away and gives you back half of what it cost. Start by digging up a few rocks and trees to make space to build your town!",
  },
  {
    img: "/assets/fx/flame10_1.png",
    title: "The darkness",
    text: "Darkness grabs a lantern that strays too near the edge. Then it is time to battle! Recite a whole surah, one ayah at a time. Each ayah you get right throws balls of light at the darkness and pushes it back, and the lantern is free when you finish the last ayah. After each battle you get stars, and after a few battles there is new land to build on. Want another round? You can press Start battle whenever you like!",
  },
  {
    img: "/assets/ui/star.png",
    title: "New surahs are strongest",
    text: "Complete two previously recited surahs or a single new surah to defeat the darkness. New surahs have double power and give double star rewards! You will receive stars based on how long your surah is, if it is new or not, and how perfect your recitation is. The stars can then be used to build your village. A surah you recite with 90% or more right loses power each time: double, normal, half, then it needs recharging. It is ready again after 5 other surahs, or the next day.",
  },
  {
    img: "/assets/fx/buff_6.png",
    title: "Recitation",
    text: "The words of each ayah start hidden. Recite from memory, and see how well you do: green if you got it right, red if not, grey if you missed it. Stuck on a word? Ask for a Hint! It opens the next hidden word and shows it in Arabic, with the sounds written in English letters under it. An ayah only throws light if at least half its words are right without a Hint.",
    next: "Let's build",
  },
];

export const TUTORIAL_HELP = "How to play";
export const TUTORIAL_NEXT = "Next";

export const TABS = { buildings: "Buildings", nature: "Nature", props: "Props" };

// shovelOn and moveOn show only the first time (main.js, firstTime)
export const MSG = {
  noStars: "Not enough stars. Win a battle for more.",
  dark: "Darkness covers that land. Win a battle to free it.",
  taken: "Something is already there.",
  nothingToDig: "Nothing to dig up there.",
  refund: (n) => `You gained ${n} ${n === 1 ? "star" : "stars"}.`,
  shovelOn: "Shovel: tap a thing to take it away. Tap the shovel again to stop.",
  moveOn: (name) => `Move the ${name.toLowerCase()}, then tap to put it down. Undo puts it back.`,
  undone: "Undone.",
  undoTaken: "Cannot undo: something is in the way.",
  undoStars: "Not enough stars to undo that dig.",
  undoGone: "Cannot undo that now.",
  reached: "The darkness reaches out for a lantern!",
  warning: "The darkness is reaching for a lantern! Quick, finish up.",
  captured: "The darkness has grabbed a lantern!",
  noLanterns: "Every lantern is safe at home.",
  // the land grew and the town has a new lantern (Bayan, game doc 10 December)
  newLantern: (n) => (n === 1 ? "A new lantern!" : "New lanterns!"),
};

export const BATTLE = {
  pick: "Pick a surah. One at double power, or two at normal power, beat the darkness.",
  pickAgain: "The darkness is weaker. One more surah finishes it!",
  // the battle list in groups by power (Bayan, 9 December 23:34); a recital
  // at 90% or more takes a step of power: double, normal, half, recharging
  groups: { new: "Double power", normal: "Normal power", half: "Half power", spent: "Recharging" },
  tagSpent: (n) => `${n} ${n === 1 ? "surah" : "surahs"} or tomorrow`,
  progress: (n) => `${n} ${n === 1 ? "ayah" : "ayahs"}`,
  progressFrom: (from, n) => `From ayah ${from} of ${n}`,
  popup: "The words are hidden. Recite the whole surah: they open as you go and get their colours at Stop. Hint opens the next word.",
  record: "Recite the surah",
  recordFrom: (n) => `Recite from ayah ${n}`,
  stop: "Stop and check",
  recording: "Listening... recite the surah, then press Stop and check.",
  listening: "Listening...",
  checking: "Checking...",
  right: "Well done! Light hits the darkness.",
  done: "You finished the surah!",
  weak: (ayahs) => {
    const list = ayahs.length === 1 ? `Ayah ${ayahs[0]}` : `Ayahs ${ayahs.slice(0, -1).join(", ")} and ${ayahs.at(-1)}`;
    const one = ayahs.length === 1;
    return `${list} had under half ${one ? "its" : "their"} words right without a Hint, so no light.`;
  },
  rightWithMistakes: (n) =>
    `Well done, you finished the surah! ${n === 1 ? "One word was" : `${n} words were`} not right, so fewer stars.`,
  goOn: (n, wrong) =>
    `${wrong ? `${wrong === 1 ? "One word was" : `${wrong} words were`} not right. ` : ""}Keep going from ayah ${n}.`,
  notHeard: "No words heard. Press the button and recite.",
  tooShort: "Too short. Recite, then press Stop and check.",
  noMic: "No microphone. Let the browser use it.",
  noChecker: "Could not check. Try again in a moment.",
  leave: "Leave (the lantern stays caught)",
  // the third battle after leaving part way: no leaving until it is won (Bayan, 10 December)
  leaveLocked: "Win this battle to leave",
  win: (stars, doubled, tripled) =>
    `You earned ${stars} stars${bonus(doubled, tripled)}. The darkness pulls back: new land to build on!`,
  winSoon: (stars, doubled, tripled) => `You earned ${stars} stars${bonus(doubled, tripled)}.`,
  winTop: (stars, doubled, tripled) =>
    `You earned ${stars} stars${bonus(doubled, tripled)}. The darkness is as far back as it goes.`,
  // the surah of the day (Bayan, 10 December): its own spot at the top of the
  // list, with how many of its 10 goes today are left
  today: "Surah of the day",
  todayLeft: (n) => `${n} left`,
};

// what the win line says about extra stars: double for a new surah, three
// times for the surah of the day
function bonus(doubled, tripled) {
  const parts = [tripled && "3 times for the surah of the day", doubled && "double for a new surah"].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

// Manage surahs: which surahs the battle list shows (Bayan, 9 December late evening).
export const MANAGE = {
  button: "Manage surahs",
  title: "Manage surahs",
  intro: "Tick the surahs for battles.",
  groups: { fatihah: "Al-Fatihah", baqarah: "Al-Baqarah", juz30: "Juz 30" },
  all: "All of juz 30",
  keepOne: "Keep at least one surah ticked.",
  done: "Done",
};

export const SOUND = { on: "Sound on", off: "Sound off" };

// The battle button in the bar: Resume battle while a battle left part way waits.
export const BATTLE_BUTTON = { start: "Start battle", resume: "Resume battle" };
