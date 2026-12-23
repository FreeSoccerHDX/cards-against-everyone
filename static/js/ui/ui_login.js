const loginScreen = document.getElementById('login-screen');

const usernameInput = document.getElementById('username-input');
const usernameSubmit = document.getElementById('username-submit');
const usernameError = document.getElementById('username-error');

// Globale Variablen
window.currentUsername = null;

getRandomFunnyName();

function showLoginScreen() {
    window.ui.showScreen(loginScreen);
}

function resetAllData() {
    usernameInput.value = '';
    usernameError.textContent = '';
}

// LocalStorage für Reconnect: Session-Token vom Server
// Kopie im Speicher, damit Reconnects auch ohne localStorage (privater Modus) klappen
var sessionToken = null;
function saveToken(token) {
    sessionToken = token;
    safeStorage.set('cae_token', token);
}
function getSavedToken() {
    return sessionToken || safeStorage.get('cae_token');
}
function clearSavedToken() {
    sessionToken = null;
    safeStorage.remove('cae_token');
}
// Alter Eintrag aus Versionen ohne Token
safeStorage.remove('cae_username');

// Mobile Tastatur: "Los"-Taste statt Zeilenumbruch, keine Autokorrektur im Namen
usernameInput.enterKeyHint = 'go';
usernameInput.setAttribute('autocomplete', 'off');
usernameInput.setAttribute('autocorrect', 'off');
usernameInput.spellcheck = false;

// Kein Autofokus auf Touch-Geräten (Tastatur springt auf) oder wenn die Sitzung gleich wiederhergestellt wird
if (isTouchDevice || getSavedToken()) {
    usernameInput.removeAttribute('autofocus');
    usernameInput.blur();
}


// Socket Events
socket.on('username_set', (data) => {
    console.log("Username set:", data, data.username);
    window.currentUsername = data.username;
    saveToken(data.token);
    currentUsernameDisplay.textContent = window.currentUsername;
    usernameError.textContent = '';

    if(!data.hasGame) {
        window.currentGameData = null;
    }

    // Prüfe ob Join-Link vorhanden ist (auch wenn man schon in einem Spiel ist:
    // die Antwort kommt nach 'reconnected', dort wird das aktuelle Spiel erkannt)
    if (joinGameId) {
        // Hole erst Spielinformationen
        socket.emit('get_game_info_link_join', { game_id: joinGameId });
        joinGameId = null; // Nur einmal versuchen
        clearUrlParams();
    } else if (!data.hasGame) {
        window.ui.showServerLobby();
    }
});

socket.on('username_error', (data) => {
    usernameError.textContent = data.message;
    showNotification(data.message, 'error');
});

// Username Screen
usernameSubmit.addEventListener('click', submitUsername);
usernameInput.addEventListener('keydown', (e) => {
    // isComposing: Enter bestätigt bei IME-/Handy-Tastaturen erst die Eingabe
    if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        submitUsername();
    }
});

function submitUsername() {
    let username = usernameInput.value.trim();
    
    if (!username) {
        usernameError.textContent = 'Bitte gib einen Namen ein';
        return;
    }
    
    // Ersetze mehrfache Leerzeichen durch ein einzelnes
    username = username.replace(/\s+/g, ' ');
    
    // Prüfe Länge (min 2, max 30 Zeichen) - in Zeichen wie der Server, nicht UTF-16-Einheiten (Emojis)
    const length = Array.from(username).length;
    if (length < 2) {
        usernameError.textContent = 'Der Name muss mindestens 2 Zeichen lang sein';
        return;
    }
    
    if (length > 30) {
        usernameError.textContent = 'Der Name darf maximal 30 Zeichen lang sein (aktuell: ' + length + ')';
        return;
    }
    
    // Update input field mit bereinigtem Namen
    usernameInput.value = username;
    
    socket.emit('set_username', { username });
}

window.ui.showLoginScreen = showLoginScreen;
window.ui.resetAllData = resetAllData;
window.ui.saveToken = saveToken;
window.ui.getSavedToken = getSavedToken;
window.ui.clearSavedToken = clearSavedToken;