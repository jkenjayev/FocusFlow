// The script injected into the hidden YouTube page. It does three things once a second:
//  1. plays or pauses as the app wants (window.__ff, kept in Rust and re-applied on every page load),
//  2. keeps the SOUND on: YouTube mutes itself again after an ad, the next playlist item or an
//     autoplay fallback, so the player's own un-mute and volume calls are used, not just video.volume,
//  3. reports back through the URL fragment: state, title, position, length, and whether it is silent.
// Numbers only travel from the app to the page; the page's report is parsed and bounded in Rust.
(function () {
  if (window.top !== window || window.__ff) return;
  window.__ff = { paused: false, volume: 40 };
  var ticks = 0, clicks = 0, mutedTicks = 0;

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

  /** Un-mutes and sets the volume. Returns true when something had muted the sound since the last tick. */
  function keepSoundOn(v) {
    var vol = Math.min(100, Math.max(0, window.__ff.volume));
    var want = vol / 100;
    var player = document.getElementById('movie_player');
    var wasMuted = false;
    try {
      if (vol > 0) {
        wasMuted = !!v.muted || (v.volume === 0) || !!(player && typeof player.isMuted === 'function' && player.isMuted());
        if (player) {
          if (wasMuted && typeof player.unMute === 'function') player.unMute();
          if (typeof player.setVolume === 'function') player.setVolume(vol);
        }
        v.muted = false;
      } else if (player && typeof player.mute === 'function') {
        player.mute();
      }
      v.volume = want;
    } catch (e) {}
    return wasMuted;
  }

  setInterval(function () {
    var v = document.querySelector('video');
    if (!v) { ticks++; report(ticks > 30 ? 'error' : 'loading', null, false); return; }
    ticks = 0;
    var wasMuted = keepSoundOn(v);
    mutedTicks = wasMuted ? mutedTicks + 1 : 0;
    // Muted again and again in spite of un-muting: say so, instead of pretending to play.
    var silent = mutedTicks >= 2;
    if (window.__ff.paused) {
      if (!v.paused) v.pause();
      report('paused', v, false);
      return;
    }
    if (v.paused) {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
      if (++clicks % 4 === 0) {
        var b = document.querySelector('.ytp-large-play-button, .ytp-play-button');
        if (b && v.paused) b.click();
      }
      report('loading', v, false);
    } else {
      clicks = 0;
      report('playing', v, silent);
    }
  }, 1000);
})();
