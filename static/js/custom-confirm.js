// Custom Confirm Dialog
// Abbrechen-Funktion des aktuell offenen Dialogs (ein neuer Dialog bricht den alten ab)
let cancelActiveConfirm = null;

function customConfirm(message, title = 'Bestätigung erforderlich') {
    // Offenen Dialog abbrechen, sonst würden beide Promises mit einem Klick aufgelöst
    if (cancelActiveConfirm) {
        cancelActiveConfirm();
    }

    return new Promise((resolve) => {
        const overlay = document.getElementById('custom-confirm-overlay');
        const titleEl = document.getElementById('custom-confirm-title');
        const messageEl = document.getElementById('custom-confirm-message');
        const okBtn = document.getElementById('custom-confirm-ok');
        const cancelBtn = document.getElementById('custom-confirm-cancel');
        const previousFocus = document.activeElement;

        titleEl.textContent = title;
        messageEl.textContent = message;
        overlay.classList.add('active');
        // Fokus auf "Abbrechen": Enter/Leertaste bestätigt nicht versehentlich
        cancelBtn.focus();

        const handleOk = () => {
            cleanup();
            resolve(true);
        };

        const handleCancel = () => {
            cleanup();
            resolve(false);
        };

        const handleEscape = (e) => {
            if (e.key === 'Escape') {
                e.stopImmediatePropagation();
                handleCancel();
            }
        };

        // Klick auf den Hintergrund bricht ab
        const handleBackdrop = (e) => {
            if (e.target === overlay) {
                handleCancel();
            }
        };

        const cleanup = () => {
            overlay.classList.remove('active');
            okBtn.removeEventListener('click', handleOk);
            cancelBtn.removeEventListener('click', handleCancel);
            overlay.removeEventListener('click', handleBackdrop);
            document.removeEventListener('keydown', handleEscape, true);
            cancelActiveConfirm = null;
            if (previousFocus && previousFocus.focus && document.contains(previousFocus)) {
                previousFocus.focus();
            }
        };

        okBtn.addEventListener('click', handleOk);
        cancelBtn.addEventListener('click', handleCancel);
        overlay.addEventListener('click', handleBackdrop);
        // Capture-Phase: Escape soll nur den Dialog schließen, nicht zusätzlich ein Modal darunter
        document.addEventListener('keydown', handleEscape, true);
        cancelActiveConfirm = handleCancel;
    });
}
