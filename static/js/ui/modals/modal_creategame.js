const createGameModal = document.getElementById('create-game-modal');

const gameNameInput = document.getElementById('game-name-input');
const gamePublicCheckbox = document.getElementById('game-public-checkbox');
const gamePasswordInput = document.getElementById('game-password-input');
const createGameConfirm = document.getElementById('create-game-confirm');
const createGameCancel = document.getElementById('create-game-cancel');


function showCreateGameModal() {
    window.ui.hideAllModals(); // es kann kein anderes Modal offen sein

    // maxlength greift bei per Script gesetzten Werten nicht
    gameNameInput.value = `${window.currentUsername}'s Spiel`.slice(0, 30);
    gamePublicCheckbox.checked = true;
    gamePasswordInput.value = '';

    window.ui.showModal(createGameModal);

    // Auf Touch-Geräten nicht fokussieren, sonst verdeckt die Tastatur das Modal
    if (!isTouchDevice) {
        gameNameInput.focus();
        gameNameInput.select();
    }
}

function hideCreateGameModal() {
    window.ui.hideModal(createGameModal);
}


function submitCreateGame() {
    // Doppelte Erstellung verhindern (z.B. Enter + Klick)
    if (!createGameModal.classList.contains('active')) {
        return;
    }
    const name = gameNameInput.value.trim() || 'Neues Spiel';
    const isPublic = gamePublicCheckbox.checked;
    const password = gamePasswordInput.value.trim();
    
    socket.emit('create_game', {
        name: name,
        is_public: isPublic,
        password: password
    });
    
    window.ui.hideCreateGameModal();
}

createGameConfirm.addEventListener('click', submitCreateGame);

// Enter in den Eingabefeldern erstellt das Spiel
[gameNameInput, gamePasswordInput].forEach(input => {
    input.enterKeyHint = 'done';
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            submitCreateGame();
        }
    });
});
gamePasswordInput.setAttribute('autocomplete', 'new-password');

createGameCancel.addEventListener('click', () => {
    window.ui.hideCreateGameModal();
});


window.ui.setModalCloser(createGameModal, hideCreateGameModal);

window.ui.showCreateGameModal = showCreateGameModal;
window.ui.hideCreateGameModal = hideCreateGameModal;
