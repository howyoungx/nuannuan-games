/* 暖暖小游戏屋 · 共享背景音乐
 * 用法：<script src="bgm.js" data-mood="happy|calm"></script>
 * - 浏览器不允许自动播放：第一次点击/触摸后开始播放
 * - 同一心情的曲目轮流播放，切歌时交叉淡入淡出（避免曲尾突然截断）
 * - 静音状态存进 localStorage，所有游戏共用
 * - window.BGM.setMuted(bool) / BGM.toggle() / BGM.isMuted() 供游戏自己的静音按钮调用
 */
(function () {
  var script = document.currentScript;
  var mood = (script && script.getAttribute('data-mood')) || 'happy';
  var LISTS = {
    happy: ['bgm/happy-1.mp3', 'bgm/happy-2.mp3'],
    calm: ['bgm/calm-1.mp3', 'bgm/calm-2.mp3']
  };
  var list = LISTS[mood] || LISTS.happy;
  var VOL = 0.32;          // 压低一点，不盖过音效
  var FADE = 2.5;          // 秒
  var KEY = 'nuannuan-muted';

  var muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}

  var idx = Math.floor(Math.random() * list.length);
  var players = [new Audio(), new Audio()];
  var cur = 0, started = false, fading = false;
  players.forEach(function (a) { a.preload = 'auto'; a.volume = 0; a._v = 0; });

  // iOS Safari 忽略 audio.volume，所以在 http(s) 下改用 Web Audio 的 GainNode 控制音量。
  // file:// 打开时 Chrome 会把跨源媒体静音，因此那时退回 audio.volume。
  var ctx = null;
  function setupGraph() {
    if (ctx || !/^https?:$/.test(location.protocol)) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      players.forEach(function (a) {
        var g = ctx.createGain(); g.gain.value = 0;
        ctx.createMediaElementSource(a).connect(g); g.connect(ctx.destination);
        a._gain = g; a.volume = 1;
      });
    } catch (e) { ctx = null; }
  }
  function getVol(a) { return a._v; }
  function setVol(a, v) {
    a._v = v;
    if (a._gain) a._gain.gain.value = v; else a.volume = v;
  }

  function target() { return muted ? 0 : VOL; }

  function ramp(a, to, sec, done) {
    var from = getVol(a), steps = Math.max(1, Math.round(sec * 30)), i = 0;
    clearInterval(a._ramp);
    a._ramp = setInterval(function () {
      i++;
      setVol(a, Math.min(1, Math.max(0, from + (to - from) * (i / steps))));
      if (i >= steps) { clearInterval(a._ramp); if (done) done(); }
    }, 1000 / 30);
  }

  function playOn(a, src) {
    a.src = src;
    a.currentTime = 0;
    setVol(a, 0);
    var p = a.play();
    if (p && p.catch) p.catch(function () { started = false; });
    ramp(a, target(), FADE);
  }

  function next() {
    if (fading) return;
    fading = true;
    var old = players[cur];
    cur = 1 - cur;
    idx = (idx + 1) % list.length;
    playOn(players[cur], list[idx]);
    ramp(old, 0, FADE, function () { old.pause(); fading = false; });
  }

  players.forEach(function (a, i) {
    a.addEventListener('timeupdate', function () {
      if (i !== cur || !a.duration) return;
      if (a.duration - a.currentTime < FADE + 0.3) next();
    });
    a.addEventListener('ended', function () { if (i === cur) next(); });
  });

  // iPhone：让声音在静音拨片打开时也能播放（游戏里有自己的 🔇 按钮）
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}

  function wake() {
    // iOS 上 AudioContext 可能是 suspended / interrupted（来电、锁屏后），每次手势都尝试恢复
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') { var r = ctx.resume(); if (r && r.catch) r.catch(function () {}); }
    var a = players[cur];
    if (started && a.paused && !document.hidden && !fading) { var p = a.play(); if (p && p.catch) p.catch(function () {}); }
  }
  function start() {
    if (started) { wake(); return; }
    started = true;
    setupGraph();
    wake();
    playOn(players[cur], list[idx]);
  }
  // iOS Safari / Chrome 只认 touchend / pointerup / click / keydown 为可播放手势（按下那一刻不算）
  ['touchend', 'pointerup', 'keydown', 'click'].forEach(function (ev) {
    window.addEventListener(ev, start, { capture: true, passive: true });
  });

  // 切到后台时暂停，回来继续
  document.addEventListener('visibilitychange', function () {
    var a = players[cur];
    if (!started) return;
    if (document.hidden) a.pause();
    else wake();
  });
  // iOS 从后台返回（bfcache）时也恢复
  window.addEventListener('pageshow', function (e) { if (e.persisted && started) wake(); });

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) {}
    ramp(players[cur], target(), 0.4);
  }

  window.BGM = {
    setMuted: setMuted,
    toggle: function () { setMuted(!muted); return muted; },
    isMuted: function () { return muted; },
    // 调试用：当前播放状态
    state: function () { var a = players[cur]; return { src: a.currentSrc, paused: a.paused, time: a.currentTime, vol: a._v, webaudio: !!a._gain }; }
  };
})();
