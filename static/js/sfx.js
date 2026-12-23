// Soundeffekte: per Web Audio API synthetisiert (keine Downloads), plus die
// vorhandenen Dateien in /static/sounds für die vom Server ausgelösten Sounds.
//
//   window.sfx.play(name)       Sound abspielen (unbekannte Namen werden ignoriert)
//   window.sfx.setVolume(0-100) Master-Lautstärke (0 = stumm)
//   window.sfx.stop(name)       laufenden Datei-Sound stoppen (z.B. round_end_tick)
//   window.sfx.notify(type)     Sound zu showNotification(type)
//   window.sfx.names            Liste aller Namen
//
// Wirft nie: ohne Web Audio passiert einfach nichts.
(function () {
    'use strict';

    var AudioCtx = window.AudioContext || window.webkitAudioContext;

    var ctx = null;
    var master = null;   // Master-Lautstärke
    var bus = null;      // Kompressor gegen Übersteuern
    var reverb = null;   // dezenter Hall für Glocken/Fanfaren
    var noiseBuffer = null;

    function readStoredVolume() {
        var v = NaN;
        try { v = parseInt(localStorage.getItem('volume'), 10); } catch (e) { /* ignorieren */ }
        return Number.isNaN(v) ? 50 : Math.min(100, Math.max(0, v));
    }
    var volume = readStoredVolume();

    // Wahrgenommene Lautstärke ist nicht linear -> leichte Kurve
    function volumeToGain(v) {
        return Math.pow(v / 100, 1.6) * 0.9;
    }

    // ------------------------------------------------------------------
    // AudioContext: erst bei einer Nutzer-Geste erzeugen/entsperren (iOS)
    // ------------------------------------------------------------------
    function ensureContext() {
        if (ctx || !AudioCtx) {
            return ctx;
        }
        try {
            ctx = new AudioCtx({ latencyHint: 'interactive' });
        } catch (e) {
            try { ctx = new AudioCtx(); } catch (e2) { ctx = null; return null; }
        }
        try {
            bus = ctx.createDynamicsCompressor();
            bus.threshold.value = -14;
            bus.knee.value = 12;
            bus.ratio.value = 4;
            bus.attack.value = 0.003;
            bus.release.value = 0.2;

            master = ctx.createGain();
            master.gain.value = volumeToGain(volume);
            bus.connect(master);
            master.connect(ctx.destination);

            // Weißes Rauschen (1s) für Whoosh/Klick-Anteile
            noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            var data = noiseBuffer.getChannelData(0);
            for (var i = 0; i < data.length; i++) {
                data[i] = Math.random() * 2 - 1;
            }

            // Kurzer, generierter Raumhall
            var len = Math.floor(ctx.sampleRate * 1.2);
            var ir = ctx.createBuffer(2, len, ctx.sampleRate);
            for (var ch = 0; ch < 2; ch++) {
                var d = ir.getChannelData(ch);
                for (var j = 0; j < len; j++) {
                    d[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / len, 3.5);
                }
            }
            var conv = ctx.createConvolver();
            conv.buffer = ir;
            reverb = ctx.createGain();
            reverb.gain.value = 0.22;
            reverb.connect(conv);
            conv.connect(bus);
        } catch (e) {
            ctx = null;
        }
        return ctx;
    }

    var unlocked = false;
    var gestureAt = -1e9;
    function unlock() {
        gestureAt = now();
        if (!ensureContext()) {
            return;
        }
        try {
            if (ctx.state !== 'running') {
                var p = ctx.resume();
                if (p && p.catch) { p.catch(function () {}); }
            }
            if (!unlocked) {
                // iOS: ein stiller Puffer innerhalb der Geste entsperrt die Ausgabe
                var src = ctx.createBufferSource();
                src.buffer = ctx.createBuffer(1, 1, 22050);
                src.connect(ctx.destination);
                src.start(0);
                unlocked = true;
                loadFiles();
            }
        } catch (e) { /* ignorieren */ }
        if (ctx.state === 'running') {
            removeUnlockListeners();
        }
    }

    var unlockEvents = ['pointerdown', 'touchend', 'mousedown', 'keydown', 'click'];
    function addUnlockListeners() {
        unlockEvents.forEach(function (ev) {
            document.addEventListener(ev, unlock, { capture: true, passive: true });
        });
    }
    function removeUnlockListeners() {
        unlockEvents.forEach(function (ev) {
            document.removeEventListener(ev, unlock, { capture: true });
        });
    }
    addUnlockListeners();

    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'visible' || !ctx) {
            return;
        }
        try {
            // iOS meldet nach Unterbrechungen auch 'interrupted'
            if (ctx.state !== 'running') {
                var p = ctx.resume();
                if (p && p.catch) { p.catch(function () {}); }
                // Falls das ohne Geste nicht klappt: bei nächster Geste erneut
                addUnlockListeners();
            }
        } catch (e) { /* ignorieren */ }
    });

    // ------------------------------------------------------------------
    // Dateibasierte Sounds (vom Server ausgelöste Ereignisse)
    // ------------------------------------------------------------------
    var FILES = {
        game_start: '/static/sounds/game_start_sfx.wav',
        round_start: '/static/sounds/round_start_sfx.wav',
        round_end_tick: '/static/sounds/round_end_tick.mp3',
        game_finished: '/static/sounds/game_finished.mp3'
    };
    var FILE_GAIN = { game_start: 0.8, round_start: 0.8, round_end_tick: 0.6, game_finished: 0.8 };
    var buffers = {};
    var activeFileSources = {};
    var filesRequested = false;

    function loadFiles() {
        if (filesRequested || !ctx || !window.fetch) {
            return;
        }
        filesRequested = true;
        Object.keys(FILES).forEach(function (name) {
            fetch(FILES[name])
                .then(function (r) { return r.ok ? r.arrayBuffer() : Promise.reject(); })
                .then(function (ab) {
                    // Safari kennt nur die Callback-Variante
                    return new Promise(function (resolve, reject) {
                        var p = ctx.decodeAudioData(ab, resolve, reject);
                        if (p && p.then) { p.then(resolve, reject); }
                    });
                })
                .then(function (buf) { buffers[name] = buf; })
                .catch(function () { /* Synth-Fallback bleibt */ });
        });
    }

    function playFile(name) {
        var buf = buffers[name];
        if (!buf) {
            return false;
        }
        stopFile(name);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var g = ctx.createGain();
        g.gain.value = FILE_GAIN[name] || 0.8;
        src.connect(g);
        g.connect(bus);
        src.onended = function () {
            if (activeFileSources[name] === src) {
                delete activeFileSources[name];
            }
        };
        src.start();
        activeFileSources[name] = src;
        return true;
    }

    function stopFile(name) {
        var src = activeFileSources[name];
        if (src) {
            try { src.stop(); } catch (e) { /* ignorieren */ }
            delete activeFileSources[name];
        }
    }

    // ------------------------------------------------------------------
    // Synth-Bausteine
    // ------------------------------------------------------------------
    // Ton mit weicher Hüllkurve
    function tone(t, freq, dur, o) {
        o = o || {};
        var osc = ctx.createOscillator();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        if (o.to) {
            osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
        }
        if (o.detune) {
            osc.detune.value = o.detune;
        }
        var g = ctx.createGain();
        var peak = o.gain == null ? 0.3 : o.gain;
        var attack = o.attack == null ? 0.005 : o.attack;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g);
        g.connect(bus);
        if (o.wet) {
            var send = ctx.createGain();
            send.gain.value = o.wet;
            g.connect(send);
            send.connect(reverb);
        }
        osc.start(t);
        osc.stop(t + dur + 0.05);
    }

    // Glockenartiger Ton: Grundton + leiser Oberton
    function bell(t, freq, dur, gain, wet) {
        tone(t, freq, dur, { type: 'sine', gain: gain, attack: 0.004, wet: wet == null ? 0.5 : wet });
        tone(t, freq * 2.01, dur * 0.5, { type: 'sine', gain: gain * 0.25, attack: 0.002, wet: wet == null ? 0.5 : wet });
        tone(t, freq, dur * 0.7, { type: 'triangle', gain: gain * 0.15, attack: 0.004 });
    }

    // Gefiltertes Rauschen
    function noise(t, dur, o) {
        o = o || {};
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        var f = ctx.createBiquadFilter();
        f.type = o.filter || 'bandpass';
        f.Q.value = o.q == null ? 1 : o.q;
        f.frequency.setValueAtTime(o.freq || 1000, t);
        if (o.to) {
            f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
        }
        var g = ctx.createGain();
        var peak = o.gain == null ? 0.2 : o.gain;
        var attack = o.attack == null ? 0.003 : o.attack;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f);
        f.connect(g);
        g.connect(bus);
        var offset = Math.random() * 0.5;
        src.start(t, offset, dur + 0.05);
    }

    // Noten (Hz)
    var N = {
        G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46,
        G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760.0
    };

    var SYNTHS = {
        // weicher "Pop"
        card_select: function (t) {
            tone(t, 620, 0.09, { to: 1050, glide: 0.04, gain: 0.22 });
            noise(t, 0.025, { freq: 3500, q: 0.8, gain: 0.05 });
        },
        card_deselect: function (t) {
            tone(t, 900, 0.08, { to: 520, glide: 0.05, gain: 0.16 });
        },
        // Karte gleitet über den Tisch
        card_submit: function (t) {
            noise(t, 0.28, { freq: 500, to: 3200, q: 1.2, gain: 0.22, attack: 0.08 });
            tone(t + 0.04, 180, 0.18, { to: 110, gain: 0.12, attack: 0.01 });
            tone(t + 0.12, N.E5, 0.18, { gain: 0.07, wet: 0.3 });
        },
        // Karte wird umgedreht
        card_flip: function (t) {
            noise(t, 0.07, { filter: 'highpass', freq: 1800, q: 0.7, gain: 0.14 });
            noise(t + 0.05, 0.06, { freq: 2600, to: 1400, q: 1.5, gain: 0.08 });
            tone(t + 0.03, 480, 0.1, { to: 760, glide: 0.06, gain: 0.1, type: 'triangle' });
        },
        // Czar hat gewählt: kurze Fanfare
        winner_pick: function (t) {
            var notes = [N.C5, N.E5, N.G5, N.C6];
            notes.forEach(function (f, i) {
                bell(t + i * 0.075, f, i === notes.length - 1 ? 0.9 : 0.35, 0.16);
            });
        },
        // Du hast gewonnen: heller, mit Akkord und Glitzern
        you_won_round: function (t) {
            var notes = [N.C5, N.E5, N.G5, N.C6, N.E6];
            notes.forEach(function (f, i) {
                bell(t + i * 0.07, f, 0.4, 0.15);
            });
            var chordT = t + notes.length * 0.07;
            [N.C6, N.E6, N.G6].forEach(function (f) {
                bell(chordT, f, 1.2, 0.09, 0.7);
            });
            for (var i = 0; i < 6; i++) {
                tone(chordT + 0.05 + i * 0.06, 2400 + Math.random() * 1600, 0.12, { gain: 0.03, wet: 0.8 });
            }
        },
        // Münz-artiges Ding
        score_up: function (t) {
            bell(t, N.B5, 0.12, 0.13, 0.2);
            bell(t + 0.07, N.E6, 0.4, 0.13, 0.3);
        },
        player_join: function (t) {
            bell(t, N.G5, 0.25, 0.12, 0.35);
            bell(t + 0.09, N.D6, 0.45, 0.12, 0.35);
        },
        player_leave: function (t) {
            bell(t, N.D6, 0.22, 0.1, 0.35);
            bell(t + 0.1, N.G5, 0.4, 0.1, 0.35);
        },
        // sehr dezent
        button_click: function (t) {
            tone(t, 1800, 0.025, { to: 1200, glide: 0.02, gain: 0.06, attack: 0.001 });
        },
        notification: function (t) {
            bell(t, N.A5, 0.3, 0.1, 0.35);
            bell(t + 0.08, N.E6, 0.45, 0.08, 0.35);
        },
        // weich, nicht schrill
        error: function (t) {
            tone(t, 330, 0.14, { type: 'triangle', gain: 0.18, attack: 0.008 });
            tone(t + 0.12, 247, 0.24, { type: 'triangle', gain: 0.18, attack: 0.008 });
            tone(t, 165, 0.36, { type: 'sine', gain: 0.08, attack: 0.01 });
        },
        // Holzblock-Tick für die letzten Sekunden
        timer_tick: function (t) {
            tone(t, 1250, 0.05, { to: 900, glide: 0.04, gain: 0.14, attack: 0.001 });
            noise(t, 0.02, { freq: 2500, q: 2, gain: 0.05 });
        },
        // Synth-Fallbacks für die Datei-Sounds
        round_start: function (t) {
            bell(t, N.E5, 0.2, 0.12, 0.3);
            bell(t + 0.1, N.A5, 0.5, 0.13, 0.4);
        },
        game_start: function (t) {
            [N.G4, N.C5, N.E5, N.G5].forEach(function (f, i) {
                bell(t + i * 0.1, f, 0.3, 0.13);
            });
            [N.C5, N.E5, N.G5, N.C6].forEach(function (f) {
                bell(t + 0.42, f, 1.1, 0.07, 0.6);
            });
        },
        game_finished: function (t) {
            [N.C5, N.G5, N.E5, N.C6].forEach(function (f, i) {
                bell(t + i * 0.13, f, 0.35, 0.13);
            });
            [N.C6, N.E6, N.G6, N.C5].forEach(function (f) {
                bell(t + 0.6, f, 1.6, 0.07, 0.7);
            });
        },
        round_end_tick: function (t) {
            // Fallback: nur ein einzelner Tick statt 10 Sekunden Ticken
            SYNTHS.timer_tick(t);
        }
    };

    // Mindestabstand pro Sound (ms) gegen schnelle Wiederholungen
    var THROTTLE = {
        button_click: 60, notification: 300, error: 300, timer_tick: 250,
        card_select: 40, card_deselect: 40, score_up: 120,
        player_join: 400, player_leave: 400,
        winner_pick: 500, you_won_round: 800,
        round_start: 800, game_start: 1500, game_finished: 1500
    };
    var DEFAULT_THROTTLE = 80;
    var lastPlayed = {};

    // "Neben-Sounds" (Klick/Notification) treten zurück, wenn gleichzeitig
    // ein eigentlicher Spiel-Sound läuft, damit sich nichts stapelt.
    var AMBIENT = { button_click: true, notification: true };
    var AMBIENT_DELAY = 35;   // ms warten, ob ein Haupt-Sound folgt
    var AMBIENT_WINDOW = 200; // ms
    var lastPrimaryAt = 0;

    function now() {
        return (window.performance && performance.now) ? performance.now() : Date.now();
    }

    function canPlay() {
        if (volume <= 0) {
            return false;
        }
        // Vor der ersten Geste keinen Context anlegen (Browser-Warnung, bleibt eh stumm)
        if (!ctx) {
            var ua = navigator.userActivation;
            if (ua ? !ua.hasBeenActive : !unlocked) {
                return false;
            }
        }
        if (!ensureContext() || ctx.state === 'closed') {
            return false;
        }
        if (ctx.state !== 'running') {
            try {
                var p = ctx.resume();
                if (p && p.catch) { p.catch(function () {}); }
            } catch (e) { /* ignorieren */ }
            // Direkt nach einer Geste läuft resume() gerade an -> trotzdem planen.
            // Sonst verwerfen, damit sich im Hintergrund nichts aufstaut.
            return now() - gestureAt < 1000;
        }
        return true;
    }

    function render(name) {
        try {
            if (FILES[name] && playFile(name)) {
                return;
            }
            var synth = SYNTHS[name];
            if (synth) {
                synth(ctx.currentTime + 0.005);
            }
        } catch (e) { /* nie werfen */ }
    }

    function play(name, opts) {
        try {
            if (!SYNTHS[name] && !FILES[name]) {
                return;
            }
            opts = opts || {};
            var t = now();
            var min = THROTTLE[name] == null ? DEFAULT_THROTTLE : THROTTLE[name];
            if (!opts.force && lastPlayed[name] && t - lastPlayed[name] < min) {
                return;
            }
            if (!canPlay()) {
                return;
            }
            lastPlayed[name] = t;

            if (AMBIENT[name] && !opts.force) {
                setTimeout(function () {
                    if (now() - lastPrimaryAt < AMBIENT_WINDOW) {
                        return;
                    }
                    render(name);
                }, AMBIENT_DELAY);
                return;
            }
            if (!AMBIENT[name]) {
                lastPrimaryAt = t;
            }
            render(name);
        } catch (e) { /* nie werfen */ }
    }

    function setVolume(v) {
        var n = parseInt(v, 10);
        volume = Number.isNaN(n) ? 50 : Math.min(100, Math.max(0, n));
        if (master && ctx) {
            try {
                master.gain.setTargetAtTime(volumeToGain(volume), ctx.currentTime, 0.02);
            } catch (e) { /* ignorieren */ }
        }
        if (volume <= 0) {
            Object.keys(activeFileSources).forEach(stopFile);
        }
    }

    function notify(type) {
        if (type === 'error') {
            play('error');
        } else {
            play('notification');
        }
    }

    window.sfx = {
        play: play,
        stop: function (name) { try { stopFile(name); } catch (e) { /* ignorieren */ } },
        setVolume: setVolume,
        getVolume: function () { return volume; },
        notify: notify,
        unlock: unlock,
        names: Object.keys(SYNTHS)
    };

    // ------------------------------------------------------------------
    // Globale Verdrahtung
    // ------------------------------------------------------------------
    // Dezenter Klick auf Buttons (Delegation, Capture-Phase)
    var BUTTON_SELECTOR = 'button, .btn, [class^="btn-"], [class*=" btn-"], input[type="button"], input[type="submit"]';
    document.addEventListener('click', function (e) {
        try {
            var el = e.target && e.target.closest ? e.target.closest(BUTTON_SELECTOR) : null;
            if (!el || el.disabled || el.getAttribute('data-sfx') === 'none') {
                return;
            }
            play('button_click');
        } catch (err) { /* ignorieren */ }
    }, true);

    // showNotification aus script.js umhüllen (globale Funktion, daher ersetzbar)
    if (typeof window.showNotification === 'function' && !window.showNotification.__sfxWrapped) {
        var originalShowNotification = window.showNotification;
        var wrapped = function (message, type) {
            var result = originalShowNotification.apply(this, arguments);
            if (message) {
                notify(type || 'info');
            }
            return result;
        };
        wrapped.__sfxWrapped = true;
        window.showNotification = wrapped;
    }
})();
