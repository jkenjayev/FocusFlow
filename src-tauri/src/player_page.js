// The script injected into the hidden YouTube page. It does three things once a second:
//  1. plays or pauses as the app wants (window.__ff, kept in Rust and re-applied on every page load),
//  2. keeps the SOUND on: YouTube mutes itself again after an ad, the next playlist item or an
//     autoplay fallback, so the player's own un-mute and volume calls are used, not just video.volume,
//     (also reacting at once to the video's own volumechange/play events, and when the app calls tick()),
//  3. reports back through the URL fragment: state, title, position, length, and whether it is silent.
// Numbers only travel from the app to the page; the page's report is parsed and bounded in Rust.
(function () {
  if (window.top !== window || window.__ff) return;
  window.__ff = { paused: false, volume: 40 };
  var ticks = 0, clicks = 0, mutedTicks = 0;
  // Set by the video's own events when something muted it between two ticks; the next tick counts it.
  var mutedSinceTick = false, fixing = false, watched = null;

  function title() {
    var t = (document.title || '').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/, '');
    return t.slice(0, 160);
  }
  function whole(x) { return typeof x === 'number' && isFinite(x) && x >= 0 ? Math.floor(x) : null; }

  function report(state, v, silent) {
    var want = '#ff-' + state + '&t=' + encodeURIComponent(title());
    if (v) {
      var pos = whole(v.currentTime), len = whole(v.duration);
      if (pos !== null) want += '&p=' + pos;
      // A live stream has an infinite length: no length, so the app shows "Live" instead of a bar.
      if (len !== null && len > 0 && len < 172800) want += '&d=' + len;
    }
    if (silent) want += '&m=1';
    if (location.hash !== want) {
      try { history.replaceState(history.state, '', location.pathname + location.search + want); } catch (e) {}
    }
  }

  /** Un-mutes and sets the volume. Returns true when the video itself had been muted (or zeroed) since the last tick.
   *  YouTube's own "muted" flag can stay set because of hidden helper elements: it is cleared only now and
   *  then (re-clearing it every tick made YouTube re-mute them, in a loop), and the volume is only set
   *  when it differs, so the player's own volume curve is not fought tick after tick. */
  var lastSoftUnmute = 0;
  function keepSoundOn(v) {
    var vol = Math.min(100, Math.max(0, window.__ff.volume));
    var want = vol / 100;
    var player = document.getElementById('movie_player');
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
          v.muted = false;
          if (cur === null || v.volume === 0) v.volume = want;
        } else {
          v.muted = false;
          v.volume = want;
        }
      } else {
        if (player && typeof player.mute === 'function') player.mute();
        v.volume = want;
      }
    } catch (e) {}
    return wasMuted;
  }

  /** Pause/resume through YouTube's own player when it has one, so its state (and its mute memory)
   *  stays in step with the video; the raw video element otherwise. */
  function pauseIt(v) {
    var player = document.getElementById('movie_player');
    try {
      if (player && typeof player.pauseVideo === 'function') { player.pauseVideo(); if (!v.paused) v.pause(); return; }
    } catch (e) {}
    v.pause();
  }
  function playIt(v) {
    var player = document.getElementById('movie_player');
    try {
      if (player && typeof player.playVideo === 'function') player.playVideo();
    } catch (e) {}
    if (v.paused) {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }
  }

  /** Reacts at once when the player mutes or zeroes the sound: no waiting for the next tick, which
   *  WebKit may delay a lot in this tiny off-screen window. */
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

  /** `counted` is true for the page's own timer only: the app's extra calls must not shorten the 30 s wait. */
  function tick(counted) {
    var v = document.querySelector('video');
    if (!v) { if (counted) ticks++; report(ticks > 30 ? 'error' : 'loading', null, false); return; }
    ticks = 0;
    watch(v);
    var wasMuted = keepSoundOn(v) || mutedSinceTick;
    mutedSinceTick = false;
    mutedTicks = wasMuted ? mutedTicks + 1 : 0;
    // Muted again and again in spite of un-muting: say so, instead of pretending to play.
    var silent = mutedTicks >= 2;
    if (window.__ff.paused) {
      if (!v.paused) pauseIt(v);
      report('paused', v, false);
      return;
    }
    if (v.paused) {
      playIt(v);
      keepSoundOn(v); // starting playback is when YouTube re-applies a muted state
      if (++clicks % 4 === 0) {
        var b = document.querySelector('.ytp-large-play-button, .ytp-play-button');
        if (b && v.paused) b.click();
      }
      report('loading', v, false);
    } else {
      clicks = 0;
      report('playing', v, silent);
    }
  }
  /** Jumps to `s` seconds (a whole number from the app), through YouTube's player when it has one. */
  window.__ff.seek = function (s) {
    var v = document.querySelector('video');
    if (!v || typeof s !== 'number' || !isFinite(s) || s < 0) return;
    var len = v.duration;
    var to = isFinite(len) && len > 0 ? Math.min(s, Math.max(0, len - 1)) : s;
    var player = document.getElementById('movie_player');
    try {
      if (player && typeof player.seekTo === 'function') player.seekTo(to, true);
      else v.currentTime = to;
    } catch (e) {}
    tick(false);
  };
  // The app also calls this once a second from outside (webview eval), which is not throttled.
  window.__ff.tick = function () { tick(false); };
  setInterval(function () { tick(true); }, 1000);
})();
