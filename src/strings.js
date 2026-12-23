// All text the player can read. The simulation only knows the ids.

export const strings = {
  title: 'Sandflykt',

  // Put into index.html at build time, so it is there even if the script is not.
  fail: 'Sandflykt did not start. Reload the page, or try another browser.',
  failDetail: (reason) => `Reported error: ${reason}`,

  prompt: {
    rest: 'Rest in the ålabod',
    radio: 'Turn on the radio',
    radioNext: 'Next line',
    enterBunker: 'Go in',
    leaveBunker: 'Go out',
    takeStone: 'Pick up the stone',
    takeAmber: 'Pick up the amber',
    takeDrop: (amount) => (amount === 1 ? 'Pick up your piece of amber' : `Pick up your ${amount} pieces of amber`),
    carry: 'Take him on your back',
    letDown: 'Let him down',
    setDown: 'Set him down',
  },

  message: {
    wokeRested: (night) => `Night ${night}.`,
    wokeDrowned: (night) => `Night ${night}. The sea has put you back at the ålabod.`,
    steep: 'The sand is too steep here.',
    tooDark: 'It is too dark to go on.',
    deep: 'The bottom drops off here.',
    stone: 'A vätteljus.',
    carry: 'He climbs up and holds on.',
    fell: 'You fall. He is back in the surf.',
    winded: 'Out of breath.',
    dropTaken: 'Your amber.',
  },

  // Sea weather. Wind and drifting sand follow the sand state of the night.
  radio: {
    head: () => 'Sea weather for the southern Baltic and Hanöbukten.',
    wind: (sand) =>
      sand === 1
        ? 'Wind east, nine to twelve metres per second. Drifting sand along the coast by morning.'
        : 'Wind west, eight to eleven metres per second. Drifting sand along the coast by morning.',
    visibility: () => 'Visibility moderate in mist, poor in rain.',
    yngsjo: () => 'Yngsjö, one man in the surf, asks to be carried to the kyrkogård.',
    hano: () => 'Hanö, southeast seven, visibility four kilometres, pressure one thousand and nine, falling.',
    water: () => 'Water temperature six degrees. Next report at 21.50.',
  },

  note: {
    radio: 'Radio, sea weather. The man in the surf at Yngsjö asks to be carried to the kyrkogård.',
    sandOut: 'The sand has moved. There is a concrete door on the sea side of the dune. The ridge is too steep to walk.',
    sandBack: 'The sand has moved back. The door is under it. The ridge can be walked.',
    stone: 'Found a vätteljus in the bunker. It gives enough light to walk by.',
    tooDark: 'The pines are too dark to walk through without a light.',
    fell: 'Fell with him. He went back to the surf. He is heavier further inland. Stand still to get breath back.',
    drowned: (amount) => `Walked out too deep and drowned. Woke in the ålabod.${left(amount)}`,
    drownedAgain: (amount, lost) => `Drowned again.${lost ? ' The amber from last time is gone.' : ''}${left(amount)}`,
  },

  notebook: {
    title: 'Notebook',
    empty: 'Nothing written yet.',
    night: (n) => `Night ${n}`,
    amber: (n) => `Amber: ${n}`,
    close: 'Close',
  },

  key: { interact: 'E' },

  // The rooms, at index.html?rooms
  rooms: {
    hint: {
      walk: 'A and D, or Left and Right: walk.',
      crawl: 'S or Down: hold to crawl.',
      heave: 'Space against an edge: heave yourself up.',
      boards: 'The boards are rotten.',
      ladder: 'S or Down: climb down. W or Up: climb up.',
      shake: 'Left, right, left, right.',
      throw: 'W or Up, and X: throw the spear up into the wood.',
      climb: 'W or Up: climb. X: pull the spear back.',
    },
    message: {
      spear: 'A ljuster. X or J: thrust.',
      rope: 'A rope for the spear.',
      bolted: 'The hatch is bolted from below.',
      hatch: 'The hatch is open.',
    },
    done: (time, back, grabs, lost, deaths) => `The top of the dune, after ${time}. From the rope to here: ${back}. Grabs: ${grabs}. Hearts lost: ${lost}. Deaths: ${deaths}. R: start again.`,
    keyboard: 'These rooms need a keyboard for now.',
  },

  touch: {
    left: 'Walk left. Tap twice and hold to run',
    right: 'Walk right. Tap twice and hold to run',
    jump: 'Jump',
    interact: 'Do',
    notebook: 'Notebook',
  },

  ending: 'He lies down by the wall. There is room.',
};

function left(amount) {
  if (!amount) return '';
  return amount === 1 ? ' One piece of amber is still out there.' : ` ${amount} pieces of amber are still out there.`;
}
