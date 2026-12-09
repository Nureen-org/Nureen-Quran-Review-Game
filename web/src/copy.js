// Every line of English the game shows, in one place.

export const TUTORIAL = [
  {
    img: "/assets/ui/lantern_icon.png",
    title: "Welcome to Lantern City",
    text: "The lanterns live in a little town in the desert. Help them build it up, and keep them safe from the darkness at the edge of the land.",
    next: "Start",
  },
  {
    img: "/assets/props/house2.png",
    title: "Building",
    text: "Pick something from the bar at the bottom. It follows your mouse or finger; move it where you want it, then click or tap to put it down. Each thing costs stars. Tap something you have put down to pick it up and move it. The shovel takes a thing away and gives you back half of what it cost. Start by digging up a few rocks.",
  },
  {
    img: "/assets/fx/flame10_1.png",
    title: "The darkness",
    text: "Now and then the darkness grabs a lantern that strays too near the edge. Then it is time to battle. Recite a whole surah in one go. Each ayah you get right throws balls of light at the darkness and pushes it back, and the lantern is free when you finish the last ayah. You get stars, and there is new land to build on. You can also press Initiate battle whenever you are ready.",
  },
  {
    img: "/assets/ui/star.png",
    title: "New surahs are strongest",
    text: "A surah you have never finished in a battle has full power. A surah you have finished before has half the power, so you will need a second surah to win.",
  },
  {
    img: "/assets/fx/smoke_5.png",
    title: "The hint cloud",
    text: "The words of the surah start hidden. Recite from memory: the words open as you reach them, and when you press Stop every word is coloured: green if you got it right, red if not, grey if you missed it. Stuck on a word? Press the cloud that says Hint. It opens the next hidden word and shows it in Arabic, with the sounds written in English letters under it.",
    next: "Let's build",
  },
];

export const TUTORIAL_NEXT = "Next";

export const TABS = { buildings: "Buildings", nature: "Nature", props: "Props" };

export const MSG = {
  noStars: "Not enough stars yet. Win a battle to earn more.",
  dark: "The darkness covers that land. Win a battle to free it.",
  taken: "Something is already there.",
  nothingToDig: "Nothing to dig up there.",
  refund: (n) => `Dug up. You got ${n} ${n === 1 ? "star" : "stars"} back.`,
  shovelOn: "Shovel: tap a thing to take it away. Tap the shovel again, or press Esc, to stop.",
  placeOn: (name) => `Move the ${name.toLowerCase()} where you want it, then tap it to put it down. Tap it in the bar again, or press Esc, to stop.`,
  moveOn: (name) => `Move the ${name.toLowerCase()} to a new spot, then tap it to put it down. Undo or Esc leaves it where it was.`,
  undone: "Undone.",
  undoTaken: "That cannot be undone now: something is in the way.",
  undoStars: "Not enough stars to undo that dig.",
  undoGone: "That cannot be undone now.",
  warning: "The darkness is reaching for a lantern! Quick, finish what you are doing.",
  captured: "The darkness has grabbed a lantern!",
  noLanterns: "Every lantern is safe at home.",
};

export const BATTLE = {
  pick: "Pick a surah to recite. Two surahs you have recited before, or one new surah, will beat the darkness.",
  pickAgain: "The darkness is weaker. Recite one more surah to the end to finish it off.",
  tagNew: "New surah: double power",
  tagHalf: "Recited before: normal power",
  progress: (n) => `${n} ayahs`,
  progressFrom: (from, n) => `From ayah ${from} of ${n}`,
  popup: "The words are hidden. Recite the whole surah: they open as you reach them, and get their colours when you press Stop. Press Hint to open the next word.",
  record: "Recite the surah",
  recordFrom: (n) => `Recite from ayah ${n}`,
  stop: "Stop and check",
  recording: "Listening... recite the whole surah, then press Stop and check.",
  checking: "Checking...",
  right: "Well done! Light hits the darkness.",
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

export const SOUND = { on: "Sound on", off: "Sound off" };
