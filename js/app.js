(function () {
  "use strict";

  const StoreLib = window.Trivia.GameStore;
  const Comeback = window.Trivia.Comeback;

  const {
    MCQ_LETTERS,
    tileKey,
    numericValue,
    formatMoney,
    formatSignedMoney,
    formatValue,
    clueHasText,
    isMcq,
    mcqChoices,
    mcqCorrectIndex,
    mcqCorrectText
  } = StoreLib;

  const store = StoreLib.createGameStore({
    onStorageError: function () {
      alert("Browser storage is full. Remove a few uploaded images (or use image URLs) and try again. Your latest change may not be saved.");
    }
  });

  /* ============================================================
     ICONS (Lucide-style inline SVGs)
     ============================================================ */
  const ICONS = {
    soundOn: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    soundOff: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    timer: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/></svg>',
    pause: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
    close: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
  };

  /* ============================================================
     DOM REFERENCES & UI STATE
     ============================================================ */
  const $ = (id) => document.getElementById(id);

  const setupScreen = $("setupScreen");
  const boardScreen = $("boardScreen");
  const clueScreen  = $("clueScreen");
  const wagerScreen = $("wagerScreen");
  const doubleSplash = $("doubleSplash");

  const titleInput = $("titleInput");
  const teamList   = $("teamList");

  const scorebar   = $("scorebar");
  const board      = $("board");
  const brandTitle = $("brandTitle");

  const clueCategory = $("clueCategory");
  const clueValue    = $("clueValue");
  const clueText     = $("clueText");
  const clueImg      = $("clueImg");
  const answerPanel  = $("answerPanel");
  const answerText   = $("answerText");
  const answerImg    = $("answerImg");
  const choicesEl    = $("choices");
  const awardRow     = $("awardRow");
  const revealBtn    = $("revealBtn");

  const clueBgLayer   = $("clueBg");
  const answerBgLayer = $("answerBg");

  const clueEditorModal     = $("clueEditorModal");
  const categoryEditorModal = $("categoryEditorModal");
  const teamEditorModal     = $("teamEditorModal");
  const logsModal           = $("logsModal");
  const buzzerModal         = $("buzzerModal");
  const secretModal         = $("secretModal");
  const menuModal           = $("menuModal");
  const castModal           = $("castModal");
  const editbar             = $("editbar");

  let current = null; // { ci, qi, clue, baseValue, value, wager, daily, multiplier, doublePoints, revealed }
  let editing = false;
  let editReturnToSetup = false;
  let editingClue = null; // { ci, qi }
  let editingCategory = null; // ci
  let editingTeamIndex = null;
  let pendingBg = "";
  let pendingAnswerBg = "";

  function setImage(el, src) {
    if (src && typeof src === "string") {
      el.src = src;
      el.classList.remove("hidden");
      el.onerror = () => el.classList.add("hidden");
    } else {
      el.removeAttribute("src");
      el.classList.add("hidden");
      el.onerror = null;
    }
  }

  function setBgLayer(el, src) {
    if (src && typeof src === "string") {
      el.style.backgroundImage = "url(" + JSON.stringify(src) + ")";
      el.classList.add("visible");
    } else {
      el.style.backgroundImage = "";
      el.classList.remove("visible");
    }
  }

  function renderChoices(clue, revealed) {
    if (!choicesEl) return;
    if (!isMcq(clue)) {
      choicesEl.classList.add("hidden");
      choicesEl.innerHTML = "";
      return;
    }
    const correct = mcqCorrectIndex(clue);
    const choices = mcqChoices(clue);
    choicesEl.innerHTML = "";
    choices.forEach((text, i) => {
      const item = document.createElement("div");
      item.className = "choice" + (revealed && i === correct ? " correct" : "");

      const label = document.createElement("span");
      label.className = "choice-label";
      label.textContent = MCQ_LETTERS[i];

      const body = document.createElement("span");
      body.className = "choice-text";
      body.textContent = text;

      item.append(label, body);
      choicesEl.appendChild(item);
    });
    choicesEl.classList.remove("hidden");
  }

  /* ============================================================
     SOUND
     ============================================================ */
  let audioCtx = null;
  let lastBuzzSfxAt = 0;

  function wakeAudio() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    } catch (err) {}
  }
  window.addEventListener("pointerdown", wakeAudio, true);
  window.addEventListener("keydown", wakeAudio, true);

  function tone(freq, delay, dur, type, vol) {
    if (!store.getState().sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const t0 = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol || 0.045, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (err) {}
  }

  function sfxReveal() { tone(660, 0, 0.12); tone(880, 0.1, 0.18); }
  function sfxCorrect() { tone(523, 0, 0.12); tone(659, 0.1, 0.12); tone(784, 0.2, 0.22); }
  function sfxWrong() { tone(300, 0, 0.14, "sawtooth"); tone(190, 0.12, 0.26, "sawtooth"); }
  function sfxDaily() { tone(392, 0, 0.12, "square"); tone(523, 0.12, 0.12, "square"); tone(784, 0.24, 0.3, "square"); }
  function sfxTimerDone() { tone(880, 0, 0.12); tone(880, 0.18, 0.12); tone(660, 0.36, 0.24); }
  function sfxFanfare(isMega) {
    tone(523, 0, 0.14, "triangle", 0.07);
    tone(659, 0.11, 0.14, "triangle", 0.07);
    tone(784, 0.22, 0.16, "triangle", 0.08);
    tone(1047, 0.34, 0.45, "triangle", 0.09);
    tone(784, 0.34, 0.45, "sine", 0.05);
    if (isMega) {
      tone(1319, 0.48, 0.55, "triangle", 0.09);
      tone(1568, 0.62, 0.65, "triangle", 0.1);
    }
  }
  function sfxBuzz() {
    if (!store.getState().sound) return;
    const now = Date.now();
    if (now - lastBuzzSfxAt < 300) return;
    lastBuzzSfxAt = now;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const specs = [
        ["square", 415, 400, 0, 0.55, 0.14],
        ["sawtooth", 622, 600, 0, 0.55, 0.11],
        ["square", 830, 800, 0, 0.55, 0.07]
      ];
      for (const [wave, f0, f1, at, len, vol] of specs) {
        const t0 = audioCtx.currentTime + at;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.linearRampToValueAtTime(f1, t0 + len);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
        gain.gain.setValueAtTime(vol, t0 + len * 0.65);
        gain.gain.linearRampToValueAtTime(0.0001, t0 + len);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + len + 0.02);
      }
    } catch (err) {}
  }

  function updateSoundButton() {
    const on = store.getState().sound;
    $("soundBtn").innerHTML = on ? ICONS.soundOn : ICONS.soundOff;
    $("soundBtn").title = on ? "Sound on" : "Sound off";
    const meta = $("menuSoundMeta");
    if (meta) {
      meta.textContent = on ? "On" : "Off";
      meta.classList.toggle("live", on);
    }
  }

  /* ============================================================
     BOARDS
     ============================================================ */
  function renderBoardSelectors() {
    const state = store.getState();
    const selects = [$("boardSelect"), $("setupBoardSelect")];
    selects.forEach(sel => {
      if (!sel) return;
      sel.innerHTML = "";
      state.boards.forEach(b => {
        const opt = document.createElement("option");
        opt.value = b.id;
        opt.textContent = b.name;
        if (b.id === state.activeBoardId) opt.selected = true;
        sel.appendChild(opt);
      });
    });
    const canDelete = state.boards.length > 1;
    $("deleteBoardBtn").classList.toggle("hidden", !canDelete);
    $("setupDeleteBoardBtn").classList.toggle("hidden", !canDelete);
  }

  function syncActiveBoardUI() {
    const b = store.getActiveBoard();
    const title = (b && b.game && b.game.title) || (b && b.name) || "Trivia Show";
    renderBoardSelectors();
    if (!setupScreen.classList.contains("hidden")) {
      titleInput.value = title;
    } else {
      brandTitle.textContent = title;
      renderBoard();
    }
  }

  function switchBoard(boardId) {
    if (store.switchBoard(boardId)) syncActiveBoardUI();
  }

  function addNewBoard() {
    const defaultName = "Board " + (store.getState().boards.length + 1);
    const entered = prompt("New board name", defaultName);
    if (entered === null) return;
    store.addBoard(entered.trim() || defaultName);
    syncActiveBoardUI();
  }

  function renameActiveBoard() {
    const b = store.getActiveBoard();
    if (!b) return;
    const entered = prompt("Board name", b.name);
    if (entered === null || !entered.trim()) return;
    store.renameActiveBoard(entered.trim());
    renderBoardSelectors();
  }

  function deleteActiveBoard() {
    if (store.getState().boards.length <= 1) {
      alert("Keep at least one board.");
      return;
    }
    const b = store.getActiveBoard();
    if (!b) return;
    if (!confirm("Delete board \"" + b.name + "\" and all of its clues?")) return;
    if (store.deleteActiveBoard()) syncActiveBoardUI();
  }

  $("boardSelect").addEventListener("change", (e) => switchBoard(e.target.value));
  $("setupBoardSelect").addEventListener("change", (e) => switchBoard(e.target.value));
  $("addBoardBtn").addEventListener("click", addNewBoard);
  $("setupAddBoardBtn").addEventListener("click", addNewBoard);
  $("renameBoardBtn").addEventListener("click", renameActiveBoard);
  $("setupRenameBoardBtn").addEventListener("click", renameActiveBoard);
  $("deleteBoardBtn").addEventListener("click", deleteActiveBoard);
  $("setupDeleteBoardBtn").addEventListener("click", deleteActiveBoard);

  /* ============================================================
     SETUP
     ============================================================ */
  let setupTeams = [];

  function showSetup() {
    editing = false;
    editReturnToSetup = false;
    boardScreen.classList.remove("editing");
    editbar.classList.add("hidden");
    setupScreen.classList.remove("hidden");
    boardScreen.classList.add("hidden");
    clueScreen.classList.add("hidden");
    wagerScreen.classList.add("hidden");
    titleInput.value = store.getGame().title || "Trivia Show";
    renderBoardSelectors();
    renderTeamInputs(store.getState().teams);
    setTimeout(() => titleInput.focus(), 40);
  }

  function renderTeamInputs(teams) {
    setupTeams = teams.map(t => ({ name: t.name }));
    teamList.innerHTML = "";
    setupTeams.forEach((team, index) => addTeamRow(team, index));
  }

  function addTeamRow(team, index) {
    const row = document.createElement("div");
    row.className = "team-row";

    const num = document.createElement("span");
    num.className = "team-num";
    num.textContent = index + 1;

    const input = document.createElement("input");
    input.className = "text-input";
    input.maxLength = 30;
    input.value = team.name;
    input.setAttribute("aria-label", "Team " + (index + 1) + " name");

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-team";
    remove.innerHTML = ICONS.close;
    remove.title = "Remove team";
    remove.setAttribute("aria-label", "Remove team");
    remove.addEventListener("click", () => {
      if (setupTeams.length <= 1) return;
      readTeamInputs();
      setupTeams.splice(index, 1);
      renderTeamInputs(setupTeams);
    });

    row.append(num, input, remove);
    teamList.appendChild(row);
  }

  function readTeamInputs() {
    const inputs = teamList.querySelectorAll("input");
    setupTeams = setupTeams.map((team, index) => {
      const value = inputs[index] ? inputs[index].value.trim() : "";
      return { name: value || "Team " + (index + 1) };
    });
  }

  $("addTeamBtn").addEventListener("click", () => {
    if (setupTeams.length >= 6) return;
    readTeamInputs();
    setupTeams.push({ name: "Team " + (setupTeams.length + 1) });
    renderTeamInputs(setupTeams);
  });

  $("startBtn").addEventListener("click", () => {
    readTeamInputs();
    store.startGame(titleInput.value, setupTeams.map(t => t.name));
    showBoard();
  });

  $("editBtn").addEventListener("click", startEditing);

  /* ============================================================
     BOARD & SCORES
     ============================================================ */
  function showBoard() {
    setupScreen.classList.add("hidden");
    clueScreen.classList.add("hidden");
    wagerScreen.classList.add("hidden");
    boardScreen.classList.remove("hidden");
    boardScreen.classList.toggle("editing", editing);
    editbar.classList.toggle("hidden", !editing);
    brandTitle.textContent = store.getGame().title || "Trivia Show";
    renderBoardSelectors();
    renderScores();
    renderBoard();
    updateSoundButton();
  }

  function renderScores() {
    scorebar.innerHTML = "";
    store.getState().teams.forEach((team, index) => {
      const chip = document.createElement("div");
      chip.className = "score-chip" + (team.score < 0 ? " negative" : "");
      chip.title = "Edit team name or score";

      const name = document.createElement("span");
      name.className = "team-name";
      name.textContent = team.name;

      const score = document.createElement("span");
      score.className = "score";
      score.textContent = formatMoney(team.score);

      chip.append(name, score);
      chip.addEventListener("click", () => openTeamEditor(index));
      scorebar.appendChild(chip);
    });
  }

  function openTeamEditor(index) {
    const team = store.getState().teams[index];
    if (!team) return;
    editingTeamIndex = index;
    $("editTeamName").value = team.name || "";
    $("editTeamScore").value = Number(team.score) || 0;
    teamEditorModal.classList.remove("hidden");
    setTimeout(() => { $("editTeamScore").focus(); $("editTeamScore").select(); }, 30);
  }

  function closeTeamEditor() {
    editingTeamIndex = null;
    teamEditorModal.classList.add("hidden");
  }

  function saveTeamEditor() {
    if (editingTeamIndex === null) return;
    store.editTeam(editingTeamIndex, $("editTeamName").value, $("editTeamScore").value);
    renderScores();
    if (!answerPanel.classList.contains("hidden")) renderAwardRow();
    closeTeamEditor();
  }

  $("teamSaveBtn").addEventListener("click", saveTeamEditor);
  $("teamCancelBtn").addEventListener("click", closeTeamEditor);
  $("teamEditorCloseBtn").addEventListener("click", closeTeamEditor);
  $("teamScoreZeroBtn").addEventListener("click", () => { $("editTeamScore").value = 0; });
  teamEditorModal.querySelectorAll("[data-nudge]").forEach(btn => {
    btn.addEventListener("click", () => {
      const cur = Number($("editTeamScore").value);
      const base = Number.isFinite(cur) ? cur : 0;
      $("editTeamScore").value = Math.round(base + Number(btn.dataset.nudge));
    });
  });
  $("editTeamName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); saveTeamEditor(); } });
  $("editTeamScore").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); saveTeamEditor(); } });

  function renderBoard() {
    const game = store.getGame();
    const usedMap = store.getUsed();
    const categories = game.categories || [];
    const categoryCount = Math.max(categories.length, 1);
    const clueCount = Math.max(1, ...categories.map(cat => (cat.clues || []).length));

    board.style.gridTemplateColumns = "repeat(" + categoryCount + ", 1fr)";
    board.style.gridTemplateRows = "0.72fr repeat(" + clueCount + ", 1fr)";
    board.innerHTML = "";

    categories.forEach((cat, ci) => {
      const cell = document.createElement(editing ? "button" : "div");
      cell.className = "cat";
      cell.textContent = cat.name || "Category " + (ci + 1);
      if (editing) {
        cell.type = "button";
        cell.title = "Edit category";
        cell.addEventListener("click", () => openCategoryEditor(ci));
      }
      board.appendChild(cell);
    });

    for (let qi = 0; qi < clueCount; qi++) {
      categories.forEach((cat, ci) => {
        const clue = (cat.clues || [])[qi];

        if (!clue) {
          const empty = document.createElement(editing ? "button" : "div");
          empty.className = "tile empty";
          if (editing) {
            empty.type = "button";
            empty.textContent = "+";
            empty.title = "Add clue";
            empty.addEventListener("click", () => openClueEditor(ci, qi));
          }
          board.appendChild(empty);
          return;
        }

        const used = !editing && !!usedMap[tileKey(ci, qi)];
        const valText = formatValue(clue.value !== undefined ? clue.value : (qi + 1) * 100);
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "tile" + (used ? " used" : "") + (!used && clueHasText(clue) ? " has-question" : "");
        if (!used) {
          const valSpan = document.createElement("span");
          valSpan.className = "tile-val";
          valSpan.textContent = valText;
          tile.appendChild(valSpan);
        }
        tile.title = used ? "Click to unmark tile" : "";
        tile.setAttribute("aria-label", (cat.name || "Category") + " for " + (used ? "used (click to unmark)" : valText));
        if (editing) tile.addEventListener("click", () => openClueEditor(ci, qi));
        else if (used) tile.addEventListener("click", () => handleUnmarkTile(ci, qi));
        else tile.addEventListener("click", () => openClue(ci, qi));
        board.appendChild(tile);
      });
    }
  }

  board.addEventListener("pointermove", (e) => {
    const tile = e.target.closest(".tile:not(.used):not(.empty)");
    if (!tile) return;
    const rect = tile.getBoundingClientRect();
    tile.style.setProperty("--mx", ((e.clientX - rect.left) / rect.width * 100).toFixed(1) + "%");
    tile.style.setProperty("--my", ((e.clientY - rect.top) / rect.height * 100).toFixed(1) + "%");
  });

  function handleUnmarkTile(ci, qi) {
    if (!store.getUsed()[tileKey(ci, qi)]) return;
    if (!confirm("Unmark this tile so it can be played again?")) return;
    if (store.unmarkTile(ci, qi, "Unmarked tile")) renderBoard();
  }

  /* ============================================================
     CLUE FLOW
     ============================================================ */
  function openClue(ci, qi) {
    if (editing) { openClueEditor(ci, qi); return; }
    const cat = store.getGame().categories[ci];
    const clue = cat && cat.clues ? cat.clues[qi] : null;
    if (!clue || store.getUsed()[tileKey(ci, qi)]) return;

    const base = numericValue(clue.value, (qi + 1) * 100);
    const manualMult = Math.max(1, Number(clue.multiplier) || (clue.doublePoints ? 2 : 1));
    let mult = manualMult;
    let nextComeback = null;

    if (manualMult <= 1) {
      const rolled = Comeback.rollMultiplier({
        board: store.getActiveBoard(),
        teams: store.getState().teams,
        baseValue: base,
        clue: clue,
        enabled: store.getState().comebackBoosts !== false
      });
      mult = rolled.multiplier;
      nextComeback = rolled.nextComeback;
    }

    current = {
      ci: ci,
      qi: qi,
      clue: clue,
      baseValue: base,
      value: base * mult,
      wager: base,
      daily: !!clue.dailyDouble,
      multiplier: mult,
      doublePoints: mult > 1,
      revealed: false
    };

    store.markTileUsed(ci, qi, nextComeback);

    if (current.multiplier > 1) showDoubleSplash();
    else if (current.daily) showWagerScreen();
    else showClueScreen();
  }

  /* ---------- typewriter effect + buzzer hooks ---------- */
  const pauseClueBtn = $("pauseClueBtn");
  const finishClueBtn = $("finishClueBtn");
  const typewriterStatus = $("typewriterStatus");

  const tw = {
    timer: null,
    text: "",
    chars: [],
    index: 0,
    speedMs: 28,
    active: false,
    paused: false,
    pauseReason: "",
    buzzedBy: ""
  };

  function twClearTimer() {
    if (tw.timer !== null) {
      clearTimeout(tw.timer);
      tw.timer = null;
    }
  }

  function twSnapshot() {
    return {
      active: tw.active,
      paused: tw.paused,
      finished: !tw.active && tw.index >= tw.chars.length && tw.chars.length > 0,
      pauseReason: tw.pauseReason,
      buzzedBy: tw.buzzedBy,
      index: tw.index,
      total: tw.chars.length,
      speedMs: tw.speedMs
    };
  }

  function twEmit(eventType) {
    try {
      window.dispatchEvent(new CustomEvent("trivia:typewriter:change", {
        detail: Object.assign({ event: eventType }, twSnapshot())
      }));
    } catch (err) {}
  }

  function twSyncUI() {
    const typing = tw.active && !tw.paused;
    const paused = tw.active && tw.paused;

    clueText.classList.toggle("typing", typing);
    clueText.classList.toggle("paused", paused);

    pauseClueBtn.classList.toggle("hidden", !tw.active);
    finishClueBtn.classList.toggle("hidden", !tw.active);
    pauseClueBtn.innerHTML = tw.paused ? "Resume <kbd>P</kbd>" : "Pause <kbd>P</kbd>";

    if (tw.buzzedBy) {
      typewriterStatus.textContent = paused
        ? ("Buzzed: " + tw.buzzedBy + " — paused")
        : ("Buzzed: " + tw.buzzedBy);
      typewriterStatus.classList.remove("hidden");
    } else if (paused) {
      typewriterStatus.textContent = tw.pauseReason === "buzzer" ? "Buzzed — paused" : "Paused";
      typewriterStatus.classList.remove("hidden");
    } else {
      typewriterStatus.textContent = "";
      typewriterStatus.classList.add("hidden");
    }
  }

  function twStep() {
    if (!tw.active || tw.paused) return;
    if (tw.index >= tw.chars.length) {
      tw.active = false;
      tw.paused = false;
      tw.pauseReason = "";
      twClearTimer();
      twSyncUI();
      twEmit("finish");
      return;
    }

    const item = tw.chars[tw.index];
    item.el.classList.add("shown");
    tw.index += 1;

    if (tw.index >= tw.chars.length) {
      tw.active = false;
      tw.paused = false;
      tw.pauseReason = "";
      twClearTimer();
      twSyncUI();
      twEmit("finish");
      return;
    }

    const ch = item.ch;
    let delay = tw.speedMs;
    if (ch === "." || ch === "?" || ch === "!") delay = Math.round(tw.speedMs * 6);
    else if (ch === "," || ch === ";" || ch === ":" || ch === "\u2014") delay = Math.round(tw.speedMs * 3.5);

    tw.timer = setTimeout(twStep, delay);
  }

  const TriviaTypewriter = {
    start(text) {
      twClearTimer();
      tw.text = String(text || "");
      tw.chars = [];
      tw.index = 0;
      tw.paused = false;
      tw.pauseReason = "";
      tw.buzzedBy = "";

      const frag = document.createDocumentFragment();
      const parts = tw.text.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          frag.appendChild(document.createTextNode(part));
        } else {
          const wordWrap = document.createElement("span");
          wordWrap.className = "tw-word-wrap";
          for (const ch of Array.from(part)) {
            const span = document.createElement("span");
            span.className = "tw-char";
            span.textContent = ch;
            wordWrap.appendChild(span);
            tw.chars.push({ el: span, ch: ch });
          }
          frag.appendChild(wordWrap);
        }
      }
      clueText.innerHTML = "";
      clueText.appendChild(frag);

      tw.active = tw.chars.length > 0;
      twSyncUI();
      if (tw.active) {
        twEmit("start");
        tw.timer = setTimeout(twStep, 100);
      }
    },
    pause(reason, buzzedBy) {
      if (buzzedBy) tw.buzzedBy = String(buzzedBy);
      if (!tw.active) {
        twSyncUI();
        return false;
      }
      if (tw.paused) {
        if (buzzedBy) { tw.pauseReason = reason || tw.pauseReason || "buzzer"; twSyncUI(); }
        return false;
      }
      twClearTimer();
      tw.paused = true;
      tw.pauseReason = reason || "manual";
      twSyncUI();
      twEmit("pause");
      return true;
    },
    resume() {
      tw.buzzedBy = "";
      if (!tw.active || !tw.paused) {
        twSyncUI();
        return false;
      }
      tw.paused = false;
      tw.pauseReason = "";
      twSyncUI();
      twEmit("resume");
      tw.timer = setTimeout(twStep, 28);
      return true;
    },
    clearBuzz() {
      if (!tw.buzzedBy) return;
      tw.buzzedBy = "";
      twSyncUI();
    },
    toggle() {
      if (!tw.active) return false;
      return tw.paused ? TriviaTypewriter.resume() : TriviaTypewriter.pause("manual");
    },
    finish() {
      twClearTimer();
      for (const item of tw.chars) item.el.classList.add("shown");
      tw.index = tw.chars.length;
      tw.active = false;
      tw.paused = false;
      tw.pauseReason = "";
      twSyncUI();
      twEmit("finish");
    },
    stop() {
      twClearTimer();
      tw.active = false;
      tw.paused = false;
      tw.pauseReason = "";
      tw.buzzedBy = "";
      tw.chars = [];
      tw.index = 0;
      tw.text = "";
      twSyncUI();
      twEmit("stop");
    },
    setSpeed(ms) {
      const n = Number(ms);
      if (Number.isFinite(n) && n >= 10 && n <= 1000) tw.speedMs = n;
      return tw.speedMs;
    },
    getState() {
      return twSnapshot();
    }
  };

  window.TriviaTypewriter = TriviaTypewriter;
  window.addEventListener("trivia:buzzer", (e) => {
    const who = e && e.detail && e.detail.name ? String(e.detail.name) : "";
    TriviaTypewriter.pause("buzzer", who);
    sfxBuzz();
  });
  window.addEventListener("trivia:typewriter:pause", (e) => {
    TriviaTypewriter.pause((e && e.detail && e.detail.reason) || "hook", (e && e.detail && e.detail.name) || "");
  });
  window.addEventListener("trivia:typewriter:resume", () => TriviaTypewriter.resume());
  window.addEventListener("trivia:typewriter:toggle", () => TriviaTypewriter.toggle());
  window.addEventListener("trivia:typewriter:finish", () => TriviaTypewriter.finish());
  window.addEventListener("message", (event) => {
    const data = event && event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "trivia:buzzer") { TriviaTypewriter.pause("buzzer", data.name || ""); sfxBuzz(); }
    else if (data.type === "trivia:typewriter:pause") TriviaTypewriter.pause(data.reason || "hook", data.name || "");
    else if (data.type === "trivia:typewriter:resume") TriviaTypewriter.resume();
    else if (data.type === "trivia:typewriter:toggle") TriviaTypewriter.toggle();
    else if (data.type === "trivia:typewriter:finish") TriviaTypewriter.finish();
  });

  /* ---------- ZahinArman/buzzer MQTT bridge ---------- */
  const BUZZER_TOPIC_PREFIX = "zahin-buzzer-v1-k83qd/";
  const BUZZER_BROKERS = [
    "wss://mqtt.eclipseprojects.io:443/mqtt",
    "wss://public:public@public.cloud.shiftr.io",
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker.hivemq.com:8884/mqtt"
  ];

  const BuzzerBridge = {
    room: "",
    clients: [],
    lastState: null,
    lastBuzzText: "",
    heard: 0,
    lastFiredKey: "",
    lastFiredAt: 0,
    uiTimer: null,

    connectedCount() { return this.clients.filter(c => c && c.connected).length; },
    isOnline() { return this.connectedCount() > 0; },
    isHostLive() { return !!this.heard && (Date.now() - this.heard < 8000); },

    disconnect(clearSaved) {
      if (this.uiTimer !== null) {
        clearInterval(this.uiTimer);
        this.uiTimer = null;
      }
      this.clients.forEach(c => { try { c.end(true); } catch (err) {} });
      this.clients = [];
      this.room = "";
      this.lastState = null;
      this.lastBuzzText = "";
      this.heard = 0;
      this.lastFiredKey = "";
      this.lastFiredAt = 0;
      if (clearSaved) store.setBuzzerRoom("");
      updateBuzzerUI();
    },

    connect(roomCode) {
      const code = String(roomCode || "").trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) {
        alert("Enter the 4-letter room code from your buzzer host screen.");
        return false;
      }
      if (typeof window.mqtt === "undefined" || !window.mqtt.connect) {
        alert("mqtt.min.js did not load. Make sure mqtt.min.js is in the same folder as trivia-show.html.");
        return false;
      }

      this.disconnect(false);
      this.room = code;
      store.setBuzzerRoom(code);

      const downTopic = BUZZER_TOPIC_PREFIX + code + "/down";
      const upTopic = BUZZER_TOPIC_PREFIX + code + "/up";
      const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => "ABCDEFGHJKLMNPQRSTUVWXYZ"[b % 24]).join("");

      this.clients = BUZZER_BROKERS.map(url => {
        const client = window.mqtt.connect(url, {
          clientId: "tv" + rnd(),
          reconnectPeriod: 2000,
          connectTimeout: 8000,
          keepalive: 20
        });
        client.on("connect", () => {
          client.subscribe([downTopic, upTopic], () => updateBuzzerUI());
          updateBuzzerUI();
        });
        client.on("close", updateBuzzerUI);
        client.on("error", () => {});
        client.on("message", (t, buf) => {
          let msg;
          try { msg = JSON.parse(buf); } catch (err) { return; }
          if (!msg || typeof msg !== "object") return;
          if (t === downTopic) {
            if (msg.t !== "state" || typeof msg.rev !== "number" || !Array.isArray(msg.out)) return;
            this.onHostState(msg);
          } else if (t === upTopic) {
            if (msg.t !== "press" || typeof msg.id !== "string" || typeof msg.name !== "string") return;
            this.onPlayerPress(msg);
          }
        });
        return client;
      });

      this.uiTimer = setInterval(updateBuzzerUI, 2000);
      updateBuzzerUI();
      return true;
    },

    fireBuzz(id, name, round) {
      const who = String(name || "").slice(0, 16);
      const key = String(round !== undefined && round !== null ? round : "") + ":" + String(id || "");
      const now = Date.now();
      if (key !== ":" && this.lastFiredKey === key && (now - this.lastFiredAt < 10000)) return;
      this.lastFiredKey = key;
      this.lastFiredAt = now;
      if (who) this.lastBuzzText = "Last buzz: " + who;
      window.dispatchEvent(new CustomEvent("trivia:buzzer", {
        detail: { id: id || "", name: who, round: round }
      }));
    },

    onPlayerPress(msg) {
      const cur = this.lastState;
      if (cur) {
        if (cur.win) return;
        if (cur.out.includes(msg.id)) return;
        if (typeof msg.round === "number" && msg.round !== cur.round) return;
      }
      this.fireBuzz(msg.id, msg.name, msg.round);
      updateBuzzerUI();
    },

    onHostState(msg) {
      this.heard = Date.now();
      const prev = this.lastState;
      if (prev && msg.rev < prev.rev) return;
      this.lastState = msg;

      const newWin = msg.win && typeof msg.win === "object" && msg.win.name ? msg.win : null;
      const prevWin = prev && prev.win && typeof prev.win === "object" ? prev.win : null;

      if (newWin && (!prev || !prevWin || prevWin.id !== newWin.id || prev.round !== msg.round)) {
        const who = String(newWin.name).slice(0, 16);
        this.lastBuzzText = "Last buzz: " + who;
        if (prev || (tw.active && !tw.paused)) {
          this.fireBuzz(newWin.id, who, msg.round);
        }
      } else if (!newWin && prev && msg.round !== prev.round) {
        this.lastFiredKey = "";
        if (msg.out.length > prev.out.length) {
          if (tw.pauseReason === "buzzer") TriviaTypewriter.resume();
          else TriviaTypewriter.clearBuzz();
        } else {
          TriviaTypewriter.clearBuzz();
        }
      }
      updateBuzzerUI();
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && BuzzerBridge.room) {
      BuzzerBridge.clients.forEach(c => {
        if (c && !c.connected) {
          try { c.reconnect(); } catch (err) {}
        }
      });
      updateBuzzerUI();
    }
  });

  window.BuzzerBridge = BuzzerBridge;

  function escapeHtmlSimple(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
  }

  function updateBuzzerUI() {
    const dot = $("buzzerDot");
    const label = $("buzzerBtnLabel");
    const menuMeta = $("menuBuzzerMeta");
    const statusBox = $("buzzerStatusBox");
    const discBtn = $("buzzerDisconnectBtn");
    const online = BuzzerBridge.isOnline();
    const hostSeen = BuzzerBridge.isHostLive();
    const count = BuzzerBridge.connectedCount();

    if (dot) {
      dot.classList.toggle("live", !!BuzzerBridge.room && online && hostSeen);
      dot.classList.toggle("connecting", !!BuzzerBridge.room && (!online || !hostSeen));
    }
    if (label) {
      label.textContent = BuzzerBridge.room ? ("Buzzer " + BuzzerBridge.room) : "Buzzer";
    }
    if (menuMeta) {
      if (!BuzzerBridge.room) {
        menuMeta.textContent = "Off";
        menuMeta.classList.remove("live");
      } else if (!online) {
        menuMeta.textContent = BuzzerBridge.room + " · connecting";
        menuMeta.classList.remove("live");
      } else {
        menuMeta.textContent = BuzzerBridge.room + (hostSeen ? " · live" : " · waiting");
        menuMeta.classList.toggle("live", hostSeen);
      }
    }
    if (discBtn) discBtn.classList.toggle("hidden", !BuzzerBridge.room);
    if (statusBox) {
      if (!BuzzerBridge.room) {
        statusBox.innerHTML = "Not connected. Keep your buzzer host screen open so any buzz pauses the question automatically.";
      } else if (!online) {
        statusBox.innerHTML = "Connecting to room <strong>" + BuzzerBridge.room + "</strong>&hellip;";
      } else {
        statusBox.innerHTML = "Connected to room <strong>" + BuzzerBridge.room + "</strong> (" + count + "/" + BUZZER_BROKERS.length + " relays). " +
          (hostSeen ? "Receiving host updates." : "Waiting for host screen&hellip;") +
          (BuzzerBridge.lastBuzzText ? "<br><strong>" + escapeHtmlSimple(BuzzerBridge.lastBuzzText) + "</strong>" : "");
      }
    }
  }

  function openBuzzerModal() {
    closeMenu();
    $("buzzerCodeInput").value = BuzzerBridge.room || store.getState().buzzerRoom || "";
    updateBuzzerUI();
    buzzerModal.classList.remove("hidden");
    setTimeout(() => { $("buzzerCodeInput").focus(); $("buzzerCodeInput").select(); }, 30);
  }
  function closeBuzzerModal() { buzzerModal.classList.add("hidden"); }

  $("buzzerBtn").addEventListener("click", openBuzzerModal);
  $("menuBuzzerBtn").addEventListener("click", openBuzzerModal);
  $("buzzerCloseBtn").addEventListener("click", closeBuzzerModal);
  $("buzzerCancelBtn").addEventListener("click", closeBuzzerModal);
  $("buzzerConnectBtn").addEventListener("click", () => {
    if (BuzzerBridge.connect($("buzzerCodeInput").value)) closeBuzzerModal();
  });
  $("buzzerDisconnectBtn").addEventListener("click", () => BuzzerBridge.disconnect(true));
  $("buzzerCodeInput").addEventListener("input", (e) => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  });
  $("buzzerCodeInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (BuzzerBridge.connect($("buzzerCodeInput").value)) closeBuzzerModal();
    }
  });

  pauseClueBtn.addEventListener("click", () => TriviaTypewriter.toggle());
  finishClueBtn.addEventListener("click", () => TriviaTypewriter.finish());

  /* ---------- 30-second optional clue clock ---------- */
  const clueTimerEl = $("clueTimer");
  const timerBtn = $("timerBtn");
  const timerResetBtn = $("timerResetBtn");

  const ClueTimer = {
    durationMs: 30000,
    remainingMs: 30000,
    endAt: 0,
    interval: null,
    running: false,
    started: false,

    format(ms) {
      const secs = Math.max(0, Math.ceil(ms / 1000));
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      return m + ":" + (s < 10 ? "0" + s : s);
    },

    syncUI() {
      const secs = Math.max(0, Math.ceil(this.remainingMs / 1000));
      clueTimerEl.textContent = this.format(this.remainingMs);
      clueTimerEl.classList.toggle("hidden", !this.started);
      clueTimerEl.classList.toggle("low", this.started && secs > 0 && secs <= 10);
      clueTimerEl.classList.toggle("done", this.started && secs === 0);

      timerResetBtn.classList.toggle("hidden", !this.started);
      if (this.running) {
        timerBtn.innerHTML = ICONS.pause + "<span>" + secs + "s</span><kbd>T</kbd>";
      } else if (this.started && secs === 0) {
        timerBtn.innerHTML = ICONS.timer + "<span>Restart 30s</span><kbd>T</kbd>";
      } else if (this.started) {
        timerBtn.innerHTML = ICONS.timer + "<span>Resume " + secs + "s</span><kbd>T</kbd>";
      } else {
        timerBtn.innerHTML = ICONS.timer + "<span>30s</span><kbd>T</kbd>";
      }
    },

    tick() {
      if (!this.running) return;
      this.remainingMs = Math.max(0, this.endAt - Date.now());
      if (this.remainingMs <= 0) {
        this.remainingMs = 0;
        this.running = false;
        clearInterval(this.interval);
        this.interval = null;
        this.syncUI();
        sfxTimerDone();
        return;
      }
      this.syncUI();
    },

    start() {
      if (this.running) return;
      if (this.remainingMs <= 0) this.remainingMs = this.durationMs;
      this.started = true;
      this.running = true;
      this.endAt = Date.now() + this.remainingMs;
      clearInterval(this.interval);
      this.interval = setInterval(() => this.tick(), 100);
      this.syncUI();
    },

    pause() {
      if (!this.running) return;
      this.remainingMs = Math.max(0, this.endAt - Date.now());
      this.running = false;
      clearInterval(this.interval);
      this.interval = null;
      this.syncUI();
    },

    toggle() {
      if (this.running) this.pause();
      else this.start();
    },

    reset() {
      clearInterval(this.interval);
      this.interval = null;
      this.running = false;
      this.started = false;
      this.remainingMs = this.durationMs;
      this.endAt = 0;
      this.syncUI();
    }
  };

  timerBtn.addEventListener("click", () => ClueTimer.toggle());
  timerResetBtn.addEventListener("click", () => ClueTimer.reset());

  /* ---------- multiplier splash ---------- */
  let doubleSplashTimer = null;

  function cancelDoubleSplash() {
    if (doubleSplashTimer !== null) {
      clearTimeout(doubleSplashTimer);
      doubleSplashTimer = null;
    }
    doubleSplash.classList.add("hidden");
  }

  function finishDoubleSplash() {
    if (doubleSplash.classList.contains("hidden")) return;
    cancelDoubleSplash();
    if (current) showClueScreen();
  }

  function showDoubleSplash() {
    cancelDoubleSplash();
    setupScreen.classList.add("hidden");
    boardScreen.classList.add("hidden");
    wagerScreen.classList.add("hidden");
    clueScreen.classList.add("hidden");

    const cat = store.getGame().categories[current.ci];
    const mult = current.multiplier || 2;
    const isMega = mult >= 10;
    doubleSplash.classList.toggle("mega", isMega);
    $("doubleBadge").textContent = mult + "\u00D7";
    $("doubleTitle").textContent = mult === 2 ? "Double points" : (isMega ? "10\u00D7 Jackpot" : (mult + "\u00D7 Points"));
    $("doubleSub").textContent = (cat && cat.name ? cat.name + " \u00B7 " : "") +
      formatValue(current.baseValue) + " \u2192 " + formatValue(current.value);

    doubleSplash.classList.add("hidden");
    void doubleSplash.offsetWidth;
    doubleSplash.classList.remove("hidden");

    sfxFanfare(isMega);
    doubleSplashTimer = setTimeout(finishDoubleSplash, isMega ? 2800 : 2200);
  }

  doubleSplash.addEventListener("click", finishDoubleSplash);

  function showClueScreen() {
    cancelDoubleSplash();
    ClueTimer.reset();
    setupScreen.classList.add("hidden");
    boardScreen.classList.add("hidden");
    wagerScreen.classList.add("hidden");
    clueScreen.classList.remove("hidden");

    const cat = store.getGame().categories[current.ci];
    clueCategory.textContent = cat.name || "";
    clueValue.textContent = current.daily
      ? "Daily Double"
      : (current.multiplier > 1 ? (current.multiplier + "\u00D7 " + formatValue(current.value)) : formatValue(current.value));
    clueValue.classList.toggle("dd", current.daily || current.multiplier > 1);

    setImage(clueImg, current.clue.image);

    answerText.textContent = current.clue.answer || mcqCorrectText(current.clue) || "(No answer set)";
    setImage(answerImg, current.clue.answerImage);

    answerPanel.classList.add("hidden");
    revealBtn.classList.remove("hidden");
    awardRow.innerHTML = "";
    current.revealed = false;

    renderChoices(current.clue, false);
    setBgLayer(clueBgLayer, current.clue.background);
    setBgLayer(answerBgLayer, "");

    TriviaTypewriter.start(current.clue.clue || "(No clue text)");
    setTimeout(() => revealBtn.focus(), 30);
  }

  function showWagerScreen() {
    setupScreen.classList.add("hidden");
    boardScreen.classList.add("hidden");
    clueScreen.classList.add("hidden");
    wagerScreen.classList.remove("hidden");

    $("wagerCategory").textContent = store.getGame().categories[current.ci].name || "";
    $("wagerValue").textContent = formatValue(current.value);
    $("wagerInput").value = current.value;
    setTimeout(() => { $("wagerInput").focus(); $("wagerInput").select(); }, 40);
    sfxDaily();
  }

  function startWagerClue() {
    current.wager = Math.max(0, numericValue($("wagerInput").value, 0));
    showClueScreen();
  }

  function revealAnswer() {
    if (!current || current.revealed) return;
    TriviaTypewriter.finish();
    current.revealed = true;
    answerPanel.classList.remove("hidden");
    revealBtn.classList.add("hidden");
    renderChoices(current.clue, true);
    if (current.clue.answerBackground) setBgLayer(answerBgLayer, current.clue.answerBackground);
    renderAwardRow();
    sfxReveal();
  }

  function renderAwardRow() {
    if (!current) return;
    const amount = current.daily ? current.wager : current.value;
    const key = tileKey(current.ci, current.qi);
    const tileAwards = store.getAwards()[key] || {};
    awardRow.innerHTML = "";

    store.getState().teams.forEach((team, index) => {
      const awarded = tileAwards[index];
      const locked = !!awarded;

      const pill = document.createElement("div");
      pill.className = "award";

      const name = document.createElement("span");
      name.className = "award-name";
      name.textContent = team.name;

      const plus = document.createElement("button");
      plus.type = "button";
      plus.className = "plus" + (awarded === "plus" ? " awarded" : "");
      plus.textContent = "+";
      plus.disabled = locked;
      plus.title = locked ? "Already scored for this tile" : "Award " + formatValue(amount);
      plus.addEventListener("click", () => adjustScore(index, amount, true));

      const minus = document.createElement("button");
      minus.type = "button";
      minus.className = "minus" + (awarded === "minus" ? " awarded" : "");
      minus.textContent = "\u2212";
      minus.disabled = locked;
      minus.title = locked ? "Already scored for this tile" : "Deduct " + formatValue(amount);
      minus.addEventListener("click", () => adjustScore(index, -amount, false));

      pill.append(name, plus, minus);
      awardRow.appendChild(pill);
    });
  }

  function adjustScore(index, delta, positive) {
    if (!current) return;
    const ok = store.awardTeam(current.ci, current.qi, index, delta, positive, {
      value: current.daily ? current.wager : current.value,
      daily: !!current.daily
    });
    if (!ok) return;

    renderScores();
    renderAwardRow();

    const chip = scorebar.children[index];
    if (chip) {
      chip.classList.add(positive ? "flash-good" : "flash-bad");
      setTimeout(() => chip.classList.remove("flash-good", "flash-bad"), 450);
    }
    if (positive) sfxCorrect(); else sfxWrong();
  }

  function closeClue() {
    cancelDoubleSplash();
    ClueTimer.reset();
    TriviaTypewriter.stop();
    clueScreen.classList.add("hidden");
    wagerScreen.classList.add("hidden");
    boardScreen.classList.remove("hidden");
    setBgLayer(clueBgLayer, "");
    setBgLayer(answerBgLayer, "");
    choicesEl.classList.add("hidden");
    choicesEl.innerHTML = "";
    current = null;
    renderBoard();
    renderScores();
  }

  $("revealBtn").addEventListener("click", revealAnswer);
  $("backBtn").addEventListener("click", closeClue);
  $("wagerStartBtn").addEventListener("click", startWagerClue);
  $("wagerBackBtn").addEventListener("click", closeClue);

  /* ============================================================
     VISUAL EDITOR
     ============================================================ */
  function startEditing() {
    editReturnToSetup = !store.getState().started;
    if (!store.getState().started) {
      readTeamInputs();
      store.saveSetupDraft(titleInput.value, setupTeams.map(t => t.name));
    }
    editing = true;
    closeMenu();
    showBoard();
  }

  function finishEditing() {
    editing = false;
    editingClue = null;
    editingCategory = null;
    clueEditorModal.classList.add("hidden");
    categoryEditorModal.classList.add("hidden");
    store.save();
    if (editReturnToSetup) {
      editReturnToSetup = false;
      showSetup();
    } else {
      showBoard();
    }
  }

  $("doneEditingBtn").addEventListener("click", finishEditing);

  function openClueEditor(ci, qi) {
    if (!editing) return;
    const cat = store.getGame().categories[ci];
    if (!cat) return;
    const clue = (cat.clues && cat.clues[qi]) || {};
    editingClue = { ci: ci, qi: qi };
    pendingBg = clue.background || "";
    pendingAnswerBg = clue.answerBackground || "";

    $("clueEditorTitle").textContent = (clue.clue || clue.answer) ? "Edit clue" : "Add clue";
    $("clueEditorSub").textContent = (cat.name || "Category") + " \u00B7 " +
      formatValue(clue.value !== undefined ? clue.value : (qi + 1) * 100);
    $("editClueText").value = clue.clue || "";
    $("editAnswerText").value = clue.answer || "";
    $("editValue").value = numericValue(clue.value, (qi + 1) * 100);
    $("editDailyDouble").checked = !!clue.dailyDouble;

    const mcqOn = isMcq(clue);
    const mcqVals = mcqChoices(clue);
    const mcqCorrect = mcqCorrectIndex(clue);
    $("editMcq").checked = mcqOn;
    [0, 1, 2, 3].forEach(i => {
      $("mcq" + i).value = mcqVals[i] || "";
      $("mcqCorrect" + i).checked = (i === mcqCorrect);
    });
    syncMcqVisibility();

    $("editBgUrl").value = "";
    $("editAnswerBgUrl").value = "";
    renderImagePreview($("editBgPreview"), pendingBg);
    renderImagePreview($("editAnswerBgPreview"), pendingAnswerBg);

    $("clueEditorUnmarkBtn").classList.toggle("hidden", !store.getUsed()[tileKey(ci, qi)]);

    clueEditorModal.classList.remove("hidden");
    setTimeout(() => $("editClueText").focus(), 40);
  }

  function closeClueEditor() {
    editingClue = null;
    clueEditorModal.classList.add("hidden");
  }

  function syncMcqVisibility() {
    $("mcqFields").classList.toggle("open", $("editMcq").checked);
  }

  $("editMcq").addEventListener("change", syncMcqVisibility);
  $("clueEditorCloseBtn").addEventListener("click", closeClueEditor);
  $("clueEditorCancelBtn").addEventListener("click", closeClueEditor);

  function renderImagePreview(el, src) {
    if (src) {
      el.style.backgroundImage = "url(" + JSON.stringify(src) + ")";
      el.classList.add("has-image");
    } else {
      el.style.backgroundImage = "";
      el.classList.remove("has-image");
    }
  }

  function setPendingImage(which, src) {
    if (which === "question") {
      pendingBg = src;
      renderImagePreview($("editBgPreview"), src);
    } else {
      pendingAnswerBg = src;
      renderImagePreview($("editAnswerBgPreview"), src);
    }
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file.type || file.type.indexOf("image/") !== 0) {
        reject(new Error("Not an image"));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read file"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Could not decode image"));
        img.onload = () => {
          try {
            const max = 1400;
            const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#040924";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.82));
          } catch (err) { reject(err); }
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleImagePick(event, which) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const data = await compressImage(file);
      setPendingImage(which, data);
    } catch (err) {
      alert("Could not read that image. Try a JPG or PNG.");
    }
  }

  $("editBgUploadBtn").addEventListener("click", () => $("editBgFile").click());
  $("editBgFile").addEventListener("change", (event) => handleImagePick(event, "question"));
  $("editAnswerBgUploadBtn").addEventListener("click", () => $("editAnswerBgFile").click());
  $("editAnswerBgFile").addEventListener("change", (event) => handleImagePick(event, "answer"));

  $("editBgRemoveBtn").addEventListener("click", () => {
    $("editBgUrl").value = "";
    setPendingImage("question", "");
  });
  $("editAnswerBgRemoveBtn").addEventListener("click", () => {
    $("editAnswerBgUrl").value = "";
    setPendingImage("answer", "");
  });

  $("editBgUrlBtn").addEventListener("click", () => {
    const url = $("editBgUrl").value.trim();
    if (!url) return;
    setPendingImage("question", url);
    $("editBgUrl").value = "";
  });
  $("editAnswerBgUrlBtn").addEventListener("click", () => {
    const url = $("editAnswerBgUrl").value.trim();
    if (!url) return;
    setPendingImage("answer", url);
    $("editAnswerBgUrl").value = "";
  });

  $("clueEditorSaveBtn").addEventListener("click", () => {
    if (!editingClue) return;
    const isMcqChecked = $("editMcq").checked;
    let choices = null;
    let correct = 0;

    if (isMcqChecked) {
      choices = [0, 1, 2, 3].map(i => $("mcq" + i).value.trim());
      const missing = choices.filter(c => !c).length;
      if (missing) {
        alert("Multiple choice needs all 4 options filled in. " + missing + " still empty.");
        return;
      }
      for (let i = 0; i < 4; i++) {
        if ($("mcqCorrect" + i).checked) { correct = i; break; }
      }
    }

    store.saveClue(editingClue.ci, editingClue.qi, {
      value: $("editValue").value,
      clue: $("editClueText").value,
      answer: $("editAnswerText").value,
      dailyDouble: $("editDailyDouble").checked,
      mcq: isMcqChecked,
      choices: choices,
      correct: correct,
      background: pendingBg,
      answerBackground: pendingAnswerBg
    });

    closeClueEditor();
    renderBoard();
  });

  $("clueEditorUnmarkBtn").addEventListener("click", () => {
    if (!editingClue) return;
    store.unmarkTile(editingClue.ci, editingClue.qi, "Unmarked tile (from editor)");
    $("clueEditorUnmarkBtn").classList.add("hidden");
    renderBoard();
  });

  $("clueEditorClearBtn").addEventListener("click", () => {
    if (!editingClue) return;
    if (!confirm("Clear this clue? The tile becomes empty until you add a new one.")) return;
    store.clearClue(editingClue.ci, editingClue.qi);
    closeClueEditor();
    renderBoard();
  });

  function openCategoryEditor(ci) {
    if (!editing) return;
    const cat = store.getGame().categories[ci];
    if (!cat) return;
    editingCategory = ci;
    $("editCategoryName").value = cat.name || "";
    categoryEditorModal.classList.remove("hidden");
    setTimeout(() => $("editCategoryName").focus(), 40);
  }

  function closeCategoryEditor() {
    editingCategory = null;
    categoryEditorModal.classList.add("hidden");
  }

  $("categoryCancelBtn").addEventListener("click", closeCategoryEditor);
  $("categorySaveBtn").addEventListener("click", () => {
    if (editingCategory === null) return;
    store.saveCategoryName(editingCategory, $("editCategoryName").value);
    closeCategoryEditor();
    renderBoard();
  });

  $("categoryDeleteBtn").addEventListener("click", () => {
    if (editingCategory === null) return;
    if (store.getGame().categories.length <= 1) {
      alert("Keep at least one category.");
      return;
    }
    if (!confirm("Delete this category and all of its clues?")) return;
    store.deleteCategory(editingCategory);
    closeCategoryEditor();
    renderBoard();
  });

  $("addCategoryBtn").addEventListener("click", () => {
    const index = store.addCategory();
    renderBoard();
    openCategoryEditor(index);
  });

  $("addRowBtn").addEventListener("click", () => {
    store.addRow();
    renderBoard();
  });

  $("removeRowBtn").addEventListener("click", () => {
    const rows = Math.max(0, ...store.getGame().categories.map(cat => cat.clues.length));
    if (rows <= 1) { alert("Keep at least one row."); return; }
    if (!confirm("Remove the bottom row from every category?")) return;
    store.removeRow();
    renderBoard();
  });

  /* ============================================================
     HOST MENU, LOGS, CAST, BACKUP
     ============================================================ */
  function openMenu() {
    updateSoundButton();
    updateBuzzerUI();
    menuModal.classList.remove("hidden");
  }
  function closeMenu() { menuModal.classList.add("hidden"); }

  $("menuBtn").addEventListener("click", openMenu);
  $("menuResumeBtn").addEventListener("click", closeMenu);
  $("menuEditBtn").addEventListener("click", () => { closeMenu(); startEditing(); });
  $("menuAddBoardBtn").addEventListener("click", () => { closeMenu(); addNewBoard(); });
  $("menuLogsBtn").addEventListener("click", openLogs);

  $("menuNewBtn").addEventListener("click", () => {
    if (!confirm("Start a new game with the same questions? Scores and used tiles will reset.")) return;
    store.startNewGame();
    closeMenu();
    showSetup();
  });

  $("menuResetScoresBtn").addEventListener("click", () => {
    if (!confirm("Reset all scores to zero?")) return;
    store.resetScores();
    renderScores();
    closeMenu();
  });

  $("menuClearBoardBtn").addEventListener("click", () => {
    if (!confirm("Unmark every tile so the whole board can be played again?")) return;
    store.unmarkAllTiles();
    renderBoard();
    closeMenu();
  });

  $("menuSoundBtn").addEventListener("click", () => {
    store.toggleSound();
    updateSoundButton();
  });

  $("menuFullscreenBtn").addEventListener("click", () => { closeMenu(); toggleFullscreen(); });

  /* ---------- game logs ---------- */
  function formatLogTime(ts) {
    if (!ts) return "";
    try {
      return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch (err) {
      return "";
    }
  }

  function renderLogs() {
    const list = $("logsList");
    const logs = Array.isArray(store.getState().logs) ? store.getState().logs.slice().reverse() : [];
    $("logsSub").textContent = logs.length
      ? (logs.length + (logs.length === 1 ? " entry" : " entries") + " — newest first")
      : "Track every score change, clue, and board action";

    list.innerHTML = "";
    if (!logs.length) {
      const empty = document.createElement("div");
      empty.className = "logs-empty";
      empty.textContent = "No changes logged yet. Play a clue or edit a team score to see it here.";
      list.appendChild(empty);
      return;
    }

    logs.forEach(entry => {
      const row = document.createElement("div");
      row.className = "log-row";

      const badge = document.createElement("span");
      badge.className = "log-badge";
      if (entry.type === "award" && typeof entry.delta === "number") {
        badge.classList.add(entry.delta >= 0 ? "plus" : "minus");
        badge.textContent = formatSignedMoney(entry.delta);
      } else if (entry.type === "manual") {
        badge.classList.add("manual");
        badge.textContent = typeof entry.delta === "number" ? formatSignedMoney(entry.delta) : "Edit";
      } else if (entry.type === "reset") {
        badge.classList.add("minus");
        badge.textContent = "Reset";
      } else if (entry.type === "unmark") {
        badge.classList.add("info");
        badge.textContent = "Unmark";
      } else {
        badge.classList.add("info");
        badge.textContent = "Info";
      }

      const body = document.createElement("div");
      body.className = "log-body";

      const main = document.createElement("div");
      main.className = "log-main";

      const sub = document.createElement("div");
      sub.className = "log-sub";

      if (entry.type === "award") {
        const catLabel = entry.category || "Category";
        const valLabel = entry.value !== undefined ? formatMoney(entry.value) : "";
        main.textContent = (entry.team || "Team") + (entry.delta >= 0 ? " gained " : " lost ") +
          formatMoney(Math.abs(entry.delta || 0)) + " on " + catLabel + (valLabel ? " (" + valLabel + ")" : "") +
          (entry.daily ? " \u00B7 Daily Double" : "");
        sub.textContent = (entry.board ? entry.board + " \u00B7 " : "") + formatMoney(entry.from) + " \u2192 " + formatMoney(entry.to);
      } else if (entry.type === "manual") {
        main.textContent = (entry.team || "Team") + " edited (" + formatMoney(entry.from) + " \u2192 " + formatMoney(entry.to) + ")";
        sub.textContent = (entry.board ? entry.board + " \u00B7 " : "") + (entry.note || "Manual score edit");
      } else if (entry.type === "unmark") {
        main.textContent = entry.category
          ? ("Unmarked " + entry.category + (entry.value !== undefined ? " (" + formatMoney(entry.value) + ")" : ""))
          : (entry.note || "Unmarked tile");
        sub.textContent = entry.board || "";
      } else {
        main.textContent = entry.note || (entry.team ? entry.team : "Game event");
        sub.textContent = entry.board || "";
      }

      body.append(main);
      if (sub.textContent) body.append(sub);

      const time = document.createElement("span");
      time.className = "log-time";
      time.textContent = formatLogTime(entry.ts);

      row.append(badge, body, time);
      list.appendChild(row);
    });
  }

  function openLogs() {
    closeMenu();
    renderLogs();
    logsModal.classList.remove("hidden");
    setTimeout(() => $("logsDoneBtn").focus(), 30);
  }
  function closeLogs() { logsModal.classList.add("hidden"); }

  $("logsCloseBtn").addEventListener("click", closeLogs);
  $("logsDoneBtn").addEventListener("click", closeLogs);
  $("logsClearBtn").addEventListener("click", () => {
    if (!store.getState().logs.length) return;
    if (!confirm("Clear all game logs? Scores and tiles will not be changed.")) return;
    store.clearLogs();
    renderLogs();
  });

  /* ---------- cast help ---------- */
  function openCastModal() {
    closeMenu();
    $("castOriginNote").textContent = location.protocol === "file:"
      ? "You are running this from a local file. Tab casting still works; hosting it online makes it easier to reopen later."
      : "";
    castModal.classList.remove("hidden");
    setTimeout(() => $("castDoneBtn").focus(), 40);
  }
  function closeCastModal() { castModal.classList.add("hidden"); }

  $("menuCastBtn").addEventListener("click", openCastModal);
  $("castCloseBtn").addEventListener("click", closeCastModal);
  $("castDoneBtn").addEventListener("click", closeCastModal);
  $("castFullscreenBtn").addEventListener("click", () => { closeCastModal(); toggleFullscreen(); });

  /* ---------- backup / restore ---------- */
  $("menuBackupBtn").addEventListener("click", () => {
    const backupData = store.exportBackup();
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = (store.getGame().title || "trivia-game").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    closeMenu();
  });

  $("menuRestoreBtn").addEventListener("click", () => $("restoreFileInput").click());
  $("restoreFileInput").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let backup;
      try {
        backup = store.parseBackup(String(reader.result));
      } catch (err) {
        alert("Could not read that backup: " + err.message);
        return;
      }

      const promptMsg = backup.kind === "multi"
        ? "Replace all boards with this backup (" + backup.boards.length + " board" + (backup.boards.length === 1 ? "" : "s") + ")?"
        : "Replace the current board with this backup?";
      if (!confirm(promptMsg)) return;

      editing = false;
      boardScreen.classList.remove("editing");
      editbar.classList.add("hidden");
      store.restoreBackup(backup);
      closeMenu();
      showBoard();
    };
    reader.onerror = () => alert("Could not read that file.");
    reader.readAsText(file);
  });

  /* ============================================================
     TOP BAR & FULLSCREEN
     ============================================================ */
  $("soundBtn").addEventListener("click", () => {
    store.toggleSound();
    updateSoundButton();
  });

  $("fsBtn").addEventListener("click", toggleFullscreen);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  /* ============================================================
     SECRET SETTINGS ("secret" key sequence)
     ============================================================ */
  function updateSecretModalUI() {
    const toggle = $("secretComebackToggle");
    const info = $("secretComebackInfo");
    const enabled = store.getState().comebackBoosts !== false && Comeback.CONFIG.enabled;
    if (toggle) toggle.checked = enabled;
    if (info) {
      const b = store.getActiveBoard();
      const usedCount = b && b.used ? Object.keys(b.used).length : 0;
      const cb = Comeback.normalizeState(b && b.comeback, usedCount);
      const prog = Comeback.getBoardProgress(b);
      const gap = Comeback.getScoreGap(store.getState().teams);
      const pct = Math.round(prog.usedFraction * 100);
      info.innerHTML =
        "<strong>Status:</strong> " + (enabled ? "Enabled" : "Disabled") +
        " &middot; Board used: " + prog.used + "/" + prog.total + " (" + pct + "%) &middot; Gap: " + formatValue(gap) +
        "<br>Triggers this board: <strong>2&times;</strong> " + (cb.counts[2] || 0) + "/" + Comeback.CONFIG.maxPerBoard[2] +
        " &middot; <strong>5&times;</strong> " + (cb.counts[5] || 0) + "/" + Comeback.CONFIG.maxPerBoard[5] +
        " &middot; <strong>10&times;</strong> " + (cb.counts[10] || 0) + "/" + Comeback.CONFIG.maxPerBoard[10];
    }
  }

  function openSecretModal() {
    updateSecretModalUI();
    secretModal.classList.remove("hidden");
  }
  function closeSecretModal() {
    secretModal.classList.add("hidden");
  }

  $("secretCloseBtn").addEventListener("click", closeSecretModal);
  $("secretDoneBtn").addEventListener("click", closeSecretModal);
  $("secretComebackToggle").addEventListener("change", (e) => {
    store.setComebackBoosts(!!e.target.checked);
    updateSecretModalUI();
  });

  /* ============================================================
     KEYBOARD & BACKDROP CLICK
     ============================================================ */
  let secretSeqBuffer = "";
  let secretSeqLastAt = 0;

  // Close modal when clicking backdrop
  [
    [menuModal, closeMenu],
    [logsModal, closeLogs],
    [castModal, closeCastModal],
    [buzzerModal, closeBuzzerModal],
    [secretModal, closeSecretModal],
    [teamEditorModal, closeTeamEditor],
    [categoryEditorModal, closeCategoryEditor]
  ].forEach(([modalEl, closeFn]) => {
    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) closeFn();
    });
  });

  document.addEventListener("keydown", (event) => {
    const tag = event.target && event.target.tagName ? event.target.tagName.toUpperCase() : "";
    const isTypingField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (event.target && event.target.isContentEditable);
    if (!isTypingField && !event.ctrlKey && !event.metaKey && !event.altKey && event.key && event.key.length === 1) {
      const now = Date.now();
      if (now - secretSeqLastAt > 2500) secretSeqBuffer = "";
      secretSeqLastAt = now;
      secretSeqBuffer = (secretSeqBuffer + event.key.toLowerCase()).slice(-6);
      if (secretSeqBuffer === "secret") {
        secretSeqBuffer = "";
        event.preventDefault();
        openSecretModal();
        return;
      }
    }

    const clueEditorOpen = !clueEditorModal.classList.contains("hidden");
    const categoryEditorOpen = !categoryEditorModal.classList.contains("hidden");
    const teamEditorOpen = !teamEditorModal.classList.contains("hidden");
    const logsOpen = !logsModal.classList.contains("hidden");
    const buzzerOpen = !buzzerModal.classList.contains("hidden");
    const secretOpen = !secretModal.classList.contains("hidden");
    const menuOpen = !menuModal.classList.contains("hidden");
    const castOpen = !castModal.classList.contains("hidden");

    if (clueEditorOpen || categoryEditorOpen || teamEditorOpen || logsOpen || buzzerOpen || secretOpen || menuOpen || castOpen) {
      if (event.key === "Escape") {
        if (clueEditorOpen) closeClueEditor();
        else if (categoryEditorOpen) closeCategoryEditor();
        else if (teamEditorOpen) closeTeamEditor();
        else if (logsOpen) closeLogs();
        else if (buzzerOpen) closeBuzzerModal();
        else if (secretOpen) closeSecretModal();
        else if (menuOpen) closeMenu();
        else closeCastModal();
      }
      return;
    }

    if (editing) {
      if (event.key === "Escape") finishEditing();
      return;
    }

    if (!doubleSplash.classList.contains("hidden")) {
      if (event.code === "Space" || event.key === "Enter") { event.preventDefault(); finishDoubleSplash(); }
      else if (event.key === "Escape") closeClue();
      return;
    }

    if (!wagerScreen.classList.contains("hidden")) {
      if (event.key === "Enter") { event.preventDefault(); startWagerClue(); }
      else if (event.key === "Escape") closeClue();
      return;
    }

    if (!clueScreen.classList.contains("hidden")) {
      if (event.code === "Space") { event.preventDefault(); revealAnswer(); }
      else if (event.key === "t" || event.key === "T") { event.preventDefault(); ClueTimer.toggle(); }
      else if (event.key === "p" || event.key === "P") { event.preventDefault(); TriviaTypewriter.toggle(); }
      else if (event.key === "Escape") closeClue();
    }
  });

  /* ============================================================
     BOOT
     ============================================================ */
  ClueTimer.syncUI();
  updateSoundButton();
  updateBuzzerUI();
  const savedRoom = store.getState().buzzerRoom;
  if (savedRoom && /^[A-Z]{4}$/.test(savedRoom) && typeof window.mqtt !== "undefined") {
    BuzzerBridge.connect(savedRoom);
  }
  if (store.getState().started) showBoard();
  else showSetup();
})();
