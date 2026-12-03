// The script injected into the hidden YouTube page. Once a second (and whenever the app asks) it:
//  1. plays or pauses as the app wants (window.__ff, kept in Rust and re-applied on every page load),
//  2. keeps the SOUND on: YouTube mutes itself again after an ad, the next playlist item or an
//     autoplay fallback, so the player's own un-mute and volume calls are used, not just video.volume
//     (it also reacts at once to the video's own volumechange/play events),
//  3. MEASURES REAL PROGRESS instead of trusting states: a video that should be playing but whose position
//     does not move is "stalled", reported as "loading" (never as "playing"), and put through a
//     recovery ladder: nudge (4 s) -> re-seek the same spot (9 s) -> reload the page and come back to the
//     same place (16 s). The app (Rust) is the last rung: it re-creates the whole window after 30 s,
//  4. looks after the small things that silently stop music: the end of a single video (it loops), the
//     "Continue watching?" dialog, going offline and back, a hidden page that becomes visible again,
//  5. reports back through the URL fragment: state, title, position, length, silent, and diagnostics.
// Numbers only travel from the app to the page; the page's report is parsed and bounded in Rust.
(function () {
  if (window.top !== window || window.__ff) return;
  window.__ff = { paused: false, volume: 40 };
  var ticks = 0, clicks = 0, mutedTicks = 0;
  // Set by the video's own events when something muted it between two ticks; the next tick counts it.
  var mutedSinceTick = false, fixing = false, watched = null;

  // Progress watchdog. `lastPos`/`lastMove`: the position last seen and when it last moved.
  // `level`: the highest recovery rung already used for the current stall. `seekTarget`: where the user
  // asked to jump to, until the video has really arrived there.
  var lastPos = -1, lastMove = Date.now(), level = 0, lastReload = 0, seekTarget = null, seekAt = 0;
  var STALL_REPORT_MS = 3000, NUDGE_MS = 4000, KICK_MS = 9000, RELOAD_MS = 16000, RELOAD_GAP_MS = 45000;
  var lastSoftUnmute = 0, lastQuality = 0, lastPrompt = 0;
  // Ads. While one is showing, the <video> is the ad: its position is not the music's, a seek or a reload
  // would only fetch another ad (a reload loop was seen in the log: ad, stall, reload, new ad ...), and the
  // music's own place must survive. So during an ad: only nudge playback, never seek or reload, and keep
  // the last place of the real video in `contentPos` for a reload or a restart after the ad.
  var AD_GIVE_UP_MS = 240000, contentPos = 0;

  function title() {
    var t = (document.title || '').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/, '');
    return t.slice(0, 160);
  }
  function whole(x) { return typeof x === 'number' && isFinite(x) && x >= 0 ? Math.floor(x) : null; }
  function playerEl() { return document.getElementById('movie_player'); }

  /** For the player log: buffer ahead of the playhead (whole seconds, -1 = playhead outside every
   *  buffered range), ready state, network state, page visibility, seeking, recovery rung. */
  function diag(v) {
    var ahead = -1;
    try {
      var b = v.buffered, t = v.currentTime;
      for (var i = 0; i < b.length; i++) {
        if (t >= b.start(i) - 0.1 && t <= b.end(i) + 0.1) { ahead = Math.max(0, Math.floor(b.end(i) - t)); break; }
      }
      if (ahead < 0 && b.length === 0) ahead = 0;
    } catch (e) {}
    return ahead + '.' + (v.readyState | 0) + '.' + (v.networkState | 0) + '.' + (document.visibilityState === 'visible' ? 'v' : 'h') + '.' + (v.seeking ? 1 : 0) + '.' + level;
  }

  /** For the player log (`&dx=`): why a buffered video is not advancing. Paused (1/0), playback rate in
   *  percent, whether the document has focus (1/0), muted (1/0), and whether the video is in the viewport (1/0). */
  function diagMore(v) {
    var paused = v.paused ? 1 : 0, rate = '?', focus = '?', muted = v.muted ? 1 : 0, inView = '?';
    try { rate = Math.round((v.playbackRate || 0) * 100); } catch (e) {}
    try { focus = document.hasFocus && document.hasFocus() ? 1 : 0; } catch (e) {}
    try {
      if (v.getBoundingClientRect) {
        var r = v.getBoundingClientRect();
        inView = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 ? 1 : 0;
      }
    } catch (e) {}
    return paused + '.' + rate + '.' + focus + '.' + muted + '.' + inView;
  }

  /** For the player log: quality, YouTube's player state (-1 unstarted, 0 ended, 1 playing, 2 paused,
   *  3 buffering, 5 cued), whether an ad is showing, and the player's size in points. */
  function diagPlayer() {
    var p = playerEl(), q = '?', st = '?', ad = 0, sz = '?';
    try { if (p && typeof p.getPlaybackQuality === 'function') q = p.getPlaybackQuality(); } catch (e) {}
    try { if (p && typeof p.getPlayerState === 'function') st = p.getPlayerState(); } catch (e) {}
    try { if (p && p.classList && p.classList.contains('ad-showing')) ad = 1; } catch (e) {}
    try { if (p && p.getBoundingClientRect) { var r = p.getBoundingClientRect(); sz = Math.round(r.width) + 'x' + Math.round(r.height); } } catch (e) {}
    return q + '.' + st + '.' + ad + '.' + sz;
  }

  function adShowing() {
    try { var p = playerEl(); return !!(p && p.classList && p.classList.contains('ad-showing')); } catch (e) { return false; }
  }

  function report(state, v, silent) {
    var want = '#ff-' + state + '&t=' + encodeURIComponent(title());
    if (v) {
      var pos = whole(v.currentTime), len = whole(v.duration);
      if (pos !== null) want += '&p=' + pos;
      // A live stream has an infinite length: no length, so the app shows "Live" instead of a bar.
      if (len !== null && len > 0 && len < 172800) want += '&d=' + len;
    }
    if (silent) want += '&m=1';
    if (adShowing()) want += '&a=1';
    if (v) want += '&dq=' + diagPlayer() + '&dg=' + diag(v) + '&dx=' + diagMore(v);
    if (location.hash !== want) {
      try { history.replaceState(history.state, '', location.pathname + location.search + want); } catch (e) {}
    }
  }

  /** The video is never seen (the sound is what matters), so ask YouTube for its lowest picture quality:
   *  far less data and CPU. Only when it is not already that, and not more than every 30 s: changing the
   *  quality mid-stream makes the player drop what it buffered. */
  function keepLowQuality() {
    var now = Date.now();
    if (now - lastQuality < 30000) return;
    var player = playerEl();
    if (!player) return;
    try {
      var q = typeof player.getPlaybackQuality === 'function' ? player.getPlaybackQuality() : null;
      if (q === 'tiny') return;
      lastQuality = now;
      if (typeof player.setPlaybackQualityRange === 'function') player.setPlaybackQualityRange('tiny', 'tiny');
      if (typeof player.setPlaybackQuality === 'function') player.setPlaybackQuality('tiny');
    } catch (e) {}
  }

  /** Un-mutes and sets the volume. Returns true when the video itself had been muted (or zeroed) since the last tick.
   *  YouTube's own "muted" flag can stay set because of hidden helper elements: it is cleared only now and
   *  then (re-clearing it every tick made YouTube re-mute them, in a loop), and the volume is only set
   *  when it differs, so the player's own volume curve is not fought tick after tick. */
  function keepSoundOn(v) {
    var vol = Math.min(100, Math.max(0, window.__ff.volume));
    var want = vol / 100;
    var player = playerEl();
    var wasMuted = false;
    try {
      if (vol > 0) {
        var hardMuted = !!v.muted || v.volume === 0;
        var ytMuted = !!(player && typeof player.isMuted === 'function' && player.isMuted());
        wasMuted = hardMuted;
        if (player) {
          var now = Date.now();
          if ((hardMuted || (ytMuted && now - lastSoftUnmute > 5000)) && typeof player.unMute === 'function') {
            player.unMute();
            lastSoftUnmute = now;
          }
          var cur = typeof player.getVolume === 'function' ? player.getVolume() : null;
          if (typeof player.setVolume === 'function' && cur !== vol) player.setVolume(vol);
          // Only touch what is wrong: every assignment, even to the same value, makes WebKit
          // re-evaluate the audio session (thousands of times an hour in the log).
          if (v.muted) v.muted = false;
          if (v.volume === 0 || (cur === null && Math.abs(v.volume - want) > 0.001)) v.volume = want;
        } else {
          if (v.muted) v.muted = false;
          if (Math.abs(v.volume - want) > 0.001) v.volume = want;
        }
      } else {
        if (player && typeof player.mute === 'function' && !(typeof player.isMuted === 'function' && player.isMuted())) player.mute();
        if (Math.abs(v.volume - want) > 0.001) v.volume = want;
      }
    } catch (e) {}
    return wasMuted;
  }

  /** Pause/resume through YouTube's own player when it has one, so its state (and its mute memory)
   *  stays in step with the video; the raw video element otherwise. */
  function pauseIt(v) {
    var player = playerEl();
    try {
      if (player && typeof player.pauseVideo === 'function') { player.pauseVideo(); if (!v.paused) v.pause(); return; }
    } catch (e) {}
    v.pause();
  }
  function playIt(v) {
    var player = playerEl();
    try {
      if (player && typeof player.playVideo === 'function') player.playVideo();
    } catch (e) {}
    if (v.paused) {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }
  }

  /** Jump to `to` seconds: through YouTube's player when it has one, the video element otherwise. */
  function jump(v, to) {
    var player = playerEl();
    try {
      if (player && typeof player.seekTo === 'function') player.seekTo(to, true);
      else v.currentTime = to;
    } catch (e) {}
  }

  /** Reacts at once when the player mutes or zeroes the sound: no waiting for the next tick, which
   *  WebKit may delay a lot in this window. */
  function onSoundEvent() {
    if (fixing || window.__ff.paused || window.__ff.volume <= 0) return;
    var v = watched;
    if (!v) return;
    if (v.muted || v.volume === 0) {
      fixing = true;
      try { if (keepSoundOn(v)) mutedSinceTick = true; } finally { fixing = false; }
    }
  }

  /** YouTube may swap the <video> element (next item, ad), so listeners follow the current one. */
  function watch(v) {
    if (watched === v) return;
    watched = v;
    ['volumechange', 'play', 'playing', 'loadeddata', 'emptied'].forEach(function (ev) {
      try { v.addEventListener(ev, onSoundEvent); } catch (e) {}
    });
  }

  /** "Continue watching?" / "Are you still there?": YouTube pauses long sessions until someone answers. */
  function dismissPrompts() {
    var now = Date.now();
    if (now - lastPrompt < 5000) return;
    lastPrompt = now;
    try {
      var b = document.querySelector('yt-confirm-dialog-renderer #confirm-button button, yt-confirm-dialog-renderer #confirm-button, ytmusic-you-there-renderer #button button');
      if (b && typeof b.click === 'function') b.click();
    } catch (e) {}
  }

  /** The end of a single video (no playlist to move on to): start it again. Music for focusing never "ends". */
  function loopIfEnded(v) {
    if (!v.ended) return false;
    var list = null;
    try { var p = playerEl(); list = p && typeof p.getPlaylist === 'function' ? p.getPlaylist() : null; } catch (e) {}
    if (list && list.length > 1) return false; // YouTube moves to the next item itself
    jump(v, 0);
    playIt(v);
    lastMove = Date.now();
    level = 0;
    return true;
  }

  function reloadAt(pos) {
    var now = Date.now();
    if (now - lastReload < RELOAD_GAP_MS) return;
    lastReload = now;
    try { sessionStorage.setItem('ffpos', String(Math.max(0, Math.floor(pos)))); } catch (e) {}
    try { location.reload(); } catch (e) {}
  }

  /** After a reload: go back to where the video was. Only once the video has really been playing for a
   *  moment: a seek made while YouTube is still setting up is undone when it then starts from 0 (seen in
   *  the log: after a reload the position was 0, not where it had been). */
  var startedAt = 0;
  function restorePosition(v, now) {
    if (adShowing()) return; // the ad is not the video: wait for the real one before going back
    if (!startedAt && v.readyState >= 3 && !v.paused && v.currentTime > 0.3) startedAt = now;
    if (!startedAt || now - startedAt < 1500) return;
    var saved = null;
    try { saved = sessionStorage.getItem('ffpos'); } catch (e) {}
    if (saved === null) return;
    try { sessionStorage.removeItem('ffpos'); } catch (e) {}
    var s = parseInt(saved, 10);
    if (isFinite(s) && s > 0) window.__ff.seek(s);
  }

  /** How long the video should have been playing without its position moving (ms); 0 while it moves.
   *  Seeking counts too: a seek that never arrives is the worst kind of silent failure. */
  function stalledFor(v, now) {
    var pos = typeof v.currentTime === 'number' ? v.currentTime : 0;
    // The element reports the target as its position the moment a seek starts, so "arrived" means: not
    // seeking any more and played on for a second past it (or, failing that, a minute has passed).
    if (seekTarget !== null && ((!v.seeking && pos >= seekTarget + 1 && pos < seekTarget + 30) || now - seekAt > 60000)) seekTarget = null;
    if (Math.abs(pos - lastPos) >= 0.2) {
      lastPos = pos;
      lastMove = now;
      level = 0;
      return 0;
    }
    return now - lastMove;
  }

  /** The recovery ladder: each rung is used once per stall, the next only if the stall goes on. */
  function recover(v, stalled) {
    if (adShowing()) {
      // Never seek or reload an ad (see `AD_GIVE_UP_MS`); push playback once, and give up only after minutes.
      if (stalled < AD_GIVE_UP_MS) {
        if (stalled >= NUDGE_MS && level < 1) { level = 1; playIt(v); }
        return;
      }
      if (level < 3) { level = 3; reloadAt(contentPos); }
      return;
    }
    var at = seekTarget !== null ? seekTarget : (typeof v.currentTime === 'number' ? v.currentTime : 0);
    if (stalled >= RELOAD_MS && level < 3) { level = 3; reloadAt(at); return; }
    if (stalled >= KICK_MS && level < 2) { level = 2; jump(v, at); playIt(v); return; }
    if (stalled >= NUDGE_MS && level < 1) {
      level = 1;
      if (seekTarget !== null) jump(v, seekTarget);
      playIt(v);
    }
  }

  /** `counted` is true for the page's own timer only: the app's extra calls must not shorten the 30 s wait. */
  function tick(counted) {
    var v = document.querySelector('video');
    if (!v) { if (counted) ticks++; report(ticks > 30 ? 'error' : 'loading', null, false); return; }
    ticks = 0;
    var now = Date.now();
    watch(v);
    restorePosition(v, now);
    keepLowQuality();
    dismissPrompts();
    var wasMuted = keepSoundOn(v) || mutedSinceTick;
    mutedSinceTick = false;
    mutedTicks = wasMuted ? mutedTicks + 1 : 0;
    // Muted again and again in spite of un-muting: say so, instead of pretending to play.
    var silent = mutedTicks >= 2;
    if (window.__ff.paused) {
      if (!v.paused) pauseIt(v);
      lastMove = now;
      lastPos = typeof v.currentTime === 'number' ? v.currentTime : lastPos;
      level = 0;
      report('paused', v, false);
      return;
    }
    // Offline: nothing can load. Say "loading" and wait; do not burn the recovery ladder on it.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      lastMove = now;
      report('loading', v, false);
      return;
    }
    if (loopIfEnded(v)) { report('loading', v, false); return; }
    if (v.paused) {
      playIt(v);
      keepSoundOn(v); // starting playback is when YouTube re-applies a muted state
      if (++clicks % 4 === 0) {
        var b = document.querySelector('.ytp-large-play-button, .ytp-play-button');
        if (b && v.paused) b.click();
      }
    } else {
      clicks = 0;
    }
    var stalled = stalledFor(v, now);
    if (!adShowing() && typeof v.currentTime === 'number' && v.currentTime > 0) contentPos = v.currentTime;
    if (stalled > 0) recover(v, stalled);
    // Only "playing" while the position really moves; a frozen or seeking video is "loading".
    var moving = !v.paused && stalled < STALL_REPORT_MS && !(v.seeking && stalled > 0);
    report(moving ? 'playing' : 'loading', v, moving ? silent : false);
  }

  /** Jumps to `s` seconds (a whole number from the app). The jump is remembered until the video arrives
   *  there, so a seek that stalls can be repeated or survive a reload. */
  window.__ff.seek = function (s) {
    var v = document.querySelector('video');
    if (!v || typeof s !== 'number' || !isFinite(s) || s < 0) return;
    // During an ad the <video> is the ad: a jump would seek the ad (it bounces back) and be remembered
    // as the music's place. The app hides the bar then; this is the guard if a stale click gets through.
    if (adShowing()) return;
    var len = v.duration;
    var to = isFinite(len) && len > 0 ? Math.min(s, Math.max(0, len - 1)) : s;
    seekTarget = to;
    seekAt = Date.now();
    lastPos = -1;
    lastMove = Date.now();
    level = 0;
    jump(v, to);
    tick(false);
  };

  // Coming back from "hidden" (a covered window, a Space change) WebKit leaves the video paused,
  // and coming back online leaves the player waiting: start again at once, not at the next tick.
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { lastMove = Date.now(); level = 0; tick(false); }
    });
  } catch (e) {}
  try {
    window.addEventListener('online', function () { lastMove = Date.now(); level = 0; tick(false); });
  } catch (e) {}
  // The app also calls this once a second from outside (webview eval), which is not throttled.
  window.__ff.tick = function () { tick(false); };
  setInterval(function () { tick(true); }, 1000);
})();
