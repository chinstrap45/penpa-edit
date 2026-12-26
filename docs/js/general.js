Puzzle.host = puzzleHost; // caneff: what this page supplies the engine (#1002)
Object.assign(Puzzle.prototype, pauseCover); // caneff: the pause cover is the page's (#924)

function errorMsg(html) {
    Swal.fire({
        title: Identity.errorTitle,
        html: html,
        icon: 'error',
        confirmButtonText: Identity.okButtonText,
    })
}

function infoMsg(html) {
    Swal.fire({
        title: Identity.infoTitle,
        html: html,
        icon: 'info',
        confirmButtonText: Identity.okButtonText,
    })
}

async function boot() {
    var obj = document.getElementById("dvique");
    var canvas = document.createElement("canvas");
    canvas.id = "canvas";
    obj.appendChild(canvas);
    boot_parameters();

    var urlParam = location.search.substring(1);
    // caneff: a query with no puzzle data (?fbclid=, ?utm_source=) is not a link; the hash is
    if (!/(^|&)p=/.test(urlParam)) {
        urlParam = location.hash.substring(1);
    }
    if (urlParam) {

        let param = urlParam.split('&');
        let paramArray = [];

        // Decompose address into elements
        for (var i = 0; i < param.length; i++) {
            let paramItem = param[i].split('=');
            paramArray[paramItem[0]] = paramItem[1];
        }


        // Decrypt puzzle data
        const hash = PenpaProgress.getHash(paramArray.p);
        let local_data = await PenpaProgress.tryLoad(hash);

        if (local_data && local_data.includes('&p=')) {
            // This is to account for old links and new links together
            var url;
            if (local_data.includes("#")) {
                url = local_data.split('#')[1];
            } else {
                url = local_data.split('?')[1];
            }
            await load(url, type = 'localstorage', origurl = paramArray.p); // caneff: awaited so bootFailed sees a failure
        } else {
            await load(urlParam);
        }
    } else {
        create();
    }
}

function bootFailed(e) {
    errorMsg(PenpaText.get('link_load_failed') + "<br>" + DOMPurify.sanitize(String(e)));
    boot_parameters(); // caneff: the failed link left its own grid type's defaults, which create would read
    create();
}

function boot_parameters() {
    UserSettings.gridtype = "square";
    UserSettings.displaysize = 38;
}

function create() {
    UserSettings.loadFromCookies("gridtype_size");

    gridtype = UserSettings.gridtype;

    pu = make_class(gridtype, newgrid_form());
    pu.reset_frame();

    // Drawing Panel
    panel_pu = new Panel();
    panel_pu.draw_panel();
    pu.mode_set("surface"); //include redraw

    UserSettings.loadFromCookies("others");

    // Populate genre list
    set_genre_tags(pu.user_tags);

    pu.redraw();
}

// caneff: the tags go to the puzzle listed and in the list's order, as Penpa+'s picker gave them back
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
        panel_pu.draw_panel();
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
    panel_pu.draw_panel();
    if (sw_timer.isPaused()) {
        pu.show_pause_layer();
    }
}

function panel_off() {
    UserSettings.panel_shown = false;
}

function panel_onoff() {
    pu.redraw();
}


function getValues(id) {
    let result = [];
    let collection = document.querySelectorAll("#" + id + " option");
    collection.forEach(function(x) {
        if (x.selected) {
            result.push(x.value);
        }
    });
    return result;
}

function duplicate(in_place = false) {
    var address = pu.maketext_duplicate();
    if (pu.mmode === "solve") {
        address = address + "&l=solvedup";
    }
    if (in_place)
        history.pushState('', '', address);
    else
        window.open(address);
}

async function import_url(urlstring) {
    if (!urlstring) {
        return;
    }

    if (urlstring.indexOf("/penpa-edit/") !== -1 || urlstring.match(/m=(?:edit|solve)/gi)) {
        let param = urlstring.split('&');
        let paramArray = [];

        // Decompose address into elements
        for (var i = 0; i < param.length; i++) {
            let paramItem = param[i].split('=');
            paramArray[paramItem[0]] = paramItem[1];
        }

        const hash = PenpaProgress.getHash(paramArray.p);

        // Decrypt puzzle data
        let local_data = await PenpaProgress.tryLoad(hash);

        if (local_data && local_data.includes('&p=')) {
            // This is to account for old links and new links together
            load(
                PenpaIO.getPuzzleDataFromUrl(local_data),
                'localstorage',
                paramArray.p
            );
        } else {
            load(
                PenpaIO.getPuzzleDataFromUrl(urlstring),
                'local'
            );
        }
    } else if (urlstring.match(/\/puzz.link\/p\?|pzprxs\.vercel\.app\/p\?|\/pzv\.jp\/p(\.html)?\?/)) {
        import_puzzlink(urlstring);
    } else {
        Swal.fire({
            html: PenpaText.get('invalid_url'),
            icon: 'error',
            confirmButtonText: PenpaText.get('close'),
        });
    }
}

async function load(urlParam, type = 'url', origurl = null) {
    var param = urlParam.split('&');
    var paramArray = [];

    // Decompose address into elements
    for (var i = 0; i < param.length; i++) {
        var paramItem = param[i].split('=');
        paramArray[paramItem[0]] = paramItem[1];
    }

    if (paramArray.p && paramArray.p.substring(0, 4) === 'http') {
        create();
        import_url(paramArray.p);
        return;
    }

    // Decrypt P
    var rtext = decrypt_data(paramArray.p);

    // Do all the compression substitutions in reverse to decompress. This is because the first entry escapes strings
    // that contain possibly-valid substitutions, and so we do all the normal substitutions before we unescape.
    for (var i = COMPRESS_SUB.length - 1; i >= 0; i--)
        rtext = rtext.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0]);

    rtext = rtext.split("\n");
    if (!isNaN(rtext[0][0])) {
        loadver1(paramArray, rtext)
        return;
    }

    // load default settings
    var rtext_para = rtext[0].split(',');
    UserSettings.gridtype = rtext_para[0];
    UserSettings.displaysize = rtext_para[3];

    var parsedSpaces = JSON.parse(rtext[1]);
    const form = {
        size1: parseInt(rtext_para[1], 10),
        size2: parseInt(rtext_para[2], 10),
        space: [0, 1, 2, 3].map(i => parseInt(parsedSpaces[i], 10)),
        sudoku: [11, 12, 13, 14].map(i => Number(rtext_para[i] === "1")),
        // Penpa+'s defaults, for a Penrose link with no such field
        rotational: 0,
        variation: 0.1
    };
    if (UserSettings.gridtype == "penrose_P3") {
        if (rtext_para[11]) {
            form.rotational = parseInt(rtext_para[11], 10);
        }
        if (rtext_para[12]) {
            form.variation = parseFloat(rtext_para[12]);
        }
    }
    make_class(rtext_para[0], form, 'url');

    if (rtext_para[15]) {
        let ptitle = rtext_para[15].replace(/^Title\:\s/, '');
        if (ptitle !== "Title: ") {
            // caneff: the field holds the text as typed; the page shows it with textContent
            pu.share_info.title = HEADER_TEXT.line.decode(ptitle);
        }
    }
    if (rtext_para[16]) {
        let pauthor = rtext_para[16].replace(/^Author\:\s/, '');
        if (pauthor != "") {
            pu.share_info.author = HEADER_TEXT.line.decode(pauthor);
        }
    }
    if (rtext_para[17] && rtext_para[17] !== "") {
        psource = HEADER_TEXT.line.decode(rtext_para[17]); // caneff: it reaches only a field value and an href attribute, never HTML
        set_source_href(document.getElementById("puzzlesourcelink"), psource);
        document.getElementById("puzzlesource").innerHTML = "Source";
        pu.share_info.source = psource;
    }

    update_title();

    panel_pu = new Panel();

    // Check if Replay exist
    var valid_replay = false;
    if (paramArray.r && !paramArray.r.includes("penpaerror")) {
        valid_replay = true;
    }

    UserSettings.loadFromCookies("others");

    if (rtext_para[18] && rtext_para[18] !== "") {
        document.getElementById("puzzlerules")?.classList.add("rules-present");
        // caneff: the field holds the text as typed; pu.rules is its HTML form for display
        let rules_text = HEADER_TEXT.rules.decode(rtext_para[18]);
        pu.rules = header_text_to_html(rules_text);
        document.getElementById("ruletext").innerHTML = pu.rules;
        pu.share_info.rules = rules_text;
    }

    // Border button status
    if (rtext_para[19]) {
        // to address mixed versions where the stored value was ON and OFF/ "1" and "2"
        if (rtext_para[19] === "ON" || rtext_para[19] === "1") {
            UserSettings.draw_edges = true;
        }

        if (rtext_para[19] === "OFF" || rtext_para[19] === "2") {
            UserSettings.draw_edges = false;
        }
    }

    // multisolution status
    if (rtext_para[20] && rtext_para[20] === "true") {
        pu.multisolution = true;
    }

    // Background image data
    if (rtext_para[21]) {
        let data = decrypt_data(rtext_para[21])
        pu.bg_image_data = JSON.parse(data);
        pu.update_bg_image_url(pu.bg_image_data.url ?? '');
    }

    // version save
    if (rtext[10]) {
        pu.version = JSON.parse(rtext[10]);
    } else {
        pu.version = [0, 0, 0]; // To handle all the old links
    }

    // custom answer check message // Moving earlier to set the value before check_solution is called for first time
    if (rtext[18] && rtext[18] !== "") {
        let custom_message = rtext[18].replace(/%2C/g, ',').replace(/%2D/g, '<br>').replace(/%2E/g, '&').replace(/%2F/g, '=');
        if (custom_message != "false") {
            pu.share_info.message = custom_message;
        }
    }

    pu.theta = parseInt(rtext_para[4]);
    pu.reflect[0] = parseInt(rtext_para[5]);
    pu.reflect[1] = parseInt(rtext_para[6]);

    pu.canvasx = parseInt(rtext_para[7]);
    pu.canvasy = parseInt(rtext_para[8]);
    pu.width_c = pu.canvasx / rtext_para[3];
    pu.height_c = pu.canvasy / rtext_para[3]; // When updating newgrid, use width_c with canvasxyupdate, so record it.
    pu.center_n = parseInt(rtext_para[9]);
    pu.center_n0 = parseInt(rtext_para[10]);

    rtext[5] = JSON.parse(rtext[5]);

    // workaround for incorrectly encoded empty centerlist
    if (rtext[5][0] == null) {
        rtext[5] = [];
    }

    for (var i = 1; i < rtext[5].length; i++) {
        rtext[5][i] = (rtext[5][i - 1] + rtext[5][i]);
    }

    // Tab settings
    if (rtext[6]) {
        pu.tab_set = JSON.parse(rtext[6]);
    }

    // Populate and set genre tags
    if (rtext[17]) {
        pu.user_tags = JSON.parse(rtext[17]);
    }

    // Detect tag using title information if author did not define tags
    // This is to add tags for the previously created URLs
    if (pu.user_tags.length === 0) {
        let wordsRegex = /([^\x00-\x7F]|\w)+/g;
        let title = pu.share_info.title;
        let title_words = title.match(wordsRegex);
        let allow_genres = ["arrow", "thermo", "even", "consecutive", "killer", "nonconsecutive"];

        // find position of "sudoku"
        if (title_words) {
            let sudoku_index = title_words.findIndex(element => {
                return element.toLowerCase() === "sudoku";
            });

            if (sudoku_index === 0) {
                pu.user_tags[0] = "classic";
            } else if ((sudoku_index === 1 || sudoku_index === 2) &&
                (allow_genres.includes(title_words[0].toLowerCase()))) {
                switch (title_words[0].toLowerCase()) {
                    case "consecutive":
                        if (title_words[1].toLowerCase() == "pairs") {
                            pu.user_tags[0] = "consecutivepairs";
                        } else if (title_words[1].toLowerCase() == "clone") {
                            pu.user_tags[0] = "classic";
                        } else {
                            pu.user_tags[0] = "consecutive";
                        }
                        break;
                    case "nonconsecutive":
                        pu.user_tags[0] = "nonconsecutive";
                        break;
                    default:
                        pu.user_tags[0] = "classic";
                        break;
                }
            } else if (title_words[0].toLowerCase() === "star" && title_words[1].toLowerCase() === "battle") {
                pu.user_tags[0] = "starbattle";
            } else if (title_words[0].toLowerCase() === "tomtom") {
                pu.user_tags[0] = "tomtom";
            } else if (title_words[0].toLowerCase() === "fillomino") {
                pu.user_tags[0] = "fillomino";
            } else if (title_words[0].toLowerCase() === "pentominous") {
                pu.user_tags[0] = "pentominous";
            } else if (title_words[0].toLowerCase() === "spiral" && title_words[1].toLowerCase() === "galaxies") {
                pu.user_tags[0] = "spiralgalaxies";
            } else if (title_words[0].toLowerCase() === "araf") {
                pu.user_tags[0] = "araf";
            }
        }
    }

    set_genre_tags(pu.user_tags, callid = 'load');

    // Set some genre specific settings
    if (pu.user_tags.includes("alphabet")) {
        UserSettings.shortcuts_enabled = false;
    }

    if (paramArray.m === "edit") { //edit_mode
        var mode = JSON.parse(rtext[2]);
        for (var i in mode) {
            if (typeof mode[i] === 'object') {
                for (var j in mode[i]) {
                    pu.mode[i][j] = mode[i][j];
                }
            }
        }
        pu.pu_q = JSON.parse(rtext[3]);
        pu.pu_a = JSON.parse(rtext[4]);
        if (!pu.pu_q.polygon) {
            pu.pu_q.polygon = [];
        } // not sure yet, why these lines exist
        if (!pu.pu_a.polygon) {
            pu.pu_a.polygon = [];
        }

        if (rtext[14]) {
            pu.pu_q_col = JSON.parse(rtext[14]);
            pu.pu_a_col = JSON.parse(rtext[15]);
            if (!pu.pu_q_col.polygon) {
                pu.pu_q_col.polygon = [];
            } // not sure yet, why these lines exist
            if (!pu.pu_a_col.polygon) {
                pu.pu_a_col.polygon = [];
            }
        }

        pu.centerlist = rtext[5];

        // Because class cannot be copied, its set in different way
        let pu_qa = ["pu_q", "pu_a", "pu_q_col", "pu_a_col"];
        let undo_redo = ["command_redo", "command_undo", "command_replay"];
        for (var i of pu_qa) {
            for (var j of undo_redo) {
                if (typeof pu[i][j] != "undefined") {
                    var t = pu[i][j].__a;
                    pu[i][j] = new Stack();
                    pu[i][j].set(t);
                } else {
                    pu[i][j] = new Stack();
                }
            }
        }

        if (paramArray.l === "solvedup") { // Basically clone of solve mode
            set_solvemode(type);

            // Decrypt a
            if (paramArray.a) {
                var atext = decrypt_data(paramArray.a);

                if (pu.multisolution) {
                    pu.solution = JSON.parse(atext);
                } else {
                    pu.solution = atext;
                }

            }

            if (rtext[7] !== "undefined") {
                let starttime = rtext[7].split(":");
                if (starttime.length === 4) {
                    sw_timer.stop(); // stop previously running timer and start with stored starting time
                    sw_timer.start({
                        precision: 'secondTenths',
                        startValues: {
                            hours: parseInt(starttime[0]),
                            minutes: parseInt(starttime[1]),
                            seconds: parseInt(starttime[2]),
                            secondTenths: parseInt(starttime[3])
                        }
                    });
                } else if (starttime.length === 5) { // added "days" precision in the recent update
                    sw_timer.stop(); // stop previously running timer and start with stored starting time
                    sw_timer.start({
                        precision: 'secondTenths',
                        startValues: {
                            days: parseInt(starttime[0]),
                            hours: parseInt(starttime[1]),
                            minutes: parseInt(starttime[2]),
                            seconds: parseInt(starttime[3]),
                            secondTenths: parseInt(starttime[4])
                        }
                    });
                } else {
                    sw_timer.start({
                        precision: 'secondTenths'
                    });
                }
            } else {
                sw_timer.start({
                    precision: 'secondTenths'
                });
            }

            if (rtext[8]) {
                pu.load_answer_check(false, JSON.parse(rtext[8])); // set the answer check settings
            }

            if (rtext[9] && rtext[9].indexOf("comp") !== -1) { // Competitive mode
                set_contestmode();
            }
        } else {
            if (rtext[7]) {
                pu.load_answer_check(false, JSON.parse(rtext[7])); // set the answer check settings
            }
        }
    } else if (paramArray.m === "solve") { //solve_mode
        set_solvemode(type)
        pu.mode.qa = "pu_a";

        // mode initialization
        var rtext_mode = rtext[2].split('~');
        pu.mode.grid = JSON.parse(rtext_mode[0]);
        pu.mode_set("surface", 'new', true);
        pu.pu_q = JSON.parse(rtext[3]);
        if (!pu.pu_q.polygon) {
            pu.pu_q.polygon = [];
        }

        if (rtext[14]) {
            pu.pu_q_col = JSON.parse(rtext[14]);
            if (!pu.pu_q_col.polygon) {
                pu.pu_q_col.polygon = [];
            } // not sure yet, why these lines exist
        }

        pu.centerlist = rtext[5];

        // Because class cannot be copied, its set in different way
        let pu_qa = ["pu_q", "pu_q_col"];
        let undo_redo = ["command_redo", "command_undo", "command_replay"];
        for (var i of pu_qa) {
            for (var j of undo_redo) {
                if (typeof pu[i][j] != "undefined") {
                    var t = pu[i][j].__a;
                    pu[i][j] = new Stack();
                    pu[i][j].set(t);
                } else {
                    pu[i][j] = new Stack();
                }
            }
        }

        // Decrypt a
        if (paramArray.a) {
            var atext = decrypt_data(paramArray.a);
            if (pu.multisolution) {
                pu.solution = JSON.parse(atext);
            } else {
                pu.solution = atext;
            }

        }
        if (rtext[7]) {
            pu.load_answer_check(false, JSON.parse(rtext[7])); // set the answer check settings
        }
        if (rtext[9] && rtext[9].indexOf("comp") !== -1) { // Competitive mode
            set_contestmode();
        }
        sw_timer.start({
            precision: 'secondTenths'
        });
    }

    // answerchecking settings for "OR"
    if (rtext[16] && rtext[16] !== "") { // for some reason old links had 16th entry as empty
        // set the answer check settings
        pu.load_answer_check(true, JSON.parse(rtext[16]));
    }

    // Drawing
    pu.create_point();
    pu.point_move((pu.canvasx * 0.5 - pu.point[pu.center_n].x + 0.5), (pu.canvasy * 0.5 - pu.point[pu.center_n].y + 0.5), pu.theta);
    pu.canvas_size_setting();
    pu.cursol = pu.centerlist[0];
    if (pu.reflect[0] === -1) {
        pu.point_reflect_LR();
    }
    if (pu.reflect[1] === -1) {
        pu.point_reflect_UD();
    }
    pu.make_frameline(); // Draw Board
    panel_pu.draw_panel();

    // custom color
    if (rtext[13]) {
        let parsedValue = JSON.parse(rtext[13]);
        if (parsedValue === "true" || parsedValue === 1) {
            UserSettings.custom_colors_on = true;
        }
    }

    // submode, style settings
    if (rtext[11]) {
        pu.mode = JSON.parse(rtext[11]);
        if (paramArray.m === "solve") {
            pu.mode.qa = "pu_a";
        }
    }

    pu.mode_qa(pu.mode.qa); //include redraw
    if (paramArray.m === "solve") {
        // Saving the solve mode
        var rtext_mode = rtext[2].split('~');
        pu.mode.grid = JSON.parse(rtext_mode[0]);
        if (rtext_mode[1]) {
            var amode = JSON.parse(rtext_mode[1]);
            if (amode != "board" && amode != "cage" && amode != "special") { // Excluding the mode which are not part of answer mode
                pu.mode[pu.mode.qa].edit_mode = amode;
                pu.mode[pu.mode.qa][amode] = JSON.parse(rtext_mode[2]);
            }
        }
    }

    pu.mode_set(pu.mode[pu.mode.qa].edit_mode, 'url'); //includes redraw

    // Theme
    if (rtext[12]) {
        let view_setting_string = JSON.parse(rtext[12]);
        let view_settings = view_setting_string.split("|");

        if (view_settings[0] === 'dark') {
            UserSettings.color_theme = THEME_DARK;
        }
    }

    // Save the Puzzle URL info - used as unique id for cache saving of progress
    if (origurl) {
        pu.url = origurl;
    } else {
        pu.url = paramArray.p;
    }

    if (!valid_replay && (paramArray.m === "solve" || paramArray.l === "solvedup") && (type != "localstorage")) {
        // check for local progress
        const hash = PenpaProgress.getHash(pu.url);
        let local_data = await PenpaProgress.tryLoad(hash);

        if (local_data) {
            var local_copy = JSON.parse(decrypt_data(local_data));
            pu.pu_q = local_copy.pu_q;
            pu.pu_a = local_copy.pu_a;
            pu.pu_q_col = local_copy.pu_q_col;
            pu.pu_a_col = local_copy.pu_a_col;

            // Because class cannot be copied, its set in different way
            let pu_qa = ["pu_q", "pu_a", "pu_q_col", "pu_a_col"];
            let undo_redo = ["command_redo", "command_undo", "command_replay"];
            for (var i of pu_qa) {
                for (var j of undo_redo) {
                    if (typeof pu[i][j] != "undefined") {
                        var t = pu[i][j].__a;
                        pu[i][j] = new Stack();
                        pu[i][j].set(t);
                    } else {
                        pu[i][j] = new Stack();
                    }
                }
            }
            pu.redraw();

            if (local_copy.timer) {
                let starttime = local_copy.timer.split(":");
                var puzzle_solved = sw_timer.isPaused() ? true : false;
                sw_timer.stop(); // stop previously running timer and start with stored starting time
                sw_timer.start({
                    precision: 'secondTenths',
                    startValues: {
                        days: parseInt(starttime[0]),
                        hours: parseInt(starttime[1]),
                        minutes: parseInt(starttime[2]),
                        seconds: parseInt(starttime[3]),
                        secondTenths: parseInt(starttime[4])
                    }
                });
                if (puzzle_solved) {
                    sw_timer.pause();
                }
            }
        }
    }

    // Enable Replay Buttons
    if (valid_replay) {
        // Decrypt Replay
        var rstr = decrypt_data(paramArray.r);
        pu.replay = true; // flag used to block mouse event on the grid

        // Because class cannot be copied, its set in different way
        pu[pu.mode.qa]["command_redo"] = new Stack();
        pu[pu.mode.qa]["command_redo"].set(JSON.parse(rstr));

        // set the mode to surface, so that no cursor is shown
        pu.mode_set("surface"); //include redraw

        // Turn Panel Off if its ON
        panel_off();

        sw_timer.reset();
        pu.undoredo_disable = true;
    }

    // Make sure we start a new group
    // caneff: make_class restarts the counter at 0, so it must pass the group ids the loaded stacks already hold
    pu.undoredo_counter = largest_undo_group() + 1;

    // Make any backwards compatibility updates to the data we need for format changes
    pu.load_compat_fixes();
}

// caneff: the group id is entry[4]
function largest_undo_group() {
    let largest = 0;
    for (const store of [pu.pu_q, pu.pu_a, pu.pu_q_col, pu.pu_a_col]) {
        for (const stack of [store.command_undo, store.command_redo, store.command_replay]) {
            for (const entry of stack.__a) {
                if (entry[4] > largest) {
                    largest = entry[4];
                }
            }
        }
    }
    return largest;
}

function loadver1(paramArray, rtext) {
    // Load initial settings
    var rtext_para = rtext[0].split(',');

    UserSettings.gridtype = "square";
    UserSettings.displaysize = parseInt(rtext_para[2]);
    make_class("square", {
        size1: parseInt(rtext_para[0], 10),
        size2: parseInt(rtext_para[1], 10),
        space: [3, 4, 5, 6].map(i => parseInt(rtext_para[i], 10))
    });

    pu.theta = 0;
    pu.reflect[0] = 1;
    pu.reflect[1] = 1;

    pu.canvasx = (parseInt(rtext_para[1]) + 1) * parseInt(rtext_para[3]);
    pu.canvasy = (parseInt(rtext_para[2]) + 1) * parseInt(rtext_para[3]);
    pu.search_center();
    pu.center_n0 = pu.center;

    panel_pu = new Panel();

    if (!paramArray.m) { //edit_mode
        var rtext_q = JSON.parse(rtext[1]);
        var rtext_a = JSON.parse(rtext[2]);
        var rtext_qa = {
            "pu_q": rtext_q,
            "pu_a": rtext_a
        };
        pu.reset_frame();

        var pre_centerlist = pu.centerlist;
        pu.centerlist = []
        for (var j = 2; j < pu.ny0 - 2; j++) {
            for (var i = 2; i < pu.nx0 - 2; i++) {
                pu.centerlist.push(i + j * (pu.nx0));
            }
        }

        loadqa_arrayver1("pu_q", rtext_qa);
        loadqa_arrayver1("pu_a", rtext_qa);

    } else if (paramArray.m === "solve") { //solve_mode
        set_solvemode()
        pu.mode.qa = "pu_a";
        pu.mode_set("surface");
        var rtext_q = JSON.parse(rtext[1]);
        var rtext_qa = {
            "pu_q": rtext_q
        };
        pu.reset_frame();

        var pre_centerlist = pu.centerlist;
        pu.centerlist = []
        for (var j = 2; j < pu.ny0 - 2; j++) {
            for (var i = 2; i < pu.nx0 - 2; i++) {
                pu.centerlist.push(i + j * (pu.nx0));
            }
        }

        loadqa_arrayver1("pu_q", rtext_qa);
    }

    if (paramArray.l === "solvedup") {
        set_solvemode();
    }

    // caneff: the old format names the grid choices by their radios' ids
    pu.mode.grid = [7, 8, 9].map(i => rtext_para[i].slice(-1));

    // Drawing
    pu.create_point();
    pu.point_move((pu.canvasx * 0.5 - pu.point[pu.center_n].x + 0.5), (pu.canvasy * 0.5 - pu.point[pu.center_n].y + 0.5), pu.theta);
    pu.canvas_size_setting();
    pu.cursol = pu.centerlist[0];

    pu.centerlist = pre_centerlist;
    pu.make_frameline(); // Board drawing
    panel_pu.draw_panel();
    pu.mode_qa(pu.mode.qa); //include redraw
    pu.mode_set(pu.mode[pu.mode.qa].edit_mode); //include redraw
}

function loadqa_arrayver1(qa, rtext_qa) {
    var key, i1, i2, p, q;
    //surface
    for (var i in rtext_qa[qa][0]) {
        pu[qa].surface[pu.centerlist[i]] = rtext_qa[qa][0][i];
    }
    //line
    for (var i in rtext_qa[qa][1]) { //lineH
        if (rtext_qa[qa][1][i] != 98) {
            i1 = i % (pu.nx - 1) + parseInt(i / (pu.nx - 1)) * pu.nx;
            i2 = i1 + 1;
            key = pu.centerlist[i1] + "," + pu.centerlist[i2]
            pu[qa].line[key] = rtext_qa[qa][1][i];
        } else {
            i1 = i % (pu.nx - 1) + parseInt(i / (pu.nx - 1)) * pu.nx;
            i2 = pu.point[pu.centerlist[i1]].neighbor[3];
            pu[qa].line[i2] = rtext_qa[qa][1][i];
        }
    }
    for (var i in rtext_qa[qa][2]) { //lineV
        if (rtext_qa[qa][2][i] != 98) {
            i1 = i % pu.nx + parseInt(i / pu.nx) * pu.nx;
            i2 = i1 + pu.nx;
            key = pu.centerlist[i1] + "," + pu.centerlist[i2];
            pu[qa].line[key] = rtext_qa[qa][2][i];
        } else {
            i1 = i % pu.nx + parseInt(i / pu.nx) * pu.nx;
            i2 = pu.point[pu.centerlist[i1]].neighbor[1];
            pu[qa].line[i2] = rtext_qa[qa][2][i];
        }
    }
    for (var i in rtext_qa[qa][3]) { //lineDa
        i1 = i % (pu.nx - 1) + parseInt(i / (pu.nx - 1)) * pu.nx;
        i2 = i1 + pu.nx + 1;
        key = pu.centerlist[i1] + "," + pu.centerlist[i2];
        pu[qa].line[key] = rtext_qa[qa][3][i];
    }
    for (var i in rtext_qa[qa][4]) { //lineDb
        i1 = i % (pu.nx - 1) + parseInt(i / (pu.nx - 1)) * pu.nx + 1;
        i2 = i1 + pu.nx - 1;
        key = pu.centerlist[i1] + "," + pu.centerlist[i2];
        pu[qa].line[key] = rtext_qa[qa][4][i];
    }

    //lineE
    for (var i in rtext_qa[qa][5]) { //lineEH
        if (rtext_qa[qa][5][i] != 98) {
            i1 = i % pu.nx + parseInt(i / pu.nx) * (pu.nx);
            if (parseInt(i / pu.nx) === pu.ny) {
                i2 = pu.centerlist[i1 - pu.nx] + pu.nx + 4;
            } else {
                i2 = pu.centerlist[i1];
            }
            key = pu.point[i2].surround[0] + "," + pu.point[i2].surround[1];
            pu[qa].lineE[key] = rtext_qa[qa][5][i];
        } else {
            i1 = i % pu.nx + parseInt(i / pu.nx) * (pu.nx);
            if (parseInt(i / pu.nx) === pu.ny) {
                i2 = pu.centerlist[i1 - pu.nx] + pu.nx + 4;
            } else {
                i2 = pu.centerlist[i1];
            }
            pu[qa].lineE[pu.point[i2].neighbor[0]] = rtext_qa[qa][5][i];
        }
    }

    for (var i in rtext_qa[qa][6]) { //lineEV
        if (rtext_qa[qa][6][i] != 98) {
            i1 = i % (pu.nx + 1) + parseInt(i / (pu.nx + 1)) * (pu.nx);
            if (i % (pu.nx + 1) === pu.nx) {
                i2 = pu.centerlist[i1 - 1] + 1;
            } else {
                i2 = pu.centerlist[i1];
            }
            key = pu.point[i2].surround[0] + "," + pu.point[i2].surround[3];
            pu[qa].lineE[key] = rtext_qa[qa][6][i];
        } else {
            i1 = i % (pu.nx + 1) + parseInt(i / (pu.nx + 1)) * (pu.nx);
            if (i % (pu.nx + 1) === pu.nx) {
                i2 = pu.centerlist[i1 - 1] + 1;
            } else {
                i2 = pu.centerlist[i1];
            }
            pu[qa].lineE[pu.point[i2].neighbor[2]] = rtext_qa[qa][6][i];
        }
    }
    for (var i in rtext_qa[qa][7]) { //lineEDa
        i1 = pu.centerlist[i];
        key = pu.point[i1].surround[0] + "," + pu.point[i1].surround[2];
        pu[qa].lineE[key] = rtext_qa[qa][7][i];
    }
    for (var i in rtext_qa[qa][8]) { //st_lineEDb
        i1 = pu.centerlist[i]
        key = pu.point[i1].surround[1] + "," + pu.point[i1].surround[3]
        pu[qa].lineE[key] = rtext_qa[qa][8][i];
    }
    for (var i in rtext_qa[qa][9]) { //st_wallH
        i1 = pu.centerlist[i]
        key = pu.point[i1].neighbor[2] + "," + pu.point[i1].neighbor[3]
        pu[qa].wall[key] = rtext_qa[qa][9][i];
    }
    for (var i in rtext_qa[qa][10]) { //st_wallH
        i1 = pu.centerlist[i]
        key = pu.point[i1].neighbor[0] + "," + pu.point[i1].neighbor[1]
        pu[qa].wall[key] = rtext_qa[qa][10][i];
    }
    for (var i in rtext_qa[qa][11]) { //number
        i1 = pu.centerlist[i]
        if (rtext_qa[qa][11][i][2] === "2") { //arrow
            if (rtext_qa[qa][11][i][0].slice(-2) === "_R") {
                rtext_qa[qa][11][i][0] = rtext_qa[qa][11][i][0].slice(0, -2) + "_2";
            } else if (rtext_qa[qa][11][i][0].slice(-2) === "_U") {
                rtext_qa[qa][11][i][0] = rtext_qa[qa][11][i][0].slice(0, -2) + "_0";
            } else if (rtext_qa[qa][11][i][0].slice(-2) === "_D") {
                rtext_qa[qa][11][i][0] = rtext_qa[qa][11][i][0].slice(0, -2) + "_3";
            } else if (rtext_qa[qa][11][i][0].slice(-2) === "_L") {
                rtext_qa[qa][11][i][0] = rtext_qa[qa][11][i][0].slice(0, -2) + "_1";
            }
        }
        pu[qa].number[i1] = rtext_qa[qa][11][i];
    }

    for (var i in rtext_qa[qa][12]) { //numberS
        i1 = (pu.nx + 4) * (pu.ny + 4) * 4 + 4 * (pu.nx + 4) * 2 + 8; //topleft
        p = i % (2 * pu.nx);
        q = parseInt(i / (2 * pu.nx));
        if (p % 2 === 0 && q % 2 === 0) {
            i1 += p * 2 + q * (pu.nx + 4) * 2;
        } else if (p % 2 === 1 && q % 2 === 0) {
            i1 += p * 2 - 1 + q * (pu.nx + 4) * 2;
        } else if (p % 2 === 0 && q % 2 === 1) {
            i1 += p * 2 + 2 + (q - 1) * (pu.nx + 4) * 2;
        } else if (p % 2 === 1 && q % 2 === 1) {
            i1 += p * 2 + 1 + (q - 1) * (pu.nx + 4) * 2;
        }
        pu[qa].numberS[i1] = rtext_qa[qa][12][i];
    }
    for (var i in rtext_qa[qa][13]) { //numberE
        p = i % (2 * pu.nx + 1);
        q = parseInt(i / (2 * pu.nx + 1));
        if (p % 2 === 0 && q % 2 === 0) {
            i1 = (pu.nx + 4) * (pu.ny + 4) + (pu.nx + 4) + 1;
            i1 += parseInt(p * 0.5 + q * 0.5 * (pu.nx + 4));
        } else if (p % 2 === 1 && q % 2 === 0) {
            i1 = (pu.nx + 4) * (pu.ny + 4) * 2 + (pu.nx + 4) + 2;
            i1 += parseInt((p - 1) * 0.5 + q * 0.5 * (pu.nx + 4));
        } else if (p % 2 === 0 && q % 2 === 1) {
            i1 = (pu.nx + 4) * (pu.ny + 4) * 3 + 2 * (pu.nx + 4) + 1;
            i1 += parseInt(p * 0.5 + (q - 1) * 0.5 * (pu.nx + 4));
        } else if (p % 2 === 1 && q % 2 === 1) {
            i1 = 2 * (pu.nx + 4) + 2;
            i1 += parseInt((p - 1) * 0.5 + (q - 1) * 0.5 * (pu.nx + 4));
            i1 += "E";
        }
        pu[qa].number[i1] = rtext_qa[qa][13][i];
    }
    for (var i in rtext_qa[qa][14]) { //cageH
        i1 = (pu.nx + 4) * (pu.ny + 4) * 4 + 4 * (pu.nx + 4) * 2 + 8; //topleft
        i2 = i % (2 * pu.nx - 1) + parseInt(i / (2 * pu.nx - 1)) * 2 * pu.nx;
        p = i2 % (2 * pu.nx);
        q = parseInt(i2 / (2 * pu.nx));
        if (p % 2 === 0 && q % 2 === 0) {
            i1 += p * 2 + q * (pu.nx + 4) * 2;
            i2 = i1 + 1;
        } else if (p % 2 === 1 && q % 2 === 0) {
            i1 += p * 2 - 1 + q * (pu.nx + 4) * 2;
            i2 = i1 + 3;
        } else if (p % 2 === 0 && q % 2 === 1) {
            i1 += p * 2 + 2 + (q - 1) * (pu.nx + 4) * 2;
            i2 = i1 + 1;
        } else if (p % 2 === 1 && q % 2 === 1) {
            i1 += p * 2 + 1 + (q - 1) * (pu.nx + 4) * 2;
            i2 = i1 + 3;
        }
        key = i1 + "," + i2;
        pu[qa].cage[key] = rtext_qa[qa][14][i];
    }
    for (var i in rtext_qa[qa][15]) { //cageV
        i1 = (pu.nx + 4) * (pu.ny + 4) * 4 + 4 * (pu.nx + 4) * 2 + 8; //topleft
        p = i % (2 * pu.nx);
        q = parseInt(i / (2 * pu.nx));
        if (p % 2 === 0 && q % 2 === 0) {
            i1 += p * 2 + q * (pu.nx + 4) * 2;
            i2 = i1 + 2;
        } else if (p % 2 === 1 && q % 2 === 0) {
            i1 += p * 2 - 1 + q * (pu.nx + 4) * 2;
            i2 = i1 + 2;
        } else if (p % 2 === 0 && q % 2 === 1) {
            i1 += p * 2 + 2 + (q - 1) * (pu.nx + 4) * 2;
            i2 = i1 + 4 * (pu.nx * 2) - 2;
        } else if (p % 2 === 1 && q % 2 === 1) {
            i1 += p * 2 + 1 + (q - 1) * (pu.nx + 4) * 2;
            i2 = i1 + 4 * (pu.nx * 2) - 2;
        }
        key = i1 + "," + i2;
        pu[qa].cage[key] = rtext_qa[qa][15][i];
    }

    var dif_symbol = [];
    for (var i in rtext_qa[qa][16]) { //symbol
        i1 = pu.centerlist[i];
        pu[qa].symbol[i1] = rtext_qa[qa][16][i];
        if (pu[qa].symbol[i1][1] === "cross") {
            dif_symbol = [0, 0, 0, 0];
            dif_symbol[0] = pu[qa].symbol[i1][0][2];
            dif_symbol[1] = pu[qa].symbol[i1][0][3];
            dif_symbol[2] = pu[qa].symbol[i1][0][0];
            dif_symbol[3] = pu[qa].symbol[i1][0][1];
            pu[qa].symbol[i1][0] = dif_symbol;
        } else if (pu[qa].symbol[i1][1] === "battleship_B" || pu[qa].symbol[i1][1] === "battleship_G" || pu[qa].symbol[i1][1] === "battleship_W") {
            if (pu[qa].symbol[i1][0] >= 7) {
                pu[qa].symbol[i1][0] = 2;
            }
        } else if (pu[qa].symbol[i1][1] === "kakuro") {
            dif_symbol = [0, 1, 1, 2, 3, 4, 5, 6];
            pu[qa].symbol[i1][0] = dif_symbol[pu[qa].symbol[i1][0]];
        } else if (pu[qa].symbol[i1][1] === "firefly") {
            dif_symbol = [0, 3, 4, 1, 2, 5];
            pu[qa].symbol[i1][0] = dif_symbol[pu[qa].symbol[i1][0]];
        }
    }
    for (var i in rtext_qa[qa][17]) { //symbolE
        p = i % (2 * pu.nx + 1);
        q = parseInt(i / (2 * pu.nx + 1));
        if (p % 2 === 0 && q % 2 === 0) {
            i1 = (pu.nx + 4) * (pu.ny + 4) + (pu.nx + 4) + 1;
            i1 += parseInt(p * 0.5 + q * 0.5 * (pu.nx + 4));
        } else if (p % 2 === 1 && q % 2 === 0) {
            i1 = (pu.nx + 4) * (pu.ny + 4) * 2 + (pu.nx + 4) + 2;
            i1 += parseInt((p - 1) * 0.5 + q * 0.5 * (pu.nx + 4));
        } else if (p % 2 === 0 && q % 2 === 1) {
            i1 = (pu.nx + 4) * (pu.ny + 4) * 3 + 2 * (pu.nx + 4) + 1;
            i1 += parseInt(p * 0.5 + (q - 1) * 0.5 * (pu.nx + 4));
        } else if (p % 2 === 1 && q % 2 === 1) {
            i1 = 2 * (pu.nx + 4) + 2;
            i1 += parseInt((p - 1) * 0.5 + (q - 1) * 0.5 * (pu.nx + 4));
            i1 += "E";
        }
        pu[qa].symbol[i1] = rtext_qa[qa][17][i];
        if (pu[qa].symbol[i1][1] === "cross") {
            dif_symbol = [0, 0, 0, 0];
            dif_symbol[0] = pu[qa].symbol[i1][0][2];
            dif_symbol[1] = pu[qa].symbol[i1][0][3];
            dif_symbol[2] = pu[qa].symbol[i1][0][0];
            dif_symbol[3] = pu[qa].symbol[i1][0][1];
            pu[qa].symbol[i1][0] = dif_symbol;
        } else if (pu[qa].symbol[i1][1] === "battleship_B" || pu[qa].symbol[i1][1] === "battleship_G" || pu[qa].symbol[i1][1] === "battleship_W") {
            if (pu[qa].symbol[i1][0] >= 7) {
                pu[qa].symbol[i1][0] = 2;
            }
        } else if (pu[qa].symbol[i1][1] === "kakuro") {
            dif_symbol = [0, 1, 1, 2, 3, 4, 5, 6];
            pu[qa].symbol[i1][0] = dif_symbol[pu[qa].symbol[i1][0]];
        } else if (pu[qa].symbol[i1][1] === "firefly") {
            dif_symbol = [0, 3, 4, 1, 2, 5];
            pu[qa].symbol[i1][0] = dif_symbol[pu[qa].symbol[i1][0]];
        } else if (pu[qa].symbol[i1][1] === "inequality") {
            dif_symbol = [0, 1, 3, 4, 2, 5, 7, 8, 6];
            pu[qa].symbol[i1][0] = dif_symbol[pu[qa].symbol[i1][0]];
        }
    }
    for (var i in rtext_qa[qa][18]) { //freeline
        i1 = i.split(",")[0];
        i2 = i.split(",")[1];
        key = pu.centerlist[i1] + "," + pu.centerlist[i2];
        pu[qa].line[key] = rtext_qa[qa][18][i];
    }
    for (var i in rtext_qa[qa][19]) { //freelineE
        i1 = i.split(",")[0];
        i2 = i.split(",")[1];

        i1 = i1 % (pu.nx + 1) + parseInt(i1 / (pu.nx + 1)) * (pu.nx);
        i1 = pu.centerlist[i1]
        if (i1 % (pu.nx + 1) === pu.nx) {
            i1 += 1;
        }
        if (parseInt(i1 / pu.nx) === pu.ny) {
            i1 += pu.nx;
        }
        i2 = i2 % (pu.nx + 1) + parseInt(i2 / (pu.nx + 1)) * (pu.nx);
        i2 = pu.centerlist[i2]
        if (i2 % (pu.nx + 1) === pu.nx) {
            i2 += 1;
        }
        if (parseInt(i1 / pu.nx) === pu.ny) {
            i2 += pu.nx;
        }
        key = pu.point[i1].surround[0] + "," + pu.point[i2].surround[0];
        pu[qa].lineE[key] = rtext_qa[qa][19][i];
    }
    for (var i of rtext_qa[qa][20]) { //thermo
        pu[qa].thermo.push([]);
        for (j of i) {
            pu[qa].thermo[pu[qa].thermo.length - 1].push(pu.centerlist[j]);
        }
    }
    for (var i of rtext_qa[qa][21]) { //arrows
        pu[qa].arrows.push([]);
        for (j of i) {
            pu[qa].arrows[pu[qa].arrows.length - 1].push(pu.centerlist[j]);
        }
    }
    for (var i of rtext_qa[qa][22]) { //direction
        pu[qa].direction.push([]);
        for (j of i) {
            pu[qa].direction[pu[qa].direction.length - 1].push(pu.centerlist[j]);
        }
    }
    if (rtext_qa[qa][23]) {
        for (var i of rtext_qa[qa][23]) { //squareframe
            pu[qa].squareframe.push([]);
            for (j of i) {
                pu[qa].squareframe[pu[qa].squareframe.length - 1].push(pu.centerlist[j]);
            }
        }
    }
    if (rtext_qa[qa][24]) {
        for (var i in rtext_qa[qa][24]) { //deletelineHE
            if (parseInt(i / pu.nx) === pu.ny) {
                i2 = pu.centerlist[i - pu.nx] + pu.nx + 4;
            } else {
                i2 = pu.centerlist[i]
            }
            key = pu.point[i2].surround[0] + "," + pu.point[i2].surround[1];
            pu[qa].deletelineE[key] = rtext_qa[qa][24][i];
        }
    }
    if (rtext_qa[qa][25]) {
        for (var i in rtext_qa[qa][25]) { //deletelineVE
            i1 = i % (pu.nx + 1) + parseInt(i / (pu.nx + 1)) * (pu.nx);
            if (i % (pu.nx + 1) === pu.nx) {
                i2 = pu.centerlist[i1 - 1] + 1;
            } else {
                i2 = pu.centerlist[i1]
            }
            key = pu.point[i2].surround[0] + "," + pu.point[i2].surround[3];
            pu[qa].deletelineE[key] = rtext_qa[qa][25][i];
        }
    }
}

function set_solvemode() {
    pu.mmode = "solve";
    pu.mode.qa = "pu_a";
}

function set_contestmode() {
    pu.undoredo_disable = true;
    pu.comp = true;
}

// caneff: a Source comes from the link, so a scheme such as javascript: must never become a link.
function set_source_href(anchor, source) {
    let address = source.trim();
    if (/^(https?:)?\/\//i.test(address)) {
        anchor.setAttribute("href", address);
    } else {
        anchor.removeAttribute("href");
    }
}

function isEmpty(obj) {
    return !Object.keys(obj).length;
}

function isEmptycontent(pu_qa, array, num, value) {
    for (var i in pu[pu_qa][array]) {
        if (value != null) {
            if (pu[pu_qa][array][i][num] === value) {
                return false;
            }
        } else {
            if (pu[pu_qa][array][i][num]) {
                return false;
            }
        }
    }
    return true;
}

function encrypt_data(puzdata) {
    var u8text = new TextEncoder().encode(puzdata);
    var deflate = new Zlib.RawDeflate(u8text);
    var compressed = deflate.compress();
    var char8 = Array.from(compressed, e => String.fromCharCode(e)).join("");
    return window.btoa(char8);
}

function decrypt_data(puzdata) {
    var ab = atob(puzdata);
    ab = Uint8Array.from(ab.split(""), e => e.charCodeAt(0));
    var inflate = new Zlib.RawInflate(ab);
    var plain = inflate.decompress();
    let decrypted = new TextDecoder().decode(plain);
    return decrypted;
}

// caneff: outside scripts read the puzzle's text off these boxes (GLOSSARY.md, Public names); nothing reads it back
function publish_share_text() {
    for (const [key, id] of Object.entries({ title: "saveinfotitle", author: "saveinfoauthor", rules: "saveinforules" })) {
        document.getElementById(id).value = pu.share_info[key];
    }
}

// caneff: gives each part `data-part` with its id as the name, so an outside reader keeps it when the id changes
function name_public_parts(ids) {
    ids.forEach(id => document.getElementById(id)?.setAttribute("data-part", id));
    publish_share_text();
}

function update_title() {
    let { title, author } = pu.share_info;

    document.getElementById("puzzletitle").textContent = title; // caneff: title and author are text
    document.getElementById("puzzleauthor").textContent = author;

    let auth_str = (author ? (title ? ' by ' + author : author) : '');
    let auth_tit_str = (title ? title : (auth_str ? '' : 'Puzzle')) + auth_str;
    document.title = (auth_tit_str ? auth_tit_str + ' - ' + Identity.appOwner : Identity.appOwner);
}

// Polyfills
if (!String.prototype.startsWith) {
    Object.defineProperty(String.prototype, 'startsWith', {
        value: function(search, rawPos) {
            var pos = rawPos > 0 ? rawPos | 0 : 0;
            return this.substring(pos, pos + search.length) === search;
        }
    });
}