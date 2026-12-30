(function (root) {
  "use strict";

  const STORAGE_KEY = "trivia-show-v1";
  const RESTORE_BACKUP_KEY = "trivia-show-restore-backup";
  const MAX_LOGS = 500;
  const MCQ_LETTERS = ["A", "B", "C", "D"];

  function makeId() {
    return "b_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function tileKey(ci, qi) {
    return ci + ":" + qi;
  }

  function defaultTeams() {
    return [
      { name: "Team 1", score: 0 },
      { name: "Team 2", score: 0 },
      { name: "Team 3", score: 0 }
    ];
  }

  function createBlankGame(title) {
    return {
      title: title || "Jeopardy Show",
      categories: Array.from({ length: 5 }, (_, ci) => ({
        name: "Category " + (ci + 1),
        clues: Array.from({ length: 5 }, (_, qi) => ({
          value: (qi + 1) * 100,
          clue: "",
          answer: ""
        }))
      }))
    };
  }

  function createBoard(name, game) {
    const boardName = (name && String(name).trim()) || "Board 1";
    return {
      id: makeId(),
      name: boardName,
      game: game || createBlankGame(boardName),
      used: {},
      awards: {}
    };
  }

  function numericValue(v, fallback) {
    const n = typeof v === "number"
      ? v
      : Number(String(v === null || v === undefined ? "" : v).replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : fallback;
  }

  function formatMoney(n) {
    const num = Number(n) || 0;
    return (num < 0 ? "-$" : "$") + Math.abs(num);
  }

  function formatSignedMoney(delta) {
    const num = Number(delta) || 0;
    if (num > 0) return "+$" + num;
    if (num < 0) return "-$" + Math.abs(num);
    return "$0";
  }

  function formatValue(v) {
    if (v === null || v === undefined || v === "") return "";
    return typeof v === "number" ? "$" + v : String(v);
  }

  function clueHasText(clue) {
    if (!clue) return false;
    return !!String(clue.clue || "").trim();
  }

  function isMcq(clue) {
    return !!(clue && clue.mcq && Array.isArray(clue.choices));
  }

  function mcqChoices(clue) {
    const src = (clue && Array.isArray(clue.choices)) ? clue.choices : [];
    return [0, 1, 2, 3].map(i => (src[i] == null ? "" : String(src[i])));
  }

  function mcqCorrectIndex(clue) {
    const n = Number(clue && clue.correct);
    return (Number.isInteger(n) && n >= 0 && n <= 3) ? n : 0;
  }

  function mcqCorrectText(clue) {
    if (!isMcq(clue)) return "";
    return mcqChoices(clue)[mcqCorrectIndex(clue)] || "";
  }

  function sanitizeClue(clue, qi) {
    if (!clue || typeof clue !== "object" || Array.isArray(clue)) return null;
    const out = {};
    const num = numericValue(clue.value, (qi + 1) * 100);
    if (Number.isFinite(num)) out.value = Math.max(0, num);
    out.clue = typeof clue.clue === "string" ? clue.clue : (clue.clue == null ? "" : String(clue.clue));
    out.answer = typeof clue.answer === "string" ? clue.answer : (clue.answer == null ? "" : String(clue.answer));
    if (clue.dailyDouble) out.dailyDouble = true;
    if (clue.doublePoints) out.doublePoints = true;
    if (Number(clue.multiplier) > 1) out.multiplier = Number(clue.multiplier);
    if (clue.mcq) {
      const src = Array.isArray(clue.choices) ? clue.choices : [];
      out.mcq = true;
      out.choices = [0, 1, 2, 3].map(i => (src[i] == null ? "" : String(src[i])));
      const correct = Number(clue.correct);
      out.correct = (Number.isInteger(correct) && correct >= 0 && correct <= 3) ? correct : 0;
    }
    if (typeof clue.image === "string" && clue.image) out.image = clue.image;
    if (typeof clue.answerImage === "string" && clue.answerImage) out.answerImage = clue.answerImage;
    if (typeof clue.background === "string" && clue.background) out.background = clue.background;
    if (typeof clue.answerBackground === "string" && clue.answerBackground) out.answerBackground = clue.answerBackground;
    return out;
  }

  function sanitizeGame(parsed) {
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Backup must be a JSON object.");
    }
    if (!Array.isArray(parsed.categories) || !parsed.categories.length) {
      throw new Error("Backup must include a non-empty \"categories\" array.");
    }
    const categories = parsed.categories.map((cat, ci) => {
      if (!cat || typeof cat !== "object" || !Array.isArray(cat.clues)) {
        throw new Error("Category " + (ci + 1) + " needs a \"clues\" array.");
      }
      return {
        name: typeof cat.name === "string" && cat.name.trim() ? cat.name : "Category " + (ci + 1),
        clues: cat.clues.map(sanitizeClue)
      };
    });
    return {
      title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title : "Jeopardy Show",
      categories: categories
    };
  }

  function normalizeBoard(b, index) {
    const out = {
      id: (b && typeof b.id === "string" && b.id) ? b.id : makeId(),
      name: (b && typeof b.name === "string" && b.name.trim()) ? b.name.trim() : ("Board " + (index + 1)),
      game: b.game,
      used: (b && b.used && typeof b.used === "object") ? b.used : {},
      awards: (b && b.awards && typeof b.awards === "object") ? b.awards : {}
    };
    if (b && b.comeback && typeof b.comeback === "object") {
      out.comeback = b.comeback;
    }
    return out;
  }

  function shiftMapAfterCategoryDelete(map, removedCi) {
    const next = {};
    Object.keys(map || {}).forEach(key => {
      const parts = key.split(":");
      const ci = Number(parts[0]);
      const qi = Number(parts[1]);
      if (!Number.isFinite(ci) || !Number.isFinite(qi) || ci === removedCi) return;
      next[(ci > removedCi ? ci - 1 : ci) + ":" + qi] = map[key];
    });
    return next;
  }

  function createGameStore(options) {
    const opts = options || {};
    const storage = opts.storage !== undefined
      ? opts.storage
      : (typeof localStorage !== "undefined" ? localStorage : null);
    const onStorageError = typeof opts.onStorageError === "function" ? opts.onStorageError : null;
    let storageWarned = false;
    const listeners = [];

    const initialBoard = createBoard("Board 1", createBlankGame("Jeopardy Show"));
    const state = {
      boards: [initialBoard],
      activeBoardId: initialBoard.id,
      teams: defaultTeams(),
      sound: true,
      started: false,
      seeds: {},
      logs: [],
      buzzerRoom: "",
      comebackBoosts: true
    };

    function hydrate() {
      if (!storage) return;
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (saved && Array.isArray(saved.boards) && saved.boards.length) {
          const validBoards = saved.boards
            .filter(b => b && b.game && Array.isArray(b.game.categories))
            .map((b, i) => normalizeBoard(b, i));
          if (validBoards.length) {
            state.boards = validBoards;
            state.activeBoardId = validBoards.some(b => b.id === saved.activeBoardId)
              ? saved.activeBoardId
              : validBoards[0].id;
            applyCommonSavedFields(saved);
          }
        } else if (saved && saved.game && Array.isArray(saved.game.categories)) {
          // Legacy single-board migration
          const migrated = normalizeBoard({
            id: makeId(),
            name: (saved.game.title && String(saved.game.title).trim()) || "Board 1",
            game: saved.game,
            used: saved.used,
            awards: saved.awards
          }, 0);
          state.boards = [migrated];
          state.activeBoardId = migrated.id;
          applyCommonSavedFields(saved);
        }
      } catch (err) {
        // Ignore corrupt storage payload
      }
    }

    function applyCommonSavedFields(saved) {
      state.teams = (Array.isArray(saved.teams) && saved.teams.length) ? saved.teams : defaultTeams();
      state.sound = saved.sound !== false;
      state.started = !!saved.started;
      state.seeds = (saved.seeds && typeof saved.seeds === "object") ? saved.seeds : {};
      state.logs = Array.isArray(saved.logs) ? saved.logs : [];
      state.buzzerRoom = typeof saved.buzzerRoom === "string" ? saved.buzzerRoom.trim().toUpperCase() : "";
      state.comebackBoosts = saved.comebackBoosts !== false;
    }

    function getActiveBoard() {
      let b = state.boards.find(item => item.id === state.activeBoardId);
      if (!b) {
        b = state.boards[0];
        state.activeBoardId = b ? b.id : "";
      }
      if (b) {
        if (!b.used || typeof b.used !== "object") b.used = {};
        if (!b.awards || typeof b.awards !== "object") b.awards = {};
      }
      return b;
    }

    function persist() {
      if (!storage) return;
      const payload = {
        boards: state.boards,
        activeBoardId: state.activeBoardId,
        teams: state.teams,
        sound: state.sound,
        started: state.started,
        seeds: state.seeds || {},
        logs: Array.isArray(state.logs) ? state.logs.slice(-MAX_LOGS) : [],
        buzzerRoom: state.buzzerRoom || "",
        comebackBoosts: state.comebackBoosts !== false
      };
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch (err) {
        if (!storageWarned) {
          storageWarned = true;
          if (onStorageError) onStorageError(err);
        }
      }
    }

    function notify(changeType) {
      for (let i = 0; i < listeners.length; i++) {
        try { listeners[i](changeType); } catch (err) {}
      }
    }

    function commit(changeType) {
      persist();
      notify(changeType || "change");
    }

    function addLog(entry) {
      if (!Array.isArray(state.logs)) state.logs = [];
      const b = getActiveBoard();
      state.logs.push(Object.assign({
        id: makeId(),
        ts: Date.now(),
        board: b ? (b.name || "Board") : "Board"
      }, entry));
      if (state.logs.length > MAX_LOGS) {
        state.logs = state.logs.slice(-MAX_LOGS);
      }
    }

    hydrate();

    return {
      getState: function () { return state; },
      getActiveBoard: getActiveBoard,
      getGame: function () { return getActiveBoard().game; },
      getUsed: function () { return getActiveBoard().used; },
      getAwards: function () { return getActiveBoard().awards; },

      subscribe: function (fn) {
        listeners.push(fn);
        return function () {
          const idx = listeners.indexOf(fn);
          if (idx !== -1) listeners.splice(idx, 1);
        };
      },

      save: function () {
        persist();
      },

      switchBoard: function (boardId) {
        if (boardId === state.activeBoardId) return false;
        const target = state.boards.find(b => b.id === boardId);
        if (!target) return false;
        state.activeBoardId = target.id;
        commit("board:switch");
        return true;
      },

      addBoard: function (name) {
        const defaultName = "Board " + (state.boards.length + 1);
        const clean = (name && String(name).trim()) || defaultName;
        const boardObj = createBoard(clean, createBlankGame(clean));
        state.boards.push(boardObj);
        state.activeBoardId = boardObj.id;
        commit("board:add");
        return boardObj;
      },

      renameActiveBoard: function (name) {
        const b = getActiveBoard();
        const clean = name && String(name).trim();
        if (!b || !clean) return false;
        b.name = clean;
        commit("board:rename");
        return true;
      },

      deleteActiveBoard: function () {
        if (state.boards.length <= 1) return false;
        const b = getActiveBoard();
        if (!b) return false;
        const idx = state.boards.findIndex(item => item.id === b.id);
        state.boards.splice(idx, 1);
        const next = state.boards[Math.max(0, idx - 1)];
        state.activeBoardId = next.id;
        commit("board:delete");
        return true;
      },

      startGame: function (title, teamNames) {
        const b = getActiveBoard();
        b.game.title = (title && String(title).trim()) || "Jeopardy Show";
        state.teams = teamNames.map((name, i) => ({
          name: (name && String(name).trim()) || ("Team " + (i + 1)),
          score: 0
        }));
        b.used = {};
        b.awards = {};
        state.started = true;
        commit("game:start");
      },

      saveSetupDraft: function (title, teamNames) {
        const b = getActiveBoard();
        b.game.title = (title && String(title).trim()) || "Jeopardy Show";
        state.teams = teamNames.map((name, i) => ({
          name: (name && String(name).trim()) || ("Team " + (i + 1)),
          score: state.teams[i] ? (Number(state.teams[i].score) || 0) : 0
        }));
        commit("game:draft");
      },

      startNewGame: function () {
        const b = getActiveBoard();
        addLog({ type: "reset", note: "Started a new game (scores and used tiles reset)" });
        state.teams = state.teams.map(team => ({ name: team.name, score: 0 }));
        b.used = {};
        b.awards = {};
        state.started = false;
        commit("game:new");
      },

      resetScores: function () {
        const b = getActiveBoard();
        addLog({ type: "reset", note: "Reset all team scores to $0" });
        state.teams.forEach(team => { team.score = 0; });
        b.awards = {};
        commit("scores:reset");
      },

      unmarkAllTiles: function () {
        const b = getActiveBoard();
        addLog({ type: "unmark", note: "Unmarked all tiles on this board" });
        b.used = {};
        b.awards = {};
        commit("board:unmarkAll");
      },

      markTileUsed: function (ci, qi, nextComeback) {
        const b = getActiveBoard();
        b.used[tileKey(ci, qi)] = true;
        if (nextComeback) b.comeback = nextComeback;
        commit("tile:used");
      },

      unmarkTile: function (ci, qi, note) {
        const b = getActiveBoard();
        const key = tileKey(ci, qi);
        if (!b.used[key]) return false;
        const cat = b.game.categories[ci];
        const clue = cat && cat.clues ? cat.clues[qi] : null;
        const val = clue ? numericValue(clue.value, (qi + 1) * 100) : (qi + 1) * 100;
        delete b.used[key];
        if (b.awards[key]) delete b.awards[key];
        addLog({
          type: "unmark",
          category: cat ? (cat.name || ("Category " + (ci + 1))) : ("Category " + (ci + 1)),
          value: val,
          note: note || "Unmarked tile"
        });
        commit("tile:unmark");
        return true;
      },

      saveClue: function (ci, qi, clueData) {
        const b = getActiveBoard();
        const cat = b.game.categories[ci];
        if (!cat) return false;
        while (cat.clues.length <= qi) cat.clues.push(null);
        const existing = cat.clues[qi] || {};
        const next = Object.assign({}, existing, {
          value: Math.max(0, numericValue(clueData.value, (qi + 1) * 100)),
          clue: String(clueData.clue || "").trim(),
          answer: String(clueData.answer || "").trim(),
          dailyDouble: !!clueData.dailyDouble
        });
        if (clueData.mcq) {
          next.mcq = true;
          next.choices = clueData.choices.slice(0, 4);
          next.correct = clueData.correct;
          if (!next.answer) next.answer = next.choices[next.correct] || "";
        } else {
          delete next.mcq;
          delete next.choices;
          delete next.correct;
        }
        if (clueData.background) next.background = clueData.background;
        else delete next.background;
        if (clueData.answerBackground) next.answerBackground = clueData.answerBackground;
        else delete next.answerBackground;

        cat.clues[qi] = next;
        commit("clue:save");
        return true;
      },

      clearClue: function (ci, qi) {
        const b = getActiveBoard();
        const cat = b.game.categories[ci];
        if (!cat || cat.clues[qi] === undefined) return false;
        cat.clues[qi] = null;
        commit("clue:clear");
        return true;
      },

      saveCategoryName: function (ci, name) {
        const b = getActiveBoard();
        const cat = b.game.categories[ci];
        if (!cat) return false;
        const clean = name && String(name).trim();
        cat.name = clean || ("Category " + (ci + 1));
        commit("category:rename");
        return true;
      },

      deleteCategory: function (ci) {
        const b = getActiveBoard();
        if (b.game.categories.length <= 1) return false;
        b.game.categories.splice(ci, 1);
        b.used = shiftMapAfterCategoryDelete(b.used, ci);
        b.awards = shiftMapAfterCategoryDelete(b.awards, ci);
        commit("category:delete");
        return true;
      },

      addCategory: function () {
        const b = getActiveBoard();
        const rows = Math.max(1, ...b.game.categories.map(cat => cat.clues.length));
        const clues = Array.from({ length: rows }, (_, i) => ({
          value: (i + 1) * 100,
          clue: "",
          answer: ""
        }));
        const index = b.game.categories.length;
        b.game.categories.push({ name: "New Category", clues: clues });
        commit("category:add");
        return index;
      },

      addRow: function () {
        const b = getActiveBoard();
        const categories = b.game.categories;
        const rows = Math.max(0, ...categories.map(cat => cat.clues.length));
        categories.forEach(cat => {
          while (cat.clues.length < rows) cat.clues.push(null);
          cat.clues.push({ value: (rows + 1) * 100, clue: "", answer: "" });
        });
        commit("row:add");
      },

      removeRow: function () {
        const b = getActiveBoard();
        const categories = b.game.categories;
        const rows = Math.max(0, ...categories.map(cat => cat.clues.length));
        if (rows <= 1) return false;
        const lastRow = rows - 1;
        categories.forEach(cat => {
          if (cat.clues.length >= rows) cat.clues.pop();
        });
        Object.keys(b.used).forEach(key => {
          if (Number(key.split(":")[1]) === lastRow) delete b.used[key];
        });
        Object.keys(b.awards).forEach(key => {
          if (Number(key.split(":")[1]) === lastRow) delete b.awards[key];
        });
        commit("row:remove");
        return true;
      },

      awardTeam: function (ci, qi, teamIndex, delta, positive, meta) {
        const b = getActiveBoard();
        const key = tileKey(ci, qi);
        if (!b.awards[key] || typeof b.awards[key] !== "object") b.awards[key] = {};
        if (b.awards[key][teamIndex]) return false;

        const team = state.teams[teamIndex];
        if (!team) return false;

        b.awards[key][teamIndex] = positive ? "plus" : "minus";
        const prevScore = Number(team.score) || 0;
        const nextScore = prevScore + delta;
        team.score = nextScore;

        const cat = b.game.categories[ci];
        addLog({
          type: "award",
          team: team.name,
          delta: delta,
          from: prevScore,
          to: nextScore,
          category: cat ? (cat.name || ("Category " + (ci + 1))) : ("Category " + (ci + 1)),
          value: meta && meta.value !== undefined ? meta.value : Math.abs(delta),
          daily: !!(meta && meta.daily)
        });
        commit("score:award");
        return true;
      },

      editTeam: function (index, nextNameRaw, nextScoreRaw) {
        const team = state.teams[index];
        if (!team) return false;
        const prevName = team.name;
        const prevScore = Number(team.score) || 0;
        const nextName = (nextNameRaw && String(nextNameRaw).trim()) || prevName || ("Team " + (index + 1));
        const parsedScore = Number(nextScoreRaw);
        const nextScore = Number.isFinite(parsedScore) ? Math.round(parsedScore) : prevScore;

        if (nextName !== prevName) {
          team.name = nextName;
          addLog({
            type: "rename",
            team: nextName,
            note: "Renamed from \"" + prevName + "\" to \"" + nextName + "\""
          });
        }
        if (nextScore !== prevScore) {
          team.score = nextScore;
          addLog({
            type: "manual",
            team: nextName,
            delta: nextScore - prevScore,
            from: prevScore,
            to: nextScore,
            note: "Manual money edit"
          });
        }
        commit("team:edit");
        return true;
      },

      toggleSound: function () {
        state.sound = !state.sound;
        commit("settings:sound");
        return state.sound;
      },

      setBuzzerRoom: function (code) {
        state.buzzerRoom = String(code || "").trim().toUpperCase();
        commit("settings:buzzer");
      },

      setComebackBoosts: function (enabled) {
        state.comebackBoosts = !!enabled;
        commit("settings:comeback");
      },

      clearLogs: function () {
        state.logs = [];
        commit("logs:clear");
      },

      exportBackup: function () {
        persist();
        return {
          version: 2,
          activeBoardId: state.activeBoardId,
          boards: state.boards
        };
      },

      parseBackup: function (jsonText) {
        const parsed = JSON.parse(String(jsonText));
        if (parsed && Array.isArray(parsed.boards) && parsed.boards.length) {
          const boards = parsed.boards.map((b, i) => {
            const normalized = normalizeBoard({
              id: b && b.id,
              name: b && b.name,
              game: sanitizeGame(b && b.game ? b.game : b),
              used: b && b.used,
              awards: b && b.awards,
              comeback: b && b.comeback
            }, i);
            return normalized;
          });
          const activeId = boards.some(b => b.id === parsed.activeBoardId)
            ? parsed.activeBoardId
            : boards[0].id;
          return { kind: "multi", boards: boards, activeBoardId: activeId };
        }
        return { kind: "single", game: sanitizeGame(parsed) };
      },

      restoreBackup: function (backup) {
        if (backup.kind === "multi") {
          if (storage) {
            try {
              storage.setItem(RESTORE_BACKUP_KEY, JSON.stringify({
                boards: state.boards,
                activeBoardId: state.activeBoardId
              }));
            } catch (err) {}
          }
          state.boards = backup.boards;
          state.activeBoardId = backup.activeBoardId;
          commit("backup:restore");
          return;
        }
        const b = getActiveBoard();
        if (storage) {
          try {
            storage.setItem(RESTORE_BACKUP_KEY, JSON.stringify(b.game));
          } catch (err) {}
        }
        b.game = backup.game;
        b.used = {};
        b.awards = {};
        commit("backup:restore");
      }
    };
  }

  const GameStore = {
    STORAGE_KEY: STORAGE_KEY,
    MCQ_LETTERS: MCQ_LETTERS,
    makeId: makeId,
    tileKey: tileKey,
    defaultTeams: defaultTeams,
    createBlankGame: createBlankGame,
    createBoard: createBoard,
    numericValue: numericValue,
    formatMoney: formatMoney,
    formatSignedMoney: formatSignedMoney,
    formatValue: formatValue,
    clueHasText: clueHasText,
    isMcq: isMcq,
    mcqChoices: mcqChoices,
    mcqCorrectIndex: mcqCorrectIndex,
    mcqCorrectText: mcqCorrectText,
    sanitizeClue: sanitizeClue,
    sanitizeGame: sanitizeGame,
    createGameStore: createGameStore
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = GameStore;
  } else {
    root.Trivia = root.Trivia || {};
    root.Trivia.GameStore = GameStore;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
