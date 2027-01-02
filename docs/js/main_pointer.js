// The mouse and touch: what a press, move and release on the board ask of the puzzle. main.js adds the listeners.

// caneff: 'mousedown' or 'touchstart', the press this device makes. A `var`, so that it is `window.ondown_key` too. onload sets it.
var ondown_key;

let restrict_grids = ["square", "sudoku", "kakuro"];
let restrict_modes = ["line", "linex", "linedir", "lineox", "yajilin", "rassisillai", "pen", "pendash", "penarrow"];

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
            onOut(event);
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
            onOut(event);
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

function onOut(e) {
    if (window.pu) {
        // caneff: a pen tool's right drag takes what lies between the last place on the board and this one, such as the frame's edge lines
        if (pu.pen_sweep) {
            const { x, y, num } = coord_point(e);
            pu.mouse_mode = "move";
            pu.mouseevent(x, y, num);
        }
        pu.mouse_mode = "out";
        pu.mouse_click = 0;
        pu.mouseevent(0, 0, 0);
    }
    return;
}

// caneff: a finger's `down_left`, `hold`, `move` or `up` at a place on the page. It asks for the points the touch path of onDown,
// onMove and onUp asks for, whatever device the user agent names, or for the point a tool's line or chosen mark goes to.
function fingerOnBoard(mouse_mode, pageX, pageY) {
    const is_press = mouse_mode === "down_left" || mouse_mode === "hold";
    if (is_press) {
        pu.start_finger();
    }
    const edit_mode = pu.mode[pu.mode.qa].edit_mode;
    const selects = edit_mode === "sudoku" || (edit_mode === "number" && pu.number_multi_enabled());
    const is_selecting_move = selects && mouse_mode === "move";
    const { x, y, num: nearest, corner } = coord_point({ pageX, pageY }, is_selecting_move ? "flex" : "none", is_selecting_move ? "move" : "none");
    const num = pu.finger_point(mouse_mode, x, y, nearest);
    if (restrict_mouse(num)) {
        if (!is_press) {
            onOut({ pageX, pageY });
        }
    } else if (!corner && (mouse_mode === "up" || pu.point[num].use === 1)) {
        pu.fingerevent(mouse_mode, x, y, num);
    }
}

// caneff: the point a finger's tap at a place on the page marks, as `{ x, y, num }` on the board; null where it marks nothing.
function placeOnBoard(pageX, pageY) {
    const { x, y } = coord_point({ pageX, pageY });
    const num = pu.tap_point(x, y);
    return !restrict_mouse(num) && pu.point[num].use === 1 ? { x, y, num } : null;
}

// caneff: a finger's tap at a place on the page.
function tapOnBoard(pageX, pageY) {
    const place = placeOnBoard(pageX, pageY);
    if (place) {
        pu.finger_tap(place.x, place.y, place.num);
    }
}

function onContextmenu(e) { //右クリック
    e.preventDefault();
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
    obj.corner = eventmode === 'move' && pu.is_in_corner(x, y, num);
    return obj;
}

// The document's click: main.js listens for it.
function window_click(e) {
    // No puzzle while the page loads, or after its load failed.
    if (!window.pu) {
        return;
    }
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
        onDown(e);
        e.preventDefault();
    }
}

function window_dblclick(e) {
    if (!window.pu) {
        return;
    }
    if (e.target.id === "canvas") {
        onDown(e);
        e.preventDefault();
    }
}
