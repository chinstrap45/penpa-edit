// Including meta allows CMD to work on Mac
let isCtrlKeyHeld = e => e.ctrlKey || e.metaKey;
let isCtrlKeyPressed = key => key === "Control" || key === "Meta";
let isShiftKeyHeld = e => e.shiftKey;
let isShiftKeyPressed = key => key === "Shift";
let isAltKeyHeld = e => e.altKey;

// caneff: set by onload, which holds the key handlers' state
let releaseSudokuHold = null;

// caneff: how far into a cell's corner, in cells along both axes together, a selecting drag's move is ignored
const DRAG_CORNER_LIMIT = 0.65;

const MULTICOLOR_REMAP = [10, 1, 8, 3, 4, 2, 5, 6, 7, 9, 0, 11, 12];

// Calls `check` with what the mode panel's radio button `id` chooses (`sub_<mode><sub-mode>` or `st_<set><style>`); an id
// that names no choice of the tool table's does nothing.
function pressButton(id, check) {
    const [prefix, choices] = check === "submode_check" ? ["sub_", TOOL_TABLE.modes] : ["st_", TOOL_TABLE.styles];
    for (const set of Object.keys(choices)) {
        const rows = check === "submode_check" ? choices[set].subs ?? [] : choices[set];
        const row = rows.find(([value]) => id === prefix + set + value);
        if (row) {
            pu[check](set, String(row[0]));
            return;
        }
    }
}

function pauseSolveTimer() {
    pu.show_pause_layer();
    sw_timer.pause();
}

function startSolveTimer() {
    pu.hide_pause_layer();
    sw_timer.start({ precision: 'secondTenths' });
}

onload = function() {

    // Detect mobile or Ipad beforing booting
    var ua = navigator.userAgent;
    var ondown_key;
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
    this.ondown_key = ondown_key;

    boot().catch(bootFailed);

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
    document.addEventListener("keydown", onKeyDown, {passive: false});
    document.addEventListener("keyup", onKeyUp, {passive: false});

    let restrict_grids = ["square", "sudoku", "kakuro"];
    let restrict_modes = ["line", "linex", "linedir", "lineox", "yajilin", "rassisillai"];

    function restrict_mouse(num) {
        if (window.engine && engine.isPointCropped(num)) { // caneff: a cropped ring cell takes no click or drag
            return true;
        }
        let current_mode = pu.mode[pu.mode.qa].edit_mode;
        if (current_mode == "combi") {
            current_mode = pu.mode[pu.mode.qa][current_mode][0];
        }
        if (pu &&
            restrict_grids.includes(pu.gridtype) &&
            restrict_modes.includes(current_mode) &&
            pu.cellsoutsideFrame.includes(num)) {
            return true;
        } else {
            return false;
        }
    }

    function onDown(e) {
        if ((ondown_key === "mousedown" && e.button !== 1) || (ondown_key === "touchstart")) { // Ignore Middle button
            if (e.type === "mousedown" || e.type === "dblclick") {
                var event = e;
            } else {
                var event = e.changedTouches[0];
                e.preventDefault(); // When both mouse and touch start, only touch
            }
            if (ondown_key === "mousedown" && event.button !== 2 &&
                pu.mode[pu.mode.qa].edit_mode !== "number" &&
                pu.mode[pu.mode.qa].edit_mode !== "sudoku") { // not right click and so improve the coordinate system for certain modes
                var obj = coord_point(event, 'flex');
            } else {
                var obj = coord_point(event);
            }
            var x = obj.x,
                y = obj.y,
                num = obj.num;

            let ctrl = isCtrlKeyHeld(e) || isShiftKeyHeld(e);

            // Remember whether this cell was already in the selection so we can
            // remove instead of add cells
            pu.select_remove = ctrl && pu.selection.indexOf(num) !== -1;

            let skip_mouseevent = restrict_mouse(num);
            if (pu.point[num].use === 1 && !skip_mouseevent) {
                if (e.type === "dblclick") {
                    pu.mouse_mode = "down_left";
                    pu.mouse_click = 0;
                    pu.dblmouseevent(x, y, num, ctrl);
                } else if (event.button === 2) { // right click
                    pu.mouse_mode = "down_right";
                    pu.mouse_click = 2;
                    pu.mouse_click_last = 2;
                    pu.mouseevent(x, y, num, ctrl, e, obj);
                } else { // Left click or tap
                    pu.mouse_mode = "down_left";
                    pu.mouse_click = 0;
                    pu.mouse_click_last = 1;
                    pu.mouseevent(x, y, num, ctrl, e, obj);
                }
            }
        }
    }

    function onUp(e) {
        let edit_mode = pu.mode[pu.mode.qa].edit_mode;
        if ((ondown_key === "mousedown" && e.button !== 1) || (ondown_key === "touchstart")) { // Ignore Middle button
            if (e.type === "mouseup") {
                var event = e;
            } else {
                var event = e.changedTouches[0];
                e.preventDefault(); // When both mouse and touch start, only touch
            }
            // to handle mobile/ipad users for up events for certain modes
            if (ondown_key === "mousedown" && (edit_mode === "sudoku" || edit_mode === "number" ||
                (edit_mode === "combi" && (pu.mode[pu.mode.qa][edit_mode][0] === "yajilin" ||
                    pu.mode[pu.mode.qa][edit_mode][0] === "akari")))) {
                var obj = coord_point(event, 'flex');
            } else {
                var obj = coord_point(event);
            }
            var x = obj.x,
                y = obj.y,
                num = obj.num;
            let skip_mouseevent = restrict_mouse(num);
            if (skip_mouseevent) {
                onOut();
            }
            if (!skip_mouseevent) {
                pu.mouse_mode = "up";
                pu.mouse_click = 0;
                pu.mouseevent(x, y, num);
            }
        }
    }

    function onMove(e) {
        if (!window.pu) {
            return;
        }
        let edit_mode = pu.mode[pu.mode.qa].edit_mode;
        if ((ondown_key === "mousedown" && e.buttons !== 4) || (ondown_key === "touchstart")) { // Ignore Middle button
            if (e.type === "mousemove") {
                var event = e;
            } else {
                var event = e.changedTouches[0];
            }
            e.preventDefault();

            if (event.buttons === 2) { // Right click and moving
                pu.mouse_click = 2;
                var obj = coord_point(event, 'flex');
            } else if ((ondown_key === "touchstart" || event.buttons === 1) &&
                (edit_mode === "sudoku" || (edit_mode === "number" && pu.number_multi_enabled()))) { // Left click/Ipad and moving in Sudoku Mode
                pu.mouse_click = 0;
                var obj = coord_point(event, 'flex', 'move');
            } else {
                if (((edit_mode === "combi") && (pu.mode[pu.mode.qa][edit_mode][0] === "yajilin" ||
                    pu.mode[pu.mode.qa][edit_mode][0] === "akari"))) {
                    var obj = coord_point(event, 'flex');
                } else {
                    var obj = coord_point(event);
                }
                pu.mouse_click = 0;
            }
            var x = obj.x,
                y = obj.y,
                num = obj.num;
            let skip_mouseevent = restrict_mouse(num);
            if (skip_mouseevent) {
                onOut();
            } else if (pu.point[num].use === 1) {
                // Handle alt+drag for rectangular selection
                if (event.buttons > 0 && pu.rect_select_base !== null) {
                    const selected = new Set(pu.selection);
                    pu.selection = pu.old_selection.slice();
                    let [nx, ny, _] = obj.index;
                    let [ox, oy, __] = pu.rect_select_base;
                    let [left, right] = [Math.min(nx, ox), Math.max(nx, ox)];
                    let [top, bottom] = [Math.min(ny, oy), Math.max(ny, oy)];
                    for (let xx = left; xx <= right; xx++) {
                        for (let yy = top; yy <= bottom; yy++) {
                            let n = (pu.nx0) * yy + xx;
                            if (pu.point[n].use) {
                                let index = pu.selection.indexOf(n);
                                if (pu.select_remove) {
                                    if (index !== -1)
                                        pu.selection.splice(index, 1);
                                } else if (index === -1)
                                    pu.selection.push(n);
                            }
                        }
                    }
                    // No redraw for a move that selects the same cells.
                    if (pu.selection.length !== selected.size || !pu.selection.every((n) => selected.has(n))) {
                        pu.redraw();
                    }
                // caneff: skipping a cell's corner keeps a diagonal drag from clipping a third cell
                } else if (!obj.corner) {
                    pu.mouse_mode = "move";
                    pu.mouseevent(x, y, num);
                }
            }
        }
    }

    function onOut() {
        if (window.pu) {
            pu.mouse_mode = "out";
            pu.mouse_click = 0;
            pu.mouseevent(0, 0, 0);
        }
        return;
    }

    function onContextmenu(e) { //右クリック
        e.preventDefault();
    }

    let previous_length = 2;
    let counter_index = 0;
    let present_submode = null;
    let present_mode = null;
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
        "savetextarea_pp": 1,
        "custom_message": 1,
        "iostring": 1,
        "inputtext": 1,
        "select2_search": 1,
        "saveinforules": 1,
        "urlstring": 1
    };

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
        var str_num = "1234567890";
        var str_alph_low = "abcdefghijklmnopqrstuvwxyz";
        var str_alph_up = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        var str_sym = "!\"#$%&\'()-=^~|@[];+:*,.<>/?_£§¤\\{}";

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

        if (!isCtrlKeyHeld(e) && checkShortcutKeys(e, code, capslock)) {
            return false;
        }

        if (key === 'Escape') {
            pu.selection = [];
            pu.redraw();
            e.returnValue = false;
            return false;
        }

        // In sudoku and multicolor modes, allow "mini" shortcuts of holding ctrl or shift
        // to temporarily switch to center or corner marks. Only do this if we're not already
        // in a temporary mode.
        if ((pu.mode[pu.mode.qa].edit_mode === "sudoku")) {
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
        }

        if (!isCtrlKeyHeld(e) && !isAltKeyHeld(e)) {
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
                    if (pu.mode[pu.mode.qa].edit_mode === "sudoku") {
                        switch (code) {
                            case "Digit0":
                                key = "0";
                                break;
                            case "Digit1":
                                key = "1";
                                break;
                            case "Digit2":
                                key = "2";
                                break;
                            case "Digit3":
                                key = "3";
                                break;
                            case "Digit4":
                                key = "4";
                                break;
                            case "Digit5":
                                key = "5";
                                break;
                            case "Digit6":
                                key = "6";
                                break;
                            case "Digit7":
                                key = "7";
                                break;
                            case "Digit8":
                                key = "8";
                                break;
                            case "Digit9":
                                key = "9";
                                break;
                        }
                    }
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

        // Alt-number in multicolor mode goes to secondary colors (10 + n)
        if (isAltKeyHeld(e) && !isCtrlKeyHeld(e) && !isShiftKeyHeld(e) &&
            pu.mode[pu.mode.qa].edit_mode === "multicolor" && keycode >= 48 && keycode <= 57) {
            // Subtract ASCII 0 and add in the 10 offset
            key = keycode - 48 + 10;
            if (key >= 0 && key <= MULTICOLOR_REMAP.length) {
                // Remap color numbers to match the weird out-of-order colors of surface
                key = MULTICOLOR_REMAP[key];
                pu.stylemode_check('surface', key);
                pu.key_number(key);
            }
        }

        // Map ctrl-shift-z to ctrl-y
        if (isCtrlKeyHeld(e) && isShiftKeyHeld(e) && !isAltKeyHeld(e) && (key === "z" || key === "Z")) {
            if (!pu.undoredo_disable) {
                pu.redo();
            }
            e.returnValue = false;
            return;
        }

        if (isCtrlKeyHeld(e) && !isShiftKeyHeld(e) && !isAltKeyHeld(e)) {
            if (!isCtrlKeyPressed(key)) {
                if (pu.mode[pu.mode.qa].edit_mode === "sudoku") {
                    switch (code) {
                        case "Digit0":
                            key = "0";
                            break;
                        case "Digit1":
                            key = "1";
                            break;
                        case "Digit2":
                            key = "2";
                            break;
                        case "Digit3":
                            key = "3";
                            break;
                        case "Digit4":
                            key = "4";
                            break;
                        case "Digit5":
                            key = "5";
                            break;
                        case "Digit6":
                            key = "6";
                            break;
                        case "Digit7":
                            key = "7";
                            break;
                        case "Digit8":
                            key = "8";
                            break;
                        case "Digit9":
                            key = "9";
                            break;
                    }
                }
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
                    case "d": //Ctrl+d
                    case "D":
                        duplicate();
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
                    case "i": //Ctrl+i
                    case "I":
                        if (UserSettings.panel_shown &&
                            (typeof panel_select !== "undefined") &&
                            (panel_select < panel_pu.cont.length) &&
                            pu.mode[pu.mode.qa].edit_mode !== "symbol") {
                            var paneletc = ["ja_K", "ja_H", "Kan", "Rome", "Greek", "Cyrillic", "europe", "Chess", "card"];

                            if (panel_pu.panelmode === "number") {
                                if (0 <= panel_select && panel_select <= 9) {
                                    pu.key_number(panel_pu.cont[panel_select].toString());
                                } else if (panel_select === 10) {
                                    pu.key_backspace();
                                } else if (panel_select === 11) {
                                    pu.key_space();
                                }
                            } else if (panel_pu.panelmode === "alphabet" || panel_pu.panelmode === "alphabet_s") {
                                if (0 <= panel_select && panel_select <= 27) {
                                    pu.key_number(panel_pu.cont[panel_select].toString(), true);
                                } else if (panel_select === 28) {
                                    pu.key_number(" ");
                                } else if (panel_select >= 29) {
                                    pu.key_space();
                                }
                            } else if (panel_pu.panelmode === "Text") {
                                panel_pu.inputtext();
                            } else if (panel_pu.panelmode === "key_symbol") {
                                if (panel_pu.cont[panel_select] && panel_pu.cont[panel_select] != " ") {
                                    pu.key_number(panel_pu.cont[panel_select]);
                                } else if (panel_pu.cont[panel_select] === " ") {
                                    pu.key_space();
                                }
                            } else if (paneletc.indexOf(panel_pu.panelmode) != -1) {
                                if (panel_pu.cont[panel_select] && panel_pu.cont[panel_select] != "　") {
                                    pu.key_number(panel_pu.cont[panel_select]);
                                } else if (panel_pu.cont[panel_select] === "　") {
                                    pu.key_space();
                                }
                            }
                        }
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

        const surfaceKeys = {
            "1": "st_surface1",
            "2": "st_surface8",
            "3": "st_surface3",
            "4": "st_surface4",
            "5": "st_surface2",
            "6": "st_surface5",
            "7": "st_surface6",
            "8": "st_surface7",
            "9": "st_surface9",
            "0": "st_surface10",
            "11": "st_surface11",
            "12": "st_surface12"
        };

        if (!isCtrlKeyHeld(e) && pu.mode[pu.mode.qa].edit_mode === "surface") {
            const surfaceCode = surfaceKeys[key];

            if (surfaceCode) {
                present_style = pu.mode[pu.mode.qa].surface[1] === Number(surfaceCode.slice("st_surface".length));
                if (!present_style) {
                    pressButton(surfaceCode, "stylemode_check");
                    e.preventDefault();
                }
            }

            e.returnValue = false;
        }

        if (key === "Tab" || key === "Enter") {
            let user_choices = pu.tab_set;
            if (user_choices.length !== 0) {
                if (previous_length != user_choices.length) {
                    previous_length = user_choices.length;
                    counter_index = 0; // reset the counter
                } else if (isShiftKeyHeld(e)) { // if SHIFT is held down cycle backward
                    counter_index += user_choices.length - 1;
                } else {
                    counter_index++;
                }
                counter_index %= user_choices.length;
                let mode_loc = PenpaText.modes.EN.indexOf(user_choices[counter_index]);

                // Surface, Shape, Wall, Composite Modes, remaining choices are related to submodes
                let mode_name = PenpaText.modes.mapping[mode_loc];
                if (mode_name.includes("surface") ||
                    mode_name.includes("multicolor") ||
                    mode_name.includes("wall") ||
                    mode_name.includes("symbol") ||
                    mode_name.includes("combi") ||
                    mode_name === "special") {
                    pu.mode_set(mode_name)
                    e.preventDefault();
                } else {
                    if (mode_name.includes("number")) {
                        pu.mode_set('number');
                        e.preventDefault();
                    } else if (mode_name.includes("sudoku")) {
                        pu.mode_set('sudoku');
                        e.preventDefault();
                    } else if (mode_name.includes("lineE")) {
                        pu.mode_set('lineE');
                        e.preventDefault();
                    } else if (mode_name.includes("special")) {
                        pu.mode_set('special');
                        e.preventDefault();
                    } else if (mode_name.includes("move")) {
                        pu.mode_set('move');
                        e.preventDefault();
                    } else {
                        pu.mode_set('line');
                        e.preventDefault();
                    }
                    pressButton(mode_name, "submode_check");
                    e.preventDefault();
                }
                e.returnValue = false;
            }
        }
    }

    const shortcutModeMap = {
        "KeyZ": ["sudoku", "sub_sudoku1"],
        "KeyX": ["sudoku", "sub_sudoku2"],
        "KeyC": ["sudoku", "sub_sudoku3"],
        "KeyV": ["surface"]
    };

    function checkShortcutKeys(e, code, capslock) {
        let mode = pu.mode[pu.mode.qa].edit_mode;
        const allowed_modes = ["surface", "sudoku"];

        if (!allowed_modes.includes(mode))
            return false;

        let detected = false;

        if (!capslock && UserSettings.shortcuts_enabled) {
            let mappedCode = shortcutModeMap[code];

            if (mappedCode) {
                // Change to the main mode for this shortcut
                let m = mappedCode[0];
                let present_mode = pu.mode[pu.mode.qa].edit_mode === m;
                if (!present_mode) {
                    pu.mode_set(m);
                    detected = true;
                }

                // Change to the submode if needed
                if (mappedCode.length > 1) {
                    let sm = mappedCode[1];
                    let present_submode = String(pu.mode[pu.mode.qa][m][0]) === sm.slice("sub_".length + m.length);
                    if (!present_submode) {
                        pressButton(sm, "submode_check");
                        detected = true;
                    }
                }
                e.returnValue = false;
            }
        }

        if (detected) {
            e.preventDefault();
        }

        return detected;
    }

    function checkFunctionKeys(e, key) {
        if (key === "F2") { //function_key
            if (pu.mode.qa != 'pu_q') {
                if (pu.mmode == 'solve') {
                    Swal.fire({
                        title: PenpaText.get('f2_title'),
                        html: PenpaText.get('f2_body'),
                        icon: 'warning',
                        showCancelButton: true,
                        confirmButtonColor: Color.BLUE_SKY,
                        cancelButtonColor: Color.RED,
                        confirmButtonText: PenpaText.get('f2_confirm')
                    }).then((result) => {
                        if (result.isConfirmed) {
                            pu.mode_qa("pu_q");
                            document.getElementById('dvique').style.borderColor = Color.BLACK_LIGHT;
                        }
                    })
                } else {
                    pu.mode_qa("pu_q");
                    document.getElementById('dvique').style.borderColor = Color.BLACK_LIGHT;
                }
            }
            e.returnValue = false;
            return true;
        }

        if (key === "F3") {
            if (pu.mode.qa != 'pu_a') {
                if (pu.mmode == 'solve') {
                    Swal.fire({
                        title: PenpaText.get('f3_title'),
                        icon: 'warning',
                        showCancelButton: true,
                        confirmButtonColor: Color.BLUE_SKY,
                        cancelButtonColor: Color.RED,
                        confirmButtonText: PenpaText.get('f2_confirm')
                    }).then((result) => {
                        if (result.isConfirmed) {
                            pu.mode_qa("pu_a");
                            document.getElementById('dvique').style.borderColor = Color.GREEN_LIGHT;
                        }
                    })
                } else {
                    pu.mode_qa("pu_a");
                    document.getElementById('dvique').style.borderColor = Color.GREEN_LIGHT;
                }
            }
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
    releaseSudokuHold = function(key) {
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
    };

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

    function coord_point(e, fittype = 'none', eventmode = 'none') {
        var x = e.pageX - canvas.offsetLeft;
        var y = e.pageY - canvas.offsetTop;
        var min0, min = 10e6;
        var num = 0;
        var improve_modes = ["star", "yajilin", "mines", "doublemines", "akari"];
        let edit_mode = pu.mode[pu.mode.qa].edit_mode;

        let type = pu.type;

        // Improving starbattle composite mode, left click
        if (fittype === 'flex') {
            if ((edit_mode === "combi" && improve_modes.includes(pu.mode[pu.mode.qa][edit_mode][0])) ||
                edit_mode === "sudoku" || edit_mode === "number")
                pu.type = [0];
        }

        for (var i = 0; i < pu.point.length; i++) {
            if (pu.point[i] && pu.type.indexOf(pu.point[i].type) != -1) {
                min0 = (x - pu.point[i].x) ** 2 + (y - pu.point[i].y) ** 2;
                if (min0 < min) {
                    min = min0;
                    num = i;
                }
            }
        }

        // resetting the type for starbattle composite mode
        if (fittype === 'flex') {
            if ((edit_mode === "combi" && improve_modes.includes(pu.mode[pu.mode.qa][edit_mode][0])) ||
                edit_mode === "sudoku" || edit_mode === "number")
                pu.type = type;
        }

        //const endTime = performance.now();
        //console.log(endTime - startTime);
        num = parseInt(num);
        var obj = new Object();
        obj.x = x;
        obj.y = y;
        obj.num = num;
        obj.index = pu.point[num].index;
        obj.corner = eventmode === 'move' && pu.grid_is_square() &&
            Math.abs(x - pu.point[num].x) + Math.abs(y - pu.point[num].y) > DRAG_CORNER_LIMIT * pu.size;
        return obj;
    }

    // Click event
    document.addEventListener("touchstart", window_click, {passive: false});
    document.addEventListener("mousedown", window_click, {passive: false});

    function window_click(e) {
        if (!pu.ondown_key) {
            pu.ondown_key = ondown_key;
        }

        // Middle click for switching problem and solution
        // Applicable only in setter mode
        if (pu.mmode !== "solve") {
            if (UserSettings.mousemiddle_button === 2) { // If user setting is yes
                if (ondown_key === "mousedown" && e.button === 1) {
                    if (pu.mode.qa === "pu_a") {
                        pu.mode_qa("pu_q");
                        document.getElementById('dvique').style.borderColor = Color.BLACK_LIGHT;
                        e.returnValue = false;
                    } else {
                        pu.mode_qa("pu_a");
                        document.getElementById('dvique').style.borderColor = Color.GREEN_LIGHT;
                        e.returnValue = false;
                    }
                }
            }
        }

        if (e.target.id === "canvas") {
            document.getElementById("inputtext")?.blur(); // Remove focus from text box
            onDown(e);
            e.preventDefault();
        }
    }

    // Double click to select all of a certain element
    document.addEventListener("dblclick", window_dblclick, {passive: false});

    function window_dblclick(e) {
        if (e.target.id === "canvas") {
            document.getElementById("inputtext")?.blur(); // Remove focus from text box
            onDown(e);
            e.preventDefault();
        }
    }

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
