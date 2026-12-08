/* ELEMENTAL LITTLE WARS - eight short party modes for younger players. */
(function (global) {
  'use strict';
  var ZAC = (global.ZAC = global.ZAC || {});
  var LW = ZAC.LW;
  var P = (ZAC.LWParty = {});

  var MODES = {
    match: {
      title: 'ELEMENT MATCH', lane: 'Quiz Gate', icon: '🎯',
      tip: 'Tip: each button says what it beats. The timer gets shorter every round, so read the incoming element fast.'
    },
    rescue: {
      title: 'BUDDY RESCUE', lane: 'Rescue Trail', icon: '🛟',
      tip: 'Tip: tap a cage until its locks break. Tap a guard before it reaches home.'
    },
    tug: {
      title: 'TUG OF WAR', lane: 'Rope Field', icon: '🪢',
      tip: 'Tip: tap the biggest element for the biggest pull. The pals swap sizes, so look again.'
    },
    boss: {
      title: 'BOSS PARADE', lane: 'Boss Parade', icon: '👹',
      tip: 'Tip: only the glowing ring hurts the boss. Wait for it to move, then tap it.'
    },
    balloon: {
      title: 'BALLOON BOUNCE', lane: 'Balloon Sky', icon: '🎈',
      tip: 'Tip: pop balloons, not birds. A bird tap resets your combo. Every five pops makes the parade faster.'
    },
    bridge: {
      title: 'BRIDGE BUILDERS', lane: 'Bridge Gap', icon: '🌉',
      tip: 'Tip: fill every gap, then repair the ones the rival knocks loose while your pals cross.'
    },
    gatekeeper: {
      title: 'GATEKEEPER', lane: 'Lock Gates', icon: '🚪',
      tip: 'Tip: each gate says what it beats. Three right in a row adds +1.5s to the next gate.'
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
      rows.push([state.party.bestCombo, 'best combo']);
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
    p.baseTimer = state.difficulty === 'playful' ? 7 : 5.5;
    p.timerMax = p.baseTimer;
    p.round = 0;
    p.nextIn = 0;
    beginMatchRound(state);
    feed(state, 'ELEMENT MATCH: tap the element that beats the rival. Each round gives you less time.');
  }

  function beginMatchRound(state) {
    if (state.result) return;
    var p = state.party;
    p.round++;
    if (p.round > p.total) { finish(state, 'player', 'You matched every element. The quiz gate pops open!'); return; }
    var prompt = state.rng.choose(LW.ELEMENT_ORDER);
    var correct = LW.weakAgainst(prompt);
    var pool = LW.ELEMENT_ORDER.filter(function (id) { return id !== prompt && id !== correct; });
    p.prompt = prompt;
    p.correct = correct;
    p.answers = state.rng.shuffle([correct, pool[0], pool[1]]);
    p.timerMax = Math.max(4, p.baseTimer - (p.round - 1) * 0.17 + state.rng.range(-0.4, 0.4));
    p.timerMax = Math.round(p.timerMax * 10) / 10;
    p.timer = p.timerMax;
    p.nextIn = 0;
    p.feedback = 'Tap the element that beats ' + el(prompt).name + '.';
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
      { id: 0, x: 0.16, y: 0.3, hp: locks, max: locks, freed: false, type: 'pip', element: state.playerElement },
      { id: 1, x: 0.33, y: 0.62, hp: locks, max: locks, freed: false, type: 'chonk', element: state.playerElement },
      { id: 2, x: 0.5, y: 0.3, hp: locks, max: locks, freed: false, type: 'zap', element: state.playerElement },
      { id: 3, x: 0.67, y: 0.62, hp: locks, max: locks, freed: false, type: 'pip', element: state.playerElement },
      { id: 4, x: 0.84, y: 0.3, hp: locks, max: locks, freed: false, type: 'chonk', element: state.playerElement }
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
      state.party.shake = Math.max(state.party.shake, 0.12);
      float(state, 'BONK', cage.x, cage.y - 0.08, '#FFF0A8');
      p.feedback = 'CAGE ' + (cage.id + 1) + ': ' + cage.hp + ' locks left. Keep tapping!';
      p.feedbackColor = '#54684A';
      if (cage.hp <= 0) {
        cage.freed = true;
        p.freed++;
        addScore(state, 25);
        p.streak++;
        p.bestStreak = Math.max(p.bestStreak, p.streak);
        p.feedback = cage.type.toUpperCase() + ' is free! ' + p.freed + ' of ' + p.cages.length + '.';
        p.feedbackColor = '#3F8A45';
        float(state, 'FREE!', cage.x, cage.y - 0.12, '#C8FF9A');
        feed(state, 'Buddy freed! ' + p.freed + ' of ' + p.cages.length + '.');
        if (p.freed >= p.cages.length) finish(state, 'player', 'All five buddies are safe and bouncing home!');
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
        p.feedback = 'Guard bonked! Keep the cages safe.';
        p.feedbackColor = '#3F8A45';
        float(state, '+10', guard.x, guard.y, '#FFF0A8');
      }
      return { ok: true };
    }
    return { ok: false };
  }

  /* ------------------------------------------------------------------ tug */

  var TUG_SIZES = [42, 30, 21];
  var TUG_POWERS = [0.06, 0.04, 0.022];

  function makePuller(state, id, size, power) {
    return {
      id: id, x: [0.44, 0.61, 0.78][id], y: 0.34,
      size: size, power: power, pop: 0,
      element: state.rng.choose(LW.ELEMENT_ORDER),
      type: state.rng.choose(['pip', 'chonk', 'zap'])
    };
  }

  function setupTug(state) {
    state.baseMax.player = 1;
    state.base.player = 1;
    var p = state.party;
    p.position = 0;
    p.timeLeft = state.difficulty === 'playful' ? 40 : 32;
    p.rival = state.difficulty === 'playful' ? 0.12 : 0.16;
    p.pullCd = 0;
    p.heave = 3.4;
    p.taps = 0;
    p.swapEvery = state.difficulty === 'playful' ? 1.8 : 1.45;
    p.swapTimer = p.swapEvery;
    var order = state.rng.shuffle([0, 1, 2]);
    p.pullers = [0, 1, 2].map(function (id) {
      return makePuller(state, id, TUG_SIZES[order[id]], TUG_POWERS[order[id]]);
    });
    p.progress = 0.5;
    feed(state, 'TUG OF WAR: tap the biggest element. Big pals pull harder!');
  }

  function swapPullers(state) {
    var p = state.party;
    var order = state.rng.shuffle([0, 1, 2]);
    p.pullers.forEach(function (puller, i) {
      puller.size = TUG_SIZES[order[i]];
      puller.power = TUG_POWERS[order[i]];
      puller.element = state.rng.choose(LW.ELEMENT_ORDER);
      puller.type = state.rng.choose(['pip', 'chonk', 'zap']);
      puller.pop = 0.35;
    });
    p.swapTimer = p.swapEvery;
  }

  function biggestPuller(p) {
    return p.pullers.reduce(function (best, puller) {
      return !best || puller.size > best.size ? puller : best;
    }, null);
  }

  function pullTug(state, id) {
    var p = state.party;
    if (state.result) return { ok: false };
    if (p.pullCd > 0) return { ok: false, msg: 'Wait a tiny bit!' };
    var puller;
    if (id === undefined || id === null || id === 'pull') {
      puller = biggestPuller(p);
    } else {
      puller = p.pullers.filter(function (x) { return x.id === Number(id); })[0];
    }
    if (!puller) return { ok: false };
    p.pullCd = state.difficulty === 'playful' ? 0.18 : 0.16;
    p.taps++;
    state.stats.taps++;
    p.position = Math.min(1, p.position + puller.power);
    p.progress = clamp((p.position + 1) / 2, 0, 1);
    addScore(state, Math.round(puller.power * 100));
    p.feedback = puller.size > 30 ? 'BIG PULL! Keep tapping the big one.' : 'Small pull. Find a bigger element!';
    p.feedbackColor = puller.size > 30 ? '#3F8A45' : '#9A6B32';
    float(state, 'PULL +' + Math.round(puller.power * 100), puller.x, puller.y - 0.1, '#FFF0A8');
    if (p.position >= 1) finish(state, 'player', 'You dragged the rope all the way home!');
    return { ok: true };
  }

  function updateTug(state, dt) {
    var p = state.party;
    p.pullCd = Math.max(0, p.pullCd - dt);
    p.position -= p.rival * dt;
    p.swapTimer -= dt;
    if (p.swapTimer <= 0) swapPullers(state);
    p.pullers.forEach(function (puller) { puller.pop = Math.max(0, puller.pop - dt); });
    p.heave -= dt;
    if (p.heave <= 0) {
      p.position -= state.difficulty === 'playful' ? 0.08 : 0.11;
      p.heave = state.difficulty === 'playful' ? 3.4 : 2.6;
      p.feedback = 'The rival heaves! Tap the biggest element!';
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
    p.decoyTotal = 6;
    p.remaining = p.total;
    p.decoyLeft = p.decoyTotal;
    p.spawned = 0;
    p.spawnedBalloons = 0;
    p.decoysTapped = 0;
    p.popped = 0;
    p.combo = 0;
    p.bestCombo = 0;
    p.speedScale = 1;
    p.balloons = [];
    p.spawnTimer = 0.5;
    p.spawnEvery = state.difficulty === 'playful' ? 0.95 : 0.72;
    p.fallSpeed = state.difficulty === 'playful' ? 0.095 : 0.135;
    p.progress = 0;
    feed(state, 'BALLOON BOUNCE: pop the balloons. Birds are not balloons, so do not tap them!');
  }

  function updateBalloon(state, dt) {
    var p = state.party;
    var left = p.remaining + p.decoyLeft;
    if (left > 0) {
      p.spawnTimer -= dt;
      if (p.spawnTimer <= 0) {
        p.spawned++;
        var makeDecoy = p.decoyLeft > 0 && (p.remaining === 0 || state.rng.next() < p.decoyLeft / left);
        var item = {
          id: state.nextId++, kind: makeDecoy ? 'decoy' : 'balloon', x: state.rng.range(0.14, 0.86), y: -0.1,
          speed: p.fallSpeed * p.speedScale * state.rng.range(0.82, 1.2), sway: state.rng.range(0, 6.28),
          element: state.rng.choose(LW.ELEMENT_ORDER), type: state.rng.choose(['pip', 'chonk', 'zap'])
        };
        if (makeDecoy) p.decoyLeft--; else { p.remaining--; p.spawnedBalloons++; }
        p.balloons.push(item);
        p.spawnTimer = p.spawnEvery;
      }
    }
    for (var i = p.balloons.length - 1; i >= 0; i--) {
      var b = p.balloons[i];
      b.y += b.speed * dt;
      if (b.y > 1.06) {
        p.balloons.splice(i, 1);
        if (b.kind === 'balloon') {
          p.combo = 0;
          hurt(state, 1, 'A balloon drifted away! Pop them earlier.');
        }
      }
    }
    p.progress = p.popped / p.total;
    p.speedScale = 1 + Math.floor(p.popped / 5) * 0.12;
    if (!state.result && p.remaining === 0 && p.decoyLeft === 0 && p.balloons.length === 0) {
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
    if (b.kind === 'decoy') {
      p.combo = 0;
      p.decoysTapped++;
      p.feedback = 'That is a bird! Pop the balloons instead.';
      p.feedbackColor = '#C05C40';
      float(state, 'BIRD!', b.x, b.y, '#FFD0C0');
      return { ok: true, decoy: true };
    }
    p.popped++;
    p.combo++;
    p.bestCombo = Math.max(p.bestCombo, p.combo);
    var mult = 1 + Math.floor(p.combo / 5);
    var points = 5 * mult;
    state.stats.kills++;
    addScore(state, points);
    p.progress = p.popped / p.total;
    if (p.combo % 5 === 0) {
      p.feedback = 'SPEED UP! x' + p.speedScale.toFixed(2) + ' · COMBO x' + mult;
      p.feedbackColor = '#3F8A45';
    }
    float(state, 'POP +' + points + (mult > 1 ? ' x' + mult : ''), b.x, b.y, '#FFF0A8');
    return { ok: true };
  }

  /* --------------------------------------------------------------- bridge */

  function bridgeCenter(p, i) {
    return 0.18 + (i + 0.5) * (0.64 / p.slots);
  }

  function setupBridge(state) {
    state.baseMax.player = 1;
    state.base.player = 1;
    var p = state.party;
    p.slots = 7 + Math.floor(state.rng.next() * 4);
    p.planks = [];
    for (var i = 0; i < p.slots; i++) p.planks.push(false);
    p.timeLeft = state.difficulty === 'playful' ? 40 : 30;
    p.knockEvery = state.difficulty === 'playful' ? 4.8 : 3.6;
    p.knockTimer = p.knockEvery;
    p.knocks = 0;
    p.crossing = false;
    p.crossers = [];
    p.crossed = 0;
    p.progress = 0;
    feed(state, 'BRIDGE BUILDERS: fill ' + p.slots + ' gaps. The rival knocks random planks loose, even while your pals cross!');
  }

  function tapBridge(state, target) {
    var p = state.party;
    if (state.result) return { ok: false };
    var i = target.id;
    if (i < 0 || i >= p.slots || p.planks[i]) return { ok: false };
    p.planks[i] = true;
    addScore(state, 5);
    float(state, 'PLANK!', bridgeCenter(p, i), 0.55, '#FFE6A1');
    p.progress = p.planks.filter(Boolean).length / p.slots;
    if (p.planks.every(Boolean)) {
      if (!p.crossing) {
        p.crossing = true;
        p.crossers = [
          { x: 0.1, y: 0.48, type: 'pip', phase: 0 },
          { x: 0.16, y: 0.52, type: 'chonk', phase: 1.2 },
          { x: 0.23, y: 0.5, type: 'zap', phase: 2.1 }
        ];
        p.feedback = 'Bridge finished! Keep it repaired while they cross.';
        p.feedbackColor = '#3F8A45';
        feed(state, 'Bridge finished! Here come your pals!');
      } else {
        p.feedback = 'Gap fixed! The pals move again.';
        p.feedbackColor = '#3F8A45';
      }
    }
    return { ok: true };
  }

  function updateBridge(state, dt) {
    var p = state.party;
    p.timeLeft = Math.max(0, p.timeLeft - dt);
    p.knockTimer -= dt;
    if (p.knockTimer <= 0) {
      var built = [];
      for (var b = 0; b < p.planks.length; b++) if (p.planks[b]) built.push(b);
      if (built.length) {
        var knockCount = p.knocks % 4 === 3 ? 2 : 1;
        p.knocks++;
        for (var n = 0; n < knockCount && built.length; n++) {
          var pick = Math.floor(state.rng.next() * built.length);
          var gone = built.splice(pick, 1)[0];
          p.planks[gone] = false;
          float(state, 'WOBBLE!', bridgeCenter(p, gone), 0.55, '#FFB08A');
        }
        p.knockTimer = p.knockEvery;
        p.feedback = knockCount > 1 ? 'DOUBLE WOBBLE! Two planks fell out. Tap them back in!' : 'Wobble! A plank fell out. Tap it back in!';
        p.feedbackColor = '#C05C40';
      } else {
        p.knockTimer = 1.5;
      }
    }
    if (p.crossing) {
      if (p.planks.every(Boolean)) {
        for (var i = p.crossers.length - 1; i >= 0; i--) {
          var c = p.crossers[i];
          c.x += 0.17 * dt;
          if (c.x > 1.04) { p.crossers.splice(i, 1); p.crossed++; }
        }
      } else {
        p.feedback = 'The pals stopped at a gap. Tap the empty plank!';
        p.feedbackColor = '#C05C40';
      }
      p.progress = p.planks.every(Boolean) ? 0.7 + p.crossed / 3 * 0.3 : 0.4 + p.planks.filter(Boolean).length / p.slots * 0.3;
      if (p.crossed >= 3) finish(state, 'player', 'All three pals crossed the bridge you kept repaired!');
    } else {
      p.progress = p.planks.filter(Boolean).length / p.slots;
    }
    if (p.timeLeft <= 0) finish(state, 'enemy', 'The bridge was not finished in time. Try again!');
  }

  /* ----------------------------------------------------------- gatekeeper */

  function setupGatekeeper(state) {
    setLives(state, 3);
    var p = state.party;
    p.total = 14;
    p.timerMax = state.difficulty === 'playful' ? 7 : 5.5;
    p.bonusTime = 0;
    p.round = 0;
    p.nextIn = 0;
    p.progress = 0;
    p.hitGate = -1;
    p.hitRight = null;
    p.hitFlash = 0;
    p.revealGate = -1;
    beginGateRound(state);
    feed(state, 'GATEKEEPER: tap the element that beats the incoming pal. Three right in a row adds time.');
  }

  function beginGateRound(state) {
    if (state.result) return;
    var p = state.party;
    p.round++;
    if (p.round > p.total) { finish(state, 'player', 'Every gate is safe. The keeper waves you through!'); return; }
    var prompt = state.rng.choose(LW.ELEMENT_ORDER);
    var correct = LW.weakAgainst(prompt);
    var others = LW.ELEMENT_ORDER.filter(function (id) { return id !== prompt && id !== correct; });
    var locks = state.rng.shuffle([correct, others[0], others[1]]);
    p.prompt = prompt;
    p.correct = correct;
    p.gates = locks.map(function (lock, i) {
      return { id: i, x: [0.18, 0.5, 0.82][i], y: 0.52, lock: lock };
    });
    p.timer = p.timerMax + (p.bonusTime || 0);
    p.timerFull = p.timer;
    p.bonusTime = 0;
    p.nextIn = 0;
    p.hitGate = -1;
    p.hitRight = null;
    p.hitFlash = 0;
    p.revealGate = -1;
    p.feedback = 'INCOMING: ' + el(prompt).name.toUpperCase() + '. Tap the element that beats it.';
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
      p.hitGate = gate.id;
      p.hitRight = true;
      p.hitFlash = 0.7;
      p.feedback = 'Open! ' + el(gate.lock).name + ' beats ' + el(p.prompt).name + '.';
      p.feedbackColor = '#3F8A45';
      if (p.streak % 3 === 0) {
        p.bonusTime = 1.5;
        addScore(state, 5);
        p.feedback += ' CHAIN ' + p.streak + '! Next gate +1.5s.';
      }
      float(state, '+' + (12 + p.streak * 2), gate.x, gate.y - 0.12, '#FFF0A8');
      p.nextIn = 0.65;
      return { ok: true, correct: true };
    }
    p.streak = 0;
    p.bonusTime = 0;
    p.hitGate = gate.id;
    p.hitRight = false;
    p.hitFlash = 0.9;
    var rightGate = p.gates.filter(function (x) { return x.lock === p.correct; })[0];
    p.revealGate = rightGate ? rightGate.id : -1;
    p.feedback = 'Bounce! ' + el(gate.lock).name + ' does not beat ' + el(p.prompt).name + '.';
    p.feedbackColor = '#C05C40';
    hurt(state, 1);
    p.nextIn = 1;
    return { ok: true, correct: false };
  }

  function updateGatekeeper(state, dt) {
    var p = state.party;
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.nextIn > 0) {
      p.nextIn = Math.max(0, p.nextIn - dt);
      if (p.nextIn <= 0) beginGateRound(state);
      return;
    }
    p.timer = Math.max(0, p.timer - dt);
    if (p.timer <= 0) {
      var rightGate = p.gates.filter(function (x) { return x.lock === p.correct; })[0];
      p.revealGate = rightGate ? rightGate.id : -1;
      p.feedback = 'Time! ' + el(p.correct).name + ' beats ' + el(p.prompt).name + '.';
      p.feedbackColor = '#C05C40';
      p.streak = 0;
      p.bonusTime = 0;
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
    if (kind === 'tug') {
      if (!target || target.kind !== 'puller') return { ok: false };
      return pullTug(state, target.id);
    }
    if (!target) return { ok: false };
    if (kind === 'rescue') return tapRescue(state, target);
    if (kind === 'boss' && target.kind === 'boss') return tapBoss(state);
    if (kind === 'balloon' && (target.kind === 'balloon' || target.kind === 'decoy')) return tapBalloon(state, target);
    if (kind === 'bridge' && target.kind === 'plank') return tapBridge(state, target);
    if (kind === 'gatekeeper' && target.kind === 'gate') return answerGate(state, target.id);
    return { ok: false };
  };

  P.choice = function (state, id) {
    if (!state || !state.party || state.result) return { ok: false };
    var kind = state.party.kind;
    if (kind === 'match') return answerMatch(state, id);
    if (kind === 'tug') return pullTug(state, id);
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
    } else if (p.kind === 'tug') {
      p.pullers.forEach(function (puller) {
        out.push({ kind: 'puller', id: puller.id, x: puller.x, y: puller.y, r: 22 + puller.size * 0.85 });
      });
    } else if (p.kind === 'boss') {
      out.push({ kind: 'boss', id: 'boss', x: p.weak.x, y: p.weak.y, r: 66 });
    } else if (p.kind === 'balloon') {
      p.balloons.forEach(function (b) { out.push({ kind: b.kind || 'balloon', id: b.id, x: b.x, y: b.y, r: b.kind === 'decoy' ? 34 : 38 }); });
    } else if (p.kind === 'bridge') {
      for (var i = 0; i < p.slots; i++) if (!p.planks[i]) out.push({ kind: 'plank', id: i, x: bridgeCenter(p, i), y: 0.55, r: 32 });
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
      info.status = 'ROUND ' + Math.min(p.round, p.total) + ' / ' + p.total + ' · ' + p.timerMax.toFixed(1) + 's';
      info.scoreLine = 'BEST STREAK ' + p.bestStreak + ' · SCORE ' + p.score;
      info.hint = 'Tap the element that beats ' + el(p.prompt).name.toUpperCase() + '. Each button says what it beats.';
      info.keys = '1–3 answer · The timer gets shorter each round';

      info.panelTitle = 'INCOMING: ' + el(p.prompt).name.toUpperCase();
      info.panelStatus = p.feedback;
      info.detail = 'WIN: clear ' + p.total + ' · LOSE: 3 hearts · every round is faster';
      info.buttons = p.answers.map(function (id) {
        return { id: id, label: el(id).name.toUpperCase(), sub: 'BEATS ' + el(LW.ELEMENT_BEATS[id]).name.toUpperCase(), icon: el(id).emoji, color: el(id).color };
      });
    } else if (kind === 'rescue') {
      info.goal = 'FREE ' + p.cages.length + ' BUDDIES';
      info.status = 'FREE ' + p.freed + ' / ' + p.cages.length + ' · ' + p.guards.length + ' GUARDS';
      info.scoreLine = 'TAP THE CAGES · BONK THE GUARDS';
      info.hint = 'Each cage holds a locked-up pal. Tap the cage until its locks break. Tap guards before they reach home.';
      info.keys = 'Tap cages · Tap guards';
      info.panelTitle = 'CAGES ' + p.freed + ' / ' + p.cages.length + ' FREE';
      info.panelStatus = p.feedback || 'Tap a cage to free the pal inside!';
      info.detail = 'WIN: free ' + p.cages.length + ' · LOSE: ' + livesMax + ' hearts · guards cost a heart';
    } else if (kind === 'tug') {
      info.goal = 'TAP THE BIGGEST ELEMENT';
      info.status = 'KNOT ' + Math.round(p.position * 100) + '% · ' + Math.ceil(p.timeLeft) + 's';
      info.scoreLine = p.taps + ' PULLS · BIG TAPS = MORE PULL';
      info.hint = 'Tap the biggest element. Big elements pull the rope harder. They swap places!';
      info.keys = 'Tap a big pal · 1–3 pick a pal';
      info.panelTitle = 'TAP THE BIGGEST ELEMENT';
      info.panelStatus = p.feedback || 'Bigger pal = bigger pull!';
      info.detail = 'WIN: pull to 100% · LOSE: rival pulls home · big pals pull hardest';
      info.buttons = [];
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
      info.status = 'POPPED ' + p.popped + ' / ' + p.total + ' · COMBO x' + (1 + Math.floor(p.combo / 5));
      info.scoreLine = 'SPEED x' + p.speedScale.toFixed(2) + ' · SCORE ' + p.score;
      info.hint = 'Tap balloons. Birds are not balloons, so a bird tap wastes time and resets your combo.';
      info.keys = 'Tap balloons · Leave the birds';
      info.panelTitle = 'BALLOON BOUNCE';
      info.panelStatus = p.feedback || 'Pop the balloons, not the birds!';
      info.detail = 'WIN: pop ' + Math.ceil(p.total * 0.8) + ' of ' + p.total + ' · LOSE: 3 missed · birds reset combo';
      info.progress = p.popped / p.total;
    } else if (kind === 'bridge') {
      var built = p.planks.filter(Boolean).length;
      info.goal = 'CROSS 3 PALS';
      info.status = p.crossing ? 'PALS CROSSING · ' + Math.ceil(p.timeLeft) + 's' : built + ' / ' + p.slots + ' PLANKS · ' + Math.ceil(p.timeLeft) + 's';
      info.scoreLine = 'SCORE ' + p.score + ' · ' + p.slots + ' GAPS';
      info.hint = p.crossing ? 'Watch the gaps! Tap any empty plank to keep the pals moving.' : 'Tap each gap to lay a plank. The rival knocks random planks loose.';
      info.keys = 'Tap empty slots · Repair while crossing';
      info.panelTitle = p.crossing ? 'REPAIR THE BRIDGE!' : 'PLANKS ' + built + ' / ' + p.slots;
      info.panelStatus = p.feedback || (p.crossing ? 'Keep the planks in place!' : 'Tap a gap!');
      info.detail = 'WIN: 3 pals across · LOSE: time runs out · the rival knocks 1 or 2 planks';
      info.progress = p.crossing ? 0.7 + p.crossed / 3 * 0.3 : built / p.slots;
    } else if (kind === 'gatekeeper') {
      info.goal = 'BEAT ' + p.total + ' GATES';
      info.status = 'GATE ' + Math.min(p.round, p.total) + ' / ' + p.total + ' · ' + Math.ceil(p.timer) + 's';
      var chainStep = p.hitFlash > 0 && p.streak > 0 && p.streak % 3 === 0 ? 3 : p.streak % 3;
      info.scoreLine = 'CHAIN ' + chainStep + '/3 · SCORE ' + p.score;
      info.hint = 'Tap the element that beats ' + el(p.prompt).name.toUpperCase() + '. Each button says what it beats.';
      info.keys = '1–3 gates · 3 in a row = +1.5s';
      info.panelTitle = 'INCOMING: ' + el(p.prompt).name.toUpperCase();
      info.panelStatus = p.feedback;
      info.detail = 'WIN: beat ' + p.total + ' gates · LOSE: 3 hearts · 3 in a row adds +1.5s';
      info.buttons = p.gates.map(function (g) {
        return { id: g.id, label: el(g.lock).name.toUpperCase(), sub: 'BEATS ' + el(LW.ELEMENT_BEATS[g.lock]).name.toUpperCase(), icon: el(g.lock).emoji, color: el(g.lock).color };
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
    text(arena, 'TAP THE ELEMENT THAT BEATS IT', c.x, c.y + 112 * scale(arena), 14, '#FFF8E6');
    text(arena, p.feedback || '', c.x, c.y + 142 * scale(arena), 12, p.feedbackColor);
    var f = arena.partyField();
    text(arena, 'ROUND ' + Math.min(p.round, p.total) + ' / ' + p.total, c.x, f.y0 + 18, 13, '#FFF1B8');
    text(arena, 'TIME ' + p.timerMax.toFixed(1) + 's · FASTER EACH ROUND', c.x, f.y0 + 38, 10, '#FFF8E6');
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
      var pulse = cage.freed ? 0 : 1 + Math.sin(arena.time * 4 + cage.id) * 0.025;
      ctx.save();
      if (!cage.freed) {
        ctx.strokeStyle = 'rgba(255,224,120,0.8)';
        ctx.lineWidth = 4;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(c.x, c.y, 61 * scale(arena) * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = cage.freed ? 'rgba(168,235,128,0.35)' : 'rgba(255,248,214,0.86)';
      ctx.strokeStyle = cage.freed ? '#5A9C44' : '#7C5B32';
      ctx.lineWidth = 4;
      arena.roundRect(c.x - 46, c.y - 52, 92, 104, 12); ctx.fill(); ctx.stroke();
      for (var i = -26; i <= 26; i += 17) {
        ctx.beginPath(); ctx.moveTo(c.x + i, c.y - 48); ctx.lineTo(c.x + i, c.y + 48); ctx.stroke();
      }
      ctx.restore();
      pal(arena, cage.x, cage.y, 32, cage.type, cage.element, false);
      if (!cage.freed) {
        text(arena, 'LOCKED', c.x, c.y - 66, 10, '#FFF3B0');
        text(arena, el(cage.element).emoji + ' ' + cage.type.toUpperCase() + ' · ' + cage.hp + ' LOCKS', c.x, c.y + 70, 11, '#FFF3B0');
        for (var l = 0; l < cage.max; l++) {
          ctx.fillStyle = l < cage.hp ? '#FFD86A' : 'rgba(80,60,40,0.28)';
          ctx.beginPath(); ctx.arc(c.x - (cage.max - 1) * 9 + l * 18, c.y - 60, 5, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        text(arena, cage.type.toUpperCase() + ' FREE!', c.x, c.y + 70, 12, '#C8FF9A');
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
      text(arena, 'GUARD', gp.x, gp.y - 48, 9, '#FFD0C0');
    });
    text(arena, 'FREE THE LOCKED PALS · ' + p.freed + ' / ' + p.cages.length, f.x0 + 90, f.y0 + 10, 13, '#FFF1B8', 'left');
    text(arena, p.freed + ' SAFE AT HOME', home.x, home.y + 42, 9, '#6D532C');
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
      pal(arena, 0.1 + i * 0.08, 0.56 + (i % 2) * 0.05, 18, i % 2 ? 'zap' : 'pip', state.enemyElement, true);
    }
    p.pullers.forEach(function (puller) {
      var q = pal(arena, puller.x, puller.y, puller.size, puller.type, puller.element, false);
      var big = puller.size >= TUG_SIZES[0];
      var medium = puller.size >= TUG_SIZES[1];
      ctx.save();
      ctx.strokeStyle = big ? '#FFF06A' : medium ? 'rgba(255,240,180,0.7)' : 'rgba(255,240,180,0.35)';
      ctx.lineWidth = big ? 6 : 3;
      ctx.beginPath();
      ctx.arc(q.x, q.y, (puller.size * 0.72 + 10) * scale(arena), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      text(arena, big ? 'BIG x3' : medium ? 'x2' : 'x1', q.x, q.y + (puller.size * 0.9 + 10) * scale(arena), big ? 13 : 11, big ? '#FFF06A' : '#FFF8E6');
    });
    var f2 = arena.partyField();
    text(arena, 'TAP THE BIGGEST ELEMENT', (f2.x0 + f2.x1) / 2, f2.y0 + 16, 15, '#FFF1B8');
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
      if (b.kind === 'decoy') {
        ctx.save();
        ctx.fillStyle = '#8B6B4A';
        ctx.strokeStyle = '#4A3424';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(q.x, q.y, s * 0.55, s * 0.38, -0.18, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(q.x - s * 0.15, q.y - s * 0.1);
        ctx.quadraticCurveTo(q.x - s * 0.8, q.y - s * 0.9, q.x - s * 0.95, q.y - s * 0.05);
        ctx.quadraticCurveTo(q.x - s * 0.6, q.y + s * 0.2, q.x - s * 0.15, q.y + s * 0.08);
        ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(q.x + s * 0.15, q.y - s * 0.1);
        ctx.quadraticCurveTo(q.x + s * 0.8, q.y - s * 0.9, q.x + s * 0.95, q.y - s * 0.05);
        ctx.quadraticCurveTo(q.x + s * 0.6, q.y + s * 0.2, q.x + s * 0.15, q.y + s * 0.08);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#3B2A20';
        ctx.beginPath(); ctx.arc(q.x + s * 0.3, q.y - s * 0.12, s * 0.08, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFC04A';
        ctx.beginPath();
        ctx.moveTo(q.x + s * 0.5, q.y); ctx.lineTo(q.x + s * 0.8, q.y + s * 0.08); ctx.lineTo(q.x + s * 0.5, q.y + s * 0.16);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        text(arena, 'BIRD', q.x, q.y - s * 1.3, 10, '#FFD0C0');
        return;
      }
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
    text(arena, 'POP ' + p.popped + ' / ' + p.total + ' · COMBO x' + (1 + Math.floor(p.combo / 5)), (f.x0 + f.x1) / 2, f.y0 + 14, 15, '#FFF1B8');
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
    var builtNow = p.planks.filter(Boolean).length;
    text(arena, p.crossing ? 'KEEP REPAIRING!' : 'TAP THE GAPS · ' + builtNow + ' / ' + p.slots, (f.x0 + f.x1) / 2, f.y0 + 12, 15, '#FFF1B8');
    if (p.crossing && builtNow < p.slots) text(arena, 'GAP! TAP A MISSING PLANK', (f.x0 + f.x1) / 2, f.y0 + 36, 13, '#FFD0C0');
    text(arena, Math.ceil(p.timeLeft) + 's', (f.x0 + f.x1) / 2, f.y1 - 10, 12, '#FFF8E6');
  }

  function drawGatekeeper(arena, state) {
    var p = state.party;
    var ctx = arena.ctx;
    var f = arena.partyField();
    var promptPoint = point(arena, 0.5, 0.22);
    var timeFrac = clamp(p.timer / (p.timerFull || p.timerMax || 1), 0, 1);
    var ring = 43 * scale(arena);
    ctx.save();
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,248,220,0.38)';
    ctx.beginPath(); ctx.arc(promptPoint.x, promptPoint.y, ring, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = timeFrac > 0.5 ? '#7FD35B' : timeFrac > 0.25 ? '#FFC84A' : '#FF7A5A';
    ctx.beginPath();
    ctx.arc(promptPoint.x, promptPoint.y, ring, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * timeFrac);
    ctx.stroke();
    ctx.restore();
    pal(arena, 0.5, 0.22, 27, 'chonk', p.prompt, true);
    text(arena, el(p.prompt).emoji + ' ' + el(p.prompt).name.toUpperCase(), promptPoint.x, promptPoint.y - 58 * scale(arena), 13, el(p.prompt).light);

    var chainStep = p.hitFlash > 0 && p.streak > 0 && p.streak % 3 === 0 ? 3 : p.streak % 3;
    var pipY = point(arena, 0.5, 0.335).y;
    for (var ci = 0; ci < 3; ci++) {
      ctx.save();
      ctx.fillStyle = ci < chainStep ? '#FFD86A' : 'rgba(255,248,220,0.34)';
      ctx.strokeStyle = 'rgba(80,60,40,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(promptPoint.x + (ci - 1) * 17, pipY, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    var compact = arena.w < 620;
    var gw = compact ? clamp(arena.w * 0.22, 80, 94) : clamp(arena.w * 0.22, 84, 104);
    var gh = Math.round(gw * (compact ? 1.12 : 1.24));
    p.gates.forEach(function (g) {
      var q = point(arena, g.x, g.y);
      var e = el(g.lock);
      var flash = p.hitGate === g.id && p.hitFlash > 0;
      var open = flash && p.hitRight === true;
      var bad = flash && p.hitRight === false;
      var reveal = p.revealGate === g.id && !open;
      ctx.save();
      if (reveal) {
        ctx.strokeStyle = '#7FD35B';
        ctx.lineWidth = 4;
        ctx.setLineDash([7, 6]);
        arena.roundRect(q.x - gw / 2 - 7, q.y - gh / 2 - 7, gw + 14, gh + 14, 18); ctx.stroke();
        ctx.setLineDash([]);
      }
      if (open || bad) {
        ctx.shadowColor = open ? 'rgba(93,192,85,0.65)' : 'rgba(192,92,64,0.55)';
        ctx.shadowBlur = 22;
      }
      ctx.fillStyle = open ? 'rgba(233,250,221,0.98)' : bad ? 'rgba(255,235,226,0.98)' : 'rgba(255,250,235,0.94)';
      ctx.strokeStyle = open ? '#4E9B45' : bad ? '#C05C40' : reveal ? '#6FA95E' : '#7C5B32';
      ctx.lineWidth = open || bad ? 5 : 4;
      arena.roundRect(q.x - gw / 2, q.y - gh / 2, gw, gh, 14); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.arc(q.x, q.y - gh * 0.19, gw * 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      if (flash || reveal) {
        var good = open || reveal;
        ctx.save();
        ctx.fillStyle = good ? '#4E9B45' : '#C05C40';
        ctx.beginPath(); ctx.arc(q.x + gw / 2 - 13, q.y - gh / 2 + 13, 11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFFDF4';
        ctx.font = '900 13px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(good ? '✓' : '✕', q.x + gw / 2 - 13, q.y - gh / 2 + 13);
        ctx.restore();
      }
      text(arena, e.emoji + ' ' + e.name.toUpperCase(), q.x, q.y + gh * (compact ? 0.20 : 0.14), 16, '#5C452A');
      if (!compact) {
        var pillW = gw * 0.84;
        var pillH = Math.max(16, Math.round(gh * 0.17));
        var pillY = q.y + gh * 0.28;
        ctx.save();
        ctx.fillStyle = open ? 'rgba(78,155,69,0.16)' : bad ? 'rgba(192,92,64,0.12)' : 'rgba(124,91,50,0.09)';
        arena.roundRect(q.x - pillW / 2, pillY, pillW, pillH, pillH / 2); ctx.fill();
        ctx.restore();
        text(arena, 'BEATS ' + el(LW.ELEMENT_BEATS[g.lock]).name.toUpperCase(), q.x, pillY + pillH / 2, 8, open ? '#3F7B38' : bad ? '#A34C35' : '#6A5435');
      }
    });
    text(arena, 'TAP THE ELEMENT THAT BEATS IT', point(arena, 0.5, 0.5).x, f.y0 + 12, 14, '#FFF1B8');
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
