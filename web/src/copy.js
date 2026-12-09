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
    text: "Darkness grabs a lantern that strays too near the edge. Then it is time to battle! Recite a whole surah, one ayah at a time. Each ayah you get right throws balls of light at the darkness and pushes it back, and the lantern is free when you finish the last ayah. After each battle, you get stars, and there is new land to build on. Want another round? You can press Start battle whenever you like!",
  },
  {
    img: "/assets/ui/star.png",
    title: "New surahs are strongest",
    text: "Complete two previously recited surahs or a single new surah to defeat the darkness. New surahs have double power and give double star rewards! You will receive stars based on how long your surah is, if it is new or not, and how perfect your recitation is. The stars can then be used to build your village. A surah you recite with 90% or more right gets tired: next time it has half power, and after that it needs to recharge. It is ready again after you recite 5 other surahs, or the next day.",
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
  noStars: "Not enough stars yet. Win a battle to earn more.",
  dark: "The darkness covers that land. Win a battle to free it.",
  taken: "Something is already there.",
  nothingToDig: "Nothing to dig up there.",
  refund: (n) => `You gained ${n} ${n === 1 ? "star" : "stars"}.`,
  shovelOn: "Shovel: tap a thing to take it away. Tap the shovel again, or press Esc, to stop.",
  moveOn: (name) => `Move the ${name.toLowerCase()} to a new spot, then tap it to put it down. Undo or Esc leaves it where it was.`,
  undone: "Undone.",
  undoTaken: "That cannot be undone now: something is in the way.",
  undoStars: "Not enough stars to undo that dig.",
  undoGone: "That cannot be undone now.",
  reached: "The darkness reaches out for a lantern!",
  warning: "The darkness is reaching for a lantern! Quick, finish what you are doing.",
  captured: "The darkness has grabbed a lantern!",
  noLanterns: "Every lantern is safe at home.",
};

export const BATTLE = {
  pick: "Pick a surah to recite. One new surah, or two at normal power, will beat the darkness.",
  pickAgain: "The darkness is weaker. Recite one more surah to the end to finish it off.",
  tagNew: "New surah: double power",
  tagNormal: "Recited before: normal power",
  // a surah recited well gets tired, then needs to recharge (Bayan, 9 December evening)
  tagTired: "Half power",
  tagSpent: (n) => `Recharging: recite ${n} other ${n === 1 ? "surah" : "surahs"} or come back tomorrow`,
  progress: (n) => `${n} ${n === 1 ? "ayah" : "ayahs"}`,
  progressFrom: (from, n) => `From ayah ${from} of ${n}`,
  popup: "The words are hidden. Recite the whole surah: they open as you reach them, and get their colours when you press Stop. Press Hint to open the next word.",
  record: "Recite the surah",
  recordFrom: (n) => `Recite from ayah ${n}`,
  stop: "Stop and check",
  recording: "Listening... recite the whole surah, then press Stop and check.",
  listening: "Listening...",
  checking: "Checking...",
  right: "Well done! Light hits the darkness.",
  done: "You finished the surah!",
  weak: (ayahs) => {
    const list = ayahs.length === 1 ? `Ayah ${ayahs[0]}` : `Ayahs ${ayahs.slice(0, -1).join(", ")} and ${ayahs.at(-1)}`;
    const one = ayahs.length === 1;
    return `${list} had fewer than half ${one ? "its" : "their"} words right without a Hint, so ${one ? "its" : "their"} light did not count.`;
  },
  rightWithMistakes: (n) =>
    `Well done, you finished the surah! ${n === 1 ? "One word was" : `${n} words were`} not right, so the ground cracked and you earn fewer stars.`,
  goOn: (n, wrong) =>
    `${wrong ? `${wrong === 1 ? "One word was" : `${wrong} words were`} not right, so the ground cracked. ` : ""}Keep going: recite from ayah ${n} to the end.`,
  notHeard: "No words were heard. Press the button and recite the surah.",
  tooShort: "That was too short. Press the button, recite, then press Stop and check.",
  noMic: "The microphone is not available. Check that the browser may use it.",
  noChecker: "The checker could not be reached. Try again in a moment.",
  leave: "Leave for now (the lantern stays caught)",
  win: (stars, doubled) =>
    `You earned ${stars} stars${doubled ? " (a new surah gives double stars)" : ""}. The darkness pulls back and there is new land to build on.`,
  winTop: (stars, doubled) =>
    `You earned ${stars} stars${doubled ? " (a new surah gives double stars)" : ""}. The darkness is already as far back as it can go.`,
};

// Manage surahs: which surahs the battle list shows (Bayan, 9 December late evening).
export const MANAGE = {
  button: "Manage surahs",
  title: "Manage surahs",
  intro: "Tick the surahs you want in the battle list.",
  groups: { fatihah: "Al-Fatihah", baqarah: "Al-Baqarah", juz30: "Juz 30" },
  all: "All of juz 30",
  keepOne: "Keep at least one surah ticked.",
  done: "Done",
};

export const SOUND = { on: "Sound on", off: "Sound off" };

// The battle button in the bar: Resume battle while a battle left part way waits.
export const BATTLE_BUTTON = { start: "Start battle", resume: "Resume battle" };
