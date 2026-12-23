let wakeLock = null;
let wakeLockPending = false;

async function enableWakeLock() {
  if (!("wakeLock" in navigator)) {
    return;
  }
  // Nur im sichtbaren Tab möglich; keinen zweiten Lock anfordern, solange einer aktiv ist
  if (document.visibilityState !== "visible" || wakeLockPending || (wakeLock && !wakeLock.released)) {
    return;
  }
  wakeLockPending = true;
  try {
    wakeLock = await navigator.wakeLock.request("screen");

    wakeLock.addEventListener("release", () => {
      console.log("Wake Lock wurde freigegeben");
    });

    console.log("Wake Lock aktiv");
  } catch (err) {
    console.error(`${err.name}, ${err.message}`);
  } finally {
    wakeLockPending = false;
  }
}

enableWakeLock();

// Der Browser gibt den Wake Lock frei, sobald der Tab versteckt wird -> neu anfordern
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    enableWakeLock();
  }
});

// Manche Browser verlangen eine Nutzeraktion -> beim ersten Tippen/Klick erneut versuchen
document.addEventListener("pointerdown", enableWakeLock, { passive: true });
