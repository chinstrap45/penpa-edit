// The keyboard: the modifier tests, and what a key-down and a key-up do to the board. main.js adds the listeners.
// Including meta allows CMD to work on Mac
let isCtrlKeyHeld = e => e.ctrlKey || e.metaKey;
let isCtrlKeyPressed = key => key === "Control" || key === "Meta";
let isShiftKeyHeld = e => e.shiftKey;
let isShiftKeyPressed = key => key === "Shift";
let isAltKeyHeld = e => e.altKey;

const MULTICOLOR_REMAP = [10, 1, 8, 3, 4, 2, 5, 6, 7, 9, 0, 11, 12];

let present_submode = null;
let ctrl_counter = 0;
let shift_counter = 0;
let shift_numkey = false;
let shift_release_time = -1e5;
let shift_time_limit = 15; // milliseconds
let number_release_time = -1e5;
let number_release_limit = 300; // milliseconds
let previousdigit1 = false;

// Allow typing as usual when appropriate.
const targetTypes = {
    "number": 1,
    "text": 1
};

const targetIDs = {
    "saveinforules": 1
};

// The characters a key types.
const str_num = "1234567890";
const str_alph_low = "abcdefghijklmnopqrstuvwxyz";
const str_alph_up = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const str_sym = "!\"#$%&\'()-=^~|@[];+:*,.<>/?_£§¤\\{}";

function onKeyDown(e) {
    // Allow normal typing in these cases and bail on special handling.
    if (targetTypes[e.target.type] || targetIDs[e.target.id]) {
        return;
    }

    var key = e.key;

    if (checkFunctionKeys(e, key)) {
        return;
    }

    var keycode = e.keyCode;
    var code = e.code;

    // check for caps lock
    var capslock = false;
    if ((str_alph_up.indexOf(key) != -1 && !isShiftKeyHeld(e)) ||
        (str_alph_low.indexOf(key) != -1 && isShiftKeyHeld(e))) {
        capslock = true;
    }

    if ((Date.now() - shift_release_time) < shift_time_limit) {
        shift_counter = 1;
        pu.submode_hold("sudoku", "2");
        shift_release_time = -1e5;
    }

    // shortcut to styles in surface mode
    if (pu.mode[pu.mode.qa].edit_mode === "surface" &&
        str_num.indexOf(key) != -1 &&
        previousdigit1 &&
        ((Date.now() - number_release_time) < number_release_limit)) {
        key = 1 + key;
        number_release_time = -1e5;
    }

    if (key === '?' &&
        pu.mode[pu.mode.qa].edit_mode !== "number" &&
        pu.mode[pu.mode.qa].edit_mode !== "sudoku") {
        e.returnValue = false;
        return;
    }

    // keylocation 3 indicates numlock is ON and number pad is being used
    const keylocation = e.location;

    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") { //arrow
        if (pu.mode[pu.mode.qa].edit_mode === "sudoku" && keylocation === 3) {
            // Skip arrow behavior deliberately for sudoku numpad usage.
        } else {
            pu.key_arrow(key, isCtrlKeyHeld(e) || isShiftKeyHeld(e));
            e.returnValue = false;
        }
    }

    if (key === 'Escape') {
        pu.selection = [];
        pu.redraw();
        e.returnValue = false;
        return false;
    }

    if (pu.mode[pu.mode.qa].edit_mode === "sudoku") {
        key = onSudokuKeyDown(e, key, keycode);
    }

    if (!isCtrlKeyHeld(e) && !isAltKeyHeld(e)) {
        typeKey(e, key, keycode, code, capslock);
    }

    onAltNumber(e, keycode);

    // Map ctrl-shift-z to ctrl-y
    if (isCtrlKeyHeld(e) && isShiftKeyHeld(e) && !isAltKeyHeld(e) && (key === "z" || key === "Z")) {
        if (!pu.undoredo_disable) {
            pu.redo();
        }
        e.returnValue = false;
        return;
    }

    if (isCtrlKeyHeld(e) && !isShiftKeyHeld(e) && !isAltKeyHeld(e)) {
        onCtrlKey(e, key, code);
    }

    pickSurfaceStyle(e, key);
}

// Sudoku mode's holds: Shift lends Corner and Ctrl lends Centre. Answers the key, which Shift changes on the number pad.
function onSudokuKeyDown(e, key, keycode) {
    // keylocation 3 indicates numlock is ON and number pad is being used
    const keylocation = e.location;

    // For shift shortcut in Sudoku mode, modify the numpad keys
    if (keylocation === 3 && !isShiftKeyPressed(key) && !isCtrlKeyHeld(e) && !isAltKeyHeld(e)) {
        const numpadMap = {
            45: "0",
            35: "1",
            40: "2",
            34: "3",
            37: "4",
            12: "5",
            39: "6",
            36: "7",
            38: "8",
            33: "9"
        };
        if (numpadMap[keycode]) {
            key = numpadMap[keycode];
            shift_numkey = true;
        }
    }

    if (isShiftKeyPressed(key)) {
        shift_counter = shift_counter + 1;

        if (shift_counter === 1 && !isCtrlKeyHeld(e) && !isAltKeyHeld(e)) {
            present_submode = pu.mode[pu.mode.qa]["sudoku"][0];
            if (present_submode !== 2) {
                pu.submode_hold("sudoku", "2");
            }
            e.returnValue = false;
        }
    }

    if (isCtrlKeyPressed(key)) {
        ctrl_counter = ctrl_counter + 1;

        if (ctrl_counter === 1 && !isShiftKeyHeld(e) && !isAltKeyHeld(e)) {
            present_submode = pu.mode[pu.mode.qa]["sudoku"][0];
            if (present_submode !== 3) {
                pu.submode_hold("sudoku", "3");
            }
            e.returnValue = false;
        }
    }

    if (isCtrlKeyHeld(e) && (keycode === 46 || (keycode === 8))) {
        // 46 is for Enter, 8 is for backspace which behaves as Enter for Mac Devices. Since Penpa doesnt use backspace in
        // Sudoku mode, I have assigned it to Delete
        pu.key_space(keycode, isShiftKeyHeld(e), isCtrlKeyHeld(e));
        e.returnValue = false;
    }

    return key;
}

// A key with neither Ctrl nor Alt held: a digit, letter or symbol is written, and Space, Delete and Backspace erase.
function typeKey(e, key, keycode, code, capslock) {
    if (isShiftKeyHeld(e) && key === " ") {
        pu.key_number(key);
        e.returnValue = false;
    } else if (str_num.indexOf(key) != -1 ||
        str_alph_low.indexOf(key) != -1 ||
        str_alph_up.indexOf(key) != -1 ||
        str_sym.indexOf(key) != -1 ||
        (keycode >= 48 && keycode <= 57)) {
        e.preventDefault();
        if (isShiftKeyHeld(e) && pu.mode[pu.mode.qa].edit_mode === "sudoku") {
            if (!capslock && keycode >= 65 && keycode <= 90) {
                keycode = keycode + 32;
            }
            pu.key_number(String.fromCharCode(keycode));
        } else if (shift_numkey && pu.mode[pu.mode.qa].edit_mode === "sudoku") {
            pu.key_number(key);
            shift_numkey = false;
        } else {
            key = digitOfCode(code, key);
            // Remap color numbers to match the weird out-of-order colors of surface
            if (pu.mode[pu.mode.qa].edit_mode === "multicolor" &&
                key >= 0 && key <= MULTICOLOR_REMAP.length) {
                key = MULTICOLOR_REMAP[key];
                pu.stylemode_check('surface', key);
            }
            pu.key_number(key);
        }
    } else if (key === " " || keycode === 46 || (keycode === 8 && pu.mode[pu.mode.qa].edit_mode === "sudoku")) {
        // 46 is for Enter, 8 is for backspace which behaves as Enter for Mac Devices. Since Penpa doesnt use backspace in
        // Sudoku mode, I have assigned it to Delete
        pu.key_space(keycode, isShiftKeyHeld(e), isCtrlKeyHeld(e));
        e.returnValue = false;
    } else if (key === "Backspace") {
        pu.key_backspace();
        e.returnValue = false;
    }
}

function onAltNumber(e, keycode) {
    // Alt-number in multicolor mode goes to secondary colors (10 + n)
    if (isAltKeyHeld(e) && !isCtrlKeyHeld(e) && !isShiftKeyHeld(e) &&
        pu.mode[pu.mode.qa].edit_mode === "multicolor" && keycode >= 48 && keycode <= 57) {
        // Subtract ASCII 0 and add in the 10 offset
        let key = keycode - 48 + 10;
        if (key >= 0 && key <= MULTICOLOR_REMAP.length) {
            // Remap color numbers to match the weird out-of-order colors of surface
            key = MULTICOLOR_REMAP[key];
            pu.stylemode_check('surface', key);
            pu.key_number(key);
        }
    }
}

// A key with Ctrl alone held: select all, undo, redo and Sudoku's centre marks.
function onCtrlKey(e, key, code) {
    if (!isCtrlKeyPressed(key)) {
        key = digitOfCode(code, key);
        switch (key) {
            case "a": //Ctrl+a
            case "A":
                // Don't trigger ctrl-a sequence if a target is selected (eg a textbox)
                if (e.target.id !== "") {
                    e.returnValue = true;
                    break;
                }
                pu.selection = pu.centerlist.slice();
                pu.redraw();
                e.returnValue = false;
                break;
            case "y": //Ctrl+y
            case "Y":
                if (!pu.undoredo_disable) {
                    pu.redo();
                }
                e.returnValue = false;
                break;
            case "z": //Ctrl+z
            case "Z":
                if (!pu.undoredo_disable) {
                    pu.undo();
                }
                e.returnValue = false;
                break;
            case " ": //Ctrl+space
                pu.key_shiftspace();
                e.returnValue = false;
                break;
            case "0":
            case "1":
            case "2":
            case "3":
            case "4":
            case "5":
            case "6":
            case "7":
            case "8":
            case "9":
                if (pu.mode[pu.mode.qa].edit_mode === "sudoku") {
                    e.preventDefault();
                }
                pu.key_number(key);
                e.returnValue = false;
                break;
        }
    } else {
        e.returnValue = false;
    }
}

// Surface mode: a digit picks a style.
function pickSurfaceStyle(e, key) {
    // caneff: the surface style each key picks
    const surfaceKeys = { "1": 1, "2": 8, "3": 3, "4": 4, "5": 2, "6": 5, "7": 6, "8": 7, "9": 9, "0": 10, "11": 11, "12": 12 };

    if (!isCtrlKeyHeld(e) && pu.mode[pu.mode.qa].edit_mode === "surface") {
        const style = surfaceKeys[key];

        if (style) {
            if (pu.mode[pu.mode.qa].surface[1] !== style) {
                pu.stylemode_check('surface', String(style));
                e.preventDefault();
            }
        }

        e.returnValue = false;
    }
}

// The digit on the key `code` names, else `key`. Outside Sudoku mode `key` stays.
function digitOfCode(code, key) {
    const digit = /^Digit(\d)$/.exec(code)?.[1];
    return digit !== undefined && pu.mode[pu.mode.qa].edit_mode === "sudoku" ? digit : key;
}

function checkFunctionKeys(e, key) {
    // caneff: F2 and F3 switch the Setter page's layer
    if ((key === "F2" || key === "F3") && window.solvePage?.setterPage) {
        engine.setLayer(key === "F2" ? "problem" : "solution");
        e.returnValue = false;
        return true;
    }

    if (key === "F4") { //function_key
        if (sw_timer.isPaused()) {
            startSolveTimer();
        } else {
            pauseSolveTimer();
        }
        e.returnValue = false;
        return true;
    }

    if (key === "F12") {
        return true;
    }

    return false;
}

// caneff: ends the hold `key` lent, as its key-up would, but leaves no release stamp: a key-down right after is no
// quick release-and-type
function releaseSudokuHold(key) {
    if (pu.mode[pu.mode.qa].edit_mode !== "sudoku") return;
    if (present_submode) {
        pu.submode_hold("sudoku", present_submode);
    }
    if (isShiftKeyPressed(key)) {
        shift_counter = 0;
        shift_release_time = -1e5;
    } else {
        ctrl_counter = 0;
    }
}

function onKeyUp(e) {
    // Allow normal typing in these cases and bail on special handling.
    if (targetTypes[e.target.type] || targetIDs[e.target.id]) {
        return;
    }

    var key = e.key;

    const keylocation = e.location;

    // See if we're releasing the key that started a temporary mode override
    if (keylocation !== 3 && pu.mode[pu.mode.qa].edit_mode === "sudoku") {
        if (isShiftKeyPressed(key)) {
            if (present_submode) {
                pu.submode_hold("sudoku", present_submode);
            }
            shift_counter = 0;
            shift_release_time = Date.now();
            e.returnValue = false;
        } else if (isCtrlKeyPressed(key)) {
            if (present_submode) {
                pu.submode_hold("sudoku", present_submode);
            }
            ctrl_counter = 0;
            e.returnValue = false;
        }
    } else if (pu.mode[pu.mode.qa].edit_mode === "surface") { // shortcut for styles in surface mode
        if (key === "1") {
            number_release_time = Date.now();
            previousdigit1 = true;
            e.returnValue = false;
        } else {
            previousdigit1 = false;
            number_release_time = -1e5;
            e.returnValue = false;
        }
    }
}
