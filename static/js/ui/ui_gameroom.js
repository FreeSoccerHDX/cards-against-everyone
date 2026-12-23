window.currentGameData = null;

// Game Play Variables
var currentHand = [];
var selectedCards = [];

// Lokaler Zustand, der pro Runde zurückgesetzt wird
var currentRoundKey = null;         // erkennt Rundenwechsel (auch nach Reconnect/Reset)
var lastRenderedHandSignature = null; // Hand nur neu aufbauen, wenn sie sich geändert hat
var pendingAnswerSubmitKey = null;  // Abgabe gesendet, Server hat sie noch nicht bestätigt
var pendingDiscardSubmit = false;   // Abwerfen gesendet, Antwort steht noch aus
var lastAnnouncedResultKey = null;  // Rundengewinner nur einmal pro Runde ankündigen
var lastSoundStateKey = null;       // Phasenwechsel-Sounds nur einmal pro Phase
var lastOwnScore = null;            // für den Punkte-Sound
var lastTickSecond = null;          // Timer-Tick nur einmal pro Sekunde

function playSfx(name) {
    if (window.sfx) window.sfx.play(name);
}

// Ersetzt die Lücken einer (escapten) Frage durch die escapten Antworten
function fillBlanks(text, answers, className) {
    let filled = escapeHtml(text || '');
    (answers || []).forEach(answer => {
        filled = filled.replace('_____', `<strong class="${className}">${escapeHtml(answer)}</strong>`);
    });
    return filled;
}

// Karten/Optionen per Tastatur (Enter/Leertaste) auswählbar machen
function makeActivatable(el, onActivate) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.addEventListener('click', onActivate);
    el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onActivate();
        }
    });
}

function getRoundKey(game) {
    let phase = 'play';
    if (game.state === 'lobby' || game.state === 'game_ended') phase = game.state;
    else if (game.state === 'special_discard_round') phase = 'discard';
    return `${game.game_id}:${phase}:${game.current_round}`;
}

// Setzt Kartenauswahl usw. zurück, sobald eine neue Runde / ein neues Spiel beginnt
function syncRoundState(game) {
    const key = getRoundKey(game);
    if (key === currentRoundKey) {
        return;
    }
    currentRoundKey = key;
    selectedCards = [];
    selectedDiscardCardsIDs = [];
    currentHand = [];
    lastRenderedHandSignature = null;
    pendingAnswerSubmitKey = null;
    pendingDiscardSubmit = false;
}

// Komplett aufräumen, z.B. beim Verlassen des Spiels
function resetLocalGameState() {
    window.currentGameData = null;
    currentRoundKey = null;
    selectedCards = [];
    selectedDiscardCardsIDs = [];
    currentHand = [];
    lastRenderedHandSignature = null;
    pendingAnswerSubmitKey = null;
    pendingDiscardSubmit = false;
    lastAnnouncedResultKey = null;
    lastSoundStateKey = null;
    lastOwnScore = null;
    lastTickSecond = null;
    playerHand.innerHTML = '';
    playerHandDiscard.innerHTML = '';
    answerOptionsList.innerHTML = '';
    pauseOverlay.classList.add('hidden');
    stopRoundEndTicking();
}

function stopRoundEndTicking() {
    if (window.sfx) window.sfx.stop('round_end_tick');
    if (typeof soundRoundEndTicking !== 'undefined') {
        soundRoundEndTicking.pause();
        soundRoundEndTicking.currentTime = 0;
    }
}

// ########################################
//
//             Game Universal Elements
//
// ########################################
const gameScreen = document.getElementById('game-screen');
const gameLobbyContent = document.getElementById('game-lobby-content');
const gamePlayContent = document.getElementById('game-play-content');
const gameEndContent = document.getElementById('game-end-content');

const gameTitle = document.getElementById('game-title');
const leaveGameBtn = document.getElementById('leave-game-btn');
leaveGameBtn.addEventListener('click', async () => {
    if (await customConfirm('Möchtest du wirklich zur Lobby zurückkehren?', 'Spiel verlassen')) {
        socket.emit('leave_game');
    }
});

// ########################################
//
//             Game Lobby Elements
//
// ########################################
const playersList = document.getElementById('players-list');
const spectatorsSection = document.getElementById('spectators-section');
const spectatorsList = document.getElementById('spectators-list');
const joinLinkInput = document.getElementById('join-link');
const addBotBtn = document.getElementById('add-bot-btn');
addBotBtn.addEventListener('click', () => {
    socket.emit('add_bot');
});
const copyLinkBtn = document.getElementById('copy-link-btn');



// ########################################
//
//             Game Play Elements
//
// ########################################
const votingPhaseTitle = document.getElementById('voting-phase-title');
const waitingVotePhase = document.getElementById('waiting-vote-phase');
const gameControls = document.getElementById('game-controls');
const pauseGameBtn = document.getElementById('pause-game-btn');
const resumeGameBtn = document.getElementById('resume-game-btn');
const resetLobbyBtn = document.getElementById('reset-lobby-btn');
const questionCardsContainer = document.getElementById('question-card-container');

pauseGameBtn.addEventListener('click', () => {
    socket.emit('pause_game');
});

resumeGameBtn.addEventListener('click', () => {
    socket.emit('resume_game');
});

resetLobbyBtn.addEventListener('click', async () => {
    if (await customConfirm('Alle Spielfortschritte werden gelöscht und das Spiel wird in die Lobby zurückgesetzt.', 'Spiel zurücksetzen?')) {
        socket.emit('reset_to_lobby');
    }
});

const pauseOverlay = document.getElementById('pause-overlay');

const czarInfo = document.getElementById('czar-info');
const czarText = document.getElementById('czar-text');

const questionText = document.getElementById('question-text');
const timerDisplay = document.getElementById('timer-display');
const timerSeconds = document.getElementById('timer-seconds');

const winScoreLabel = document.getElementById('win-score-label');
const scoresPanel = document.getElementById('scores-panel');

const answerPhase = document.getElementById('answer-phase');
const cardsNeeded = document.getElementById('cards-needed');
const selectionCount = document.getElementById('selection-count');
const selectionMax = document.getElementById('selection-max');
const playerHand = document.getElementById('player-hand');
const submitAnswersBtn = document.getElementById('submit-answers-btn');
submitAnswersBtn.addEventListener('click', () => {
    const game = window.currentGameData;
    // Doppelklick / Abgabe während Pause oder mit unvollständiger Auswahl verhindern
    if (!game || game.paused || pendingAnswerSubmitKey !== null || !game.current_black_card ||
            selectedCards.length !== game.current_black_card.num_blanks) {
        return;
    }
    pendingAnswerSubmitKey = currentRoundKey;
    submitAnswersBtn.disabled = true;
    socket.emit('submit_answers', { answer_indices: selectedCards.slice() });
    playSfx('card_submit');
    answerPhase.classList.add('hidden');
    waitingVotePhase.classList.remove('hidden');
});

const czarWaitingPhase = document.getElementById('czar-waiting-phase');
const czarWaitingTitle = document.getElementById('czar-waiting-title');
const czarWaitingMessage = document.getElementById('czar-waiting-message');
const submissionStatus = document.getElementById('submission-status');

// Für aktuellen Czar für Voting -> alle anderen können nur zuschauen
const votingPhase = document.getElementById('voting-phase');
const answerOptionsList = document.getElementById('answer-options-list');

const resultPhase = document.getElementById('result-phase');
const roundWinner = document.getElementById('round-winner');
const resultQuestion = document.getElementById('result-question');
const resultAnswers = document.getElementById('result-answers');
const countdownTimer = document.getElementById('countdown-timer');

// ########################################
//
//             Game Play Special - Discard Round Elements
//
// ########################################
const discardRoundPhase = document.getElementById('discard-round-phase');
const countdownTimerDiscard = document.getElementById('countdown-timer-discard');
const cardsNeededDiscard = document.getElementById('cards-needed-discard');
const playerHandDiscard = document.getElementById('player-hand-discard');
const submitDiscardBtn = document.getElementById('submit-discard-btn');
var selectedDiscardCardsIDs = [];
submitDiscardBtn.addEventListener('click', () => {
    const game = window.currentGameData;
    if (!game || game.paused || pendingDiscardSubmit) {
        return;
    }
    pendingDiscardSubmit = true;
    submitDiscardBtn.disabled = true;
    socket.emit('submit_discard_cards', { card_ids: selectedDiscardCardsIDs.slice() });
    playSfx('card_submit');
});
socket.on("cards_discarded", (data) => {
    window.currentGameData = data.game;
    selectedDiscardCardsIDs = [];
    pendingDiscardSubmit = false;
    updateGameRoom(data.game);
});

// Bei Serverfehlern ausstehende Abgaben freigeben (bei submit_answers folgt ein game_state_update)
socket.on('error', () => {
    pendingAnswerSubmitKey = null;
    if (pendingDiscardSubmit) {
        pendingDiscardSubmit = false;
        if (window.currentGameData && window.currentGameData.state === 'special_discard_round') {
            update_discardButton();
        }
    }
});



// ########################################
//
//             Game End Elements
//
// ########################################
const gameWinner = document.getElementById('game-winner');
const finalScores = document.getElementById('final-scores');
const roundHistorySection = document.getElementById('round-history-section');
const roundHistoryContainer = document.getElementById('round-history-container');

const backToLobbyBtn = document.getElementById('back-to-lobby-btn');
backToLobbyBtn.addEventListener('click', () => {
    //window.currentGameData.state = 'lobby'; // setze zustand lokal zurück
    //updateGameRoom(window.currentGameData);
    socket.emit('return_to_lobby');
});



function showGameScreen(game) {
    window.currentGameData = game;
    window.ui.showScreen(gameScreen);
    updateGameRoom(game);
}


socket.on('settings_updated', (game) => {
    window.currentGameData = game;
    updateGameRoom(game);
});

socket.on('player_joined', (data) => {
    const message = data.is_spectator ? 
        `${data.username} ist als Zuschauer beigetreten` : 
        `${data.username} ist beigetreten`;
    if (data.username !== window.currentUsername) {
        showNotification(message, 'info');
        playSfx('player_join');
    }

    window.currentGameData = data.game;
    updateGameRoom(data.game);
});

socket.on('player_status_changed', (data) => {
    // Update Creator falls vorhanden (könnte sich durch Disconnects geändert haben)
    //console.error("unhandled player_status_changed:", data);
    const game = window.currentGameData;
    if(game != null) {
        game.player_status = game.player_status || {};
        game.player_status[data.username] = data.status;
        updateLobbyPlayerList(game);
        update_scores(game);
        // Zähler "Zurück zur Lobby (x/y)" hängt vom Verbindungsstatus ab
        if (game.state === 'game_ended') {
            update_backToLobbyButton(game);
        }
    }
});

// Spieler kicked from the game
socket.on('kicked_from_game', (data) => {
    showNotification(data.message, 'error');
    resetLocalGameState();
    window.ui.showServerLobby();
});


socket.on('player_left', (data) => {
    if (data.username !== window.currentUsername) {
        showNotification(`${data.username} hat das Spiel verlassen`, 'info');
        playSfx('player_leave');
    }
    let game = data.game;
    window.currentGameData = game;
    updateGameRoom(game);
});


// Pause/Resume Events
socket.on('game_paused', (data) => {
    if (!window.currentGameData) return;
    window.currentGameData.paused = true;
    update_pauseOverlay(true);
    updateTimerDisplay(data.time_left, data.max_time);
    showNotification('Spiel pausiert', 'info');
});

socket.on('game_resumed', (data) => {
    if (!window.currentGameData) return;
    window.currentGameData.paused = false;
    update_pauseOverlay(false);
    updateTimerDisplay(data.time_left, data.max_time);
    showNotification('Spiel fortgesetzt', 'success');
});

// Overlay und Buttons immer auf den aktuellen Pause-Zustand setzen (Benachrichtigungen nur bei den Events oben)
function update_pauseOverlay(paused) {
    const game = window.currentGameData;
    const isOwner = !!game && game.owner == window.currentUsername;

    pauseOverlay.classList.toggle('hidden', !paused);
    pauseGameBtn.classList.toggle('hidden', paused || !isOwner);
    resumeGameBtn.classList.toggle('hidden', !paused || !isOwner);

    // Interaktionen im Spielbereich sperren (die Auswahl-Funktionen prüfen paused zusätzlich)
    gamePlayContent.querySelectorAll('.answer-card, .discard-card, .answer-option, .reaction-button').forEach(el => {
        el.style.pointerEvents = paused ? 'none' : '';
    });

    if (game && game.state === 'choosing_cards' && game.current_black_card) {
        updateSelectionUI();
    }
    if (game && game.state === 'special_discard_round') {
        update_discardButton();
    }
}


// Aktualisiere Spielinformationen (z.B. nach Spielende wenn zurück zur Lobby)
socket.on('game_state_update', (game) => {
    window.currentGameData = game;
    updateGameRoom(game);
});

// Game Room created
socket.on('game_created', (game) => {
    //console.log(game);
    showGameScreen(game);
    showNotification('Spiel erstellt!', 'success');
});


function updateTimerDisplay(timeLeft, maxTime) {
    const game = window.currentGameData;
    // Timer-Sync kann nach dem Verlassen des Spiels noch ankommen
    if (!game) return;

    if(game.state == 'special_discard_round') {
        countdownTimerDiscard.textContent = Math.max(0, timeLeft);
    }

    if(game.state == "choosing_winner") {
        if(game.winner_chosen && maxTime > 0) {
            let maxTimeD = 1.0 * maxTime;
            let timeLeftD = 1.0 * timeLeft;
            let percentLeft = 10+100-(timeLeftD / maxTimeD) * 100;
            votingPhase.style.setProperty('--progress', `${percentLeft}%`);
        } else {
            votingPhase.style.setProperty('--progress', `0%`);
        }
    }

    // Timer ausblenden bei -1
    timerDisplay.classList.add('hidden');
    countdownTimer.classList.add('hidden');

    if (timeLeft < 0) {
        return;
    }

    if(game.state == "countdown_next_round") {
        countdownTimer.classList.remove('hidden');
        countdownTimer.textContent = timeLeft;
        return;
    }
    // Kreis-Timer nur in den Spielphasen mit Frage-Karte
    if (game.state !== 'choosing_cards' && game.state !== 'choosing_winner') {
        return;
    }
    timerDisplay.classList.remove('hidden');

    const timerCircle = timerDisplay.querySelector('.timer-circle-progress');
    const timerText = timerDisplay.querySelector('.timer-text');
    if (!timerCircle || !timerText) return;

    // Update Zahl
    timerSeconds.textContent = timeLeft;

    // Tick in den letzten Sekunden der Kartenwahl (bei der Czar-Wahl tickt der Server-Sound)
    if (game.state === 'choosing_cards' && !game.paused && timeLeft >= 1 && timeLeft <= 5 && timeLeft !== lastTickSecond) {
        playSfx('timer_tick');
    }
    lastTickSecond = timeLeft;

    // Berechne Prozentsatz für Kreis (r=22 für kleineren Kreis)
    const circumference = 2 * Math.PI * 22;
    const progress = maxTime > 0 ? Math.min(1, timeLeft / maxTime) : 0;
    const offset = circumference * (1 - progress);
    
    timerCircle.style.strokeDashoffset = offset;
    
    // Farbe basierend auf verbleibender Zeit
    timerCircle.classList.remove('warning', 'danger');
    timerText.classList.remove('danger');
    
    const percentLeft = progress * 100;
    
    if (percentLeft <= 20 || timeLeft <= 10) {
        // Rot: Weniger als 20% oder 10 Sekunden
        timerCircle.classList.add('danger');
        timerText.classList.add('danger');
    } else if (percentLeft <= 50 || timeLeft <= 20) {
        // Gelb: Weniger als 50% oder 20 Sekunden
        timerCircle.classList.add('warning');
    }
    // Sonst grün (Standard)
}

// Timer-Sync vom Server (jede Sekunde)
socket.on('timer_sync', (data) => {
    // Aktualisiere Display direkt mit Server-Zeit
    if (data.time_left !== undefined) {
        updateTimerDisplay(data.time_left, data.max_time);
    }
});

// Game Room joined
socket.on('game_joined', (game) => {
    //console.log("game_joined:", game);
    setInviteLinkVisibility(false);
    showGameScreen(game);
    showNotification('Spiel beigetreten!', 'success');
});

// Ist der aktuelle Benutzer in dieser Runde ein spielender Spieler (nicht Zuschauer / wartend)?
function isPlayingThisRound(game) {
    return game.active_players.includes(window.currentUsername);
}

// Markiert in dieser Runde neu gezogene Karten (liegen am Ende der Hand)
function markIfNewCard(cardEl, index, game) {
    const newCardsCount = game.currentPlayerNewCards || 0;
    if (newCardsCount > 0 && index >= currentHand.length - newCardsCount) {
        cardEl.classList.add('new-card');
        const badge = document.createElement('div');
        badge.className = 'new-card-badge';
        badge.textContent = 'NEU';
        cardEl.appendChild(badge);
    }
}

function toggleCardSelection(index, cardEl) {
    // Blockiere während Pause / nach der Abgabe
    const game = window.currentGameData;
    if (!game || game.paused || game.state !== 'choosing_cards' || pendingAnswerSubmitKey !== null) {
        return;
    }
    const numBlanks = (game.current_black_card && game.current_black_card.num_blanks) || 1;

    const selectedIndex = selectedCards.indexOf(index);

    if (selectedIndex > -1) {
        // Deselect
        selectedCards.splice(selectedIndex, 1);
        playSfx('card_deselect');
    } else {
        playSfx('card_select');
        // Select - if already max selected, remove oldest selection
        if (selectedCards.length >= numBlanks) {
            selectedCards.shift();
        }
        selectedCards.push(index);
    }

    syncHandSelection();
    updateSelectionUI();

    // Mobil: Abgabe-Button sichtbar machen, sobald die Auswahl vollständig ist
    if (selectedCards.length === numBlanks) {
        const rect = submitAnswersBtn.getBoundingClientRect();
        if (rect.bottom > window.innerHeight || rect.top < 0) {
            submitAnswersBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }
}

// Markierung und Reihenfolge-Nummern der ausgewählten Karten an selectedCards anpassen
function syncHandSelection() {
    playerHand.querySelectorAll('.answer-card').forEach(card => {
        const index = parseInt(card.dataset.index);
        const position = selectedCards.indexOf(index);
        let badge = card.querySelector('.selection-number');
        card.classList.toggle('selected', position > -1);
        card.setAttribute('aria-pressed', position > -1 ? 'true' : 'false');
        if (position > -1) {
            if (!badge) {
                badge = document.createElement('div');
                badge.className = 'selection-number';
                card.appendChild(badge);
            }
            badge.textContent = position + 1;
        } else if (badge) {
            badge.remove();
        }
    });
}


function updateSelectionUI() {
    selectionCount.textContent = selectedCards.length;

    const game = window.currentGameData;
    let currentQuestion = (game && game.current_black_card) || {};
    const numBlanks = currentQuestion.num_blanks || 1;
    const isComplete = selectedCards.length === numBlanks;
    submitAnswersBtn.disabled = !isComplete || !game || game.paused || pendingAnswerSubmitKey !== null;
    
    // Update button text with count and icon
    const icon = isComplete ? '✓' : '✗';
    submitAnswersBtn.textContent = `${icon} Abgabe (${selectedCards.length}/${numBlanks})`;
    
    // Update button class based on completion
    if (isComplete) {
        submitAnswersBtn.classList.add('submit-complete');
        submitAnswersBtn.classList.remove('submit-incomplete');
    } else {
        submitAnswersBtn.classList.add('submit-incomplete');
        submitAnswersBtn.classList.remove('submit-complete');
    }
}

function displayState(game) {
    var gameState = game.state;
    gameLobbyContent.classList.add('hidden');
    gamePlayContent.classList.add('hidden');
    gameEndContent.classList.add('hidden');
    czarWaitingPhase.classList.add('hidden');
    discardRoundPhase.classList.add('hidden');
    resultPhase.classList.add('hidden');

    if(gameState === 'special_discard_round') {
        discardRoundPhase.classList.remove('hidden');
        gamePlayContent.classList.remove('hidden');
        czarInfo.classList.add('hidden');
        questionCardsContainer.classList.add('hidden');
    } else if(gameState === 'lobby') {
        // show lobby elements: players, spectators, settings, for creator: start button
        gameLobbyContent.classList.remove('hidden');
    } else if(gameState === 'choosing_cards' || gameState === 'choosing_winner' || gameState === 'countdown_next_round') {
        // show gameplay elements: question, timer, czar, player status, hand (if not spectator)
        gamePlayContent.classList.remove('hidden');
        questionCardsContainer.classList.remove('hidden');
        czarInfo.classList.remove('hidden');
        // only czar, spectator and waiting players
        if(gameState === 'choosing_cards' && (game.czar == window.currentUsername || !isPlayingThisRound(game))) {
            czarWaitingPhase.classList.remove('hidden');
            update_czarWaitingTitle(game);
        }
    } else if(gameState === 'game_ended') {
        // show endgame elements: final scores, winner, history, back to lobby button
        gameEndContent.classList.remove('hidden');
    }
}

function updateGameState_Lobby(game) {
    displayState(game);
    // need: gametitle, players, owner, spectators, creator, player-status, settings, game-invite-link
    update_ownerControls(game);
    update_titleLobby(game);
    updateLobbyPlayerList(game);
    update_settingsLobby(game);
    update_joinlink(game);
    // Reset während einer Pause / eines laufenden Countdowns
    pauseOverlay.classList.add('hidden');
    stopRoundEndTicking();
}

function updateGameState_ChoosingCards(game) {
    displayState(game);
    // need: czar, owner, question, timer, hand (if not spectator), player(-status), gamesettings(max punkte, max runden)
    update_ownerControls(game);
    update_titleLobby(game);
    update_czarInfo(game);
    update_question(game);
    update_timer(game);
    update_scores(game);

    questionText.classList.remove('winner-flip');
    votingPhase.classList.add('hidden');

    const submitted = game.submitted_white_cards || {};
    if(game.czar == window.currentUsername || !isPlayingThisRound(game)) {
        answerPhase.classList.add('hidden');
        waitingVotePhase.classList.add('hidden');
        update_czarDeliveryInfo(Object.keys(submitted).length, game.active_players.filter(p => p !== game.czar).length);
    } else {
        if(window.currentUsername in submitted) {
            pendingAnswerSubmitKey = null;
            answerPhase.classList.add('hidden');
            waitingVotePhase.classList.remove('hidden');
        } else if (pendingAnswerSubmitKey === currentRoundKey) {
            // Abgabe ist unterwegs -> ältere Updates sollen die Hand nicht wieder einblenden
            answerPhase.classList.add('hidden');
            waitingVotePhase.classList.remove('hidden');
        } else {
            answerPhase.classList.remove('hidden');
            waitingVotePhase.classList.add('hidden');
            update_gamehands(game);
        }
    }
    resultPhase.classList.add('hidden');
    update_pauseOverlay(game.paused);
}

function updateGameState_ChoosingWinner(game) {
    displayState(game);
    // need: czar, owner, question, answer-options, timer, player(-status), gamesettings(max punkte, max runden),
    update_ownerControls(game);
    update_titleLobby(game);
    update_czarInfo(game);
    update_question(game);
    update_timer(game);
    update_scores(game);
    update_czarSelection(game);

    selectedCards = [];
    currentHand = [];
    lastRenderedHandSignature = null;
    pendingAnswerSubmitKey = null;

    answerPhase.classList.add('hidden');
    czarWaitingMessage.classList.add('hidden');
    waitingVotePhase.classList.add('hidden');
    resultPhase.classList.add('hidden');
    update_pauseOverlay(game.paused);
}

function updateGameState_CountdownNextRound(game) {
    displayState(game);
    // need: czar, owner, question, winning-answer, timer, player(-status), gamesettings(max punkte, max runden),
    update_ownerControls(game);
    update_titleLobby(game);
    update_czarInfo(game);
    update_question(game);
    update_timer(game);
    update_scores(game);
    update_resultPhase(game);

    votingPhase.classList.add('hidden');
    answerPhase.classList.add('hidden');
    waitingVotePhase.classList.add('hidden');
    selectedCards = [];
    selectedDiscardCardsIDs = [];
    update_pauseOverlay(game.paused);

    stopRoundEndTicking();
}

function updateGameState_SpecialDiscardRound(game) {
    displayState(game);
    answerPhase.classList.add('hidden');
    waitingVotePhase.classList.add('hidden');
    votingPhase.classList.add('hidden');
    selectedCards = [];
    update_ownerControls(game);
    update_titleLobby(game);
    update_scores(game);
    update_discardPlayerHands(game);
    update_timer(game);
    update_pauseOverlay(game.paused);
}

function update_discardPlayerHands(game) {
    // only update hands if hands are presented in new game data and use local currentHand to avoid overwriting selected cards
    if(game.currentPlayerCards) {
        currentHand = game.currentPlayerCards;
    }

    // Auswahl verwerfen, falls sie nicht mehr zur Hand passt
    selectedDiscardCardsIDs = selectedDiscardCardsIDs.filter(index => index < currentHand.length);

    playerHandDiscard.innerHTML = '';

    const alreadyDiscarded = window.currentUsername in (game.submitted_white_cards || {});
    if (alreadyDiscarded) {
        pendingDiscardSubmit = false;
    }
    const newCardsCount = game.currentPlayerNewCards || 0;

    currentHand.forEach((card, index) => {
        const cardEl = document.createElement('div');
        cardEl.className = 'discard-card';
        cardEl.textContent = card;
        cardEl.dataset.index = index;

        markIfNewCard(cardEl, index, game);

        if (alreadyDiscarded) {
            cardEl.classList.add('readonly');
            playerHandDiscard.appendChild(cardEl);
            return;
        }

        if (selectedDiscardCardsIDs.includes(index)) {
            cardEl.classList.add('selected');
        }
        makeActivatable(cardEl, () => toggleDiscardCardSelection(index, cardEl));

        playerHandDiscard.appendChild(cardEl);
    });

    const maxDiscards = game.settings["discardMaxCards"] || 0;
    const playing = isPlayingThisRound(game);

    if (!playing) {
        cardsNeededDiscard.textContent = (game.spectators || []).includes(window.currentUsername) ? "Du schaust zu." : "Du steigst in der nächsten Runde ein.";
    } else if (alreadyDiscarded) {
        cardsNeededDiscard.textContent = newCardsCount > 0 ?
            `Deine ${newCardsCount} neue(n) Karte(n) sind markiert. Warte auf die anderen Spieler...` :
            "Warte auf die anderen Spieler...";
    } else {
        cardsNeededDiscard.textContent = `Wähle bis zu ${maxDiscards} Karte(n) zum Abwerfen aus.`;
    }

    playerHandDiscard.classList.toggle('hidden', !playing);
    submitDiscardBtn.classList.toggle('hidden', alreadyDiscarded || !playing);
    update_discardButton();
}

function update_discardButton() {
    const game = window.currentGameData;
    if (!game) return;
    const maxDiscards = game.settings["discardMaxCards"] || 0;
    submitDiscardBtn.disabled = (window.currentUsername in (game.submitted_white_cards || {})) || game.paused || pendingDiscardSubmit;
    submitDiscardBtn.textContent = selectedDiscardCardsIDs.length === 0 ?
        'Keine Karte abwerfen' :
        `Abwerfen (${selectedDiscardCardsIDs.length}/${maxDiscards})`;
}

function toggleDiscardCardSelection(index, cardEl) {
    // Blockiere während Pause / nach dem Abschicken
    const game = window.currentGameData;
    if (!game || game.paused || game.state !== 'special_discard_round' || pendingDiscardSubmit) {
        return;
    }
    const selectedIndex = selectedDiscardCardsIDs.indexOf(index);
    if (selectedIndex > -1) {
        // Deselect
        selectedDiscardCardsIDs.splice(selectedIndex, 1);
        cardEl.classList.remove('selected');
        playSfx('card_deselect');
    } else {
        playSfx('card_select');
        // Select
        selectedDiscardCardsIDs.push(index);
        cardEl.classList.add('selected');
    }

    if(selectedDiscardCardsIDs.length > (game.settings["discardMaxCards"] || 0)) {
        // remove oldest selection
        const oldestIndex = selectedDiscardCardsIDs.shift();
        const oldestCardEl = playerHandDiscard.querySelector(`.discard-card[data-index="${oldestIndex}"]`);
        if (oldestCardEl) {
            oldestCardEl.classList.remove('selected');
        }
    }

    update_discardButton();
}

function updateGameState_GameEnded(game) {
    displayState(game);
    // need: owner, final-scores, winner, player(-status), gamesettings(max punkte, max runden),
    update_ownerControls(game);
    update_titleLobby(game);
    update_scores(game);
    update_gameEnd(game);
    
    resultPhase.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    stopRoundEndTicking();
}

function update_gameEnd(game) {
    // Build winners array and sort by score descending
    let sortedScores = Object.entries(game.scores || {})
        .sort((a, b) => b[1] - a[1])
        .map(([player, score]) => [player, score]);

    //console.log("Final Scores:", sortedScores, game.scores);

    update_backToLobbyButton(game);

    if (sortedScores.length > 0) {
        let playerColor = generatePlayerColor(sortedScores[0][0]);
        gameWinner.innerHTML = `<span class="player-badge" style="background-color: ${playerColor.bgColor}; color: ${playerColor.textColor};">${escapeHtml(sortedScores[0][0])}</span>`;
    } else {
        gameWinner.textContent = 'Niemand';
    }

    finalScores.innerHTML = '';
    sortedScores.forEach(([player, score], index) => {
        const item = document.createElement('div');
        item.className = 'final-score-item';
        if (index === 0) item.classList.add('winner');
        item.innerHTML = `
            <span>${index + 1}. ${escapeHtml(player)}</span>
            <span>${score} Punkte</span>
        `;
        
        // Wende Spielerfarbe an
        applyPlayerColor(item, player);
        
        finalScores.appendChild(item);
    });

    displayRoundHistory(game.history);

}

function update_backToLobbyButton(game) {
    // Nur verbundene menschliche Mitglieder müssen bestätigen (Bots kehren nie zurück)
    const bots = game.bots || [];
    const members = (game.active_players || []).concat(game.pending_players || [], game.spectators || [])
        .filter(m => !bots.includes(m));
    const connectedMembers = members.filter(m => (game.player_status || {})[m] === 'connected');
    const returned = game.returned_to_lobby || [];
    const returnedCount = connectedMembers.filter(m => returned.includes(m)).length;

    backToLobbyBtn.textContent = "Zurück zur Lobby (" + returnedCount + "/" + connectedMembers.length + ")";
    backToLobbyBtn.disabled = returned.includes(window.currentUsername);
}

function update_resultPhase(game) {
    resultPhase.classList.remove('hidden');
    
    let winning_white_cards = game.winning_white_cards || {};
    let winningUsername = winning_white_cards.playerName;
    let winningAnswers = winning_white_cards.cards || [];

    if (!winningUsername) {
        update_question(game);
        roundWinner.textContent = "Keine Abgaben – niemand gewinnt diese Runde";
        return;
    }

    // Ersetze jedes "_____" durch die entsprechende Antwort
    questionText.innerHTML = fillBlanks((game.current_black_card || {}).card_text, winningAnswers, 'filled-answer');
    // Triggere Schaukel-Animation
    questionText.classList.add('winner-flip');

    // Benachrichtigung nur einmal pro Runde (nicht bei jedem weiteren Update im Countdown)
    const resultKey = `${game.game_id}:${game.current_round}`;
    const announce = resultKey !== lastAnnouncedResultKey;
    lastAnnouncedResultKey = resultKey;

    if(window.currentUsername === winningUsername) {
        roundWinner.textContent = "Du gewinnst diese Runde!";
        if (announce) {
            showNotification(`Du gewinnst diese Runde!`, 'success');
            playSfx('you_won_round');
        }
    } else {
        var playerColor = generatePlayerColor(winningUsername);
        roundWinner.innerHTML = `<span class="player-badge" style="background-color: ${playerColor.bgColor}; color: ${playerColor.textColor};">${escapeHtml(winningUsername)}</span> gewinnt diese Runde!`;
        if (announce) {
            showNotification(`${winningUsername} gewinnt diese Runde!`, 'success');
            playSfx('winner_pick');
        }
    }
}

function update_ownerControls(game) {
    let isOwner = window.currentUsername === game.owner;
    gameControls.classList.toggle('hidden', !isOwner);
}

function update_czarSelection(game) {

    //console.log("display czar selection", game.submitted_white_cards);
    
    votingPhase.classList.remove('hidden');
    answerOptionsList.innerHTML = '';
    let isCzar = (game.czar == window.currentUsername);
    let submitted_options = game.submitted_white_cards || {};
    let playermapping = game.player_mapping || [];
    let currentQuestion = game.current_black_card || {};

    let winner_chosen = game.winner_chosen || false;
    let current_czar_selected_player = game.current_czar_selected_player || null;

    let player_reactions = game.player_reactions || {}; // { player_index: points }

    votingPhaseTitle.textContent = isCzar ?
        (winner_chosen ? 'Du kannst die Auswahl noch ändern' : 'Wähle die beste Antwort!') 
        :
        (winner_chosen ? 'Der Czar hat gewählt...' : 'Warte während der Czar am auswählen ist...');

    playermapping.forEach((playerName, i) => {
        // Finde die Option, die zu diesem Spieler gehört
        let cards = submitted_options[playerName] || [];

        const optionEl = document.createElement('div');
        optionEl.className = 'answer-option';
        if (!isCzar) {
            optionEl.classList.add('readonly');
        }
        if(current_czar_selected_player === playerName) {
            optionEl.classList.add('selected-czar-choice');
        }

        const filledText = fillBlanks(currentQuestion.card_text, cards, 'filled-answer');
        optionEl.innerHTML = `<div class="answer-text">${filledText}</div>`;
        
        if (isCzar) {
            makeActivatable(optionEl, () => selectWinner(i, optionEl));
        } else if (playerName === window.currentUsername) {
            let ownCardLabel = document.createElement('div');
            ownCardLabel.className = 'own-card-label';
            ownCardLabel.textContent = 'Deine Karte';
            optionEl.appendChild(ownCardLabel);
        } else if (isPlayingThisRound(game)) {
            // add buttons for reactions (lach-Emoji, Daumen hoch, Daumen runter, schädel-emoji -> gibt 2,1,-1,-2 punkte) 
            let reactionsDiv = document.createElement('div');
            reactionsDiv.className = 'reaction-buttons';
            
            const reactions = [
                { emoji: '😂', points: 2 },
                { emoji: '👍', points: 1 },
                { emoji: '👎', points: -1 },
                { emoji: '💀', points: -2 }
            ];
            let currentPoints = player_reactions[i] || 0;

            reactions.forEach(reaction => {
                const btn = document.createElement('button');
                btn.className = 'reaction-button';
                btn.textContent = reaction.emoji;
                btn.title = `Gib ${reaction.points > 0 ? '+' : ''}${reaction.points} Punkte`;
                
                if(currentPoints === reaction.points) {
                    btn.classList.add('selected-reaction');
                }

                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (window.currentGameData && window.currentGameData.paused) return;
                    // Sofortiges Feedback, der Server bestätigt mit einem game_state_update
                    reactionsDiv.querySelectorAll('.reaction-button').forEach(b => b.classList.toggle('selected-reaction', b === btn));
                    socket.emit('submit_reaction', { to_player_index: i, points: reaction.points });
                    playSfx('card_select');
                });
                reactionsDiv.appendChild(btn);
            });
            
            optionEl.appendChild(reactionsDiv);
        }



        answerOptionsList.appendChild(optionEl);
    });
}


function selectWinner(index, optionEl) {
    
    // Blockiere während Pause
    const game = window.currentGameData;
    if (!game || game.paused || game.state !== 'choosing_winner') {
        return;
    }
    
    answerOptionsList.querySelectorAll('.answer-option').forEach(el => {
        el.classList.remove('selected-winner');
        el.classList.remove('winner-flip');
    });
    optionEl.classList.add('selected-winner');
    optionEl.classList.add('winner-flip');
    playSfx('card_flip');
    
    socket.emit('vote_winner', { winner_index: parseInt(index) });
}


function update_czarInfo(game) {
    // den czar text aktualisieren "Du bist Czar", "Card Czar: XYZ" etc.
    let czar = game.czar;
    // In #czar-text schreiben, damit das Span-Element erhalten bleibt
    const target = czarText || czarInfo;
    if(czar == window.currentUsername) {
        target.textContent = "Du bist der Card Czar dieser Runde!";
    } else {
        target.textContent = czar ? `Card Czar: ${czar}` : 'Card Czar: – (wird zufällig gewählt)';
    }
}

function update_question(game) {
    // die frage im schwarzen kasten aktualisieren
    let black_card = game.current_black_card || {};

    questionText.innerHTML = escapeHtml(black_card["card_text"] || '').replace(/_____/g, '<span class="blank">_____</span>');
    cardsNeeded.textContent = black_card.num_blanks || 1;
    selectionMax.textContent = black_card.num_blanks || 1;
    
}

function update_timer(game) {
    // der timer falls existiert aktualisieren oder ausblenden
    updateTimerDisplay(game.currentTimerSeconds, game.currentTimerTotalSeconds);


}

function update_scores(game) {
    // scores unter der frage + wann gewonnen text
    const maxRounds = game.settings["maxRounds"] || 50;
    const currentRound = game.current_round + 1;
    const winScore = game.settings["maxPointsToWin"] || 10;
    winScoreLabel.textContent = `Spiel bis ${winScore} Punkte oder Runde ${currentRound}/${maxRounds}`;
    winScoreLabel.style.display = 'block';

    scoresPanel.innerHTML = '';
    const maxScore = Math.max(0, ...Object.values(game.scores));

    const ownScore = game.scores[window.currentUsername];
    const ownScoreRose = typeof ownScore === 'number' && lastOwnScore !== null && ownScore > lastOwnScore;
    if (ownScoreRose) playSfx('score_up');
    lastOwnScore = typeof ownScore === 'number' ? ownScore : null;

    for (const [player, score] of Object.entries(game.scores)) {
        const item = document.createElement('div');
        item.className = 'score-item';
        if (ownScoreRose && player === window.currentUsername) {
            item.classList.add('score-bump');
        }
        if (score === maxScore && score > 0) {
            item.classList.add('leading');
        }

        let status = game.player_status[player];

        let statusIcon = '';
        if (status === 'disconnecting') {
            statusIcon = '<span class="status-indicator disconnecting" title="Verbindung unterbrochen...">⏳</span>';
        } else if (status === 'connected') {
            statusIcon = '<span class="status-indicator connected" title="Verbunden">●</span>';
        }

        item.innerHTML = `
            ${statusIcon}
            ${window.currentUsername === player ? '<span class="current-player-indicator" title="Du">(Du)</span>' : ''}
            <span class="score-name">${escapeHtml(player)}</span>
            <span class="score-value">${score}</span>
        `;
        
        // Wende Spielerfarbe an
        applyPlayerColor(item, player);
        
        scoresPanel.appendChild(item);
    }

    // Spieler, die in der nächsten Runde einsteigen
    (game.pending_players || []).forEach(player => {
        const item = document.createElement('div');
        item.className = 'score-item pending-player';
        item.title = 'Steigt in der nächsten Runde ein';
        item.innerHTML = `
            ${window.currentUsername === player ? '<span class="current-player-indicator" title="Du">(Du)</span>' : ''}
            <span class="score-name">${escapeHtml(player)}</span>
            <span class="score-value">⏳</span>
        `;
        applyPlayerColor(item, player);
        scoresPanel.appendChild(item);
    });
}


function update_gamehands(game) {
    // only update hands if hands are presented in new game data and use local currentHand to avoid overwriting selected cards
    if(game.currentPlayerCards) {
        currentHand = game.currentPlayerCards;
    }
    // Auswahl verwerfen, falls sie nicht mehr zur Hand / Frage passt
    const numBlanks = (game.current_black_card && game.current_black_card.num_blanks) || 1;
    selectedCards = selectedCards.filter(index => index < currentHand.length).slice(0, numBlanks);

    // Hand nur neu aufbauen, wenn sie sich geändert hat (sonst springt z.B. die Scroll-Position bei jedem Update)
    const signature = JSON.stringify([currentHand, game.currentPlayerNewCards || 0]);
    if (signature !== lastRenderedHandSignature || playerHand.children.length !== currentHand.length) {
        lastRenderedHandSignature = signature;
        playerHand.innerHTML = '';

        currentHand.forEach((card, index) => {
            const cardEl = document.createElement('div');
            cardEl.className = 'answer-card';
            cardEl.textContent = card;
            cardEl.dataset.index = index;
            
            markIfNewCard(cardEl, index, game);
            makeActivatable(cardEl, () => toggleCardSelection(index, cardEl));

            playerHand.appendChild(cardEl);
        });
    }
    
    syncHandSelection();
    updateSelectionUI();
}



function update_titleLobby(game) {
    gameTitle.textContent = game.settings.gameName;
}

function update_settingsLobby(game) {
    // Lade Settings über game-settings.js
    if (window.gameSettings) {
        window.gameSettings.load(game);
        window.gameSettings.updateAccess(game.owner === window.currentUsername);
    }
}

function update_joinlink(game) {
    // Update join link
    const joinUrl = `${window.location.origin}?join=${game.game_id}`;
    joinLinkInput.value = joinUrl;
}


// ########################################
//
//       Update Game Room
//
// ########################################
// Zeige basierend auf Game-State die richtigen UI-Elemente an
function updateGameRoom(game) {
    if (!game) return;
    let state = game.state; // 'lobby', 'choosing_cards', 'choosing_winner', 'countdown_next_round', 'game_ended'

    if(game.returned_to_lobby && game.returned_to_lobby.includes(window.currentUsername)) {
        state = 'lobby';
        game.state = 'lobby';
    }

    syncRoundState(game);
    onPhaseChange(game, state);

    if(state === 'lobby') {
        // zeig die lobby und aktualisiere die spielerliste, einstellungen usw.
        updateGameState_Lobby(game);
    } else if(state === "choosing_cards") {
        // zeig jedem spieler für die kartenwahl seine karten die frage usw.
        updateGameState_ChoosingCards(game);
    } else if(state === "choosing_winner") {
        // zeig jedem spieler die abgegebenen antworten in die frage integriert und lass den czar den gewinner wählen
        updateGameState_ChoosingWinner(game);
    } else if(state === "countdown_next_round") {
        // zeig jedem die gewonnene karte und den punktestand, bereite die nächste runde vor mit zentralem countdown
        updateGameState_CountdownNextRound(game);
    } else if(state === "game_ended") {
        // zeig jedem den endstand und den gewinner des spiels sowie history mit button für neues spiel
        updateGameState_GameEnded(game);
    } else if(state === "special_discard_round") {
        updateGameState_SpecialDiscardRound(game);
    }
    
}


// Sounds und Animationen beim Phasenwechsel (nur einmal pro Phase, nicht bei jedem Update)
var revealTimeout = null;
function onPhaseChange(game, state) {
    const key = `${game.game_id}:${game.current_round}:${state}`;
    if (key === lastSoundStateKey) return;
    const firstUpdate = lastSoundStateKey === null;
    lastSoundStateKey = key;
    if (state !== 'choosing_winner') stopRoundEndTicking();
    if (firstUpdate) return;

    if (state === 'choosing_winner') {
        playSfx('card_flip');
        // Antworten nacheinander aufdecken; Klasse wieder entfernen, damit Re-Renders nicht erneut animieren
        answerOptionsList.classList.add('reveal');
        clearTimeout(revealTimeout);
        revealTimeout = setTimeout(() => answerOptionsList.classList.remove('reveal'), 1200);
    } else if (state === 'choosing_cards') {
        // Fragekarte in jeder neuen Runde erneut umdrehen
        const card = questionCardsContainer.querySelector('.question-card') || questionCardsContainer;
        card.style.animation = 'none';
        void card.offsetWidth;
        card.style.animation = '';
    }
}

socket.on('game_reset_to_lobby', (game) => {
    // Zurück zur Game-Lobby
    showNotification('Spiel wurde zurückgesetzt', 'info');
    window.currentGameData = game;
    updateGameRoom(game);
});


function updateLobbyPlayerList(game) {
    //console.log("updateLobbyPlayerList:", game.active_players, game.spectators);

    let player_status = game.player_status || {};
    let spectators = game.spectators || [];
    let active_players = game.active_players || [];

    let allMembers = active_players.slice();
    allMembers = allMembers.concat(spectators);

    playersList.innerHTML = '';
    spectatorsList.innerHTML = '';

    spectatorsSection.classList.toggle('hidden', spectators.length === 0);
    addBotBtn.classList.toggle('hidden', game.owner != window.currentUsername);
    const bots = game.bots || [];

    

    allMembers.forEach(player => {

        let isCreator = (player == game.owner);
        let isCurrentPlayer = (player == window.currentUsername);
        let isSpectator = spectators.includes(player);
        let connection_status = player_status[player] || 'connected';
        let canKick = (game.owner == window.currentUsername) && (player != window.currentUsername);
        let canForceRole = (game.owner == window.currentUsername) && (player != window.currentUsername) && !bots.includes(player);
        let returned = game.returned_to_lobby || [];
        let notReturnedToLobby = !isSpectator && !bots.includes(player) && (returned.length > 0 && !returned.includes(player));

        let listObject = createListObject(player, isCreator, isCurrentPlayer, isSpectator, connection_status, canKick, canForceRole, notReturnedToLobby);

        if (isSpectator) {
            spectatorsList.appendChild(listObject);
        } else {
            playersList.appendChild(listObject);
        }
    });
}

function createListObject(name, isCreator, isCurrentPlayer, isSpectator, connection_status, canKick, canForceRole, notReturnedToLobby) {
    //console.log("createListObject:", name, isCreator, isCurrentPlayer, isSpectator, connection_status, canKick, canForceRole);

    const item = document.createElement('div');
    item.className = 'player-item' + (isSpectator ? ' spectator-item' : '');
    if(isCreator) {
        item.classList.add('creator');
    }
    if(notReturnedToLobby) {
        item.classList.add('not-resetted');
    }
    if(isCurrentPlayer) {
        item.classList.add('current-player');
    }

    // Status-Indikator
    let statusIcon = '';
    if (connection_status === 'disconnecting') {
        statusIcon = '<span class="status-indicator disconnecting" title="Verbindung unterbrochen...">⏳</span>';
    } else if (connection_status === 'connected') {
        statusIcon = '<span class="status-indicator connected" title="Verbunden">●</span>';
    }

    item.innerHTML = `
        <span>
        ${notReturnedToLobby ? '<span class="not-resetted-indicator" title="Dieser Spieler hat das Zurücksetzen in die Lobby noch nicht bestätigt.">⚠️</span>' : ''}
        ${statusIcon}${isCreator? '<span class="crown">👑</span>' : ''}${isCurrentPlayer ? '(Du)' : ''} ${escapeHtml(name)}</span>
        <span class="player-actions"></span>
    `;

    const actions = item.querySelector('.player-actions');
    function addActionButton(className, label, title, onClick) {
        const btn = document.createElement('button');
        btn.className = className;
        btn.textContent = label;
        if (title) btn.title = title;
        btn.addEventListener('click', onClick);
        actions.appendChild(btn);
    }

    // Eigene Rolle wechseln (nicht während Spiel läuft)
    if (isCurrentPlayer) {
        addActionButton('btn-toggle-role', isSpectator ? '🎮' : '👁️', isSpectator ? 'Zu Spieler wechseln' : 'Zu Zuschauer wechseln', toggleRole);
    }
    // Force-Role Button für Creator bei anderen Spielern (nur in Lobby)
    if (!isCurrentPlayer && canForceRole) {
        addActionButton('btn-force-role', isSpectator ? '🎮' : '👁️', isSpectator ? 'Zu Spieler verschieben' : 'Zu Zuschauer verschieben', () => forceRole(name));
    }
    // Kick-Button für Creator (nur wenn nicht selbst)
    if (canKick) {
        addActionButton('btn-kick', 'Kick', null, () => kickPlayer(name));
    }

    // Wende Spielerfarbe an
    applyPlayerColor(item, name);
    return item;
}



function displayRoundHistory(history) {
    const container = document.getElementById('round-history-container');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (!history || history.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #999;">Keine Runden gespielt???</p>';
        return;
    }

    let highestReactionPoints = 0;
    let lowestReactionPoints = 0;

    history.forEach((round) => {
        let reaction_points = round.reaction_points || 0;
        if(reaction_points > highestReactionPoints) {
            highestReactionPoints = reaction_points;
        }
        if(reaction_points < lowestReactionPoints) {
            lowestReactionPoints = reaction_points;
        }
    });
    
    // Zeige Runden in umgekehrter Reihenfolge (neueste zuerst)
    history.slice().reverse().forEach((round) => {
        const card = document.createElement('div');
        card.className = 'history-card';
        
        // Fülle die Frage mit den gewinnenden Antworten
        let filledQuestion = escapeHtml((round.black_card || {}).card_text || '');

        (round.winning_cards || []).forEach(answer => {
            filledQuestion = filledQuestion.replace('_____', `<span class="filled-answer">${escapeHtml(answer)}</span>`);
        });

        const czarColors = generatePlayerColor(round.czar || '[AUTOMATIC]');
        const winnerColors = generatePlayerColor(round.playerName);
        
        // Highlight reaction points if this round has the highest
        let isMaxReaction = (round.reaction_points || 0) === highestReactionPoints && highestReactionPoints > 0;
        let isMinReaction = (round.reaction_points || 0) === lowestReactionPoints && lowestReactionPoints < 0;
        card.innerHTML = `
            <div class="history-card-header">
                <span class="round-number">Runde ${round.round+1}</span>
                <p${isMaxReaction ? ' class="highlight-max-reaction-points"' : (isMinReaction ? ' class="highlight-min-reaction-points"' : '')}>Reaktionspunkte: ${round.reaction_points || 0} </p>
            </div>
            <div class="history-question-filled">
                ${filledQuestion}
            </div>
            <div class="history-meta">
                <div class="history-meta-item">
                    <span>👑</span>
                    <span class="player-badge" style="background-color: ${czarColors.bgColor}; color: ${czarColors.textColor};"><strong>${escapeHtml(round.czar || '[AUTOMATIC]')}</strong></span>
                </div>
                <div class="history-meta-item">
                    <span>🏆</span>
                    <span class="player-badge" style="background-color: ${winnerColors.bgColor}; color: ${winnerColors.textColor};"><strong>${escapeHtml(round.playerName)}</strong></span>
                </div>
            </div>
        `;
        
        container.appendChild(card);
    });
}

const toggleLinkBtn = document.getElementById('toggle-link-btn');
let linkVisible = false;
toggleLinkBtn.addEventListener('click', function() {
    setInviteLinkVisibility(!linkVisible);
});

function setInviteLinkVisibility(visible) {
    linkVisible = visible;
    if (linkVisible) {
        joinLinkInput.type = 'text';
        toggleLinkBtn.textContent = 'Verstecken';
    } else {
        joinLinkInput.type = 'password';
        toggleLinkBtn.textContent = 'Anzeigen';
    }
}

// Fallback für unsichere Kontexte (http), in denen navigator.clipboard fehlt
function copyLinkFallback() {
    const previousType = joinLinkInput.type;
    joinLinkInput.type = 'text'; // Passwort-Felder lassen sich nicht kopieren
    joinLinkInput.select();
    joinLinkInput.setSelectionRange(0, joinLinkInput.value.length);
    let ok = false;
    try {
        ok = document.execCommand('copy');
    } catch (e) {
        ok = false;
    }
    joinLinkInput.type = previousType;
    window.getSelection()?.removeAllRanges();
    return ok;
}

copyLinkBtn.addEventListener('click', async () => {
    let ok = false;
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(joinLinkInput.value);
            ok = true;
        } catch (e) {
            ok = false;
        }
    }
    if (!ok) {
        ok = copyLinkFallback();
    }
    if (ok) {
        showNotification('Link kopiert!', 'success');
    } else {
        setInviteLinkVisibility(true);
        showNotification('Kopieren nicht möglich – bitte den Link manuell kopieren', 'error');
    }
});

// Kick Player Function
async function kickPlayer(username) {
    const isBot = window.currentGameData && (window.currentGameData.bots || []).includes(username);
    if (isBot) {
        socket.emit('kick_player', { username: username });
        return;
    }
    if (await customConfirm(`${username} wird aus dem Spiel entfernt.`, `Spieler ${username} entfernen?`)) {
        socket.emit('kick_player', { username: username });
    }
}

// Toggle zwischen Spieler und Spectator
function toggleRole() {
    socket.emit('toggle_role');
}

// Force Role Change (nur für Creator)
function forceRole(username) {
    socket.emit('force_role', { username: username });
}

socket.on('role_changed', (data) => {
    window.currentGameData = data.game;
    updateGameRoom(data.game);
    
    // Notification
    if (data.forced_by && data.forced_by === window.currentUsername) {
        showNotification(`${data.username} ist jetzt ${data.role}`, 'success');
    } else if (data.username === window.currentUsername) {
        if (data.forced_by) {
            showNotification(`Deine Rolle wurde von ${data.forced_by} zu ${data.role} geändert`, 'warning');
        } else {
            showNotification(`Du bist jetzt ${data.role}`, 'success');
        }
    } else {
        showNotification(`${data.username} ist jetzt ${data.role}`, 'info');
    }
});

socket.on('game_started', (game) => {
    // Update Creator info
    window.currentGameData = game;
    updateGameRoom(game);
});

socket.on('left_game', () => {
    resetLocalGameState();
    window.ui.showServerLobby();
});

// Player submitted
socket.on('player_submitted', (data) => {
    if (!window.currentGameData) return;
    // Czar und Spectator sehen zusätzlich den Abgabestatus
    update_czarDeliveryInfo(data.submitted_count, data.total_players);
    if (data.username === window.currentUsername) {
        showNotification('Karten abgegeben!', 'success');
    } else {
        showNotification(`${data.username} hat abgegeben`, 'info');
    }
});

function update_czarWaitingTitle(game) {
    if (game.czar == window.currentUsername) {
        czarWaitingTitle.textContent = 'Du bist der Card Czar!';
        czarWaitingMessage.textContent = 'Warte, während die anderen Spieler ihre Karten auswählen...';
    } else if ((game.pending_players || []).includes(window.currentUsername)) {
        czarWaitingTitle.textContent = 'Gleich geht\'s los!';
        czarWaitingMessage.textContent = 'Du steigst in der nächsten Runde ein.';
    } else {
        czarWaitingTitle.textContent = 'Du schaust zu';
        czarWaitingMessage.textContent = 'Die Spieler wählen gerade ihre Karten aus...';
    }
    czarWaitingMessage.classList.remove('hidden');
}

function update_czarDeliveryInfo(submitted_count, total_players) {
    submissionStatus.textContent = `${submitted_count} von ${total_players} Spielern haben abgegeben`;
}

window.ui.showGameScreen = showGameScreen;