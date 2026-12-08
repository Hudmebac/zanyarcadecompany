/* ELEMENTAL LITTLE WARS - eight short party modes for younger players. */
(function (global) {
  'use strict';
  var ZAC = (global.ZAC = global.ZAC || {});
  var LW = ZAC.LW;
  var P = (ZAC.LWParty = {});

  var MODES = {
    match: {
      title: 'ELEMENT MATCH', lane: 'Quiz Gate', icon: '🎯',
      tip: 'Tip: Fire beats Earth, Earth beats Air, Air beats Water, Water beats Light, Light beats Dark, Dark beats Fire.'
    },
    rescue: {
      title: 'BUDDY RESCUE', lane: 'Rescue Trail', icon: '🛟',
      tip: 'Tip: tap a cage until its locks break, and tap a guard before it reaches home.'
    },
    tug: {
      title: 'TUG OF WAR', lane: 'Rope Field', icon: '🪢',
      tip: 'Tip: tap PULL as fast as you can. Every tap drags the rope your way.'
    },
    boss: {
      title: 'BOSS PARADE', lane: 'Boss Parade', icon: '👹',
      tip: 'Tip: only the glowing ring hurts the boss. Wait for it to move, then tap it.'
    },
    balloon: {
      title: 'BALLOON BOUNCE', lane: 'Balloon Sky', icon: '🎈',
      tip: 'Tip: pop balloons early, while they are still high in the sky.'
    },
    bridge: {
      title: 'BRIDGE BUILDERS', lane: 'Bridge Gap', icon: '🌉',
      tip: 'Tip: fill all eight gaps with planks. If the rival knocks one out, tap it back in.'
    },
    gatekeeper: {
      title: 'GATEKEEPER', lane: 'Lock Gates', icon: '🚪',
      tip: 'Tip: tap the gate whose element beats the incoming pal.'
    },
    endless: {
      title: 'ENDLESS PARADE', lane: 'Parade Lanes', icon: '🎉',
      tip: 'Tip: survive 1:30 to win. The parade gets faster every 18 seconds, so use your power when it is ready.'
    }
  };
  var PARTY_KINDS = ['match', 'rescue', 'tug', 'boss', 'balloon', 'bridge', 'gatekeeper'];

  function isMode(id) { return !!MODES[id]; }

  function makeRng(seed) {
    var a = seed >>> 0;
    function next() {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      next: next,
      range: function (lo, hi) { return lo + next() * (hi - lo); },
      choose: function (list) { return list[Math.floor(next() * list.length)]; },
      shuffle: function (list) {
        var out = list.slice();
        for (var i = out.length - 1; i > 0; i--) {
          var j = Math.floor(next() * (i + 1));
          var swap = out[i]; out[i] = out[j]; out[j] = swap;
        }
        return out;
      }
    };
  }

  function el(id) { return LW.ELEMENTS[id] || LW.ELEMENTS.fire; }
  function kingdom(id) { return LW.kingdomFor ? LW.kingdomFor(id) : { name: id }; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function feed(state, text) {
    state.feed.unshift({ id: state.feedId++, text: text, t: state.elapsed });
    if (state.feed.length > 5) state.feed.length = 5;
  }
  function float(state, text, x, y, color) {
    state.party.floats.push({ text: text, x: x, y: y, color: color || '#FFF6D6', life: 0.9, max: 0.9 });
    if (state.party.floats.length > 24) state.party.floats.shift();
  }

  function baseState(kind, opts) {
    opts = opts || {};
    var playerElement = LW.ELEMENTS[opts.player] ? opts.player : 'fire';
    var enemies = LW.ELEMENT_ORDER.filter(function (id) { return id !== playerElement; });
    var rng = makeRng((opts.seed === undefined || opts.seed === null) ? ((Date.now() ^ (kind.length * 7919)) >>> 0) : (Number(opts.seed) >>> 0));
    var enemyElement = LW.ELEMENTS[opts.enemy] && opts.enemy !== playerElement ? opts.enemy : rng.choose(enemies);
    var diff = LW.difficultyFor ? LW.difficultyFor(opts.difficulty) : { id: 'brave' };
    var state = {
      mode: kind, seed: opts.seed, rng: rng, playerElement: playerElement, enemyElement: enemyElement,
      kingdoms: { player: kingdom(playerElement), enemy: kingdom(enemyElement) },
      party: {
        kind: kind, score: 0, streak: 0, bestStreak: 0, progress: 0, floats: [],
        shake: 0, flash: 0, feedback: '', feedbackColor: '#54684A'
      },
      base: { player: 3, enemy: 0 }, baseMax: { player: 3, enemy: 1 },
      gates: { player: [{ hp: 1, max: 1 }], enemy: [{ hp: 1, max: 1 }] },
      gateMax: 1, coreMax: 1,
      energy: 0, aiEnergy: 0, maxEnergy: 10,
      playerRate: 0, aiRate: 0,
      units: [], effects: [], feed: [], feedId: 1,
      laneCount: 1, laneNames: [MODES[kind].lane], lanes: [0],
      elapsed: 0, time: 0, paused: false, eventOffer: null, result: null,
      spawnCd: 0, spawnMax: 1,
      aiTimer: 9999, wildTimer: 9999, eventTimer: 9999,
      finalBounceAt: 99999, finalBounce: false,
      abilityCd: 0, abilityMax: 99,
      buffs: {
        player: { damage: 1, speed: 1, damageTime: 0, speedTime: 0 },
        enemy: { damage: 1, speed: 1, damageTime: 0, speedTime: 0 }
      },
      warned: { player: false, enemy: false },
      stats: { spawned: 0, kills: 0, abilities: 0, events: 0, gates: 0, taps: 0, score: 0 },
      nextId: 1, selectedType: 'pip', difficulty: diff.id
    };
    return state;
  }

  function setLives(state, count) {
    state.baseMax.player = count;
    state.base.player = count;
  }

  function hurt(state, amount, what) {
    if (state.result) return;
    state.base.player = Math.max(0, state.base.player - amount);
    state.party.shake = 0.35;
    state.party.flash = 0.3;
    float(state, '-' + amount, 0.5, 0.2, '#FF9E7A');
    if (what) feed(state, what);
    if (state.base.player <= 0) finish(state, 'enemy', 'Out of hearts! ' + MODES[state.party.kind].title + ' ends here.');
  }

  function addScore(state, amount) {
    state.party.score += amount;
    state.stats.score = state.party.score;
  }

  function finish(state, winner, reason) {
    if (state.result) return;
    var kind = state.party.kind;
    var win = winner === 'player';
    var meta = MODES[kind];
    var stats = resultStats(state);
    state.result = {
      winner: winner, mode: state.mode,
      reason: reason,
      seconds: Math.round(state.elapsed),
      kills: state.stats.kills, spawned: state.stats.spawned, gates: 0,
      laneCount: 1, maze: null, finalBounce: false,
      playerBase: Math.max(0, Math.round(state.base.player)),
      enemyBase: 0,
      party: {
        kind: kind, label: meta.title, score: state.party.score,
        kicker: win ? 'PARADE COMPLETE!' : 'GOOD TRY!',
        title: win ? meta.title + ' cleared!' : 'Good try! ' + meta.title + ' got away.',
        stats: stats, tip: meta.tip
      }
    };
    state.paused = true;
    feed(state, win ? meta.title + ' complete!' : meta.title + ' over. Try again!');
  }

  function resultStats(state) {
    var p = state.party;
    var kind = p.kind;
    var rows = [];
    if (kind === 'match') {
      rows.push([Math.min(state.party.round, state.party.total) + ' / ' + state.party.total, 'rounds']);
      rows.push([state.party.bestStreak, 'best streak']);
      rows.push([Math.max(0, state.base.player) + ' / ' + state.baseMax.player, 'hearts left']);
    } else if (kind === 'rescue') {
      rows.push([state.party.freed + ' / ' + state.party.cages.length, 'buddies freed']);
      rows.push([state.stats.kills, 'guards bonked']);
      rows.push([Math.max(0, state.base.player) + ' / ' + state.baseMax.player, 'hearts left']);
    } else if (kind === 'tug') {
      rows.push([state.party.taps, 'pulls']);
      rows.push([Math.round(state.party.position * 100) + '%', 'rope pulled']);
      rows.push([Math.max(0, Math.ceil(state.party.timeLeft)) + 's', 'time left']);
    } else if (kind === 'boss') {
      rows.push([state.party.hits, 'good hits']);
      rows.push([Math.max(0, state.party.bossHp) + ' / ' + state.party.bossMax, 'boss HP left']);
      rows.push([Math.max(0, state.base.player) + ' / ' + state.baseMax.player, 'hearts left']);
    } else if (kind === 'balloon') {
      rows.push([state.party.popped + ' / ' + state.party.total, 'balloons popped']);
      rows.push([Math.max(0, state.base.player) + ' / ' + state.baseMax.player, 'hearts left']);
    } else if (kind === 'bridge') {
      rows.push([state.party.planks.filter(Boolean).length + ' / ' + state.party.slots, 'planks placed']);
      rows.push([state.party.crossed + ' / 3', 'pals across']);
      rows.push([Math.max(0, Math.ceil(state.party.timeLeft)) + 's', 'time left']);
    } else if (kind === 'gatekeeper') {
      rows.push([Math.min(state.party.round, state.party.total) + ' / ' + state.party.total, 'gates checked']);
      rows.push([state.party.bestStreak, 'best streak']);
      rows.push([Math.max(0, state.base.player) + ' / ' + state.baseMax.player, 'hearts left']);
    }
    return rows;
  }

  /* ---------------------------------------------------------------- match */

  function setupMatch(state) {
    setLives(state, 3);
    var p = state.party;
    p.total = 14;
    p.timerMax = state.difficulty === 'playful' ? 7 : 5.5;
    p.round = 0;
    p.nextIn = 0;
    beginMatchRound(state);
    feed(state, 'ELEMENT MATCH: tap the element that beats the rival. Fire beats Earth, Earth beats Air, Air beats Water.');
  }

  function beginMatchRound(state) {
    if (state.result) return;
    var p = state.party;
    p.round++;
    if (p.round > p.total) { finish(state, 'player', 'You matched every element. The quiz gate pops open!'); return; }
    var prompt = state.rng.choose(LW.ELEMENT_ORDER);
    var correct = LW.ELEMENT_BEATS[prompt];
    var pool = LW.ELEMENT_ORDER.filter(function (id) { return id !== prompt && id !== correct; });
    p.prompt = prompt;
    p.correct = correct;
    p.answers = state.rng.shuffle([correct, pool[0], pool[1]]);
    p.timer = p.timerMax;
    p.nextIn = 0;
    p.feedback = 'Who beats ' + el(prompt).name + '?';
    p.feedbackColor = '#54684A';
    p.progress = (p.round - 1) / p.total;
    feed(state, 'Round ' + p.round + ': the rival sends ' + el(prompt).emoji + ' ' + el(prompt).name + '.');
  }

  function answerMatch(state, id) {
    var p = state.party;
    if (state.result || p.nextIn > 0) return { ok: false, msg: 'Wait for the next round.' };
    if (id === p.correct) {
      p.streak++;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      addScore(state, 10 + p.streak * 2);
      p.feedback = 'Yes! ' + el(p.correct).name + ' beats ' + el(p.prompt).name + '.';
      p.feedbackColor = '#3F8A45';
      float(state, '+' + (10 + p.streak * 2), 0.5, 0.28, '#FFF0A8');
      p.nextIn = 0.55;
      return { ok: true, correct: true };
    }
    p.streak = 0;
    p.feedback = 'Not quite. ' + el(p.correct).name + ' beats ' + el(p.prompt).name + '.';
    p.feedbackColor = '#C05C40';
    hurt(state, 1);
    p.nextIn = 0.95;
    return { ok: true, correct: false };
  }

  function updateMatch(state, dt) {
    var p = state.party;
    if (p.nextIn > 0) {
      p.nextIn = Math.max(0, p.nextIn - dt);
      if (p.nextIn <= 0) beginMatchRound(state);
      return;
    }
    p.timer = Math.max(0, p.timer - dt);
    if (p.timer <= 0) {
      p.feedback = 'Time! ' + el(p.correct).name + ' beats ' + el(p.prompt).name + '.';
      p.feedbackColor = '#C05C40';
      p.streak = 0;
      hurt(state, 1);
      p.nextIn = 0.95;
    }
  }

  /* --------------------------------------------------------------- rescue */

  function setupRescue(state) {
    setLives(state, state.difficulty === 'playful' ? 4 : 3);
    var p = state.party;
    var locks = state.difficulty === 'playful' ? 3 : 4;
    p.cages = [
      { id: 0, x: 0.2, y: 0.32, hp: locks, max: locks, freed: false, type: 'pip', element: state.playerElement },
      { id: 1, x: 0.42, y: 0.64, hp: locks, max: locks, freed: false, type: 'chonk', element: state.playerElement },
      { id: 2, x: 0.64, y: 0.33, hp: locks, max: locks, freed: false, type: 'zap', element: state.playerElement },
      { id: 3, x: 0.84, y: 0.64, hp: locks, max: locks, freed: false, type: 'pip', element: state.playerElement }
    ];
    p.guards = [];
    p.spawnEvery = state.difficulty === 'playful' ? 5.5 : 4.2;
    p.spawnTimer = 2.5;
    p.freed = 0;
    feed(state, 'BUDDY RESCUE: tap each cage to break its locks. Tap guards before they reach home!');
  }

  function updateRescue(state, dt) {
    var p = state.party;
    p.spawnTimer -= dt;
    if (p.spawnTimer <= 0 && p.guards.length < 3 && !state.result) {
      p.guards.push({
        id: state.nextId++, x: 1.06, y: state.rng.range(0.22, 0.76),
        hp: state.difficulty === 'playful' ? 2 : 3, max: state.difficulty === 'playful' ? 2 : 3,
        type: state.rng.choose(['pip', 'chonk', 'zap']), element: state.enemyElement,
        speed: state.difficulty === 'playful' ? 0.045 : 0.065, hit: 0
      });
      p.spawnTimer = p.spawnEvery;
      feed(state, 'A rival guard is stomping toward home! Tap it before it gets there.');
    }
    for (var i = p.guards.length - 1; i >= 0; i--) {
      var g = p.guards[i];
      g.x -= g.speed * dt;
      g.hit = Math.max(0, g.hit - dt);
      if (g.x <= 0.06) {
        p.guards.splice(i, 1);
        hurt(state, 1, 'A guard reached home! Tap them sooner.');
      }
    }
    p.progress = p.freed / p.cages.length;
  }

  function tapRescue(state, target) {
    var p = state.party;
    if (target.kind === 'cage') {
      var cage = p.cages[target.id];
      if (!cage || cage.freed) return { ok: false };
      cage.hp--;
      float(state, 'BONK', cage.x, cage.y - 0.06, '#FFF0A8');
      if (cage.hp <= 0) {
        cage.freed = true;
        p.freed++;
        addScore(state, 25);
        p.streak++;
        p.bestStreak = Math.max(p.bestStreak, p.streak);
        feed(state, 'Buddy freed! ' + p.freed + ' of ' + p.cages.length + '.');
        if (p.freed >= p.cages.length) finish(state, 'player', 'All four buddies are safe and bouncing home!');
      }
      return { ok: true };
    }
    if (target.kind === 'guard') {
      var guard = p.guards.filter(function (g) { return g.id === target.id; })[0];
      if (!guard) return { ok: false };
      guard.hp--;
      guard.hit = 0.18;
      if (guard.hp <= 0) {
        p.guards = p.guards.filter(function (g) { return g.id !== target.id; });
        state.stats.kills++;
        addScore(state, 10);
        p.streak++;
        p.bestStreak = Math.max(p.bestStreak, p.streak);
        float(state, '+10', guard.x, guard.y, '#FFF0A8');
      }
      return { ok: true };
    }
    return { ok: false };
  }

  /* ------------------------------------------------------------------ tug */

  function setupTug(state) {
    state.baseMax.player = 1;
    state.base.player = 1;
    var p = state.party;
    p.position = 0;
    p.timeLeft = state.difficulty === 'playful' ? 45 : 35;
    p.rival = state.difficulty === 'playful' ? 0.075 : 0.105;
    p.pullAmount = state.difficulty === 'playful' ? 0.05 : 0.045;
    p.pullCd = 0;
    p.heave = 4.2;
    p.taps = 0;
    p.progress = 0.5;
    feed(state, 'TUG OF WAR: tap PULL as fast as you can. Drag the knot all the way to your side!');
  }

  function pullTug(state) {
    var p = state.party;
    if (state.result) return { ok: false };
    if (p.pullCd > 0) return { ok: false, msg: 'Wait a tiny bit!' };
    p.pullCd = state.difficulty === 'playful' ? 0.24 : 0.2;
    p.taps++;
    state.stats.taps++;
    p.position = Math.min(1, p.position + p.pullAmount);
    p.progress = clamp((p.position + 1) / 2, 0, 1);
    addScore(state, 2);
    float(state, 'PULL!', 0.5, 0.42, '#FFF0A8');
    if (p.position >= 1) finish(state, 'player', 'You dragged the rope all the way home!');
    return { ok: true };
  }

  function updateTug(state, dt) {
    var p = state.party;
    p.pullCd = Math.max(0, p.pullCd - dt);
    p.position -= p.rival * dt;
    p.heave -= dt;
    if (p.heave <= 0) {
      p.position -= state.difficulty === 'playful' ? 0.07 : 0.09;
      p.heave = state.difficulty === 'playful' ? 4.2 : 3.2;
      p.feedback = 'The rival heaves! Tap faster!';
      p.feedbackColor = '#C05C40';
    }
    p.timeLeft = Math.max(0, p.timeLeft - dt);
    p.progress = clamp((p.position + 1) / 2, 0, 1);
    if (p.position <= -1) finish(state, 'enemy', 'The rival dragged the rope to their side. Good try!');
    else if (p.timeLeft <= 0) {
      if (p.position > 0) finish(state, 'player', 'Time! The knot is on your side of the line.');
      else finish(state, 'enemy', 'Time! The knot stayed on the rival side. Try tapping faster!');
    }
  }

  /* ----------------------------------------------------------------- boss */

  function setupBoss(state) {
    setLives(state, 3);
    var p = state.party;
    p.bossMax = state.difficulty === 'playful' ? 14 : 18;
    p.bossHp = p.bossMax;
    p.hits = 0;
    p.weak = { x: 0.5, y: 0.4 };
    p.spotIndex = 0;
    p.spotTimer = 2.1;
    p.attackTimer = 4.8;
    p.positions = [
      { x: 0.5, y: 0.38 }, { x: 0.33, y: 0.5 }, { x: 0.67, y: 0.5 }, { x: 0.5, y: 0.62 }
    ];
    p.progress = 0;
    feed(state, 'BOSS PARADE: tap the glowing ring to bonk the boss. It stomps your heart if you are too slow!');
  }

  function updateBoss(state, dt) {
    var p = state.party;
    p.spotTimer -= dt;
    if (p.spotTimer <= 0) {
      p.spotIndex = (p.spotIndex + 1) % p.positions.length;
      p.weak = p.positions[p.spotIndex];
      p.spotTimer = state.difficulty === 'playful' ? 2.1 : 1.45;
    }
    p.attackTimer -= dt;
    if (p.attackTimer <= 0) {
      p.attackTimer = state.difficulty === 'playful' ? 4.8 : 3.4;
      p.feedback = 'STOMP! Tap the glow faster!';
      p.feedbackColor = '#C05C40';
      hurt(state, 1);
    }
    p.progress = 1 - p.bossHp / p.bossMax;
  }

  function tapBoss(state) {
    var p = state.party;
    if (state.result) return { ok: false };
    p.bossHp = Math.max(0, p.bossHp - 1);
    p.hits++;
    addScore(state, 8);
    float(state, 'BONK!', p.weak.x, p.weak.y, '#FFF0A8');
    p.spotIndex = (p.spotIndex + 1) % p.positions.length;
    p.weak = p.positions[p.spotIndex];
    p.spotTimer = state.difficulty === 'playful' ? 2.1 : 1.45;
    p.progress = 1 - p.bossHp / p.bossMax;
    if (p.bossHp <= 0) finish(state, 'player', 'The big boss bounces away and the parade is safe!');
    return { ok: true };
  }

  /* -------------------------------------------------------------- balloon */

  function setupBalloon(state) {
    setLives(state, 3);
    var p = state.party;
    p.total = 20;
    p.spawned = 0;
    p.popped = 0;
    p.balloons = [];
    p.spawnTimer = 0.5;
    p.spawnEvery = state.difficulty === 'playful' ? 0.95 : 0.72;
    p.fallSpeed = state.difficulty === 'playful' ? 0.095 : 0.135;
    p.progress = 0;
    feed(state, 'BALLOON BOUNCE: tap the balloons before they drift past the bottom. Missing one costs a heart.');
  }

  function updateBalloon(state, dt) {
    var p = state.party;
    if (p.spawned < p.total) {
      p.spawnTimer -= dt;
      if (p.spawnTimer <= 0) {
        p.spawned++;
        p.balloons.push({
          id: state.nextId++, x: state.rng.range(0.14, 0.86), y: -0.1,
          speed: p.fallSpeed * state.rng.range(0.82, 1.2), sway: state.rng.range(0, 6.28),
          element: state.rng.choose(LW.ELEMENT_ORDER), type: state.rng.choose(['pip', 'chonk', 'zap'])
        });
        p.spawnTimer = p.spawnEvery;
      }
    }
    for (var i = p.balloons.length - 1; i >= 0; i--) {
      var b = p.balloons[i];
      b.y += b.speed * dt;
      if (b.y > 1.06) {
        p.balloons.splice(i, 1);
        hurt(state, 1, 'A balloon drifted away! Pop them earlier.');
      }
    }
    p.progress = p.popped / p.total;
    if (!state.result && p.spawned >= p.total && p.balloons.length === 0) {
      if (p.popped >= Math.ceil(p.total * 0.8)) finish(state, 'player', 'You popped ' + p.popped + ' of ' + p.total + ' balloons. What a parade!');
      else finish(state, 'enemy', 'Only ' + p.popped + ' of ' + p.total + ' balloons popped. Try again!');
    }
  }

  function tapBalloon(state, target) {
    var p = state.party;
    var index = -1;
    for (var i = 0; i < p.balloons.length; i++) if (p.balloons[i].id === target.id) { index = i; break; }
    if (index < 0) return { ok: false };
    var b = p.balloons[index];
    p.balloons.splice(index, 1);
    p.popped++;
    state.stats.kills++;
    addScore(state, 5);
    p.progress = p.popped / p.total;
    float(state, 'POP! +5', b.x, b.y, '#FFF0A8');
    return { ok: true };
  }

  /* --------------------------------------------------------------- bridge */

  function setupBridge(state) {
    state.baseMax.player = 1;
    state.base.player = 1;
    var p = state.party;
    p.slots = 8;
    p.planks = [false, false, false, false, false, false, false, false];
    p.timeLeft = state.difficulty === 'playful' ? 42 : 32;
    p.knockEvery = state.difficulty === 'playful' ? 5.5 : 4.2;
    p.knockTimer = p.knockEvery;
    p.crossing = false;
    p.crossers = [];
    p.crossed = 0;
    p.progress = 0;
    feed(state, 'BRIDGE BUILDERS: tap all eight slots to lay planks, then watch three pals cross.');
  }

  function tapBridge(state, target) {
    var p = state.party;
    if (p.crossing || state.result) return { ok: false };
    var i = target.id;
    if (i < 0 || i >= p.slots || p.planks[i]) return { ok: false };
    p.planks[i] = true;
    addScore(state, 5);
    float(state, 'PLANK!', 0.22 + i * 0.08, 0.55, '#FFE6A1');
    p.progress = p.planks.filter(Boolean).length / p.slots;
    if (p.planks.every(Boolean)) {
      p.crossing = true;
      p.crossers = [
        { x: 0.1, y: 0.48, type: 'pip', phase: 0 },
        { x: 0.16, y: 0.52, type: 'chonk', phase: 1.2 },
        { x: 0.23, y: 0.5, type: 'zap', phase: 2.1 }
      ];
      p.progress = 1;
      feed(state, 'Bridge finished! Here come your pals!');
    }
    return { ok: true };
  }

  function updateBridge(state, dt) {
    var p = state.party;
    if (p.crossing) {
      for (var i = p.crossers.length - 1; i >= 0; i--) {
        var c = p.crossers[i];
        c.x += 0.17 * dt;
        if (c.x > 1.04) { p.crossers.splice(i, 1); p.crossed++; }
      }
      if (p.crossed >= 3) finish(state, 'player', 'All three pals crossed the bridge you built!');
      return;
    }
    p.timeLeft = Math.max(0, p.timeLeft - dt);
    p.knockTimer -= dt;
    if (p.knockTimer <= 0) {
      var built = [];
      for (var b = 0; b < p.planks.length; b++) if (p.planks[b]) built.push(b);
      if (built.length) {
        var gone = built[built.length - 1];
        p.planks[gone] = false;
        p.knockTimer = p.knockEvery;
        p.feedback = 'Wobble! A plank fell out. Tap it back in!';
        p.feedbackColor = '#C05C40';
        float(state, 'WOBBLE!', 0.22 + gone * 0.08, 0.55, '#FFB08A');
      } else {
        p.knockTimer = 2;
      }
    }
    p.progress = p.planks.filter(Boolean).length / p.slots;
    if (p.timeLeft <= 0) finish(state, 'enemy', 'The bridge was not finished in time. Try again!');
  }

  /* ----------------------------------------------------------- gatekeeper */

  function setupGatekeeper(state) {
    setLives(state, 3);
    var p = state.party;
    p.total = 14;
    p.timerMax = state.difficulty === 'playful' ? 7 : 5.5;
    p.round = 0;
    p.nextIn = 0;
    p.progress = 0;
    beginGateRound(state);
    feed(state, 'GATEKEEPER: tap the gate whose element beats the incoming pal.');
  }

  function beginGateRound(state) {
    if (state.result) return;
    var p = state.party;
    p.round++;
    if (p.round > p.total) { finish(state, 'player', 'Every gate is safe. The keeper waves you through!'); return; }
    var prompt = state.rng.choose(LW.ELEMENT_ORDER);
    var correct = LW.ELEMENT_BEATS[prompt];
    var others = LW.ELEMENT_ORDER.filter(function (id) { return id !== prompt && id !== correct; });
    var locks = state.rng.shuffle([correct, others[0], others[1]]);
    p.prompt = prompt;
    p.correct = correct;
    p.gates = locks.map(function (lock, i) {
      return { id: i, x: [0.28, 0.5, 0.72][i], y: 0.52, lock: lock };
    });
    p.timer = p.timerMax;
    p.nextIn = 0;
    p.feedback = 'The rival sends ' + el(prompt).emoji + ' ' + el(prompt).name + '. Tap the gate that beats it.';
    p.feedbackColor = '#54684A';
    p.progress = (p.round - 1) / p.total;
  }

  function answerGate(state, id) {
    var p = state.party;
    if (state.result || p.nextIn > 0) return { ok: false };
    var gate = p.gates.filter(function (g) { return g.id === Number(id); })[0];
    if (!gate) return { ok: false };
    if (gate.lock === p.correct) {
      p.streak++;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      addScore(state, 12 + p.streak * 2);
      p.feedback = 'Open! ' + el(gate.lock).name + ' beats ' + el(p.prompt).name + '.';
      p.feedbackColor = '#3F8A45';
      float(state, '+' + (12 + p.streak * 2), gate.x, gate.y - 0.12, '#FFF0A8');
      p.nextIn = 0.65;
      return { ok: true, correct: true };
    }
    p.streak = 0;
    p.feedback = 'Bounce! ' + el(gate.lock).name + ' does not beat ' + el(p.prompt).name + '.';
    p.feedbackColor = '#C05C40';
    hurt(state, 1);
    p.nextIn = 1;
    return { ok: true, correct: false };
  }

  function updateGatekeeper(state, dt) {
    var p = state.party;
    if (p.nextIn > 0) {
      p.nextIn = Math.max(0, p.nextIn - dt);
      if (p.nextIn <= 0) beginGateRound(state);
      return;
    }
    p.timer = Math.max(0, p.timer - dt);
    if (p.timer <= 0) {
      p.feedback = 'The keeper taps their foot. ' + el(p.correct).name + ' beats ' + el(p.prompt).name + '.';
      p.feedbackColor = '#C05C40';
      p.streak = 0;
      hurt(state, 1);
      p.nextIn = 1;
    }
  }

  /* --------------------------------------------------------------- create */

  var SETUP = {
    match: setupMatch, rescue: setupRescue, tug: setupTug, boss: setupBoss,
    balloon: setupBalloon, bridge: setupBridge, gatekeeper: setupGatekeeper
  };

  P.create = function (kind, opts) {
    if (!SETUP[kind]) return null;
    var state = baseState(kind, opts);
    SETUP[kind](state);
    return state;
  };
  P.isMode = isMode;
  P.MODES = MODES;

  P.makeEndless = function (state, opts) {
    state.mode = 'endless';
    state.endless = {
      kind: 'endless', score: 0, wave: 1, nextWave: 18,
      timeLeft: 90, target: 90
    };
    state.finalBounceAt = 99999;
    state.eventTimer = 9999;
    state.wildTimer = 9999;
    state.aiTimer = 1.8;
    state.laneNames = ['Left Parade', 'Middle Parade', 'Right Parade'];
    state.laneCount = 3;
    state.lanes = [0, 1, 2];
    state.gates = { player: [{ hp: 1, max: 1 }, { hp: 1, max: 1 }, { hp: 1, max: 1 }], enemy: [{ hp: 1, max: 1 }, { hp: 1, max: 1 }, { hp: 1, max: 1 }] };
    feed(state, 'ENDLESS PARADE: hold the lanes for 1:30 to win. The rival gets faster every 18 seconds.');
    return state;
  };

  P.tickEndless = function (state) {
    if (!state.endless || state.result) return;
    var e = state.endless;
    e.timeLeft = Math.max(0, e.target - state.elapsed);
    e.score = state.stats.kills * 10 + Math.floor(state.elapsed) * 5;
    e.wave = 1 + Math.floor(state.elapsed / 18);
    if (state.elapsed >= e.target) {
      state.result = {
        winner: 'player', mode: 'endless',
        reason: 'You kept the parade bouncing for the whole 1:30!',
        seconds: Math.round(state.elapsed), kills: state.stats.kills,
        spawned: state.stats.spawned, gates: 0, laneCount: 3, maze: null,
        finalBounce: false, playerBase: Math.max(0, Math.round(state.base.player)), enemyBase: 0,
        endless: { score: e.score, wave: e.wave, timeLeft: 0, target: e.target }
      };
      state.paused = true;
      return;
    }
    if (state.elapsed >= e.nextWave) {
      e.nextWave += 18;
      state.aiGap = Math.max(0.55, (state.aiGap || 1) * 0.88);
      state.aiTimer = Math.min(state.aiTimer, 1.1);
      state.stats.events++;
      feed(state, 'PARADE WAVE ' + e.wave + '! The rival is speeding up.');
    }
  };

  P.update = function (state, dt) {
    if (!state || !state.party || state.result || state.paused) return state;
    var p = state.party;
    for (var i = p.floats.length - 1; i >= 0; i--) {
      p.floats[i].life -= dt;
      if (p.floats[i].life <= 0) p.floats.splice(i, 1);
    }
    p.shake = Math.max(0, p.shake - dt);
    p.flash = Math.max(0, p.flash - dt);
    var kind = p.kind;
    if (kind === 'match') updateMatch(state, dt);
    else if (kind === 'rescue') updateRescue(state, dt);
    else if (kind === 'tug') updateTug(state, dt);
    else if (kind === 'boss') updateBoss(state, dt);
    else if (kind === 'balloon') updateBalloon(state, dt);
    else if (kind === 'bridge') updateBridge(state, dt);
    else if (kind === 'gatekeeper') updateGatekeeper(state, dt);
    return state;
  };

  P.tap = function (state, target) {
    if (!state || !state.party || state.result) return { ok: false };
    var kind = state.party.kind;
    if (kind === 'tug') return pullTug(state);
    if (!target) return { ok: false };
    if (kind === 'rescue') return tapRescue(state, target);
    if (kind === 'boss' && target.kind === 'boss') return tapBoss(state);
    if (kind === 'balloon' && target.kind === 'balloon') return tapBalloon(state, target);
    if (kind === 'bridge' && target.kind === 'plank') return tapBridge(state, target);
    if (kind === 'gatekeeper' && target.kind === 'gate') return answerGate(state, target.id);
    return { ok: false };
  };

  P.choice = function (state, id) {
    if (!state || !state.party || state.result) return { ok: false };
    var kind = state.party.kind;
    if (kind === 'match') return answerMatch(state, id);
    if (kind === 'tug') return pullTug(state);
    if (kind === 'gatekeeper') return answerGate(state, id);
    return { ok: false };
  };

  P.targets = function (state) {
    if (!state || !state.party) return [];
    var p = state.party;
    var out = [];
    if (p.kind === 'rescue') {
      p.cages.forEach(function (c) { if (!c.freed) out.push({ kind: 'cage', id: c.id, x: c.x, y: c.y, r: 54 }); });
      p.guards.forEach(function (g) { out.push({ kind: 'guard', id: g.id, x: g.x, y: g.y, r: 44 }); });
    } else if (p.kind === 'boss') {
      out.push({ kind: 'boss', id: 'boss', x: p.weak.x, y: p.weak.y, r: 66 });
    } else if (p.kind === 'balloon') {
      p.balloons.forEach(function (b) { out.push({ kind: 'balloon', id: b.id, x: b.x, y: b.y, r: 38 }); });
    } else if (p.kind === 'bridge') {
      for (var i = 0; i < p.slots; i++) if (!p.planks[i]) out.push({ kind: 'plank', id: i, x: 0.22 + i * 0.08, y: 0.55, r: 34 });
    } else if (p.kind === 'gatekeeper') {
      p.gates.forEach(function (g) { out.push({ kind: 'gate', id: g.id, x: g.x, y: g.y, r: 58 }); });
    }
    return out;
  };

  function stat(state, key, fallback) {
    return state.party[key] === undefined ? fallback : state.party[key];
  }

  P.info = function (state) {
    var p = state.party;
    var kind = p.kind;
    var lives = Math.max(0, Math.round(state.base.player));
    var livesMax = state.baseMax.player;
    var info = {
      kind: kind, modeLabel: MODES[kind].title, goal: '', status: '', scoreLine: '',
      hint: '', keys: '', panelTitle: 'PARTY GAME', panelStatus: '', detail: '',
      panelLabel: 'SCORE', panelValue: String(p.score), buttons: [],
      progress: clamp(p.progress || 0, 0, 1), lives: lives, livesMax: livesMax,
      feedback: p.feedback || '', feedbackColor: p.feedbackColor || '#54684A'
    };
    if (kind === 'match') {
            info.goal = 'CLEAR ' + p.total + ' ROUNDS';
      info.status = 'ROUND ' + Math.min(p.round, p.total) + ' / ' + p.total + ' · ' + Math.ceil(p.timer) + 's';
      info.scoreLine = 'BEST STREAK ' + p.bestStreak;
      info.hint = 'Tap the element that beats ' + el(p.prompt).name + '.';
      info.keys = '1–3 answer · Fire › Earth › Air › Water › Light › Dark';

      info.panelTitle = 'WHO BEATS ' + el(p.prompt).name.toUpperCase() + '?';
      info.panelStatus = p.feedback;
      info.detail = 'WIN: clear ' + p.total + ' rounds · LOSE: 3 hearts';
      info.buttons = p.answers.map(function (id) {
        return { id: id, label: el(id).name.toUpperCase(), sub: el(id).emoji + ' TAP', icon: el(id).emoji, color: el(id).color };
      });
      info.scoreLine += ' · SCORE ' + p.score;
    } else if (kind === 'rescue') {
      info.goal = 'FREE ' + p.cages.length + ' BUDDIES';
      info.status = 'FREED ' + p.freed + ' / ' + p.cages.length + ' · ' + p.guards.length + ' GUARDS';
      info.scoreLine = 'BONK THE GUARDS';
      info.hint = 'Tap a cage to break its locks. Tap guards before they reach home!';
      info.keys = 'Tap cages · Tap guards';
      info.panelTitle = 'RESCUE ' + p.freed + ' / ' + p.cages.length + ' BUDDIES';
      info.panelStatus = p.feedback || 'Tap a cage!';
      info.detail = 'WIN: free ' + p.cages.length + ' · LOSE: ' + livesMax + ' hearts';
    } else if (kind === 'tug') {
      info.goal = 'DRAG THE KNOT HOME';
      info.status = 'KNOT ' + Math.round(p.position * 100) + '% · ' + Math.ceil(p.timeLeft) + 's';
      info.scoreLine = p.taps + ' PULLS · SCORE ' + p.score;
      info.hint = 'Tap PULL fast! The knot moves toward whoever pulls harder.';
      info.keys = 'Space or tap anywhere to pull';
      info.panelTitle = 'TUG OF WAR · ' + Math.ceil(p.timeLeft) + 's';
      info.panelStatus = p.feedback || 'PULL!';
      info.detail = 'WIN: pull to 100% · LOSE: −100% or behind at 0:00';
      info.buttons = [{ id: 'pull', label: 'PULL!', sub: 'TAP FAST', icon: '🪢', color: '#E8A33A', pull: true }];
    } else if (kind === 'boss') {
      info.goal = 'EMPTY THE BOSS HP';
      info.status = 'BOSS ' + p.bossHp + ' / ' + p.bossMax;
      info.scoreLine = p.hits + ' HITS · SCORE ' + p.score;
      info.hint = 'Tap the glowing ring to hurt the boss. A stomp costs a heart!';
      info.keys = 'Tap the glow';
      info.panelTitle = 'BOSS PARADE';
      info.panelStatus = p.feedback || 'Tap the glowing ring!';
      info.detail = 'WIN: empty boss HP · LOSE: 3 hearts';
      info.progress = 1 - p.bossHp / p.bossMax;
    } else if (kind === 'balloon') {
      info.goal = 'POP ' + Math.ceil(p.total * 0.8) + ' OF ' + p.total;
      info.status = 'POPPED ' + p.popped + ' / ' + p.total;
      info.scoreLine = 'SCORE ' + p.score;
      info.hint = 'Tap each balloon before it drifts off the bottom.';
      info.keys = 'Tap balloons';
      info.panelTitle = 'BALLOON BOUNCE';
      info.panelStatus = p.feedback || 'Pop them high!';
      info.detail = 'WIN: pop ' + Math.ceil(p.total * 0.8) + ' of ' + p.total + ' · LOSE: 3 missed';
      info.progress = p.popped / p.total;
    } else if (kind === 'bridge') {
      var built = p.planks.filter(Boolean).length;
      info.goal = 'CROSS 3 PALS';
      info.status = p.crossing ? 'PALS CROSSING' : built + ' / ' + p.slots + ' PLANKS · ' + Math.ceil(p.timeLeft) + 's';
      info.scoreLine = 'SCORE ' + p.score;
      info.hint = p.crossing ? 'Here they come!' : 'Tap each empty slot to drop a plank.';
      info.keys = 'Tap empty slots';
      info.panelTitle = p.crossing ? 'CROSSING!' : 'PLANKS ' + built + ' / ' + p.slots;
      info.panelStatus = p.feedback || (p.crossing ? 'Watch them go!' : 'Tap a gap!');
      info.detail = p.crossing ? p.crossed + ' of 3 pals across' : 'WIN: 3 pals across · LOSE: time runs out';
      info.progress = p.crossing ? 0.7 + p.crossed / 3 * 0.3 : built / p.slots;
    } else if (kind === 'gatekeeper') {
      info.goal = 'CLEAR ' + p.total + ' GATES';
      info.status = 'ROUND ' + Math.min(p.round, p.total) + ' / ' + p.total + ' · ' + Math.ceil(p.timer) + 's';
      info.scoreLine = 'BEST STREAK ' + p.bestStreak + ' · SCORE ' + p.score;
      info.hint = 'Tap the gate whose element beats ' + el(p.prompt).name + '.';
      info.keys = '1–3 gates · Tap a gate';
      info.panelTitle = 'WHO BEATS ' + el(p.prompt).name.toUpperCase() + '?';
      info.panelStatus = p.feedback;
      info.detail = 'WIN: clear ' + p.total + ' · LOSE: 3 hearts';
      info.buttons = p.gates.map(function (g, i) {
        return { id: g.id, label: 'GATE ' + (i + 1), sub: el(g.lock).emoji + ' ' + el(g.lock).name.toUpperCase(), icon: el(g.lock).emoji, color: el(g.lock).color };
      });
    }
    info.panelValue = String(kind === 'match' || kind === 'gatekeeper' ? p.score : p.score);
    return info;
  };

  /* ---------------------------------------------------------------- draw */

  function point(arena, x, y) { return arena.partyPoint(x, y); }
  function scale(arena) { return clamp(arena.w / 1000, 0.68, 1.15); }
  function text(arena, str, x, y, size, color, align) {
    var ctx = arena.ctx;
    ctx.save();
    ctx.font = '900 ' + Math.max(10, Math.round(size * scale(arena))) + 'px "Trebuchet MS", sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, size * 0.22);
    ctx.strokeStyle = 'rgba(40,30,22,0.55)';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color || '#FFF8E6';
    ctx.fillText(str, x, y);
    ctx.restore();
  }
  function pal(arena, x, y, size, type, element, flip) {
    var p = point(arena, x, y);
    var ctx = arena.ctx;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (flip) ctx.scale(-1, 1);
    arena.drawBlobBody(size, type, el(element), false, false);
    ctx.restore();
    return p;
  }
  function fieldPanel(arena) {
    var f = arena.partyField();
    var ctx = arena.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(255,252,236,0.14)';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    arena.roundRect(f.x0 - 12, f.y0 - 10, f.x1 - f.x0 + 24, f.y1 - f.y0 + 20, 18);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawMatch(arena, state) {
    var p = state.party;
    var c = point(arena, 0.5, 0.46);
    var ctx = arena.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,248,220,0.5)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(c.x, c.y, 78 * scale(arena), 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = el(p.prompt).light;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(c.x, c.y, 88 * scale(arena), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(p.timer / p.timerMax, 0, 1)); ctx.stroke();
    ctx.restore();
    pal(arena, 0.5, 0.46, 44, 'chonk', p.prompt, false);
    text(arena, el(p.prompt).emoji + ' ' + el(p.prompt).name.toUpperCase(), c.x, c.y - 116 * scale(arena), 17, el(p.prompt).light);
    text(arena, 'WHO BEATS ' + el(p.prompt).name.toUpperCase() + '?', c.x, c.y + 112 * scale(arena), 15, '#FFF8E6');
    text(arena, p.feedback || '', c.x, c.y + 142 * scale(arena), 12, p.feedbackColor);
    var f = arena.partyField();
    text(arena, 'ROUND ' + Math.min(p.round, p.total) + ' / ' + p.total, c.x, f.y0 + 18, 13, '#FFF1B8');
  }

  function drawRescue(arena, state) {
    var p = state.party;
    var ctx = arena.ctx;
    var f = arena.partyField();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,248,214,0.5)';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(point(arena, 0.08, 0.5).x, f.y0 + 30);
    ctx.lineTo(point(arena, 0.95, 0.5).x, f.y0 + 30);
    ctx.stroke();
    ctx.restore();
    var home = point(arena, 0.08, 0.52);
    ctx.save();
    ctx.fillStyle = '#FFF4CF';
    ctx.strokeStyle = '#8F6B38';
    ctx.lineWidth = 3;
    arena.roundRect(home.x - 28, home.y - 34, 56, 68, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = el(state.playerElement).color;
    ctx.beginPath(); ctx.moveTo(home.x - 34, home.y - 34); ctx.lineTo(home.x, home.y - 58); ctx.lineTo(home.x + 34, home.y - 34); ctx.closePath(); ctx.fill(); ctx.stroke();
    text(arena, 'HOME', home.x, home.y + 16, 10, '#6D532C');
    ctx.restore();
    p.cages.forEach(function (cage) {
      var c = point(arena, cage.x, cage.y);
      ctx.save();
      ctx.fillStyle = cage.freed ? 'rgba(168,235,128,0.35)' : 'rgba(255,248,214,0.82)';
      ctx.strokeStyle = cage.freed ? '#5A9C44' : '#7C5B32';
      ctx.lineWidth = 4;
      arena.roundRect(c.x - 42, c.y - 48, 84, 96, 12); ctx.fill(); ctx.stroke();
      for (var i = -24; i <= 24; i += 16) {
        ctx.beginPath(); ctx.moveTo(c.x + i, c.y - 44); ctx.lineTo(c.x + i, c.y + 44); ctx.stroke();
      }
      ctx.restore();
      pal(arena, cage.x, cage.y, 25, cage.type, cage.element, false);
      if (!cage.freed) {
        text(arena, cage.hp + ' LOCKS', c.x, c.y + 64, 12, '#FFF3B0');
        for (var l = 0; l < cage.max; l++) {
          ctx.fillStyle = l < cage.hp ? '#FFD86A' : 'rgba(80,60,40,0.28)';
          ctx.beginPath(); ctx.arc(c.x - (cage.max - 1) * 9 + l * 18, c.y - 60, 5, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        text(arena, 'FREE!', c.x, c.y + 64, 12, '#C8FF9A');
      }
    });
    p.guards.forEach(function (g) {
      var gp = pal(arena, g.x, g.y, 22, g.type, g.element, true);
      ctx.save();
      ctx.fillStyle = 'rgba(45,52,42,0.4)';
      arena.roundRect(gp.x - 18, gp.y - 38, 36, 5, 3); ctx.fill();
      ctx.fillStyle = '#FF8A6A';
      arena.roundRect(gp.x - 18, gp.y - 38, 36 * clamp(g.hp / g.max, 0, 1), 5, 3); ctx.fill();
      ctx.restore();
    });
            text(arena, 'FREE THE BUDDIES · ' + p.freed + ' / ' + p.cages.length, f.x0 + 90, f.y0 + 10, 13, '#FFF1B8', 'left');
  }

  function drawTug(arena, state) {
    var p = state.party;
    var ctx = arena.ctx;
    var f = arena.partyField();
    var y = (f.y0 + f.y1) / 2;
    var x0 = point(arena, 0.06, 0).x, x1 = point(arena, 0.94, 0).x;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8B5E34';
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,190,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.restore();
    var knotX = x0 + (x1 - x0) * ((p.position + 1) / 2);
    ctx.save();
    ctx.fillStyle = '#FFE06A';
    ctx.strokeStyle = '#7A4B1E';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(knotX, y, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7A4B1E';
    ctx.beginPath(); ctx.arc(knotX, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    text(arena, 'THEIR SIDE', x0 + 70, y - 46, 11, '#FFD0C0');
    text(arena, 'YOUR SIDE', x1 - 70, y - 46, 11, '#D8FFC0');
    for (var i = 0; i < 4; i++) {
      pal(arena, 0.18 + i * 0.09, 0.55 + (i % 2) * 0.05, 18, i % 2 ? 'chonk' : 'pip', state.playerElement, false);
      pal(arena, 0.82 - i * 0.09, 0.55 + (i % 2) * 0.05, 18, i % 2 ? 'zap' : 'pip', state.enemyElement, true);
    }
    var f2 = arena.partyField();
    text(arena, 'TAP PULL!', (f2.x0 + f2.x1) / 2, f2.y0 + 16, 17, '#FFF1B8');
    text(arena, Math.ceil(p.timeLeft) + 's · ' + p.taps + ' pulls', (f2.x0 + f2.x1) / 2, f2.y1 - 14, 12, '#FFF8E6');
  }

  function drawBoss(arena, state) {
    var p = state.party;
    var ctx = arena.ctx;
    var f = arena.partyField();
    var base = point(arena, 0.5, 0.46 + Math.sin(arena.time * 2) * 0.012);
    ctx.save();
    ctx.fillStyle = 'rgba(60,30,40,0.2)';
    ctx.beginPath(); ctx.ellipse(base.x, base.y + 82 * scale(arena), 105 * scale(arena), 18 * scale(arena), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    pal(arena, 0.5, 0.46, 72, 'chonk', state.enemyElement, false);
    var crownY = base.y - 96 * scale(arena);
    ctx.save();
    ctx.fillStyle = '#FFD65A';
    ctx.strokeStyle = '#7A4B1E';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(base.x - 36, crownY + 14);
    ctx.lineTo(base.x - 42, crownY - 20);
    ctx.lineTo(base.x - 14, crownY - 2);
    ctx.lineTo(base.x, crownY - 28);
    ctx.lineTo(base.x + 14, crownY - 2);
    ctx.lineTo(base.x + 42, crownY - 20);
    ctx.lineTo(base.x + 36, crownY + 14);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    var w = point(arena, p.weak.x, p.weak.y);
    var pulse = 1 + Math.sin(arena.time * 6) * 0.12;
    ctx.save();
    ctx.strokeStyle = '#FFF17A';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(w.x, w.y, 36 * scale(arena) * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,241,122,0.45)';
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(w.x, w.y, 36 * scale(arena) * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    text(arena, 'TAP THE GLOW!', w.x, w.y, 12, '#FFF8E6');
    var hpW = 220 * scale(arena);
    ctx.save();
    ctx.fillStyle = 'rgba(45,52,42,0.5)';
    arena.roundRect(base.x - hpW / 2, f.y0 + 8, hpW, 12, 6); ctx.fill();
    ctx.fillStyle = '#FF8A6A';
    arena.roundRect(base.x - hpW / 2, f.y0 + 8, hpW * clamp(p.bossHp / p.bossMax, 0, 1), 12, 6); ctx.fill();
    ctx.restore();
    text(arena, 'BOSS ' + p.bossHp + ' / ' + p.bossMax, base.x, f.y0 + 30, 12, '#FFF1B8');
    for (var i = 0; i < state.baseMax.player; i++) {
      ctx.save();
      ctx.fillStyle = i < state.base.player ? '#FF7A8A' : 'rgba(80,60,60,0.35)';
      arena.heart(ctx, f.x0 + 24 + i * 26, f.y1 - 14, 9);
      ctx.restore();
    }
  }

  function drawBalloon(arena, state) {
    var p = state.party;
    var ctx = arena.ctx;
    var f = arena.partyField();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,240,190,0.45)';
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(f.x0, f.y1 - 4); ctx.lineTo(f.x1, f.y1 - 4); ctx.stroke();
    ctx.restore();
    p.balloons.forEach(function (b) {
      var q = point(arena, b.x + Math.sin(arena.time * 1.8 + b.sway) * 0.012, b.y);
      var e = el(b.element);
      var s = 25 * scale(arena);
      ctx.save();
      ctx.strokeStyle = 'rgba(80,60,40,0.4)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(q.x, q.y + s); ctx.quadraticCurveTo(q.x + 10, q.y + s + 16, q.x + 2, q.y + s + 30); ctx.stroke();
      ctx.fillStyle = e.light;
      ctx.strokeStyle = '#4A3424';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, s, s * 1.15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.ellipse(q.x - s * 0.18, q.y + s * 0.18, s * 0.62, s * 0.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(q.x - s * 0.35, q.y - s * 0.35, s * 0.22, s * 0.3, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3B2A20';
      ctx.beginPath(); ctx.arc(q.x - s * 0.24, q.y - s * 0.06, s * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(q.x + s * 0.24, q.y - s * 0.06, s * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    text(arena, 'POP ' + p.popped + ' / ' + p.total, (f.x0 + f.x1) / 2, f.y0 + 14, 15, '#FFF1B8');
  }

  function drawBridge(arena, state) {
    var p = state.party;
    var ctx = arena.ctx;
    var f = arena.partyField();
    var midY = (f.y0 + f.y1) / 2 + 20;
    var left = point(arena, 0.18, 0).x, right = point(arena, 0.82, 0).x;
    ctx.save();
    ctx.fillStyle = '#7BAE55';
    ctx.strokeStyle = '#4F7A36';
    ctx.lineWidth = 4;
    arena.roundRect(f.x0 - 6, midY - 52, left - f.x0 + 6, 104, 12); ctx.fill(); ctx.stroke();
    arena.roundRect(right, midY - 52, f.x1 - right + 6, 104, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(45,60,35,0.22)';
    for (var k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.ellipse(f.x0 + 30 + k * 24, midY + 34, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    var slots = p.slots;
    var step = (right - left) / slots;
    for (var i = 0; i < slots; i++) {
      var cx = left + step * (i + 0.5);
      ctx.save();
      if (p.planks[i]) {
        ctx.fillStyle = '#C98A4B';
        ctx.strokeStyle = '#7A4B1E';
        ctx.lineWidth = 3;
        arena.roundRect(cx - step * 0.43, midY - 18, step * 0.86, 36, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,230,160,0.55)';
        ctx.beginPath(); ctx.arc(cx - step * 0.26, midY, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + step * 0.26, midY, 3, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,240,190,0.55)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 3;
        arena.roundRect(cx - step * 0.42, midY - 18, step * 0.84, 36, 6); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,248,220,0.65)';
        ctx.font = '900 ' + Math.round(16 * scale(arena)) + 'px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('+', cx, midY);
      }
      ctx.restore();
    }
    p.crossers.forEach(function (c) {
      pal(arena, c.x, c.y, 18, c.type, state.playerElement, false);
    });
    text(arena, p.crossing ? 'CROSSING!' : 'BUILD THE BRIDGE', (f.x0 + f.x1) / 2, f.y0 + 12, 15, '#FFF1B8');
    text(arena, Math.ceil(p.timeLeft) + 's', (f.x0 + f.x1) / 2, f.y1 - 10, 12, '#FFF8E6');
  }

  function drawGatekeeper(arena, state) {
    var p = state.party;
    var ctx = arena.ctx;
    var f = arena.partyField();
    pal(arena, 0.5, 0.22, 27, 'chonk', p.prompt, true);
    text(arena, el(p.prompt).emoji + ' ' + el(p.prompt).name.toUpperCase(), point(arena, 0.5, 0.22).x, point(arena, 0.5, 0.22).y - 52 * scale(arena), 13, el(p.prompt).light);
    p.gates.forEach(function (g) {
      var q = point(arena, g.x, g.y);
      var e = el(g.lock);
      ctx.save();
      ctx.fillStyle = 'rgba(255,250,235,0.9)';
      ctx.strokeStyle = '#7C5B32';
      ctx.lineWidth = 4;
      arena.roundRect(q.x - 48, q.y - 56, 96, 112, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.arc(q.x, q.y - 10, 27, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      text(arena, e.emoji + ' ' + e.name.toUpperCase(), q.x, q.y + 34, 12, '#5C452A');
      text(arena, 'GATE ' + (g.id + 1), q.x, q.y + 50, 10, '#8E7A58');
    });
    text(arena, p.feedback || '', point(arena, 0.5, 0.5).x, f.y1 - 12, 12, p.feedbackColor);
  }

  P.draw = function (arena, state) {
    if (!arena || !state || !state.party) return;
    var kind = state.party.kind;
    fieldPanel(arena);
    if (kind === 'match') drawMatch(arena, state);
    else if (kind === 'rescue') drawRescue(arena, state);
    else if (kind === 'tug') drawTug(arena, state);
    else if (kind === 'boss') drawBoss(arena, state);
    else if (kind === 'balloon') drawBalloon(arena, state);
    else if (kind === 'bridge') drawBridge(arena, state);
    else if (kind === 'gatekeeper') drawGatekeeper(arena, state);
    var ctx = arena.ctx;
    state.party.floats.forEach(function (f) {
      var q = point(arena, f.x, f.y - (1 - f.life / f.max) * 0.08);
      ctx.save();
      ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
      ctx.font = '900 ' + Math.round(16 * scale(arena)) + 'px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(40,30,22,0.55)';
      ctx.strokeText(f.text, q.x, q.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, q.x, q.y);
      ctx.restore();
    });
    if (state.party.shake > 0) {
      ctx.save();
      ctx.globalAlpha = 0.18 * state.party.shake;
      ctx.fillStyle = '#FF7A6A';
      ctx.fillRect(0, 0, arena.w, arena.h);
      ctx.restore();
    }
  };

  P.PARTY_KINDS = PARTY_KINDS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
