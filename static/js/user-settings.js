const userSettingsButton = document.getElementById('user-settings-button');
const userSettingsModal = document.getElementById('user-settings-modal');
const userSettingsClose = document.getElementById('user-settings-close');
const darkModeToggle = document.getElementById('dark-mode-toggle');

const sliderVolume = document.getElementById("volume");
const outputVolumeValue = document.getElementById("volumeValue");

// Fallback ohne sfx.js: einfache Audio-Elemente für die Server-Sounds
const fallbackSounds = {
    game_start: '/static/sounds/game_start_sfx.wav',
    round_start: '/static/sounds/round_start_sfx.wav',
    round_end_tick: '/static/sounds/round_end_tick.mp3',
    game_finished: '/static/sounds/game_finished.mp3'
};
const fallbackAudio = {};


// Gespeicherten Wert auf 0-100 begrenzen (ungültiger Wert würde audio.volume = NaN werfen)
function parseVolume(value) {
    const volume = parseInt(value, 10);
    return Number.isNaN(volume) ? 50 : Math.min(100, Math.max(0, volume));
}

var currentVolume = parseVolume(safeStorage.get("volume"));

function applyVolume() {
    outputVolumeValue.textContent = currentVolume;
    if (window.sfx) {
        window.sfx.setVolume(currentVolume);
    }
    Object.values(fallbackAudio).forEach(audio => {
        audio.volume = currentVolume / 100;
    });
}

sliderVolume.value = currentVolume;
applyVolume();

sliderVolume.addEventListener("input", (event) => {
    currentVolume = parseVolume(event.target.value);
    safeStorage.set("volume", currentVolume);
    applyVolume();
});

// Beim Loslassen kurz Probe hören lassen
sliderVolume.addEventListener("change", () => {
    if (window.sfx) {
        window.sfx.play('score_up', { force: true });
    }
});

function playSound(name) {
    if (window.sfx) {
        window.sfx.play(name);
        return;
    }
    if (currentVolume <= 0 || !fallbackSounds[name]) {
        return;
    }
    try {
        if (!fallbackAudio[name]) {
            fallbackAudio[name] = new Audio(fallbackSounds[name]);
        }
        const sound = fallbackAudio[name];
        sound.volume = currentVolume / 100;
        sound.currentTime = 0;
        // play() wird abgelehnt, solange der Nutzer noch nicht mit der Seite interagiert hat
        const result = sound.play();
        if (result && result.catch) {
            result.catch(() => {});
        }
    } catch (e) { /* Audio nicht verfügbar */ }
}

window.socket.on('sound_event', (name) => {
    playSound(name);
    if (name === 'game_finished') {
        showConfetti();
    }
});


userSettingsButton.addEventListener('click', () => {
    window.ui.showModal(userSettingsModal);
});

userSettingsClose.addEventListener('click', () => {
    window.ui.hideModal(userSettingsModal);
});

// Hide the original toggle
darkModeToggle.style.display = 'none';

// Load dark mode setting from localStorage, default to true if not set
let darkModeEnabled = safeStorage.get('darkMode');
if (darkModeEnabled === null) {
    darkModeEnabled = 'true';
    safeStorage.set('darkMode', 'true');
}
darkModeToggle.checked = darkModeEnabled === 'true';
if (darkModeToggle.checked) {
    document.body.classList.add('darkmode');
} else {
    document.body.classList.remove('darkmode');
}

// Listen for changes and toggle dark mode colors
darkModeToggle.addEventListener('change', function() {
    if (darkModeToggle.checked) {
        document.body.classList.add('darkmode');
        safeStorage.set('darkMode', 'true');
    } else {
        document.body.classList.remove('darkmode');
        safeStorage.set('darkMode', 'false');
    }
});

const switchContainer = document.createElement('label');
switchContainer.className = 'switch';
switchContainer.innerHTML = `
    <input type="checkbox" id="dark-mode-toggle-real">
    <span class="slider"></span>
`;
darkModeToggle.parentNode.insertBefore(switchContainer, darkModeToggle);
switchContainer.appendChild(darkModeToggle);

const realToggle = document.getElementById('dark-mode-toggle-real');
realToggle.checked = darkModeToggle.checked;
realToggle.addEventListener('change', function() {
    darkModeToggle.checked = realToggle.checked;
    darkModeToggle.dispatchEvent(new Event('change'));
});
const toggle = document.getElementById('dark-mode-toggle');
const label = document.getElementById('dark-mode-label');
function updateLabel() {
    label.textContent = toggle.checked ? 'Dark Mode' : 'Light Mode';
}
toggle.addEventListener('change', updateLabel);
updateLabel();


function randomInRange(min, max) {
    return Math.random() * (max - min) + min;
}


var confettiInterval = null;
function showConfetti() {
    // Konfetti-Bibliothek kommt vom CDN und kann fehlen (offline, Blocker)
    if (typeof confetti !== 'function') {
        return;
    }
    // Laufende Animation nicht doppelt starten
    clearInterval(confettiInterval);

    var duration = 10 * 1000;
    var animationEnd = Date.now() + duration;
    // Über Header und Sticky-Buttons, unter Toasts (z-index 2000)
    var defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 1500 };

    confettiInterval = setInterval(function() {
        var timeLeft = animationEnd - Date.now();

        if (timeLeft <= 0) {
            clearInterval(confettiInterval);
            confettiInterval = null;
            return;
        }

        var particleCount = 50 * (timeLeft / duration);
        // since particles fall down, start a bit higher than random
        confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } });
        confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } });
    }, 250);
}