const joinGameModal = document.getElementById('join-game-modal');

const joinGameName = document.getElementById('join-game-name');

const joinAsSpectatorCheckbox = document.getElementById('join-as-spectator');

const joinPasswordGroup = document.getElementById('join-password-group');
const joinPasswordInput = document.getElementById('join-password-input');

const joinGameConfirm = document.getElementById('join-game-confirm');
const joinGameCancel = document.getElementById('join-game-cancel');

var selectedGameForJoin = null;

function showJoinGameModal(game) {
    window.ui.hideAllModals(); // es kann kein anderes Modal offen sein

    selectedGameForJoin = game;

    let gameStarted = game.started || false;
    
    joinGameName.textContent = `Beitritt zu: ${game.name}${gameStarted ? ' (läuft bereits)' : ''}`;

    if (game.has_password) {
        joinPasswordGroup.classList.remove('hidden');
        joinPasswordInput.value = '';
    } else {
        joinPasswordGroup.classList.add('hidden');
    }

    showModal(joinGameModal);

    // Passwortfeld direkt fokussieren (nicht auf Touch-Geräten wegen der Tastatur)
    if (game.has_password && !isTouchDevice) {
        joinPasswordInput.focus();
    }
}

function hideJoinGameModal() {
    window.ui.hideModal(joinGameModal);

    // Spectator-Checkbox zurücksetzen
    joinAsSpectatorCheckbox.checked = false;

    // Passwortfeld zurücksetzen
    joinPasswordGroup.classList.add('hidden');
    joinPasswordInput.value = '';

    selectedGameForJoin = null;
}



function submitJoinGame() {
    // Kein Spiel ausgewählt (Modal schon geschlossen, Doppelklick)
    if (!selectedGameForJoin) {
        return;
    }
    const password = joinPasswordInput.value.trim();
    const isSpectator = joinAsSpectatorCheckbox.checked;
    
    socket.emit('join_game', {
        game_id: selectedGameForJoin.id,
        password,
        is_spectator: isSpectator
    });

    window.ui.hideJoinGameModal();
}

joinGameConfirm.addEventListener('click', submitJoinGame);

// Enter im Passwortfeld tritt bei
joinPasswordInput.enterKeyHint = 'go';
joinPasswordInput.setAttribute('autocomplete', 'off');
joinPasswordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        submitJoinGame();
    }
});

joinGameCancel.addEventListener('click', () => {
    window.ui.hideJoinGameModal();
});

window.ui.setModalCloser(joinGameModal, hideJoinGameModal);

window.ui.showJoinGameModal = showJoinGameModal;
window.ui.hideJoinGameModal = hideJoinGameModal;