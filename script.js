{
  // Game select screen for the portfolio. Owns the selected game, the driveable cab,
  // the ClashCombo table and which clips are playing. Exposes nothing globally.
  const byId = (id) => document.getElementById(id);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let clipsPaused = reducedMotion;

  // The cab clip was recorded at a steady 96 km/h, so playback rate 1 equals 96.
  const CLIP_SPEED_KMH = 96;
  const NOTCH_SPEEDS_KMH = [0, 24, 48, 72, 96, 120];
  const ACCELERATION_KMH_PER_SECOND = 26;
  const SLOWEST_PLAYBACK_RATE = 0.07;

  const cabClip = byId("cabClip");
  const throttle = byId("throttle");
  const speedDisplay = byId("speedDisplay");
  const speedDial = byId("speedDial");
  let speedKmh = NOTCH_SPEEDS_KMH[throttle.value];
  let previousFrameTime = 0;
  let cabFrameRequest = 0;
  let cabVisible = true;

  const SEGMENTS = {
    a: "M3 0h12l-3 4H6z", b: "M16 1v12l-4-2V5z", c: "M16 15v12l-4-4v-6z", d: "M3 28h12l-3-4H6z",
    e: "M2 15v12l4-4v-6z", f: "M2 1v12l4-2V5z", g: "M4 14l2-2h6l2 2-2 2H6z",
  };
  const LIT_SEGMENTS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];

  function buildSpeedDisplay() {
    const digits = [0, 1, 2, 3].map((position) => {
      const segments = Object.entries(SEGMENTS).map(([name, path]) => `<path data-segment="${name}" d="${path}"/>`);
      return `<g transform="translate(${3 + position * 21.5} 4) skewX(-4)">${segments.join("")}</g>`;
    });
    speedDisplay.innerHTML = digits.join("") + '<path class="on" d="M64 29h3v3h-3z"/>';
  }

  function buildSpeedDial() {
    const labels = [0, 20, 40, 60, 80, 100, 120].map((speed) => {
      const angle = ((speed - 60) * 2 * Math.PI) / 180;
      return `<text x="${Math.sin(angle) * 29}" y="${-Math.cos(angle) * 29 + 3}">${speed}</text>`;
    });
    speedDial.innerHTML = `
      <circle r="48" fill="#e9e6c4"/><circle r="41" fill="#2b2a6b"/>
      <g fill="#f3f1dc" font-size="9" font-family="Barlow, Arial" text-anchor="middle">${labels.join("")}</g>
      <path id="needle" d="M-2 6L0-38 2 6z" fill="#fff"/><circle r="8" fill="#0d0d12"/>`;
  }

  function showSpeed() {
    const digits = speedKmh.toFixed(1).replace(".", "").padStart(4, " ");
    [...speedDisplay.querySelectorAll("g")].forEach((group, position) => {
      const lit = LIT_SEGMENTS[digits[position]] ?? "";
      for (const segment of group.children) segment.classList.toggle("on", lit.includes(segment.dataset.segment));
    });
    byId("needle").setAttribute("transform", `rotate(${(speedKmh - 60) * 2})`);
  }

  function matchClipToSpeed() {
    const playbackRate = speedKmh / CLIP_SPEED_KMH;
    if (playbackRate < SLOWEST_PLAYBACK_RATE) {
      cabClip.pause();
      return;
    }
    cabClip.playbackRate = playbackRate;
    if (cabClip.paused) cabClip.play().catch(() => {});
  }

  function driveCab(frameTime) {
    const elapsedSeconds = Math.min((frameTime - previousFrameTime) / 1000, 0.1);
    previousFrameTime = frameTime;
    const targetSpeed = NOTCH_SPEEDS_KMH[throttle.value];
    const largestChange = ACCELERATION_KMH_PER_SECOND * elapsedSeconds;
    const difference = targetSpeed - speedKmh;
    speedKmh += Math.max(-largestChange, Math.min(largestChange, difference));
    showSpeed();
    matchClipToSpeed();

    if (speedKmh === targetSpeed) {
      cabFrameRequest = 0;
      return;
    }
    cabFrameRequest = requestAnimationFrame(driveCab);
  }

  function startCab() {
    if (cabFrameRequest || clipsPaused || !cabVisible) return;
    previousFrameTime = performance.now();
    cabFrameRequest = requestAnimationFrame(driveCab);
  }

  function stopCab() {
    cancelAnimationFrame(cabFrameRequest);
    cabFrameRequest = 0;
    cabClip.pause();
  }

  function handleThrottle() {
    const notch = Number(throttle.value);
    byId("notch").textContent = notch === 0 ? "idle" : `notch ${notch}`;
    if (clipsPaused) setClipsPaused(false);
    startCab();
  }

  const clips = [...document.querySelectorAll("[data-clip]")];
  const visibleClips = new Set();

  function updateClip(clip) {
    if (clipsPaused || !visibleClips.has(clip)) {
      clip.pause();
      return;
    }
    clip.play().catch(() => {});
  }

  function setClipsPaused(paused) {
    clipsPaused = paused;
    const button = byId("toggleClips");
    button.textContent = paused ? "Play clips" : "Pause clips";
    clips.forEach(updateClip);
    if (paused) stopCab();
    else startCab();
  }

  function handleVisibility(entries) {
    for (const { target, isIntersecting } of entries) {
      if (target === cabClip) {
        cabVisible = isIntersecting;
        if (isIntersecting) startCab();
        else stopCab();
        continue;
      }
      if (isIntersecting) visibleClips.add(target);
      else visibleClips.delete(target);
      updateClip(target);
    }
  }

  // Combo names and bonuses come from ClashCombo's own rules (scripts/main.gd).
  const CARDS = {
    ATK: { name: "Attack", image: "attack", attack: 3, defense: 0 },
    DEF: { name: "Defense", image: "defense", attack: 0, defense: 3 },
    BUF: { name: "Buff", image: "buff", attack: 1, defense: 1 },
  };
  const HEROES = {
    Knight: {
      image: "knight",
      combos: {
        "ATK>ATK>ATK": ["Glory Slash", 3, 0], "DEF>DEF>DEF": ["Full Armor", 0, 3], "BUF>BUF>ATK": ["Sharpen Slash", 3, 0],
        "BUF>DEF>ATK": ["For Justice", 2, 2], "DEF>DEF>ATK": ["Defensive Counter", 0, 2], "BUF>BUF>DEF": ["Stronger Shield", 0, 3],
      },
    },
    Goblin: {
      image: "goblin",
      combos: {
        "ATK>ATK>ATK": ["Sneaky Attack", 3, 0], "DEF>DEF>DEF": ["Invincible", 1, 2], "BUF>BUF>ATK": ["Greedy Motivation", 3, 0],
        "DEF>ATK>ATK": ["Counter Attack", 2, 1], "BUF>DEF>ATK": ["Trade Tricky", 2, 1], "DEF>BUF>ATK": ["Trade for Deal", 1, 2],
      },
    },
    Assassin: {
      image: "assasin",
      combos: {
        "ATK>ATK>ATK": ["Assassinate", 4, 0], "BUF>BUF>ATK": ["Back Stab", 2, 1], "ATK>BUF>ATK": ["Hide Knife Throw", 2, 1],
        "BUF>ATK>BUF": ["Dodge Attack", 1, 2], "BUF>DEF>BUF": ["Hide", 0, 3], "DEF>DEF>DEF": ["Camouflage", 1, 2],
      },
    },
  };
  const CARDS_PER_TURN = 3;
  const TOTAL_COMBOS = Object.values(HEROES).reduce((total, hero) => total + Object.keys(hero.combos).length, 0);
  const foundCombos = new Set();
  let heroName = "Knight";
  let playedCards = ["BUF", "DEF", "ATK"];

  const cardImage = (image, alt, className = "") =>
    `<img class="${className}" src="images/clashcombo-${image}.webp" alt="${alt}" width="420" height="590">`;

  function describeTurn() {
    const cardsLeft = CARDS_PER_TURN - playedCards.length;
    if (cardsLeft > 0) return `Play ${cardsLeft} more ${cardsLeft === 1 ? "card" : "cards"}`;

    const [comboName, bonusAttack, bonusDefense] = HEROES[heroName].combos[playedCards.join(">")] ?? ["No combo", 0, 0];
    if (comboName !== "No combo") foundCombos.add(comboName);
    let attack = bonusAttack;
    let defense = bonusDefense;
    for (const type of playedCards) {
      attack += CARDS[type].attack;
      defense += CARDS[type].defense;
    }
    return `<b>${comboName}</b>${attack} attack, ${defense} defense`;
  }

  function showTurn() {
    const slots = Array.from({ length: CARDS_PER_TURN }, (_, position) => {
      const type = playedCards[position];
      if (!type) return '<div class="slot"></div>';
      const isNewest = position === playedCards.length - 1;
      return cardImage(CARDS[type].image, `${CARDS[type].name} card`, isNewest ? "played" : "");
    });
    byId("slots").innerHTML = cardImage(HEROES[heroName].image, heroName) + slots.join("");
    byId("comboResult").innerHTML = describeTurn();
    byId("clearCards").disabled = playedCards.length === 0;
    byId("comboCount").textContent = `${foundCombos.size} of ${TOTAL_COMBOS} combos found.`;
    for (const button of byId("heroes").children) {
      button.setAttribute("aria-pressed", String(button.dataset.hero === heroName));
    }
  }

  function chooseHero(event) {
    const button = event.target.closest("[data-hero]");
    if (!button) return;
    heroName = button.dataset.hero;
    playedCards = [];
    showTurn();
  }

  function playCard(event) {
    const button = event.target.closest("[data-card]");
    if (!button) return;
    if (playedCards.length === CARDS_PER_TURN) playedCards = [];
    playedCards.push(button.dataset.card);
    showTurn();
  }

  function clearCards() {
    playedCards = [];
    showTurn();
  }

  const selectScreen = byId("select");
  const tabs = [...byId("rail").children];
  const NEXT_TAB_STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

  const panelOf = (tab) => byId(tab.getAttribute("aria-controls"));
  const tabForHash = () => tabs.find((tab) => `#${panelOf(tab).id}` === location.hash);

  function selectGame(chosenTab) {
    if (chosenTab.getAttribute("aria-selected") === "true") return;
    for (const tab of tabs) {
      const isChosen = tab === chosenTab;
      tab.setAttribute("aria-selected", String(isChosen));
      tab.tabIndex = isChosen ? 0 : -1;
      panelOf(tab).classList.toggle("is-active", isChosen);
    }
    selectScreen.dataset.game = panelOf(chosenTab).id;
    selectScreen.classList.add("is-switching");
  }

  function chooseGame(tab) {
    selectGame(tab);
    history.replaceState(null, "", `#${panelOf(tab).id}`);
    // On a phone the rail stays on screen while the new game's picture may be above it.
    if (byId("games").getBoundingClientRect().top < 0) selectScreen.scrollIntoView();
  }

  function handleRailClick(event) {
    const tab = event.target.closest("[role=tab]");
    if (tab) chooseGame(tab);
  }

  function handleRailKey(event) {
    const currentIndex = tabs.indexOf(event.target.closest("[role=tab]"));
    let nextIndex;
    if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else if (event.key in NEXT_TAB_STEP) nextIndex = (currentIndex + NEXT_TAB_STEP[event.key] + tabs.length) % tabs.length;
    else return;
    event.preventDefault();
    tabs[nextIndex].focus({ preventScroll: true });
    chooseGame(tabs[nextIndex]);
  }

  function selectGameFromHash() {
    const tab = tabForHash();
    if (tab) selectGame(tab);
  }

  tabs.forEach((tab) => panelOf(tab).setAttribute("role", "tabpanel"));
  byId("rail").addEventListener("click", handleRailClick);
  byId("rail").addEventListener("keydown", handleRailKey);
  addEventListener("hashchange", selectGameFromHash);
  selectGameFromHash();

  byId("heroes").innerHTML = Object.keys(HEROES)
    .map((name) => `<button type="button" data-hero="${name}">${name}</button>`).join("");
  byId("hand").innerHTML = Object.entries(CARDS)
    .map(([type, card]) => `<button type="button" data-card="${type}">${cardImage(card.image, `Play ${card.name}`)}</button>`).join("");
  byId("heroes").addEventListener("click", chooseHero);
  byId("hand").addEventListener("click", playCard);
  byId("clearCards").addEventListener("click", clearCards);
  showTurn();

  buildSpeedDisplay();
  buildSpeedDial();
  showSpeed();
  throttle.addEventListener("input", handleThrottle);
  byId("toggleClips").addEventListener("click", () => setClipsPaused(!clipsPaused));
  const clipObserver = new IntersectionObserver(handleVisibility, { threshold: 0.15 });
  [cabClip, ...clips].forEach((clip) => clipObserver.observe(clip));
  setClipsPaused(clipsPaused);
}
