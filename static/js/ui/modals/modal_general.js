

// Schließen-Funktionen je Modal (für Escape/Klick auf den Hintergrund), Standard: hideModal
const modalClosers = new Map();

function showModal(modal) {
    // Nicht alle Modals unsichtbar machen, sie könnten übereinander liegen
    modal.classList.add('active');
}

function hideModal(modal) {
    modal.classList.remove('active');
}

function hideAllModals() {
    document.querySelectorAll('.modal').forEach(modal => hideModal(modal));
}

function setModalCloser(modal, closeFn) {
    modalClosers.set(modal, closeFn);
}

function closeModal(modal) {
    const closeFn = modalClosers.get(modal);
    if (closeFn) {
        closeFn();
    } else {
        hideModal(modal);
    }
}

// Escape schließt das oberste offene Modal (nicht, wenn gerade ein Bestätigungsdialog offen ist)
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('.custom-confirm-overlay.active')) {
        return;
    }
    const openModals = document.querySelectorAll('.modal.active');
    if (openModals.length > 0) {
        closeModal(openModals[openModals.length - 1]);
    }
});

// Klick auf den Hintergrund schließt das Modal. Nur wenn der Klick dort auch begonnen hat,
// damit z.B. Text markieren im Eingabefeld und Loslassen daneben das Modal nicht schließt
document.querySelectorAll('.modal').forEach(modal => {
    let pressStartedOnBackdrop = false;
    modal.addEventListener('pointerdown', (e) => {
        pressStartedOnBackdrop = e.target === modal;
    });
    modal.addEventListener('click', (e) => {
        if (e.target === modal && pressStartedOnBackdrop) {
            closeModal(modal);
        }
        pressStartedOnBackdrop = false;
    });
});

window.ui.showModal = showModal;
window.ui.hideModal = hideModal;
window.ui.hideAllModals = hideAllModals;
window.ui.setModalCloser = setModalCloser;
