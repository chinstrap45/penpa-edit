// Start-up: the page's boot and its event listeners. The handlers are in main_keys.js and main_pointer.js.

function pauseSolveTimer() {
    pu.show_pause_layer();
    sw_timer.pause();
}

function startSolveTimer() {
    pu.hide_pause_layer();
    sw_timer.start({ precision: 'secondTenths' });
}

onload = async function() {
    // caneff: the Setter page's puzzle may come from its Saved puzzles, which boot() reads from the address, so that is settled
    // first. The page counts as booting from here, as solve.html's check at `pageshow` asks.
    if (window.solvePage?.setterPage) {
        window.solvePage.bootStarted = true;
        await SavedPuzzles.beforeBoot();
    }

    // Detect mobile or Ipad beforing booting
    var ua = navigator.userAgent;
    let is_iPad = (!(ua.toLowerCase().match("iphone")) && ua.maxTouchPoints > 1);
    let is_iPad2 = (navigator.platform === "MacIntel" && typeof navigator.standalone !== "undefined");
    let is_iPad3 = (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    if (ua.indexOf('iPhone') > 0 || ua.indexOf('Android') > 0 && ua.indexOf('Mobile') > 0) {
        ondown_key = "touchstart";
    } else if (ua.indexOf('iPad') > 0 || ua.indexOf('Android') > 0 || is_iPad || is_iPad2 || is_iPad3) {
        ondown_key = "touchstart";
    } else {
        ondown_key = "mousedown";
    }

    // caneff: engine_bridge.js defines `aroundBoot`, the solve UI's work round boot(); the engine runs without it
    (window.aroundBoot ?? ((run) => run()))(boot).catch(bootFailed);

    document.addEventListener("beforeunload", function(eve) {
        eve.returnValue = "Move page.";
    }, {passive: false});

    //canvas
    canvas.addEventListener("touchend", onUp, {passive: false});
    canvas.addEventListener("mouseup", onUp, {passive: false});
    canvas.addEventListener("touchmove", onMove, {passive: false});
    canvas.addEventListener("mousemove", onMove, {passive: false});
    canvas.addEventListener("mouseout", onOut, {passive: false});
    canvas.addEventListener("contextmenu", onContextmenu, {passive: false});
    // caneff: engine_bridge_clock.js defines `gateKeyHandler`, which answers or holds back a key before its handler; the engine runs without it
    const gated = window.gateKeyHandler ?? ((handler) => handler);
    document.addEventListener("keydown", gated(onKeyDown), {passive: false});
    document.addEventListener("keyup", gated(onKeyUp), {passive: false});

    // Click event
    document.addEventListener("touchstart", window_click, {passive: false});
    document.addEventListener("mousedown", window_click, {passive: false});

    // Double click to select all of a certain element
    document.addEventListener("dblclick", window_dblclick, {passive: false});

    window.addEventListener('beforeunload', function(e) {
        if (UserSettings.reload_button) {
            // Cancel the event
            e.preventDefault(); // If you prevent default behavior in Mozilla Firefox prompt will always be shown
            // Chrome requires returnValue to be set
            e.returnValue = '';
        }
        PenpaProgress.save();
    });

    document.addEventListener("visibilitychange", function() {
        if (document.visibilityState === "hidden") {
            PenpaProgress.save();
        }
    });


    // Pause/unpause when tab loses focus
    let autopaused = false;
    document.addEventListener("visibilitychange", () => {
        // Only change pause state if we're not already paused
        let pause_canvas = document.getElementById("pause_canvas");
        if (pause_canvas.style.display !== "none")
            return;

        if (document.visibilityState === "visible") {
            if (autopaused) {
                sw_timer.start();
                autopaused = false;
            }
        } else if (sw_timer.isRunning()) {
            sw_timer.pause();
            autopaused = true;
        }
    });
};
