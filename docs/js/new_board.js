// Making a board: the blank board a page opens, New grid, a grid of each type and a redraw at another cell size.
// It keeps upstream's style, like general.js, which it was cut from.

function create() {
    UserSettings.loadFromCookies("gridtype_size");

    gridtype = UserSettings.gridtype;

    pu = make_class(gridtype, newgrid_form());
    pu.reset_frame();

    pu.mode_set("surface"); //include redraw

    UserSettings.loadFromCookies("others");

    // Populate genre list
    set_genre_tags(pu.user_tags);

    pu.redraw();
}

// caneff: the tags go to the puzzle listed and in the list's order
function set_genre_tags(user_tags, callid = 'none') {
    const listed = penpa_tags.options_groups.flatMap(group => penpa_tags.options[group]);
    pu.user_tags = listed.filter(tag => user_tags.includes(tag));
    if (callid === 'none') pu.redraw();
}

// caneff: what a new grid starts out holding
function newgrid_form() {
    return { size1: 10, size2: 10, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0], sudoku_size: 9, rotational: 0, variation: 0.1 };
}

function create_newboard(gridtype = UserSettings.gridtype, form = newgrid_form()) {

    var size = UserSettings.displaysize;
    if (12 <= size && size <= 90) {
        var mode = pu.mode;
        const tags = pu.user_tags; // caneff: New grid keeps the genre tags
        pu = make_class(gridtype, form);
        pu.mode = mode;
        pu.user_tags = tags;

        // update mode defaults for special grids
        if (!(gridtype === "square" || gridtype === "sudoku" || gridtype === "kakuro")) {
            pu.mode["pu_q"]["combi"] = ["linex", ""];
            pu.mode["pu_a"]["combi"] = ["linex", ""];
            pu.mode["pu_q"]["symbol"] = ["circle_L", 1];
            pu.mode["pu_a"]["symbol"] = ["circle_L", 1];
        }

        // Update mode states for grid type having unavailable sub modes
        for (let q of ["pu_q", "pu_a"]) {
            for (let mode in pu.mode[q]) {
                const submode = `${mode}${pu.mode[q][mode][0]}`;
                // A valid but unavailable sub mode
                if (penpa_modes["square"].sub.includes(submode) && !penpa_modes[pu.gridtype].sub.includes(submode)) {
                    // Replace state with first sub mode which is available for this grid type
                    let newsub = penpa_modes[pu.gridtype].sub.find(s => s.startsWith(mode));
                    if (newsub) {
                        pu.mode[q][mode][0] = newsub.substring(mode.length);
                    }
                }
            }
        }

        pu.reset_frame(); // Draw the board
        pu.mode_set(pu.mode[pu.mode.qa].edit_mode); //include redraw
    } else {
        errorMsg(PenpaText.get('display_size_warning'))
    }
}

function make_class(gridtype, form, loadtype = 'new') {
    // caneff: "conflict detection off for this puzzle" ends with the puzzle; back to on for the next.
    if (UserSettings.conflict_detection === 2) {
        UserSettings.conflict_detection = 1;
    }
    var size = UserSettings.displaysize;
    var gridmax = {
        'square': 100,
        'hex': 20,
        'tri': 20,
        'pyramid': 20,
        'cube': 20,
        'kakuro': 100,
        'tetrakis': 20,
        'truncated': 20,
        'snub': 20,
        'cairo': 20,
        'rhombitrihex': 20,
        'deltoidal': 20,
        'penrose': 20
    }; // also defined in class_p.js
    switch (gridtype) {
        case "square":
            var nx = form.size1;
            var ny = form.size2;
            var [space1, space2, space3, space4] = form.space;
            // caneff: the Firefly padding of a one-row board fills its rows exactly, which a new board may not
            var spacesFit = (loadtype === 'url') ? (space1 + space2 <= ny && space3 + space4 <= nx) : (space1 + space2 < ny && space3 + space4 < nx);
            if (nx <= gridmax['square'] && nx > 0 && ny <= gridmax['square'] && ny > 0 && spacesFit) {
                pu = new Puzzle_square(nx, ny, size);
                pu.space = [space1, space2, space3, space4];
            } else {
                errorMsg(PenpaText.get('size_warning_square', gridmax['square']));
            }
            break;
        case "hex":
            var n0 = form.size1;
            var [space1] = form.space;
            if (n0 <= gridmax['hex'] && n0 > 0 && space1 < n0) {
                pu = new Puzzle_hex(n0, n0, size);
                pu.space = [space1];
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['hex']));
            }
            break;
        case "tri":
            var n0 = form.size1;
            var [space1, space2] = form.space;
            if (n0 <= gridmax['tri'] && n0 > 0 && space1 < n0 / 3) {
                pu = new Puzzle_tri(n0, n0, size);
                pu.space = [space1, space2];
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['tri']));
            }
            break;
        case "pyramid":
            var n0 = form.size1;
            var [space1] = form.space;
            if (n0 <= gridmax['pyramid'] && n0 > 0 && space1 < n0 / 3) {
                pu = new Puzzle_pyramid(n0, n0, size);
                pu.space = [space1];
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['pyramid']));
            }
            break;
        case "iso":
            var n0 = form.size1;
            if (n0 <= gridmax['cube'] && n0 > 0) {
                pu = new Puzzle_iso(n0, n0, size);
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['cube']));
            }
            break;
        case "sudoku":
            if (loadtype === 'new') {
                if (form.sudoku[1]) { // Outside, little killer
                    if (form.sudoku_size === 8) { // 8x8 grid
                        var nx = 10;
                        var ny = 10;
                    } else if (form.sudoku_size === 6) { // 6x6 grid
                        var nx = 8;
                        var ny = 8;
                    } else if (form.sudoku_size === 4) { // 4x4 grid
                        var nx = 6;
                        var ny = 6;
                    } else { // Default 9x9 grid
                        var nx = 11;
                        var ny = 11;
                    }
                    var space = [1, 1, 1, 1];
                } else if (form.sudoku[2]) { // sandwich
                    if (form.sudoku_size === 8) { // 8x8 grid
                        var nx = 9;
                        var ny = 9;
                    } else if (form.sudoku_size === 6) { // 6x6 grid
                        var nx = 7;
                        var ny = 7;
                    } else if (form.sudoku_size === 4) { // 4x4 grid
                        var nx = 5;
                        var ny = 5;
                    } else { // Default 9x9 grid
                        var nx = 10;
                        var ny = 10;
                    }
                    var space = [1, 0, 1, 0];
                } else {
                    if (form.sudoku_size === 8) { // 8x8 grid
                        var nx = 8;
                        var ny = 8;
                    } else if (form.sudoku_size === 6) { // 6x6 grid
                        var nx = 6;
                        var ny = 6;
                    } else if (form.sudoku_size === 4) { // 4x4 grid
                        var nx = 4;
                        var ny = 4;
                    } else { // Default 9x9 grid
                        var nx = 9;
                        var ny = 9;
                    }
                    var space = [0, 0, 0, 0];
                }
            } else if (loadtype === 'url') {
                var nx = form.size1;
                var ny = form.size2;
                var space = form.space;
            }

            // Create Sudoku object
            pu = new Puzzle_sudoku(nx, ny, size);
            pu.space = [...space];
            pu.sudoku = [...form.sudoku];

            if (loadtype === 'new') {
                let rows, cols;
                if (form.sudoku[1]) { // Outside, little killer
                    if (form.sudoku_size === 8) { // 8x8 grid
                        rows = [4, 6, 8];
                        cols = [6];
                    } else if (form.sudoku_size === 6) { // 6x6 grid
                        rows = [4, 6];
                        cols = [5];
                    } else if (form.sudoku_size === 4) { // 4x4 grid
                        rows = [4];
                        cols = [4];
                    } else { // Default 9x9 grid
                        rows = [5, 8];
                        cols = [5, 8];
                    }
                    let start = 2;
                    let end = pu.nx - 1;
                    let linestyle = 2;

                    pu.draw_sudokugrid(rows, cols, start, end, linestyle);

                    if (form.sudoku[0]) { // Top left to bottom right diagonal
                        linestyle = 12;
                        pu.draw_N(start, end, linestyle);
                    }

                    if (form.sudoku[3]) { // Top Right to bottom left diagonal
                        linestyle = 12;
                        pu.draw_Z(start, end, end + 1, linestyle);
                    }
                } else if (form.sudoku[2]) { // sandwich
                    if (form.sudoku_size === 8) { // 8x8 grid
                        rows = [4, 6, 8];
                        cols = [6];
                    } else if (form.sudoku_size === 6) { // 6x6 grid
                        rows = [4, 6];
                        cols = [5];
                    } else if (form.sudoku_size === 4) { // 4x4 grid
                        rows = [4];
                        cols = [4];
                    } else { // Default 9x9 grid
                        rows = [5, 8];
                        cols = [5, 8];
                    }
                    let start = 2;
                    let end = pu.nx;
                    let linestyle = 2;

                    pu.draw_sudokugrid(rows, cols, start, end, linestyle);

                    if (form.sudoku[0]) { // Top left to bottom right diagonal
                        linestyle = 12;
                        pu.draw_N(start, end, linestyle);
                    }

                    if (form.sudoku[3]) { // Top Right to bottom left diagonal
                        linestyle = 12;
                        pu.draw_Z(start, end, end + 1, linestyle);
                    }
                } else {
                    if (form.sudoku_size === 8) { // 8x8 grid
                        rows = [3, 5, 7];
                        cols = [5];
                    } else if (form.sudoku_size === 6) { // 6x6 grid
                        rows = [3, 5];
                        cols = [4];
                    } else if (form.sudoku_size === 4) { // 4x4 grid
                        rows = [3];
                        cols = [3];
                    } else { // Default 9x9 grid
                        rows = [4, 7];
                        cols = [4, 7];
                    }
                    let start = 1;
                    let end = pu.nx;
                    let linestyle = 2;

                    pu.draw_sudokugrid(rows, cols, start, end, linestyle);

                    if (form.sudoku[0]) { // Top left to bottom right diagonal
                        linestyle = 12;
                        pu.draw_N(start, end, linestyle);
                    }

                    if (form.sudoku[3]) { // Top Right to bottom left diagonal
                        linestyle = 12;
                        pu.draw_Z(start, end, end, linestyle);
                    }
                }
            }
            break;
        case "kakuro":
            var nx = form.size1;
            var ny = form.size2;

            if (nx <= gridmax['kakuro'] && nx > 0 && ny <= gridmax['kakuro'] && ny > 0) {
                // Create Kakuro object
                pu = new Puzzle_kakuro(nx, ny, size);
                pu.space = [...form.space];

                if (loadtype === "new") {
                    pu.draw_kakurogrid();
                }
            } else {
                errorMsg(PenpaText.get('size_warning_kakuro', gridmax['kakuro']));
            }
            break;
        case "truncated_square":
            var n0 = form.size1;
            if (n0 <= gridmax['truncated'] && n0 > 0) {
                pu = new Puzzle_truncated_square(n0, n0, size);
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['truncated']));
            }
            break;
        case "tetrakis_square":
            var n0 = form.size1;
            if (n0 <= gridmax['tetrakis'] && n0 > 0) {
                pu = new Puzzle_tetrakis_square(n0, n0, size);
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['tetrakis']));
            }
            break;
        case "snub_square":
            var n0 = form.size1;
            if (n0 <= gridmax['snub'] && n0 > 0) {
                pu = new Puzzle_snub_square(n0, n0, size);
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['snub']));
            }
            break;
        case "cairo_pentagonal":
            var n0 = form.size1;
            if (n0 <= gridmax['cairo'] && n0 > 0) {
                pu = new Puzzle_cairo_pentagonal(n0, n0, size);
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['cairo']));
            }
            break;
        case "rhombitrihexagonal":
            var n0 = form.size1;
            if (n0 <= gridmax['rhombitrihex'] && n0 > 0) {
                pu = new Puzzle_rhombitrihexagonal(n0, n0, size);
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['rhombitrihex']));
            }
            break;
        case "deltoidal_trihexagonal":
            var n0 = form.size1;
            if (n0 <= gridmax['deltoidal'] && n0 > 0) {
                pu = new Puzzle_deltoidal_trihexagonal(n0, n0, size);
            } else {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['deltoidal']));
            }
            break;
        case "penrose_P3":
            var n0 = form.size1;
            var order = form.size2;
            var rotational = form.rotational;
            var variation = form.variation;
            if (!(n0 <= gridmax['penrose'] && n0 > 0)) {
                errorMsg(PenpaText.get('size_warning_generic', gridmax['penrose']));
                break;
            }
            if ((order < 3) || (order > 30)) {
                errorMsg(PenpaText.get('order_warning_generic', 30));
                break;
            }
            if ((rotational < 0) || (rotational >= order)) {
                errorMsg(PenpaText.get('rotational_asymmetry_warning_generic', order - 1));
                break;
            }
            pu = new Puzzle_penrose_P3(n0, order, size, rotational, variation);
            break;
    }
    return pu;
}

function redraw_grid() {
    var sizer = UserSettings.displaysize;
    pu.reset_frame_newgrid();
    pu.size = sizer;
    pu.redraw();
    if (sw_timer.isPaused()) {
        pu.show_pause_layer();
    }
}
